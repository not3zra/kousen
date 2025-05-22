import TorrentStream from 'torrent-stream';
import { spawn } from 'child_process';

function log(msg: string) {
  console.log(`[${new Date().toISOString()}] ${msg}`);
}

const magnetURI = 'magnet:?xt=urn:btih:92ceb95bc48e625a8eda805c2a100388613baa86&dn=KONOSUBA%20Gods%20blessing%20on%20this%20wonderful%20world%20S03E12%20Red%20Stream%20Explosion%20REPACK%201080p%20CR%20WEB-DL%20AAC2.0%20H%20264-VARYG%20%28Kono%20Subarashii%20Sekai%20ni%20Shukufuku%20wo%21%2C%20Multi-Subs%29&tr=http%3A%2F%2Fnyaa.tracker.wf%3A7777%2Fannounce&tr=udp%3A%2F%2Fopen.stealth.si%3A80%2Fannounce&tr=udp%3A%2F%2Ftracker.opentrackr.org%3A1337%2Fannounce&tr=udp%3A%2F%2Fexodus.desync.com%3A6969%2Fannounce&tr=udp%3A%2F%2Ftracker.torrent.eu.org%3A451%2Fannounce';

const server = Bun.serve({
  port: 3000,
  idleTimeout: 0,
  
  async fetch(req: Request): Promise<Response> {
    log(`📥 Request: ${req.method} ${new URL(req.url).pathname}`);

    // Ultra-fast torrent settings
    const engine = TorrentStream(magnetURI, { 
      path: './downloads',
      connections: 200,        // More connections for faster download
      uploads: 0,              // Disable uploads to save bandwidth
      verify: false,           // Skip hash verification for speed
      dht: true,               // Enable DHT for more peers
      tracker: true            // Enable trackers
    });

    return new Promise((resolve, reject) => {
      engine.on('ready', () => {
        log(`✅ Torrent ready. Files: ${engine.files.length}`);
        
        const file = engine.files.find(f => f.name.endsWith('.mkv') || f.name.endsWith('.mp4'));
        if (!file) {
          log('❌ No video file found');
          engine.destroy();
          return resolve(new Response('No video file found', { status: 404 }));
        }

        log(`🎯 Found: ${file.name} (${Math.round(file.length / 1024 / 1024)}MB)`);
        
        // Select with high priority and start from beginning
        file.select(0, file.length, 0); // priority 0 = highest

        // Ultra low-latency FFmpeg settings
        const ffmpeg = spawn('ffmpeg', [
          // Input optimizations
          '-fflags', '+genpts+nobuffer+flush_packets',     // No buffering, flush immediately
          '-flags', 'low_delay',                           // Low delay mode
          '-probesize', '32',                              // Minimal probe (32 bytes)
          '-analyzeduration', '0',                         // No analysis delay
          '-max_delay', '0',                               // No muxing delay
          '-i', 'pipe:0',
          
          // Video: copy to avoid encoding delay
          '-c:v', 'copy',
          '-bsf:v', 'h264_mp4toannexb',                   // Bitstream filter for streaming
          
          // Audio: fastest AAC encoding
          '-c:a', 'aac',
          '-b:a', '96k',                                   // Lower bitrate = faster encoding
          '-ac', '2',                                      // Stereo only
          '-ar', '44100',                                  // Standard sample rate
          
          // Container optimizations for streaming
          '-movflags', '+frag_keyframe+empty_moov+default_base_moof+faststart',
          '-frag_duration', '200000',                      // 200ms fragments
          '-min_frag_duration', '200000',
          '-frag_size', '32768',                          // Small fragments (32KB)
          
          // Output optimizations
          '-flush_packets', '1',                           // Flush packets immediately
          '-f', 'mp4',
          'pipe:1'
        ], {
          stdio: ['pipe', 'pipe', 'pipe']
        });

        log('🚀 Ultra low-latency FFmpeg started');

        // Minimal stderr logging to reduce overhead
        ffmpeg.stderr.on('data', (data) => {
          const output = data.toString();
          if (output.includes('error') || output.includes('Error')) {
            log(`❌ FFmpeg: ${output.trim()}`);
          }
        });

        // Create high-speed file stream
        const fileStream = file.createReadStream({
          start: 0,
          end: file.length - 1
        });

        // Pipe with minimal buffering
        fileStream.pipe(ffmpeg.stdin, { end: true });

        let firstChunk = true;
        let bytesStreamed = 0;
        const startTime = Date.now();

        // Ultra-responsive stream with safe controller handling
        let streamCancelled = false;
        
        const stream = new ReadableStream({
          start(controller) {
            log('🎬 Ultra low-latency stream started');

            ffmpeg.stdout.on('data', (chunk) => {
              if (streamCancelled) return; // Don't process after cancellation
              
              if (firstChunk) {
                const timeToFirstByte = Date.now() - startTime;
                log(`⚡ First byte in ${timeToFirstByte}ms!`);
                firstChunk = false;
              }
              
              bytesStreamed += chunk.length;
              
              try {
                controller.enqueue(new Uint8Array(chunk));
              } catch (err) {
                if (!streamCancelled) {
                  log(`⚠️ Controller enqueue failed: ${err}`);
                }
              }
            });

            ffmpeg.stdout.on('end', () => {
              if (streamCancelled) return;
              
              const totalTime = Date.now() - startTime;
              const avgSpeed = (bytesStreamed / 1024 / 1024) / (totalTime / 1000);
              log(`✅ Stream complete: ${Math.round(bytesStreamed / 1024 / 1024)}MB in ${totalTime}ms (${avgSpeed.toFixed(2)} MB/s)`);
              
              try {
                controller.close();
              } catch (err) {
                log(`⚠️ Controller close failed: ${err}`);
              }
              engine.destroy();
            });

            ffmpeg.on('error', (err) => {
              if (streamCancelled) return;
              
              log(`❌ FFmpeg error: ${err.message}`);
              try {
                controller.error(err);
              } catch (controllerErr) {
                log(`⚠️ Controller error failed: ${controllerErr}`);
              }
              engine.destroy();
            });

            ffmpeg.on('close', (code) => {
              if (streamCancelled) return;
              
              if (code !== 0 && code !== null) {
                log(`❌ FFmpeg exited with code: ${code}`);
                try {
                  controller.error(new Error(`FFmpeg exited with code ${code}`));
                } catch (controllerErr) {
                  log(`⚠️ Controller error failed: ${controllerErr}`);
                }
              }
            });
          },

          cancel(reason) {
            log(`🚫 Stream cancelled: ${reason}`);
            streamCancelled = true; // Mark as cancelled first
            ffmpeg.kill('SIGKILL'); // Immediate kill for fastest cleanup
            engine.destroy();
          }
        });

        resolve(new Response(stream, {
          headers: {
            'Content-Type': 'video/mp4',
            'Cache-Control': 'no-cache, no-store, must-revalidate',
            'Transfer-Encoding': 'chunked',
            'X-Content-Type-Options': 'nosniff',
            // Headers to minimize browser buffering
            'Connection': 'keep-alive'
          }
        }));
      });

      engine.on('error', (err) => {
        log(`❌ Torrent error: ${err.message}`);
        reject(new Response(`Torrent error: ${err.message}`, { status: 500 }));
      });

      // Monitor critical pieces for sequential download
      let lastPiece = -1;
      engine.on('download', (pieceIndex) => {
        if (pieceIndex !== lastPiece + 1 && pieceIndex < 100) { // Only log first 100 pieces
          log(`📥 Piece ${pieceIndex} (non-sequential)`);
        }
        lastPiece = pieceIndex;
      });
    });
  }
});

log(`⚡ Ultra low-latency server running at http://localhost:${server.port}`);