// components/VideoPlayer.tsx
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
  // Add or remove formats as needed for what FFmpeg can handle and you want to transcode
  const transcodableExtensions = ['mkv', 'avi', 'mov', 'wmv', 'flv', 'ts', 'vob', 'mpg', 'mpeg'];
  return ext !== 'mp4' && transcodableExtensions.includes(ext || '');
};

export default function VideoPlayer({
  infoHash,
  fileIndex,
  fileName, // The name of the currently selected file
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

  // For auto-hide functionality
  const [showControls, setShowControls] = useState(true); 
  const controlsTimeoutRef = useRef<NodeJS.Timeout | null>(null);

  // For double-tap detection
  const lastTapTimeRef = useRef<number>(0);
  const tapTimeoutRef = useRef<NodeJS.Timeout | null>(null);

  // For draggable progress bar
  const isDraggingRef = useRef(false);
  // For buffered progress indicator
  const [buffered, setBuffered] = useState(0);

  // Subtitle states
  const [selectedSubtitleFileIndex, setSelectedSubtitleFileIndex] = useState<number | null>(null);
  const [showSubtitleDropdown, setShowSubtitleDropdown] = useState<boolean>(false);
  const [currentSubtitlePanel, setCurrentSubtitlePanel] = useState<'selector' | 'settings'>('selector');

  const [subtitleFontSize, setSubtitleFontSize] = useState<number>(3.5); // Default font size in vmin
  const [subtitleVerticalPosition, setSubtitleVerticalPosition] = useState<number>(10); // Default position from bottom in percentage

  // Ref to track if the "showing subtitle" message has already been logged for the current selection
  const loggedShowingSubtitleRef = useRef<number | null>(null);

  // State to prevent re-selecting 0th index after user explicitly disables subtitles
  const [hasUserExplicitlyDisabledSubtitles, setHasUserExplicitlyDisabledSubtitles] = useState(false);

  // Determine the stream URL based on file type and transcoding logic
  const streamURL = useMemo(() => {
    // Check if the current file is an MP4 (case-insensitive)
    const isMp4 = fileName.toLowerCase().endsWith('.mp4');

    // If it's not MP4 but is a transcodable video format, use the transcode route
    if (!isMp4 && isTranscodableVideoFormat(fileName)) {
      console.log(`File "${fileName}" is not MP4, using transcoded MP4 stream.`);
      return `${BACKEND_URL}/api/transcode/${infoHash}/${fileIndex}`;
    }
    
    // Otherwise, use the direct stream
    console.log(`File "${fileName}" is MP4 or not a recognized transcodable format, using direct stream.`);
    return `${BACKEND_URL}/api/stream/${infoHash}/${fileIndex}`;
  }, [infoHash, fileIndex, fileName]); // Re-evaluate when infoHash, fileIndex, or fileName changes


  // Filter SRT files from allTorrentFiles
  const srtSubtitleFiles = allTorrentFiles.filter(file => file.name.toLowerCase().endsWith('.srt'));

  // Prepare captions array for the <video> element
  const videoPlayerCaptions = selectedSubtitleFileIndex !== null && infoHash
    ? [{
        // Pass subtitleVerticalPosition as a query parameter to the captions proxy
        src: `/api/proxy-captions/${infoHash}/${selectedSubtitleFileIndex}?verticalPosition=${subtitleVerticalPosition}`,
        srclang: 'en', // You might infer language from file name (e.g., 'movie.en.srt') or offer a selection
        label: srtSubtitleFiles.find(f => f.originalIndex === selectedSubtitleFileIndex)?.name || 'Subtitle',
        // Do NOT set default here. We manage mode via JS in useEffect.
    }]
    : [];


  // --- Video Event Handlers ---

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
      setDuration(videoRef.current.duration);
      setVolume(videoRef.current.volume);
      setIsMuted(videoRef.current.muted);
    }
  }, []);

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

  // --- Buffered Progress Handler ---
  const handleProgress = useCallback(() => {
    if (videoRef.current && videoRef.current.buffered.length > 0) {
      const lastBufferedTime = videoRef.current.buffered.end(videoRef.current.buffered.length - 1);
      setBuffered(lastBufferedTime);
    }
  }, []);

  // --- Seek Handler (used by drag and keyboard) ---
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

  // --- Draggable Progress Bar Handlers ---
  const handleMouseDownProgressBar = useCallback((e: React.MouseEvent<HTMLDivElement> | React.TouchEvent<HTMLDivElement>) => {
    const isLeftClick = 'button' in e ? e.button === 0 : true;

    if (isLeftClick && progressBarRef.current && videoRef.current && duration > 0) { 
      isDraggingRef.current = true;
      videoRef.current.pause(); 
      handleSeek(e); 
    }
  }, [duration, handleSeek]); 

  // --- Volume Controls ---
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

  // --- Fullscreen Toggle ---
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

  // --- Controls Visibility (Mouse movement) ---
  const handleMouseMove = useCallback(() => {
    setShowControls(true);
    if (controlsTimeoutRef.current) {
      clearTimeout(controlsTimeoutRef.current);
    }
    controlsTimeoutRef.current = setTimeout(() => {
      // Only hide controls if video is currently playing and not paused
      if (videoRef.current && !videoRef.current.paused) {
        setShowControls(false);
      }
    }, 3000); // Hide controls after 3 seconds of inactivity
  }, []); 

  const handleMouseLeave = useCallback(() => {
    if (controlsTimeoutRef.current) {
      clearTimeout(controlsTimeoutRef.current);
    }
    // Hide controls immediately on mouse leave if video is playing
    if (videoRef.current && !videoRef.current.paused) {
      setShowControls(false);
    }
  }, []); 

  // --- Keyboard Controls ---
  const handleKeyDown = useCallback((event: KeyboardEvent) => {
    if (!videoRef.current) return;

    // Ensure controls are visible on keyboard interaction
    setShowControls(true);
    if (controlsTimeoutRef.current) {
        clearTimeout(controlsTimeoutRef.current);
        controlsTimeoutRef.current = null; // Clear existing timeout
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
      default:
        break;
    }
  }, [handlePlayPause, handleFullScreenToggle]);

  // --- Double Tap for Fullscreen (Touch Events) ---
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
    // Show controls on any touch interaction
    setShowControls(true); // Ensure controls are visible on touch
    if (controlsTimeoutRef.current) { // Reset controls auto-hide timeout
        clearTimeout(controlsTimeoutRef.current);
        controlsTimeoutRef.current = null;
    }
    controlsTimeoutRef.current = setTimeout(() => {
        if (videoRef.current && !videoRef.current.paused) {
            setShowControls(false);
        }
    }, 3000);
  }, [handleFullScreenToggle]);

  // --- UseEffect for Event Listeners ---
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

      // Attach mouse movement listeners to the player wrapper
      playerWrapperElement.addEventListener('mousemove', handleMouseMove);
      playerWrapperElement.addEventListener('mouseleave', handleMouseLeave);

      window.addEventListener('keydown', handleKeyDown);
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
  }, [
    handleTimeUpdate, handleLoadedMetadata, handleVolumeChange, handleEnded, 
    handleProgress, handleKeyDown, handleSeek, // Existing dependencies
    handleMouseMove, handleMouseLeave // Dependencies for auto-hide
  ]);

  // Effect for automatic subtitle selection on component mount or allTorrentFiles change
  // This now only runs if the user hasn't explicitly disabled subtitles
  useEffect(() => {
    if (srtSubtitleFiles.length > 0 && selectedSubtitleFileIndex === null && !hasUserExplicitlyDisabledSubtitles) {
      // Automatically select the first SRT file found if none is selected yet
      setSelectedSubtitleFileIndex(srtSubtitleFiles[0].originalIndex);
    }
  }, [srtSubtitleFiles, selectedSubtitleFileIndex, hasUserExplicitlyDisabledSubtitles]); // Add new state to dependencies

  // Update video source when streamURL changes (due to transcode toggle or file change)
  useEffect(() => {
    if (videoRef.current) {
      videoRef.current.src = streamURL;
      videoRef.current.load(); // Load the new source
      videoRef.current.play().catch(error => {
        console.warn("Autoplay after source change was prevented:", error);
        setIsPlaying(false);
      });
    }
  }, [streamURL]);


  // --- Subtitle Management Effect (for native tracks) ---
  useEffect(() => {
    const videoElement = videoRef.current;
    if (!videoElement) return;

    const setTrackModes = () => {
      // Ensure textTracks are available
      if (videoElement.textTracks.length === 0) {
        return;
      }

      // Disable all tracks first
      for (let i = 0; i < videoElement.textTracks.length; i++) {
        videoElement.textTracks[i].mode = 'disabled';
      }

      // If a subtitle is selected, enable it
      if (selectedSubtitleFileIndex !== null) {
        const selectedTrack = Array.from(videoElement.textTracks).find(
          track => track.label === (srtSubtitleFiles.find(f => f.originalIndex === selectedSubtitleFileIndex)?.name || 'Subtitle')
        );
        if (selectedTrack) {
          selectedTrack.mode = 'showing';
          // Log only if this specific track wasn't logged as showing before
          if (loggedShowingSubtitleRef.current !== selectedSubtitleFileIndex) {
            console.log(`Subtitle track set to showing: ${selectedTrack.label}`);
            loggedShowingSubtitleRef.current = selectedSubtitleFileIndex;
          }
        } else {
          console.warn(`Selected subtitle track (index: ${selectedSubtitleFileIndex}) not found in video element's textTracks.`);
          loggedShowingSubtitleRef.current = null; // Reset log ref if not found
        }
      } else {
        // If selectedSubtitleFileIndex is null (disable subtitles)
        // Log only if a track was previously showing or if it's the first time disabling
        if (loggedShowingSubtitleRef.current !== null) {
          console.log("All subtitle tracks disabled.");
          loggedShowingSubtitleRef.current = null; // Reset log ref
        }
      }
    };

    // Attach listener to loadeddata or canplay to ensure tracks are available
    // and call setTrackModes immediately if video is already loaded
    videoElement.addEventListener('loadeddata', setTrackModes);
    videoElement.addEventListener('canplay', setTrackModes); // Fallback

    // Initial call in case tracks are already loaded when component mounts
    if (videoElement.readyState >= 2) { // HTMLMediaElement.HAVE_CURRENT_DATA
      setTrackModes();
    }

    return () => {
      videoElement.removeEventListener('loadeddata', setTrackModes);
      videoElement.removeEventListener('canplay', setTrackModes);
    };
  }, [selectedSubtitleFileIndex, srtSubtitleFiles]); // Re-run when selected subtitle changes or file list changes


  // --- Helper for Time Formatting ---
  const formatTime = (timeInSeconds: number): string => {
    if (isNaN(timeInSeconds) || timeInSeconds < 0) return '00:00'; 
    const minutes = Math.floor(timeInSeconds / 60);
    const seconds = Math.floor(timeInSeconds % 60);
    return `${minutes.toString().padStart(2, '0')}:${seconds.toString().padStart(2, '0')}`;
  };

  // --- Dynamic Subtitle Styling (for native ::cue) ---
  // This CSS will now be less effective for vertical positioning if VTT has 'line' property
  const subtitleStyle = `
    video::cue {
      font-size: ${subtitleFontSize}vmin; /* Use vmin for responsive sizing */
      color: white;
      background-color: rgba(0, 0, 0, 0.7);
      padding: 0.2em 0.5em;
      border-radius: 0.2em;
      line-height: 1.2;
      /* The 'bottom' property here might be overridden by 'line' in VTT */
      /* Keeping it for fallback or if VTT doesn't specify line */
      bottom: ${subtitleVerticalPosition}% !important; /* Re-added !important */
      left: 50%; /* Center horizontally */
      transform: translateX(-50%); /* Adjust for horizontal centering */
      text-align: center; 
      white-space: pre-wrap; /* Preserve whitespace and allow wrapping */
    }
  `;


  return (
    <div
      ref={playerWrapperRef} 
      className="relative w-full h-full bg-black flex items-center justify-center rounded-lg overflow-hidden group"
      onDoubleClick={handleFullScreenToggle}
      onTouchStart={handleTouchStart}
    >
      {/* Inject dynamic subtitle styles */}
      <style>{subtitleStyle}</style>

      <video
        ref={videoRef}
        className="w-full h-full object-contain"
        autoPlay 
        aria-label={`Video player for ${fileName}`}
        onClick={handlePlayPause} // Re-added onClick for video element
      >
        <source src={streamURL} type="video/mp4" /> 
        Your browser does not support the video tag.

        {/* Captions/Subtitles Tracks (Re-added) */}
        {videoPlayerCaptions.map((caption) => (
          <track
            key={caption.src} // Use src as key, it's unique per subtitle file
            src={caption.src}
            kind="subtitles"
            srcLang={caption.srclang}
            label={caption.label}
            // Do NOT set default here. We manage mode via JS in useEffect.
          />
        ))}
      </video>

      {/* Custom Controls Overlay */}
      <div
        className={`absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 to-transparent p-4 flex items-center justify-between space-x-4
                    transition-opacity duration-300 ${showControls ? 'opacity-100' : 'opacity-0 pointer-events-none'} z-10`} 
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

        {/* Current Time */}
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
          {/* Played progress */}
          <div
            className="absolute top-0 left-0 h-full bg-blue-500 rounded-full" 
            style={{ width: `${(currentTime / duration) * 100}%` }}
          ></div>
          {/* Playhead */}
          <div
            className="absolute top-1/2 -translate-y-1/2 h-4 w-4 bg-blue-500 rounded-full -ml-2 z-10"
            style={{ left: `${(currentTime / duration) * 100}%` }}
          ></div>
        </div>

        {/* Duration */}
        <span className="text-white text-sm font-mono">{formatTime(duration)}</span>

        {/* Volume Controls */}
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

        {/* Subtitle Selector & Settings Dropdown */}
        <div className="relative">
          <button
            onClick={() => {
              setShowSubtitleDropdown(!showSubtitleDropdown);
              // Reset to selector panel when opening dropdown
              if (!showSubtitleDropdown) setCurrentSubtitlePanel('selector');
            }} 
            className="text-white text-xl p-2 rounded-full hover:bg-gray-700 transition-colors"
            aria-label="Subtitles"
          >
            {/* Subtitle icon (e.g., a speech bubble or 'CC') */}
            <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor" className="w-6 h-6">
              <path strokeLinecap="round" strokeLinejoin="round" d="M2.25 12.75V12A2.25 2.25 0 0 1 4.5 9.75h15A2.25 2.25 0 0 1 21.75 12v.75m-4.5-7.5l-2.25 2.25m0 0l-2.25-2.25M12 18.75l-2.25 2.25m0 0l-2.25-2.25" />
            </svg>
          </button>
          {showSubtitleDropdown && (
            <div className="absolute bottom-full mb-2 right-0 bg-gray-900/90 rounded-lg shadow-lg p-2 w-48 max-h-64 overflow-y-auto z-20">
              {/* Tabs/Buttons to switch between panels */}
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
                            setShowSubtitleDropdown(false); // Close dropdown after selection
                            setHasUserExplicitlyDisabledSubtitles(false); // User selected a subtitle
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
                      {/* Option to disable subtitles */}
                      <button
                        onClick={() => {
                          setSelectedSubtitleFileIndex(null); // Disable subtitles
                          setShowSubtitleDropdown(false); // Close dropdown
                          setHasUserExplicitlyDisabledSubtitles(true); // User explicitly disabled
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

        {/* Fullscreen Button */}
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

      {/* Central Play/Pause icon (only visible when paused) */}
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
