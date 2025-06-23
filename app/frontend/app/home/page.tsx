'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { addTorrent } from '@/lib/api';
import { withAuth } from '@/components/WithAuth';


function Home({ username }: { username: string }) {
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
    <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[500px] h-[500px] bg-gradient-to-br from-pink-500 via-blue-500 to-purple-500 opacity-10 blur-3xl rounded-full pointer-events-none" />
    
    <h1 className="text-4xl font-semibold mb-2 tracking-wide">Welcome back, {username}!</h1>
    <p className="text-zinc-400 mb-8 text-center text-sm max-w-md">
      Paste a magnet link below to start streaming instantly.<br></br>No downloads, no accounts.
    </p>
    
    <div className="relative group w-full max-w-md">
      {/* Glowing animated border layer (only shows on focus) */}
      <div className="absolute top-0 bottom-1 -inset-0.5 rounded-xl bg-gradient-to-r from-pink-500 via-blue-500 to-purple-500 opacity-0 blur-sm transition-opacity duration-700 group-focus-within:opacity-100 animate-glow pointer-events-none" />

      {/* Input field */}
      <input
        type="text"
        value={magnetURI}
        onChange={(e) => setMagnetURI(e.target.value)}
        placeholder="magnet:?xt=urn:btih:..."
        required
        className="relative z-10 w-full px-4 py-3 mb-4 bg-zinc-900 border border-zinc-700 rounded-xl placeholder-zinc-500 text-sm focus:outline-none transition-all"
      />
    </div>
    {/* Error */}
    {error && <div className="text-red-400 mb-2 text-sm">{error}</div>}
    <br></br>

   <button
      onClick={handleStreamClick}
      className="relative w-full max-w-md py-3 rounded-xl bg-zinc-900 border border-zinc-700 text-white text-sm font-medium transition disabled:opacity-50 
                hover:border-transparent hover:shadow-[0_0_8px_2px_rgba(255,255,247,0.4)] hover:scale-[1.01] active:scale-[0.98] hover:animate-pulse transition-transform"
      disabled={loading || !magnetURI}
    >
      {loading ? 'Adding Torrent…' : 'Stream Torrent'}
    </button>

    {/* Disclaimer */}
    <div className="mt-6 text-xs text-zinc-500 text-center space-y-1 max-w-md">
      <p>Magnet links only. Instant streaming supported.</p>
      <p>No copyrighted material.</p>
      <p>This app does not store or log any torrent data.</p>
    </div>
  </main>

  );
}

export default withAuth(Home);