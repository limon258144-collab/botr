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

export function formatKeyTail(key?: string | null): string {
  const clean = (key || '').trim();
  if (!clean) return 'NONE';
  return `...${clean.slice(-4)}`;
}

// Strict user-only mode: never read server process.env Gemini keys or fall back to a default key.
export function resolveKeyPool(
  clientApiKey?: string | null,
  clientApiKeys?: string[] | null
): string[] {
  return parseGeminiKeyList(clientApiKey, clientApiKeys);
}

export interface ParsedGeminiError {
  httpStatus: number;
  errorCode: string;
  rawMessage: string;
  formattedError: string;
  isBadKey: boolean;
  isRateLimit: boolean;
  isTimeout: boolean;
}

export function extractGeminiErrorInfo(err: unknown): ParsedGeminiError {
  const raw = err instanceof Error ? err.message : String(err || 'Unknown error');
  const errObj = err && typeof err === 'object' ? (err as Record<string, unknown>) : null;

  let jsonCode: number | null = null;
  let jsonStatus = '';
  let jsonMsg = '';

  const firstBrace = raw.indexOf('{');
  const lastBrace = raw.lastIndexOf('}');
  if (firstBrace !== -1 && lastBrace > firstBrace) {
    try {
      const parsed = JSON.parse(raw.slice(firstBrace, lastBrace + 1)) as {
        error?: { code?: unknown; status?: unknown; message?: unknown };
        code?: unknown;
        status?: unknown;
        message?: unknown;
      };
      const codeVal = Number(parsed?.error?.code ?? parsed?.code);
      if (Number.isFinite(codeVal) && codeVal >= 400 && codeVal <= 599) {
        jsonCode = codeVal;
      }
      const statusVal = parsed?.error?.status ?? parsed?.status;
      if (typeof statusVal === 'string' && statusVal.trim()) {
        jsonStatus = statusVal.trim();
      }
      const msgVal = parsed?.error?.message ?? parsed?.message;
      if (typeof msgVal === 'string' && msgVal.trim()) {
        jsonMsg = msgVal.trim();
      }
    } catch {
      // Non-JSON error body; keep raw string
    }
  }

  const propStatus = Number(errObj?.status ?? errObj?.code);
  const regexMatch = /\b(400|401|403|404|408|429|500|502|503|504)\b/.exec(raw);
  const lower = `${jsonStatus} ${jsonMsg} ${raw}`.toLowerCase();

  const isTimeout =
    (err instanceof Error && /abort|timeout/i.test(`${err.name} ${err.message}`)) ||
    jsonStatus === 'DEADLINE_EXCEEDED' ||
    lower.includes('timeout') ||
    lower.includes('timed out') ||
    lower.includes('deadline exceeded') ||
    lower.includes('aborted');

  let httpStatus = 500;
  if (jsonCode !== null) {
    httpStatus = jsonCode;
  } else if (Number.isFinite(propStatus) && propStatus >= 400 && propStatus <= 599) {
    httpStatus = propStatus;
  } else if (regexMatch) {
    httpStatus = Number(regexMatch[1]);
  } else if (isTimeout) {
    httpStatus = 504;
  }

  const isBadKey =
    jsonStatus === 'UNAUTHENTICATED' ||
    lower.includes('api_key_invalid') ||
    lower.includes('api key not valid') ||
    lower.includes('invalid api key') ||
    lower.includes('api key expired') ||
    httpStatus === 401 ||
    (httpStatus === 403 &&
      (lower.includes('key') ||
        lower.includes('permission') ||
        jsonStatus === 'PERMISSION_DENIED'));

  const isRateLimit =
    httpStatus === 429 ||
    jsonStatus === 'RESOURCE_EXHAUSTED' ||
    lower.includes('resource_exhausted') ||
    lower.includes('quota') ||
    lower.includes('rate limit') ||
    lower.includes('rate-limit') ||
    lower.includes('too many requests');

  let errorCode = jsonStatus;
  if (!errorCode) {
    if (lower.includes('api_key_invalid')) errorCode = 'API_KEY_INVALID';
    else if (isTimeout) errorCode = 'TIMEOUT';
    else if (isRateLimit) errorCode = 'RESOURCE_EXHAUSTED';
    else errorCode = `HTTP_${httpStatus}`;
  }

  let cleanMessage = (jsonMsg || raw)
    .replace(/^ApiError:\s*/i, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (cleanMessage.length > 260) {
    cleanMessage = `${cleanMessage.slice(0, 257)}...`;
  }
  if (!cleanMessage) {
    cleanMessage = 'Unknown Gemini API error';
  }

  const codeLabel =
    errorCode && errorCode !== `HTTP_${httpStatus}`
      ? `HTTP ${httpStatus} / ${errorCode}`
      : `HTTP ${httpStatus}`;

  return {
    httpStatus,
    errorCode,
    rawMessage: cleanMessage,
    formattedError: `[${codeLabel}] ${cleanMessage}`,
    isBadKey,
    isRateLimit,
    isTimeout
  };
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
  kind: 'rate_limit' | 'invalid_key' | 'transient' | 'other'
): void {
  if (kind === 'other' || kind === 'transient') return;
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
): 'rate_limit' | 'invalid_key' | 'transient' | 'other' {
  const info = extractGeminiErrorInfo(err);
  if (info.isBadKey) return 'invalid_key';
  if (info.isRateLimit) return 'rate_limit';
  return classifyStatusFailure(info.httpStatus, info.formattedError);
}

export function classifyStatusFailure(
  status: number,
  errorMsg?: string
): 'rate_limit' | 'invalid_key' | 'transient' | 'other' {
  const lower = (errorMsg || '').toLowerCase();
  if (
    status === 401 ||
    status === 403 ||
    lower.includes('api_key_invalid') ||
    lower.includes('unauthenticated') ||
    lower.includes('permission_denied') ||
    lower.includes('api key not valid') ||
    lower.includes('invalid api key') ||
    lower.includes('api key expired')
  ) {
    return 'invalid_key';
  }
  if (
    status === 429 ||
    lower.includes('resource_exhausted') ||
    lower.includes('quota') ||
    lower.includes('rate limit') ||
    lower.includes('rate-limit') ||
    lower.includes('too many requests')
  ) {
    return 'rate_limit';
  }
  if (
    status === 408 ||
    status === 500 ||
    status === 502 ||
    status === 503 ||
    status === 504 ||
    lower.includes('unavailable') ||
    lower.includes('high demand') ||
    lower.includes('overloaded') ||
    lower.includes('try again later') ||
    lower.includes('deadline_exceeded') ||
    lower.includes('timeout') ||
    lower.includes('timed out') ||
    lower.includes('empty signal') ||
    lower.includes('empty response') ||
    lower.includes('econnreset') ||
    lower.includes('fetch failed')
  ) {
    return 'transient';
  }
  return 'other';
}
