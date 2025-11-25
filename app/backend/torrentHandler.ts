// src/torrentHandler.ts

import torrentStream from 'torrent-stream';
import { type Torrent } from 'torrent-stream';
import { EventEmitter } from 'events';
import fs from 'fs';
import path from 'path';
import { Readable } from 'stream';

interface TorrentInfo {
    infoHash: string;
    name: string;
    files: {
        name: string;
        length: number;
        path: string;
        originalIndex: number;
    }[];
    preferredFileIndex: number;
    progress: number;
    downloadSpeed: number;
    uploadSpeed: number;
    peers: number;
    ready: boolean;
    state: 'checking' | 'downloading' | 'seeding' | 'finished' | 'error';
    error?: string;
    downloadPath?: string;
}

export const activeEngines = new Map<string, TorrentStream.TorrentEngine>();
export const lastAccessed = new Map<string, number>();
const torrentInfoMap = new Map<string, TorrentInfo>();
const handledIdleEvents = new Set<string>();
export const torrentEvents = new EventEmitter();

// Define storage paths
const torrentStoragePath = process.env.TORRENT_DOWNLOAD_PATH
    ? process.env.TORRENT_DOWNLOAD_PATH
    : path.join(process.cwd(), 'downloads');
const tmpPath = path.join(torrentStoragePath, 'temp');

// Utility for timestamped logging
const logWithTimestamp = (message: string) => {
    console.log(`[${new Date().toISOString()}] ${message}`);
};

// Initialize storage directories
try {
    if (!fs.existsSync(torrentStoragePath)) {
        fs.mkdirSync(torrentStoragePath, { recursive: true });
        logWithTimestamp(`Created download directory: ${torrentStoragePath}`);
    } else {
        logWithTimestamp(`Using existing download directory: ${torrentStoragePath}`);
    }
} catch (error) {
    console.error(`Error creating download directory: ${error}`);
}

try {
    if (!fs.existsSync(tmpPath)) {
        fs.mkdirSync(tmpPath, { recursive: true });
        logWithTimestamp(`Created temporary directory: ${tmpPath}`);
    } else {
        logWithTimestamp(`Using existing temporary directory: ${tmpPath}`);
    }
} catch (error) {
    console.error(`Error creating temporary directory: ${tmpPath}: ${error}`);
}

/**
 * Reads the entire content of a specified file from the torrent into a Buffer.
 * This is useful for small files like subtitles that need to be processed in memory.
 * @param infoHash The info hash of the torrent.
 * @param fileIndex The index of the file within the torrent.
 * @returns A Promise that resolves with the file content as a Buffer, or rejects on error.
 */
export function readFileContent(infoHash: string, fileIndex: number): Promise<Buffer> {
    return new Promise((resolve, reject) => {
        const engine = activeEngines.get(infoHash); // Use activeEngines
        if (!engine) {
            return reject(new Error(`Torrent with infoHash ${infoHash} not found.`));
        }
        if (!engine.files || fileIndex < 0 || fileIndex >= engine.files.length) {
            return reject(new Error(`File at index ${fileIndex} not found in torrent ${infoHash}.`));
        }

        const file = engine.files[fileIndex];

        if (!file) {
            return reject(new Error(`File object at index ${fileIndex} is unexpectedly undefined for torrent ${infoHash}.`));
        }
        const chunks: Buffer[] = [];
        let totalLength = 0;

        // Create a readable stream for the file
        const stream = file.createReadStream();

        stream.on('data', (chunk: Buffer) => {
            chunks.push(chunk);
            totalLength += chunk.length;
        });

        stream.on('end', () => {
            resolve(Buffer.concat(chunks, totalLength));
        });

        stream.on('error', (err: Error) => {
            console.error(`Error reading file ${file.path} from torrent ${infoHash}:`, err); // Use file.path for logging
            reject(new Error(`Failed to read file content: ${err.message}`));
        });
    });
}

