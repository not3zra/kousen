'use client';

import { fetchTorrentInfo } from "@/lib/api";
import { TorrentInfo as TorrentInfoType, TorrentFile } from "@/types/torrent";
import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import TorrentInfoDisplay from "@/components/TorrentInfo";
import FileSelector from "@/components/FileSelector";
import { isStreamableVideo } from "@/lib/utils";
import { requiresTranscoding } from "@/lib/utils";
import VideoPlayer from "@/components/VideoPlayer";
import HlsPlayerComponent from "@/components/HLSPlayer";
import { withAuth } from "@/components/WithAuth";

function Stream() {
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
  const [switchingFile, setSwitchingFile] = useState(false);


  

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
              setSwitchingFile(false);
            }
          }
          setSwitchingFile(false);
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

  if (switchingFile) {
  return (
    <div className="flex h-screen items-center justify-center bg-black text-white text-xl font-semibold font-sans">
      Switching file...
    </div>
  );
}

  return (
  <main className="relative h-screen bg-black overflow-hidden">
      {selectedFile && (
        <div className="fixed inset-0 z-0">
         {!requiresTranscoding(selectedFile.name) ? (
          <VideoPlayer
            infoHash={infoHash}
            fileIndex={selectedFile.originalIndex}
            fileName={selectedFile.name}
            allTorrentFiles={torrentInfo.files}
          />
    ) : (
      <HlsPlayerComponent
        infoHash={infoHash}
        fileIndex={selectedFile.originalIndex}
        fileName={selectedFile.name}
      />
    )}
        </div>
      )}
      <button
        onClick={() => router.push('/home')}
        className="fixed top-4 left-4 z-20 text-white bg-black/50 hover:bg-white/10 p-2 rounded-full transition-all duration-200 backdrop-blur-sm transition-transform duration-200 hover:scale-105"
        aria-label="Back to homepage"
      >
       <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor" className="size-7.5">
        <path strokeLinecap="round" strokeLinejoin="round" d="M15.75 19.5 8.25 12l7.5-7.5" />
      </svg>

      </button>
    <div className="fixed top-4 right-4 z-20 flex items-center gap-4 text-sm font-sans">
      {/* Torrent Info Display */}
      <TorrentInfoDisplay info={torrentInfo} />

      {/* File Toggle Button + Selector */}
      <div className="relative">
      <button
        onClick={() => setShowFileSelector(!showFileSelector)}
        className="text-white bg-black/50 hover:bg-white/10 px-3 py-2 rounded-md transition-colors"
        aria-expanded={showFileSelector}
        aria-label="Toggle file selector"
      >
        {showFileSelector ? (
            <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor" className="w-7.5 h-7.5">
              <path strokeLinecap="round" strokeLinejoin="round" d="M15 13.5H9m4.06-7.19-2.12-2.12a1.5 1.5 0 0 0-1.061-.44H4.5A2.25 2.25 0 0 0 2.25 6v12a2.25 2.25 0 0 0 2.25 2.25h15A2.25 2.25 0 0 0 21.75 18V9a2.25 2.25 0 0 0-2.25-2.25h-5.379a1.5 1.5 0 0 1-1.06-.44Z" />
            </svg>
        ) : (
          <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor" className="w-7.5 h-7.5">
              <path strokeLinecap="round" strokeLinejoin="round" d="M12 10.5v6m3-3H9m4.06-7.19-2.12-2.12a1.5 1.5 0 0 0-1.061-.44H4.5A2.25 2.25 0 0 0 2.25 6v12a2.25 2.25 0 0 0 2.25 2.25h15A2.25 2.25 0 0 0 21.75 18V9a2.25 2.25 0 0 0-2.25-2.25h-5.379a1.5 1.5 0 0 1-1.06-.44Z" />
            </svg>
        )}
      </button>

      {/* Animated dropdown */}
      <div
        className={`absolute right-0 mt-2 w-48 bg-black/80 backdrop-blur-md rounded-lg shadow-lg p-3 z-50 transition-all duration-300 ease-out transform-gpu
          ${showFileSelector ? 'opacity-100 scale-100 translate-y-0 pointer-events-auto' : 'opacity-0 scale-95 translate-y-1 pointer-events-none'}`}
      >
        <FileSelector
          files={torrentInfo.files}
          onSelect={(file) => {
            setShowFileSelector(false);
            router.replace(`/player/${infoHash}/${file.originalIndex}`);
            setSelectedFile(file)
          }}
        />
      </div>
    </div>

    </div>

    </main>
  );
}

export default withAuth(Stream)