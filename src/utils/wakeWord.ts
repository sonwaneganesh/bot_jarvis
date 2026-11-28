export const DEFAULT_WAKE_PHRASE = 'hey jarvis';

/**
 * Case-insensitive wake-word detector tolerant of punctuation and extra whitespace.
 */
export function detectWakeWord(
  transcript: string,
  wakePhrase: string = DEFAULT_WAKE_PHRASE
): boolean {
  if (!transcript || !wakePhrase) return false;
  const normalize = (input: string) =>
    input
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();

  const normalizedTranscript = normalize(transcript);
  const normalizedPhrase = normalize(wakePhrase);
  if (!normalizedPhrase) return false;

  return normalizedTranscript.includes(normalizedPhrase);
}

/**
 * Validates and normalizes the Local Pi Bridge endpoint URL.
 * Accepts http(s)://... or relative /api/... paths.
 */
export function validateBridgeUrl(rawUrl: string): {
  valid: boolean;
  normalized?: string;
  error?: string;
} {
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    return { valid: false, error: 'Bridge endpoint URL is required.' };
  }

  const withoutTrailingSlash = trimmed.replace(/\/+$/, '');

  if (withoutTrailingSlash.startsWith('/')) {
    if (withoutTrailingSlash.length < 2) {
      return { valid: false, error: 'Relative endpoint path must be specific (e.g. /api/tools).' };
    }
    return { valid: true, normalized: withoutTrailingSlash };
  }

  try {
    const parsed = new URL(withoutTrailingSlash);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return { valid: false, error: 'Endpoint URL must use http:// or https://.' };
    }
    return { valid: true, normalized: withoutTrailingSlash };
  } catch {
    return {
      valid: false,
      error: 'Enter a valid URL (e.g. http://localhost:8000/api/tools).',
    };
  }
}

/**
 * Extracts a compact host/path label for display in the Top HUD Bar.
 */
export function extractBridgeHostLabel(bridgeUrl: string): string {
  const trimmed = bridgeUrl.trim();
  if (!trimmed) return 'unconfigured';
  if (trimmed.startsWith('/')) {
    return trimmed === '/api/demo-bridge/tools' ? 'demo-bridge' : trimmed;
  }
  try {
    const parsed = new URL(trimmed);
    return parsed.host;
  } catch {
    return trimmed;
  }
}
