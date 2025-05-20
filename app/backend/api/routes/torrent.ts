import { addTorrent, getTorrentInfo, getAllTorrentInfo, torrentEvents } from '../../torrentHandler';


const BASE_PATH = "/api/torrent";

interface AddTorrentRequestBody {
    magnetURI?: string; // magnetLink is expected, but might be missing or null/undefined initially
}


export async function handleTorrentRequest(req:Request) {
    const url = new URL(req.url);
    const path = url.pathname;
    const method = req.method;

    const relativePath = path.substring(BASE_PATH.length);

    const infoHashMatch = relativePath.match(/^\/([a-f0-9]{40})$/i);

    if (req.method === 'OPTIONS') {
    return new Response(null, {
        status: 204,
        headers: {
        'Access-Control-Allow-Origin': 'http://localhost:3000',
        'Access-Control-Allow-Methods': 'POST, GET, OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type',
        },
    });
    }

    if( method === "GET" && infoHashMatch){
        const infoHash: string = infoHashMatch[1]!;
        console.log(`Matched GET /api/torrent/:infoHash with infoHash: ${infoHash}`);
        return handleGetTorrentInfo(infoHash);
    }

    if( method === "POST" && relativePath === "/add"){
        return handleAddTorrent(req);
    }

    if( method === "GET" && relativePath==="/"){
        return handleGetAllTorrents(req);
    }
    
    return new Response("No torrents found", {status: 404});
}


async function handleAddTorrent(req: Request): Promise<Response> {
    try{
        const body: unknown = await req.json();
        
         if (
            typeof body !== 'object' ||
            body === null || // Ensure body is not null
            !('magnetURI' in body) || // Check if magnetLink property exists
            typeof (body as any).magnetURI!== 'string' || // Check if magnetLink is a string (using as any temporarily for property access)
            (body as any).magnetURI.trim() === '' // Check if the string is not empty
        ) {
             return new Response(JSON.stringify({ error: 'Missing or invalid magnetURI in request body' }), {
                status: 400,
                headers: { 'Content-Type': 'application/json',
                    "Access-Control-Allow-Origin": "http://localhost:3000",
                 },
            });
        }

        const magnetURI = (body as AddTorrentRequestBody).magnetURI as string;


        console.log(`Adding torrent: ${magnetURI} `);

        const infoHash=addTorrent(magnetURI);

        return new Response(JSON.stringify({ success: true, infoHash: infoHash }), {
            status: 200,
            headers: { 'Content-Type': 'application/json',
                    "Access-Control-Allow-Origin": "http://localhost:3000",
             },
        });
    }catch(error){

        console.log("Unable to add torrent: ", error);
        return new Response(JSON.stringify({  error: 'Failed to add torrent', details: error instanceof Error ? error.message : String(error)  }), {
            status: 500,
            headers: { 'Content-Type': 'application/json',
                    "Access-Control-Allow-Origin": "http://localhost:3000",
                 },
            });
    }
    
}


async function handleGetTorrentInfo(infoHash: string): Promise<Response> {
    try{
        const torrentInfo = getTorrentInfo(infoHash);

        if(!torrentInfo){
            return new Response(JSON.stringify({ error: 'Torrent not found' }), {
                status: 404,
                headers: { 
                    'Content-Type': 'application/json',
                    "Access-Control-Allow-Origin": "http://localhost:3000",
                 },

            });

        }

        return new Response(JSON.stringify(torrentInfo), {
            status: 200,
            headers: { 
                'Content-Type': 'application/json',
                "Access-Control-Allow-Origin": "http://localhost:3000",
             },
        });
        }catch(error){
            console.log("Unable to get torrent info: ", error);
            return new Response(JSON.stringify({  error: 'Failed to get torrent info', details: error instanceof Error ? error.message : String(error)  }), {
                    status: 500,
                    headers: { 
                        'Content-Type': 'application/json',
                        "Access-Control-Allow-Origin": "http://localhost:3000",
                    },
        });
    }
}


async function handleGetAllTorrents(req: Request): Promise<Response> {
    try{

        console.log("Getting info for all active torrents");
        const allTorrentInfo=getAllTorrentInfo();

        return new Response(JSON.stringify(allTorrentInfo),{
            status: 200,
            headers: { 
                'Content-Type': 'application/json',
                "Access-Control-Allow-Origin": "http://localhost:3000",
             },
        });
    }catch(error){
        console.log("Unable to get all torrents: ", error);
        return new Response(JSON.stringify({  error: 'Failed to get all torrents', details: error instanceof Error ? error.message : String(error)  }), {
            status: 500,
            headers: { 
                'Content-Type': 'application/json',
                "Access-Control-Allow-Origin": "http://localhost:3000",
             },
        });
    }
}