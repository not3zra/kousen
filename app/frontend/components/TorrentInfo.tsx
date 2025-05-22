import { TorrentInfo } from "@/types/torrent";

interface TorrentInfoDisplayProps {
  info: TorrentInfo;
}

export default function TorrentInfoDisplay({ info }: TorrentInfoDisplayProps) {
  return (
    <div className="text-xs text-white bg-gray-900/80 p-1 rounded flex items-center space-x-2">
      <span><strong>Progress:</strong> {(info.progress * 100).toFixed(2)}%</span>
      <span><strong>State:</strong> {info.state}</span>
    </div>
  );
}