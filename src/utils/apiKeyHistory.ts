import { ApiKeyHistoryEntry } from '../types/trading';

export const GEMINI_API_STORAGE_KEY = 'tradelens_gemini_api_key_v1';
export const GEMINI_API_UPDATED_AT_KEY = 'tradelens_gemini_api_key_updated_at_v1';
export const GEMINI_API_CLEARED_AT_KEY = 'tradelens_gemini_api_key_cleared_at_v1';
export const GEMINI_API_HISTORY_STORAGE_KEY = 'tradelens_gemini_api_key_history_v1';
const MAX_KEY_HISTORY_ITEMS = 12;

export function normalizePasskeyScope(rawPasskey?: string | null): string {
  if (!rawPasskey) return '';
  return rawPasskey
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9_-]/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 64);
}

function clearLegacyGlobalKeySlots(): void {
  try {
    localStorage.removeItem(GEMINI_API_STORAGE_KEY);
    localStorage.removeItem(GEMINI_API_UPDATED_AT_KEY);
    localStorage.removeItem(GEMINI_API_HISTORY_STORAGE_KEY);
  } catch {
    // Ignore storage errors
  }
}

export function loadActiveApiKey(passKey?: string | null): string {
  const scope = normalizePasskeyScope(passKey);
  if (!scope) return '';
  try {
    return (localStorage.getItem(`${GEMINI_API_STORAGE_KEY}::${scope}`) || '').trim();
  } catch {
    return '';
  }
}

export function loadActiveApiKeyUpdatedAt(passKey?: string | null): number {
  const scope = normalizePasskeyScope(passKey);
  if (!scope) return 0;
  try {
    const raw = Number(localStorage.getItem(`${GEMINI_API_UPDATED_AT_KEY}::${scope}`) || '0');
    return Number.isFinite(raw) && raw > 0 ? raw : 0;
  } catch {
    return 0;
  }
}

export function loadActiveApiKeyClearedAt(passKey?: string | null): number {
  const scope = normalizePasskeyScope(passKey);
  if (!scope) return 0;
  try {
    const raw = Number(localStorage.getItem(`${GEMINI_API_CLEARED_AT_KEY}::${scope}`) || '0');
    return Number.isFinite(raw) && raw > 0 ? raw : 0;
  } catch {
    return 0;
  }
}

export function saveActiveApiKeyClearedAt(
  clearedAtMs: number,
  passKey?: string | null
): void {
  const scope = normalizePasskeyScope(passKey);
  if (!scope) return;
  try {
    if (clearedAtMs > 0) {
      localStorage.setItem(`${GEMINI_API_CLEARED_AT_KEY}::${scope}`, String(clearedAtMs));
    } else {
      localStorage.removeItem(`${GEMINI_API_CLEARED_AT_KEY}::${scope}`);
    }
  } catch {
    // Ignore storage errors
  }
}

export function clearScopedApiKeyStorage(
  passKey?: string | null,
  clearedAtMs: number = 0
): void {
  const scope = normalizePasskeyScope(passKey);
  clearLegacyGlobalKeySlots();
  if (!scope) return;
  try {
    localStorage.removeItem(`${GEMINI_API_STORAGE_KEY}::${scope}`);
    localStorage.removeItem(`${GEMINI_API_UPDATED_AT_KEY}::${scope}`);
    localStorage.removeItem(`${GEMINI_API_HISTORY_STORAGE_KEY}::${scope}`);
    if (clearedAtMs > 0) {
      localStorage.setItem(`${GEMINI_API_CLEARED_AT_KEY}::${scope}`, String(clearedAtMs));
    }
  } catch {
    // Ignore storage errors
  }
}

export function saveActiveApiKey(
  key: string,
  updatedAtMs: number = Date.now(),
  passKey?: string | null
): void {
  const scope = normalizePasskeyScope(passKey);
  clearLegacyGlobalKeySlots();
  if (!scope) return;
  try {
    if (key) {
      localStorage.setItem(`${GEMINI_API_STORAGE_KEY}::${scope}`, key);
      localStorage.setItem(`${GEMINI_API_UPDATED_AT_KEY}::${scope}`, String(updatedAtMs));
    } else {
      localStorage.removeItem(`${GEMINI_API_STORAGE_KEY}::${scope}`);
      localStorage.removeItem(`${GEMINI_API_UPDATED_AT_KEY}::${scope}`);
    }
  } catch {
    // Ignore storage errors in private mode
  }
}

export function saveApiKeyHistory(entries: ApiKeyHistoryEntry[], passKey?: string | null): void {
  const scope = normalizePasskeyScope(passKey);
  if (!scope) return;
  try {
    localStorage.setItem(
      `${GEMINI_API_HISTORY_STORAGE_KEY}::${scope}`,
      JSON.stringify(entries.slice(0, MAX_KEY_HISTORY_ITEMS))
    );
  } catch {
    // Ignore storage errors in private mode
  }
}

export function upsertApiKeyHistory(
  entries: ApiKeyHistoryEntry[],
  rawKey: string,
  passKey?: string | null
): ApiKeyHistoryEntry[] {
  const normalized = rawKey.trim();
  if (!normalized) return entries;
  const now = Date.now();
  const existing = entries.find((item) => item.key === normalized);
  const updatedEntry: ApiKeyHistoryEntry = existing
    ? { ...existing, lastUsedAt: now }
    : {
        id: `gk-${now}-${Math.random().toString(36).slice(2, 7)}`,
        key: normalized,
        addedAt: now,
        lastUsedAt: now
      };
  const next = [
    updatedEntry,
    ...entries.filter((item) => item.key !== normalized)
  ].slice(0, MAX_KEY_HISTORY_ITEMS);
  saveApiKeyHistory(next, passKey);
  return next;
}

