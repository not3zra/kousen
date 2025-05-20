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
    <main className="flex min-h-screen flex-col items-center justify-center p-4">
      <h1 className="text-3xl font-bold mb-6">Torrent Streaming App</h1>

      <div className="w-full max-w-md bg-gray-800 p-6 rounded-lg">
        <div className="mb-4">
          <label className="block text-sm font-medium mb-1">Magnet Link</label>
          <input
            type="text"
            value={magnetURI}
            onChange={(e) => setMagnetURI(e.target.value)}
            className="w-full p-2 bg-gray-700 rounded text-white"
            placeholder="Enter magnet link"
            required
          />
        </div>

        {error && <div className="text-red-400 mb-2">{error}</div>}

        <button
          onClick={handleStreamClick}
          className="w-full bg-blue-600 p-2 rounded hover:bg-blue-700 disabled:opacity-50"
          disabled={loading || !magnetURI}
        >
          {loading ? 'Adding Torrent...' : 'Stream Torrent'}
        </button>
      </div>
    </main>
  );
}