// Add torrent
export function addTorrent(magnetLink: string): string {
    // Validate magnet link
    if (!magnetLink.startsWith('magnet:?')) {
        throw new Error(`Invalid magnet link: ${magnetLink}`);
    }

    // Ensure storage paths exist
    if (!fs.existsSync(torrentStoragePath)) {
        try {
            fs.mkdirSync(torrentStoragePath, { recursive: true });
            logWithTimestamp(`Created download directory in addTorrent: ${torrentStoragePath}`);
        } catch (error) {
            throw new Error(`Cannot add torrent: download directory ${torrentStoragePath} is inaccessible: ${error}`);
        }
    }
    if (!fs.existsSync(tmpPath)) {
        try {
            fs.mkdirSync(tmpPath, { recursive: true });
            logWithTimestamp(`Created temporary directory in addTorrent: ${tmpPath}`);
        } catch (error) {
            console.error(`Failed to create temporary directory: ${tmpPath}: ${error}`);
        }
    }

    try {
        // Create unique download directory for this torrent
        const torrentDir = path.join(torrentStoragePath, `torrent-${Date.now()}`);
        fs.mkdirSync(torrentDir, { recursive: true });

        const engine = torrentStream(magnetLink, {
            path: torrentDir,
            tmp: tmpPath,
            verify: false,
        });

        lastAccessed.set(engine.infoHash, Date.now());

        logWithTimestamp(`Adding torrent: ${engine.infoHash}`);
        activeEngines.set(engine.infoHash, engine);
        torrentInfoMap.set(engine.infoHash, {
            infoHash: engine.infoHash,
            name: 'Fetching metadata...',
            files: [],
            preferredFileIndex: 0,
            progress: 0,
            downloadSpeed: 0,
            uploadSpeed: 0,
            peers: 0,
            ready: false,
            state: 'checking',
            downloadPath: torrentDir,
        });
        torrentEvents.emit('torrentAdded', engine.infoHash);

        engine.on('ready', () => {
            logWithTimestamp(`Torrent ready: ${engine.infoHash}`);
            const maybeInfo = torrentInfoMap.get(engine.infoHash);
            if (!maybeInfo) {
                logWithTimestamp(`Torrent info not found for ${engine.infoHash}`);
                return;
            }
            const info: TorrentInfo = maybeInfo;

            info.name = (engine as any).torrent?.name || 'Unknown';
            info.downloadPath = torrentDir;
            // Map and sort files to prioritize video formats
            info.files = engine.files.map((file, index) => ({
                name: path.basename(file.path) || 'unknown',
                length: file.length,
                path: file.path,
                originalIndex: index,
            }));
            if (info.files.length > 0) {
                // Safe: info.files.length > 0 ensures info.files[0] exists
                info.preferredFileIndex = info.files[0]!.originalIndex;
            } else {
                logWithTimestamp(`No files found for torrent ${engine.infoHash}`);
                info.preferredFileIndex = 0;
            }
            info.ready = true;
            info.state = info.progress < 1 ? 'downloading' : 'seeding';
            torrentInfoMap.set(engine.infoHash, info);

            // Debug swarm properties
            logWithTimestamp(`Swarm properties: ${JSON.stringify(Object.keys(engine.swarm))}`);

            // Pre-create directories and placeholders
            engine.files.forEach((file) => {
                const outputPath = path.join(torrentDir, file.path);
                const outputDir = path.dirname(outputPath);
                try {
                    if (!fs.existsSync(outputDir)) {
                        fs.mkdirSync(outputDir, { recursive: true });
                        logWithTimestamp(`Created output directory: ${outputDir}`);
                    }
                    if (!fs.existsSync(outputPath)) {
                        fs.writeFileSync(outputPath, '');
                        logWithTimestamp(`Created placeholder file: ${outputPath}`);
                    }
                } catch (error) {
                    console.error(`Error creating placeholder for ${outputPath}: ${error}`);
                }
            });

            torrentEvents.emit('torrentReady', engine.infoHash, info);
            logWithTimestamp(`Torrent files: ${info.files.map(f => f.path).join(', ')}`);
        });

        engine.on('torrent', () => {
            logWithTimestamp(`Metadata fetched: ${engine.infoHash}`);
        });

        engine.on('download', () => {
            const info = torrentInfoMap.get(engine.infoHash);
            if (info) {
                const totalSize = engine.files.reduce((sum, file) => sum + file.length, 0);
                info.progress = totalSize > 0 ? engine.swarm.downloaded / totalSize : 0;
                info.downloadSpeed = 0; // Not available
                info.uploadSpeed = 0;
                info.peers = 0; // Not available
                info.state = info.progress < 1 ? 'downloading' : 'seeding';
                torrentInfoMap.set(engine.infoHash, info);
                torrentEvents.emit('torrentProgress', engine.infoHash, {
                    progress: info.progress,
                    downloadSpeed: info.downloadSpeed,
                    uploadSpeed: info.uploadSpeed,
                    peers: info.peers,
                    state: info.state,
                });
            }
        });

        engine.on('idle', async () => {
            if (handledIdleEvents.has(engine.infoHash)) {
                logWithTimestamp(`Skipping duplicate idle event for ${engine.infoHash}`);
                return;
            }
            handledIdleEvents.add(engine.infoHash);
            logWithTimestamp(`Torrent done: ${engine.infoHash}`);
            const info = torrentInfoMap.get(engine.infoHash);
            if (info) {
                info.progress = 1;
                info.state = 'finished';
                torrentInfoMap.set(engine.infoHash, info);
                torrentEvents.emit('torrentDone', engine.infoHash, info);

                try {
                    const verificationResult = await verifyTorrent(engine.infoHash);
                    if (!verificationResult.valid) {
                        logWithTimestamp(`Torrent ${engine.infoHash} failed verification`);
                    }
                } catch (error) {
                    console.error(`Verification error for ${engine.infoHash}: ${error}`);
                }
            }
        });

        engine.on('error', (err: Error) => {
            console.error(`Torrent error ${engine.infoHash}: ${err}`);
            if (err.message.includes('ENOENT')) {
                console.error(`ENOENT: Path: ${(err as any).path}, Syscall: ${(err as any).syscall}`);
            }
            const info = torrentInfoMap.get(engine.infoHash);
            if (info) {
                info.state = 'error';
                info.error = err.message;
                torrentInfoMap.set(engine.infoHash, info);
                torrentEvents.emit('torrentError', engine.infoHash, err.message);
            }
        });

        return engine.infoHash;
    } catch (error) {
        console.error(`Failed to add torrent: ${error}`);
        throw error;
    }
}

