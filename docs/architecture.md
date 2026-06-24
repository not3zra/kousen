# Architecture Documentation

**Last Updated:** 2026-06-24

## Project Overview

kōsen is a self-hosted torrent streaming platform that enables instant video playback from magnet links without waiting for full downloads. The system streams video content directly from torrent swarms while simultaneously downloading, providing a Netflix-like experience for torrent content.

**Key Capabilities:**
- Instant streaming from magnet links
- Support for both direct MP4 streaming and transcoded formats (MKV, AVI, MOV)
- Automatic subtitle extraction and display
- Watch history and resume functionality
- Multi-file torrent support with file selection
- Automatic resource cleanup

**Technology Stack:**
- Runtime: Bun v1.0+
- Frontend: Next.js 15 with React 19
- Backend: Bun native HTTP server
- Database: SQLite with Drizzle ORM
- Reverse Proxy: NGINX
- Video Processing: FFmpeg
- Torrent Client: torrent-stream library
- HLS Playback: Hls.js

## High-Level Architecture

```mermaid
graph TB
    User[User Browser]
    NGINX[NGINX Reverse Proxy<br/>Port 8080]
    Frontend[Next.js Frontend<br/>Port 3000]
    Backend[Bun Backend<br/>Port 3001]
    DB[(SQLite Database)]
    FS[File System<br/>downloads/ & tmp/]
    Swarm[BitTorrent Swarm]
    
    User -->|HTTP/WebSocket| NGINX
    NGINX -->|/api/*| Backend
    NGINX -->|/*| Frontend
    Frontend -.->|API Calls| NGINX
    Backend --> DB
    Backend --> FS
    Backend <-->|P2P| Swarm
    
    style NGINX fill:#f9f,stroke:#333,stroke-width:2px
    style Backend fill:#bbf,stroke:#333,stroke-width:2px
    style Frontend fill:#bfb,stroke:#333,stroke-width:2px
```

### Architecture Pattern

The system follows a **3-tier client-server architecture** with a reverse proxy:

1. **Presentation Tier:** Next.js application serving React components
2. **Application Tier:** Bun backend handling business logic, streaming, and torrent management
3. **Data Tier:** SQLite for persistent storage, file system for temporary torrent data

NGINX acts as a unified entry point, routing requests and providing compression/caching.

## Major Components and Responsibilities

### 1. NGINX Reverse Proxy

**Location:** `/app/nginx/default.conf`

**Responsibilities:**
- Single entry point on port 8080
- Route `/api/*` requests to backend (port 3001)
- Route all other requests to frontend (port 3000)
- Special route `/api/proxy-captions/*` to frontend for subtitle proxying
- Gzip compression for text assets
- WebSocket upgrade support
- Disabled buffering for video routes (reduces latency)

**Configuration Highlights:**
```nginx
location /api/ {
    proxy_pass http://backend:3001;
    proxy_buffering off;  # Critical for streaming
}
```

### 2. Backend (Bun)

**Location:** `/app/backend/`

**Main Entry Point:** `index.ts`

**Core Modules:**

#### Torrent Handler (`torrentHandler.ts`)
- Manages torrent engine lifecycle using `torrent-stream`
- Tracks active engines and last access times
- Provides file streaming interfaces
- Handles torrent metadata events
- Implements automatic idle cleanup (30-minute timeout)
- Verifies downloaded files

**Key Data Structures:**
```typescript
activeEngines: Map<infoHash, TorrentEngine>
lastAccessed: Map<infoHash, timestamp>
torrentInfoMap: Map<infoHash, TorrentInfo>
```

#### API Routes (`api/routes/`)

**Torrent Management:**
- `torrent.ts` - Add/remove torrents, fetch torrent info
- `stream.ts` - Direct MP4 byte-range streaming
- `hls.ts` - HLS transcoding for non-MP4 formats
- `captions.ts` - Extract and serve subtitle files

**Playback Management:**
- `duration.ts` - Probe video duration using FFmpeg
- `progress.ts` - Save playback position
- `continue.ts` - Retrieve resume point
- `history.ts` - Fetch watch history

