'use client';
import { usePathname } from 'next/navigation';

export default function HeaderWrapper() {
  const pathname = usePathname();

  // Only render on home page
  if (pathname !== '/home') return null;

  return (
    <header className="fixed top-0 left-0 right-0 z-30 bg-black backdrop-blur-sm px-6 py-3 flex items-center justify-between">
      {/* Logo Placeholder */}
      <div className="text-white text-xl font-semibold tracking-wider">LOGO</div>
      {/* Left icons */}
      <div className="flex items-center space-x-6 text-white">
        {/* History Icon */}
        <button className="hover:text-blue-400 transition">
          <svg xmlns="http://www.w3.org/2000/svg" className="w-7 h-7" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M12 8v5l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
          </svg>
        </button>

        {/* User Icon */}
        <button className="hover:text-blue-400 transition">
        <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor" className="size-8">
            <path strokeLinecap="round" strokeLinejoin="round" d="M17.982 18.725A7.488 7.488 0 0 0 12 15.75a7.488 7.488 0 0 0-5.982 2.975m11.963 0a9 9 0 1 0-11.963 0m11.963 0A8.966 8.966 0 0 1 12 21a8.966 8.966 0 0 1-5.982-2.275M15 9.75a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z" />
        </svg>

        </button>
      </div>

      
    </header>
  );
}
