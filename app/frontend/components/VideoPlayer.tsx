// VideoPlayer.tsx
'use client'; // This is a Client Component

import React, { useRef, useState, useEffect, useCallback, useMemo } from 'react';
import { TorrentFile } from '@/types/torrent'; // Assuming TorrentFile type is defined here or imported

interface VideoPlayerProps {
  infoHash: string; // Info hash of the current torrent (used for both video and captions)
  fileIndex: number; // Index of the main video file to stream
  fileName: string; // Name of the main video file
  allTorrentFiles: TorrentFile[]; // All files from the torrent, to find subtitles
}

const BACKEND_URL = 'http://localhost:3001'; // Ensure this matches your backend URL

// Helper function to determine if a file is a common video format (excluding MP4)
const isTranscodableVideoFormat = (fileName: string): boolean => {
  const ext = fileName.split('.').pop()?.toLowerCase();
  // These are formats that typically *require* transcoding for broad web browser compatibility
  // and where direct stream might not provide duration easily via HTTP headers or metadata.
  const transcodableExtensions = ['mkv', 'avi', 'mov', 'wmv', 'flv', 'ts', 'vob', 'mpg', 'mpeg', 'webm']; // Added webm, as sometimes it can be problematic too.
  return transcodableExtensions.includes(ext || '');
};

// Helper function to check if it's a generally web-supported format (often playable directly)
const isDirectlyPlayableFormat = (fileName: string): boolean => {
  const ext = fileName.split('.').pop()?.toLowerCase();
  // These formats are generally supported directly by browsers.
  // We exclude HEVC/H.265 here explicitly as many browsers still don't natively support it in MP4 containers.
  // If your backend serves H.265 in MP4 that browsers *can't* play directly,
  // then you'd want to adjust this to treat such MP4s as 'transcodable' for duration fetching.
  const directlyPlayableExtensions = ['mp4']; // Primarily MP4, assuming H.264 within.
  return directlyPlayableExtensions.includes(ext || '');
};

