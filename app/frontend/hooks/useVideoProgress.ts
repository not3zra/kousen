import { useEffect, useRef } from "react";

const BACKEND_URL = process.env.NEXT_PUBLIC_BACKEND_URL || "http://localhost:3001"

export function useVideoProgress(
  videoRef: React.RefObject<HTMLVideoElement | null>,
  infoHash: string,
  fileIndex: number,
  debounceDelay = 10000 // 10 seconds
) {
  const lastSavedTime = useRef(0);

  useEffect(() => {
    const video = videoRef!.current;
    if (!video) return;

    const handleTimeUpdate = () => {
      const currentTime = Math.floor(video.currentTime);
      const now = Date.now();

      if (currentTime > 10 && now - lastSavedTime.current > debounceDelay) {
        fetch(`${BACKEND_URL}/api/progress`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            infoHash,
            fileIndex,
            position: currentTime,
          }),
          credentials: 'include'
        });
        lastSavedTime.current = now;
      }
    };

    video.addEventListener("timeupdate", handleTimeUpdate);
    return () => video.removeEventListener("timeupdate", handleTimeUpdate);
  }, [videoRef, infoHash, fileIndex, debounceDelay]);
}