// Verify torrent files
export async function verifyTorrent(infoHash: string): Promise<{ valid: boolean; missingFiles: string[] }> {
    const info = torrentInfoMap.get(infoHash);
    const engine = activeEngines.get(infoHash);
    if (!info || !engine) {
        throw new Error(`Torrent with infoHash ${infoHash} not found`);
    }

    const missingFiles: string[] = [];
    const basePath = info.downloadPath || '';

    for (const file of engine.files) {
        const filePath = path.join(basePath, file.path);
        try {
            await fs.promises.access(filePath, fs.constants.F_OK);
        } catch {
            missingFiles.push(filePath);
        }
    }

    const isValid = missingFiles.length === 0;
    if (!isValid) {
        logWithTimestamp(`Torrent ${infoHash} missing files: ${missingFiles.join(', ')}`);
    } else {
        logWithTimestamp(`Torrent ${infoHash} passed verification`);
    }

    return { valid: isValid, missingFiles };
}

// Get torrent info
export function getTorrentInfo(infoHash: string): TorrentInfo | undefined {
    return torrentInfoMap.get(infoHash);
}

// Get torrent file for streaming
export function getTorrentFile(infoHash: string, fileIndex: number, range?: { start: number; end: number }): Readable | undefined {
    const engine = activeEngines.get(infoHash);
    
    //Track last access for auto-cleanup
    if (engine) {
        lastAccessed.set(infoHash, Date.now());
    }
    
    if (!engine || !engine.files || fileIndex < 0 || fileIndex >= engine.files.length) {
        logWithTimestamp(`getTorrentFile failed: Invalid engine or fileIndex ${fileIndex} for ${infoHash}`);
        return undefined;
    }

    const file = engine.files[fileIndex];
    if (!file) {
        logWithTimestamp(`getTorrentFile failed: File at index ${fileIndex} not found for ${infoHash}`);
        return undefined;
    }

    try {
        const stream = file.createReadStream(range ? { start: range.start, end: range.end } : undefined);
        logWithTimestamp(`Streaming file: ${file.path} for ${infoHash}${range ? ` (range: ${range.start}-${range.end})` : ''}`);
        return stream;
    } catch (error) {
        console.error(`Error creating stream for ${file.path}: ${error}`);
        return undefined;
    }
}