export default function VideoPlayer({
  infoHash,
  fileIndex,
  fileName,
  allTorrentFiles,
}: VideoPlayerProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const progressBarRef = useRef<HTMLDivElement>(null);
  const playerWrapperRef = useRef<HTMLDivElement>(null);
  
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolume] = useState(1);
  const [isMuted, setIsMuted] = useState(false);
  const [isFullScreen, setIsFullScreen] = useState(false);
  const [showControls, setShowControls] = useState(true);
  const [buffered, setBuffered] = useState(0);
  const [selectedSubtitleFileIndex, setSelectedSubtitleFileIndex] = useState<number | null>(null);
  const [showSubtitleDropdown, setShowSubtitleDropdown] = useState<boolean>(false);
  const [currentSubtitlePanel, setCurrentSubtitlePanel] = useState<'selector' | 'settings'>('selector');
  const [subtitleFontSize, setSubtitleFontSize] = useState<number>(3.5);
  const [subtitleVerticalPosition, setSubtitleVerticalPosition] = useState<number>(10);
  const [hasUserExplicitlyDisabledSubtitles, setHasUserExplicitlyDisabledSubtitles] = useState(false);

  const controlsTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const lastTapTimeRef = useRef<number>(0);
  const tapTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const isDraggingRef = useRef(false);
  const loggedShowingSubtitleRef = useRef<number | null>(null);

  // Determine if transcoding is needed for this file
  const requiresTranscoding = useMemo(() => isTranscodableVideoFormat(fileName), [fileName]);

  // Stream URL based on file type
  const streamURL = useMemo(() => {
    if (requiresTranscoding) {
      console.log(`File "${fileName}" requires transcoding, using transcoded MP4 stream.`);
      return `${BACKEND_URL}/api/transcode/${infoHash}/${fileIndex}`;
    }
    console.log(`File "${fileName}" is directly playable, using direct stream.`);
    return `${BACKEND_URL}/api/stream/${infoHash}/${fileIndex}`;
  }, [infoHash, fileIndex, fileName, requiresTranscoding]);

  // Subtitle tracks
  const srtSubtitleFiles = allTorrentFiles.filter(file => file.name.toLowerCase().endsWith('.srt'));
  const videoPlayerCaptions = selectedSubtitleFileIndex !== null && infoHash
    ? [{
        src: `/api/proxy-captions/${infoHash}/${selectedSubtitleFileIndex}?verticalPosition=${subtitleVerticalPosition}`,
        srclang: 'en',
        label: srtSubtitleFiles.find(f => f.originalIndex === selectedSubtitleFileIndex)?.name || 'Subtitle',
      }]
    : [];

  // Fetch duration from endpoint ONLY if transcoding is required
  useEffect(() => {
    let isMounted = true;

    const fetchDurationFromEndpoint = async (attempt = 1) => {
      try {
        console.log(`[${new Date().toISOString()}] Fetching duration from /api/duration/${infoHash}/${fileIndex} (Attempt ${attempt})`);
        const durationResponse = await fetch(`${BACKEND_URL}/api/duration/${infoHash}/${fileIndex}`, {
          method: 'GET',
          headers: { 'Accept': 'application/json' },
        });

        if (!durationResponse.ok) {
          throw new Error(`HTTP ${durationResponse.status}: ${durationResponse.statusText}`);
        }

        const durationData = await durationResponse.json();
        if (durationData?.duration && typeof durationData.duration === 'number' && durationData.duration > 0) {
          console.log(`[${new Date().toISOString()}] Set duration from endpoint: ${durationData.duration} seconds`);
          if (isMounted) setDuration(durationData.duration); // Ensure component is still mounted
          return true;
        } else {
          throw new Error('Invalid duration data');
        }
      } catch (error) {
        console.error(`[${new Date().toISOString()}] Duration fetch failed (Attempt ${attempt}):`, error);
        if (isMounted && attempt === 1) {
          // Retry once after 2 seconds
          await new Promise(resolve => setTimeout(resolve, 2000));
          return fetchDurationFromEndpoint(2);
        }
        return false;
      }
    };

    // Only fetch duration from endpoint if transcoding is required
    if (requiresTranscoding) {
      console.log(`[${new Date().toISOString()}] File "${fileName}" requires transcoding, attempting to fetch duration from backend.`);
      fetchDurationFromEndpoint();
    } else {
      console.log(`[${new Date().toISOString()}] File "${fileName}" is directly playable, relying on video metadata for duration.`);
      // For directly playable formats, we'll wait for loadedmetadata event (handled in handleLoadedMetadata)
    }

    return () => {
      isMounted = false;
    };
  }, [infoHash, fileIndex, fileName, requiresTranscoding]); // Add fileName and requiresTranscoding to dependencies

  // Video event handlers
  const handlePlayPause = useCallback(() => {
    if (videoRef.current) {
      if (videoRef.current.paused) {
        videoRef.current.play().catch(error => {
          console.error("Error attempting to play video:", error);
          setIsPlaying(false);
        });
      } else {
        videoRef.current.pause();
      }
    }
  }, []);

  const handleTimeUpdate = useCallback(() => {
    if (videoRef.current) {
      setCurrentTime(videoRef.current.currentTime);
    }
  }, []);

  const handleLoadedMetadata = useCallback(() => {
    if (videoRef.current) {
      setVolume(videoRef.current.volume);
      setIsMuted(videoRef.current.muted);
      // Always update duration from video metadata if it's a valid value,
      // but only set if our `duration` state is currently 0 (meaning API call didn't set it yet, or wasn't made)
      // This acts as a fallback for transcodable or primary source for directly playable.
      if (videoRef.current.duration && !isNaN(videoRef.current.duration) && videoRef.current.duration > 0 && duration === 0) {
        console.log(`[${new Date().toISOString()}] Set duration from video metadata: ${videoRef.current.duration} seconds`);
        setDuration(videoRef.current.duration);
      }
    }
  }, [duration]); // Add duration as a dependency to ensure we only set it if it's 0

  const handleVolumeChange = useCallback(() => {
    if (videoRef.current) {
      setVolume(videoRef.current.volume);
      setIsMuted(videoRef.current.muted);
    }
  }, []);

  const handleEnded = useCallback(() => {
    setIsPlaying(false);
    setCurrentTime(0);
    if (videoRef.current) {
      videoRef.current.currentTime = 0;
    }
  }, []);

  const handleProgress = useCallback(() => {
    if (videoRef.current && videoRef.current.buffered.length > 0) {
      const lastBufferedTime = videoRef.current.buffered.end(videoRef.current.buffered.length - 1);
      setBuffered(lastBufferedTime);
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
    }
  }, [duration]);

  const handleMouseDownProgressBar = useCallback((e: React.MouseEvent<HTMLDivElement> | React.TouchEvent<HTMLDivElement>) => {
    const isLeftClick = 'button' in e ? e.button === 0 : true;
    if (isLeftClick && progressBarRef.current && videoRef.current && duration > 0) {
      isDraggingRef.current = true;
      videoRef.current.pause();
      handleSeek(e);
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
    }
  }, []);

  const handleFullScreenToggle = useCallback(() => {
    if (playerWrapperRef.current) {
      if (!document.fullscreenElement) {
        playerWrapperRef.current.requestFullscreen().catch(err => {
          console.error(`Error attempting to enable full-screen mode: ${err.message} (${err.name})`);
        });
      } else {
        document.exitFullscreen();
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

  // Event listeners
  useEffect(() => {
    const videoElement = videoRef.current;
    const playerWrapperElement = playerWrapperRef.current;

    const onPlay = () => setIsPlaying(true);
    const onPause = () => setIsPlaying(false);

    const handleWindowMouseMove = (e: MouseEvent) => {
      if (isDraggingRef.current) {
        handleSeek(e);
      }
    };

    const handleWindowMouseUp = () => {
      if (isDraggingRef.current) {
        isDraggingRef.current = false;
        // If it was paused for seeking, play it back if it was playing before
        if (videoRef.current && !videoRef.current.paused) { // Check if it was playing before drag
          videoRef.current.play().catch(error => console.error("Error resuming play after seek:", error));
        }
      }
    };

    if (videoElement && playerWrapperElement) {
      videoElement.addEventListener('play', onPlay);
      videoElement.addEventListener('pause', onPause);
      videoElement.addEventListener('timeupdate', handleTimeUpdate);
      videoElement.addEventListener('loadedmetadata', handleLoadedMetadata);
      videoElement.addEventListener('volumechange', handleVolumeChange);
      videoElement.addEventListener('ended', handleEnded);
      videoElement.addEventListener('progress', handleProgress);

      const handleFullscreenChange = () => {
        setIsFullScreen(!!document.fullscreenElement);
      };
      document.addEventListener('fullscreenchange', handleFullscreenChange);

      playerWrapperElement.addEventListener('mousemove', handleMouseMove);
      playerWrapperElement.addEventListener('mouseleave', handleMouseLeave);

      window.addEventListener('keydown', handleKeyDown);
      // Listen to mousemove and mouseup on window to handle dragging outside player
      window.addEventListener('mousemove', handleWindowMouseMove);
      window.addEventListener('mouseup', handleWindowMouseUp);

      videoElement.play().catch(error => {
        console.warn("Autoplay was prevented:", error);
        setIsPlaying(false);
      });

      return () => {
        videoElement.removeEventListener('play', onPlay);
        videoElement.removeEventListener('pause', onPause);
        videoElement.removeEventListener('timeupdate', handleTimeUpdate);
        videoElement.removeEventListener('loadedmetadata', handleLoadedMetadata);
        videoElement.removeEventListener('volumechange', handleVolumeChange);
        videoElement.removeEventListener('ended', handleEnded);
        videoElement.removeEventListener('progress', handleProgress);

        document.removeEventListener('fullscreenchange', handleFullscreenChange);
        playerWrapperElement.removeEventListener('mousemove', handleMouseMove);
        playerWrapperElement.removeEventListener('mouseleave', handleMouseLeave);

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
    }
  }, [handleTimeUpdate, handleLoadedMetadata, handleVolumeChange, handleEnded, handleProgress, handleKeyDown, handleSeek, handleMouseMove, handleMouseLeave]);

  // Automatic subtitle selection
  useEffect(() => {
    if (srtSubtitleFiles.length > 0 && selectedSubtitleFileIndex === null && !hasUserExplicitlyDisabledSubtitles) {
      setSelectedSubtitleFileIndex(srtSubtitleFiles[0].originalIndex);
    }
  }, [srtSubtitleFiles, selectedSubtitleFileIndex, hasUserExplicitlyDisabledSubtitles]);

  // Update video source
  useEffect(() => {
    if (videoRef.current) {
      videoRef.current.src = streamURL;
      videoRef.current.load();
      videoRef.current.play().catch(error => {
        console.warn("Autoplay after source change was prevented:", error);
        setIsPlaying(false);
      });
      // Reset duration when streamURL changes to ensure duration is re-evaluated
      setDuration(0); 
    }
  }, [streamURL]);

  // Subtitle track management
  useEffect(() => {
    const videoElement = videoRef.current;
    if (!videoElement) return;

    const setTrackModes = () => {
      if (videoElement.textTracks.length === 0) {
        return;
      }

      for (let i = 0; i < videoElement.textTracks.length; i++) {
        videoElement.textTracks[i].mode = 'disabled';
      }

      if (selectedSubtitleFileIndex !== null) {
        const selectedTrack = Array.from(videoElement.textTracks).find(
          track => track.label === (srtSubtitleFiles.find(f => f.originalIndex === selectedSubtitleFileIndex)?.name || 'Subtitle')
        );
        if (selectedTrack) {
          selectedTrack.mode = 'showing';
          if (loggedShowingSubtitleRef.current !== selectedSubtitleFileIndex) {
            console.log(`Subtitle track set to showing: ${selectedTrack.label}`);
            loggedShowingSubtitleRef.current = selectedSubtitleFileIndex;
          }
        } else {
          console.warn(`Selected subtitle track (index: ${selectedSubtitleFileIndex}) not found in video element's textTracks.`);
          loggedShowingSubtitleRef.current = null;
        }
      } else {
        if (loggedShowingSubtitleRef.current !== null) {
          console.log("All subtitle tracks disabled.");
          loggedShowingSubtitleRef.current = null;
        }
      }
    };

    videoElement.addEventListener('loadeddata', setTrackModes);
    videoElement.addEventListener('canplay', setTrackModes);

    if (videoElement.readyState >= 2) {
      setTrackModes();
    }

    return () => {
      videoElement.removeEventListener('loadeddata', setTrackModes);
      videoElement.removeEventListener('canplay', setTrackModes);
    };
  }, [selectedSubtitleFileIndex, srtSubtitleFiles]);

  // Helper for time formatting
  const formatTime = (timeInSeconds: number): string => {
    if (isNaN(timeInSeconds) || timeInSeconds < 0) return '00:00';
    const minutes = Math.floor(timeInSeconds / 60);
    const seconds = Math.floor(timeInSeconds % 60);
    return `${minutes.toString().padStart(2, '0')}:${seconds.toString().padStart(2, '0')}`;
  };

  // Subtitle styling
  const subtitleStyle = `
    video::cue {
      font-size: ${subtitleFontSize}vmin;
      color: white;
      background-color: rgba(0, 0, 0, 0.7);
      padding: 0.2em 0.5em;
      border-radius: 0.2em;
      line-height: 1.2;
      bottom: ${subtitleVerticalPosition}% !important;
      left: 50%;
      transform: translateX(-50%);
      text-align: center;
      white-space: pre-wrap;
    }
  `;

  return (
    <div
      ref={playerWrapperRef}
      className="relative w-full h-full bg-black flex items-center justify-center rounded-lg overflow-hidden group"
      onDoubleClick={handleFullScreenToggle}
      onTouchStart={handleTouchStart}
    >
      <style>{subtitleStyle}</style>
      <video
        ref={videoRef}
        className="w-full h-full object-contain"
        autoPlay
        aria-label={`Video player for ${fileName}`}
        onClick={handlePlayPause}
      >
        <source src={streamURL} type="video/mp4" /> {/* Always serve as MP4, either direct or transcoded */}
        Your browser does not support the video tag.
        {videoPlayerCaptions.map((caption) => (
          <track
            key={caption.src}
            src={caption.src}
            kind="subtitles"
            srcLang={caption.srclang}
            label={caption.label}
          />
        ))}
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
            className="w-24 h-1 bg-gray-600 rounded-full appearance-none cursor-pointer [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:h-3 [&::-webkit-slider-thumb]:w-3 [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:bg-blue-500 [&::-moz-range-thumb]:h-3 [&::-moz-range-thumb]:w-3 [&::-moz-range-thumb]:rounded-full [&::-moz-range-thumb]:bg-blue-500"
            aria-label="Volume slider"
          />
        </div>
        <div className="relative">
          <button
            onClick={() => {
              setShowSubtitleDropdown(!showSubtitleDropdown);
              if (!showSubtitleDropdown) setCurrentSubtitlePanel('selector');
            }}
            className="text-white text-xl p-2 rounded-full hover:bg-gray-700 transition-colors"
            aria-label="Subtitles"
          >
            <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor" className="w-6 h-6">
              <path strokeLinecap="round" strokeLinejoin="round" d="M2.25 12.75V12A2.25 2.25 0 0 1 4.5 9.75h15A2.25 2.25 0 0 1 21.75 12v.75m-4.5-7.5l-2.25 2.25m0 0l-2.25-2.25M12 18.75l-2.25 2.25m0 0l-2.25-2.25" />
            </svg>
          </button>
          {showSubtitleDropdown && (
            <div className="absolute bottom-full mb-2 right-0 bg-gray-900/90 rounded-lg shadow-lg p-2 w-48 max-h-64 overflow-y-auto z-20">
              <div className="flex justify-around mb-2 border-b border-gray-700 pb-2">
                <button
                  onClick={() => setCurrentSubtitlePanel('selector')}
                  className={`px-3 py-1 text-sm rounded-md transition-colors duration-200 ${currentSubtitlePanel === 'selector' ? 'bg-blue-600 text-white' : 'text-gray-300 hover:bg-gray-700'}`}
                >
                  Select
                </button>
                <button
                  onClick={() => setCurrentSubtitlePanel('settings')}
                  className={`px-3 py-1 text-sm rounded-md transition-colors duration-200 ${currentSubtitlePanel === 'settings' ? 'bg-blue-600 text-white' : 'text-gray-300 hover:bg-gray-700'}`}
                >
                  Settings
                </button>
              </div>
              {currentSubtitlePanel === 'selector' && (
                <>
                  <h4 className="text-white text-sm font-semibold mb-2">Subtitles</h4>
                  {srtSubtitleFiles.length > 0 ? (
                    <>
                      {srtSubtitleFiles.map((file) => (
                        <button
                          key={file.originalIndex}
                          onClick={() => {
                            setSelectedSubtitleFileIndex(file.originalIndex);
                            setShowSubtitleDropdown(false);
                            setHasUserExplicitlyDisabledSubtitles(false);
                          }}
                          className={`w-full text-left py-1.5 px-2 text-sm rounded-md transition-colors duration-200
                            ${file.originalIndex === selectedSubtitleFileIndex
                              ? 'bg-blue-600 text-white'
                              : 'text-gray-200 hover:bg-gray-700'
                            }`}
                        >
                          {file.name}
                        </button>
                      ))}
                      <button
                        onClick={() => {
                          setSelectedSubtitleFileIndex(null);
                          setShowSubtitleDropdown(false);
                          setHasUserExplicitlyDisabledSubtitles(true);
                        }}
                        className={`w-full text-left py-1.5 px-2 text-sm rounded-md transition-colors duration-200 mt-1
                          ${selectedSubtitleFileIndex === null
                            ? 'bg-red-600 text-white'
                            : 'text-gray-200 hover:bg-gray-700'
                          }`}
                      >
                        Disable Subtitles
                      </button>
                    </>
                  ) : (
                    <p className="text-gray-400 text-sm">No SRT files found.</p>
                  )}
                </>
              )}
              {currentSubtitlePanel === 'settings' && (
                <>
                  <h4 className="text-white text-sm font-semibold mb-2">Subtitle Settings</h4>
                  <div className="mb-3">
                    <label htmlFor="fontSize" className="block text-gray-300 text-xs mb-1">Font Size:</label>
                    <input
                      type="range"
                      id="fontSize"
                      min="1"
                      max="10"
                      step="0.1"
                      value={subtitleFontSize}
                      onChange={(e) => setSubtitleFontSize(parseFloat(e.target.value))}
                      className="w-full h-1 bg-gray-600 rounded-full appearance-none cursor-pointer [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:h-3 [&::-webkit-slider-thumb]:w-3 [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:bg-blue-500"
                    />
                    <span className="text-gray-400 text-xs">{subtitleFontSize.toFixed(1)} vmin</span>
                  </div>
                  <div>
                    <label htmlFor="verticalPos" className="block text-gray-300 text-xs mb-1">Vertical Position:</label>
                    <input
                      type="range"
                      id="verticalPos"
                      min="0"
                      max="100"
                      step="1"
                      value={subtitleVerticalPosition}
                      onChange={(e) => setSubtitleVerticalPosition(parseFloat(e.target.value))}
                      className="w-full h-1 bg-gray-600 rounded-full appearance-none cursor-pointer [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:h-3 [&::-webkit-slider-thumb]:w-3 [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:bg-blue-500"
                    />
                    <span className="text-gray-400 text-xs">{subtitleVerticalPosition}% from bottom</span>
                  </div>
                </>
              )}
            </div>
          )}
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