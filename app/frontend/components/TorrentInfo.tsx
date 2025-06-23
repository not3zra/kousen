import { TorrentInfo } from "@/types/torrent";

interface TorrentInfoDisplayProps {
  info: TorrentInfo;
}

export default function TorrentInfoDisplay({ info }: TorrentInfoDisplayProps) {
  return (
     <div className="relative group">
      {/* Info Icon */}
      <button
        className="text-white hover:bg-white/10 p-2 rounded-full transition-colors"
        aria-label="Torrent info"
      >
        <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor" className="size-7.5">
          <path strokeLinecap="round" strokeLinejoin="round" d="m11.25 11.25.041-.02a.75.75 0 0 1 1.063.852l-.708 2.836a.75.75 0 0 0 1.063.853l.041-.021M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Zm-9-3.75h.008v.008H12V8.25Z" />
        </svg>

      </button>

      {/* Hover Card */}
      <div
        className="absolute right-0 mt-2 w-35 opacity-0 scale-95 translate-y-1 group-hover:opacity-100 group-hover:scale-100 group-hover:translate-y-0
                   transition-all duration-200 ease-out pointer-events-none group-hover:pointer-events-auto z-50"
      >
        <div className="text-xs text-white bg-black/50 p-3 rounded-lg shadow-lg space-y-1">
          <div><strong>Progress:</strong> {(info.progress * 100).toFixed(2)}%</div>
          <div><strong>State:</strong> {info.state}</div>
        </div>
      </div>
    </div>
  );
}