**System:**
- `auth.ts` - Login, register, session validation
- `logout.ts` - Session termination
- `health.ts` - Health check endpoint

#### Authentication (`auth/`)
- `auth.ts` - User registration, login, JWT operations
- `middleware.ts` - JWT verification middleware for protected routes

**JWT Storage:** HTTP-only cookies with 4-hour expiration

#### Database (`db/`)
- `schema.ts` - Drizzle ORM schema definitions
- `index.ts` - Database connection and exports
- `init.ts` - Database initialization script

**Tables:**
```typescript
users: { id, username, password }
torrents: { id, userId, infoHash, fileIndex, fileName, lastPosition, lastWatched }
active_streams: { userId, streamKey, startedAt }
```

### 3. Frontend (Next.js)

**Location:** `/app/frontend/`

**App Router Structure:** `/app/`

**Pages:**
- `/page.tsx` - Root redirect (default Next.js page)
- `/home/page.tsx` - Main interface with magnet link input
- `/player/[infoHash]/page.tsx` - Torrent file list view
- `/player/[infoHash]/[fileIndex]/page.tsx` - Video player
- `/login/page.tsx` - Authentication
- `/register/page.tsx` - User registration
- `/history/page.tsx` - Watch history

**Components:** `/components/`
- `VideoPlayer.tsx` - Native HTML5 player for MP4 files
- `HLSPlayer.tsx` - Hls.js-based player for transcoded content
- `TorrentInfo.tsx` - Display torrent metadata (progress, speed, peers)
- `FileSelector.tsx` - Multi-file torrent navigation
- `SubtitleSelector.tsx` - Subtitle track selection
- `HeaderWrapper.tsx` - Navigation header
- `HistoryDropdown.tsx` - Recent watches
- `WithAuth.tsx` - HOC for protected pages

**API Client:** `/lib/api.ts`
- Fetch torrent info
- Add new torrents
- Abstracts backend communication

**Hooks:** `/hooks/`
- `useVideoProgress.ts` - Periodically saves playback position

### 4. Docker Infrastructure

**Location:** `/app/docker/`

**Images:**
- `Dockerfile.backend` - Bun + FFmpeg
- `Dockerfile.frontend` - Node.js + Next.js
- `Dockerfile.nginx` - NGINX with custom config

**Compose Files:**
- `/docker-compose.yml` - Production (uses pre-built images from Docker Hub)
- `/app/docker/docker-compose.dev.yml` - Development (builds from source)

**Volumes:**
- `./downloads` → Backend torrent storage
- `./data` → SQLite database files

## Folder Structure Overview

```
kousen/
├── app/
│   ├── backend/                 # Bun backend application
│   │   ├── api/
│   │   │   └── routes/          # API endpoint handlers
│   │   ├── auth/                # Authentication logic
│   │   ├── db/                  # Database schema and connection
│   │   ├── types/               # TypeScript type definitions
│   │   ├── utils/               # Helper functions
│   │   ├── index.ts             # Main server entry point
│   │   ├── torrentHandler.ts    # Core torrent management
│   │   └── package.json
│   │
│   ├── frontend/                # Next.js frontend application
│   │   ├── app/                 # App Router pages
│   │   │   ├── home/
│   │   │   ├── player/
│   │   │   │   └── [infoHash]/
│   │   │   │       └── [fileIndex]/
│   │   │   ├── login/
│   │   │   ├── register/
│   │   │   └── history/
│   │   ├── components/          # React components
│   │   ├── hooks/               # Custom React hooks
│   │   ├── lib/                 # Utility functions and API client
│   │   ├── types/               # TypeScript types
│   │   ├── public/              # Static assets
│   │   └── package.json
│   │
│   ├── nginx/                   # NGINX configuration
│   │   └── default.conf
│   │
│   └── docker/                  # Docker build files
│       ├── Dockerfile.backend
│       ├── Dockerfile.frontend
│       ├── Dockerfile.nginx
│       └── docker-compose.dev.yml
│
├── docker-compose.yml           # Production compose file
├── downloads/                   # Torrent data (created at runtime)
├── data/                        # SQLite database (created at runtime)
└── README.md
```

