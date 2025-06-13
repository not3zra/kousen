'use client';

import React, { useRef, useEffect, useState, useCallback, useMemo } from 'react';
import Hls from 'hls.js';

interface HlsPlayerProps {
  infoHash: string;
  fileIndex: number;
  fileName: string;
}

// Ensure this matches your backend URL
const BACKEND_URL = 'http://localhost:3001';

// Helper to determine if a video format typically requires transcoding
const isTranscodableVideoFormat = (fileName: string): boolean => {
  const ext = fileName.split('.').pop()?.toLowerCase();
  const transcodableExtensions = ['mkv', 'avi', 'mov', 'wmv', 'flv', 'ts', 'vob', 'mpg', 'mpeg', 'webm'];
  return transcodableExtensions.includes(ext || '');
};

// Helper to determine if a video format is directly playable by browsers
const isDirectlyPlayableFormat = (fileName: string): boolean => {
  const ext = fileName.split('.').pop()?.toLowerCase();
  const directlyPlayableExtensions = ['mp4'];
  return directlyPlayableExtensions.includes(ext || '');
};

export default function App({ infoHash, fileIndex, fileName }: HlsPlayerProps) {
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

  // Memoize if transcoding is required (though not directly used in frontend logic now)
  const requiresTranscoding = useMemo(() => isTranscodableVideoFormat(fileName), [fileName]);

  // 1. Effect to fetch the HLS playlist URL from the backend
  useEffect(() => {
    let isMounted = true;
    const fetchPlaylist = async () => {
      setError(null);
      setIsLoading(true); // Start loading indicator
      try {
        const response = await fetch(`${BACKEND_URL}/api/hls/${infoHash}/${fileIndex}`);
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
          headers: { 'Accept': 'application/json' },
        });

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
        const hls = new Hls({ debug: false }); // Set debug to false for production

        hls.loadSource(playlistUrl);
        hls.attachMedia(video);

        hls.on(Hls.Events.MANIFEST_PARSED, function() {
          // Do not call video.play() here to avoid autoplay prevention errors.
          // Playback should be initiated by a user gesture (click on video or play button).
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
  }, [playlistUrl, duration]);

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
    setShowControls(true);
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
    }, 3000);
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
      <div className="flex items-center justify-center h-64 bg-black text-red-500 rounded-lg">
        <p>Error: {error}</p>
      </div>
    );
  }

  // Initial loading state (before playlist URL is fetched)
  if (!playlistUrl && isLoading) {
    return (
      <div className="flex flex-col items-center justify-center h-64 bg-black text-white rounded-lg">
        <div className="animate-spin rounded-full h-20 w-20 border-t-4 border-b-4 border-blue-500"></div>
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
      className="relative w-full h-full bg-black flex items-center justify-center rounded-lg overflow-hidden group"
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
        <div className="absolute inset-0 flex items-center justify-center bg-gray-900/50 z-20 pointer-events-none">
          <div className="animate-spin rounded-full h-20 w-20 border-t-4 border-b-4 border-blue-500"></div>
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
          className="text-white text-2xl p-2 rounded-full hover:bg-gray-700 transition-colors"
          aria-label={isPlaying ? 'Pause' : 'Play'}
        >
          {isPlaying ? (
            <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor" className="w-8 h-8">
              <path fillRule="evenodd" d="M6.75 5.25a.75.75 0 01.75-.75H9a.75.75 0 01.75.75v13.5a.75.75 0 01-.75.75H7.5a.75.75 0 01-.75-.75V5.25zm7.5 0a.75.75 0 01.75-.75h1.5a.75.75 0 01.75.75v13.5a.75.75 0 01-.75.75h-1.5a.75.75 0 01-.75-.75V5.25z" clipRule="evenodd" />
            </svg>
          ) : (
            <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor" className="w-8 h-8">
              <path fillRule="evenodd" d="M4.5 5.653c0-1.426 1.529-2.38 2.872-1.667l11.55 6.416c1.18 0.656 1.18 2.31 0 2.966l-11.55 6.416c-1.343 0.713-2.872-0.241-2.872-1.667V5.653z" clipRule="evenodd" />
            </svg>
          )}
        </button>
        <span className="text-white text-sm font-mono">{formatTime(currentTime)}</span>

        {/* Progress Bar */}
        <div
          ref={progressBarRef}
          className="flex-grow h-2 bg-gray-600 rounded-full cursor-pointer relative overflow-hidden"
          onMouseDown={handleMouseDownProgressBar}
          onTouchStart={handleMouseDownProgressBar}
        >
          {/* Buffered progress */}
          <div
            className="absolute top-0 left-0 h-full bg-gray-500 rounded-full"
            style={{ width: `${(buffered / duration) * 100}%` }}
          ></div>
          {/* Current playback progress */}
          <div
            className="absolute top-0 left-0 h-full bg-blue-500 rounded-full"
            style={{ width: `${(currentTime / duration) * 100}%` }}
          ></div>
          {/* Playhead thumb */}
          <div
            className="absolute top-1/2 -translate-y-1/2 h-4 w-4 bg-blue-500 rounded-full -ml-2 z-10"
            style={{ left: `${(currentTime / duration) * 100}%` }}
          ></div>
        </div>
        <span className="text-white text-sm font-mono">{formatTime(duration)}</span>

        {/* Volume Controls */}
        <div className="flex items-center space-x-2">
          <button
            onClick={(e) => { e.stopPropagation(); handleMuteToggle(); }} // Stop propagation
            className="text-white text-2xl p-2 rounded-full hover:bg-gray-700 transition-colors"
            aria-label={isMuted ? 'Unmute' : 'Mute'}
          >
            {isMuted || volume === 0 ? (
              <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor" className="w-6 h-6">
                <path d="M13.5 4.06c0-1.336-1.616-2.005-2.56-1.194L.86 8.1c-1.006.83-1.006 2.394 0 3.225l10.08 8.944c.944.81 2.56-.058 2.56-1.194V4.06zM18.04 11.25a.75.75 0 000 1.5 6.75 6.75 0 010 6.75.75.75 0 001.5 0 8.25 8.25 0 000-9.75.75.75 0 00-1.5 0zM19.54 9.75a.75.75 0 000 1.5 9.75 9.75 0 010 9.75.75.75 0 001.5 0 11.25 11.25 0 000-12.75.75.75 0 00-1.5 0z" />
              </svg>
            ) : (
              <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor" className="w-6 h-6">
                <path fillRule="evenodd" d="M9.363 2.5a1.125 1.125 0 00-1.077.711L.93 7.583A1.125 1.125 0 000 8.709V15.3c0 .599.304 1.144.793 1.458l6.956 4.332c.542.337 1.25.074 1.573-.473A1.125 1.125 0 009.75 20.25V3.75c0-.599-.304-1.144-.793-1.458a1.125 1.125 0 00-.594-.192zM18.75 8.25a.75.75 0 00-1.5 0v7.5a.75.75 0 001.5 0v-7.5zM21.75 6.75a.75.75 0 00-1.5 0v10.5a.75.75 0 001.5 0V6.75z" clipRule="evenodd" />
              </svg>
            )}
          </button>
          <input
            type="range"
            min="0"
            max="1"
            step="0.01"
            value={volume}
            onChange={handleVolumeSliderChange}
            className="w-24 h-1 bg-gray-600 rounded-full appearance-none cursor-pointer [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:h-3 [&::-webkit-slider-thumb]:w-3 [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:bg-blue-500 [&::-moz-range-thumb]:h-3 [&::-moz-moz-range-thumb]:w-3 [&::-moz-range-thumb]:rounded-full [&::-moz-range-thumb]:bg-blue-500"
            aria-label="Volume slider"
          />
        </div>

        {/* Subtitle / CC Button (simplified for single track) */}
        {availableSubtitles.length > 0 && (
          <button
            onClick={(e) => { e.stopPropagation(); handleToggleSubtitle(e); }} // Stop propagation
            className={`text-white text-2xl p-2 rounded-full hover:bg-gray-700 transition-colors ${activeSubtitleTrack !== -1 ? 'text-blue-500' : ''}`}
            aria-label={activeSubtitleTrack !== -1 ? 'Disable Subtitles' : 'Enable Subtitles'}
          >
            {/* CC icon */}
            <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor" className="w-6 h-6">
              <path d="M6 3.75A.75.75 0 016.75 3h10.5a.75.75 0 01.75.75v16.5a.75.75 0 01-.75.75H6.75a.75.75 0 01-.75-.75V3.75zM12 7a.75.75 0 00-.75.75v3.5a.75.75 0 00.75.75h1.5a.75.75 0 00.75-.75v-3.5a.75.75 0 00-.75-.75H12zM7.5 7.75a.75.75 0 00-.75.75v3.5a.75.75 0 00.75.75h1.5a.75.75 0 00.75-.75v-3.5a.75.75 0 00-.75-.75h-1.5zM12 13.25a.75.75 0 00-.75.75v3.5a.75.75 0 00.75.75h1.5a.75.75 0 00.75-.75v-3.5a.75.75 0 00-.75-.75H12zM7.5 14.25a.75.75 0 00-.75.75v3.5a.75.75 0 00.75.75h1.5a.75.75 0 00.75-.75v-3.5a.75.75 0 00-.75-.75h-1.5z" />
            </svg>
          </button>
        )}

        {/* Fullscreen Toggle Button */}
        <button
          onClick={(e) => handleFullScreenToggle(e)} // Pass event to stop propagation
          className="text-white text-2xl p-2 rounded-full hover:bg-gray-700 transition-colors"
          aria-label={isFullScreen ? 'Exit Fullscreen' : 'Enter Fullscreen'}
        >
          {isFullScreen ? (
            <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor" className="w-6 h-6">
              <path d="M3.75 3.75L12 12m0 0l8.25 8.25M12 12L3.75 20.25M12 12l8.25-8.25" />
            </svg>
          ) : (
            <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor" className="w-6 h-6">
              <path d="M3.75 3.75H7.5V7.5H3.75V3.75ZM16.5 3.75H20.25V7.5H16.5V3.75ZM3.75 16.5H7.5V20.25H3.75V16.5ZM16.5 16.5H20.25V20.25H16.5V16.5Z" />
            </svg>
          )}
        </button>
      </div>

      {/* Large Play/Pause Button in Center */}
      <div
        // This button is visible only when the video is paused (isCentralButtonVisible).
        // It becomes interactive ONLY when controls are NOT visible (allowing video clicks/bottom controls otherwise).
        className={`absolute inset-0 flex items-center justify-center transition-opacity duration-300
                     ${isCentralButtonVisible ? 'opacity-100' : 'opacity-0'}
                     ${isCentralButtonInteractive ? '' : 'pointer-events-none'} z-30`}
      >
        <button
          onClick={handlePlayPause}
          className="text-white text-6xl p-4 rounded-full bg-black/50 hover:bg-black/70 transition-colors"
          aria-label={isPlaying ? 'Pause' : 'Play'}
        >
          {isPlaying ? (
            <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor" className="w-8 h-8">
              <path fillRule="evenodd" d="M6.75 5.25a.75.75 0 01.75-.75H9a.75.75 0 01.75.75v13.5a.75.75 0 01-.75.75H7.5a.75.75 0 01-.75-.75V5.25zm7.5 0a.75.75 0 01.75-.75h1.5a.75.75 0 01.75.75v13.5a.75.75 0 01-.75.75h-1.5a.75.75 0 01-.75-.75V5.25z" clipRule="evenodd" />
            </svg>
          ) : (
            <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor" className="w-8 h-8">
              <path fillRule="evenodd" d="M4.5 5.653c0-1.426 1.529-2.38 2.872-1.667l11.55 6.416c1.18 0.656 1.18 2.31 0 2.966l-11.55 6.416c-1.343 0.713-2.872-0.241-2.872-1.667V5.653z" clipRule="evenodd" />
            </svg>
          )}
        </button>
      </div>
    </div>
  );
}
