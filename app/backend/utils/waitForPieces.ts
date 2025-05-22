const logWithTimestamp = (message: string) => {
    console.log(`[${new Date().toISOString()}] ${message}`);
};

export async function waitForPieces(
  bitfield: any,
  pieceCount: number,
  retries = 20,
  delayMs = 10000
): Promise<boolean> {
  for (let attempt = 1; attempt <= retries; attempt++) {
    let missingPieces: number[] = [];
    for (let i = 0; i < pieceCount; i++) {
      if (!bitfield.get(i)) {
        missingPieces.push(i);
      }
    }
    if (missingPieces.length === 0) {
      logWithTimestamp(`All ${pieceCount} pieces available`);
      return true;
    }
    logWithTimestamp(`Waiting for pieces, attempt ${attempt}/${retries}, missing pieces: ${missingPieces.join(', ')}`);
    await new Promise((resolve) => setTimeout(resolve, delayMs));
  }
  logWithTimestamp(`Failed to get ${pieceCount} pieces after ${retries} attempts`);
  return false;
}