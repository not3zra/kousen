import { torrents } from "../../db/schema";
import { withAuth } from "../../auth/middleware";
import { eq, and } from "drizzle-orm";
import { db } from "../../db";

export async function handleProgressRequest(req: Request): Promise<Response> {
  const auth = await withAuth(req);
  if (auth instanceof Response) return auth;
  const { userId } = auth;

  if (req.method != 'POST'){
    return new Response('Only POST requests are allowed', { status: 405 });
  }

  const {infoHash, fileIndex, position } = await req.json() as any;

  if (!infoHash || fileIndex === undefined || position === undefined) {
    return new Response("Missing required fields", { status: 400 });
  }

  await db
    .update(torrents)
    .set({
      lastPosition: position,
      lastWatched: Date.now(),
    })
    .where(
      and(
        eq(torrents.userId, userId),
        eq(torrents.infoHash, infoHash),
        eq(torrents.fileIndex, fileIndex.toString())
      )
    )
    .run();
    console.log("progress updated")

  return new Response("Progress updated", { status: 200 });
}
