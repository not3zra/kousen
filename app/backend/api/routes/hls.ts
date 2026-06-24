import fs, { createReadStream, existsSync } from "fs";
import path from "path";
import { getTorrentFile, getTorrentInfo } from "../../torrentHandler";
import { withAuth } from '../../auth/middleware'
import { db, activeStreams as activeStreamsTable } from "../../db";
import { eq } from "drizzle-orm";
import { saveTorrentEntry } from '../../utils/saveTorrentToDB'

process.on('exit', () => cleanupAllStreams());
process.on('SIGINT', () => { cleanupAllStreams(); process.exit(0); });
process.on('SIGTERM', () => { cleanupAllStreams(); process.exit(0); });

const activeStreams = new Map<string, Promise<void>>();
const runningFFmpegProcesses = new Map<string, ReturnType<typeof Bun.spawn>>();
const pendingUserStreams = new Map<string, Promise<void>>();

function getBaseUrl(req: Request): string {
  const publicUrl = Bun.env.PUBLIC_URL;
  if (publicUrl) return publicUrl;
  const proto = req.headers.get('x-forwarded-proto') || 'http';
  const host = req.headers.get('host') || 'localhost:3001';
  return `${proto}://${host}`;
}


const HLS_CONFIG = {
  segmentDuration: 4,
  targetLatency: 6,
  maxSegments: 0,
  videoCodec: "libx264",
  videoPreset: "veryfast",
  videoCRF: 23,
  audioCodec: "aac",
  audioBitrate: "128k",
  audioChannels: 2,
  audioSampleRate: 48000,
  videoFilters: "scale=-2:720:flags=lanczos",
};

interface SubtitleTrack {
  index: number;
  language?: string;
  title?: string;
  codec: string;
  fileName: string;
  url: string;
}

function waitForFile(filePath: string, timeoutMs = 60000): Promise<void> {
  return new Promise((resolve, reject) => {
    const start = Date.now();
    const checkInterval = 500;
    
    const interval = setInterval(() => {
      if (existsSync(filePath)) {
        if (filePath.endsWith('.m3u8')) {
          try {
            const stats = fs.statSync(filePath);
            const content = fs.readFileSync(filePath, 'utf8');
            if (stats.size > 0 && (content.includes('.ts') || content.includes('.vtt') || content.includes('#EXT-X-ENDLIST'))) {
              clearInterval(interval);
              resolve();
            }
          } catch (e) {
            // File not ready yet
          }
        } else {
          clearInterval(interval);
          resolve();
        }
      } else if (Date.now() - start > timeoutMs) {
        clearInterval(interval);
        reject(new Error(`Timeout waiting for file: ${filePath}`));
      }
    }, checkInterval);
  });
}

async function getFileInfo(infoHash: string, fileIndex: number) {
  const fileStream = getTorrentFile(infoHash, fileIndex);
  if (!fileStream) {
    throw new Error("File stream not available");
  }

  return new Promise<any>((resolve, reject) => {
    const ffprobe = Bun.spawn({
      cmd: [
        "ffprobe",
        "-v", "quiet",
        "-print_format", "json",
        "-show_streams",
        "-show_format",
        "-i", "pipe:0"
      ],
      stdin: "pipe",
      stdout: "pipe",
      stderr: "pipe",
    });

    let output = "";
    let errorOutput = "";

    (async () => {
      const decoder = new TextDecoder();
      for await (const chunk of ffprobe.stdout) {
        output += decoder.decode(chunk);
      }
    })();

    (async () => {
      const decoder = new TextDecoder();
      for await (const chunk of ffprobe.stderr) {
        errorOutput += decoder.decode(chunk);
      }
    })();

    let bytesRead = 0;
    const maxBytes = 50 * 1024 * 1024; // 50MB should be enough for analysis

    fileStream.on("data", (chunk) => {
      if (bytesRead < maxBytes) {
        const remainingBytes = maxBytes - bytesRead;
        const chunkToWrite = chunk.length > remainingBytes ? chunk.slice(0, remainingBytes) : chunk;
        ffprobe.stdin.write(chunkToWrite);
        bytesRead += chunkToWrite.length;
        
        if (bytesRead >= maxBytes) {
          ffprobe.stdin.end();
        }
      }
    });

    fileStream.on("end", () => {
      if (bytesRead < maxBytes) {
        ffprobe.stdin.end();
      }
    });

    fileStream.on("error", reject);

    ffprobe.exited.then((code) => {
      if (code === 0 && output) {
        try {
          const data = JSON.parse(output);
          resolve(data);
        } catch (e) {
          reject(new Error(`Failed to parse ffprobe output: ${e}`));
        }
      } else {
        reject(new Error(`ffprobe failed with code ${code}: ${errorOutput}`));
      }
    });
  });
}

