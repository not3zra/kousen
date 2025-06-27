import { torrents } from "../../db/schema";
import { withAuth } from "../../auth/middleware";
import { and, eq, gt, desc } from "drizzle-orm";
import { db } from "../../db";

export async function handleHistoryRequest(req: Request){
    const auth = await withAuth(req);
    if (auth instanceof Response) return auth;
    const { userId } = auth;

    if(req.method === "GET"){

        const result = await db
        .select()
        .from(torrents)
        .where(
        and(
            eq(torrents.userId, userId),
            gt(torrents.lastPosition, 0)
        )
        )
        .orderBy(desc(torrents.lastWatched));

        return new Response(JSON.stringify(result),{
            headers: {
                'Content-Type': 'application/json',
            },
        })
    }

    if (req.method === "DELETE") {
        let body: any = {};

        try {
            body = await req.json();
        } catch {
            // No JSON body — treat as clear-all request
        }

        if (body.hasOwnProperty("infoHash") && body.hasOwnProperty("fileIndex")) {
            await db.delete(torrents).where(
            and(
                eq(torrents.userId, userId),
                eq(torrents.infoHash, body.infoHash),
                eq(torrents.fileIndex, body.fileIndex.toString())
            )
            );
        } else {
            // Clear all history for the user
            await db.delete(torrents).where(eq(torrents.userId, userId));
        }

        return new Response(JSON.stringify({ success: true }), {
            headers: { "Content-Type": "application/json" }
        });
    }


    return new Response("Method not allowed", { status:405 });
}