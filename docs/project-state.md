# Project State

## Current Objective

Stabilize the codebase by fixing hardcoded URLs, removing dead code, adding proper env var validation, and replacing browser `alert()` calls with toast notifications. Subsequent work will focus on fixing HLS seeking and migrating from `torrent-stream` to an actively maintained library.

## Current Status

### Completed
- Deleted dead code: `app/frontend/app/page.tsx` (Next.js starter template), `app/backend/jest-config.ts` (unused test config)
- Fixed hardcoded `localhost:3001` URLs in `app/frontend/lib/api.ts` (2 locations) and `app/frontend/app/register/page.tsx` — now use `NEXT_PUBLIC_BACKEND_URL`
- Fixed subtitle/playlist URL construction in `app/backend/api/routes/hls.ts` (3 locations) — now uses `PUBLIC_URL` env var or request `Host` header
- Added explicit `JWT_SECRET` validation in `app/backend/auth/auth.ts` — throws clear error instead of crashing on `!`
- Replaced `alert()` with `toast.success()` (sonner) in register page
- Removed `console.log('Login successful!', data)` from login page (logged sensitive data)
- Removed placeholder file creation (`writeFileSync('')`) in `app/backend/torrentHandler.ts`
- Added `<Toaster />` to root layout for sonner notifications
- Fixed dead code after `throw` in `lib/api.ts`

### Work in Progress
- None. Phase 1 cleanup changes committed to `rework` branch on `origin/rework`.

### Known Upcoming Work
- HLS seeking fix — FFmpeg restart-on-seek or fMP4 migration
- `torrent-stream` → `@webtorrent/node` migration
- Player component deduplication (VideoPlayer + HLSPlayer share ~800 lines of identical UI code)
- Home page "Continue Watching" section
- Playback speed controls
- Improved error recovery UI in player
- Testing infrastructure (0 tests across project)

## Key Findings

1. **HLS seeking is broken by design.** The current architecture spawns FFmpeg at byte 0 and generates segments sequentially. `delete_segments` removes old segments. Seeking to un-transcoded positions fails because those segments don't exist yet. The root cause is architectural, not configurable. Restarting FFmpeg at the seeked position causes Hls.js to jump to time 0 because segment numbering resets (`segment_000.ts`).

2. **`torrent-stream` v1.2.1** is unmaintained (last published ~2017). It lacks WebRTC support, uses `verify: false`, and has no active community. Migration to `@webtorrent/node` or `webtorrent` has been discussed but not attempted.

3. **Two player components share ~85% identical code.** VideoPlayer.tsx (957 lines) and HLSPlayer.tsx (892 lines) independently implement the same controls, keyboard shortcuts, touch handling, and buffering logic. Bug fixes must be applied to both.

4. **Hardcoded `localhost:3001`** existed in 9 locations across frontend and backend before the current cleanup. 3 were fixed in this session; the remaining 6 already used `NEXT_PUBLIC_BACKEND_URL || 'http://localhost:3001'` which works but has a localhost fallback.

5. **Backend routes are an if/else chain** in `index.ts` — no router framework. Adding new routes requires adding another `else if` branch. This scales fine for ~10 routes but has no middleware pipeline or error aggregation.

6. **The frontend builds successfully** with Next.js 15.3.2 / React 19. No build errors or TypeScript strict-mode violations observed.

7. **Bun on Windows/WSL has env var issues.** Process-scoped env vars (`KEY=VALUE bun run ...`) are not inherited by Bun on WSL. This is a known platform quirk, not a code bug.

## Architectural Observations

- **Streaming is two completely separate code paths** (MP4 direct + HLS transcoding) selected by file extension. This means inconsistent behavior for seeking, startup latency, and subtitle handling depending on format.

- **FFmpeg is CPU-bound.** Fixed 720p transcoding with `libx264` `veryfast` preset. No GPU acceleration. Concurrent streams are limited by available cores. This caps scaling to ~1-2 simultaneous transcodes on typical VPS hardware.

- **One stream per user** is enforced at the database level (`userId` as PK on `active_streams`). Switching files kills the old FFmpeg process. Multiple tabs/devices cannot stream simultaneously.

- **Torrent state is entirely in-memory** (`activeEngines`, `torrentInfoMap`, `lastAccessed` Maps). Process restart loses all active downloads and stream state.