async function createMasterPlaylistWithSubtitles(outputDir: string, subtitleTracks: SubtitleTrack[]) {
  const masterPlaylistPath = path.join(outputDir, "master.m3u8");
  
  let masterContent = `#EXTM3U
                        #EXT-X-VERSION:6
                        `;

  // Add subtitle media declarations
  for (const track of subtitleTracks) {
    masterContent += `#EXT-X-MEDIA:TYPE=SUBTITLES,GROUP-ID="subs",NAME="${track.title}",DEFAULT=${track.index === 0 ? 'YES' : 'NO'},AUTOSELECT=${track.index === 0 ? 'YES' : 'NO'},FORCED=NO,LANGUAGE="${track.language}",URI="${track.fileName}"
`;
  }

  // Add stream info with subtitle reference
  const subtitleRef = subtitleTracks.length > 0 ? ',SUBTITLES="subs"' : '';
  masterContent += `#EXT-X-STREAM-INF:BANDWIDTH=2500000,RESOLUTION=1280x720,CODECS="avc1.64001f,mp4a.40.2"${subtitleRef}
index.m3u8
`;

  await fs.promises.writeFile(masterPlaylistPath, masterContent);
  console.log(`[createMasterPlaylistWithSubtitles] Created master playlist with ${subtitleTracks.length} subtitle tracks`);
}

