export function parseGeminiKeyList(
  ...sources: Array<string | string[] | undefined | null>
): string[] {
  const seen = new Set<string>();
  const keys: string[] = [];

  for (const src of sources) {
    if (!src) continue;
    const chunks = Array.isArray(src) ? src : [src];
    for (const chunk of chunks) {
      if (typeof chunk !== 'string') continue;
      const parts = chunk.split(/[\s,;]+/);
      for (const part of parts) {
        const clean = part.trim();
        if (
          !clean ||
          clean === 'MY_GEMINI_API_KEY' ||
          clean.length < 16 ||
          seen.has(clean)
        ) {
          continue;
        }
        seen.add(clean);
        keys.push(clean);
      }
    }
  }

  return keys;
}

export function looksLikeGeminiKey(key: string): boolean {
  return /^(?:AIza|AQ\.)[0-9A-Za-z._-]{20,}$/.test(key.trim());
}

export function getServerEnvGeminiKeys(): string[] {
  return parseGeminiKeyList(
    process.env.GEMINI_API_KEYS,
    process.env.GEMINI_API_KEY
  );
}

export function resolveKeyPool(
  clientApiKey?: string | null,
  clientApiKeys?: string[] | null
): string[] {
  return parseGeminiKeyList(
    clientApiKey,
    clientApiKeys,
    process.env.GEMINI_API_KEYS,
    process.env.GEMINI_API_KEY
  );
}

interface KeyCooldownState {
  until: number;
  consecutiveFailures: number;
}

const keyCooldowns = new Map<string, KeyCooldownState>();
let rrCursor = 0;

export function getOrderedKeyPool(keys: string[]): string[] {
  if (keys.length <= 1) return [...keys];

  const now = Date.now();
  const start = rrCursor % keys.length;
  rrCursor = (rrCursor + 1) % keys.length;

  const rotated: string[] = [];
  for (let i = 0; i < keys.length; i++) {
    rotated.push(keys[(start + i) % keys.length]);
  }

  const healthy: string[] = [];
  const cooledDown: Array<{ key: string; until: number }> = [];

  for (const key of rotated) {
    const state = keyCooldowns.get(key);
    if (!state || state.until <= now) {
      healthy.push(key);
    } else {
      cooledDown.push({ key, until: state.until });
    }
  }

  cooledDown.sort((a, b) => a.until - b.until);
  return [...healthy, ...cooledDown.map((c) => c.key)];
}

export function markKeySuccess(key: string): void {
  keyCooldowns.delete(key);
}

export function markKeyFailure(
  key: string,
  kind: 'rate_limit' | 'invalid_key' | 'other'
): void {
  if (kind === 'other') return;
  const prev = keyCooldowns.get(key);
  const consecutiveFailures = (prev?.consecutiveFailures ?? 0) + 1;
  const baseMs = kind === 'invalid_key' ? 10 * 60 * 1000 : 65 * 1000;
  const backoffMs = Math.min(15 * 60 * 1000, baseMs * Math.min(4, consecutiveFailures));
  keyCooldowns.set(key, {
    until: Date.now() + backoffMs,
    consecutiveFailures
  });
}

export function classifyKeyError(
  err: unknown
): 'rate_limit' | 'invalid_key' | 'other' {
  const raw = err instanceof Error ? err.message : String(err);
  const lower = raw.toLowerCase();
  const statusMatch = /\b(400|401|403|404|429|500|502|503|504)\b/.exec(raw);
  const status = statusMatch ? Number(statusMatch[1]) : 500;

  if (
    lower.includes('api_key_invalid') ||
    lower.includes('api key not valid') ||
    lower.includes('invalid api key') ||
    lower.includes('api key expired') ||
    status === 401 ||
    (status === 403 && (lower.includes('key') || lower.includes('permission')))
  ) {
    return 'invalid_key';
  }

  if (
    status === 429 ||
    lower.includes('resource_exhausted') ||
    lower.includes('quota') ||
    lower.includes('rate-limit') ||
    lower.includes('exceeded')
  ) {
    return 'rate_limit';
  }

  return 'other';
}

export function classifyStatusFailure(
  status: number,
  errorMsg?: string
): 'rate_limit' | 'invalid_key' | 'other' {
  const lower = (errorMsg || '').toLowerCase();
  if (
    status === 401 ||
    status === 403 ||
    lower.includes('api key') ||
    lower.includes('সঠিক নয়') ||
    lower.includes('invalid')
  ) {
    return 'invalid_key';
  }
  if (
    status === 429 ||
    lower.includes('429') ||
    lower.includes('কোটা') ||
    lower.includes('quota') ||
    lower.includes('rate')
  ) {
    return 'rate_limit';
  }
  return 'other';
}
