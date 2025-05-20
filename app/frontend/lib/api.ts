import { TorrentInfo } from "@/types/torrent";
import axios from "axios";

export async function fetchTorrentInfo(infoHash: string): Promise<TorrentInfo>{

    try{
        const res = await axios.get(`http://localhost:3001/api/torrent/${infoHash}`);
        const torrentInfo = res.data;
        return torrentInfo
    }
    catch(error){
        throw new Error("Failed to fetch torrent info.")
        console.log(error);
    };

}


export async function addTorrent(magnetURI: string): Promise<{ infoHash: string } | { error: string }> {
  try {
    const res = await fetch("http://localhost:3001/api/torrent/add", {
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
