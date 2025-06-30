/// <reference types="bun-types" />

import { handleTorrentRequest } from './api/routes/torrent';

import { handleStreamRequest } from './api/routes/stream';

import { handleAuthRequest} from './api/routes/auth'

import { handleTranscodeRequest } from './api/routes/transcode' 

import { handleCaptionsRequest } from './api/routes/captions'

import { handleDurationRequest } from './api/routes/duration';

import { handleHLSRequest } from './api/routes/hls';

import { handleProgressRequest } from './api/routes/progress'

import { handleContinueRequest } from './api/routes/continue'

import { handleHistoryRequest } from './api/routes/history'

import { handleLogout } from './api/routes/logout'

import { handleHealthCheck } from './api/routes/health'

const PORT = Bun.env.PORT || "3001"; 

console.log(`Bun backend server starting on port ${PORT}`);

const ALLOWED_ORIGIN = Bun.env.FRONTEND_URL || "http://localhost:3000";

const server = Bun.serve({
    port: PORT,
    // Define the fetch handler for incoming requests
    async fetch(req: Request): Promise<Response> {
        const url = new URL(req.url);
        const path = url.pathname;
        const method = req.method;

        console.log(`Received request: ${method} ${path}`);

        // --- CORS Preflight (OPTIONS) Handling ---
        if (method === 'OPTIONS') {
            return new Response(null, {
                status: 204, 
                headers: {
                    'Access-Control-Allow-Origin': ALLOWED_ORIGIN,
                    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS, HEAD, DELETE',
                    'Access-Control-Allow-Headers': 'Authorization, Content-Type, Range, Cookie, Accept', 
                    'Access-Control-Max-Age': '86400',
                    'Access-Control-Allow-Credentials': 'true', 
                },
            });
        }

        let response: Response;

        // Basic routing based on the request path

        // Route for torrent management API
        if (path.startsWith('/api/torrent')) {
            response = await handleTorrentRequest(req);
        }
        // Route for streaming torrent files
        else if (path.startsWith('/api/stream')) { // Use else if for proper routing order
            response = await handleStreamRequest(req);
        }
        else if(path.startsWith('/api/captions')){
            response = await handleCaptionsRequest(req);
        }
        // Route for MP4 transcoding
        // else if (path.startsWith('/api/transcode')){ 
        //     response = await handleTranscodeRequest(req);
        // }
        else if (path.startsWith('/api/duration')){
            response = await handleDurationRequest(req);
        }
        else if (path.startsWith('/api/hls')){
            response = await handleHLSRequest(req);
        }
        else if (path.startsWith('/api/auth')){
            response = await handleAuthRequest(req);
        }
        else if (path.startsWith('/api/progress')){
            response = await handleProgressRequest(req);
        }
        else if (path.startsWith('/api/continue')){
            response = await handleContinueRequest(req);
        }
        else if (path.startsWith('/api/history')){
            response = await handleHistoryRequest(req);
        }
        else if (path.startsWith('/api/logout')){
            response = await handleLogout(req);
        }
        else if (path.startsWith('/api/health')){
            response = await handleHealthCheck(req);
        }
        else if (path === '/') {
            response = new Response("The home page works lol", { status: 200 });
        } else {
            response = new Response("Not Found", { status: 404 });
        }

        response.headers.set('Access-Control-Allow-Origin', ALLOWED_ORIGIN);
        response.headers.set('Access-Control-Allow-Credentials','true');

        return response;
    },
    // Optional: Add error handling for the server
    error(error: Error): Response {
        console.error("Server error:", error);
        const errorResponse = new Response("Internal Server Error", { status: 500 });
        errorResponse.headers.set('Access-Control-Allow-Origin', ALLOWED_ORIGIN); // Ensure CORS on error responses
        return errorResponse;
    },
    idleTimeout: 60, 
});

process.on('unhandledRejection', (reason, promise) => {
    console.error('CRITICAL ERROR: Unhandled Rejection at:', promise, 'reason:', reason);
    // Log the error and consider if you want to exit the process or try to recover.
    // For debugging, it's often best to let it crash to get the full stack trace.
    // process.exit(1); 
});

process.on('uncaughtException', (error) => {
    console.error('CRITICAL ERROR: Uncaught Exception:', error);
    // This is a synchronous error, the process is in a bad state.
    // Log the error and gracefully exit.
    // process.exit(1); 
});


console.log(`Bun backend server is listening on ${server.hostname}:${server.port}`);

