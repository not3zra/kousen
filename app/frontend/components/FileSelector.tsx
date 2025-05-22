// components/FileSelector.tsx

import { TorrentFile } from "@/types/torrent";

/**
 * Helper function to determine if a file is a common video format that can be played
 * either directly by the browser or by transcoding on the backend.
 * This list should align with what your backend's FFmpeg setup can handle for transcoding.
 * @param fileName The name of the file, including its extension.
 * @returns True if the file is a video format that can be streamed (directly or transcoded), false otherwise.
 */
function isStreamableVideo(fileName: string): boolean {
  const ext = fileName.split('.').pop()?.toLowerCase();
  
  // Formats natively supported by most browsers (MP4 is generally the most compatible)
  const nativelySupportedExtensions = ["mp4", "webm", "ogg", "m4v"];

  // Formats that can be transcoded by FFmpeg on the backend
  const transcodableExtensions = [
    "mkv", "avi", "mov", "wmv", "flv", "ts", "vob", "mpg", "mpeg",
    "3gp", "divx", "ogv", "rm", "rmvb", "asf", "m2ts", "mts", "f4v"
  ];

  // A file is streamable if it's natively supported OR it's a transcodable format
  return nativelySupportedExtensions.includes(ext || '') || transcodableExtensions.includes(ext || '');
}

interface FileSelectorProps {
  files: TorrentFile[];
  onSelect: (file: TorrentFile) => void;
}

export default function FileSelector({ files, onSelect }: FileSelectorProps) {
  // Filter the files to show only those that are streamable (either directly or via transcoding)
  const fileList = files.filter(file => isStreamableVideo(file.name));

  return (
    <div className="text-sm">
      {fileList.length === 0 ? (
        <p className="text-gray-400">No playable video files found in this torrent.</p>
      ) : (
        <ul
          className="space-y-1 max-h-40 overflow-y-auto pr-2" // Added max-h-40 for max height (approx. 5 items), overflow-y-auto for scroll, pr-2 for scrollbar space
          role="menu"
          aria-label="Select video file"
        >
          {fileList.map((file, index) => (
            <li
              key={index}
              className="cursor-pointer text-left py-1 px-2 rounded hover:bg-gray-700 text-white transition-colors duration-200 block truncate" // Added 'block' and 'truncate' to fit text
              onClick={() => onSelect(file)}
              tabIndex={0}
              role="menuitem"
              onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') onSelect(file); }}
            >
              {file.name}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
