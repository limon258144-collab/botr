import { ApiKeyHistoryEntry } from '../types/trading';

export const GEMINI_API_STORAGE_KEY = 'tradelens_gemini_api_key_v1';
export const GEMINI_API_HISTORY_STORAGE_KEY = 'tradelens_gemini_api_key_history_v1';
const MAX_KEY_HISTORY_ITEMS = 12;

export function loadActiveApiKey(): string {
  try {
    return (localStorage.getItem(GEMINI_API_STORAGE_KEY) || '').trim();
  } catch {
    return '';
  }
}

export function saveActiveApiKey(key: string): void {
  try {
    if (key) {
      localStorage.setItem(GEMINI_API_STORAGE_KEY, key);
    } else {
      localStorage.removeItem(GEMINI_API_STORAGE_KEY);
    }
  } catch {
    // Ignore storage errors in private mode
  }
}

export function saveApiKeyHistory(entries: ApiKeyHistoryEntry[]): void {
  try {
    localStorage.setItem(
      GEMINI_API_HISTORY_STORAGE_KEY,
      JSON.stringify(entries.slice(0, MAX_KEY_HISTORY_ITEMS))
    );
  } catch {
    // Ignore storage errors in private mode
  }
}

export function upsertApiKeyHistory(
  entries: ApiKeyHistoryEntry[],
  rawKey: string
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
  saveApiKeyHistory(next);
  return next;
}

export function removeApiKeyFromHistory(
  entries: ApiKeyHistoryEntry[],
  targetKey: string
): ApiKeyHistoryEntry[] {
  const next = entries.filter((item) => item.key !== targetKey);
  saveApiKeyHistory(next);
  return next;
}

export function loadApiKeyHistory(seedActiveKey?: string): ApiKeyHistoryEntry[] {
  let parsed: ApiKeyHistoryEntry[] = [];
  try {
    const raw = localStorage.getItem(GEMINI_API_HISTORY_STORAGE_KEY);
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
    return upsertApiKeyHistory(parsed, active);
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
