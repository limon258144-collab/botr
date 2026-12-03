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
  const clientPool = parseGeminiKeyList(clientApiKey, clientApiKeys);
  const serverPool = getServerEnvGeminiKeys();
  const seen = new Set(clientPool);
  const combined = [...clientPool];
  for (const sk of serverPool) {
    if (!seen.has(sk)) {
      seen.add(sk);
      combined.push(sk);
    }
  }
  return combined;
}

interface KeyCooldownState {
  until: number;
  consecutiveFailures: number;
}

const keyCooldowns = new Map<string, KeyCooldownState>();
const modelCooldowns = new Map<string, number>();
let rrCursor = 0;

function rotateHealthyFirst(keys: string[]): string[] {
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

export function getOrderedKeyPool(keys: string[]): string[] {
  return rotateHealthyFirst(keys);
}

export function getPrioritizedKeyPool(
  clientApiKey?: string | null,
  clientApiKeys?: string[] | null
): string[] {
  const clientKeys = parseGeminiKeyList(clientApiKey, clientApiKeys);
  const serverKeys = getServerEnvGeminiKeys().filter((k) => !clientKeys.includes(k));
  if (clientKeys.length === 0) {
    return rotateHealthyFirst(serverKeys);
  }
  return [...rotateHealthyFirst(clientKeys), ...rotateHealthyFirst(serverKeys)];
}

export function isModelCooledDown(key: string, model: string): boolean {
  const until = modelCooldowns.get(`${key}::${model}`);
  if (!until) return false;
  if (until <= Date.now()) {
    modelCooldowns.delete(`${key}::${model}`);
    return false;
  }
  return true;
}

export function markModelCooldown(
  key: string,
  model: string,
  kind: 'rate_limit' | 'not_found'
): void {
  const ttlMs = kind === 'not_found' ? 10 * 60 * 1000 : 45 * 1000;
  modelCooldowns.set(`${key}::${model}`, Date.now() + ttlMs);
}

export function markKeySuccess(key: string): void {
  keyCooldowns.delete(key);
}

export function clearKeyCooldowns(key: string): void {
  keyCooldowns.delete(key);
  const prefix = `${key}::`;
  for (const k of modelCooldowns.keys()) {
    if (k.startsWith(prefix)) {
      modelCooldowns.delete(k);
    }
  }
}

export function markKeyFailure(
  key: string,
  kind: 'rate_limit' | 'invalid_key' | 'other'
): void {
  if (kind === 'other') return;
  const prev = keyCooldowns.get(key);
  const consecutiveFailures = (prev?.consecutiveFailures ?? 0) + 1;
  const baseMs = kind === 'invalid_key' ? 10 * 60 * 1000 : 45 * 1000;
  const backoffMs = Math.min(10 * 60 * 1000, baseMs * Math.min(4, consecutiveFailures));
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
    lower.includes('access_token_type_unsupported') ||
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
    lower.includes('api key সঠিক নয়') ||
    lower.includes('invalid api key')
  ) {
    return 'invalid_key';
  }
  if (
    status === 429 ||
    lower.includes('429') ||
    lower.includes('কোটা') ||
    lower.includes('লিমিট') ||
    lower.includes('quota') ||
    lower.includes('rate')
  ) {
    return 'rate_limit';
  }
  return 'other';
}