export async function handleHLSRequest(request: Request): Promise<Response> {
  try {
    const auth = await withAuth(request);
    if (auth instanceof Response) return auth;
    const { userId } = auth;

    const url = new URL(request.url);
    const [, , , infoHash, fileIndex, fileName] = url.pathname.split("/");
    if (!infoHash || !fileIndex) {
      return new Response("Missing infoHash or fileIndex", { status: 400 });
    }

    const streamKey = infoHash + fileIndex;
    const basePath = path.join("./tmp/hls", infoHash, fileIndex);

    // Handle segment/subtitle/playlist file requests
    if (fileName) {
      const filePath = path.join(basePath, fileName);

      if (existsSync(filePath)) {
        if (fileName.endsWith("_vtt.m3u8")) {
          const stats = await fs.promises.stat(filePath);
          if (stats.size === 0) {
            return new Response("Subtitle playlist not ready", { status: 404 });
          }
        }

        const fileStream = createReadStream(filePath);
        const webStream = new ReadableStream({
          start(controller) {
            fileStream.on("data", (chunk) => controller.enqueue(chunk));
            fileStream.on("end", () => controller.close());
            fileStream.on("error", (err) => controller.error(err));
          },
        });

        const contentType = getContentType(fileName);
        return new Response(webStream, {
          headers: {
            "Content-Type": contentType,
            "Cache-Control": fileName.endsWith(".m3u8")
              ? "no-cache, no-store, must-revalidate"
              : fileName.endsWith(".vtt")
              ? "public, max-age=3600"
              : "public, max-age=86400",
            "Access-Control-Allow-Origin": "*",
            "Access-Control-Allow-Headers": "Content-Type",
          },
        });
      } else {
        return new Response("File not found or not ready", { status: 404 });
      }
    }

    //  Wait for any pending stream operations for this user to complete
    const existingPendingPromise = pendingUserStreams.get(userId);
    if (existingPendingPromise) {
      try {
        await existingPendingPromise;
      } catch (error) {
        // Previous operation failed, continue with current request
        console.log(`[HLS] Previous pending operation failed for user ${userId}, continuing`);
      }
    }

    // Enforce one active stream per user
    const existing = await db
      .select()
      .from(activeStreamsTable)
      .where(eq(activeStreamsTable.userId, userId))
      .get();

    if (existing) {
      const currentKey = existing.streamKey;
      if (currentKey !== streamKey) {
        // Stop old process
        const oldProcess = runningFFmpegProcesses.get(currentKey);
        if (oldProcess) {
          oldProcess.kill("SIGTERM");
          runningFFmpegProcesses.delete(currentKey);
        }
        activeStreams.delete(currentKey);

        await db
          .delete(activeStreamsTable)
          .where(eq(activeStreamsTable.userId, userId))
          .run();
      } else {
        // Same stream: no action needed
        console.log(`[HLS] Same stream requested again for ${userId}`);
      }
    }

    // Start new stream if not already running 
    let streamPromise = activeStreams.get(streamKey);
    
    if (!activeStreams.has(streamKey)) {
    const userStreamPromise = (async () => {
      try {
        console.log(`[HLS] Starting FFmpeg process for ${streamKey}`);

        // Insert DB record early to lock
        try {
          await db.insert(activeStreamsTable).values({
            userId,
            streamKey,
            startedAt: Date.now(),
          });
        } catch (err: any) {
          if (err?.code === "SQLITE_CONSTRAINT_PRIMARYKEY") {
            console.warn(`[HLS] Duplicate active stream for user ${userId}, skipping insert`);
          } else {
            throw err;
          }
        }

        const ffmpegPromise = startFFmpegHLS(infoHash, Number(fileIndex), basePath, (proc) => {
          runningFFmpegProcesses.set(streamKey, proc);
        });

        activeStreams.set(streamKey, ffmpegPromise);
        await ffmpegPromise;

        await waitForFile(path.join(basePath, "index.m3u8"), 60000);

        // Auto cleanup
        setTimeout(() => {
          activeStreams.delete(streamKey);
          runningFFmpegProcesses.delete(streamKey);
          db.delete(activeStreamsTable).where(eq(activeStreamsTable.userId, userId)).run();
        }, 3 * 60 * 60 * 1000);
      } catch (error) {
        activeStreams.delete(streamKey);
        const proc = runningFFmpegProcesses.get(streamKey);
        if (proc) proc.kill("SIGTERM");
        runningFFmpegProcesses.delete(streamKey);
        await db.delete(activeStreamsTable).where(eq(activeStreamsTable.userId, userId)).run();
        throw error;
      } finally {
        pendingUserStreams.delete(userId);
      }
    })();

    pendingUserStreams.set(userId, userStreamPromise);
    activeStreams.set(streamKey, userStreamPromise);
    streamPromise = userStreamPromise;

    }

    // Wait for the FFmpeg process to start 
    try {
      await streamPromise;
    } catch (error) {
      console.error(`[HLS] Failed to start stream ${streamKey}:`, error);
      return new Response("Failed to start stream: " + (error as Error).message, {
        status: 500,
      });
    }

    //  Wait for index.m3u8 to appear
    const playlistPath = path.join(basePath, "index.m3u8");
    await waitForFile(playlistPath, 60000);

    //  Handle subtitles
    const subtitleTracks: SubtitleTrack[] = [];
    try {
      const files = await fs.promises.readdir(basePath);
      const subtitlePlaylistFiles = files.filter((f) => f.endsWith("_vtt.m3u8")).sort();

      for (const file of subtitlePlaylistFiles) {
        const stats = await fs.promises.stat(path.join(basePath, file));
        if (stats.size > 0) {
          const match = file.match(/^index(\d+)?_vtt\.m3u8$/);
          const index = match ? parseInt(match[1] || "0") : 0;
          subtitleTracks.push({
            index,
            title: index === 0 ? "Subtitles" : `Subtitle ${index + 1}`,
            codec: "webvtt",
            language: "und",
            fileName: file,
            url: `${getBaseUrl(request)}/api/hls/${infoHash}/${fileIndex}/${file}`,
          });
        }
      }

      if (subtitleTracks.length > 0) {
        await createMasterPlaylistWithSubtitles(basePath, subtitleTracks);
      }
    } catch (err) {
      console.warn("[HLS] Subtitle check error:", err);
    }

    if (!fileName) {
      const info = getTorrentInfo(infoHash);
      const fileNameResolved = info?.files?.[Number(fileIndex)]?.name || "Unknown";
      await saveTorrentEntry(userId, infoHash, fileIndex, fileNameResolved);
    }

    return new Response(
      JSON.stringify({
        playlistUrl:
          subtitleTracks.length > 0
            ? `${getBaseUrl(request)}/api/hls/${infoHash}/${fileIndex}/master.m3u8`
            : `${getBaseUrl(request)}/api/hls/${infoHash}/${fileIndex}/index.m3u8`,
        segmentDuration: 4,
        targetLatency: 6,
        subtitles: subtitleTracks,
      }),
      {
        status: 200,
        headers: {
          "Content-Type": "application/json",
          "Access-Control-Allow-Origin": "*",
        },
      }
    );
  } catch (e) {
    console.error("[handleHLSRequest error]", (e as Error).message);
    return new Response("Failed to start stream: " + (e as Error).message, {
      status: 500,
    });
  }
}

