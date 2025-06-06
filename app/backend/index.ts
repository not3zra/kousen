// src/index.ts

/// <reference types="bun-types" />

// Import the torrent routes handler
import { handleTorrentRequest } from './api/routes/torrent';
// Import the stream routes handler
import { handleStreamRequest } from './api/routes/stream';
// Import the captions routes handler
import { handleCaptionsRequest } from './api/routes/captions';

import { handleTranscodeRequest } from './api/routes/transcode' // Corrected import name

import { handleDurationRequest } from './api/routes/duration';

import {handleHLSRequest} from './api/routes/hls';


// Define the port the server will listen on
const PORT = process.env.PORT || 3001; // Use environment variable or default to 3001

console.log(`Bun backend server starting on port ${PORT}`);

// Define allowed origin for CORS (needed for OPTIONS preflight and actual responses)
const ALLOWED_ORIGIN = 'http://localhost:3000';

const server = Bun.serve({
    port: PORT,
    // Define the fetch handler for incoming requests
    async fetch(req: Request): Promise<Response> {
        const url = new URL(req.url);
        const path = url.pathname;
        const method = req.method;

        console.log(`Received request: ${method} ${path}`);

        // --- CORS Preflight (OPTIONS) Handling ---
        // Browsers send an OPTIONS request before the actual request for cross-origin requests
        if (method === 'OPTIONS') {
            return new Response(null, {
                status: 204, // No Content
                headers: {
                    'Access-Control-Allow-Origin': ALLOWED_ORIGIN,
                    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS, HEAD', // Ensure all methods your API uses are listed
                    'Access-Control-Allow-Headers': 'Content-Type, Range', // Ensure all headers your API uses are listed (Range for streaming)
                    'Access-Control-Max-Age': '86400', // Cache preflight response for 24 hours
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
        // NEW: Route for captions
        else if (path.startsWith('/api/captions')) { // Ensure this block is present
            response = await handleCaptionsRequest(req);
        }
        // Route for MP4 transcoding
        else if (path.startsWith('/api/transcode')){ 
            response = await handleTranscodeRequest(req);
        }
        else if (path.startsWith('/api/duration')){
            response = await handleDurationRequest(req);
        }
        else if (path.startsWith('/api/hls')){
            response = await handleHLSRequest(req);
        }
        else if (path === '/') {
            response = new Response("The home page works lol", { status: 200 });
        } else {
            response = new Response("Not Found", { status: 404 });
        }

        response.headers.set('Access-Control-Allow-Origin', ALLOWED_ORIGIN);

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

// IMPORTANT: Add global error handlers to catch unhandled exceptions and promise rejections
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