## Request and Data Flows

### Flow 1: Add Torrent and Start Streaming

```mermaid
sequenceDiagram
    participant User
    participant Frontend
    participant NGINX
    participant Backend
    participant TorrentSwarm
    
    User->>Frontend: Enter magnet link
    Frontend->>NGINX: POST /api/torrent/add
    NGINX->>Backend: Forward request
    Backend->>Backend: Create torrent engine
    Backend->>TorrentSwarm: Connect to peers
    Backend->>Backend: Store in activeEngines Map
    Backend-->>Frontend: Return infoHash
    Frontend->>Frontend: Redirect to /player/{infoHash}
    
    Note over Backend,TorrentSwarm: Background: Download begins
    
    Frontend->>NGINX: GET /api/torrent/{infoHash}
    NGINX->>Backend: Forward request
    Backend-->>Frontend: Return torrent metadata
    Frontend->>Frontend: Auto-select video file
    Frontend->>Frontend: Navigate to /player/{infoHash}/{fileIndex}
```

### Flow 2: Direct MP4 Streaming

```mermaid
sequenceDiagram
    participant Browser
    participant Frontend
    participant NGINX
    participant Backend
    participant TorrentEngine
    
    Browser->>Frontend: Load player page
    Frontend->>Frontend: Render VideoPlayer component
    Browser->>Browser: <video> requests stream
    Browser->>NGINX: GET /api/stream/{hash}/{index}<br/>Range: bytes=0-1048576
    NGINX->>Backend: Forward with Range header
    Backend->>TorrentEngine: getTorrentFile(hash, index, range)
    TorrentEngine->>TorrentEngine: Prioritize pieces for range
    TorrentEngine-->>Backend: ReadableStream
    Backend-->>Browser: 206 Partial Content<br/>Content-Range: bytes 0-1048576/12345678
    
    Note over Browser: User seeks to 5:30
    
    Browser->>NGINX: GET /api/stream/{hash}/{index}<br/>Range: bytes=8388608-9437184
    NGINX->>Backend: Forward request
    Backend->>TorrentEngine: getTorrentFile with new range
    TorrentEngine-->>Backend: ReadableStream from offset
    Backend-->>Browser: 206 Partial Content
```

**Key Characteristics:**
- HTTP Range requests enable seeking
- Browser requests only needed byte ranges
- Torrent engine prioritizes requested pieces
- Zero transcoding overhead
- Instant seek capability

### Flow 3: HLS Transcoding Pipeline

```mermaid
sequenceDiagram
    participant Browser
    participant Frontend
    participant Backend
    participant FFmpeg
    participant TorrentEngine
    participant FileSystem
    
    Browser->>Frontend: Load player for MKV file
    Frontend->>Backend: GET /api/hls/{hash}/{index}
    Backend->>Backend: Check activeStreams
    Backend->>Backend: Insert into active_streams table
    Backend->>TorrentEngine: getTorrentFile(hash, index)
    TorrentEngine-->>Backend: ReadableStream
    Backend->>FFmpeg: Spawn process, pipe stream to stdin
    
    par FFmpeg Processing
        FFmpeg->>FFmpeg: Decode video
        FFmpeg->>FFmpeg: Re-encode (H.264, AAC)
        FFmpeg->>FFmpeg: Extract subtitles to WebVTT
        FFmpeg->>FileSystem: Write segment_001.ts
        FFmpeg->>FileSystem: Write index.m3u8
        FFmpeg->>FileSystem: Write subtitle_0.vtt
    end
    
    Backend->>Backend: Wait for index.m3u8
    Backend-->>Frontend: Return playlist URL
    
    Frontend->>Frontend: Initialize Hls.js
    Frontend->>Backend: GET /api/hls/{hash}/{index}/index.m3u8
    Backend->>FileSystem: Read index.m3u8
    Backend-->>Frontend: Return playlist
    
    Frontend->>Backend: GET /api/hls/{hash}/{index}/segment_001.ts
    Backend->>FileSystem: Read segment
    Backend-->>Frontend: Stream segment
    
    Note over FFmpeg,FileSystem: Continuous generation<br/>of new segments
```

