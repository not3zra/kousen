// VideoPlayer.tsx
'use client'; // This is a Client Component

import React, { useRef, useState, useEffect, useCallback, useMemo } from 'react';
import { useVideoProgress } from '@/hooks/useVideoProgress';
// Assuming TorrentFile type is defined here or imported
// For this example, I'll define a dummy type if not provided to make it runnable
type TorrentFile = {
  originalIndex: number;
  name: string;
  length: number;
};

interface VideoPlayerProps {
  infoHash: string; // Info hash of the current torrent (used for both video and captions)
  fileIndex: number; // Index of the main video file to stream
  fileName: string; // Name of the main video file
  allTorrentFiles: TorrentFile[]; // All files from the torrent, to find subtitles
}

const BACKEND_URL = process.env.NEXT_PUBLIC_BACKEND_URL || 'http://localhost:3001'; 

// Helper function to determine if a file is a common video format (excluding MP4)
const isTranscodableVideoFormat = (fileName: string): boolean => {
  const ext = fileName.split('.').pop()?.toLowerCase();
  const transcodableExtensions = ['mkv', 'avi', 'mov', 'wmv', 'flv', 'ts', 'vob', 'mpg', 'mpeg', 'webm']; // Added webm, as sometimes it can be problematic too.
  return transcodableExtensions.includes(ext || '');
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
  
  useVideoProgress(videoRef, infoHash, fileIndex);  
  const [isPlaying, setIsPlaying] = useState(false);
  const [isInitialLoading, setIsInitialLoading] = useState(true); // NEW: State for initial loading screen
  const [isBuffering, setIsBuffering] = useState(false); 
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
  const [hasUserExplicitlyDisabledSubtitles, setHasUserExplicitlyDisabledSubtitles] = useState(false);

  const controlsTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const lastTapTimeRef = useRef<number>(0);
  const tapTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const isDraggingRef = useRef(false);
  const loggedShowingSubtitleRef = useRef<number | null>(null);

  // New refs for click/double-click handling
  const lastClickTimeRef = useRef<number>(0);
  const clickTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const doubleActionPreventedPlayPauseRef = useRef<boolean>(false); // Flag to prevent play/pause on double click/tap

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
  const srtSubtitleFiles = useMemo(() => {
    return allTorrentFiles.filter(file => file.name.toLowerCase().endsWith('.srt'));
  }, [allTorrentFiles]);

  const videoPlayerCaptions = useMemo(() => {
    return selectedSubtitleFileIndex !== null && infoHash
      ? [{
          src: `/api/proxy-captions/${infoHash}/${selectedSubtitleFileIndex}`,
          srclang: 'en',
          label: srtSubtitleFiles.find(f => f.originalIndex === selectedSubtitleFileIndex)?.name || 'Subtitle',
        }]
      : [];
  }, [selectedSubtitleFileIndex, infoHash, srtSubtitleFiles]);


  useEffect(() => {
    const fetchResumePoint = async () => {
      try {
        const res = await fetch(`${BACKEND_URL}/api/continue/${infoHash}/${fileIndex}`, {
          credentials: "include",
        });
        const data = await res.json();
        const resumeTime =  data?.[0]?.lastPosition ?? 0;
        if (videoRef.current && typeof resumeTime === "number") {
          videoRef.current.currentTime = resumeTime;
        }
        console.log(`The resume time is: ${ data?.[0]?.lastPosition ?? 0}`)
      } catch (err) {
        console.warn("Failed to fetch resume point", err);
      }
    };

    fetchResumePoint();
  }, [infoHash, fileIndex]);


  // Fetch duration from endpoint ONLY if transcoding is required
  useEffect(() => {
    let isMounted = true;

    const fetchDurationFromEndpoint = async (attempt = 1) => {
      try {
        console.log(`[${new Date().toISOString()}] Fetching duration from /api/duration/${infoHash}/${fileIndex} (Attempt ${attempt})`);
        const durationResponse = await fetch(`${BACKEND_URL}/api/duration/${infoHash}/${fileIndex}`, {
          method: 'GET',
          headers: { 'Accept': 'application/json' },
          credentials: 'include'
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


  // Video event handlers using useCallback for stability
  const handlePlayPause = useCallback(() => {
    if (videoRef.current) {
      console.log(`[DEBUG] handlePlayPause triggered. Before action - isPlaying: ${isPlaying}, video.paused: ${videoRef.current.paused}, video.readyState: ${videoRef.current.readyState}, video.networkState: ${videoRef.current.networkState}`);
      if (videoRef.current.paused) {
        // Removed optimistic setIsPlaying(true) here.
        // Let the 'play' event listener (onPlayEvent) update isPlaying to true ONLY when video actually starts playing.
        videoRef.current.play().then(() => {
          console.log("[DEBUG] video.play() Promise resolved. Video should be playing now.");
          // Check video properties immediately after promise resolves
          if (videoRef.current) {
            console.log(`[DEBUG] After play() resolved - video.paused: ${videoRef.current.paused}, video.readyState: ${videoRef.current.readyState}, video.networkState: ${videoRef.current.networkState}, video.error: ${videoRef.current.error?.message || 'No error'}`);
          }
        }).catch(error => {
          console.error("[DEBUG] Error attempting to play video from handlePlayPause catch block:", error);
          setIsBuffering(false);
          // Also check properties on error
          if (videoRef.current) {
            console.log(`[DEBUG] After play() rejected - video.paused: ${videoRef.current.paused}, video.readyState: ${videoRef.current.readyState}, video.networkState: ${videoRef.current.networkState}, video.error: ${videoRef.current.error?.message || 'No error'}`);
          }
        });
        console.log("[DEBUG] Called video.play(). Waiting for 'play' event to update isPlaying.");
      } else {
        videoRef.current.pause();
        console.log("[DEBUG] Called video.pause(). Waiting for 'pause' event to update isPlaying.");
        // isPlaying will be set to false by onPauseEvent
      }
    }
  }, [isPlaying]); // Keep isPlaying as dependency for logging current state

  const handleTimeUpdate = useCallback(() => {
    if (videoRef.current) {
      setCurrentTime(videoRef.current.currentTime);
    }
  }, []);

  const handleLoadedMetadata = useCallback(() => {
    if (videoRef.current) {
      setVolume(videoRef.current.volume);
      setIsMuted(videoRef.current.muted);
      if (videoRef.current.duration && !isNaN(videoRef.current.duration) && videoRef.current.duration > 0 && duration === 0) {
        console.log(`[${new Date().toISOString()}] Set duration from video metadata: ${videoRef.current.duration} seconds`);
        setDuration(videoRef.current.duration);
      }
      setIsInitialLoading(false); // Set initial loading to false here
    }
  }, [duration]);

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

  const handleFullScreenToggle = useCallback((e?: React.MouseEvent<HTMLButtonElement> | React.TouchEvent<HTMLButtonElement> | MouseEvent | KeyboardEvent | Event) => {
    // Prevent default behavior for keyboard events that might trigger scrolling, or text selection on double click
    if (e && 'preventDefault' in e) { e.preventDefault(); }
    // Removed: if (e && 'stopPropagation' in e) { e.stopPropagation(); } // This was causing issues with double-click/tap

    // Set flag when fullscreen is triggered, indicating a double action
    doubleActionPreventedPlayPauseRef.current = true; 

    if (playerWrapperRef.current) {
      if (!document.fullscreenElement) {
        playerWrapperRef.current.requestFullscreen().catch(err => {
          console.error(`Error attempting to enable full-screen mode: ${err.message} (${err.name})`);
        });
      } else {
        document.exitFullscreen();
      }
    }
    // Reset the flag after a brief moment to allow single clicks to work again
    setTimeout(() => {
      doubleActionPreventedPlayPauseRef.current = false;
    }, 50); 
  }, []);

  // Handle showing/hiding controls on mouse move (desktop)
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

  const handleSubtitleToggle = useCallback(() => {
    setShowSubtitleDropdown(prevState => !prevState);
    if (!showSubtitleDropdown) setCurrentSubtitlePanel('selector');
  }, [showSubtitleDropdown]); 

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
        handleFullScreenToggle(event); // Pass event
        break;
      case 'KeyM': // M for Mute/Unmute
        event.preventDefault();
        handleMuteToggle();
        break;
      case 'KeyC': // C for Captions/Subtitles Toggle
        event.preventDefault();
        // Toggle the subtitle dropdown or the active track directly if no dropdown is needed for single track
        if (srtSubtitleFiles.length > 0) {
          if (selectedSubtitleFileIndex === null) {
            setSelectedSubtitleFileIndex(srtSubtitleFiles[0].originalIndex);
            setHasUserExplicitlyDisabledSubtitles(false);
          } else {
            setSelectedSubtitleFileIndex(null);
            setHasUserExplicitlyDisabledSubtitles(true);
          }
        }
        break;
    }
  }, [handlePlayPause, handleFullScreenToggle, handleMuteToggle, srtSubtitleFiles, selectedSubtitleFileIndex]); // Added new dependencies

  // NEW: handlePlayerClick for single/double click differentiation
  const handlePlayerClick = useCallback(() => {
    const now = new Date().getTime();
    const DBL_ACTION_THRESHOLD = 100; // Threshold for double click/tap

    if (clickTimeoutRef.current) {
      clearTimeout(clickTimeoutRef.current);
      clickTimeoutRef.current = null;
    }

    if (lastClickTimeRef.current && (now - lastClickTimeRef.current) < DBL_ACTION_THRESHOLD) {
      // This is the second click of a double-click sequence
      doubleActionPreventedPlayPauseRef.current = true; // Signal to prevent play/pause
      lastClickTimeRef.current = 0; // Reset for next sequence
      // The onDoubleClick event will fire and handle fullscreen
    } else {
      // This is the first click, or a single click.
      lastClickTimeRef.current = now;
      clickTimeoutRef.current = setTimeout(() => {
        // If after the threshold, doubleActionPreventedPlayPauseRef is still false, it's a single click
        if (!doubleActionPreventedPlayPauseRef.current) {
          handlePlayPause(); // Execute play/pause for single click
        }
        lastClickTimeRef.current = 0; // Reset for next click sequence
        doubleActionPreventedPlayPauseRef.current = false; // Reset the flag
      }, DBL_ACTION_THRESHOLD);
    }
  }, [handlePlayPause]);

  const handleTouchStart = useCallback((event: React.TouchEvent<HTMLDivElement>) => {
    const now = new Date().getTime();
    const DBL_TAP_THRESHOLD = 300; // Same as DBL_ACTION_THRESHOLD

    if (tapTimeoutRef.current) {
      clearTimeout(tapTimeoutRef.current);
      tapTimeoutRef.current = null;
    }

    if (lastTapTimeRef.current && (now - lastTapTimeRef.current) < DBL_TAP_THRESHOLD) {
      // Double tap detected
      event.preventDefault(); // Prevent default browser behavior (e.g., zoom)
      doubleActionPreventedPlayPauseRef.current = true; // Signal to prevent play/pause
      handleFullScreenToggle(event as never); 
      lastTapTimeRef.current = 0; // Reset for next tap
      // Reset the flag after a short delay, similar to double click handling
      setTimeout(() => {
        doubleActionPreventedPlayPauseRef.current = false;
      }, 50); // Small buffer
    } else {
      // First tap or single tap
      lastTapTimeRef.current = now;
      tapTimeoutRef.current = setTimeout(() => {
        lastTapTimeRef.current = 0; // Reset for next tap
        // For touch, a single tap will eventually resolve to a click and be handled by handlePlayerClick
      }, DBL_TAP_THRESHOLD);
    }

    // Common logic for showing controls
    setShowControls(true);
    if (controlsTimeoutRef.current) {
      clearTimeout(controlsTimeoutRef.current);
    }
    controlsTimeoutRef.current = setTimeout(() => {
      if (videoRef.current && !videoRef.current.paused) {
        setShowControls(false);
      }
    }, 3000);
  }, [handleFullScreenToggle]);

  // Event handlers for video element status (buffering, playing etc.)
  const onWaiting = useCallback(() => setIsBuffering(true), []);
  const onPlaying = useCallback(() => setIsBuffering(false), []);
  const onCanPlayThrough = useCallback(() => setIsBuffering(false), []);
  const onLoadStart = useCallback(() => setIsBuffering(true), []);
  const onStalled = useCallback(() => setIsBuffering(true), []);
  const onSuspend = useCallback(() => {
    if (videoRef.current && videoRef.current.paused) {
      setIsBuffering(false);
    }
  }, []);

  // Event listeners for DOM elements
  useEffect(() => {
    const videoElement = videoRef.current;
    const playerWrapperElement = playerWrapperRef.current;

    const onPlayEvent = () => {
      console.log("[DEBUG] Video 'play' event fired. Setting isPlaying to true.");
      setIsPlaying(true);
    }
    const onPauseEvent = () => {
      console.log("[DEBUG] Video 'pause' event fired. Setting isPlaying to false.");
      setIsPlaying(false);
    }

    const handleWindowMouseMove = (e: MouseEvent) => {
      if (isDraggingRef.current) {
        handleSeek(e);
      }
    };

    const handleWindowMouseUp = () => {
      if (isDraggingRef.current) {
        isDraggingRef.current = false;
        if (videoRef.current && !videoRef.current.paused) {
          videoRef.current.play().catch(error => console.error("Error resuming play after seek:", error));
        }
      }
    };

    const handleFullscreenChange = () => {
      setIsFullScreen(!!document.fullscreenElement);
    };

    // New: Monitor video state changes
    const logVideoStateChanges = () => {
      if (videoElement) {
        console.log(`[DEBUG_STATE] Video state changed - readyState: ${videoElement.readyState}, networkState: ${videoElement.networkState}, paused: ${videoElement.paused}, isPlaying state: ${isPlaying}`);
      }
    };

    if (videoElement && playerWrapperElement) {
      // Primary video events
      videoElement.addEventListener('play', onPlayEvent);
      videoElement.addEventListener('pause', onPauseEvent);
      videoElement.addEventListener('timeupdate', handleTimeUpdate);
      videoElement.addEventListener('loadedmetadata', handleLoadedMetadata);
      videoElement.addEventListener('volumechange', handleVolumeChange);
      videoElement.addEventListener('ended', handleEnded);
      videoElement.addEventListener('progress', handleProgress);
      // Buffering events
      videoElement.addEventListener('waiting', onWaiting);
      videoElement.addEventListener('playing', onPlaying);
      videoElement.addEventListener('canplaythrough', onCanPlayThrough);
      videoElement.addEventListener('loadstart', onLoadStart);
      videoElement.addEventListener('stalled', onStalled);
      videoElement.addEventListener('suspend', onSuspend);
      // State change monitoring
      videoElement.addEventListener('loadstart', logVideoStateChanges);
      videoElement.addEventListener('loadedmetadata', logVideoStateChanges);
      videoElement.addEventListener('loadeddata', logVideoStateChanges);
      videoElement.addEventListener('canplay', logVideoStateChanges);
      videoElement.addEventListener('canplaythrough', logVideoStateChanges);
      videoElement.addEventListener('waiting', logVideoStateChanges);
      videoElement.addEventListener('playing', logVideoStateChanges);
      videoElement.addEventListener('pause', logVideoStateChanges);
      videoElement.addEventListener('ended', logVideoStateChanges);
      videoElement.addEventListener('error', logVideoStateChanges); 


      // Document/Window level events
      document.addEventListener('fullscreenchange', handleFullscreenChange);
      window.addEventListener('keydown', handleKeyDown);
      window.addEventListener('mousemove', handleWindowMouseMove);
      window.addEventListener('mouseup', handleWindowMouseUp);

      // Player wrapper events for controls visibility
      playerWrapperElement.addEventListener('mousemove', handleMouseMove);
      playerWrapperElement.addEventListener('mouseleave', handleMouseLeave);

      return () => {
        videoElement.removeEventListener('play', onPlayEvent);
        videoElement.removeEventListener('pause', onPauseEvent);
        videoElement.removeEventListener('timeupdate', handleTimeUpdate);
        videoElement.removeEventListener('loadedmetadata', handleLoadedMetadata);
        videoElement.removeEventListener('volumechange', handleVolumeChange);
        videoElement.removeEventListener('ended', handleEnded);
        videoElement.removeEventListener('progress', handleProgress);
        // Clean up buffering events
        videoElement.removeEventListener('waiting', onWaiting);
        videoElement.removeEventListener('playing', onPlaying);
        videoElement.removeEventListener('canplaythrough', onCanPlayThrough);
        videoElement.removeEventListener('loadstart', onLoadStart);
        videoElement.removeEventListener('stalled', onStalled);
        videoElement.removeEventListener('suspend', onSuspend);
        // Clean up state change monitoring
        videoElement.removeEventListener('loadstart', logVideoStateChanges);
        videoElement.removeEventListener('loadedmetadata', logVideoStateChanges);
        videoElement.removeEventListener('loadeddata', logVideoStateChanges);
        videoElement.removeEventListener('canplay', logVideoStateChanges);
        videoElement.removeEventListener('canplaythrough', logVideoStateChanges);
        videoElement.removeEventListener('waiting', logVideoStateChanges);
        videoElement.removeEventListener('playing', logVideoStateChanges);
        videoElement.removeEventListener('pause', logVideoStateChanges);
        videoElement.removeEventListener('ended', logVideoStateChanges);
        videoElement.removeEventListener('error', logVideoStateChanges);

        document.removeEventListener('fullscreenchange', handleFullscreenChange);
        window.removeEventListener('keydown', handleKeyDown);
        window.removeEventListener('mousemove', handleWindowMouseMove);
        window.removeEventListener('mouseup', handleWindowMouseUp);

        playerWrapperElement.removeEventListener('mousemove', handleMouseMove);
        playerWrapperElement.removeEventListener('mouseleave', handleMouseLeave);

        if (controlsTimeoutRef.current) {
          clearTimeout(controlsTimeoutRef.current);
        }
        if (tapTimeoutRef.current) {
          clearTimeout(tapTimeoutRef.current);
        }
        if (clickTimeoutRef.current) { // Cleanup for click timeout
          clearTimeout(clickTimeoutRef.current);
        }
      };
    }
  }, [handleTimeUpdate, handleLoadedMetadata, handleVolumeChange, handleEnded, handleProgress, handleKeyDown, handleSeek, handleMouseMove, handleMouseLeave, onWaiting, onPlaying, onCanPlayThrough, onLoadStart, onStalled, onSuspend, isPlaying]); // Added isPlaying to dependency array for complete logging context

  // Automatic subtitle selection
  useEffect(() => {
    if (srtSubtitleFiles.length > 0 && selectedSubtitleFileIndex === null && !hasUserExplicitlyDisabledSubtitles) {
      setSelectedSubtitleFileIndex(srtSubtitleFiles[0].originalIndex);
    }
  }, [srtSubtitleFiles, selectedSubtitleFileIndex, hasUserExplicitlyDisabledSubtitles]);

  // Update video source and autoplay
  useEffect(() => {
    if (videoRef.current) {
      videoRef.current.src = streamURL;
      videoRef.current.load();
      // Auto-play on source change, but handle potential browser restrictions
      videoRef.current.play().catch(error => {
        console.warn("Autoplay after source change was prevented:", error);
        setIsPlaying(false);
      });
      setDuration(0);
      setIsInitialLoading(true); // Reset initial loading state when streamURL changes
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
      left: 50%;
      transform: translateX(-50%);
      text-align: center;
      white-space: pre-wrap;
    }
  `;

  return (
    <div
      ref={playerWrapperRef}
      className="relative w-full h-full bg-black flex items-center justify-center rounded-lg overflow-hidden group font-sans"
      onDoubleClick={handleFullScreenToggle}
      onTouchStart={handleTouchStart}
      onMouseMove={handleMouseMove}
      onMouseLeave={handleMouseLeave}
      onClick={handlePlayerClick} 
    >
      <style>{subtitleStyle}</style>
      <video
        ref={videoRef}
        className="w-full h-full object-contain"
        autoPlay
        aria-label={`Video player for ${fileName}`}
        // Removed onClick from here, as the wrapper handles it now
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

      {/* Initial Loading Screen Overlay (NEW) */}
      {isInitialLoading && (
        <div className="absolute inset-0 flex items-center justify-center bg-black/90 backdrop-blur-md z-50"> {/* Higher z-index */}
          <div className="text-white text-xl flex flex-col items-center">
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
          <p className="mt-4">Loading video...</p>
          </div>
        </div>
      )}

      {/* Buffering Indicator Overlay (Only visible when not initially loading) */}
      {!isInitialLoading && isBuffering && (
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
                    transition-opacity duration-300 ${showControls ? 'opacity-100' : 'opacity-0 pointer-events-none'} z-40`}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Play/Pause Button */}
        <button
          onClick={(e) => { e.stopPropagation(); handlePlayPause(); }} 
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
            className="absolute top-1/2 -translate-y-1/2 h-2.5 w-2.5 bg-white rounded-full shadow-md -ml-1.75 z-10 
            transition-all duration-200 ease-in-out 
            group-hover:scale-110 hover:ring-2 hover:ring-white/40"
            style={{ left: `${(currentTime / duration) * 100}%` }}
          />
        </div>

        <span className="text-white text-lg font-sans">{formatTime(duration)}</span>

        <div className="flex items-center space-x-2">
          <button
            onClick={(e) => { e.stopPropagation(); handleMuteToggle(); }} 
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
                    [&::-webkit-slider-thumb]:h-2.5 [&::-webkit-slider-thumb]:w-2.5 
                    [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:bg-white/80
                    [&::-moz-range-thumb]:appearance-none 
                    [&::-moz-moz-range-thumb]:h-2.5 [&::-moz-range-thumb]:w-2.5
                    [&::-moz-range-thumb]:rounded-full [&::-moz-range-thumb]:bg-white/80
                    focus:outline-none"
          aria-label="Volume slider"
        />
      </div>

      </div>
        <div className="relative">
          <button
            onClick={(e) => { e.stopPropagation(); setShowSubtitleDropdown(!showSubtitleDropdown); if (!showSubtitleDropdown) setCurrentSubtitlePanel('selector'); }} 
            className="text-white text-xl p-2 rounded-full hover:bg-gray-700 transition-colors"
            aria-label="Subtitles"
          >
            {/* Conditional rendering for CC icon based on whether subtitles are active */}
            {selectedSubtitleFileIndex !== null ? (
              <svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="lucide lucide-captions-icon lucide-captions"><rect width="18" height="14" x="3" y="5" rx="2" ry="2"/><path d="M7 15h4M15 15h2M7 11h2M13 11h4"/></svg>
            ) : (
              <svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="lucide lucide-captions-off-icon lucide-captions-off"><path d="M10.5 5H19a2 2 0 0 1 2 2v8.5"/><path d="M17 11h-.5"/><path d="M19 19H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2"/><path d="m2 2 20 20"/><path d="M7 11h4"/><path d="M7 15h2.5"/></svg>
            )}
          </button>
         {showSubtitleDropdown && (
            // Reverted positioning: absolute, at the bottom-full of its relative parent, with a margin-bottom
            <div className="absolute bottom-full mb-2 right-0 bg-black/80 rounded-lg shadow-xl p-3 w-48 max-h-64 overflow-y-auto z-20 text-white font-sans text-xl custom-scrollbar">
              <div className="flex justify-around mb-3 border-b border-white/10 pb-2">
                <button
                  onClick={(e) => { e.stopPropagation(); setCurrentSubtitlePanel('selector'); }}
                  className={`px-3 py-1 text-sm rounded-md transition-colors duration-200 font-medium
                    ${currentSubtitlePanel === 'selector' ? 'bg-white/20 text-white' : 'text-gray-300 hover:bg-white/10'}`}
                >
                  Select
                </button>
                <button
                  onClick={(e) => { e.stopPropagation(); setCurrentSubtitlePanel('settings'); }}
                  className={`px-3 py-1 text-sm rounded-md transition-colors duration-200 font-medium
                    ${currentSubtitlePanel === 'settings' ? 'bg-white/20 text-white' : 'text-gray-300 hover:bg-white/10'}`}
                >
                  Settings
                </button>
              </div>
              {currentSubtitlePanel === 'selector' && (
                <>
                  <h4 className="text-white text-sm font-semibold mb-2">Subtitles</h4>
                  {srtSubtitleFiles.length > 0 ? (
                    <>
                      <button
                        onClick={(e) => { e.stopPropagation(); setSelectedSubtitleFileIndex(null); setShowSubtitleDropdown(false); setHasUserExplicitlyDisabledSubtitles(true); }}
                        className={`w-full text-left py-1.5 px-2 text-sm rounded-md transition-colors duration-200 mb-1
                          ${selectedSubtitleFileIndex === null
                            ? 'bg-red-700/70 text-white' // More subtle red for disabled
                            : 'text-gray-200 hover:bg-white/10'
                          }`}
                      >
                        Disable Subtitles
                      </button>
                      {srtSubtitleFiles.map((file) => (
                        <button
                          key={file.originalIndex}
                          onClick={(e) => { e.stopPropagation(); setSelectedSubtitleFileIndex(file.originalIndex); setShowSubtitleDropdown(false); setHasUserExplicitlyDisabledSubtitles(false); }}
                          className={`w-full text-left py-1.5 px-2 text-sm rounded-md transition-colors duration-200 truncate
                            ${file.originalIndex === selectedSubtitleFileIndex
                              ? 'bg-white/15' // Subtle highlight for selected subtitle
                              : 'text-gray-200 hover:bg-white/10'
                            }`}
                        >
                          {file.name}
                        </button>
                      ))}
                    </>
                  ) : (
                    <p className="text-gray-400 text-xs mt-2">No SRT files found.</p>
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
                      onChange={(e) => { e.stopPropagation(); setSubtitleFontSize(parseFloat(e.target.value)); }}
                      className="w-full h-1 bg-white/30 rounded-full appearance-none cursor-pointer [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:h-3 [&::-webkit-slider-thumb]:w-3 [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:bg-white"
                    />
                    <span className="text-gray-400 text-xs">{subtitleFontSize.toFixed(1)} vmin</span>
                  </div>
                  {/* Vertical Position setting removed as requested */}
                </>
              )}
            </div>
          )}
        </div>
        <button
          onClick={(e) => { e.stopPropagation(); handleFullScreenToggle(e); }} 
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
      {/* Large Play/Pause Button in Center (only visible when paused) */}
      <div
        className={`absolute inset-0 flex items-center justify-center transition-opacity duration-300
                     ${!isPlaying ? 'opacity-100' : 'opacity-0'} z-30 pointer-events-none`} 
      >
        <button
          // Removed onClick handler
          className="text-white text-6xl p-4 rounded-full bg-black/40 hover:bg-black/70 transition-colors pointer-events-none" 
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