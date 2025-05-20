import { TorrentInfo } from "@/types/torrent";


interface TorrentInfoDisplayProps {
  info: TorrentInfo;
  fileIndex?: number;
}

export default function TorrentInfoDisplay({ info, fileIndex }: TorrentInfoDisplayProps) {
  const file = fileIndex !== undefined ? info.files[fileIndex] : null;

  const formatBytes = (bytes: number) => {
    if (bytes === 0) return '0 Bytes';
    const k = 1024,
      sizes = ['Bytes', 'KB', 'MB', 'GB', 'TB'],
      i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
  };

  return (
    <div className="bg-gray-700 p-4 rounded-lg w-full max-w-xl text-white">
      <h2 className="text-xl font-semibold mb-2">Torrent Details</h2>

      <p><strong>Name:</strong> {info.name}</p>
      <p><strong>Progress:</strong> {(info.progress * 100).toFixed(2)}%</p>
      <p><strong>State:</strong> {info.state}</p>
      {info.error && <p className="text-red-400"><strong>Error:</strong> {info.error}</p>}

      {file && (
        <>
          <h3 className="mt-4 font-semibold">Selected File</h3>
          <p><strong>File Name:</strong> {file.name}</p>
          <p><strong>File Size:</strong> {formatBytes(file.length)}</p>
        </>
      )}
    </div>
  );
}
