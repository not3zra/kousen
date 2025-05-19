import { addTorrent, torrentEvents } from './torrentHandler';

// Sintel torrent (public domain, ~900 MB)
const magnet = 'magnet:?xt=urn:btih:08ada5a7a6183aae1e09d831df6748d566095a10&dn=Sintel&tr=udp%3A%2F%2Ftracker.openbittorrent.com%3A80&tr=udp%3A%2F%2Ftracker.publicbt.com%3A80';

try {
    const infoHash = addTorrent(magnet);
    console.log(`Added torrent with infoHash: ${infoHash}`);

    torrentEvents.on('torrentReady', (hash, info) => {
        console.log(`Torrent ready: ${hash}`);
        console.log(`Name: ${info.name}`);
        console.log(`Files:`);
        info.files.forEach((file: any, index: any) => {
            console.log(`  Index ${index}: ${file.name} (${file.length} bytes, Path: ${file.path}, Original Index: ${file.originalIndex})`);
            console.log(`    Stream URL: http://localhost:3001/api/stream/${hash}/${file.originalIndex}`);
        });
        console.log(`Preferred Stream URL (Video): http://localhost:3001/api/stream/${hash}/${info.preferredFileIndex}`);
    });

    torrentEvents.on('torrentError', (hash, error) => {
        console.error(`Torrent error for ${hash}: ${error}`);
    });
} catch (error) {
    console.error(`Failed to add torrent: ${error}`);
}