async function startFFmpegHLS(
  infoHash: string,
  fileIndex: number,
  outputDir: string,
  onStart?: (proc: ReturnType<typeof Bun.spawn>) => void
): Promise<void>  {
  console.log(`[startFFmpegHLS] Creating output directory: ${outputDir}`);
  await fs.promises.mkdir(outputDir, { recursive: true });

  const indexM3u8Path = path.join(outputDir, "index.m3u8");
  const masterM3u8Path = path.join(outputDir, "master.m3u8");

  // Get a list of existing files in the output directory
  let existingFiles: string[] = [];
  try {
    existingFiles = await fs.promises.readdir(outputDir);
  } catch (e: any) {
    console.warn(`[startFFmpegHLS] Could not read directory ${outputDir} for cleanup: ${e.message}`);
  }

  // Files to specifically delete on restart
  const filesToDelete = [
    indexM3u8Path,
    masterM3u8Path,
    ...existingFiles.filter(f => f.startsWith('subtitle_') && f.endsWith('.vtt')) // Add all subtitle VTTs
  ];

  for (const filePath of filesToDelete) {
    const fullPath = path.join(outputDir, filePath); // Ensure full path if filtering by name
    if (existsSync(fullPath)) {
      console.log(`[startFFmpegHLS] Deleting old file: ${fullPath}`);
      await fs.promises.unlink(fullPath).catch(e => console.warn(`Failed to delete old file ${fullPath}: ${e.message}`));
    }
  }
  const fileStream = getTorrentFile(infoHash, fileIndex);
  if (!fileStream) throw new Error("Torrent file stream not found");

  // Get file info to detect subtitle streams
  let subtitleStreams: any[] = [];
  try {
    const fileInfo = await getFileInfo(infoHash, fileIndex);
    subtitleStreams = fileInfo.streams?.filter((s: any) => s.codec_type === "subtitle") || [];
    console.log(`[startFFmpegHLS] Found ${subtitleStreams.length} subtitle streams`);
  } catch (error) {
    console.error("[startFFmpegHLS] Error analyzing file:", error);
  }

  // Build FFmpeg command
  const ffmpegArgs = [
    "ffmpeg",
    "-hide_banner",
    "-loglevel", "info",
    
    // Input options
    "-i", "pipe:0",
    "-analyzeduration", "10000000",
    "-probesize", "10000000",
    "-fflags", "+genpts",
    
    // Video encoding
    "-c:v", HLS_CONFIG.videoCodec,
    "-preset", HLS_CONFIG.videoPreset,
    "-crf", HLS_CONFIG.videoCRF.toString(),
    "-maxrate", "2500k",
    "-bufsize", "5000k",
    "-vf", HLS_CONFIG.videoFilters,
    "-g", String(Math.round(30 * HLS_CONFIG.segmentDuration)),
    "-keyint_min", String(Math.round(30 * HLS_CONFIG.segmentDuration)),
    "-sc_threshold", "0",
    "-force_key_frames", `expr:gte(t,n_forced*${HLS_CONFIG.segmentDuration})`,
    
    // Audio encoding
    "-c:a", HLS_CONFIG.audioCodec,
    "-b:a", HLS_CONFIG.audioBitrate,
    "-ac", HLS_CONFIG.audioChannels.toString(),
    "-ar", HLS_CONFIG.audioSampleRate.toString(),
    
    // Main HLS output
    "-f", "hls",
    "-hls_time", HLS_CONFIG.segmentDuration.toString(),
    "-hls_list_size", HLS_CONFIG.maxSegments.toString(),
    "-hls_flags", "delete_segments+append_list+independent_segments",
    "-hls_segment_type", "mpegts",
    "-hls_segment_filename", path.join(outputDir, "segment_%03d.ts"),
    "-start_number", "0",
    "-hls_allow_cache", "0",
    path.join(outputDir, "index.m3u8")
  ];

  // Add subtitle extraction for each detected stream
  subtitleStreams.forEach((stream, index) => {
    ffmpegArgs.push(
      "-map", `0:s:${index}?`,
      "-c:s", "webvtt",
      "-f", "webvtt",
      path.join(outputDir, `subtitle_${index}.vtt`)
    );
  });

  console.log(`[startFFmpegHLS] Starting FFmpeg with subtitle extraction for ${subtitleStreams.length} tracks`);

  const ffmpeg = Bun.spawn({
    cmd: ffmpegArgs,
    stdin: "pipe",
    stdout: "pipe",
    stderr: "pipe",
    onExit(proc, code, signal) {
    runningFFmpegProcesses.delete(streamKey);
    console.log(`[startFFmpegHLS] FFmpeg exited with code ${code}, signal ${signal}`);
    
    cleanupOldSegments(outputDir).catch(console.error);
  }
  });

  const streamKey = infoHash + fileIndex;
  runningFFmpegProcesses.set(streamKey, ffmpeg);

  // Handle FFmpeg stderr output
  (async () => {
    const decoder = new TextDecoder();
    for await (const chunk of ffmpeg.stderr) {
      const output = decoder.decode(chunk);
      console.log("[FFmpeg]", output.trim());
    }
  })();

  // Pipe torrent stream to FFmpeg with proper cleanup
  pipeToSink(fileStream, ffmpeg.stdin).catch((e) => {
      console.error("[pipeToSink error]", e);
      ffmpeg.kill('SIGKILL'); // Force kill on pipe failure
      runningFFmpegProcesses.delete(streamKey);
  });

  // Also destroy the torrent stream if FFmpeg exits early
  ffmpeg.exited.then(() => {
      fileStream.destroy();
  });

}

