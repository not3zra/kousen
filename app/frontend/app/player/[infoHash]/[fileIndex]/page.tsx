'use client';

import { fetchTorrentInfo } from "@/lib/api";
import { TorrentInfo as TorrentInfoType, TorrentFile } from "@/types/torrent";
import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import TorrentInfoDisplay from "@/components/TorrentInfo";
import FileSelector from "@/components/FileSelector";
import { isStreamableVideo } from "@/lib/utils";
import HlsPlayerComponent from "@/components/HLSPlayer";

export default function Stream() {
  const params = useParams();
  const router = useRouter();
  const infoHash = params?.infoHash as string;
  const fileIndex = params?.fileIndex ? parseInt(params.fileIndex as string, 10) : undefined;

  const [torrentInfo, setTorrentInfo] = useState<TorrentInfoType | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [selectedFile, setSelectedFile] = useState<TorrentFile | null>(null);
//   const [showDetails, setShowDetails] = useState<boolean>(false);
  const [showFileSelector, setShowFileSelector] = useState<boolean>(false);

  

  useEffect(() => {
    let intervalId: NodeJS.Timeout;

    async function loadTorrentInfo() {
      try {
        setLoading(true);
        const data = await fetchTorrentInfo(infoHash);
        setTorrentInfo(data);
        setError(null);
        if (data.ready) clearInterval(intervalId);
        if (data.files && !selectedFile) {
          const file =
            (fileIndex !== undefined && data.files.find(f => f.originalIndex === fileIndex)) ||
            data.files.find(f => isStreamableVideo(f.name)) ||
            data.files[0];
            
          if (file) {
            setSelectedFile(file);
            if (fileIndex === undefined || fileIndex !== file.originalIndex) {
              router.replace(`/player/${infoHash}/${file.originalIndex}`);
            }
          }
        }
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
      intervalId = setInterval(loadTorrentInfo, 3000);
    }

    return () => {
      if (intervalId) clearInterval(intervalId);
    };
  }, [infoHash, fileIndex, selectedFile, router]);

  if (loading && !torrentInfo) {
    return <div className="text-center p-4 text-xl font-sans">Loading torrent info...</div>;
  }

  if (error) {
    return (
      <div className="text-center p-4 text-red-500 text-lg font-sans">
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
      <div className="text-center p-4 text-lg text-gray-500 font-sans">
        No torrent info available.
      </div>
    );
  }

  return (
  <main className="relative h-screen bg-black overflow-hidden">
      {selectedFile && (
        <div className="fixed inset-0 z-0">
          <HlsPlayerComponent infoHash={infoHash} fileIndex={selectedFile.originalIndex} fileName={selectedFile.name}/>
        </div>
      )}
      <button
        onClick={() => router.push('/')}
        className="fixed top-4 left-4 z-20 bg-gray-900/80 text-white rounded-full p-2 hover:bg-gray-700 transition-transform duration-200 hover:scale-105"
        aria-label="Back to homepage"
      >
        <svg xmlns="http://www.w3.org/2000/svg" className="h-7 w-7" fill="none" viewBox="0 0 24 24" stroke="currentColor">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
        </svg>
      </button>
      <div className="fixed top-4 right-4 z-20 text-right flex space-x-2 items-center text-sm font-sans">
        <TorrentInfoDisplay info={torrentInfo} />
        <button
          onClick={() => setShowFileSelector(!showFileSelector)}
          className="bg-gray-900/80 text-white rounded px-4 py-2 text-md hover:bg-gray-700 transition-colors duration-200 font-sans"
          aria-expanded={showFileSelector}
          aria-label="Toggle file selector"
        >
          {showFileSelector ? 'Hide Files' : 'Files'}
        </button>
        {showFileSelector && (
          <div className="absolute mt-30 bg-gray-900/90 rounded-lg shadow-lg p-3 w-full max-w-[200px] right-0 transform-gpu transition-opacity duration-300 font-sans">
            <FileSelector files={torrentInfo.files} onSelect={(file) => { setSelectedFile(file); setShowFileSelector(false); }} />
          </div>
        )}
      </div>
    </main>
  );
}