**Key Characteristics:**
- FFmpeg consumes torrent stream via stdin
- 4-second segments for low latency
- Segments generated on-the-fly as torrent downloads
- Subtitles extracted simultaneously
- One FFmpeg process per active stream

### Flow 4: Playback Resume

```mermaid
sequenceDiagram
    participant Browser
    participant Frontend
    participant Backend
    participant DB
    
    Browser->>Frontend: Load player
    Frontend->>Backend: GET /api/continue/{hash}/{index}
    Backend->>DB: SELECT lastPosition FROM torrents<br/>WHERE userId=X AND infoHash=Y
    DB-->>Backend: lastPosition: 325.6
    Backend-->>Frontend: { lastPosition: 325.6 }
    Frontend->>Frontend: Set video.currentTime = 325.6
    
    Note over Frontend: User watches video
    
    loop Every 5 seconds
        Frontend->>Frontend: useVideoProgress hook fires
        Frontend->>Backend: POST /api/progress<br/>{ infoHash, fileIndex, position }
        Backend->>DB: UPSERT torrents SET lastPosition=X
    end
```

## External Services and Dependencies

### NPM/Bun Packages

**Backend:**
- `torrent-stream` - BitTorrent client library
- `jsonwebtoken` - JWT token generation/verification
- `bcryptjs` - Password hashing
- `drizzle-orm` - TypeScript ORM for SQLite
- `mime-types` - MIME type detection
- `node-datachannel` - WebRTC data channel (dependency of torrent-stream)

**Frontend:**
- `next` (15.3.2) - React framework
- `react` (19.0.0) - UI library
- `hls.js` - HLS video playback
- `axios` - HTTP client
- `jwt-decode` - JWT parsing
- `lucide-react` - Icon library
- `sonner` - Toast notifications
- `tailwindcss` (v4) - CSS framework

### System Dependencies

**FFmpeg:**
- Video/audio transcoding
- Metadata extraction (duration, codec info)
- Subtitle extraction
- HLS segment generation

**Installed in Backend Container:**
```dockerfile
RUN apt-get update && apt-get install -y ffmpeg
```

### BitTorrent Network

**No centralized service dependency** - communicates directly with:
- DHT (Distributed Hash Table) for peer discovery
- Tracker servers (specified in magnet links)
- Peer nodes for file transfer

## Component Lifecycles

### Stream Lifecycle

**Initialization:**
1. User navigates to `/player/{infoHash}/{fileIndex}`
2. Frontend determines file format (MP4 vs MKV/AVI/MOV)
3. For MP4: Render `VideoPlayer`, video element requests `/api/stream`
4. For non-MP4: Request `/api/hls` to initialize transcoding

**Active Streaming:**
- **MP4:** Browser continuously requests byte ranges as needed
- **HLS:** Browser fetches segments sequentially via Hls.js
- Backend updates `lastAccessed` timestamp on each request
- Progress hook saves position every 5 seconds

**Termination:**
- User navigates away: Frontend unmounts, stops requesting data
- FFmpeg process continues until 3-hour timeout (HLS)
- Torrent remains active until 30-minute idle timeout

### Torrent Lifecycle

```mermaid
stateDiagram-v2
    [*] --> Checking: addTorrent()
    Checking --> Downloading: Metadata fetched
    Downloading --> Seeding: All pieces downloaded
    Downloading --> Downloading: Progress updates
    Seeding --> Finished: Idle event
    Finished --> [*]: Auto-cleanup (30min)
    Downloading --> Error: Connection/IO failure
    Error --> [*]: Cleanup on error
    
    note right of Downloading
        Files selectively downloaded
        based on user requests
    end note
```

**State Transitions:**

1. **Checking** (`addTorrent` called)
   - Create torrent engine with magnet link
   - Store in `activeEngines` Map
   - Initialize `torrentInfoMap` entry
   - Set state: 'checking'

