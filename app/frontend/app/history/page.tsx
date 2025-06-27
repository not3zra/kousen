'use client'

import { withAuth } from "@/components/WithAuth";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useEffect } from "react";
import { formatTime } from '@/lib/utils';
import type { TorrentHistoryEntry } from "@/types/torrent";

function History() {
    
    const [ torrentList, setTorrentList] = useState<TorrentHistoryEntry[]>([]);
    const [ loading, setLoading ] = useState(true);
    const [ error, setError ] = useState("");
    const router = useRouter();
    const BACKEND_URL = process.env.NEXT_PUBLIC_BACKEND_URL || "http://localhost:3001"

    useEffect(() => {
        const fetchTorrents = async () =>{
            try {
                setLoading(true)
                const response = await fetch(`${BACKEND_URL}/api/history`, {
                    method: "GET",
                    credentials: 'include'
                });
                const data = await response.json();
                setTorrentList(data);
                setLoading(false);
            }catch(error : unknown){
                if (error instanceof Error) {
                    setError(error.message); // ✅ error.message is string
                } else {
                    setError("An unknown error occurred");
                }
            }
        }
        fetchTorrents();
    },[BACKEND_URL])

    const handleResume = (infoHash: string, fileIndex: string) => {
        router.push(`/player/${infoHash}/${fileIndex}`);
    }

    const handleDelete = async (infoHash: string, fileIndex: string) => {
        try {
            const response = await fetch(`${BACKEND_URL}/api/history`, {
                method: "DELETE",
                body: JSON.stringify({
                    infoHash,
                    fileIndex
                }),
                credentials: 'include',
            });
            if(response.status === 200){
                    setTorrentList(prev => prev.filter(t=> !(t.infoHash === infoHash && t.fileIndex === fileIndex)));
            }

        }catch(error: unknown){
            if (error instanceof Error) {
                setError(error.message); // ✅ error.message is string
            } else {
                setError("An unknown error occurred");
            }
        }
    }

    const handleClearAll = async () => {
        try{
            const response = await fetch(`${BACKEND_URL}/api/history`, {
                method: "DELETE",
                credentials: 'include',
            });
            if(response.status === 200){
                setTorrentList([]);
            }
        }catch(error: unknown){
            if (error instanceof Error) {
                setError(error.message); 
            } else {
                setError("An unknown error occurred");
            }
        }
    }

    return(
        <main className="min-h-screen bg-black text-white p-6 font-sans">
        <button
            onClick={() => router.push('/home')}
            className="fixed top-4 left-4 z-20 text-white bg-black/50 hover:bg-white/10 p-2 rounded-full transition-all duration-200 backdrop-blur-sm transition-transform duration-200 hover:scale-105"
            aria-label="Back to homepage"
        >
        <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor" className="size-7.5">
            <path strokeLinecap="round" strokeLinejoin="round" d="M15.75 19.5 8.25 12l7.5-7.5" />
        </svg>

        </button>
        <div className="max-w-3xl mx-auto space-y-6">
            <h1 className="text-3xl font-semibold text-center mt-4 mb-8">Watch History</h1>

            {loading && <p className="text-gray-400 text-center">Loading history...</p>}
            {error && <p className="text-red-500 text-center">Error: {error}</p>}
            {!loading && torrentList.length === 0 && (
            <p className="text-zinc-500 text-center">No watch history yet.</p>
            )}

            <ul className="space-y-4">
            {torrentList.map((torrent: TorrentHistoryEntry) => (
                <li
                key={`${torrent.infoHash}-${torrent.fileIndex}`}
                className="bg-white/5 border border-white/10 backdrop-blur-sm rounded-xl px-4 py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 transition hover:bg-white/10"
                >
                <div className="flex-1 min-w-0">
                    <p
                    className="text-sm font-medium truncate"
                    title={torrent.fileName}
                    >
                    {torrent.fileName}
                    </p>
                    <p className="text-xs text-zinc-300">
                    Watched till {formatTime(torrent.lastPosition)}
                    </p>
                </div>

                <div className="flex gap-2 justify-end">
                    <button
                    onClick={() => handleResume(torrent.infoHash, torrent.fileIndex)}
                    className="p-2 rounded-md hover:bg-white/10 transition"
                    aria-label="Resume"
                    title="Resume"
                    >
                    <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor" className="size-6">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M5.25 5.653c0-.856.917-1.398 1.667-.986l11.54 6.347a1.125 1.125 0 0 1 0 1.972l-11.54 6.347a1.125 1.125 0 0 1-1.667-.986V5.653Z" />
                    </svg>

                    </button>
                    <button
                    onClick={() => handleDelete(torrent.infoHash, torrent.fileIndex)}
                    className="p-2 rounded-md hover:bg-white/10 transition"
                    aria-label="Delete"
                    title="Delete"
                    >
                    <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="red" className="size-6">
                    <path strokeLinecap="round" strokeLinejoin="round" d="m14.74 9-.346 9m-4.788 0L9.26 9m9.968-3.21c.342.052.682.107 1.022.166m-1.022-.165L18.16 19.673a2.25 2.25 0 0 1-2.244 2.077H8.084a2.25 2.25 0 0 1-2.244-2.077L4.772 5.79m14.456 0a48.108 48.108 0 0 0-3.478-.397m-12 .562c.34-.059.68-.114 1.022-.165m0 0a48.11 48.11 0 0 1 3.478-.397m7.5 0v-.916c0-1.18-.91-2.164-2.09-2.201a51.964 51.964 0 0 0-3.32 0c-1.18.037-2.09 1.022-2.09 2.201v.916m7.5 0a48.667 48.667 0 0 0-7.5 0" />
                    </svg>

                    </button>
                </div>
                </li>
            ))}
            </ul>

            {torrentList.length > 0 && (
            <div className="flex justify-center pt-4">
                <button
                onClick={handleClearAll}
                className="px-4 py-2 text-md bg-white/5 hover:bg-white/10 border border-white/10 backdrop-blur rounded-lg transition"
                >
                Clear All
                </button>
            </div>
            )}
        </div>
        </main>


    );
}

export default withAuth(History);