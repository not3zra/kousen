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
    // Outer container matching FileSelector's general text style and dark theme context
    <div className="text-sm text-white font-sans">
      <h3 className="text-base font-semibold text-white mb-3">Select Subtitle</h3>
      <ul
        className="space-y-1 max-h-40 overflow-y-auto pr-2 scrollbar-thin scrollbar-thumb-white/20 scrollbar-track-transparent"
        role="menu"
        aria-label="Select subtitle file"
      >
        {subtitleFiles.map((file) => (
          <li
            key={file.originalIndex} // Use originalIndex as key for stability
            onClick={() => onSelect(file, file.originalIndex)}
            className={`w-full text-left py-2 px-3 rounded-lg transition-colors duration-200 cursor-pointer truncate
              ${file.originalIndex === selectedFileIndex
                ? 'bg-white/15' // A slightly more opaque white tint for selected, matching the translucent theme
                : 'bg-white/5 hover:bg-white/10' // Match FileSelector's item background and hover
              }`}
            tabIndex={0} // Make list items focusable for keyboard navigation
            role="menuitem"
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                onSelect(file, file.originalIndex);
              }
            }}
          >
            <span className="font-medium">{file.name}</span>
          </li>
        ))}
      </ul>
    </div>
  );
};

export default SubtitleSelector;