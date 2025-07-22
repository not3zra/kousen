'use client';

import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import HistoryDropdown from './HistoryDropdown';
import { TorrentHistoryEntry } from '../types/torrent';

export default function HeaderWrapper() {
  const pathname = usePathname();
  const router = useRouter();

  const BACKEND_URL = process.env.NEXT_PUBLIC_BACKEND_URL || 'http://localhost:3001';

  const [showHistoryDropdown, setShowHistoryDropdown] = useState(false);
  const [showUserDropdown, setShowUserDropdown] = useState(false);
  const [torrentList, setTorrentList] = useState<TorrentHistoryEntry[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const historyRef = useRef<HTMLDivElement>(null);
  const userRef = useRef<HTMLDivElement>(null);

  // Fetch history when dropdown opens
  useEffect(() => {
    if (!showHistoryDropdown) return;
    const fetchHistory = async () => {
      try {
        setLoading(true);
        const res = await fetch(`${BACKEND_URL}/api/history`, {
          credentials: 'include',
        });
        const data = await res.json();
        setTorrentList(data);
      // eslint-disable-next-line @typescript-eslint/no-unused-vars
      } catch (err) {
        setError('Failed to load history.');
      } finally {
        setLoading(false);
      }
    };
    fetchHistory();
  }, [showHistoryDropdown, BACKEND_URL]);

  // Click outside to close dropdowns
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (
        historyRef.current &&
        !historyRef.current.contains(e.target as Node) &&
        showHistoryDropdown
      ) {
        setShowHistoryDropdown(false);
      }
      if (
        userRef.current &&
        !userRef.current.contains(e.target as Node) &&
        showUserDropdown
      ) {
        setShowUserDropdown(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [showHistoryDropdown, showUserDropdown]);

  const handleResume = (infoHash: string, fileIndex: string) => {
    setShowHistoryDropdown(false);
    router.push(`/player/${infoHash}/${fileIndex}`);
  };

  const handleDelete = async (infoHash: string, fileIndex: string) => {
    await fetch(`${BACKEND_URL}/api/history`, {
      method: 'DELETE',
      credentials: 'include',
      body: JSON.stringify({ infoHash, fileIndex }),
    });
    setTorrentList((prev) =>
      prev.filter((t) => !(t.infoHash === infoHash && t.fileIndex === fileIndex))
    );
  };

  const handleClearAll = async () => {
    await fetch(`${BACKEND_URL}/api/history`, {
      method: 'DELETE',
      credentials: 'include',
    });
    setTorrentList([]);
  };

  const handleLogout = async () => {
    await fetch(`${BACKEND_URL}/api/logout`, { method: 'POST', credentials: 'include' });
    router.push('/login');
  };

  if (pathname !== '/home') return null;

  return (
    <header className="fixed top-0 left-0 right-0 z-30 bg-black backdrop-blur-sm px-6 py-3 flex items-center justify-between font-sans">
      <div className="text-white text-xl font-semibold tracking-wider">LOGO</div>

      <div className="relative flex items-center justify-center gap-5 h-8">
        {/* History Dropdown */}
        <div className="relative" ref={historyRef}>
          <button
            onClick={() => setShowHistoryDropdown((prev) => !prev)}
            className="w-10 h-10 flex items-center justify-center rounded-full hover:bg-white/10 transition"
            aria-label="Watch History"
          >
            <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor" className="size-8">
            <path strokeLinecap="round" strokeLinejoin="round" d="M12 6v6h4.5m4.5 0a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z" />
            </svg>

          </button>
          {showHistoryDropdown && (
            <HistoryDropdown
              torrentList={torrentList}
              loading={loading}
              error={error}
              onResume={handleResume}
              onDelete={handleDelete}
              onClearAll={handleClearAll}
              onClose={() => setShowHistoryDropdown(false)}
            />
          )}
        </div>

        {/* User Dropdown */}
        <div className="relative" ref={userRef}>
          <button
            onClick={() => setShowUserDropdown((prev) => !prev)}
            className="w-10 h-10 flex items-center justify-center rounded-full hover:bg-white/10 transition"
            aria-label="User Menu"
          >
            <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor" className="size-8">
            <path strokeLinecap="round" strokeLinejoin="round" d="M17.982 18.725A7.488 7.488 0 0 0 12 15.75a7.488 7.488 0 0 0-5.982 2.975m11.963 0a9 9 0 1 0-11.963 0m11.963 0A8.966 8.966 0 0 1 12 21a8.966 8.966 0 0 1-5.982-2.275M15 9.75a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z" />
            </svg>

          </button>
          {showUserDropdown && (
            <ul className="absolute right-0 mt-2 w-56 bg-black/80 backdrop-blur-md rounded-lg shadow-lg border border-white/10 p-2 z-50 transition-all duration-300 ease-out transform-gpu">
              <li>
                <button
                  onClick={handleLogout}
                  className="w-full px-4 py-2 text-left hover:bg-white/10 transition-colors"
                >
                  Log out
                </button>
              </li>
            </ul>
          )}
        </div>
      </div>
    </header>
  );
}
