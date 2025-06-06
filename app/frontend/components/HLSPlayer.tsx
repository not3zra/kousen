'use client';

import React, { useRef, useEffect, useState, useCallback, useMemo } from 'react';
import Hls from 'hls.js';

interface HlsPlayerProps {
  infoHash: string;
  fileIndex: number;
  fileName: string;
}

const BACKEND_URL = 'http://localhost:3001'; // Ensure this matches your backend URL

const isTranscodableVideoFormat = (fileName: string): boolean => {
  const ext = fileName.split('.').pop()?.toLowerCase();
  const transcodableExtensions = ['mkv', 'avi', 'mov', 'wmv', 'flv', 'ts', 'vob', 'mpg', 'mpeg', 'webm'];
  return transcodableExtensions.includes(ext || '');
};

const isDirectlyPlayableFormat = (fileName: string): boolean => {
  const ext = fileName.split('.').pop()?.toLowerCase();
  const directlyPlayableExtensions = ['mp4'];
  return directlyPlayableExtensions.includes(ext || '');
};

export default function HlsPlayerComponent({ infoHash, fileIndex, fileName }: HlsPlayerProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const hlsRef = useRef<Hls | null>(null);
  const [playlistUrl, setPlaylistUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolume] = useState(1);
  const [isMuted, setIsMuted] = useState(false);
  const [isFullScreen, setIsFullScreen] = useState(false);
  const [showControls, setShowControls] = useState(true);
  const [buffered, setBuffered] = useState(0);

  const playerWrapperRef = useRef<HTMLDivElement>(null);
  const progressBarRef = useRef<HTMLDivElement>(null);
  const controlsTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const lastTapTimeRef = useRef<number>(0);
  const tapTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const isDraggingRef = useRef(false);

  const requiresTranscoding = useMemo(() => isTranscodableVideoFormat(fileName), [fileName]);

  // 1. Fetch the playlistUrl from the backend
  useEffect(() => {
    let isMounted = true;
    const fetchPlaylist = async () => {
      setError(null);
      console.log(`[HLS Player] Attempting to fetch playlist for ${infoHash}/${fileIndex}`);
      try {
        const response = await fetch(`${BACKEND_URL}/api/hls/${infoHash}/${fileIndex}`);
        if (!response.ok) {
          throw new Error(`Failed to fetch HLS playlist: ${response.statusText}`);
        }
        const data = await response.json();
        if (data.playlistUrl) {
          if (isMounted) {
            setPlaylistUrl(data.playlistUrl);
            console.log("[HLS Player] Fetched HLS playlist URL:", data.playlistUrl);
          }
        } else {
          throw new Error('Playlist URL not found in response.');
        }
      } catch (err: any) {
        console.error("[HLS Player] Error fetching HLS playlist:", err);
        if (isMounted) setError(err.message || 'Failed to fetch HLS playlist.');
      }
    };
    fetchPlaylist();
    return () => {
      isMounted = false;
    };
  }, [infoHash, fileIndex]);

  // Fetch duration from endpoint if transcoding is required or as a robust fallback
  useEffect(() => {
    let isMounted = true;
    const fetchDurationFromEndpoint = async (attempt = 1) => {
      try {
        console.log(`[HLS Player] Fetching duration from /api/duration/${infoHash}/${fileIndex} (Attempt ${attempt})`);
        const durationResponse = await fetch(`${BACKEND_URL}/api/duration/${infoHash}/${fileIndex}`, {
          method: 'GET',
          headers: { 'Accept': 'application/json' },
        });

        if (!durationResponse.ok) {
          throw new Error(`HTTP ${durationResponse.status}: ${durationResponse.statusText}`);
        }

        const durationData = await durationResponse.json();
        if (durationData?.duration && typeof durationData.duration === 'number' && durationData.duration > 0) {
          console.log(`[HLS Player] Set duration from endpoint: ${durationData.duration} seconds`);
          if (isMounted) setDuration(durationData.duration);
          return true;
        } else {
          throw new Error('Invalid duration data');
        }
      } catch (error) {
        console.error(`[HLS Player] Duration fetch failed (Attempt ${attempt}):`, error);
        if (isMounted && attempt === 1) {
          await new Promise(resolve => setTimeout(resolve, 2000));
          return fetchDurationFromEndpoint(2);
        }
        return false;
      }
    };

    console.log(`[HLS Player] Attempting to fetch duration from backend for HLS stream.`);
    fetchDurationFromEndpoint();

    return () => {
      isMounted = false;
    };
  }, [infoHash, fileIndex, fileName]);

  // 2. Initialize HLS.js and attach ALL video element event listeners here
  useEffect(() => {
    const video = videoRef.current;

    // Define video-specific event handlers here
    const onPlay = () => {
      setIsPlaying(true);
      console.log("[HLS Player] Video 'play' event fired. isPlaying set to true.");
    };
    const onPause = () => {
      setIsPlaying(false);
      console.log("[HLS Player] Video 'pause' event fired. isPlaying set to false.");
    };
    const _handleTimeUpdate = () => { // Renamed for clarity in this scope
      if (videoRef.current) {
        const newTime = videoRef.current.currentTime;
        setCurrentTime(newTime);
        // console.log("[HLS Player] Time updated:", newTime); // Keep this for debugging
      }
    };
    const _handleLoadedMetadata = () => { // Renamed for clarity in this scope
      if (videoRef.current) {
        console.log("[HLS Player] Loaded metadata. Video ready state:", videoRef.current.readyState);
        setVolume(videoRef.current.volume);
        setIsMuted(videoRef.current.muted);
        if (videoRef.current.duration && !isNaN(videoRef.current.duration) && videoRef.current.duration > 0 && duration === 0) {
          console.log(`[HLS Player] Set duration from video metadata: ${videoRef.current.duration} seconds`);
          setDuration(videoRef.current.duration);
        } else if (videoRef.current.duration === Infinity) {
          console.warn("[HLS Player] Video duration is Infinity (likely live stream). Setting duration to 0.");
          setDuration(0);
        }
      }
    };
    const _handleVolumeChange = () => { // Renamed for clarity in this scope
      if (videoRef.current) {
        setVolume(videoRef.current.volume);
        setIsMuted(videoRef.current.muted);
        console.log("[HLS Player] Volume changed to:", videoRef.current.volume, "Muted:", videoRef.current.muted);
      }
    };
    const _handleEnded = () => { // Renamed for clarity in this scope
      setIsPlaying(false);
      setCurrentTime(0);
      if (videoRef.current) {
        videoRef.current.currentTime = 0;
      }
      console.log("[HLS Player] Video ended.");
    };
    const _handleProgress = () => { // Renamed for clarity in this scope
      if (videoRef.current && videoRef.current.buffered.length > 0) {
        const lastBufferedTime = videoRef.current.buffered.end(videoRef.current.buffered.length - 1);
        setBuffered(lastBufferedTime);
      }
    };


    if (video && playlistUrl) {
      console.log("[HLS Player] Initializing HLS.js with playlist URL and attaching video listeners:", playlistUrl);
      if (Hls.isSupported()) {
        const hls = new Hls({ debug: true });

        hls.loadSource(playlistUrl);
        hls.attachMedia(video);
        console.log("[HLS Player] HLS.js instance created and attached to video.");

        hls.on(Hls.Events.MANIFEST_PARSED, function() {
          console.log('[HLS Player] HLS manifest parsed, video ready to play.');
          video.play().then(() => {
            console.log('[HLS Player] Video playback initiated successfully.');
            setIsPlaying(true);
          }).catch(error => {
            console.warn("[HLS Player] Autoplay was prevented:", error);
            setIsPlaying(false);
          });
        });

        hls.on(Hls.Events.ERROR, function(event, data) {
          console.error("[HLS Player] HLS.js Error:", data);
          if (data.fatal) {
            switch(data.type) {
              case Hls.ErrorTypes.NETWORK_ERROR:
                console.error("[HLS Player] Fatal network error, trying to recover:", data);
                hls.startLoad();
                break;
              case Hls.ErrorTypes.MEDIA_ERROR:
                console.error("[HLS Player] Fatal media error, trying to recover:", data);
                hls.recoverMediaError();
                break;
              default:
                console.error("[HLS Player] Fatal HLS error, destroying and recreating HLS instance:", data);
                hls.destroy();
                if (videoRef.current) {
                  hlsRef.current = null;
                  setPlaylistUrl(null); // Trigger re-fetch of playlist if source was the issue
                }
                break;
            }
          } else {
            console.warn("[HLS Player] Non-fatal HLS error:", data);
          }
        });

        hlsRef.current = hls;

        // ATTACH VIDEO ELEMENT LISTENERS HERE
        video.addEventListener('play', onPlay);
        video.addEventListener('pause', onPause);
        video.addEventListener('timeupdate', _handleTimeUpdate);
        video.addEventListener('loadedmetadata', _handleLoadedMetadata);
        video.addEventListener('volumechange', _handleVolumeChange);
        video.addEventListener('ended', _handleEnded);
        video.addEventListener('progress', _handleProgress);

      } else if (video.canPlayType('application/vnd.apple.mpegurl')) {
        // Native HLS support for Safari/iOS
        console.log('[HLS Player] Native HLS support detected.');
        video.src = playlistUrl;
        video.play().then(() => {
          console.log('[HLS Player] Native video playback initiated successfully.');
          setIsPlaying(true);
        }).catch(error => {
          console.warn("[HLS Player] Autoplay was prevented (native HLS):", error);
          setIsPlaying(false);
        });

        // ATTACH VIDEO ELEMENT LISTENERS FOR NATIVE HLS HERE
        video.addEventListener('play', onPlay);
        video.addEventListener('pause', onPause);
        video.addEventListener('timeupdate', _handleTimeUpdate);
        video.addEventListener('loadedmetadata', _handleLoadedMetadata);
        video.addEventListener('volumechange', _handleVolumeChange);
        video.addEventListener('ended', _handleEnded);
        video.addEventListener('progress', _handleProgress);

      } else {
        setError('HLS is not supported by your browser.');
        console.error('[HLS Player] HLS is not supported by your browser.');
      }
    } else {
      console.log("[HLS Player] HLS initialization skipped: videoRef.current or playlistUrl not ready.", { videoReady: !!video, playlistUrlReady: !!playlistUrl });
    }

    return () => {
      console.log("[HLS Player] Cleaning up HLS.js instance and video event listeners.");
      if (hlsRef.current) {
        hlsRef.current.destroy();
        hlsRef.current = null;
      }
      // REMOVE VIDEO ELEMENT LISTENERS HERE
      if (video) { // Ensure video element exists before trying to remove listeners
        video.removeEventListener('play', onPlay);
        video.removeEventListener('pause', onPause);
        video.removeEventListener('timeupdate', _handleTimeUpdate);
        video.removeEventListener('loadedmetadata', _handleLoadedMetadata);
        video.removeEventListener('volumechange', _handleVolumeChange);
        video.removeEventListener('ended', _handleEnded);
        video.removeEventListener('progress', _handleProgress);
      }
    };
  }, [playlistUrl, duration]); // Added duration as dependency for _handleLoadedMetadata

  // Callbacks for controls (these can remain useCallback as their deps are stable)
  const handlePlayPause = useCallback(() => {
    if (videoRef.current) {
      if (videoRef.current.paused) {
        console.log("[HLS Player] Attempting to play video (user interaction).");
        videoRef.current.play().then(() => {
          setIsPlaying(true);
          console.log("[HLS Player] Video played (user interaction).");
        }).catch(error => {
          console.error("[HLS Player] Error attempting to play video (user interaction):", error);
          setIsPlaying(false);
        });
      } else {
        console.log("[HLS Player] Pausing video (user interaction).");
        videoRef.current.pause();
        setIsPlaying(false);
      }
    }
  }, []);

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
      clickX = Math.max(0, Math.min(clickX, rect.width));
      const newTime = (clickX / rect.width) * duration;
      videoRef.current.currentTime = newTime;
      setCurrentTime(newTime);
      console.log("[HLS Player] Seeking to:", newTime);
    }
  }, [duration]);

  const handleMouseDownProgressBar = useCallback((e: React.MouseEvent<HTMLDivElement> | React.TouchEvent<HTMLDivElement>) => {
    const isLeftClick = 'button' in e ? e.button === 0 : true;
    if (isLeftClick && progressBarRef.current && videoRef.current && duration > 0) {
      isDraggingRef.current = true;
      videoRef.current.pause();
      handleSeek(e);
      console.log("[HLS Player] Progress bar mousedown/touchstart.");
    }
  }, [duration, handleSeek]);

  const handleVolumeSliderChange = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    if (videoRef.current) {
      const newVolume = parseFloat(e.target.value);
      videoRef.current.volume = newVolume;
      setVolume(newVolume);
      setIsMuted(newVolume === 0);
    }
  }, []);

  const handleMuteToggle = useCallback(() => {
    if (videoRef.current) {
      videoRef.current.muted = !videoRef.current.muted;
      setIsMuted(videoRef.current.muted);
      console.log("[HLS Player] Mute toggled. Muted:", videoRef.current.muted);
    }
  }, []);

  const handleFullScreenToggle = useCallback(() => {
    if (playerWrapperRef.current) {
      if (!document.fullscreenElement) {
        playerWrapperRef.current.requestFullscreen().catch(err => {
          console.error(`[HLS Player] Error attempting to enable full-screen mode: ${err.message} (${err.name})`);
        });
        console.log("[HLS Player] Entering fullscreen.");
      } else {
        document.exitFullscreen();
        console.log("[HLS Player] Exiting fullscreen.");
      }
    }
  }, []);

  const handleMouseMove = useCallback(() => {
    setShowControls(true);
    if (controlsTimeoutRef.current) {
      clearTimeout(controlsTimeoutRef.current);
    }
    controlsTimeoutRef.current = setTimeout(() => {
      if (videoRef.current && !videoRef.current.paused) {
        setShowControls(false);
      }
    }, 3000);
  }, []);

  const handleMouseLeave = useCallback(() => {
    if (controlsTimeoutRef.current) {
      clearTimeout(controlsTimeoutRef.current);
    }
    if (videoRef.current && !videoRef.current.paused) {
      setShowControls(false);
    }
  }, []);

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
        console.log("[HLS Player] Jumped back 10s.");
        break;
      case 'ArrowRight':
        event.preventDefault();
        videoRef.current.currentTime = Math.min(videoRef.current.duration, videoRef.current.currentTime + 10);
        console.log("[HLS Player] Jumped forward 10s.");
        break;
      case 'ArrowUp':
        event.preventDefault();
        videoRef.current.volume = Math.min(1, videoRef.current.volume + 0.1);
        setVolume(videoRef.current.volume);
        console.log("[HLS Player] Volume up.");
        break;
      case 'ArrowDown':
        event.preventDefault();
        videoRef.current.volume = Math.max(0, videoRef.current.volume - 0.1);
        setVolume(videoRef.current.volume);
        console.log("[HLS Player] Volume down.");
        break;
      case 'KeyF':
        event.preventDefault();
        handleFullScreenToggle();
        break;
    }
  }, [handlePlayPause, handleFullScreenToggle]);

  const handleTouchStart = useCallback((event: React.TouchEvent<HTMLDivElement>) => {
    const now = new Date().getTime();
    const DBL_TAP_THRESHOLD = 300;
    if (lastTapTimeRef.current && (now - lastTapTimeRef.current) < DBL_TAP_THRESHOLD) {
      if (tapTimeoutRef.current) {
        clearTimeout(tapTimeoutRef.current);
        tapTimeoutRef.current = null;
      }
      handleFullScreenToggle();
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

  // Separate useEffect for window/document level listeners (less dependent on videoRef.current being ready immediately)
  useEffect(() => {
    const playerWrapperElement = playerWrapperRef.current;

    const handleWindowMouseMove = (e: MouseEvent) => {
      if (isDraggingRef.current) {
        handleSeek(e);
      }
    };

    const handleWindowMouseUp = () => {
      if (isDraggingRef.current) {
        isDraggingRef.current = false;
        if (videoRef.current && !videoRef.current.paused) { // Check if it was playing before drag
          videoRef.current.play().catch(error => console.error("[HLS Player] Error resuming play after seek:", error));
          console.log("[HLS Player] Resuming play after seek.");
        }
      }
    };

    const handleFullscreenChange = () => {
      setIsFullScreen(!!document.fullscreenElement);
      console.log("[HLS Player] Fullscreen state changed:", !!document.fullscreenElement);
    };
    document.addEventListener('fullscreenchange', handleFullscreenChange);

    if (playerWrapperElement) {
      playerWrapperElement.addEventListener('mousemove', handleMouseMove);
      playerWrapperElement.addEventListener('mouseleave', handleMouseLeave);
      playerWrapperElement.addEventListener('touchstart', handleTouchStart);
    }

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('mousemove', handleWindowMouseMove);
    window.addEventListener('mouseup', handleWindowMouseUp);


    return () => {
      console.log("[HLS Player] Cleaning up window/document level event listeners.");
      document.removeEventListener('fullscreenchange', handleFullscreenChange);

      if (playerWrapperElement) {
        playerWrapperElement.removeEventListener('mousemove', handleMouseMove);
        playerWrapperElement.removeEventListener('mouseleave', handleMouseLeave);
        playerWrapperElement.removeEventListener('touchstart', handleTouchStart);
      }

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
  }, [handleKeyDown, handleMouseMove, handleMouseLeave, handleTouchStart, handleSeek]); // Depend on memoized callbacks

  // Helper for time formatting
  const formatTime = (timeInSeconds: number): string => {
    if (isNaN(timeInSeconds) || timeInSeconds < 0 || !isFinite(timeInSeconds)) return '00:00';
    const minutes = Math.floor(timeInSeconds / 60);
    const seconds = Math.floor(timeInSeconds % 60);
    return `${minutes.toString().padStart(2, '0')}:${seconds.toString().padStart(2, '0')}`;
  };

  if (error) {
    return (
      <div className="flex items-center justify-center h-64 bg-black text-red-500 rounded-lg">
        <p>Error: {error}</p>
      </div>
    );
  }

  if (!playlistUrl) {
    return (
      <div className="flex items-center justify-center h-64 bg-black text-white rounded-lg">
        <p>Loading HLS stream...</p>
      </div>
    );
  }

  return (
    <div
      ref={playerWrapperRef}
      className="relative w-full h-full bg-black flex items-center justify-center rounded-lg overflow-hidden group"
      onDoubleClick={handleFullScreenToggle}
      onTouchStart={handleTouchStart}
    >
      <video
        ref={videoRef}
        className="w-full h-full object-contain"
        autoPlay
        aria-label={`Video player for ${fileName}`}
        onClick={handlePlayPause}
      >
        Your browser does not support the video tag.
      </video>

      <div
        className={`absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 to-transparent p-4 flex items-center justify-between space-x-4
                    transition-opacity duration-300 ${showControls ? 'opacity-100' : 'opacity-0 pointer-events-none'} z-10`}
      >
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
        <div
          ref={progressBarRef}
          className="flex-grow h-2 bg-gray-600 rounded-full cursor-pointer relative overflow-hidden"
          onMouseDown={handleMouseDownProgressBar}
          onTouchStart={handleMouseDownProgressBar}
        >
          <div
            className="absolute top-0 left-0 h-full bg-gray-500 rounded-full"
            style={{ width: `${(buffered / duration) * 100}%` }}
          ></div>
          <div
            className="absolute top-0 left-0 h-full bg-blue-500 rounded-full"
            style={{ width: `${(currentTime / duration) * 100}%` }}
          ></div>
          <div
            className="absolute top-1/2 -translate-y-1/2 h-4 w-4 bg-blue-500 rounded-full -ml-2 z-10"
            style={{ left: `${(currentTime / duration) * 100}%` }}
          ></div>
        </div>
        <span className="text-white text-sm font-mono">{formatTime(duration)}</span>
        <div className="flex items-center space-x-2">
          <button
            onClick={handleMuteToggle}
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
        <button
          onClick={handleFullScreenToggle}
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
      <div
        className={`absolute inset-0 flex items-center justify-center transition-opacity duration-300
                    ${isPlaying ? 'opacity-0 pointer-events-none' : 'opacity-100'} z-0`}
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