/**
 * Optional Web Speech API voice-tracking helper.
 * Compares spoken tokens against normalized script words using a forward-biased sliding window
 * to avoid sudden backward or far-forward jumps.
 */

export interface SpeechRecognitionLike {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort?: () => void;
}

interface SpeechRecognitionResultAlternativeLike {
  transcript: string;
  confidence: number;
}

interface SpeechRecognitionResultLike {
  isFinal: boolean;
  length: number;
  [index: number]: SpeechRecognitionResultAlternativeLike;
}

interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: {
    length: number;
    [index: number]: SpeechRecognitionResultLike;
  };
}

export function getSpeechRecognitionConstructor(): (new () => SpeechRecognitionLike) | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as {
    SpeechRecognition?: new () => SpeechRecognitionLike;
    webkitSpeechRecognition?: new () => SpeechRecognitionLike;
  };
  return w.SpeechRecognition || w.webkitSpeechRecognition || null;
}

export function isSpeechRecognitionSupported(): boolean {
  return getSpeechRecognitionConstructor() !== null;
}

export function tokenizeForMatching(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9'\s]/g, " ")
    .split(/\s+/)
    .filter((w) => w.length > 0);
}

/**
 * Finds the best matching word index within a forward-biased window of the script.
 * Returns null if confidence is too low to avoid erratic jumps.
 */
export function findBestScriptWordIndex(
  scriptWords: string[],
  spokenChunk: string,
  currentWordIndex: number
): number | null {
  if (scriptWords.length === 0) return null;
  const spokenTokens = tokenizeForMatching(spokenChunk).slice(-6);
  if (spokenTokens.length === 0) return null;

  const lookBack = 3;
  const lookAhead = 28;
  const start = Math.max(0, currentWordIndex - lookBack);
  const end = Math.min(scriptWords.length - 1, currentWordIndex + lookAhead);

  let bestScore = 0;
  let bestEndIndex = -1;

  for (let i = start; i <= end; i++) {
    let score = 0;
    const windowSize = Math.min(spokenTokens.length, scriptWords.length - i);
    for (let j = 0; j < windowSize; j++) {
      const target = scriptWords[i + j];
      const spoken = spokenTokens[spokenTokens.length - windowSize + j];
      if (!target || !spoken) continue;
      if (target === spoken) {
        score += 2.2;
      } else if (
        target.length >= 4 &&
        spoken.length >= 4 &&
        (target.startsWith(spoken.slice(0, 4)) || spoken.startsWith(target.slice(0, 4)))
      ) {
        score += 1.0;
      }
    }
    // Slight preference for advancing smoothly forward
    const distance = i + windowSize - currentWordIndex;
    if (distance >= 0 && distance <= 8) score += 0.35;
    if (distance < -2) score -= 0.7;

    if (score > bestScore) {
      bestScore = score;
      bestEndIndex = i + windowSize - 1;
    }
  }

  // Require at least ~1 exact match or 2 partial matches
  if (bestScore < 2.0 || bestEndIndex < 0) return null;
  // Clamp jump per update so scrolling never snaps wildly
  const maxStep = 14;
  if (bestEndIndex > currentWordIndex + maxStep) {
    return currentWordIndex + maxStep;
  }
  if (bestEndIndex < currentWordIndex - 2) {
    return null;
  }
  return Math.min(scriptWords.length - 1, bestEndIndex);
}
