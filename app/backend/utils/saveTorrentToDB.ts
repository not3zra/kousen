import { torrents } from "../db/schema"; 
import { db } from "../db"; // your Drizzle DB instance
import { and, eq } from "drizzle-orm";

// Upsert torrent entry (one per user + file combo)
export async function saveTorrentEntry(userId: string, infoHash: string, fileIndex: string, fileName: string | undefined) {
  try {
    const existing = await db
    .select()
    .from(torrents)
    .where(
        and(
        eq(torrents.userId, userId),
        eq(torrents.infoHash, infoHash),
        eq(torrents.fileIndex, fileIndex.toString())
        )
    )
    .get();

    if (!existing) {
      await db.insert(torrents).values({
        id: `${userId}_${infoHash}_${fileIndex}`, // optional: your PK strategy
        userId,
        infoHash,
        fileIndex: fileIndex.toString(),
        fileName: fileName!.toString(),
        lastPosition: 0,
        lastWatched: Date.now(),
      });
    } else {
      // Update lastWatched timestamp if already exists
      await db
        .update(torrents)
        .set({ lastWatched: Date.now() })
        .where(eq(torrents.id, existing.id))
        .run();
    }
  } catch (e) {
    console.error("[saveTorrentEntry error]", e);
  }
}
