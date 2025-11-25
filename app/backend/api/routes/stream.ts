import { getTorrentInfo, getTorrentFile, activeEngines } from '../../torrentHandler';
import path from 'path';
import { Readable } from 'stream';
import { withAuth } from '../../auth/middleware';
import { torrents as TorrentsTable } from '../../db';
import { saveTorrentEntry } from '../../utils/saveTorrentToDB';

const BASE_PATH = '/api/stream';

/**
 * Type guard to ensure pathSegments has at least 4 elements.
 */
function hasEnoughSegments(arr: string[]): arr is [string, string, string, string] {
    return arr.length === 4;
}

/**
 * Handles incoming requests for the /api/stream routes.
 * This route is designed to stream a specific file from a torrent.
 * Expected format: /api/stream/:infoHash/:fileIndex
 * @param req The incoming Request object.
 * @returns A Promise resolving to a Response object.
 */
export async function handleStreamRequest(req: Request): Promise<Response> {
    const auth = await withAuth(req);
    if (auth instanceof Response) return auth;
    const { userId } = auth;
    const url = new URL(req.url);
    const pathSegments = url.pathname.split('/').filter(segment => segment !== '');

    console.log(`Handling stream request: ${req.method} ${url.pathname}`);

    if (hasEnoughSegments(pathSegments) && pathSegments[0] === 'api' && pathSegments[1] === 'stream') {
        const infoHash: string = pathSegments[2];
        const fileIndexString: string = pathSegments[3];

        if (!/^[a-f0-9]{40}$/i.test(infoHash)) {
            console.warn(`Streaming failed: Invalid infoHash format: ${infoHash}`);
            return new Response("Invalid infoHash format", { status: 400 });
        }

        const fileIndex = parseInt(fileIndexString, 10);
        if (isNaN(fileIndex) || fileIndex < 0) {
            console.warn(`Streaming failed: Invalid fileIndex: ${fileIndexString}`);
            return new Response("Invalid fileIndex", { status: 400 });
        }
        
        const engine = activeEngines.get(infoHash);
        if (!engine) {
        return new Response("Torrent engine not found", { status: 404 });
        }
        

        console.log(`Attempting to stream file index ${fileIndex} from torrent ${infoHash}`);

        const torrentInfo = getTorrentInfo(infoHash);
        if (!torrentInfo || !torrentInfo.ready) {
            const status = torrentInfo ? 'Metadata not ready' : 'Torrent not found';
            console.warn(`Streaming failed: ${status} for ${infoHash}`);
            return new Response(status, { status: 404 });
        }

        if (!torrentInfo.files || fileIndex >= torrentInfo.files.length) {
            console.warn(`Streaming failed: Invalid file index ${fileIndex} for torrent ${infoHash}`);
            return new Response(`File info not found for index ${fileIndex}`, { status: 404 });
        }

        const fileInfo = torrentInfo.files[fileIndex];
        if (!fileInfo) {
            console.warn(`Streaming failed: File info not found in torrentInfo for index ${fileIndex} on torrent ${infoHash}`);
            return new Response(`File info not found for index ${fileIndex}`, { status: 404 });
        }

        engine.files.forEach((file, idx) => {
            const fileInfo = torrentInfo.files[idx];
            if (!fileInfo) {
                console.warn(`Streaming failed: File info not found in torrentInfo for index ${idx} on torrent ${infoHash}`);
                return; 
            }

            if (idx === fileIndex) {
                file.select?.();
                console.log(`Selected file ${idx}: ${file.path}`);
            } else {
                file.deselect?.();
                console.log(`Deselected file ${idx}: ${file.path}`);
            }
        });



        console.log(`Found file info for streaming: ${fileInfo.name} (Size: ${fileInfo.length} bytes)`);

        const rangeHeader = req.headers.get('range');
        const fileSize = fileInfo.length;

        let fileStream: Readable | undefined;
        let status: number;
        let headers: Headers;

        if (rangeHeader) {
            const parts = rangeHeader.replace(/bytes=/, "").split("-");
            if (parts[0] === undefined) {
                console.warn(`Streaming failed: Invalid Range header: ${rangeHeader}`);
                return new Response("Invalid Range header: missing start byte", { status: 416 });
            }
            const start = parseInt(parts[0], 10);
            const end = parts[1] ? parseInt(parts[1], 10) : fileSize - 1;

            if (isNaN(start) || start >= fileSize || isNaN(end) || end >= fileSize || start > end) {
                console.warn(`Streaming failed: Invalid Range header: ${rangeHeader}`);
                return new Response("Invalid Range header", { status: 416 });
            }

            const chunksize = (end - start) + 1;
            console.log(`Handling Range request: bytes ${start}-${end}/${fileSize}, chunksize ${chunksize}`);

            fileStream = getTorrentFile(infoHash, fileInfo.originalIndex, { start, end });
            if (!fileStream) {
                console.warn(`Streaming failed: File stream unavailable for index ${fileIndex} (originalIndex: ${fileInfo.originalIndex}) on torrent ${infoHash} with range ${start}-${end}`);
                return new Response(`File stream unavailable for index ${fileIndex}`, { status: 404 });
            }

            headers = new Headers({
                'Content-Range': `bytes ${start}-${end}/${fileSize}`,
                'Accept-Ranges': 'bytes',
                'Content-Length': chunksize.toString(),
                'Content-Type': getContentType(fileInfo.name),
                'Access-Control-Allow-Origin': '*',
                'Access-Control-Allow-Headers': 'Range, Content-Type',
                'Access-Control-Allow-Methods': 'GET, HEAD',
            });
            status = 206;
        } else {
            console.log(`Handling full file request for ${fileInfo.name}`);
            fileStream = getTorrentFile(infoHash, fileInfo.originalIndex);
            if (!fileStream) {
                console.warn(`Streaming failed: File stream unavailable for index ${fileIndex} (originalIndex: ${fileInfo.originalIndex}) on torrent ${infoHash}`);
                return new Response(`File stream unavailable for index ${fileIndex}`, { status: 404 });
            }

            headers = new Headers({
                'Content-Length': fileSize.toString(),
                'Content-Type': getContentType(fileInfo.name),
                'Access-Control-Allow-Origin': '*',
                'Access-Control-Allow-Headers': 'Content-Type',
                'Access-Control-Allow-Methods': 'GET, HEAD',
            });
            status = 200;
        }

        await saveTorrentEntry(userId, infoHash, String(fileIndex), fileInfo.name);

        if (fileStream && req.signal) {
            // Stop downloading when client disconnects
            req.signal.addEventListener('abort', () => {
                console.log(`[Stream] Client disconnected ${infoHash}:${fileIndex}`);
                fileStream.destroy();
                // Deselect file to stop background downloads
                const engine = activeEngines.get(infoHash);
                if (engine && engine.files[fileIndex]) {
                    engine.files[fileIndex]?.deselect?.();
                }
            }, { once: true });
        }

        return new Response(fileStream as any, { status, headers });
    }

    console.warn(`Streaming failed: Path did not match expected format: ${url.pathname}`);
    return new Response("Not Found", { status: 404 });
}

