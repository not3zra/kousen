import { torrents } from "../../db/schema";
import { withAuth } from "../../auth/middleware";
import { and, eq, gt } from "drizzle-orm";
import { db } from "../../db";

export async function handleContinueRequest(req: Request): Promise<Response> {
  const auth = await withAuth(req);
  if (auth instanceof Response) return auth;
  const { userId } = auth;

  if (req.method !== "GET") {
    return new Response("Method not allowed", { status: 405 });
  }

  const url = new URL(req.url);
  const [, , , infoHash, fileIndex] = url.pathname.split("/");

  if (!infoHash || !fileIndex) {
    return new Response("Missing infoHash or fileIndex", { status: 400 });
  }

  const result = await db
    .select()
    .from(torrents)
    .where(
      and(
        eq(torrents.userId, userId),
        eq(torrents.infoHash, infoHash),
        eq(torrents.fileIndex, fileIndex),
        gt(torrents.lastPosition, 0)
      )
    )
    .limit(1)
    .all();

  return new Response(JSON.stringify(result), {
    headers: { "Content-Type": "application/json" },
  });
}

