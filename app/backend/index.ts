/// <reference types="bun-types" />


import { handleTorrentRequest } from "./api/routes/torrent";
import { handleStreamRequest } from './api/routes/stream';

const PORT= process.env.PORT || 3001;

console.log(`Server starting at port: ${PORT}`);

const server = Bun.serve({
    port: PORT,

    async fetch(req: Request): Promise<Response>{
        const url = new URL(req.url);
        const path = url.pathname;
        const method = req.method;

        console.log(`Received request: ${method} ${path}`);

        if(path.startsWith("/api/torrent")){
            return handleTorrentRequest(req);
        }

        if(path.startsWith("/api/stream")){
            return handleStreamRequest(req);
        }

        if(path === '/'){
            return new Response("The home page works lol",{status:200});
        }

        return new Response("Not Found", {status: 404});
    },

    error(error: Error): Response {
        console.error("Server error:", error);
        return new Response("Internal Server Error", { status: 500 });
    },
});