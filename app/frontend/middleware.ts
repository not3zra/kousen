import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';

export function middleware(request: NextRequest) {
  // If user is on root path
  if (request.nextUrl.pathname === '/') {
    // Check if user is authenticated (you can check for auth cookie)
    const token = request.cookies.get('token');
    
    if (token) {
      // Authenticated users go to /home
      return NextResponse.redirect(new URL('/home', request.url));
    } else {
      // Unauthenticated users go to /login
      return NextResponse.redirect(new URL('/login', request.url));
    }
  }
}

// Only run middleware on root path
export const config = {
  matcher: '/',
};
