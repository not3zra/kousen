declare module 'torrent-stream' {
    import { Readable } from 'stream';

    export interface ReadStreamOptions {
        start: number;
        end: number;
    }

    export interface TorrentFile {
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
        files: TorrentFile[];
        infoHash: string;
        swarm: Swarm;
        torrent?: { name: string }; // Optional metadata
        on(event: string, callback: (...args: any[]) => void): void;
        destroy(callback?: () => void): void;
    }

    export interface TorrentOptions {
        path?: string;
        tmp?: string;
        verify?: boolean;
    }

    function torrentStream(magnet: string, opts?: TorrentOptions): Torrent;
    export default torrentStream;
}