'use client';

import React, { useRef, useEffect, useState, useCallback} from 'react';
import Hls from 'hls.js';
import { useVideoProgress } from '@/hooks/useVideoProgress';


interface HlsPlayerProps {
  infoHash: string;
  fileIndex: number;
  fileName: string;
}

// Ensure this matches your backend URL
const BACKEND_URL = process.env.NEXT_PUBLIC_BACKEND_URL || 'http://localhost:3001';

export default function HlsPlayerComponent({ infoHash, fileIndex, fileName }: HlsPlayerProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const hlsRef = useRef<Hls | null>(null);
  const [playlistUrl, setPlaylistUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isLoading, setIsLoading] = useState(true); // State to show buffering/initial loading spinner
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolume] = useState(1);
  const [isMuted, setIsMuted] = useState(false);
  const [isFullScreen, setIsFullScreen] = useState(false);
  const [showControls, setShowControls] = useState(true);
  const [buffered, setBuffered] = useState(0);
  // States for subtitle management
  const [availableSubtitles, setAvailableSubtitles] = useState<TextTrack[]>([]);
  const [activeSubtitleTrack, setActiveSubtitleTrack] = useState<number>(-1); // -1 means no subtitle active

  // Refs for DOM elements and timeouts
  const playerWrapperRef = useRef<HTMLDivElement>(null);
  const progressBarRef = useRef<HTMLDivElement>(null);
  const controlsTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const lastTapTimeRef = useRef<number>(0);
  const tapTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const isDraggingRef = useRef(false);

  useVideoProgress(videoRef, infoHash, fileIndex);
  const lastSavedTimeRef = useRef(0);
  const cleanupProgressListenerRef = useRef<() => void>(()=>{});



  // 1. Effect to fetch the HLS playlist URL from the backend
  useEffect(() => {
    let isMounted = true;
    const fetchPlaylist = async () => {
      setError(null);
      setIsLoading(true); // Start loading indicator
      try {
        const response = await fetch(`${BACKEND_URL}/api/hls/${infoHash}/${fileIndex}`, {
          method: 'GET',
          credentials:'include'
        });
        if (!response.ok) {
          throw new Error(`Failed to fetch HLS playlist: ${response.statusText}`);
        }
        const data = await response.json();
        if (data.playlistUrl) {
          if (isMounted) {
            setPlaylistUrl(data.playlistUrl);
          }
        } else {
          throw new Error('Playlist URL not found in response.');
        }
      } catch (err: unknown) { // Changed 'any' to 'unknown'
        console.error("[HLS Player] Error fetching HLS playlist:", err);
        if (isMounted) {
          setError(err instanceof Error ? err.message : 'Failed to fetch HLS playlist.'); // Safely access message
          setIsLoading(false); // Stop loading on error
        }
      }
    };
    fetchPlaylist();
    return () => {
      isMounted = false;
    };
  }, [infoHash, fileIndex]);

  // 2. Effect to fetch video duration from backend (robust fallback for metadata)
  useEffect(() => {
    let isMounted = true;
    const fetchDurationFromEndpoint = async (attempt = 1) => {
      try {
        const durationResponse = await fetch(`${BACKEND_URL}/api/duration/${infoHash}/${fileIndex}`, {
          method: 'GET',
          credentials: 'include' 
        }
      );

        if (!durationResponse.ok) {
          throw new Error(`HTTP ${durationResponse.status}: ${durationResponse.statusText}`);
        }

        const durationData = await durationResponse.json();
        if (durationData?.duration && typeof durationData.duration === 'number' && durationData.duration > 0) {
          if (isMounted) setDuration(durationData.duration);
          return true;
        } else {
          throw new Error('Invalid duration data');
        }
      } catch (error: unknown) { // Changed 'any' to 'unknown'
        console.error(`[HLS Player] Duration fetch failed (Attempt ${attempt}):`, error);
        if (isMounted && attempt === 1) {
          // Retry once after a short delay
          await new Promise(resolve => setTimeout(resolve, 2000));
          return fetchDurationFromEndpoint(2);
        }
        return false;
      }
    };

    fetchDurationFromEndpoint();
    return () => {
      isMounted = false;
    };
  }, [infoHash, fileIndex, fileName]);

  // 3. Effect to initialize HLS.js and attach video element event listeners
  useEffect(() => {
    const video = videoRef.current;

    // --- Video Element Event Handlers ---
    const onPlay = () => {
      setIsPlaying(true);
      setIsLoading(false); // Not buffering if playing
    };
    const onPause = () => {
      setIsPlaying(false);
    };
    const _handleTimeUpdate = () => {
      if (videoRef.current) {
        setCurrentTime(videoRef.current.currentTime);
      }
    };
    const _handleLoadedMetadata = () => {
      if (videoRef.current) {
        setVolume(videoRef.current.volume);
        setIsMuted(videoRef.current.muted);
        // Set duration from video metadata if not already fetched or if backend duration is 0/Infinity
        if (videoRef.current.duration && !isNaN(videoRef.current.duration) && videoRef.current.duration > 0 && duration === 0) {
          setDuration(videoRef.current.duration);
        } else if (videoRef.current.duration === Infinity) {
          console.warn("[HLS Player] Video duration is Infinity (likely live stream). Setting duration to 0.");
          setDuration(0); // For live streams, duration is often Infinity
        }

        // --- Subtitle Track Discovery ---
        const tracks = Array.from(videoRef.current.textTracks);
        const subtitleTracks = tracks.filter(track => track.kind === 'captions' || track.kind === 'subtitles');
        setAvailableSubtitles(subtitleTracks);
        // Initially hide all subtitle tracks to prevent automatic display
        subtitleTracks.forEach(track => (track.mode = 'hidden'));
        setActiveSubtitleTrack(-1); // Set "No Subtitles" as default selected option
      }
    };
    const _handleVolumeChange = () => {
      if (videoRef.current) {
        setVolume(videoRef.current.volume);
        setIsMuted(videoRef.current.muted);
      }
    };
    const _handleEnded = () => {
      setIsPlaying(false);
      setCurrentTime(0);
      if (videoRef.current) {
        videoRef.current.currentTime = 0;
      }
    };
    const _handleProgress = () => {
      if (videoRef.current && videoRef.current.buffered.length > 0) {
        const lastBufferedTime = videoRef.current.buffered.end(videoRef.current.buffered.length - 1);
        setBuffered(lastBufferedTime);
      }
    };
    const _handleWaiting = () => {
      // Triggered when playback ceases because the next frame of media is not yet available.
      setIsLoading(true);
    };
    const _handlePlaying = () => {
      // Triggered when the media is playing after having been paused or stopped for buffering.
      setIsLoading(false);
    };
    const _handleCanPlayThrough = () => {
        // Triggered when the user agent can play the media up to its end without stopping for further buffering.
        setIsLoading(false); // Spinner should hide as soon as it can play through
    };
    const _handleLoadStart = () => {
        // Triggered when the browser starts loading the media data.
        setIsLoading(true);
    };
    const _handleSuspend = () => {
        // Triggered when the browser has suspended media loading.
        if (videoRef.current && videoRef.current.paused) {
            setIsLoading(false);
        }
    };
    const _handleStalled = () => {
        // Triggered when the browser is trying to fetch media data, but data is not coming at all.
        setIsLoading(true);
    };


    // --- HLS.js Initialization Logic ---
    if (video && playlistUrl) {
      if (hlsRef.current) { // Destroy existing HLS instance if any
        hlsRef.current.destroy();
        hlsRef.current = null;
      }

      if (Hls.isSupported()) {
        const hls = new Hls({
          debug: false,
          xhrSetup: (xhr) => {
            xhr.withCredentials = true; 
          },
        }); // Set debug to false for production

        hls.loadSource(playlistUrl);
        hls.attachMedia(video);

        hls.on(Hls.Events.MANIFEST_PARSED, async () => {
          try {
            const res = await fetch(`${BACKEND_URL}/api/continue/${infoHash}/${fileIndex}`, {
              credentials: 'include',
            });

            if (!res.ok) return;
            const data = await res.json();
            const resumeTime = data?.[0]?.lastPosition;

            if (resumeTime && videoRef.current) {
              console.log("[HLS Resume] Resume time fetched:", resumeTime);
              const video = videoRef.current;

              // Wait for metadata to be loaded
              if (video.readyState < 1) {
                console.log("[HLS Resume] Waiting for loadedmetadata...");
                await new Promise<void>((resolve) => {
                  const onLoadedMetadata = () => {
                    video.removeEventListener("loadedmetadata", onLoadedMetadata);
                    resolve();
                  };
                  video.addEventListener("loadedmetadata", onLoadedMetadata);
                });
              }

              // Check if resume time is within current HLS buffer
              const buffered = video.buffered;
              let canResume = false;
              for (let i = 0; i < buffered.length; i++) {
                if (resumeTime >= buffered.start(i) && resumeTime <= buffered.end(i)) {
                  canResume = true;
                  break;
                }
              }

              if (canResume) {
                video.currentTime = resumeTime;
                console.log("[HLS Resume] Resumed to:", video.currentTime);
              } else {
                console.warn("[HLS Resume] Resume time not in buffer, skipping resume.");
              }
            }

            // Add progress tracking listener
            const handleTimeUpdate = () => {
              const currentTime = Math.floor(videoRef.current!.currentTime);
              const now = Date.now();

              if (currentTime > 10 && now - lastSavedTimeRef.current > 10000) {
                fetch(`${BACKEND_URL}/api/progress`, {
                  method: "POST",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({
                    infoHash,
                    fileIndex,
                    position: currentTime,
                  }),
                  credentials: 'include',
                });
                lastSavedTimeRef.current = now;
              }
            };

            videoRef.current?.addEventListener("timeupdate", handleTimeUpdate);
            cleanupProgressListenerRef.current = () => {
              videoRef.current?.removeEventListener("timeupdate", handleTimeUpdate);
            };
          } catch (err) {
            console.warn("[HLS Resume] Failed to resume:", err);
          }
        });






        hls.on(Hls.Events.ERROR, function(event, data) {
          console.error("[HLS Player] HLS.js Error:", data);
          // Special handling for BUFFER_STALLED_ERROR: keep loading spinner visible
          if (data.details === Hls.ErrorDetails.BUFFER_STALLED_ERROR) {
            setIsLoading(true); // Keep spinner on for buffering stalls
          } else {
            setIsLoading(false); // For other errors, stop loading
          }

          if (data.fatal) {
            switch(data.type) {
              case Hls.ErrorTypes.NETWORK_ERROR:
                console.error("[HLS Player] Fatal network error, trying to recover by re-loading HLS source.");
                hls.stopLoad();
                hls.loadSource(playlistUrl);
                break;
              case Hls.ErrorTypes.MEDIA_ERROR:
                console.error("[HLS Player] Fatal media error, trying to recover media.");
                hls.recoverMediaError();
                break;
              default:
                console.error("[HLS Player] Unrecoverable fatal HLS error, destroying HLS instance.");
                hls.destroy();
                hlsRef.current = null; // Clear ref
                setError(`Fatal HLS error: ${data.details}. Please try refreshing.`);
                break;
            }
          } else {
            console.warn("[HLS Player] Non-fatal HLS error:", data);
          }
        });

        hlsRef.current = hls;

      } else if (video.canPlayType('application/vnd.apple.mpegurl')) {
        // Native HLS support for Safari/iOS
        video.src = playlistUrl;
        // Do not call video.play() here
      } else {
        setError('HLS is not supported by your browser.');
        console.error('[HLS Player] HLS is not supported by your browser.');
        setIsLoading(false); // Not loading if HLS is unsupported
      }

      // Attach common video element listeners (for both HLS.js and native HLS)
      video.addEventListener('play', onPlay);
      video.addEventListener('pause', onPause);
      video.addEventListener('timeupdate', _handleTimeUpdate);
      video.addEventListener('loadedmetadata', _handleLoadedMetadata);
      video.addEventListener('volumechange', _handleVolumeChange);
      video.addEventListener('ended', _handleEnded);
      video.addEventListener('progress', _handleProgress);
      video.addEventListener('waiting', _handleWaiting);
      video.addEventListener('playing', _handlePlaying);
      video.addEventListener('canplaythrough', _handleCanPlayThrough);
      video.addEventListener('loadstart', _handleLoadStart);
      video.addEventListener('suspend', _handleSuspend);
      video.addEventListener('stalled', _handleStalled);
    }

    return () => {
      if (hlsRef.current) {
        hlsRef.current.destroy();
        hlsRef.current = null;
        cleanupProgressListenerRef.current?.();
      }
      if (video) {
        video.removeEventListener('play', onPlay);
        video.removeEventListener('pause', onPause);
        video.removeEventListener('timeupdate', _handleTimeUpdate);
        video.removeEventListener('loadedmetadata', _handleLoadedMetadata);
        video.removeEventListener('volumechange', _handleVolumeChange);
        video.removeEventListener('ended', _handleEnded);
        video.removeEventListener('progress', _handleProgress);
        video.removeEventListener('waiting', _handleWaiting);
        video.removeEventListener('playing', _handlePlaying);
        video.removeEventListener('canplaythrough', _handleCanPlayThrough);
        video.removeEventListener('loadstart', _handleLoadStart);
        video.removeEventListener('suspend', _handleSuspend);
        video.removeEventListener('stalled', _handleStalled);
      }
    };
  }, [playlistUrl, duration, fileIndex, infoHash]);

  // Callback for clicking on the video itself to toggle play/pause
  const handleVideoClick = useCallback(() => {
    if (videoRef.current) {
      if (videoRef.current.paused) {
        videoRef.current.play().catch(error => {
          console.error("[HLS Player] Error playing video via click:", error);
          setIsPlaying(false);
          setIsLoading(false);
        });
      } else {
        videoRef.current.pause();
      }
    }
  }, []);

  // Callback for play/pause button in controls (and now for general player area click)
  const handlePlayPause = useCallback(() => {
    if (videoRef.current) {
      if (videoRef.current.paused) {
        videoRef.current.play().then(() => {
          // Play successful, 'playing' event will handle setIsLoading(false)
        }).catch(error => {
          console.error("[HLS Player] Error attempting to play video from button:", error);
          setIsLoading(false);
          setIsPlaying(false);
        });
      } else {
        videoRef.current.pause();
      }
    }
  }, []);

  // Callback for seeking via progress bar
  const handleSeek = useCallback((e: MouseEvent | React.MouseEvent<HTMLDivElement> | React.TouchEvent<HTMLDivElement>) => {
    if (progressBarRef.current && videoRef.current && duration > 0) {
      const progressBar = progressBarRef.current;
      const rect = progressBar.getBoundingClientRect();
      let clientX;
      if ('touches' in e && e.touches.length > 0) {
        clientX = e.touches[0].clientX;
      } else if ('clientX' in e) {
        clientX = e.clientX;
      } else {
        return;
      }

      let clickX = clientX - rect.left;
      clickX = Math.max(0, Math.min(clickX, rect.width)); // Clamp clickX within bounds
      const newTime = (clickX / rect.width) * duration;
      videoRef.current.currentTime = newTime;
      setCurrentTime(newTime);
    }
  }, [duration]);

  // Handle progress bar drag start (pause video)
  const handleMouseDownProgressBar = useCallback((e: React.MouseEvent<HTMLDivElement> | React.TouchEvent<HTMLDivElement>) => {
    const isLeftClick = 'button' in e ? e.button === 0 : true;
    if (isLeftClick && progressBarRef.current && videoRef.current && duration > 0) {
      isDraggingRef.current = true;
      videoRef.current.pause(); // Pause video when user starts dragging
      handleSeek(e);
    }
  }, [duration, handleSeek]);

  // Handle volume slider change
  const handleVolumeSliderChange = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    if (videoRef.current) {
      const newVolume = parseFloat(e.target.value);
      videoRef.current.volume = newVolume;
      setVolume(newVolume);
      setIsMuted(newVolume === 0);
    }
  }, []);

  // Handle mute/unmute toggle
  const handleMuteToggle = useCallback(() => {
    if (videoRef.current) {
      videoRef.current.muted = !videoRef.current.muted;
      setIsMuted(videoRef.current.muted);
    }
  }, []);

  // Handle fullscreen toggle (can be triggered by various events)
  const handleFullScreenToggle = useCallback((e: React.MouseEvent<HTMLButtonElement> | React.TouchEvent<HTMLButtonElement> | MouseEvent | KeyboardEvent | Event) => {
    // Prevent default behavior for keyboard events that might trigger scrolling
    if ('preventDefault' in e) { e.preventDefault(); }
    // Stop propagation for any event that originated from a button or inner element click
    if (e && 'stopPropagation' in e) { e.stopPropagation(); }

    if (playerWrapperRef.current) {
      if (!document.fullscreenElement) {
        playerWrapperRef.current.requestFullscreen().catch(err => {
          console.error(`[HLS Player] Error attempting to enable full-screen mode: ${err.message} (${err.name})`);
        });
      } else {
        document.exitFullscreen();
      }
    }
  }, []);

  // New callback specifically for onDoubleClick on the main wrapper
  const handleWrapperDoubleClick = useCallback((e: React.MouseEvent<HTMLDivElement>) => {
    // This callback ensures only React.MouseEvent<HTMLDivElement> is passed,
    // which satisfies the onDoubleClick prop type.
    // It then calls the more general handleFullScreenToggle.
    handleFullScreenToggle(e as never);
  }, [handleFullScreenToggle]);


  // Handle showing/hiding controls on mouse move (desktop)
  const handleMouseMove = useCallback(() => {
    setShowControls(true);
    if (controlsTimeoutRef.current) {
      clearTimeout(controlsTimeoutRef.current);
    }
    // Only hide controls automatically if video is playing
    controlsTimeoutRef.current = setTimeout(() => {
      if (videoRef.current && !videoRef.current.paused) {
        setShowControls(false);
      }
    }, 3000);
  }, []);

  // Handle hiding controls on mouse leave (desktop)
  const handleMouseLeave = useCallback(() => {
    if (controlsTimeoutRef.current) {
      clearTimeout(controlsTimeoutRef.current);
    }
    // Only hide controls automatically if video is playing
    if (videoRef.current && !videoRef.current.paused) {
      setShowControls(false);
    }
  }, []);

  // Handle toggling the single subtitle track
  const handleToggleSubtitle = useCallback((e: React.MouseEvent<HTMLButtonElement> | React.TouchEvent<HTMLButtonElement> | KeyboardEvent | Event) => {
    if (e && 'stopPropagation' in e) { e.stopPropagation(); }

    if (!videoRef.current || availableSubtitles.length === 0) return;

    const currentTrack = availableSubtitles[0];

    if (activeSubtitleTrack === 0) {
      currentTrack.mode = 'hidden';
      setActiveSubtitleTrack(-1);
    } else {
      currentTrack.mode = 'showing';
      setActiveSubtitleTrack(0);
    }
  }, [availableSubtitles, activeSubtitleTrack]);

  // Handle keyboard shortcuts
  const handleKeyDown = useCallback((event: KeyboardEvent) => {
    if (!videoRef.current) return;
    if (controlsTimeoutRef.current) {
      clearTimeout(controlsTimeoutRef.current);
      controlsTimeoutRef.current = null;
    }

    switch (event.code) {
      case 'Space':
        event.preventDefault();
        handlePlayPause();
        break;
      case 'ArrowLeft':
        event.preventDefault();
        videoRef.current.currentTime = Math.max(0, videoRef.current.currentTime - 10);
        break;
      case 'ArrowRight':
        event.preventDefault();
        videoRef.current.currentTime = Math.min(videoRef.current.duration, videoRef.current.currentTime + 10);
        break;
      case 'ArrowUp':
        event.preventDefault();
        videoRef.current.volume = Math.min(1, videoRef.current.volume + 0.1);
        setVolume(videoRef.current.volume);
        break;
      case 'ArrowDown':
        event.preventDefault();
        videoRef.current.volume = Math.max(0, videoRef.current.volume - 0.1);
        setVolume(videoRef.current.volume);
        break;
      case 'KeyF':
        event.preventDefault();
        handleFullScreenToggle(event);
        break;
      case 'KeyM':
        event.preventDefault();
        handleMuteToggle();
        break;
      case 'KeyC':
        event.preventDefault();
        handleToggleSubtitle(event);
        break;
    }
  }, [handlePlayPause, handleFullScreenToggle, handleMuteToggle, handleToggleSubtitle]);

  // Handle touch events for controls and double-tap fullscreen (mobile)
  const handleTouchStart = useCallback((event: React.TouchEvent<HTMLDivElement>) => {
    const now = new Date().getTime();
    const DBL_TAP_THRESHOLD = 300;
    if (lastTapTimeRef.current && (now - lastTapTimeRef.current) < DBL_TAP_THRESHOLD) {
      if (tapTimeoutRef.current) {
        clearTimeout(tapTimeoutRef.current);
        tapTimeoutRef.current = null;
      }
      // Pass the touch event directly to the generalized handler
      handleFullScreenToggle(event as never);
      lastTapTimeRef.current = 0;
    } else {
      lastTapTimeRef.current = now;
      tapTimeoutRef.current = setTimeout(() => {
        lastTapTimeRef.current = 0;
        tapTimeoutRef.current = null;
      }, DBL_TAP_THRESHOLD);
    }
    setShowControls(true);
    if (controlsTimeoutRef.current) {
      clearTimeout(controlsTimeoutRef.current);
      controlsTimeoutRef.current = null;
    }
    controlsTimeoutRef.current = setTimeout(() => {
      if (videoRef.current && !videoRef.current.paused) {
        setShowControls(false);
      }
    }, 2000);
  }, [handleFullScreenToggle]);

  // 4. Effect for window/document level event listeners (e.g., fullscreen change, global mouse events for progress drag)
  useEffect(() => {
    const handleWindowMouseMove = (e: MouseEvent) => {
      if (isDraggingRef.current) {
        handleSeek(e);
      }
    };

    const handleWindowMouseUp = () => {
      if (isDraggingRef.current) {
        isDraggingRef.current = false;
        if (videoRef.current && !videoRef.current.paused) {
          videoRef.current.play().catch(error => console.error("[HLS Player] Error resuming play after seek:", error));
        }
      }
    };

    const handleFullscreenChange = () => {
      setIsFullScreen(!!document.fullscreenElement);
    };
    document.addEventListener('fullscreenchange', handleFullscreenChange);

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('mousemove', handleWindowMouseMove);
    window.addEventListener('mouseup', handleWindowMouseUp);

    return () => {
      document.removeEventListener('fullscreenchange', handleFullscreenChange);
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('mousemove', handleWindowMouseMove);
      window.removeEventListener('mouseup', handleWindowMouseUp);

      if (controlsTimeoutRef.current) {
        clearTimeout(controlsTimeoutRef.current);
      }
      if (tapTimeoutRef.current) {
        clearTimeout(tapTimeoutRef.current);
      }
    };
  }, [handleKeyDown, handleMouseMove, handleMouseLeave, handleTouchStart, handleSeek]);

  // Helper function to format time (e.g., 00:00)
  const formatTime = (timeInSeconds: number): string => {
    if (isNaN(timeInSeconds) || timeInSeconds < 0 || !isFinite(timeInSeconds)) return '00:00';
    const minutes = Math.floor(timeInSeconds / 60);
    const seconds = Math.floor(timeInSeconds % 60);
    return `${minutes.toString().padStart(2, '0')}:${seconds.toString().padStart(2, '0')}`;
  };


  // --- Render Logic ---
  if (error) {
    return (
      <div className="flex items-center justify-center h-64 bg-black text-red-500 rounded-lg font-sans">
        <p>Error: {error}</p>
      </div>
    );
  }

  // Initial loading state (before playlist URL is fetched)
  if (!playlistUrl && isLoading) {
    return (
        <div className="flex flex-col items-center justify-center h-full bg-black text-white rounded-lg font-sans">
          <div className="flex space-x-2">
            {[`-0.3s`, `-0.15s`, `0s`].map((delay, i) => (
              <div key={i} className="relative w-4 h-4 animate-bounce" style={{ animationDelay: delay }}>
                {/* Animated RGB Glow */}
                <div
                  className="absolute inset-0 rounded-full"
                  style={{
                    animation: `rgbGlow 4s linear infinite`,
                    filter: 'blur(8px)',
                    opacity: 0.6,
                  }}
                />
                {/* Dot with animated color */}
                <div
                  className="relative w-3 h-3 rounded-full z-10 blur-[1.5px]"
                  style={{
                    animation: `rgbDot 4s linear infinite`,
                  }}
                />
              </div>
            ))}
          </div>
          <p className="mt-4 text-lg">Loading HLS stream...</p>
        </div>
        

    );
  }

  // Determine if the central play/pause button should be visually present
  // It should be visible when the video is NOT playing.
  const isCentralButtonVisible = !isPlaying;

  // Determine if the central play/pause button should capture pointer events.
  // It should only capture events if it's visible AND controls are NOT currently shown.
  // This allows clicks to pass through to the video or controls when controls are active.
  const isCentralButtonInteractive = isCentralButtonVisible && !showControls;

  

  return (
    <div
      ref={playerWrapperRef}
      className="relative w-full h-full bg-black flex items-center justify-center rounded-lg overflow-hidden group font-sans"
      // Use the dedicated handleWrapperDoubleClick for this prop
      onDoubleClick={handleWrapperDoubleClick}
      onTouchStart={handleTouchStart}
      onMouseMove={handleMouseMove}
      onMouseLeave={handleMouseLeave}
    >
      <video
        ref={videoRef}
        className="w-full h-full object-contain"
        aria-label={`Video player for ${fileName}`}
        onClick={handleVideoClick} // Ensure this is present for video area click
      >
        Your browser does not support the video tag.
      </video>

      {/* Buffering Indicator Overlay */}
      {videoRef.current && (
        (videoRef.current.readyState < videoRef.current.HAVE_ENOUGH_DATA && isLoading) ||
        (videoRef.current.seeking && isLoading)
      ) && (
       <div className="absolute inset-0 flex items-center justify-center bg-black/60 backdrop-blur-sm z-20 pointer-events-none">
          <div className="flex space-x-2">
            {[`-0.3s`, `-0.15s`, `0s`].map((delay, i) => (
              <div key={i} className="relative w-4 h-4 animate-bounce" style={{ animationDelay: delay }}>
                {/* Animated RGB Glow */}
                <div
                  className="absolute inset-0 rounded-full"
                  style={{
                    animation: `rgbGlow 4s linear infinite`,
                    filter: 'blur(8px)',
                    opacity: 0.6,
                  }}
                />
                {/* Dot with animated color */}
                <div
                  className="relative w-3 h-3 rounded-full z-10 blur-[1.5px]"
                  style={{
                    animation: `rgbDot 4s linear infinite`,
                  }}
                />
              </div>
            ))}
          </div>
        </div>


      )}

      {/* Video Controls Container */}
      <div
        className={`absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 to-transparent p-4 flex items-center justify-between space-x-4
                     transition-opacity duration-300 ${showControls ? 'opacity-100' : 'opacity-0'} z-40`}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Play/Pause Button */}
        <button
          onClick={handlePlayPause}
          className="text-white text-xl p-2 rounded-full hover:bg-white/10 transition-colors"
          aria-label={isPlaying ? 'Pause' : 'Play'}
        >
          {isPlaying ? (
            <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor" className="size-8">
              <path strokeLinecap="round" strokeLinejoin="round" d="M15.75 5.25v13.5m-7.5-13.5v13.5" />
            </svg>

          ) : (
            <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor" className="size-8">
              <path strokeLinecap="round" strokeLinejoin="round" d="M5.25 5.653c0-.856.917-1.398 1.667-.986l11.54 6.347a1.125 1.125 0 0 1 0 1.972l-11.54 6.347a1.125 1.125 0 0 1-1.667-.986V5.653Z" />
            </svg>

          )}
        </button>
        <span className="text-white text-lg font-sans">{formatTime(currentTime)}</span>

       
       {/* Progress Bar */}
        <div
          ref={progressBarRef}
          className="group flex-grow h-1 bg-gray-700/40 rounded-full cursor-pointer relative"
          onMouseDown={handleMouseDownProgressBar}
          onTouchStart={handleMouseDownProgressBar}
        >
          {/* Buffered progress */}
          <div
            className="absolute top-0 left-0 h-full bg-white/20 rounded-full transition-[width] duration-200 ease-in-out"
            style={{ width: `${(buffered / duration) * 100}%` }}
          />

          {/* Playback progress */}
          <div
            className="absolute top-0 left-0 h-full bg-gradient-to-r from-white via-gray-100 to-white/90 rounded-full transition-[width] duration-200 ease-in-out"
            style={{ width: `${(currentTime / duration) * 100}%` }}
          />

          {/* Playhead thumb */}
          <div
            className="absolute top-1/2 -translate-y-1/2 h-3 w-3 bg-white rounded-full shadow-md -ml-1.75 z-10 
            transition-all duration-200 ease-in-out 
            group-hover:scale-110 hover:ring-2 hover:ring-white/40"
            style={{ left: `${(currentTime / duration) * 100}%` }}
          />
        </div>

        <span className="text-white text-lg font-sans">{formatTime(duration)}</span>

        {/* Volume Controls */}
        <div className="flex items-center space-x-2">
          <button
            onClick={(e) => { e.stopPropagation(); handleMuteToggle(); }} // Stop propagation
            className="text-white text-xl p-2 rounded-full hover:bg-white/10 transition-colors"
            aria-label={isMuted ? 'Unmute' : 'Mute'}
          >
            {isMuted || volume === 0 ? (
              <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor" className="size-7.5">
                <path strokeLinecap="round" strokeLinejoin="round" d="M17.25 9.75 19.5 12m0 0 2.25 2.25M19.5 12l2.25-2.25M19.5 12l-2.25 2.25m-10.5-6 4.72-4.72a.75.75 0 0 1 1.28.53v15.88a.75.75 0 0 1-1.28.53l-4.72-4.72H4.51c-.88 0-1.704-.507-1.938-1.354A9.009 9.009 0 0 1 2.25 12c0-.83.112-1.633.322-2.396C2.806 8.756 3.63 8.25 4.51 8.25H6.75Z" />
              </svg>
            ) : (
              <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor" className="size-7.5">
                <path strokeLinecap="round" strokeLinejoin="round" d="M19.114 5.636a9 9 0 0 1 0 12.728M16.463 8.288a5.25 5.25 0 0 1 0 7.424M6.75 8.25l4.72-4.72a.75.75 0 0 1 1.28.53v15.88a.75.75 0 0 1-1.28.53l-4.72-4.72H4.51c-.88 0-1.704-.507-1.938-1.354A9.009 9.009 0 0 1 2.25 12c0-.83.112-1.633.322-2.396C2.806 8.756 3.63 8.25 4.51 8.25H6.75Z" />
              </svg>

            )}
          </button>
        <div className="relative w-24 h-1 bg-gray-700/50 rounded-full">
        {/* Volume fill */}
        <div
          className="absolute top-0 left-0 h-full bg-white/80 rounded-full pointer-events-none"
          style={{ width: `${volume * 100}%` }}
        ></div>

        {/* Range input */}
        <input
          type="range"
          min="0"
          max="1"
          step="0.01"
          value={volume}
          onChange={handleVolumeSliderChange}
          className="absolute top-0 left-0 w-full h-full appearance-none bg-transparent cursor-pointer
                    [&::-webkit-slider-thumb]:appearance-none 
                    [&::-webkit-slider-thumb]:h-3 [&::-webkit-slider-thumb]:w-3 
                    [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:bg-white/80
                    [&::-moz-range-thumb]:appearance-none 
                    [&::-moz-range-thumb]:h-3 [&::-moz-range-thumb]:w-3 
                    [&::-moz-range-thumb]:rounded-full [&::-moz-range-thumb]:bg-white/80
                    focus:outline-none"
          aria-label="Volume slider"
        />
      </div>

      </div>

        {/* Subtitle / CC Button (simplified for single track) */}
        {availableSubtitles.length > 0 && (
          <button
            onClick={(e) => { e.stopPropagation(); handleToggleSubtitle(e); }} // Stop propagation
            className={`text-white text-xl p-2 rounded-full hover:bg-white/10 transition-colors ${activeSubtitleTrack !== -1 ? 'text-blue-500' : ''}`}
            aria-label={activeSubtitleTrack !== -1 ? 'Disable Subtitles' : 'Enable Subtitles'}
          >
            {/* CC icon */}
            {activeSubtitleTrack !== -1 ? (<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="lucide lucide-captions-icon lucide-captions"><rect width="18" height="14" x="3" y="5" rx="2" ry="2"/><path d="M7 15h4M15 15h2M7 11h2M13 11h4"/></svg>):(
              <svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="lucide lucide-captions-off-icon lucide-captions-off"><path d="M10.5 5H19a2 2 0 0 1 2 2v8.5"/><path d="M17 11h-.5"/><path d="M19 19H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2"/><path d="m2 2 20 20"/><path d="M7 11h4"/><path d="M7 15h2.5"/></svg>
            )}
          </button>
        )}

        {/* Fullscreen Toggle Button */}
        <button
          onClick={(e) => handleFullScreenToggle(e)} // Pass event to stop propagation
          className="text-white text-xl p-2 rounded-full hover:bg-white/10 transition-colors"
          aria-label={isFullScreen ? 'Exit Fullscreen' : 'Enter Fullscreen'}
        >
          {isFullScreen ? (
            <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor" className="size-7.5">
              <path strokeLinecap="round" strokeLinejoin="round" d="M9 9V4.5M9 9H4.5M9 9 3.75 3.75M9 15v4.5M9 15H4.5M9 15l-5.25 5.25M15 9h4.5M15 9V4.5M15 9l5.25-5.25M15 15h4.5M15 15v4.5m0-4.5 5.25 5.25" />
            </svg>

          ) : (
            <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor" className="size-7.5">
              <path strokeLinecap="round" strokeLinejoin="round" d="M3.75 3.75v4.5m0-4.5h4.5m-4.5 0L9 9M3.75 20.25v-4.5m0 4.5h4.5m-4.5 0L9 15M20.25 3.75h-4.5m4.5 0v4.5m0-4.5L15 9m5.25 11.25h-4.5m4.5 0v-4.5m0 4.5L15 15" />
            </svg>

          )}
        </button>
      </div>

      {/* Large Play/Pause Button in Center */}
      <div
        className={`absolute inset-0 flex items-center justify-center transition-opacity duration-300
                     ${isCentralButtonVisible ? 'opacity-100' : 'opacity-0'}
                     ${isCentralButtonInteractive ? '' : 'pointer-events-none'} z-30`}
      >
        <button
          onClick={handlePlayPause}
          className="text-white text-6xl p-4 rounded-full bg-black/40 hover:bg-black/70 transition-colors"
          aria-label={isPlaying ? 'Pause' : 'Play'}
        >
          {isPlaying ? (
            <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor" className="size-16">
              <path strokeLinecap="round" strokeLinejoin="round" d="M15.75 5.25v13.5m-7.5-13.5v13.5" />
            </svg>

          ) : (
            <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor" className="size-16">
              <path strokeLinecap="round" strokeLinejoin="round" d="M5.25 5.653c0-.856.917-1.398 1.667-.986l11.54 6.347a1.125 1.125 0 0 1 0 1.972l-11.54 6.347a1.125 1.125 0 0 1-1.667-.986V5.653Z" />
            </svg>

          )}
        </button>
      </div>
    </div>
  );
}
