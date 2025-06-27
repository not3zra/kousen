'use client';
import { formatTime } from '@/lib/utils';
import { TorrentHistoryEntry } from '@/types/torrent';
import { useRouter } from 'next/navigation';

interface Props {
  torrentList: TorrentHistoryEntry[];
  loading: boolean;
  error: string | null;
  onResume: (infoHash: string, fileIndex: string) => void;
  onDelete: (infoHash: string, fileIndex: string) => void;
  onClearAll: () => void;
  onClose?: () => void;
}

export default function WatchHistoryDropdown({
  torrentList,
  loading,
  error,
  onResume,
  onDelete,
  onClearAll,
  onClose,
}: Props) {
    const router = useRouter()
  return (
    <div className="absolute right-0 top-full mt-2 w-80 sm:w-96 max-h-[400px] overflow-y-auto bg-black/80 border border-white/10 backdrop-blur-lg rounded-xl shadow-lg p-4 z-50 text-white text-sm space-y-3 custom-scrollbar transition-all duration-300 ease-out transform-gpu">
      <div className="flex items-center justify-between mb-2">
        <h3 className="text-base font-semibold">Watch History</h3>
        {onClose && (
          <button onClick={onClose} className="hover:text-zinc-400 text-white/70 text-xl leading-none">
            &times;
          </button>
        )}
      </div>

      {loading && <p className="text-zinc-400">Loading...</p>}
      {error && <p className="text-red-400">{error}</p>}
      {!loading && torrentList.length === 0 && (
        <p className="text-zinc-500">No history found.</p>
      )}

      <ul className="space-y-3">
        {torrentList.map((torrent) => (
          <li
            key={`${torrent.infoHash}-${torrent.fileIndex}`}
            className="bg-white/5 border border-white/10 backdrop-blur-sm rounded-lg px-3 py-2 flex items-start justify-between hover:bg-white/10 transition"
          >
            <div className="overflow-hidden">
              <p className="text-xs font-medium truncate" title={torrent.fileName}>
                {torrent.fileName}
              </p>
              <p className="text-xs text-zinc-400">Watched till {formatTime(torrent.lastPosition)}</p>
            </div>
            <div className="flex gap-2 ml-2">
              <button
                onClick={() => onResume(torrent.infoHash, torrent.fileIndex)}
                className="hover:text-blue-400 transition"
                aria-label="Resume"
                title="Resume"
              >
                <svg xmlns="http://www.w3.org/2000/svg" className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth={1.5} viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M5.25 5.653c0-.856.917-1.398 1.667-.986l11.54 6.347a1.125 1.125 0 010 1.972l-11.54 6.347a1.125 1.125 0 01-1.667-.986V5.653z" />
                </svg>
              </button>
              <button
                onClick={() => onDelete(torrent.infoHash, torrent.fileIndex)}
                className="hover:text-red-400 transition"
                aria-label="Delete"
                title="Delete"
              >
                <svg xmlns="http://www.w3.org/2000/svg" className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth={1.5} viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>
          </li>
        ))}
      </ul>

      {torrentList.length > 0 && (
        <div className="flex justify-center pt-2">
          <button
            onClick={onClearAll}
            className="text-xs text-white/70 hover:text-red-400 transition underline"
          >
            Clear All
          </button>
        </div>
      )}

      <div className="pt-2 border-t border-white/10 mt-2">
        <button
            onClick={() => {
            onClose!(); // Close dropdown
            router.push('/history'); 
            }}
            className="w-full text-center text-sm text-blue-400 hover:underline"
        >
            View Full History →
        </button>
    </div>
    </div>
  );
}
