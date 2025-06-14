'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { addTorrent } from '@/lib/api';

export default function Home() {
  const [magnetURI, setMagnetURI] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const router = useRouter();

  async function handleStreamClick() {
    setLoading(true);
    setError(null);

    const result = await addTorrent(magnetURI);

    if ('error' in result) {
      setError(result.error);
      setLoading(false);
    } else {
      router.push(`/player/${result.infoHash}`);
    }
  }

  return (
    <main className="flex min-h-screen flex-col items-center justify-center p-6 font-sans tracking-wide bg-black text-white">
    <h1 className="text-4xl font-semibold mb-2">placeholder name lol</h1>
    <p className="text-zinc-400 mb-8 text-center text-sm max-w-md">
      Paste a magnet link below to start streaming instantly.<br></br>No downloads, no accounts.
    </p>

    {/* Input */}
    <input
      type="text"
      value={magnetURI}
      onChange={(e) => setMagnetURI(e.target.value)}
      className="w-full max-w-md px-4 py-3 mb-4 bg-zinc-900 border border-zinc-700 rounded-xl placeholder-zinc-500 text-sm focus:outline-none focus:ring-2 focus:ring-purple-500 transition-all"
      placeholder="magnet:?xt=urn:btih:..."
      required
    />

    {/* Error */}
    {error && <div className="text-red-400 mb-2 text-sm">{error}</div>}

    {/* Button */}
    <button
      onClick={handleStreamClick}
      className="w-full max-w-md py-3 bg-purple-600 rounded-xl hover:bg-purple-700 transition disabled:opacity-50 text-sm font-medium"
      disabled={loading || !magnetURI}
    >
      {loading ? 'Adding Torrent…' : 'Stream Torrent'}
    </button>

    {/* Disclaimer */}
    <div className="mt-6 text-xs text-zinc-500 text-center space-y-1 max-w-md">
      <p>✅ Magnet links only. Instant streaming supported.</p>
      <p>🚫 No copyrighted material.</p>
      <p>⚠️ This app does not store or log any torrent data.</p>
    </div>
  </main>

  );
}