// Get all torrent info
export function getAllTorrentInfo(): TorrentInfo[] {
    return Array.from(torrentInfoMap.values());
}

// Remove torrent
export function removeTorrent(infoHash: string): void {
    const engine = activeEngines.get(infoHash);
    if (!engine) {
        console.warn(`[${new Date().toISOString()}] Attempted to remove non-existent torrent: ${infoHash}`);
        return;
    }

    // Add a check to prevent immediate re-entry if `destroy` is synchronous or causes a rapid loop
    if ((engine as any).__isDestroying) { // Custom flag to prevent re-entry
        console.warn(`[${new Date().toISOString()}] Torrent ${infoHash} is already in process of being destroyed. Skipping duplicate call.`);
        return;
    }
    (engine as any).__isDestroying = true; // Mark as destroying

    const torrentPath = torrentInfoMap.get(infoHash)?.downloadPath;
    
    logWithTimestamp(`Attempting to destroy torrent engine: ${infoHash}`);
    engine.destroy(() => {
        logWithTimestamp(`Torrent engine destroyed callback: ${infoHash}`);
        activeEngines.delete(infoHash);
        torrentInfoMap.delete(infoHash);
        handledIdleEvents.delete(infoHash);
        torrentEvents.emit('torrentRemoved', infoHash);
        (engine as any).__isDestroying = false; // Reset flag after destruction

        if (torrentPath && fs.existsSync(torrentPath)) {
            try {
                logWithTimestamp(`Attempting to remove torrent data directory: ${torrentPath}`);
                fs.rmSync(torrentPath, { recursive: true, force: true });
                logWithTimestamp(`Removed torrent data directory: ${torrentPath}`);
            } catch (error) {
                console.error(`Error removing torrent data directory ${torrentPath}: ${error}`);
                torrentEvents.emit('torrentError', infoHash, `Failed to remove torrent data: ${error instanceof Error ? error.message : String(error)}`);
            }
        }
    });
}

// Cleanup on process exit
process.on('beforeExit', () => {
    logWithTimestamp('Process beforeExit: Cleaning up torrent engines...');
    for (const engine of activeEngines.values()) {
        if (!(engine as any).__isDestroying) { // Only destroy if not already destroying
            logWithTimestamp(`Destroying engine ${engine.infoHash} on beforeExit.`);
            engine.destroy(()=>{
                logWithTimestamp(`Engine ${engine.infoHash} destroyed on beforeExit.`);
            });
        } else {
             logWithTimestamp(`Engine ${engine.infoHash} already destroying on beforeExit. Skipping.`);
        }
    }
    activeEngines.clear();
    torrentInfoMap.clear();
    handledIdleEvents.clear();
    logWithTimestamp('Process beforeExit: Torrent engines destroyed and maps cleared.');
});

//Auto-cleanup idle torrents
setInterval(() => {
    const IDLE_TIMEOUT = 30 * 60 * 1000; // 30 minutes
    const now = Date.now();
    
    for (const [hash, lastActive] of lastAccessed.entries()) {
        if (now - lastActive > IDLE_TIMEOUT) {
            console.log(`[Cleanup] Torrent ${hash} idle >30m. Removing.`);
            removeTorrent(hash);
        }
    }
}, 5 * 60 * 1000); // Every 5 minutes