2. **Downloading** (Engine fires 'ready' event)
   - Metadata received, files discovered
   - Update `torrentInfoMap` with file list
   - Set state: 'downloading'
   - Create placeholder files on disk
   - Emit 'torrentReady' event

3. **Progress Updates** (Engine fires 'download' event)
   - Calculate progress: `swarm.downloaded / totalSize`
   - Emit 'torrentProgress' event
   - Frontend polls `/api/torrent/{infoHash}` every 3 seconds

4. **Seeding/Finished** (Engine fires 'idle' event)
   - All requested pieces downloaded
   - Set state: 'finished'
   - Verify files exist on disk
   - Emit 'torrentDone' event

5. **Auto-Cleanup** (Interval check every 5 minutes)
   - Check `lastAccessed` timestamp for each torrent
   - If idle > 30 minutes: call `removeTorrent()`
   - Destroy engine, delete files, remove from maps

**Code Reference:** `torrentHandler.ts:422-432`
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
}, 5 * 60 * 1000);
```

### FFmpeg Lifecycle (HLS Transcoding)

```mermaid
stateDiagram-v2
    [*] --> Spawning: GET /api/hls
    Spawning --> Analyzing: Probe file with ffprobe
    Analyzing --> Transcoding: Spawn ffmpeg process
    Transcoding --> Generating: Write segments to disk
    Generating --> Generating: Continuous segment creation
    Generating --> Completed: Input stream ends
    Generating --> Killed: User stops / 3hr timeout
    Completed --> [*]: Cleanup segments
    Killed --> [*]: Cleanup segments
    
    note right of Transcoding
        Stdin: Torrent stream
        Stdout: HLS segments
        Stderr: Logging
    end note
