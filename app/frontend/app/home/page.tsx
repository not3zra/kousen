'use client';

import { useState, FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { addTorrent } from '@/lib/api';
import { withAuth } from '@/components/WithAuth';

function Home({ username }: { username: string }) {
  const [magnetURI, setMagnetURI] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const router = useRouter();

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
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
        Paste a magnet link below to start streaming instantly.<br />No downloads, no waiting.
      </p>
      
      <form onSubmit={handleSubmit} className="w-full max-w-md">
        <div className="relative group">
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
        {error && <div className="text-red-400 mb-4 text-sm">{error}</div>}

        {/* Submit Button */}
        <button
          type="submit"
          className="relative w-full py-3 rounded-xl bg-zinc-900 border border-zinc-700 text-white text-sm font-medium transition disabled:opacity-50 
                    hover:border-transparent hover:shadow-[0_0_8px_2px_rgba(255,255,247,0.4)] hover:scale-[1.01] active:scale-[0.98] transition-transform"
          disabled={loading || !magnetURI}
        >
          {loading ? 'Adding Torrent…' : 'Stream Torrent'}
        </button>

        {/* Demo Torrent Button - Non-intrusive */}
        <div className="mt-3 flex items-center gap-2 text-sm justify-center">
          <span className="text-gray-400">or try a</span>
          <button
            type="button"
            onClick={() => {
              setMagnetURI("magnet:?xt=urn:btih:08ada5a7a6183aae1e09d831df6748d566095a10&dn=Sintel&tr=udp%3A%2F%2Fexplodie.org%3A6969&tr=udp%3A%2F%2Ftracker.coppersurfer.tk%3A6969&tr=udp%3A%2F%2Ftracker.empire-js.us%3A1337&tr=udp%3A%2F%2Ftracker.leechers-paradise.org%3A6969&tr=udp%3A%2F%2Ftracker.opentrackr.org%3A1337");
            }}
            className="text-blue-400 hover:text-blue-300 underline transition-colors"
          >
            demo video
          </button>
          <span className="text-gray-500">(Sintel - CC licensed)</span>
        </div>
      </form>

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