- **The database has no migration system.** Schema changes must be applied manually via `db/init.ts` raw SQL. Drizzle ORM schema (`db/schema.ts`) and the init SQL could desynchronize.

- **No request validation** beyond basic format checks (magnet link prefix, infoHash hex length, fileIndex bounds). FFmpeg args are built from URL params without sanitization.

- **No tests exist** anywhere in the project. `jest-config.ts` (now deleted) was present but unused.

- **Subtitle path traversal risk** in `hls.ts:188`: `path.join(basePath, fileName)` — `existsSync` check before it but `../` in `fileName` could still traverse if an upstream component passes a malformed name.

## Decisions Made

See `docs/decisions.md` for full details. Key decisions:

| Decision | Status | Notes |
|----------|--------|-------|
| Bun as backend runtime | Active | Locked in via `Bun.serve`, `Bun.spawn`, Bun SQLite |
| Dual streaming (MP4 + HLS) | Active | Being reconsidered — seek issues in HLS |
| HTTP-only cookie JWT | Active | No CSRF token observed |
| Single active stream per user | Active | `userId` as PK on `active_streams` table |
| 30-min idle torrent cleanup | Active | Polled every 5 minutes |
| SQLite + Drizzle ORM | Active | No migrations, no replication |
| NGINX unified entry point | Active | Port 8080 → frontend/backend |
| 4-second HLS segments | Active | Fixed duration, no ABR |
| In-memory torrent state | Active | Lost on restart |
| 720p fixed transcoding | Active | No quality options |
| Separate player components | Active | Duplication identified |
| Client-side progress tracking | Active | 10-second debounce, 10-second startup skip |
| torrent-stream library | Active | Migrating to webtorrent planned |
| `delete_segments` flag | Active | Causes seeking limitations |
| 3-hour HLS timeout | Active | Hard timeout, no user warning |

## Open Questions

1. **How should HLS seeking be fixed?** Options: a) Restart FFmpeg at seeked position with segment numbering aligned, b) Switch to fragmented MP4 (fMP4) output eliminating segments entirely, c) Keep all segments in a sliding window.

2. **Which webtorrent variant?** `@webtorrent/node` (lighter, Node-only) or `webtorrent` (full browser+node, includes WebRTC stack).

3. **Should the players be merged?** If transcoded output switches to fMP4, both paths use native `<video>` with Range requests — a single `VideoPlayer` component would handle both.

4. **What is the desired multi-stream policy?** Keep one-per-user, or allow concurrent streams per user with a global cap?

5. **Should `waitForPieces.ts` be kept?** Currently unused but was explicitly requested to keep. Purpose unclear — possibly future resume/verification logic.

## Suggested Next Steps

1. **Fix HLS seeking** — either via FFmpeg restart-on-seek or fMP4 migration. This is the highest-impact user-facing bug.
2. **Migrate torrent-stream to webtorrent** — this affects `torrentHandler.ts` and touches every streaming path, so doing it before other architecture changes avoids rework.
3. **Merge the two player components** — done after the streaming path is settled (fMP4 would make this trivial).
4. **Add "Continue Watching" to home page** — frontend-only change, independent of streaming architecture.
5. **Set up testing infrastructure** — at minimum, smoke tests for the backend streaming endpoints.

## Future Session Instructions

Start here. Then read:
1. `docs/architecture.md` — system overview, request flows, component lifecycles
2. `docs/decisions.md` — past architectural decisions with tradeoffs
3. `docs/project-state.md` (this file) — current status and findings

The active branch is `rework` (at `origin/rework`). `main` is stable and untouched. All changes go on `rework`.

Bun runtime on the backend. Key files to know:
- `app/backend/torrentHandler.ts` — torrent engine lifecycle
- `app/backend/api/routes/hls.ts` — HLS transcoding pipeline (642 lines)
- `app/backend/api/routes/stream.ts` — direct MP4 streaming
- `app/frontend/components/VideoPlayer.tsx` — MP4 player (957 lines)
- `app/frontend/components/HLSPlayer.tsx` — HLS player (892 lines)

The 5 most important env vars: `JWT_SECRET` (required), `PUBLIC_URL`, `NEXT_PUBLIC_BACKEND_URL`, `FRONTEND_URL`, `PORT`.
