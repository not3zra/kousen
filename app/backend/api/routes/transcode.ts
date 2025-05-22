// src/api/routes/transcode.ts

import { getTorrentFile, getTorrentInfo } from '../../torrentHandler'; // Use your existing torrent handler
import { spawn } from 'child_process'; // For Node.js/Bun child processes
import { Readable } from 'stream'; // Node.js Readable stream type

// Define the base path for the transcode route
const TRANSCODE_BASE_PATH = '/api/transcode';

// Utility for timestamped logging
const log = (message: string) => {
    console.log(`[${new Date().toISOString()}] ${message}`);
};

/**
 * Handles incoming requests for /api/transcode/:infoHash/:fileIndex.
 * Transcodes a torrent file to MP4 on-the-fly and streams it using optimized FFmpeg settings.
 * Supports seeking via a 'seek' query parameter.
 * @param req The incoming Request object.
 * @returns A Promise resolving to a Response object.
 */
export async function handleTranscodeRequest(req: Request): Promise<Response> {
    const url = new URL(req.url);
    const pathSegments = url.pathname.split('/').filter(segment => segment !== '');

    log(`📥 Request: ${req.method} ${url.pathname}`);

    // Expected path segments: ['api', 'transcode', ':infoHash', ':fileIndex']
    if (pathSegments.length === 4 && pathSegments[0] === 'api' && pathSegments[1] === 'transcode') {
        const infoHash = pathSegments[2]!;
        const fileIndexString = pathSegments[3]!;
        const fileIndex = parseInt(fileIndexString, 10);

        // Input Validation
        if (!/^[a-f0-9]{40}$/i.test(infoHash) || isNaN(fileIndex) || fileIndex < 0) {
            log(`❌ Transcoding failed: Invalid parameters (infoHash: ${infoHash}, fileIndex: ${fileIndex})`);
            return new Response('Invalid request parameters', { status: 400 });
        }

        // Get torrent info from the handler
        const torrentInfo = getTorrentInfo(infoHash);
        if (!torrentInfo || !torrentInfo.ready) {
            log(`❌ Transcoding failed: Torrent metadata not ready for ${infoHash}`);
            return new Response('Torrent metadata not ready', { status: 404 });
        }

        const fileInfo = torrentInfo.files[fileIndex];
        if (!fileInfo) {
            log(`❌ Transcoding failed: File not found at index ${fileIndex} for ${infoHash}`);
            return new Response('File not found in torrent info', { status: 404 });
        }

        log(`🎯 Attempting to transcode: ${fileInfo.name} (Size: ${Math.round(fileInfo.length / 1024 / 1024)}MB)`);

        // --- Handle Seeking via Query Parameter ---
        const seekParam = url.searchParams.get('seek');
        let seekTime = 0; // Default to 0 seconds (start from beginning)
        if (seekParam) {
            const parsedSeekTime = parseFloat(seekParam);
            if (!isNaN(parsedSeekTime) && parsedSeekTime >= 0) {
                seekTime = parsedSeekTime;
                log(`➡️ Seeking to ${seekTime} seconds.`);
            } else {
                log(`⚠️ Invalid seek parameter: ${seekParam}. Ignoring seek.`);
            }
        }

        // --- Get the torrent file stream (ALWAYS FULL FILE FOR FFmpeg INPUT) ---
        // FFmpeg will handle seeking internally using the -ss option.
        // It's crucial that getTorrentFile provides the stream from the very beginning of the file (byte 0)
        // for FFmpeg's -ss to work correctly, even if the user requested a seek.
        const torrentFileStream: Readable | undefined = getTorrentFile(infoHash, fileIndex);

        if (!torrentFileStream) {
            log(`❌ Transcoding failed: Torrent file stream unavailable for index ${fileIndex} on torrent ${infoHash}`);
            return new Response('Torrent file stream unavailable. Initial pieces not downloaded yet.', { status: 503 });
        }

        // --- Ultra low-latency FFmpeg settings ---
        const ffmpegArgs = [
            // Input seeking (MUST be before -i)
            '-ss', seekTime.toString(), // Seek to this time in the input stream
            
            // Input optimizations
            '-fflags', '+genpts+nobuffer+flush_packets',     // No buffering, flush immediately
            '-flags', 'low_delay',                           // Low delay mode
            // CRITICAL FIX: Increased probesize and analyzeduration for better stream detection
            '-probesize', '5M',                              // Increased probe size (e.g., 5MB)
            '-analyzeduration', '5M',                        // Increased analysis duration (e.g., 5MB)
            '-max_delay', '0',                               // No muxing delay
            '-i', 'pipe:0',                                  // Input from stdin
            
            // Video: Re-encode with libx264 for robust seeking from arbitrary points
            '-c:v', 'libx264',
            '-preset', 'ultrafast',   // Encoding preset (ultrafast for speed, lower quality)
            '-crf', '23',             // Constant Rate Factor (quality-based encoding, 0-51, lower is better quality)
            // Corrected x264-params syntax: no spaces around '='
            '-x264-params', 'keyint=25,min-keyint=25,no-scenecut=1,bframes=0',
            
            // Audio: fastest AAC encoding
            '-c:a', 'aac',
            '-b:a', '96k',                                   // Lower bitrate = faster encoding
            '-ac', '2',                                      // Stereo only
            '-ar', '44100',                                  // Standard sample rate
            
            // Container optimizations for streaming
            '-movflags', '+frag_keyframe+empty_moov+default_base_moof+faststart',
            '-frag_duration', '200000',                      // 200ms fragments
            '-min_frag_duration', '200000',
            '-frag_size', '32768',                           // Small fragments (32KB)
            
            // Output optimizations
            '-flush_packets', '1',                           // Flush packets immediately
            '-f', 'mp4',                                     // Output format is MP4
            'pipe:1'                                         // Output to stdout
        ];

        log(`🚀 Spawning FFmpeg with args: ${ffmpegArgs.join(' ')}`);

        // Spawn FFmpeg process
        const ffmpegProcess = spawn('ffmpeg', ffmpegArgs, {
            stdio: ['pipe', 'pipe', 'pipe'] // stdin, stdout, stderr
        });

        // --- FFmpeg Error and Stderr Logging ---
        let ffmpegErrorOutput = '';
        ffmpegProcess.stderr.on('data', (data) => {
            const output = data.toString();
            ffmpegErrorOutput += output; // Accumulate all stderr output
            // Only log errors/warnings to console to reduce spam
            if (output.includes('error') || output.includes('Error') || output.includes('warning') || output.includes('Warning')) {
                log(`❌ FFmpeg stderr: ${output.trim()}`);
            }
        });

        ffmpegProcess.on('error', (err: Error) => {
            log(`❌ FFmpeg process failed to start: ${err.message}`);
            torrentFileStream.destroy(); // Ensure input stream is closed
            // The ReadableStream will handle error propagation to the client
        });

        // --- Pipe torrent stream to FFmpeg stdin ---
        torrentFileStream.pipe(ffmpegProcess.stdin, { end: true }); // `end: true` closes stdin when fileStream ends

        // Handle errors on the input stream
        torrentFileStream.on('error', (err) => {
            log(`❌ Input stream error from torrentHandler: ${err.message}`);
            ffmpegProcess.kill('SIGKILL'); // Terminate FFmpeg if input stream fails
        });

        // --- Create a ReadableStream for the HTTP Response Body ---
        let streamCancelled = false; // Flag to track if the client has cancelled the stream
        let responseController: ReadableStreamDefaultController<Uint8Array> | null = null; // Store controller reference

        const outputReadableStream = new ReadableStream({
            start(controller) {
                log('🎬 Ultra low-latency response stream started');
                responseController = controller; // Capture controller reference

                // Pipe FFmpeg's stdout to the ReadableStream controller
                ffmpegProcess.stdout.on('data', (chunk) => {
                    if (streamCancelled || !responseController) return; // Check both flags and controller
                    try {
                        responseController.enqueue(new Uint8Array(chunk));
                    } catch (err) {
                        if (!streamCancelled && responseController) {
                            log(`⚠️ Controller enqueue failed: ${err}`);
                            responseController.error(err);
                            ffmpegProcess.kill('SIGKILL');
                            torrentFileStream.destroy();
                            streamCancelled = true; // Prevent further operations
                            responseController = null; // Clear reference
                        }
                    }
                });

                ffmpegProcess.stdout.on('end', () => {
                    if (streamCancelled || !responseController) return; // Check both flags and controller
                    log(`✅ FFmpeg stdout ended. Closing response stream.`);
                    try {
                        responseController.close();
                    } catch (err) {
                        log(`⚠️ Controller close failed: ${err}`);
                    }
                    // FFmpeg process will close itself after stdout ends
                    torrentFileStream.destroy(); // Ensure input stream is also destroyed
                    streamCancelled = true; // Mark as ended
                    responseController = null; // Clear reference
                });

                ffmpegProcess.stdout.on('error', (err) => {
                    if (streamCancelled || !responseController) return; // Check both flags and controller
                    log(`❌ FFmpeg stdout stream error: ${err.message}`);
                    try {
                        responseController.error(err);
                    } catch (controllerErr) {
                        log(`⚠️ Controller error failed: ${controllerErr}`);
                    }
                    ffmpegProcess.kill('SIGKILL');
                    torrentFileStream.destroy();
                    streamCancelled = true;
                    responseController = null; // Clear reference
                });

                // Handle FFmpeg process errors (e.g., if it crashes)
                ffmpegProcess.on('error', (err) => {
                    if (streamCancelled || !responseController) return; // Check both flags and controller
                    log(`❌ FFmpeg process error: ${err.message}`);
                    try {
                        responseController.error(err);
                    } catch (controllerErr) {
                        log(`⚠️ Controller error failed: ${controllerErr}`);
                    }
                    torrentFileStream.destroy();
                    streamCancelled = true;
                    responseController = null; // Clear reference
                });

                // Handle FFmpeg process closure (e.g., if it exits unexpectedly)
                ffmpegProcess.on('close', (code) => {
                    if (streamCancelled) return; // If stream was cancelled by client, no need to error again
                    if (code !== 0) { // Non-zero exit code indicates an error
                        const errorMessage = `FFmpeg exited with code ${code}. Full stderr:\n${ffmpegErrorOutput}`;
                        log(`❌ ${errorMessage}`);
                        if (responseController) { // Only try to error if controller is still available
                            try {
                                responseController.error(new Error(errorMessage));
                            } catch (controllerErr) {
                                log(`⚠️ Controller error failed on close: ${controllerErr}`);
                            }
                        }
                    }
                    // Always attempt to close the controller if it's still available
                    if (responseController) {
                        try {
                            responseController.close(); // Attempt to close, caught if already closed
                        } catch (err) {
                            log(`⚠️ Controller close failed on process close: ${err}`);
                        }
                    }
                    torrentFileStream.destroy();
                    streamCancelled = true;
                    responseController = null; // Clear reference
                });
            },

            cancel(reason) {
                log(`🚫 Response stream cancelled by client: ${reason}`);
                streamCancelled = true; // Mark as cancelled
                ffmpegProcess.kill('SIGKILL'); // Immediate kill for fastest cleanup
                torrentFileStream.destroy(); // Ensure input stream is also destroyed
                responseController = null; // Clear reference on cancel
            }
        });

        // --- Set Response Headers ---
        const responseHeaders = new Headers({
            'Content-Type': 'video/mp4',
            'Cache-Control': 'no-cache, no-store, must-revalidate', // Prevent caching
            'X-Content-Type-Options': 'nosniff', // Security header
            'Connection': 'keep-alive', // Keep connection alive for streaming
            'Accept-Ranges': 'bytes', // Indicate support for Range requests (even if we respond 200 OK)
            'Access-Control-Allow-Origin': '*', // CORS
            'Access-Control-Allow-Methods': 'GET, HEAD',
            'Access-Control-Allow-Headers': 'Content-Type, Range',
            'Transfer-Encoding': 'chunked', // Always use chunked for transcoded output
        });

        // For transcoded streams, we typically return 200 OK with chunked encoding
        // and let the client handle seeking within the fragmented MP4 stream.
        // The 'Range' header from the client is used to inform FFmpeg's input seeking.
        // We do NOT return 206 Partial Content for transcoded streams unless we can
        // precisely calculate the Content-Length of the *transcoded* segment, which is complex.
        return new Response(outputReadableStream, {
            status: 200, // Always 200 OK for on-the-fly transcoded streams
            headers: responseHeaders,
        });

    }

    log(`❌ Transcoding failed: Path did not match expected format: ${url.pathname}`);
    return new Response('Not Found', { status: 404 });
}
