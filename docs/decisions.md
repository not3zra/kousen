# Architectural Decisions

**Last Updated:** 2026-06-24

This document records significant architectural decisions found in the kōsen codebase. Each decision includes the status, evidence from the code, and observable tradeoffs.

---

## Decision 1: Bun as Backend Runtime

**Status:** Active

**Decision:** Use Bun v1.0+ as the backend JavaScript runtime instead of Node.js or Deno.

**Evidence:**
- `backend/package.json` specifies Bun-specific dependencies (`bun-types`, `@types/bun`)
- Server uses native Bun HTTP API: `Bun.serve()` in `index.ts:31`
- Process spawning uses `Bun.spawn()` for FFmpeg operations (e.g., `hls.ts:78`)
- Start script: `"start": "bun run ./index.ts"` (package.json:25)
- Dockerfile uses `FROM oven/bun:latest` (docker/Dockerfile.backend:1)

**Tradeoffs:**

*Advantages (observed):*
- Native TypeScript execution without transpilation
- Built-in fast SQLite support (used with Drizzle)
- Faster startup time for development (`bun --watch`)
- Native file I/O and streaming primitives

*Disadvantages (observable):*
- Smaller ecosystem compared to Node.js (may affect package compatibility)
- Bun-specific APIs create runtime lock-in (`Bun.serve`, `Bun.spawn`, `Bun.env`)
- Less mature than Node.js (potential stability concerns)
- Community support and documentation more limited

---

## Decision 2: Dual Streaming Strategy (MP4 Direct + HLS Transcoding)

**Status:** Active

**Decision:** Implement two distinct streaming paths: direct byte-range streaming for MP4 files and FFmpeg-based HLS transcoding for other formats.

**Evidence:**
- File type detection in `lib/utils.ts` (functions: `isStreamableVideo`, `requiresTranscoding`)
- Two separate player components:
  - `VideoPlayer.tsx` for MP4 (lines 27-957)
  - `HLSPlayer.tsx` for MKV/AVI/MOV (lines 18-892)
- Route selection logic in `player/[infoHash]/[fileIndex]/page.tsx:130-143`:
  ```typescript
  {!requiresTranscoding(selectedFile.name) ? (
    <VideoPlayer ... />
  ) : (
    <HlsPlayerComponent ... />
  )}
  ```
- Two backend endpoints: `/api/stream` (direct) and `/api/hls` (transcoded)

**Tradeoffs:**

*Advantages:*
- MP4 files play instantly with zero transcoding overhead
- MP4 seeking is instantaneous (HTTP range requests)
- Bandwidth efficient for MP4 (no re-encoding)
- Broader format support via HLS transcoding

*Disadvantages:*
- Increased code complexity (two complete implementations)
- Inconsistent user experience between formats
- HLS has 4-10 second startup delay (transcoding initial segments)
- HLS seeking limited to buffered content initially
- CPU-intensive transcoding for non-MP4 formats
- More failure modes to handle

---

## Decision 3: HTTP-Only Cookie JWT Sessions

**Status:** Active

**Decision:** Store JWT tokens in HTTP-only cookies with 4-hour expiration instead of localStorage or sessionStorage.

**Evidence:**
- JWT creation in `auth/auth.ts:41`:
  ```typescript
  return jwt.sign({userId:uMatch.id, username:uMatch.username}, JWT_SECRET, {expiresIn: "4h"});
  ```
- Cookie parsing in `auth/auth.ts:46-50`:
  ```typescript
  const cookie = req.headers.get("cookie");
  const token = cookie.split(";").find(c => c.trim().startsWith("authToken="))?.split("=")[1];
  ```
- Set-Cookie header in auth response (inferred from cookie-based retrieval)
- Credentials mode in API requests: `credentials: 'include'` (e.g., `hls.ts:58`, `HLSPlayer.tsx:220`)

**Tradeoffs:**

*Advantages:*
- XSS protection (JavaScript cannot access HTTP-only cookies)
- Automatic cookie inclusion in same-origin requests
- Standard browser security mechanisms apply

*Disadvantages:*
- CSRF vulnerability if not mitigated (no CSRF token observed in code)
- Cannot share token across subdomains easily
- Logout requires server roundtrip (cannot just delete from localStorage)
- 4-hour expiration requires re-login (no refresh token mechanism observed)

---

## Decision 4: Single Active Stream Per User

