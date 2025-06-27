// lib/utils.ts

/**
 * Formats bytes into a human-readable string (KB, MB, GB).
 * @param {number} bytes The number of bytes.
 * @param {number} decimals The number of decimal places.
 * @returns {string} The formatted size string.
 */
export function formatBytes(bytes: number, decimals = 2): string {
    if (bytes === 0) return '0 Bytes';
    const k = 1024;
    const dm = decimals < 0 ? 0 : decimals;
    const sizes = ['Bytes', 'KB', 'MB', 'GB', 'TB', 'PB', 'EB', 'ZB', 'YB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(dm)) + ' ' + sizes[i];
}

// Helper function to format time (e.g., 00:00)
  export const formatTime = (timeInSeconds: number): string => {
    if (isNaN(timeInSeconds) || timeInSeconds < 0 || !isFinite(timeInSeconds)) return '00:00';
    const minutes = Math.floor(timeInSeconds / 60);
    const seconds = Math.floor(timeInSeconds % 60);
    return `${minutes.toString().padStart(2, '0')}:${seconds.toString().padStart(2, '0')}`;
  };

/**
 * Helper function to determine if a file is a common video format that can be played
 * either directly by the browser or by transcoding on the backend.
 * This list should align with what your backend's FFmpeg setup can handle for transcoding.
 * This function is duplicated here for clarity, but ideally, it would be in a shared utility file
 * (e.g., `lib/utils.ts`) and imported by both FileSelector and this component.
 * @param fileName The name of the file, including its extension.
 * @returns True if the file is a video format that can be streamed (directly or transcoded), false otherwise.
 */
export function isStreamableVideo(fileName: string): boolean {
  const ext = fileName.split('.').pop()?.toLowerCase();
  
  // Formats natively supported by most browsers (MP4 is generally the most compatible)
  const nativelySupportedExtensions = ["mp4", "webm", "ogg", "m4v"];

  // Formats that can be transcoded by FFmpeg on the backend
  const transcodableExtensions = [
    "mkv", "avi", "mov", "wmv", "flv", "ts", "vob", "mpg", "mpeg",
    "3gp", "divx", "ogv", "rm", "rmvb", "asf", "m2ts", "mts", "f4v"
  ];

  // A file is streamable if it's natively supported OR it's a transcodable format
  return nativelySupportedExtensions.includes(ext || '') || transcodableExtensions.includes(ext || '');
}

export function requiresTranscoding(fileName: string): boolean {
  const nonTranscodableExtensions = ['mp4', 'webm', 'ogg']; // Formats supported natively by most browsers
  const ext = fileName.split('.').pop()?.toLowerCase();

  return !ext || !nonTranscodableExtensions.includes(ext);
}