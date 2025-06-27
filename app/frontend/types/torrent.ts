export interface TorrentFile {
  name: string;
  length: number;
  originalIndex: number;
}


export interface TorrentInfo {
  infoHash: string;
  name: string;
  files: TorrentFile[];
  preferredFileIndex: number;
  progress: number;           // between 0 and 1, typically
  downloadSpeed: number;      // in bytes per second
  uploadSpeed: number;        // in bytes per second
  peers: number;
  ready: boolean;
  state: 'checking' | 'downloading' | 'seeding' | 'finished' | 'error';
  error?: string;
  downloadPath?: string;
}

export type TorrentHistoryEntry = {
  id: string;
  userId: string;
  infoHash: string;
  fileIndex: string;
  lastPosition: number;
  lastWatched: number;
  fileName: string;
};