async function pipeToSink(readStream: import("stream").Readable, sink: Bun.FileSink): Promise<void> {
    return new Promise((resolve, reject) => {
        let totalBytes = 0;
        let lastLogTime = Date.now();

        readStream.on("data", (chunk) => {
            totalBytes += chunk.length;
            const now = Date.now();
            if (now - lastLogTime > 5000) {
                console.log(`[pipeToSink] Progress: ${Math.round(totalBytes / 1024 / 1024)}MB piped`);
                lastLogTime = now;
            }

            try {
                sink.write(chunk);
            } catch (e: any) {
                // CRITICAL FIX: Ignore EPIPE (FFmpeg exited normally)
                if (e.code === 'EPIPE' || e.code === 'ERR_STREAM_DESTROYED') {
                    console.log(`[pipeToSink] Sink closed (FFmpeg exited), stopping pipe`);
                    readStream.destroy();
                    resolve(); // Not an error
                } else {
                    console.error("[pipeToSink] Write error:", e);
                    readStream.destroy();
                    reject(e);
                }
            }
        });

        readStream.on("end", () => {
            console.log(`[pipeToSink] Stream ended, total: ${Math.round(totalBytes / 1024 / 1024)}MB`);
            try {
                sink.end?.();
            } catch (e) {
                // Ignore end() errors
            }
            resolve();
        });

        readStream.on("error", (err) => {
            console.error("[pipeToSink] Read stream error:", err);
            readStream.destroy();
            reject(err);
        });
    });
}


async function cleanupOldSegments(outputDir: string) {
  try {
    const files = await fs.promises.readdir(outputDir);
    const segmentFiles = files.filter(f =>
      (f.startsWith("segment_") && f.endsWith(".ts")) || // Existing video segments
      (f.match(/^index(\d+)?\.vtt$/)) // Add subtitle VTT segments (e.g., index.vtt, index0.vtt, index1.vtt, etc.)
    );
    
    if (HLS_CONFIG.maxSegments > 0 && segmentFiles.length > HLS_CONFIG.maxSegments + 2) {
      const toDelete = segmentFiles
        .sort() // Sort to get oldest first
        .slice(0, segmentFiles.length - HLS_CONFIG.maxSegments - 2);
      
      for (const file of toDelete) {
        await fs.promises.unlink(path.join(outputDir, file));
        // console.log(`[cleanupOldSegments] Deleted: ${path.join(outputDir, file)}`); // Uncomment for debugging
      }
    }
  } catch (e) {
    console.error("[cleanupOldSegments] Error cleaning up segments:", e);
  }
}
function getContentType(fileName: string): string {
  if (fileName.endsWith(".m3u8")) {
    return "application/vnd.apple.mpegurl";
  } else if (fileName.endsWith(".ts")) {
    return "video/MP2T";
  } else if (fileName.endsWith(".mp4")) {
    return "video/mp4";
  } else if (fileName.endsWith(".vtt")) {
    return "text/vtt";
  } else if (fileName.endsWith(".srt")) {
    return "application/x-subrip";
  }
  return "application/octet-stream";
}

export async function stopHLSStream(infoHash: string, fileIndex: number) {
  const streamKey = infoHash + fileIndex;
  const process = runningFFmpegProcesses.get(streamKey);
  
  if (process) {
    console.log(`[stopHLSStream] Stopping stream ${streamKey}`);
    process.kill();
    runningFFmpegProcesses.delete(streamKey);
    activeStreams.delete(streamKey);

  }
}

export function cleanupAllStreams() {
  console.log(`[cleanup] Stopping ${runningFFmpegProcesses.size} active streams`);
  
  for (const [key, process] of runningFFmpegProcesses) {
    process.kill();
  }
  
  runningFFmpegProcesses.clear();
  activeStreams.clear();
}