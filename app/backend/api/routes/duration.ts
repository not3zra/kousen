import { getTorrentFile, getTorrentInfo } from '../../torrentHandler';
import { spawn } from 'child_process';
import { withAuth } from '../../auth/middleware'

// Duration cache - persists across requests
const durationCache = new Map<string, number>();

/**
 * Gets accurate video duration using FFprobe on the full file
 * Optimized for MKV files and other container formats
 */
export async function getAccurateVideoDuration(infoHash: string, fileIndex: number): Promise<number | null> {
    const cacheKey = `${infoHash}:${fileIndex}`;
    
    // Return cached result if available
    if (durationCache.has(cacheKey)) {
        return durationCache.get(cacheKey)!;
    }

    const torrentInfo = getTorrentInfo(infoHash);
    if (!torrentInfo || !torrentInfo.ready) {
        console.log(`[${new Date().toISOString()}] Torrent not ready for ${cacheKey}`);
        return null;
    }

    const fileInfo = torrentInfo.files[fileIndex];
    if (!fileInfo) {
        console.log(`[${new Date().toISOString()}] File not found for ${cacheKey}`);
        return null;
    }

    const MAX_RETRIES = 3;
    let attempt = 1;

    async function probeDuration(): Promise<number | null> {
        return new Promise((resolve) => {
            const torrentFileStream = getTorrentFile(infoHash, fileIndex);
            if (!torrentFileStream) {
                console.log(`[${new Date().toISOString()}] Failed to get torrent file stream for ${cacheKey}`);
                resolve(null);
                return;
            }

            // Enhanced FFprobe arguments optimized for MKV and container formats
            const ffprobeArgs = [
                '-v', 'quiet',
                '-show_entries', 'format=duration:stream=duration',
                '-select_streams', 'v:0', // Focus on first video stream
                '-of', 'csv=p=0',
                '-probesize', '50M', // Increased for MKV files
                '-analyzeduration', '30M', // Increased analyze duration
                '-fflags', '+genpts', // Generate PTS for problematic streams
                '-avoid_negative_ts', 'make_zero',
                'pipe:0'
            ];

            const ffprobeProcess = spawn('ffprobe', ffprobeArgs, {
                stdio: ['pipe', 'pipe', 'pipe']
            });

            let output = '';
            let stderrOutput = '';
            let hasEnded = false;
            let duration: number | null = null;

            ffprobeProcess.stdout.on('data', (data) => {
                output += data.toString();
            });

            ffprobeProcess.stderr.on('data', (data) => {
                stderrOutput += data.toString();
                
                // Try to extract duration from stderr (more reliable for some formats)
                const durationMatch = stderrOutput.match(/Duration: (\d{2}):(\d{2}):(\d{2}\.?\d*)/);
                if (durationMatch && !hasEnded && !duration) {
                    const hours = parseInt(durationMatch[1]!);
                    const minutes = parseInt(durationMatch[2]!);
                    const seconds = parseFloat(durationMatch[3]!);
                    duration = hours * 3600 + minutes * 60 + seconds;
                    
                    console.log(`[${new Date().toISOString()}] 📏 Duration found in stderr: ${duration}s for ${cacheKey} (Attempt ${attempt})`);
                }
            });

            ffprobeProcess.on('close', (code) => {
                if (hasEnded) return;
                hasEnded = true;

                // Try to get duration from stdout first (CSV format)
                if (!duration && output.trim()) {
                    const lines = output.trim().split('\n');
                    for (const line of lines) {
                        const parsed = parseFloat(line.trim());
                        if (!isNaN(parsed) && parsed > 0) {
                            duration = parsed;
                            console.log(`[${new Date().toISOString()}] 📏 Duration found in stdout: ${duration}s for ${cacheKey} (Attempt ${attempt})`);
                            break;
                        }
                    }
                }

                if (duration && duration > 0) {
                    durationCache.set(cacheKey, duration);
                    resolve(duration);
                } else {
                    console.log(`[${new Date().toISOString()}] ❌ FFprobe failed to get duration for ${cacheKey}, code: ${code} (Attempt ${attempt})`);
                    console.log(`[${new Date().toISOString()}] stdout: ${output.substring(0, 200)}`);
                    console.log(`[${new Date().toISOString()}] stderr: ${stderrOutput.substring(0, 400)}`);
                    resolve(null);
                }
            });

            ffprobeProcess.on('error', (err) => {
                if (hasEnded) return;
                hasEnded = true;
                console.log(`[${new Date().toISOString()}] ❌ FFprobe process error: ${err.message} (Attempt ${attempt})`);
                torrentFileStream.destroy();
                resolve(null);
            });

            // Improved buffering strategy for MKV files
            const MIN_BYTES = 2 * 1024 * 1024; // Reduced to 2MB for faster start
            const MAX_PROBE_BYTES = 100 * 1024 * 1024; // Increased to 100MB for complex MKV files
            let bytesBuffered = 0;
            let bytesStreamed = 0;
            const bufferChunks: Buffer[] = [];
            let isBuffering = true;
            let streamEnded = false;
            let pipeStarted = false;

            torrentFileStream.on('data', (chunk) => {
                if (hasEnded || streamEnded) return;

                if (isBuffering) {
                    bufferChunks.push(chunk);
                    bytesBuffered += chunk.length;

                    // Start piping once we have minimum buffer OR if it's an MKV file with sufficient data
                    const shouldStartPiping = bytesBuffered >= MIN_BYTES || 
                        (fileInfo!.name.toLowerCase().endsWith('.mkv') && bytesBuffered >= 1024 * 1024);

                    if (shouldStartPiping && !pipeStarted) {
                        isBuffering = false;
                        pipeStarted = true;
                        console.log(`[${new Date().toISOString()}] Starting FFprobe with ${Math.round(bytesBuffered / 1024 / 1024)}MB buffer for ${cacheKey} (Attempt ${attempt})`);

                        try {
                            // Write all buffered chunks
                            for (const bufferedChunk of bufferChunks) {
                                if (ffprobeProcess.stdin.writable && !streamEnded) {
                                    ffprobeProcess.stdin.write(bufferedChunk);
                                    bytesStreamed += bufferedChunk.length;
                                }
                            }
                            
                            // Continue with current chunk if we haven't exceeded limits
                            if (bytesStreamed < MAX_PROBE_BYTES && ffprobeProcess.stdin.writable) {
                                const remainingBytes = MAX_PROBE_BYTES - bytesStreamed;
                                const chunkToWrite = chunk.length > remainingBytes ? 
                                    chunk.subarray(0, remainingBytes) : chunk;
                                
                                ffprobeProcess.stdin.write(chunkToWrite);
                                bytesStreamed += chunkToWrite.length;
                                
                                if (bytesStreamed >= MAX_PROBE_BYTES) {
                                    streamEnded = true;
                                    ffprobeProcess.stdin.end();
                                    console.log(`[${new Date().toISOString()}] Reached max probe bytes (${Math.round(MAX_PROBE_BYTES / 1024 / 1024)}MB) for ${cacheKey}`);
                                }
                            }
                        } catch (err: any) {
                            console.log(`[${new Date().toISOString()}] ❌ Error piping data: ${err.message} (Attempt ${attempt})`);
                            streamEnded = true;
                            torrentFileStream.destroy();
                            ffprobeProcess.kill('SIGTERM');
                            resolve(null);
                            return;
                        }
                    }
                } else if (!streamEnded && pipeStarted) {
                    // Continue streaming after initial buffer
                    if (bytesStreamed < MAX_PROBE_BYTES && ffprobeProcess.stdin.writable) {
                        const remainingBytes = MAX_PROBE_BYTES - bytesStreamed;
                        const chunkToWrite = chunk.length > remainingBytes ? 
                            chunk.subarray(0, remainingBytes) : chunk;
                        
                        try {
                            ffprobeProcess.stdin.write(chunkToWrite);
                            bytesStreamed += chunkToWrite.length;
                            
                            if (bytesStreamed >= MAX_PROBE_BYTES) {
                                streamEnded = true;
                                ffprobeProcess.stdin.end();
                                console.log(`[${new Date().toISOString()}] Reached max probe bytes (${Math.round(MAX_PROBE_BYTES / 1024 / 1024)}MB) for ${cacheKey}`);
                            }
                        } catch (err: any) {
                            console.log(`[${new Date().toISOString()}] ❌ Error piping chunk: ${err.message} (Attempt ${attempt})`);
                            streamEnded = true;
                        }
                    }
                }
            });

            torrentFileStream.on('end', () => {
                if (!streamEnded && pipeStarted && ffprobeProcess.stdin.writable) {
                    console.log(`[${new Date().toISOString()}] Stream ended, closing FFprobe stdin for ${cacheKey}`);
                    ffprobeProcess.stdin.end();
                } else if (!pipeStarted) {
                    // Handle case where stream ends before we start piping
                    console.log(`[${new Date().toISOString()}] Stream ended before piping started, attempting to process buffered data for ${cacheKey}`);
                    if (bufferChunks.length > 0) {
                        try {
                            for (const bufferedChunk of bufferChunks) {
                                if (ffprobeProcess.stdin.writable) {
                                    ffprobeProcess.stdin.write(bufferedChunk);
                                }
                            }
                            ffprobeProcess.stdin.end();
                        } catch (err: any) {
                            console.log(`[${new Date().toISOString()}] ❌ Error processing final buffered data: ${err.message}`);
                            ffprobeProcess.kill('SIGTERM');
                        }
                    } else {
                        ffprobeProcess.kill('SIGTERM');
                    }
                }
            });

            torrentFileStream.on('error', (err) => {
                console.log(`[${new Date().toISOString()}] ❌ Duration probe stream error: ${err.message} (Attempt ${attempt})`);
                if (!hasEnded) {
                    hasEnded = true;
                    torrentFileStream.destroy();
                    ffprobeProcess.kill('SIGTERM');
                    resolve(null);
                }
            });

            // Increased timeout for complex MKV files
            const timeout = fileInfo!.name.toLowerCase().endsWith('.mkv') ? 90000 : 60000;
            setTimeout(() => {
                if (!hasEnded) {
                    console.log(`[${new Date().toISOString()}] ⏰ Duration probe timeout (${timeout/1000}s) for ${cacheKey} (Attempt ${attempt})`);
                    hasEnded = true;
                    torrentFileStream.destroy();
                    ffprobeProcess.kill('SIGTERM');
                    resolve(null);
                }
            }, timeout);
        });
    }

    // Retry logic with exponential backoff
    for (; attempt <= MAX_RETRIES; attempt++) {
        console.log(`[${new Date().toISOString()}] Starting duration probe for ${cacheKey} (Attempt ${attempt})`);
        const duration = await probeDuration();
        if (duration !== null) {
            return duration;
        }
        if (attempt < MAX_RETRIES) {
            const waitTime = Math.pow(2, attempt - 1) * 2000; // 2s, 4s, 8s
            console.log(`[${new Date().toISOString()}] Waiting ${waitTime/1000}s before retrying for ${cacheKey}`);
            await new Promise(resolve => setTimeout(resolve, waitTime));
        }
    }

    console.log(`[${new Date().toISOString()}] ❌ All ${MAX_RETRIES} attempts failed for ${cacheKey}`);
    return null;
}