**Status:** Active

**Decision:** Enforce one concurrent video stream per user account to prevent resource exhaustion.

**Evidence:**
- Database schema in `db/schema.ts:19-23`:
  ```typescript
  export const activeStreams = sqliteTable("active_streams", {
    userId: text("user_id").primaryKey().references(() => users.id),
    streamKey: text("stream_key").notNull(),
    startedAt: integer("started_at").notNull(),
  });
  ```
  - `userId` as primary key enforces one row per user
- Stream enforcement in `hls.ts:237-262`:
  ```typescript
  const existing = await db.select().from(activeStreamsTable)
    .where(eq(activeStreamsTable.userId, userId)).get();
  
  if (existing) {
    const currentKey = existing.streamKey;
    if (currentKey !== streamKey) {
      const oldProcess = runningFFmpegProcesses.get(currentKey);
      if (oldProcess) {
        oldProcess.kill("SIGTERM");
        runningFFmpegProcesses.delete(currentKey);
      }
  ```

**Tradeoffs:**

*Advantages:*
- Prevents single user from spawning unlimited FFmpeg processes
- Controls CPU usage per user
- Prevents disk space exhaustion from concurrent HLS segments
- Simpler resource tracking

*Disadvantages:*
- Poor multi-device experience (cannot watch on phone and TV simultaneously)
- Switching videos kills previous stream (no background buffering)
- Family sharing scenarios not supported
- User may lose stream if accidentally opens player in another tab

---

## Decision 5: 30-Minute Idle Torrent Cleanup

**Status:** Active

**Decision:** Automatically remove torrents that have been idle (no access) for 30 minutes, checked every 5 minutes.

**Evidence:**
- Cleanup interval in `torrentHandler.ts:422-432`:
  ```typescript
  setInterval(() => {
    const IDLE_TIMEOUT = 30 * 60 * 1000; // 30 minutes
    const now = Date.now();
    
    for (const [hash, lastActive] of lastAccessed.entries()) {
      if (now - lastActive > IDLE_TIMEOUT) {
        console.log(`[Cleanup] Torrent ${hash} idle >30m. Removing.`);
        removeTorrent(hash);
      }
    }
  }, 5 * 60 * 1000); // Every 5 minutes
  ```
- Last access tracking on every file request:
  - `torrentHandler.ts:334`: `lastAccessed.set(infoHash, Date.now());`
  - `torrentHandler.ts:150`: `lastAccessed.set(engine.infoHash, Date.now());`

**Tradeoffs:**

*Advantages:*
- Prevents disk space exhaustion from abandoned torrents
- Automatic cleanup without manual intervention
- Frees bandwidth (stops seeding unused torrents)
- No persistent storage required for temporary content

*Disadvantages:*
- Re-download required if user returns after 30 minutes
- Pausing a video for >30 minutes loses progress in torrent download
- No way to "pin" torrents for later viewing
- 5-minute check interval means cleanup can happen 30-35 minutes after last access
- Kills healthy downloads if user is just buffering ahead

---

## Decision 6: SQLite as Primary Database

**Status:** Active

**Decision:** Use SQLite with Drizzle ORM for all persistent data storage.

**Evidence:**
- Schema definition in `db/schema.ts:1`:
  ```typescript
  import { sqliteTable, text, integer } from "drizzle-orm/sqlite-core";
  ```
- Three tables defined: `users`, `torrents`, `activeStreams`
- Database initialization (inferred from `db/init.ts` existence)
- Docker volume mount: `./data:/app/data` (docker-compose.yml:9)

**Tradeoffs:**

*Advantages:*
- Zero-configuration database (no separate service)
- File-based storage (easy backup via volume)
- ACID transactions for data integrity
- Type-safe queries via Drizzle ORM
- Low memory footprint
- Suitable for single-node deployment

*Disadvantages:*
- No horizontal scaling (file-based locking)
- Limited concurrent write performance
- No replication or high availability
- Manual backup strategy required
- Database grows indefinitely (no automatic watch history pruning)
- Migrations must be managed manually

---

## Decision 7: NGINX as Unified Entry Point

**Status:** Active

**Decision:** Route all traffic through NGINX on port 8080, proxying to frontend (3000) and backend (3001) based on path.

