// src/api/routes/transcode.ts

import { getTorrentFile, getTorrentInfo } from '../../torrentHandler';
import { getAccurateVideoDuration } from './duration';
import { spawn } from 'child_process';
import { Readable } from 'stream';
import { formatDuration } from './duration'

const TRANSCODE_BASE_PATH = '/api/transcode';

// Cache for file duration metadata
const durationCache = new Map<string, number>();

const log = (message: string) => {
    console.log(`[${new Date().toISOString()}] ${message}`);
};

/**
 * Estimates the byte position for a given time offset in a video file
 * This is a rough approximation - actual seeking will be handled by FFmpeg
 */
function estimateBytePosition(fileSize: number, duration: number, seekTime: number): number {
    if (duration <= 0 || seekTime <= 0) return 0;
    
    // Simple linear estimation (not perfect for VBR content, but good starting point)
    // For better accuracy, you could implement more sophisticated bitrate analysis
    const ratio = Math.min(seekTime / duration, 1.0);
    const estimatedPosition = Math.floor(fileSize * ratio);
    
    // Start a bit earlier to ensure we don't miss keyframes
    // This "safety margin" helps with seeking accuracy
    const safetyMarginBytes = Math.min(fileSize * 0.01, 1024 * 1024); // 1% or 1MB, whichever is smaller
    
    return Math.max(0, estimatedPosition - safetyMarginBytes);
}



/**
 * transcode handler
 */