/**
 * HTTP endpoint to get video duration
 * GET /api/duration/:infoHash/:fileIndex
 */
export async function handleDurationRequest(req: Request): Promise<Response> {
    const url = new URL(req.url);

    const auth = await withAuth(req);
    if (auth instanceof Response) return auth; // Unauthorized
    const { userId } = auth;
    const pathSegments = url.pathname.split('/').filter(segment => segment !== '');

    if (pathSegments.length === 4 && pathSegments[0] === 'api' && pathSegments[1] === 'duration') {
        const infoHash = pathSegments[2]!;
        const fileIndexString = pathSegments[3]!;
        const fileIndex = parseInt(fileIndexString, 10);

        // Input validation
        if (!/^[a-f0-9]{40}$/i.test(infoHash) || isNaN(fileIndex) || fileIndex < 0) {
            return new Response(JSON.stringify({ error: 'Invalid parameters' }), {
                status: 400,
                headers: { 'Content-Type': 'application/json' }
            });
        }

        try {
            const duration = await getAccurateVideoDuration(infoHash, fileIndex);
            
            if (duration === null) {
                return new Response(JSON.stringify({ error: 'Could not determine duration' }), {
                    status: 404,
                    headers: { 'Content-Type': 'application/json' }
                });
            }

            return new Response(JSON.stringify({ 
                duration: duration,
                formatted: formatDuration(duration)
            }), {
                status: 200,
                headers: { 
                    'Content-Type': 'application/json',
                    'Cache-Control': 'public, max-age=3600',
                    'Access-Control-Allow-Origin': '*'
                }
            });
        } catch (error) {
            console.error(`[${new Date().toISOString()}] Duration request error:`, error);
            return new Response(JSON.stringify({ error: 'Internal server error' }), {
                status: 500,
                headers: { 'Content-Type': 'application/json' }
            });
        }
    }

    return new Response('Not Found', { status: 404 });
}

/**
 * Helper to format duration as HH:MM:SS
 */
export function formatDuration(seconds: number): string {
    const hours = Math.floor(seconds / 3600);
    const minutes = Math.floor((seconds % 3600) / 60);
    const secs = Math.floor(seconds % 60);
    
    if (hours > 0) {
        return `${hours.toString().padStart(2, '0')}:${minutes.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
    } else {
        return `${minutes.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
    }
}