// import { Request, Response } from 'node:http';
import { getTorrentFile, getTorrentInfo } from '../../torrentHandler';
import { spawn } from 'child_process';

// Duration cache - persists across requests
const durationCache = new Map<string, number>();

/**
 * Gets accurate video duration using FFprobe on the full file
 * Always probes from the beginning to get total duration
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

            const ffprobeArgs = [
                '-v', 'quiet',
                '-show_entries', 'format=duration',
                '-of', 'csv=p=0',
                '-probesize', '10M',
                '-analyzeduration', '10M',
                'pipe:0'
            ];

            const ffprobeProcess = spawn('ffprobe', ffprobeArgs, {
                stdio: ['pipe', 'pipe', 'pipe']
            });

            let output = '';
            let hasEnded = false;

            ffprobeProcess.stdout.on('data', (data) => {
                output += data.toString();
            });

            ffprobeProcess.stderr.on('data', (data) => {
                const stderrOutput = data.toString();
                if (stderrOutput.includes('Duration:')) {
                    const durationMatch = stderrOutput.match(/Duration: (\d{2}):(\d{2}):(\d{2}\.?\d*)/);
                    if (durationMatch && !hasEnded) {
                        const hours = parseInt(durationMatch[1]);
                        const minutes = parseInt(durationMatch[2]);
                        const seconds = parseFloat(durationMatch[3]);
                        const totalSeconds = hours * 3600 + minutes * 60 + seconds;
                        
                        console.log(`[${new Date().toISOString()}] 📏 Duration found in stderr: ${totalSeconds}s for ${cacheKey} (Attempt ${attempt})`);
                        durationCache.set(cacheKey, totalSeconds);
                        hasEnded = true;
                        
                        torrentFileStream.destroy();
                        ffprobeProcess.kill('SIGTERM');
                        resolve(totalSeconds);
                    }
                }
            });

            ffprobeProcess.on('close', (code) => {
                if (hasEnded) return;
                
                if (code === 0 && output.trim()) {
                    const duration = parseFloat(output.trim());
                    if (!isNaN(duration) && duration > 0) {
                        console.log(`[${new Date().toISOString()}] 📏 Duration found in stdout: ${duration}s for ${cacheKey} (Attempt ${attempt})`);
                        durationCache.set(cacheKey, duration);
                        resolve(duration);
                        return;
                    }
                }
                
                console.log(`[${new Date().toISOString()}] ❌ FFprobe failed to get duration for ${cacheKey}, code: ${code} (Attempt ${attempt})`);
                resolve(null);
            });

            ffprobeProcess.on('error', (err) => {
                if (hasEnded) return;
                console.log(`[${new Date().toISOString()}] ❌ FFprobe process error: ${err.message} (Attempt ${attempt})`);
                torrentFileStream.destroy();
                resolve(null);
            });

            // Wait for 5 MB before piping to FFprobe
            const MIN_BYTES = 5 * 1024 * 1024; // 5 MB
            let bytesBuffered = 0;
            const bufferChunks: Buffer[] = [];
            let isBuffering = true;

            torrentFileStream.on('data', (chunk) => {
                if (hasEnded) return;

                if (isBuffering) {
                    bufferChunks.push(chunk);
                    bytesBuffered += chunk.length;

                    if (bytesBuffered >= MIN_BYTES) {
                        isBuffering = false;
                        console.log(`[${new Date().toISOString()}] Reached 5 MB buffer for ${cacheKey}, starting FFprobe (Attempt ${attempt})`);

                        try {
                            for (const bufferedChunk of bufferChunks) {
                                if (ffprobeProcess.stdin.writable) {
                                    ffprobeProcess.stdin.write(bufferedChunk);
                                }
                            }
                        } catch (err) {
                            console.log(`[${new Date().toISOString()}] ❌ Error piping buffered data: ${err.message} (Attempt ${attempt})`);
                            isBuffering = true;
                            torrentFileStream.destroy();
                            ffprobeProcess.kill('SIGTERM');
                            resolve(null);
                            return;
                        }
                    }
                } else {
                    if (ffprobeProcess.stdin.writable) {
                        try {
                            ffprobeProcess.stdin.write(chunk);
                        } catch (err) {
                            console.log(`[${new Date().toISOString()}] ❌ Error piping chunk: ${err.message} (Attempt ${attempt})`);
                        }
                    }
                }
            });

            // Stream data to FFprobe with intelligent limiting
            let bytesStreamed = bytesBuffered;
            const maxProbeBytes = 20 * 1024 * 1024; // 50MB
            let streamEnded = false;

            torrentFileStream.on('data', (chunk) => {
                if (hasEnded || streamEnded || isBuffering) return;
                
                if (bytesStreamed < maxProbeBytes && ffprobeProcess.stdin.writable) {
                    const remainingBytes = maxProbeBytes - bytesStreamed;
                    const chunkToWrite = chunk.length > remainingBytes ? 
                        chunk.subarray(0, remainingBytes) : chunk;
                    
                    try {
                        ffprobeProcess.stdin.write(chunkToWrite);
                        bytesStreamed += chunkToWrite.length;
                        
                        if (bytesStreamed >= maxProbeBytes) {
                            streamEnded = true;
                            ffprobeProcess.stdin.end();
                        }
                    } catch (err) {
                        streamEnded = true;
                    }
                }
            });

            torrentFileStream.on('end', () => {
                if (!streamEnded && ffprobeProcess.stdin.writable) {
                    ffprobeProcess.stdin.end();
                }
            });

            torrentFileStream.on('error', (err) => {
                console.log(`[${new Date().toISOString()}] ❌ Duration probe stream error: ${err.message} (Attempt ${attempt})`);
                if (!hasEnded) {
                    torrentFileStream.destroy();
                    ffprobeProcess.kill('SIGTERM');
                    resolve(null);
                }
            });

            // Timeout after 60 seconds
            setTimeout(() => {
                if (!hasEnded) {
                    console.log(`[${new Date().toISOString()}] ⏰ Duration probe timeout for ${cacheKey} (Attempt ${attempt})`);
                    torrentFileStream.destroy();
                    ffprobeProcess.kill('SIGTERM');
                    resolve(null);
                }
            }, 50000);
        });
    }

    // Retry logic
    for (; attempt <= MAX_RETRIES; attempt++) {
        console.log(`[${new Date().toISOString()}] Starting duration probe for ${cacheKey} (Attempt ${attempt})`);
        const duration = await probeDuration();
        if (duration !== null) {
            return duration;
        }
        if (attempt < MAX_RETRIES) {
            console.log(`[${new Date().toISOString()}] Waiting 5 seconds before retrying for ${cacheKey}`);
            await new Promise(resolve => setTimeout(resolve, 5000));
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