**Evidence:**
- Configuration in `nginx/default.conf:23-59`:
  ```nginx
  server {
    listen 8080;
    
    location /api/ {
      proxy_pass http://backend:3001;
      proxy_buffering off;
    }
    
    location / {
      proxy_pass http://frontend:3000;
    }
  }
  ```
- Docker Compose exposes only port 8080 (docker-compose.yml:29-30):
  ```yaml
  nginx:
    ports:
      - "8080:8080"
  ```
- Frontend/backend containers not exposed to host

**Tradeoffs:**

*Advantages:*
- Single public port simplifies firewall rules
- Gzip compression for text assets (nginx/default.conf:20-21)
- Buffering disabled for video routes reduces latency (line 44)
- WebSocket upgrade support (lines 55-57)
- Can add SSL termination at single point
- Frontend/backend decoupling (can change ports internally)

*Disadvantages:*
- Additional network hop adds latency
- Single point of failure
- More complex deployment (three containers vs two)
- Debugging requires understanding proxy layer
- No load balancing (single upstream backend)

---

## Decision 8: 4-Second HLS Segment Duration

**Status:** Active

**Decision:** Generate HLS video segments with 4-second duration.

**Evidence:**
- Configuration in `hls.ts:18-30`:
  ```typescript
  const HLS_CONFIG = {
    segmentDuration: 4,
    targetLatency: 6,
    // ...
  };
  ```
- FFmpeg flag in `hls.ts:474`:
  ```typescript
  "-hls_time", HLS_CONFIG.segmentDuration.toString(),
  ```

**Tradeoffs:**

*Advantages:*
- Lower startup latency (4 seconds vs 10+ for larger segments)
- More granular seeking (4-second boundaries)
- Faster recovery from buffering events
- Better responsiveness to user interactions

*Disadvantages:*
- More HTTP requests (higher overhead)
- More segment files on disk
- Slightly lower compression efficiency (more keyframes)
- More frequent playlist updates
- Higher server CPU for segment generation

---

## Decision 9: In-Memory Torrent State Management

**Status:** Active

**Decision:** Store all active torrent engines and metadata in in-memory Maps rather than persisting to database.

**Evidence:**
- Data structures in `torrentHandler.ts:30-34`:
  ```typescript
  export const activeEngines = new Map<string, TorrentStream.TorrentEngine>();
  export const lastAccessed = new Map<string, number>();
  const torrentInfoMap = new Map<string, TorrentInfo>();
  const handledIdleEvents = new Set<string>();
  export const torrentEvents = new EventEmitter();
  ```
- No database persistence of torrent state
- Process exit cleanup in `torrentHandler.ts:403-419` clears all maps

**Tradeoffs:**

*Advantages:*
- Fast access (no database queries)
- No serialization overhead
- Simpler state management
- Event-driven architecture via EventEmitter

*Disadvantages:*
- State lost on process restart (all active streams interrupted)
- No persistence for debugging (cannot inspect state post-crash)
- Memory usage grows with active torrents
- No state sharing across multiple backend instances
- Torrent re-download required after restart

---

## Decision 10: 720p Fixed Transcoding Quality

**Status:** Active

**Decision:** Transcode all non-MP4 videos to 720p resolution with CRF 23 quality.

**Evidence:**
- Configuration in `hls.ts:18-30`:
  ```typescript
  const HLS_CONFIG = {
    videoCodec: "libx264",
    videoPreset: "veryfast",
    videoCRF: 23,
    audioCodec: "aac",
    audioBitrate: "128k",
    videoFilters: "scale=-2:720:flags=lanczos",
  };
  ```
- FFmpeg command in `hls.ts:455-460`:
  ```typescript
  "-c:v", HLS_CONFIG.videoCodec,
  "-preset", HLS_CONFIG.videoPreset,
  "-crf", HLS_CONFIG.videoCRF.toString(),
  "-vf", HLS_CONFIG.videoFilters,
  ```

**Tradeoffs:**

*Advantages:*
- Consistent output quality across all sources
- Reasonable balance between quality and bandwidth
- Faster encoding with "veryfast" preset
- Lower storage requirements for HLS segments

*Disadvantages:*
- Downscales 1080p+ content (quality loss)
- No quality options for users
- Cannot leverage adaptive bitrate streaming
- Fixed settings may not suit all content types (animation vs live action)
- Mobile users waste bandwidth on 720p
- Desktop users cannot get higher quality

---

