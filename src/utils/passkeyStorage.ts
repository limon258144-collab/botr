import {
  ActiveSession,
  AdminSettings,
  PassKeyRecord,
  PassKeyStatus,
  TradeExecutionRecord
} from '../types/trading';

const KEYS_STORAGE_KEY = 'tradelens_passkeys_v1';
const SESSION_STORAGE_KEY = 'tradelens_session_v1';
const ADMIN_SETTINGS_KEY = 'tradelens_admin_settings_v1';
const TRADES_STORAGE_KEY = 'tradelens_trades_v1';
const PASSKEYS_RESET_EPOCH_KEY = 'tradelens_passkeys_reset_epoch_v2';
const DEVICE_ID_STORAGE_KEY = 'tradelens_device_id_v1';
const USED_KEYS_STORAGE_KEY = 'tradelens_used_keys_v1';

export const CURRENT_PASSKEY_EPOCH = 2;
export const PASSKEY_RESET_CUTOFF_MS = 1797351450000;

export interface DurationPreset {
  id: string;
  labelBn: string;
  labelEn: string;
  ms: number;
}

export const DURATION_PRESETS: DurationPreset[] = [
  { id: '5m', labelBn: '৫ মিনিট', labelEn: '5 Minutes', ms: 5 * 60 * 1000 },
  { id: '1h', labelBn: '১ ঘণ্টা', labelEn: '1 Hour', ms: 60 * 60 * 1000 },
  { id: '1d', labelBn: '১ দিন', labelEn: '1 Day', ms: 24 * 60 * 60 * 1000 },
  { id: '3d', labelBn: '৩ দিন', labelEn: '3 Days', ms: 3 * 24 * 60 * 60 * 1000 },
  { id: '7d', labelBn: '৭ দিন', labelEn: '7 Days', ms: 7 * 24 * 60 * 60 * 1000 },
  { id: '30d', labelBn: '৩০ দিন', labelEn: '30 Days', ms: 30 * 24 * 60 * 60 * 1000 }
];

function seedInitialPassKeys(): PassKeyRecord[] {
  const empty: PassKeyRecord[] = [];
  try {
    localStorage.setItem(KEYS_STORAGE_KEY, JSON.stringify(empty));
    localStorage.setItem(PASSKEYS_RESET_EPOCH_KEY, String(CURRENT_PASSKEY_EPOCH));
  } catch {
    // Ignore storage quota errors
  }
  return empty;
}

export function loadPassKeys(): PassKeyRecord[] {
  try {
    const resetEpoch = localStorage.getItem(PASSKEYS_RESET_EPOCH_KEY);
    const raw = localStorage.getItem(KEYS_STORAGE_KEY);
    if (!raw) {
      if (resetEpoch !== String(CURRENT_PASSKEY_EPOCH)) {
        localStorage.removeItem(USED_KEYS_STORAGE_KEY);
      }
      return seedInitialPassKeys();
    }
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) {
      return seedInitialPassKeys();
    }
    if (resetEpoch !== String(CURRENT_PASSKEY_EPOCH)) {
      const retained = parsed.filter(
        (k: PassKeyRecord) =>
          k &&
          !k.deletedByAdmin &&
          !String(k.id || '').startsWith('seed-') &&
          Math.max(Number(k.updatedAt || 0), Number(k.createdAt || 0)) >= PASSKEY_RESET_CUTOFF_MS
      );
      localStorage.setItem(KEYS_STORAGE_KEY, JSON.stringify(retained));
      localStorage.removeItem(USED_KEYS_STORAGE_KEY);
      localStorage.setItem(PASSKEYS_RESET_EPOCH_KEY, String(CURRENT_PASSKEY_EPOCH));
      return retained;
    }
    return parsed;
  } catch {
    return seedInitialPassKeys();
  }
}

export function savePassKeys(keys: PassKeyRecord[]): void {
  localStorage.setItem(KEYS_STORAGE_KEY, JSON.stringify(keys));
}