```

**Detailed Flow:**

1. **Process Spawn** (`startFFmpegHLS` in `hls.ts:395-533`)
   - Check for existing stream for this user
   - Kill old FFmpeg if switching streams (one stream per user)
   - Create output directory: `./tmp/hls/{infoHash}/{fileIndex}/`
   - Delete old playlists and segments

2. **File Analysis** (`getFileInfo` in `hls.ts:71-146`)
   - Spawn `ffprobe` with JSON output
   - Pipe first 50MB of torrent stream to stdin
   - Parse codec info, subtitle tracks, audio channels
   - Return metadata to inform FFmpeg command

3. **Transcoding Configuration**
   ```typescript
   HLS_CONFIG = {
     segmentDuration: 4,        // 4-second segments
     videoCodec: "libx264",
     videoPreset: "veryfast",
     videoCRF: 23,
     audioCodec: "aac",
     audioBitrate: "128k",
     videoFilters: "scale=-2:720:flags=lanczos"  // 720p output
   }
   ```

4. **FFmpeg Command Construction** (`hls.ts:443-492`)
   ```bash
   ffmpeg -i pipe:0 \
     -c:v libx264 -preset veryfast -crf 23 \
     -vf "scale=-2:720:flags=lanczos" \
     -c:a aac -b:a 128k \
     -f hls -hls_time 4 \
     -hls_flags delete_segments+append_list+independent_segments \
     -hls_segment_filename ./tmp/hls/{hash}/{index}/segment_%03d.ts \
     ./tmp/hls/{hash}/{index}/index.m3u8 \
     -map 0:s:0? -c:s webvtt -f webvtt subtitle_0.vtt \
     -map 0:s:1? -c:s webvtt -f webvtt subtitle_1.vtt
   ```

5. **Stream Piping** (`pipeToSink` in `hls.ts:535-580`)
   - Get torrent file stream via `getTorrentFile()`
   - Pipe chunks to `ffmpeg.stdin`
   - Handle EPIPE errors gracefully (FFmpeg exit)
   - Log progress every 5 seconds

6. **Segment Management**
   - FFmpeg writes segments sequentially
   - `delete_segments` flag auto-removes old segments
   - `cleanupOldSegments()` runs on FFmpeg exit
   - Segments retained for duration of stream

7. **Termination Triggers**
   - User switches files: Old FFmpeg killed via `SIGTERM`
   - 3-hour auto-timeout (configured in `hls.ts:297-301`)
   - Input stream ends (torrent fully downloaded)
   - Error conditions (EPIPE, SIGKILL)

8. **Cleanup** (`cleanupOldSegments` in `hls.ts:583-604`)
   - Remove `.ts` video segments
   - Remove `.vtt` subtitle segments
   - Keep playlists for debugging (`.m3u8` files)

**Process Tracking:**
```typescript
activeStreams: Map<streamKey, Promise<void>>
runningFFmpegProcesses: Map<streamKey, BunProcess>
pendingUserStreams: Map<userId, Promise<void>>
```

### HLS Playlist Lifecycle

**Master Playlist Generation** (`createMasterPlaylistWithSubtitles` in `hls.ts:148-169`)

When subtitles are present:
```m3u8
#EXTM3U
#EXT-X-VERSION:6
#EXT-X-MEDIA:TYPE=SUBTITLES,GROUP-ID="subs",NAME="English",DEFAULT=YES,URI="subtitle_0_vtt.m3u8"
#EXT-X-STREAM-INF:BANDWIDTH=2500000,RESOLUTION=1280x720,SUBTITLES="subs"
index.m3u8
```

**Index Playlist** (Generated by FFmpeg)
```m3u8
#EXTM3U
#EXT-X-VERSION:3
#EXT-X-TARGETDURATION:4
#EXT-X-MEDIA-SEQUENCE:0
#EXTINF:4.0,
segment_001.ts
#EXTINF:4.0,
segment_002.ts
...
```

**Frontend Consumption:**
1. Request `/api/hls/{hash}/{index}` → Returns `playlistUrl`
2. Hls.js fetches master or index playlist
3. Parse segment URLs
4. Request segments sequentially: `segment_001.ts`, `segment_002.ts`, etc.
5. Buffer and play segments
6. Periodically re-fetch playlist for new segments (live-like behavior)

### Cleanup Lifecycle

**Three Independent Cleanup Mechanisms:**

1. **Torrent Auto-Cleanup** (Every 5 minutes)
   - **Location:** `torrentHandler.ts:422-432`
   - **Trigger:** Interval timer
   - **Condition:** `lastAccessed` > 30 minutes ago
   - **Actions:**
     - Call `removeTorrent(infoHash)`
     - Destroy torrent engine
     - Delete download directory recursively
     - Remove from maps: `activeEngines`, `torrentInfoMap`, `lastAccessed`

2. **FFmpeg Stream Timeout** (3 hours)
   - **Location:** `hls.ts:297-301`
   - **Trigger:** `setTimeout` after stream starts
   - **Actions:**
     - Delete `activeStreams` entry
     - Delete `runningFFmpegProcesses` entry
     - Remove from `active_streams` database table
   - **Note:** FFmpeg process may continue if still receiving input

3. **Process Exit Cleanup** (On SIGINT/SIGTERM/beforeExit)
   - **Location:** `torrentHandler.ts:403-419`, `hls.ts:9-11`
   - **Trigger:** Process shutdown signals
   - **Actions:**
     - Destroy all active torrent engines
     - Kill all FFmpeg processes
     - Clear in-memory maps
   - **Purpose:** Graceful shutdown, prevent orphaned processes

**Cleanup Coordination:**

```mermaid
graph LR
    A[Torrent Cleanup<br/>30min idle] -->|Removes| B[activeEngines]
    C[Stream Timeout<br/>3hr] -->|Removes| D[activeStreams]
    E[Process Exit] -->|Destroys all| B
    E -->|Kills all| F[FFmpeg processes]
    
    B -.->|Triggers| G[File deletion]
    D -.->|Triggers| H[DB cleanup]
    
    style A fill:#faa
    style C fill:#afa
    style E fill:#aaf
