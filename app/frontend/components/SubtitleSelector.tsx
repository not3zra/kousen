// components/SubtitleSelector.tsx
import React from 'react';
import { TorrentFile } from '@/types/torrent'; // Assuming you have this type defined

interface SubtitleSelectorProps {
  subtitleFiles: TorrentFile[]; // Array of subtitle files (filtered .srt files)
  selectedFileIndex: number | null; // The original index of the currently selected subtitle file
  onSelect: (file: TorrentFile, originalIndex: number) => void; // Callback when a file is selected
}

const SubtitleSelector: React.FC<SubtitleSelectorProps> = ({
  subtitleFiles,
  selectedFileIndex,
  onSelect,
}) => {
  if (!subtitleFiles || subtitleFiles.length === 0) {
    return null; // Don't render anything if no subtitle files are available
  }

  return (
    <div className="bg-gray-50 p-4 rounded-lg border border-gray-200 shadow-inner">
      <h3 className="text-lg font-semibold text-gray-800 mb-3">Select Subtitle</h3>
      <div className="space-y-2 max-h-48 overflow-y-auto pr-2"> {/* Added max-height and overflow for scroll */}
        {subtitleFiles.map((file, index) => (
          <button
            key={file.originalIndex} // Use originalIndex as key for stability
            onClick={() => onSelect(file, file.originalIndex)}
            className={`w-full text-left py-2 px-3 rounded-md transition-colors duration-200
              ${file.originalIndex === selectedFileIndex
                ? 'bg-blue-500 text-white shadow-md'
                : 'bg-white text-gray-700 hover:bg-gray-100'
              }`}
          >
            <span className="font-medium">{file.name}</span>
            {/* You could add file size or other info here if desired */}
          </button>
        ))}
      </div>
    </div>
  );
};

export default SubtitleSelector;
