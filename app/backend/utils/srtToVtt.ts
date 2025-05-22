/**
 * Converts an SRT (SubRip Subtitle) string to a WebVTT (.vtt) string.
 * This is a basic conversion and may not handle all edge cases or complex SRT features.
 * @param srtContent The content of the SRT file as a string.
 * @returns The converted content in WebVTT format as a string.
 */
export function srtToVtt(srtContent: string): string {

    let vttContent = 'WEBVTT\n\n';

    const srtBlocks = srtContent.split(/\r?\n\r?\n/);

    srtBlocks.forEach(block => {
        block = block.trim();
        if (!block) {
            return; 
        }

        const lines = block.split(/\r?\n/);

        if (lines.length >= 2) {
            const timestampLine = lines[1]!;
            const textLines = lines.slice(2);

            const vttTimestamp = timestampLine.replace(/,/g, '.');

            vttContent += `${vttTimestamp}\n`;
            vttContent += `${textLines.join('\n')}\n\n`; 
        }
    });

    return vttContent;
}
