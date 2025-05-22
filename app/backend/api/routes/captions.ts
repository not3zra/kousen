import { readFileContent, getTorrentInfo } from '../../torrentHandler'; 
import { srtToVtt } from '../../utils/srtToVtt';     
import path from 'path'; 

const BASE_PATH = '/api/captions';

/**
 * Handles incoming requests for the /api/captions/:infoHash/:fileIndex route.
 * This route serves converted WebVTT (.vtt) subtitle files.
 * @param req The incoming Request object.
 * @returns A Promise resolving to a Response object.
 */
export async function handleCaptionsRequest(req: Request): Promise<Response> {
    const url = new URL(req.url);
    const pathName = url.pathname;
    const method = req.method;

    if (method !== 'GET') {
        return new Response('Method Not Allowed', { status: 405 });
    }

    const match = pathName.match(/^\/api\/captions\/([a-f0-9]{40})\/(\d+)$/i);

    if (!match) {
        return new Response('Invalid Captions URL Format', { status: 400 });
    }

    const infoHash = match[1]!;
    const fileIndex = parseInt(match[2]!, 10);

    console.log(`Request for captions: infoHash=${infoHash}, fileIndex=${fileIndex}`);

    try {
        const fileBuffer = await readFileContent(infoHash, fileIndex);
        const srtContent = fileBuffer.toString('utf8'); // Assuming SRT is UTF-8 encoded

        const torrentInfo = (await getTorrentInfo(infoHash));
        if (!torrentInfo || !torrentInfo.files || !torrentInfo.files[fileIndex]) {
            return new Response('Torrent or file not found for caption conversion', { status: 404 });
        }

        const fileName = torrentInfo.files[fileIndex].name;
        const fileExtension = path.extname(fileName).toLowerCase();

        if (fileExtension !== '.srt') {
            console.warn(`Attempted to serve non-SRT file as caption: ${fileName}`);
            return new Response('Only .srt files can be converted to .vtt via this endpoint.', { status: 415 }); // Unsupported Media Type
        }

        const vttContent = srtToVtt(srtContent);

        return new Response(vttContent, {
            status: 200,
            headers: {
                'Content-Type': 'text/vtt',
                'Cache-Control': 'public, max-age=31536000', 
            },
        });

    } catch (error) {
        console.error(`Error serving captions for ${infoHash}/${fileIndex}:`, error);
        return new Response(JSON.stringify({
            error: 'Failed to retrieve or convert captions',
            details: error instanceof Error ? error.message : String(error)
        }), {
            status: 500,
            headers: { 'Content-Type': 'application/json',
             },
        });
    }
}