## Decision 11: Separate Player Components

**Status:** Active

**Decision:** Implement two completely separate React player components (VideoPlayer.tsx and HLSPlayer.tsx) rather than a unified player with runtime switching.

**Evidence:**
- Two files: `components/VideoPlayer.tsx` (957 lines) and `components/HLSPlayer.tsx` (892 lines)
- Conditional rendering in `player/[infoHash]/[fileIndex]/page.tsx:130-143`:
  ```typescript
  {!requiresTranscoding(selectedFile.name) ? (
    <VideoPlayer
      infoHash={infoHash}
      fileIndex={selectedFile.originalIndex}
      fileName={selectedFile.name}
      allTorrentFiles={torrentInfo.files}
    />
  ) : (
    <HlsPlayerComponent
      infoHash={infoHash}
      fileIndex={selectedFile.originalIndex}
      fileName={selectedFile.name}
    />
  )}
  ```
- No shared base player component

**Tradeoffs:**

*Advantages:*
- Clear separation of concerns (native video vs Hls.js)
- No conditional logic within player (simpler to reason about)
- Can optimize each player for its specific use case
- Easier to maintain independent codepaths

*Disadvantages:*
- Significant code duplication (~800 lines of similar logic)
- UI inconsistencies possible (must maintain parity manually)
- Bug fixes must be applied twice
- Shared features (subtitles, progress tracking) implemented separately
- Higher maintenance burden

---

## Decision 12: Client-Side Video Progress Tracking

**Status:** Active

**Decision:** Track video playback position on the client side and periodically sync to backend, rather than using video element events server-side.

**Evidence:**
- Custom hook in `hooks/useVideoProgress.ts:1-39`
- Progress save interval: 10 seconds (`useVideoProgress.ts:9`)
- Only saves if video position > 10 seconds (`useVideoProgress.ts:21`)
- Backend endpoint: `/api/progress` (routes/progress.ts)
- Backend endpoint: `/api/continue` (routes/continue.ts)
- Hook usage in both players:
  - `VideoPlayer.tsx:37`: `useVideoProgress(videoRef, infoHash, fileIndex);`
  - `HLSPlayer.tsx:44`: `useVideoProgress(videoRef, infoHash, fileIndex);`

**Implementation Details:**
```typescript
const handleTimeUpdate = () => {
  const currentTime = Math.floor(video.currentTime);
  const now = Date.now();
  
  if (currentTime > 10 && now - lastSavedTime.current > debounceDelay) {
    fetch(`${BACKEND_URL}/api/progress`, {
      method: "POST",
      body: JSON.stringify({ infoHash, fileIndex, position: currentTime }),
    });
    lastSavedTime.current = now;
  }
};
```

**Tradeoffs:**

*Advantages:*
- No server-side video processing overhead
- Works with both direct streaming and HLS
- Client has full control over timing (can adjust interval)
- Reduces server requests (batched updates vs per-frame events)
- Skips saving initial 10 seconds (avoids false starts)

*Disadvantages:*
- Progress lost if user closes tab before sync
- 10-second delay means up to 10 seconds of progress lost
- Network issues prevent progress saving
- No server-side analytics on watch patterns
- Client-side tracking can be manipulated

---

## Decision 13: torrent-stream Library for P2P

**Status:** Active

**Decision:** Use the `torrent-stream` npm package for BitTorrent client functionality rather than alternatives like WebTorrent or lower-level implementations.

**Evidence:**
- Import in `torrentHandler.ts:3-4`:
  ```typescript
  import torrentStream from 'torrent-stream';
  import { type Torrent } from 'torrent-stream';
  ```
- Engine creation in `torrentHandler.ts:144-148`:
  ```typescript
  const engine = torrentStream(magnetLink, {
    path: torrentDir,
    tmp: tmpPath,
    verify: false,
  });
  ```
- Package dependency in `backend/package.json:22`:
  ```json
  "torrent-stream": "^1.2.1"
  ```

**Tradeoffs:**

*Advantages:*
- Stream-based API fits naturally with video streaming
- Node.js/Bun compatible (no browser requirement)
- Mature library with DHT and tracker support
- File selection/deselection for selective downloading

*Disadvantages:*
- Last updated 7+ years ago (potential maintenance concern)
- No WebRTC support (limited to TCP/UDP peers)
- Verification disabled (`verify: false`) - integrity risk
- Less active than WebTorrent
- No built-in encryption support

