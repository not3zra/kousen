import { TorrentFile } from "@/types/torrent";
import { useEffect, useState } from "react";

const SUPPORTED_VIDEO_EXTENSIONS = [".mp4", ".webm", ".ogg", ".m4v"];

function isSupportedVideo(fileName: string): boolean {
  return SUPPORTED_VIDEO_EXTENSIONS.some(ext =>
    fileName.toLowerCase().endsWith(ext)
  );
}

interface FileSelectorProps {
  files: TorrentFile[];
  onSelect: (file: TorrentFile) => void;  // <-- Add this line
}

export default function FileSelector({ files, onSelect }: FileSelectorProps) {
  const [fileList, setFileList] = useState<TorrentFile[]>([]);
  const [selectedFile, setSelectedFile] = useState<TorrentFile | null>(null);

  useEffect(() => {
    const filtered = files.filter(file => isSupportedVideo(file.name));
    setFileList(filtered);
  }, [files]);

  const handleSelect = (file: TorrentFile) => {
    setSelectedFile(file);
    onSelect(file); // Notify parent
  };

  return (
    <div className="p-4">
      <h2 className="text-lg font-semibold mb-2">Select a video file:</h2>
      {fileList.length === 0 ? (
        <p>No playable video files found.</p>
      ) : (
        <ul className="space-y-2">
          {fileList.map((file, index) => (
            <li
              key={index}
              className={`cursor-pointer p-2 border rounded hover:bg-gray-100 hover:text-black ${
                selectedFile?.name === file.name ? "bg-gray-200 text-black" : ""
              }`}
              onClick={() => handleSelect(file)}
            >
              {file.name}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
