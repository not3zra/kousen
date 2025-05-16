declare module 'torrent-stream' {
    import { Readable } from 'stream';

    export interface TorrentFile {
        path: string;
        length: number;
        createReadStream: () => Readable;
    }

    export interface Swarm {
        downloaded: number;
        [key: string]: any; // Flexible for undocumented properties
    }

    export interface Torrent {
        files: TorrentFile[];
        infoHash: string;
        swarm: Swarm;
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