---

## Decision 14: JWT Secret from Environment Variable

**Status:** Active

**Decision:** Read JWT signing secret from environment variable without fallback or validation.

**Evidence:**
- Secret retrieval in `auth/auth.ts:10`:
  ```typescript
  const JWT_SECRET = Bun.env.JWT_SECRET!
  ```
- Non-null assertion operator (`!`) assumes variable exists
- No default value or validation code

**Tradeoffs:**

*Advantages:*
- Keeps secrets out of source code
- Follows 12-factor app methodology
- Easy to change secret per environment

*Disadvantages:*
- Application crashes if JWT_SECRET not set (uncaught error)
- No warning or helpful error message
- Development experience poor (must set env var to run)
- No secret rotation mechanism
- Non-null assertion hides potential runtime error

---

## Decision 15: FFmpeg Transcoding Without Hardware Acceleration

**Status:** Active

**Decision:** Use software-based video encoding (libx264) without GPU acceleration.

**Evidence:**
- Codec selection in `hls.ts:22-23`:
  ```typescript
  videoCodec: "libx264",
  videoPreset: "veryfast",
  ```
- FFmpeg command in `hls.ts:455`:
  ```typescript
  "-c:v", HLS_CONFIG.videoCodec,  // libx264, not h264_nvenc or h264_vaapi
  ```
- No hardware acceleration flags in FFmpeg invocation

**Tradeoffs:**

*Advantages:*
- Works on any hardware (no GPU requirement)
- Consistent quality across deployments
- No driver or hardware compatibility issues
- Simpler Docker image (no NVIDIA or VAAPI setup)

*Disadvantages:*
- Much slower encoding (CPU-bound)
- Higher CPU usage and thermal output
- Limits concurrent streams (CPU bottleneck)
- Higher power consumption
- "veryfast" preset trades quality for speed

---

## Decision 16: Automatic Subtitle Extraction

**Status:** Active

**Decision:** Automatically extract embedded subtitle tracks from video files during transcoding without user opt-in.

**Evidence:**
- Subtitle detection in `hls.ts:433-440`:
  ```typescript
  try {
    const fileInfo = await getFileInfo(infoHash, fileIndex);
    subtitleStreams = fileInfo.streams?.filter((s: any) => s.codec_type === "subtitle") || [];
    console.log(`[startFFmpegHLS] Found ${subtitleStreams.length} subtitle streams`);
  } catch (error) {
    console.error("[startFFmpegHLS] Error analyzing file:", error);
  }
  ```
- FFmpeg mapping in `hls.ts:485-492`:
  ```typescript
  subtitleStreams.forEach((stream, index) => {
    ffmpegArgs.push(
      "-map", `0:s:${index}?`,
      "-c:s", "webvtt",
      "-f", "webvtt",
      path.join(outputDir, `subtitle_${index}.vtt`)
    );
  });
  ```

**Tradeoffs:**

*Advantages:*
- Subtitles automatically available without user action
- No separate subtitle upload workflow
- Preserves accessibility features from source
- WebVTT format browser-compatible

*Disadvantages:*
- Increases transcoding time
- Extra disk space for subtitle files
- May extract unwanted tracks (commentary, descriptions)
- No language selection (extracts all tracks)
- Extraction may fail silently (error caught but processing continues)

---

## Decision 17: 3-Hour HLS Stream Timeout

**Status:** Active

**Decision:** Automatically terminate HLS transcoding streams after 3 hours regardless of activity.

**Evidence:**
- Timeout configuration in `hls.ts:297-301`:
  ```typescript
  // Auto cleanup
  setTimeout(() => {
    activeStreams.delete(streamKey);
    runningFFmpegProcesses.delete(streamKey);
    db.delete(activeStreamsTable).where(eq(activeStreamsTable.userId, userId)).run();
  }, 3 * 60 * 60 * 1000);
  ```

**Tradeoffs:**

*Advantages:*
- Prevents infinite FFmpeg processes
- Reasonable duration for typical movies (most under 3 hours)
- Automatic cleanup without manual intervention
- Protects against connection leaks

*Disadvantages:*
- Cuts off long content (extended editions, documentaries)
- Stream dies even if user is actively watching
- No warning to user before termination
- Fixed timeout regardless of content length
- 3 hours arbitrary (no adaptive logic based on file duration)

