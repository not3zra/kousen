declare module 'torrent-stream' {
  import { Readable } from 'stream';

  export interface ReadStreamOptions {
    start?: number;
    end?: number;
  }

  export interface TorrentFile {
    name: string;
    path: string;
    length: number;
    createReadStream: (opts?: ReadStreamOptions) => Readable;
    select: () => void;
    deselect: () => void;
  }

  export interface Swarm {
    downloaded: number;
    [key: string]: any; // Flexible for undocumented properties
  }

  export interface Torrent {
    bitfield?: { get: (index: number) => boolean };
    files: TorrentFile[];
    infoHash: string;
    swarm: Swarm;
    pieceLength?: number;
    on(event: string, callback: (...args: any[]) => void): void;
    destroy(callback?: () => void): void;
    metadata?: {
      name: string;
      piece_length: number; // Added for metadata
      [key: string]: any; // Flexible for other metadata fields
    };
    
  }

  export interface TorrentOptions {
    path?: string;
    tmp?: string;
    verify?: boolean;
  }

  function torrentStream(magnet: string, opts?: TorrentOptions): Torrent;
  export default torrentStream;
}