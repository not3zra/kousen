import { TorrentInfo } from "@/types/torrent";

const BACKEND_URL = process.env.NEXT_PUBLIC_BACKEND_URL || 'http://localhost:3001';

export async function fetchTorrentInfo(infoHash: string): Promise<TorrentInfo> {
    const res = await fetch(`${BACKEND_URL}/api/torrent/${infoHash}`);
    if (!res.ok) throw new Error("Failed to fetch torrent info.");
    return res.json();
}


export async function addTorrent(magnetURI: string): Promise<{ infoHash: string } | { error: string }> {
  try {
    const res = await fetch(`${BACKEND_URL}/api/torrent/add`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ magnetURI }),
    });

    const data = await res.json();

    if (!res.ok) {
      return { error: data.error || "Unknown error" };
    }

    return { infoHash: data.infoHash };
  } catch (err) {
    return { error: (err as Error).message };
  }
}


// export async function fetchAddedTorrents()