export function loadActiveSession(): ActiveSession | null {
  try {
    const raw = localStorage.getItem(SESSION_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as ActiveSession;
    if (
      !parsed ||
      typeof parsed.passKey !== 'string' ||
      typeof parsed.expiresAt !== 'number' ||
      parsed.sessionVersion !== CURRENT_PASSKEY_EPOCH
    ) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function hasLegacyActiveSession(): boolean {
  try {
    const raw = localStorage.getItem(SESSION_STORAGE_KEY);
    if (!raw) return false;
    const parsed = JSON.parse(raw) as Partial<ActiveSession>;
    return Boolean(
      parsed &&
        typeof parsed.passKey === 'string' &&
        parsed.passKey !== 'DIRECT-ACCESS' &&
        parsed.sessionVersion !== CURRENT_PASSKEY_EPOCH
    );
  } catch {
    return false;
  }
}

export function saveActiveSession(session: ActiveSession | null): void {
  if (!session) {
    localStorage.removeItem(SESSION_STORAGE_KEY);
  } else {
    localStorage.setItem(
      SESSION_STORAGE_KEY,
      JSON.stringify({
        ...session,
        sessionVersion: CURRENT_PASSKEY_EPOCH
      })
    );
  }
}

export function loadAdminSettings(): AdminSettings {
  try {
    const raw = localStorage.getItem(ADMIN_SETTINGS_KEY);
    if (!raw) {
      return { pin: 'admin123', voiceEnabled: true };
    }
    const parsed = JSON.parse(raw) as Partial<AdminSettings>;
    return {
      pin: typeof parsed.pin === 'string' && parsed.pin.trim() ? parsed.pin : 'admin123',
      voiceEnabled: typeof parsed.voiceEnabled === 'boolean' ? parsed.voiceEnabled : true
    };
  } catch {
    return { pin: 'admin123', voiceEnabled: true };
  }
}

export function saveAdminSettings(settings: AdminSettings): void {
  localStorage.setItem(ADMIN_SETTINGS_KEY, JSON.stringify(settings));
}

export function loadTradeHistory(): TradeExecutionRecord[] {
  try {
    const raw = localStorage.getItem(TRADES_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveTradeHistory(trades: TradeExecutionRecord[]): void {
  localStorage.setItem(TRADES_STORAGE_KEY, JSON.stringify(trades.slice(0, 60)));
}

export function getPassKeyStatus(record: PassKeyRecord, now: number = Date.now()): PassKeyStatus {
  if (record.revoked) return 'REVOKED';
  if (now >= record.expiresAt) return 'EXPIRED';
  return 'ACTIVE';
}

const EPOCH_BASE_MS = 1700000000000;

function signPassKeyPayload(payload: string): string {
  let s1 = 2166136261;
  let s2 = 3735928559;
  const full = `${payload}|TRADELENS_2026_VAULT_992`;
  for (let i = 0; i < full.length; i++) {
    const c = full.charCodeAt(i);
    s1 ^= c;
    s1 = Math.imul(s1, 16777619);
    s2 ^= c + i * 17;
    s2 = Math.imul(s2, 2246822519);
  }
  const h = ((s1 >>> 0).toString(36) + (s2 >>> 0).toString(36)).toUpperCase();
  return (h + '000000').slice(0, 6);
}

export function generateSignedPassKey(durationMs: number = 24 * 60 * 60 * 1000): {
  key: string;
  expiresAt: number;
} {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let nonce = '';
  for (let i = 0; i < 4; i++) {
    nonce += chars[Math.floor(Math.random() * chars.length)];
  }
  const expiresAt = Date.now() + Math.max(60_000, durationMs);
  const expSec = Math.max(1, Math.floor((expiresAt - EPOCH_BASE_MS) / 1000));
  const expB36 = expSec.toString(36).toUpperCase();
  const sig = signPassKeyPayload(`${nonce}-${expB36}`);
  return {
    key: `TL-${nonce}-${expB36}-${sig}`,
    expiresAt: EPOCH_BASE_MS + expSec * 1000
  };
}

export function signCustomPassKey(
  customPrefix: string,
  durationMs: number = 24 * 60 * 60 * 1000
): {
  key: string;
  expiresAt: number;
} {
  const cleaned = customPrefix
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 16);
  if (!cleaned) {
    return generateSignedPassKey(durationMs);
  }
  const expiresAt = Date.now() + Math.max(60_000, durationMs);
  const expSec = Math.max(1, Math.floor((expiresAt - EPOCH_BASE_MS) / 1000));
  const expB36 = expSec.toString(36).toUpperCase();
  const sig = signPassKeyPayload(`${cleaned}-${expB36}`);
  return {
    key: `${cleaned}-${expB36}-${sig}`,
    expiresAt: EPOCH_BASE_MS + expSec * 1000
  };
}

export function verifySignedPassKey(rawKey: string): {
  key: string;
  expiresAt: number;
} | null {
  const upper = rawKey.trim().toUpperCase();
  const tlMatch = /^TL-([A-Z0-9]{4})-([A-Z0-9]{4,10})-([A-Z0-9]{6})$/.exec(upper);
  if (tlMatch) {
    const [, nonce, expB36, sig] = tlMatch;
    if (signPassKeyPayload(`${nonce}-${expB36}`) !== sig) return null;
    const expSec = parseInt(expB36, 36);
    if (!Number.isFinite(expSec) || expSec <= 0) return null;
    return {
      key: upper,
      expiresAt: EPOCH_BASE_MS + expSec * 1000
    };
  }

  const customMatch = /^([A-Z0-9]{1,16})-([A-Z0-9]{4,10})-([A-Z0-9]{6})$/.exec(upper);
  if (customMatch) {
    const [, prefix, expB36, sig] = customMatch;
    if (signPassKeyPayload(`${prefix}-${expB36}`) !== sig) return null;
    const expSec = parseInt(expB36, 36);
    if (!Number.isFinite(expSec) || expSec <= 0) return null;
    return {
      key: upper,
      expiresAt: EPOCH_BASE_MS + expSec * 1000
    };
  }

  return null;
}

export function generateRandomPassKey(durationMs: number = 24 * 60 * 60 * 1000): string {
  return generateSignedPassKey(durationMs).key;
}

export function formatRemainingTime(ms: number): string {
  if (ms <= 0) return '00:00:00';
  const totalSec = Math.floor(ms / 1000);
  const days = Math.floor(totalSec / 86400);
  const hours = Math.floor((totalSec % 86400) / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  if (days > 0) {
    return `${days}d ${pad(hours)}:${pad(mins)}:${pad(secs)}`;
  }
  return `${pad(hours)}:${pad(mins)}:${pad(secs)}`;
}

export function formatDateTime(ts: number): string {
  try {
    return new Intl.DateTimeFormat('en-GB', {
      month: 'short',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false
    }).format(new Date(ts));
  } catch {
    return new Date(ts).toISOString().slice(11, 19);
  }
}

export function getOrCreateDeviceId(): string {
  try {
    const existing = localStorage.getItem(DEVICE_ID_STORAGE_KEY);
    if (existing && /^[A-Z0-9_-]{6,64}$/.test(existing)) {
      return existing;
    }
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    let rand = '';
    for (let i = 0; i < 10; i++) {
      rand += chars[Math.floor(Math.random() * chars.length)];
    }
    const created = `DEV-${rand}`;
    localStorage.setItem(DEVICE_ID_STORAGE_KEY, created);
    return created;
  } catch {
    return 'DEV-BROWSER01';
  }
}

function normalizeUsedKey(raw: string): string {
  return raw
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9_-]/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 64);
}

export function loadUsedPasskeys(): Record<string, { deviceId: string; usedAt: number }> {
  try {
    const raw = localStorage.getItem(USED_KEYS_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

export function isPasskeyUsedLocally(rawKey: string, currentDeviceId?: string): boolean {
  const norm = normalizeUsedKey(rawKey);
  if (!norm) return false;
  const used = loadUsedPasskeys();
  const entry = used[norm] || used[rawKey.trim().toUpperCase()];
  if (!entry) return false;
  if (currentDeviceId && (!entry.deviceId || entry.deviceId === currentDeviceId)) {
    return false;
  }
  return true;
}

export function markPasskeyUsedLocally(rawKey: string, deviceId: string): void {
  const norm = normalizeUsedKey(rawKey);
  if (!norm) return;
  try {
    const used = loadUsedPasskeys();
    used[norm] = { deviceId, usedAt: Date.now() };
    localStorage.setItem(USED_KEYS_STORAGE_KEY, JSON.stringify(used));
  } catch {
    // Ignore storage quota errors
  }
}

export function unmarkPasskeyUsedLocally(rawKey: string): void {
  const norm = normalizeUsedKey(rawKey);
  if (!norm) return;
  try {
    const used = loadUsedPasskeys();
    delete used[norm];
    delete used[rawKey.trim().toUpperCase()];
    localStorage.setItem(USED_KEYS_STORAGE_KEY, JSON.stringify(used));
  } catch {
    // Ignore storage errors
  }
}