export function removeApiKeyFromHistory(
  entries: ApiKeyHistoryEntry[],
  targetKey: string,
  passKey?: string | null
): ApiKeyHistoryEntry[] {
  const next = entries.filter((item) => item.key !== targetKey);
  saveApiKeyHistory(next, passKey);
  return next;
}

export function loadApiKeyHistory(
  seedActiveKey?: string,
  passKey?: string | null
): ApiKeyHistoryEntry[] {
  const scope = normalizePasskeyScope(passKey);
  if (!scope) return [];
  let parsed: ApiKeyHistoryEntry[] = [];
  try {
    const raw = localStorage.getItem(`${GEMINI_API_HISTORY_STORAGE_KEY}::${scope}`);
    if (raw) {
      const json = JSON.parse(raw);
      if (Array.isArray(json)) {
        const seen = new Set<string>();
        parsed = json
          .filter((item): item is ApiKeyHistoryEntry => {
            if (!item || typeof item !== 'object') return false;
            const k = typeof item.key === 'string' ? item.key.trim() : '';
            if (k.length < 16 || seen.has(k)) return false;
            seen.add(k);
            return true;
          })
          .map((item) => ({
            id: typeof item.id === 'string' && item.id ? item.id : `gk-${Math.random().toString(36).slice(2, 8)}`,
            key: item.key.trim(),
            addedAt: typeof item.addedAt === 'number' ? item.addedAt : Date.now(),
            lastUsedAt: typeof item.lastUsedAt === 'number' ? item.lastUsedAt : Date.now()
          }))
          .sort((a, b) => b.lastUsedAt - a.lastUsedAt)
          .slice(0, MAX_KEY_HISTORY_ITEMS);
      }
    }
  } catch {
    parsed = [];
  }

  const active = (seedActiveKey || '').trim();
  if (active && active.length >= 16 && !parsed.some((item) => item.key === active)) {
    return upsertApiKeyHistory(parsed, active, scope);
  }
  return parsed;
}

export function maskApiKeyDisplay(rawKey: string): { masked: string; count: number } {
  const parts = rawKey
    .split(/[\s,;]+/)
    .map((k) => k.trim())
    .filter(Boolean);
  const count = parts.length;
  const first = parts[0] || rawKey.trim();
  if (!first) return { masked: '•••', count: 0 };
  const masked =
    first.length > 12
      ? `${first.slice(0, 6)}•••${first.slice(-4)}`
      : `•••${first.slice(-4)}`;
  return { masked, count };
}

export function formatKeyTails(rawKey?: string | null): string {
  const parts = (rawKey || '')
    .split(/[\s,;]+/)
    .map((k) => k.trim())
    .filter(Boolean);
  if (parts.length === 0) return 'NONE';
  return parts.map((k) => `...${k.slice(-4)}`).join(', ');
}

export function formatClientErrorMessage(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err || 'Unknown error');
  let trimmed = raw.trim();
  if (!trimmed) return '[HTTP 500] Unknown error';

  if (/<(?:!doctype|html|head|body)\b/i.test(trimmed)) {
    const statusMatch = /\b(400|401|403|404|405|413|429|500|502|503|504)\b/.exec(trimmed);
    const code = statusMatch ? statusMatch[1] : '500';
    return `[HTTP ${code}] সার্ভার সাময়িকভাবে ব্যস্ত আছে — আবার চেষ্টা করুন।`;
  }

  if (err instanceof Error && err.name === 'AbortError') {
    return '[TIMEOUT] সার্ভার রেসপন্স সময় শেষ হয়েছে — আবার চেষ্টা করুন।';
  }

  if (/^\[(?:HTTP|NETWORK_ERROR|CLIENT_ERROR|TIMEOUT)/i.test(trimmed)) {
    return trimmed.length > 260 ? `${trimmed.slice(0, 257)}...` : trimmed;
  }

  const firstBrace = trimmed.indexOf('{');
  const lastBrace = trimmed.lastIndexOf('}');
  if (firstBrace !== -1 && lastBrace > firstBrace) {
    try {
      const parsed = JSON.parse(trimmed.slice(firstBrace, lastBrace + 1)) as {
        error?: { code?: unknown; status?: unknown; message?: unknown } | string;
        code?: unknown;
        status?: unknown;
        message?: unknown;
      };
      if (typeof parsed?.error === 'string' && parsed.error.trim()) {
        return parsed.error.trim();
      }
      const errObj = typeof parsed?.error === 'object' && parsed.error ? parsed.error : null;
      const code = errObj?.code ?? parsed?.code;
      const status = errObj?.status ?? parsed?.status;
      const msg = errObj?.message ?? parsed?.message;
      if (typeof msg === 'string' && msg.trim()) {
        const label = [code ? `HTTP ${code}` : '', typeof status === 'string' ? status : '']
          .filter(Boolean)
          .join(' / ');
        return label ? `[${label}] ${msg.trim()}` : msg.trim();
      }
    } catch {
      // Keep raw string
    }
  }

  if (err instanceof TypeError || /failed to fetch|networkerror|load failed/i.test(trimmed)) {
    return `[NETWORK_ERROR] ${trimmed}`;
  }
  trimmed = trimmed.replace(/\s+/g, ' ').trim();
  return trimmed.length > 260 ? `${trimmed.slice(0, 257)}...` : trimmed;
}