---

## Decision 18: Delete Segments Flag in HLS

**Status:** Active

**Decision:** Use FFmpeg's `delete_segments` flag to automatically remove old HLS segments during generation.

**Evidence:**
- FFmpeg flag in `hls.ts:476`:
  ```typescript
  "-hls_flags", "delete_segments+append_list+independent_segments",
  ```

**Tradeoffs:**

*Advantages:*
- Automatic disk space management
- No manual cleanup required during streaming
- Prevents disk exhaustion from long streams
- Minimal disk usage (only buffered segments)

*Disadvantages:*
- Cannot rewind beyond recent segments
- Rewatching requires re-transcoding
- No caching for repeated views
- User cannot download complete file
- Seeking backward limited to segment retention window

---

## Decision 19: Drizzle ORM Over Raw SQL

**Status:** Active

**Decision:** Use Drizzle ORM for all database operations rather than raw SQL queries.

**Evidence:**
- Schema definition in `db/schema.ts`:
  ```typescript
  import { sqliteTable, text, integer } from "drizzle-orm/sqlite-core";
  ```
- Query examples in `hls.ts:237-241`:
  ```typescript
  const existing = await db
    .select()
    .from(activeStreamsTable)
    .where(eq(activeStreamsTable.userId, userId))
    .get();
  ```
- Package dependency in `backend/package.json:17`:
  ```json
  "drizzle-orm": "^0.44.7"
  ```

**Tradeoffs:**

*Advantages:*
- Type-safe queries (compile-time error checking)
- SQL injection prevention
- Better IDE autocomplete
- Schema as code (single source of truth)
- Easier refactoring (rename columns safely)

*Disadvantages:*
- Additional abstraction layer
- Learning curve for ORM syntax
- Complex queries may be harder to express
- Performance overhead (though minimal for SQLite)
- Debugging requires understanding ORM query generation

---

## Decisions Not Found in Codebase

The following common architectural decisions were **not explicitly made** or evidence was insufficient:

1. **Rate Limiting:** No rate limiting middleware or configuration found
2. **CSRF Protection:** No CSRF token validation observed
3. **Password Requirements:** No password strength validation visible
4. **API Versioning:** No version prefixes in routes (e.g., `/api/v1/`)
5. **Logging Strategy:** Console.log used but no structured logging library
6. **Error Tracking:** No Sentry/error tracking service integration
7. **Metrics/Monitoring:** No Prometheus or metrics export
8. **Health Check Details:** `/api/health` endpoint exists but implementation not inspected
9. **Backup Strategy:** No automated backup system observed
10. **Secret Rotation:** No mechanism for rotating JWT_SECRET
11. **Database Migrations:** Manual schema changes required (no migration framework like Flyway or Drizzle Kit)

---

## Clarifications from Codebase Review

1. **Database Initialization:**
   - `db/init.ts` is a simple one-time schema setup script
   - Uses raw SQL with `CREATE TABLE IF NOT EXISTS`
   - No migration framework - schema changes require manual SQL execution
   - Three tables: users, torrents, active_streams

2. **Subtitle Language Selection:**
   - SRT subtitles hardcoded to `srclang: 'en'` (`VideoPlayer.tsx:88`)
   - For HLS extracted subtitles, likely uses first available track or pattern matching for English
   - No sophisticated language detection logic

3. **Sequential Piece Downloading:**
   - Handled internally by the torrent-stream library
   - Application uses `file.select()` and `file.deselect()` to indicate interest
   - Library manages piece prioritization for sequential playback

4. **Video Progress Tracking:**
   - Confirmed 10-second debounce interval (`useVideoProgress.ts:9`)
   - Only saves progress after 10 seconds of playback
   - Uses `timeupdate` event on video element

## Areas Requiring Further Investigation

1. **FFmpeg Process Lifecycle:**
   - EPIPE error handling suggests graceful shutdown (hls.ts:551-556)
   - Process spawning and cleanup can be inferred from `hls.ts` implementation
   - Zombie process prevention mechanism not evident

2. **User Session Refresh:**
   - 4-hour JWT expiration observed
   - No refresh token mechanism visible
   - Unclear how long-running streams handle token expiration

---

**Documentation Status:** Based on code inspection as of 2026-06-24. Only decisions with direct code evidence are documented. Speculative rationale has been removed.
