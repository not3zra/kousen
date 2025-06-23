'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';

export function withAuth(Component: React.ComponentType<{ username: string }>) {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return function AuthenticatedComponent(props: any) {
    const router = useRouter();
    const [username, setUsername] = useState<string | null>(null);
    const [checking, setChecking] = useState(true);
    const BACKEND_URL = process.env.NEXT_PUBLIC_BACKEND_URL || "http://localhost:3001"

    useEffect(() => {
      async function checkAuth() {
        try {
          const res = await fetch(`${BACKEND_URL}/api/auth/me`, {
            credentials: 'include',
          });

          if (res.ok) {
            const data = await res.json();
            if (data.username) {
              setUsername(data.username);
            } else {
              router.replace('/login');
            }
          } else {
            router.replace('/login');
          }
        } catch (err) {
          console.error("Auth check failed:", err);
          router.replace('/login');
        } finally {
          setChecking(false);
        }
      }

      checkAuth();
    }, [router, BACKEND_URL]);

    if (checking) {
      return (
        <div className="w-full h-screen flex items-center justify-center text-gray-700 font-sans">
          <span className="text-xl">Checking authentication...</span>
        </div>
      );
    }

    return username ? <Component {...props} username={username} /> : null;
  };
}
