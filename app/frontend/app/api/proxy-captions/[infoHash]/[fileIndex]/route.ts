// app/api/proxy-captions/[infoHash]/[fileIndex]/route.ts
// This file defines a dynamic API route for the Next.js App Router.

import { NextRequest, NextResponse } from 'next/server';

// Your backend URL where the actual captions API resides
const BACKEND_CAPTIONS_BASE_URL = 'http://localhost:3001/api/captions';

// Define the GET handler for this API route
export async function GET(
  request: NextRequest,
  // The 'params' object contains the dynamic segments from the URL
  { params }: { params: { infoHash: string; fileIndex: string } }
) {
  const { infoHash, fileIndex } = await params;

  // Basic validation for the extracted parameters
  if (!infoHash || !fileIndex) {
    return NextResponse.json({ error: 'Missing infoHash or fileIndex in URL' }, { status: 400 });
  }

  // Convert fileIndex to a number
  const parsedFileIndex = parseInt(fileIndex, 10);
  if (isNaN(parsedFileIndex) || parsedFileIndex < 0) {
    return NextResponse.json({ error: 'Invalid fileIndex' }, { status: 400 });
  }

  console.log(`[Proxy API] Proxying subtitle request for infoHash: ${infoHash}, fileIndex: ${parsedFileIndex}`);

  try {
    // Construct the full URL to your backend's captions API
    const backendUrl = `${BACKEND_CAPTIONS_BASE_URL}/${infoHash}/${parsedFileIndex}`;

    // Make an internal fetch request to your backend
    const backendResponse = await fetch(backendUrl);

    // If the backend response is not OK, propagate the error status and message
    if (!backendResponse.ok) {
      const errorData = await backendResponse.json().catch(() => ({ message: 'Unknown backend error' }));
      console.error(`[Proxy API] Backend responded with error ${backendResponse.status}:`, errorData);
      return NextResponse.json(
        {
          error: `Backend error: ${errorData.message || errorData.error || 'Failed to fetch captions'}`,
          details: errorData.details || null,
        },
        { status: backendResponse.status }
      );
    }

    // Get the VTT content as a Blob or ArrayBuffer to handle binary data correctly
    const vttBlob = await backendResponse.blob();

    // Create a new Response with the VTT content and appropriate headers
    const response = new NextResponse(vttBlob, {
      status: 200,
      headers: {
        'Content-Type': 'text/vtt',
        'Cache-Control': 'public, max-age=31536000', // Cache VTT files aggressively
      },
    });

    return response;
  } catch (error) {
    console.error(`[Proxy API] Error during subtitle proxying for ${infoHash}/${parsedFileIndex}:`, error);
    return NextResponse.json(
      {
        error: 'Failed to proxy subtitle request',
        details: error instanceof Error ? error.message : String(error),
      },
      { status: 500 }
    );
  }
}

// You might also want to define an OPTIONS handler for preflight requests
export async function OPTIONS() {
  return new NextResponse(null, {
    status: 204, // No Content
    headers: {
      'Access-Control-Allow-Origin': 'http://localhost:3000', // Or your frontend's actual origin
      'Access-Control-Allow-Methods': 'GET, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type',
      'Access-Control-Max-Age': '86400',
    },
  });
}