export async function handleTranscodeRequest(req: Request): Promise<Response> {
    const url = new URL(req.url);
    const pathSegments = url.pathname.split('/').filter(segment => segment !== '');

    log(`📥 Request: ${req.method} ${url.pathname}`);

    if (pathSegments.length === 4 && pathSegments[0] === 'api' && pathSegments[1] === 'transcode') {
        const infoHash = pathSegments[2]!;
        const fileIndexString = pathSegments[3]!;
        const fileIndex = parseInt(fileIndexString, 10);

        if (!/^[a-f0-9]{40}$/i.test(infoHash) || isNaN(fileIndex) || fileIndex < 0) {
            log(`❌ Invalid parameters (infoHash: ${infoHash}, fileIndex: ${fileIndex})`);
            return new Response('Invalid request parameters', { status: 400 });
        }

        const torrentInfo = getTorrentInfo(infoHash);
        if (!torrentInfo || !torrentInfo.ready) {
            log(`❌ Torrent metadata not ready for ${infoHash}`);
            return new Response('Torrent metadata not ready', { status: 404 });
        }

        const fileInfo = torrentInfo.files[fileIndex];
        if (!fileInfo) {
            log(`❌ File not found at index ${fileIndex} for ${infoHash}`);
            return new Response('File not found in torrent info', { status: 404 });
        }

        log(`🎯 Transcoding: ${fileInfo.name} (${Math.round(fileInfo.length / 1024 / 1024)}MB)`);

        // Parse seeking parameters
        const seekParam = url.searchParams.get('seek');
        let seekTime = 0;
        if (seekParam) {
            const parsedSeekTime = parseFloat(seekParam);
            if (!isNaN(parsedSeekTime) && parsedSeekTime >= 0) {
                seekTime = parsedSeekTime;
                log(`➡️ Seeking to ${seekTime} seconds`);
            }
        }

        // Get duration for headers
        const duration = await getAccurateVideoDuration(infoHash, fileIndex);

        // IMPORTANT: When seeking on piped input, we cannot provide a byte range.
        // So always get full file stream from the start.
        const byteRange = undefined;

        const torrentFileStream: Readable | undefined = getTorrentFile(infoHash, fileIndex, byteRange);

        if (!torrentFileStream) {
            log(`❌ Torrent file stream unavailable`);
            return new Response('Torrent file stream unavailable', { status: 503 });
        }

        // Build FFmpeg args
        const ffmpegArgs = [
            '-fflags', '+genpts+nobuffer+flush_packets+igndts',
            '-flags', 'low_delay',
            '-probesize', '5M',
            '-analyzeduration', '5M',
            '-max_delay', '0',

            '-i', 'pipe:0',
        ];

        // Apply decoding seek AFTER input
        if (seekTime > 0) {
            ffmpegArgs.push('-ss', seekTime.toString());
        }

        ffmpegArgs.push(
            '-c:v', 'libx264',
            '-preset', 'superfast',
            '-crf', '23',
            '-x264-params', 'keyint=25:min-keyint=25:no-scenecut=1:bframes=0',
            '-g', '25',

            '-c:a', 'aac',
            '-b:a', '96k',
            '-ac', '2',
            '-ar', '44100',

            '-movflags', '+frag_keyframe+empty_moov+default_base_moof+faststart',
            '-frag_duration', '1000000',
            '-min_frag_duration', '1000000',

            '-flush_packets', '1',
            '-f', 'mp4',
            'pipe:1'
        );

        log(`🚀 FFmpeg: ${ffmpegArgs.join(' ')}`);

        const ffmpegProcess = spawn('ffmpeg', ffmpegArgs, {
            stdio: ['pipe', 'pipe', 'pipe']
        });

        let ffmpegErrorOutput = '';
        ffmpegProcess.stderr.on('data', (data) => {
            const output = data.toString();
            ffmpegErrorOutput += output;
            if (output.toLowerCase().includes('error')) {
                log(`❌ FFmpeg stderr: ${output.trim()}`);
            }
        });

        ffmpegProcess.on('error', (err: Error) => {
            log(`❌ FFmpeg process error: ${err.message}`);
            torrentFileStream.destroy();
        });

        torrentFileStream.pipe(ffmpegProcess.stdin, { end: true });

        torrentFileStream.on('error', (err) => {
            log(`❌ Input stream error: ${err.message}`);
            ffmpegProcess.kill('SIGKILL');
        });

        let streamCancelled = false;
        let responseController: ReadableStreamDefaultController<Uint8Array> | null = null;

        const outputReadableStream = new ReadableStream({
            start(controller) {
                log('🎬 Enhanced streaming started');
                responseController = controller;

                ffmpegProcess.stdout.on('data', (chunk) => {
                    if (streamCancelled || !responseController) return;
                    try {
                        responseController.enqueue(new Uint8Array(chunk));
                    } catch (err) {
                        if (!streamCancelled && responseController) {
                            log(`⚠️ Controller enqueue failed: ${err}`);
                            responseController.error(err);
                            ffmpegProcess.kill('SIGKILL');
                            torrentFileStream.destroy();
                            streamCancelled = true;
                            responseController = null;
                        }
                    }
                });

                ffmpegProcess.stdout.on('end', () => {
                    if (streamCancelled || !responseController) return;
                    log(`✅ Stream completed successfully`);
                    try {
                        responseController.close();
                    } catch (err) {
                        log(`⚠️ Controller close failed: ${err}`);
                    }
                    torrentFileStream.destroy();
                    streamCancelled = true;
                    responseController = null;
                });

                ffmpegProcess.stdout.on('error', (err) => {
                    if (streamCancelled || !responseController) return;
                    log(`❌ FFmpeg stdout error: ${err.message}`);
                    try {
                        responseController.error(err);
                    } catch (controllerErr) {
                        log(`⚠️ Controller error failed: ${controllerErr}`);
                    }
                    ffmpegProcess.kill('SIGKILL');
                    torrentFileStream.destroy();
                    streamCancelled = true;
                    responseController = null;
                });

                ffmpegProcess.on('close', (code) => {
                    if (streamCancelled) return;
                    if (code !== 0) {
                        const errorMessage = `FFmpeg exited with code ${code}. stderr:\n${ffmpegErrorOutput}`;
                        log(`❌ ${errorMessage}`);
                        if (responseController) {
                            try {
                                responseController.error(new Error(errorMessage));
                            } catch (controllerErr) {
                                log(`⚠️ Controller error on close failed: ${controllerErr}`);
                            }
                        }
                    }
                    if (responseController) {
                        try {
                            responseController.close();
                        } catch (err) {
                            log(`⚠️ Controller close on process close failed: ${err}`);
                        }
                    }
                    torrentFileStream.destroy();
                    streamCancelled = true;
                    responseController = null;
                });
            },

            cancel(reason) {
                log(`🚫 Stream cancelled: ${reason}`);
                streamCancelled = true;
                ffmpegProcess.kill('SIGKILL');
                torrentFileStream.destroy();
                responseController = null;
            }
        });

        const responseHeaders = new Headers({
            'Content-Type': 'video/mp4',
            'Cache-Control': 'no-cache, no-store, must-revalidate',
            'X-Content-Type-Options': 'nosniff',
            'Connection': 'keep-alive',
            'Accept-Ranges': 'bytes',
            'Access-Control-Allow-Origin': '*',
            'Access-Control-Allow-Methods': 'GET, HEAD, OPTIONS',
            'Access-Control-Allow-Headers': 'Content-Type, Range',
            'Transfer-Encoding': 'chunked',
            'X-Seek-Support': 'true',
            'X-Fragment-Duration': '1.0'
        });

        if (duration !== null) {
            responseHeaders.set('X-Video-Duration', duration.toString());
            responseHeaders.set('X-Video-Duration-Formatted', formatDuration(duration));
        }

        return new Response(outputReadableStream, {
            status: 200,
            headers: responseHeaders,
        });
    }

    log(`❌ Path not found: ${url.pathname}`);
    return new Response('Not Found', { status: 404 });
}
