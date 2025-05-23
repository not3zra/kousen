import {getAccurateVideoDuration} from '../../torrentHandler'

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
                formatted: formatDuration(duration)
            }), {
                status: 200,
                headers: { 
                    'Content-Type': 'application/json',
                    'Cache-Control': 'public, max-age=3600', // Cache for 1 hour
                    'Access-Control-Allow-Origin': '*'
                }
            });
        } catch (error) {
            console.error('Duration request error:', error);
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