/**
 * Helper function to determine the appropriate Content-Type (MIME type) based on file extension.
 * @param filename The name of the file, or undefined if not available.
 * @returns The appropriate Content-Type string.
 */
function getContentType(filename: string | undefined): string {
    const effectiveFilename = filename || 'unknown';
    const ext = path.extname(effectiveFilename).toLowerCase();

    switch (ext) {
        case '.mp4': return 'video/mp4';
        case '.webm': return 'video/webm';
        case '.ogg': return 'video/ogg';
        case '.mp3': return 'audio/mpeg';
        case '.wav': return 'audio/wav';
        case '.aac': return 'audio/aac';
        case '.flac': return 'audio/flac';
        case '.jpg':
        case '.jpeg': return 'image/jpeg';
        case '.png': return 'image/png';
        case '.gif': return 'image/gif';
        case '.bmp': return 'image/bmp';
        case '.webp': return 'image/webp';
        case '.txt': return 'text/plain';
        case '.html': return 'text/html';
        case '.css': return 'text/css';
        case '.js': return 'application/javascript';
        case '.json': return 'application/json';
        case '.pdf': return 'application/pdf';
        case '.zip': return 'application/zip';
        case '.tar': return 'application/x-tar';
        case '.gz': return 'application/gzip';
        case '.torrent': return 'application/x-torrent';
        case '.srt': return 'text/srt';
        default:
            console.warn(`Unknown file extension for Content-Type: ${ext}. Defaulting to application/octet-stream.`);
            return 'application/octet-stream';
    }
}