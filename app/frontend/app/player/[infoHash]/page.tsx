'use client';

import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { fetchTorrentInfo } from "@/lib/api";
import { TorrentInfo as TorrentInfoType, TorrentFile } from "@/types/torrent";
import FileSelector from "@/components/FileSelector"; // Keep this import for the FileSelector component
import { isStreamableVideo } from "@/lib/utils";
import { withAuth } from "@/components/WithAuth";


function AutoRedirectStream() {
  const { infoHash } = useParams();
  const router = useRouter();
  const [torrentInfo, setTorrentInfo] = useState<TorrentInfoType | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [manualMode, setManualMode] = useState(false);
  const [unsupportedMessage, setUnsupportedMessage] = useState<string | null>(null);


  useEffect(() => {
    let intervalId: NodeJS.Timeout;

    const loadTorrent = async () => {
      try {
        const data = await fetchTorrentInfo(infoHash as string);
        setTorrentInfo(data); // Always update torrentInfo

        if (data.ready) {
            clearInterval(intervalId); // Stop polling once metadata is ready
            // Attempt to find a streamable video
            const playable = data.files.find(f => isStreamableVideo(f.name));
            if (playable) {
                // If a playable file is found, redirect to the player page
                router.replace(`/player/${infoHash}/${playable.originalIndex}`);
            } else {
                // If no playable file is found, switch to manual selection mode
                setManualMode(true);
            }
        } else {
            // If not ready, ensure we stay in loading or manual mode if already there
            // and continue polling
            setLoading(true); // Keep loading state true if metadata is not ready
        }
      } catch (err) {
        setError("Failed to load torrent info: " + (err instanceof Error ? err.message : String(err)));
        if (intervalId) clearInterval(intervalId); // Stop polling on error
      } finally {
        setLoading(false); // Set loading to false after first attempt
      }
    };

    if (infoHash) {
      loadTorrent(); // Initial load
      intervalId = setInterval(loadTorrent, 3000); // Start polling
    }

    // Cleanup function to clear the interval when the component unmounts
    return () => {
        if (intervalId) clearInterval(intervalId);
    };
  }, [infoHash, router]); // Depend on infoHash and router for effect re-runs


  function handleManualSelection(file: TorrentFile) {
    // Now, allow selection of any file that is streamable (natively or via transcoding)
    if (isStreamableVideo(file.name)) {
      router.replace(`/player/${infoHash}/${file.originalIndex}`);
    } else {
      setUnsupportedMessage(`"${file.name}" is not a recognized video format for streaming.`);
    }
  }

  if (loading) {
    return <div className="text-center p-4 text-xl font-sans">Scanning torrent for playable files...</div>;
  }

  if (error) {
    return (
      <div className="text-center p-4 text-red-500 font-sans">
        <p>{error}</p>
        <button
          className="mt-4 px-4 py-2 bg-blue-600 text-white rounded hover:bg-blue-700"
          onClick={() => {
            setError(null);
            setLoading(true);
            // Re-trigger the useEffect by changing infoHash or a dummy state if needed
            // For now, simply setting loading to true will make it re-evaluate on next render
          }}
        >
          Retry
        </button>
      </div>
    );
  }

  // If torrentInfo is not yet available, or files are not yet ready,
  // and we are not in manual mode, show a waiting message.
  if (!torrentInfo || (!torrentInfo.ready && !manualMode)) {
      return (
          <div className="text-center p-4 text-lg text-gray-500 font-sans">
              <p>Waiting for torrent metadata to be ready...</p>
              {torrentInfo && <p className="text-md">Current State: {torrentInfo.state}</p>}
          </div>
      );
  }

  // If torrentInfo is ready but no streamable files, or we are in manual mode
  return (
    <div className="p-4 text-center font-sans">
      <h1 className="text-2xl font-bold mb-4">{torrentInfo.name}</h1>
      {manualMode && (
        <>
          <p className="mb-2">No automatically playable video file found. Please select a file manually:</p>
          {/* FileSelector component already uses isStreamableVideo internally */}
          <FileSelector files={torrentInfo.files} onSelect={handleManualSelection} />
          {unsupportedMessage && (
            <div className="mt-4 text-red-500">{unsupportedMessage}</div>
          )}
        </>
      )}
    </div>
  );
}

export default withAuth(AutoRedirectStream);