```

**Potential Race Conditions:**

The code includes safeguards against duplicate cleanup:
- `__isDestroying` flag prevents re-entry in `removeTorrent()` (line 372-376)
- `handledIdleEvents` Set prevents duplicate 'idle' event processing (line 248-252)

## Data Persistence

**SQLite Database Location:** `./data/` (volume-mounted)

**Torrent Files Location:** `./downloads/torrent-{timestamp}/` (volume-mounted)

**HLS Segments Location:** `./tmp/hls/{infoHash}/{fileIndex}/` (ephemeral, in-container)

**Data Retention:**
- User accounts: Permanent
- Watch history: Permanent (no automatic deletion)
- Torrent files: Deleted after 30 minutes of inactivity
- HLS segments: Deleted after 3 hours or on stream end

## Security Considerations

**Authentication:**
- JWT tokens in HTTP-only cookies (XSS protection)
- 4-hour token expiration
- bcrypt password hashing (10 rounds)

**Authorization:**
- `withAuth` middleware validates JWT on protected routes
- User-scoped data access (torrents, history)

**Input Validation:**
- Magnet link format validation (must start with `magnet:?`)
- InfoHash format validation (40-character hexadecimal)
- File index bounds checking

**Resource Protection:**
- One active stream per user (prevents abuse)
- Automatic torrent cleanup (prevents disk exhaustion)
- FFmpeg timeout (prevents runaway processes)

**Network:**
- CORS restricted to frontend origin
- Credentials required for API requests
- No exposed sensitive data in error messages

## Known Limitations

**Architectural Constraints:**
1. **Single-stream per user:** Cannot watch multiple videos simultaneously
2. **No persistent torrents:** All torrents are temporary and cleaned up
3. **No torrent library:** Cannot save torrents for later viewing
4. **Sequential HLS:** Cannot seek beyond buffered content in transcoded streams
5. **No quality selection:** Fixed 720p output for HLS transcoding
6. **No adaptive bitrate:** Single quality stream only

**Scalability Constraints:**
1. **Single-node architecture:** No horizontal scaling support
2. **SQLite limitations:** Not suitable for high-concurrency writes
3. **FFmpeg CPU usage:** Limited by server CPU cores
4. **Disk I/O:** Multiple concurrent transcodes may saturate disk

**Operational Constraints:**
1. **No metrics/monitoring:** Limited observability
2. **No rate limiting:** Vulnerable to abuse
3. **No torrent health checking:** Dead torrents may hang indefinitely
4. **No peer limit configuration:** Uses torrent-stream defaults

## Database Initialization

**Location:** `/app/backend/db/init.ts`

The database initialization is a simple one-time setup script that creates the SQLite schema using raw SQL:

```typescript
const db = new Database("torrent-app.sqlite");

db.run(`CREATE TABLE IF NOT EXISTS users (...)`);
db.run(`CREATE TABLE IF NOT EXISTS torrents (...)`);
db.run(`CREATE TABLE IF NOT EXISTS active_streams (...)`);
```

**Key Characteristics:**
- No migration framework (manual schema updates required)
- Uses `IF NOT EXISTS` for idempotency
- Creates three tables: users, torrents, active_streams
- Foreign key constraints defined for referential integrity
- Run once during initial deployment or manually as needed

## Incomplete Understanding / Areas for Further Investigation

1. **Torrent Stream Piece Prioritization:**
   - The code uses torrent-stream's `file.select()` and `file.deselect()` methods
   - Sequential piece downloading is handled internally by the torrent-stream library
   - Exact prioritization algorithm is library implementation detail

2. **WebRTC Usage:**
   - `node-datachannel` is listed as dependency
   - No explicit WebRTC code found in the application
   - Likely used internally by torrent-stream for WebTorrent compatibility

3. **Subtitle Language Selection:**
   - Frontend hardcodes `srclang: 'en'` for SRT subtitles (`VideoPlayer.tsx:88`)
   - For HLS extracted subtitles, likely uses first track or pattern matching for English
   - No explicit language detection logic in application code

4. **Error Recovery:**
   - HLS error handling has retry logic for network errors
   - Unclear if torrent connection failures trigger reconnection attempts
   - No circuit breaker pattern observed

---

**Documentation Status:** Based on code analysis as of 2026-06-24. This document reflects the actual implementation and does not include proposed improvements or speculative features.
