'use client';

import VideoPlayer from "@/components/VideoPlayer";
import { fetchTorrentInfo } from "@/lib/api";
import { TorrentInfo as TorrentInfoType, TorrentFile } from "@/types/torrent";
import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import TorrentInfoDisplay from "@/components/TorrentInfo";
import FileSelector from "@/components/FileSelector";

export default function Stream() {
  const params = useParams();
  const infoHash = params?.infoHash as string;

  const [torrentInfo, setTorrentInfo] = useState<TorrentInfoType | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [selectedFile, setSelectedFile] = useState<TorrentFile | null>(null);
  const [showDetails, setShowDetails] = useState<boolean>(false);

  useEffect(() => {
    let intervalId: NodeJS.Timeout;

    async function loadTorrentInfo() {
      try {
        setLoading(true);
        const data = await fetchTorrentInfo(infoHash);
        setTorrentInfo(data);
        setError(null);
      } catch (error) {
        setError(
          "Failed to load torrent info: " +
            (error instanceof Error ? error.message : String(error))
        );
      } finally {
        setLoading(false);
      }
    }

    if (infoHash) {
      loadTorrentInfo();
      intervalId = setInterval(loadTorrentInfo, 3000); // poll every 3 seconds
    }

    return () => {
      if (intervalId) clearInterval(intervalId);
    };
  }, [infoHash]);

  if (loading && !torrentInfo) {
    // Initial load spinner
    return <div className="text-center p-4">Loading torrent info...</div>;
  }

  if (error) {
    return (
      <div className="text-center p-4 text-red-500">
        <p>{error}</p>
        <button
          onClick={() => {
            setError(null);
            setLoading(true);
            fetchTorrentInfo(infoHash)
              .then((data) => {
                setTorrentInfo(data);
                setError(null);
              })
              .catch((err) =>
                setError(
                  "Failed to load torrent info: " +
                    (err instanceof Error ? err.message : String(err))
                )
              )
              .finally(() => setLoading(false));
          }}
          className="mt-4 px-4 py-2 bg-blue-600 text-white rounded hover:bg-blue-700"
        >
          Retry
        </button>
      </div>
    );
  }

  if (!torrentInfo) {
    return (
      <div className="text-center p-4 text-gray-500">
        No torrent info available.
      </div>
    );
  }

  return (
    <main className="flex min-h-screen flex-col items-center p-4">
      <h1 className="text-2xl font-bold mb-4">{torrentInfo.name}</h1>

      <FileSelector files={torrentInfo.files} onSelect={setSelectedFile} />

      <button
        onClick={() => setShowDetails((prev) => !prev)}
        className="my-4 px-4 py-2 bg-gray-700 text-white rounded hover:bg-gray-600"
      >
        {showDetails ? "Hide Torrent Details" : "Show Torrent Details"}
      </button>

      {showDetails && (
        <TorrentInfoDisplay info={torrentInfo} fileIndex={selectedFile?.originalIndex ?? 0} />
      )}

      <br />

      {selectedFile && <VideoPlayer infoHash={infoHash} fileIndex={selectedFile.originalIndex} />}
    </main>
  );
}
