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
  const now = Date.now();
  const seeded: PassKeyRecord[] = [
    {
      id: 'seed-master-1d',
      key: '12345678910111213141516171820',
      label: 'Primary Trader Key',
      durationLabel: '1 Day',
      durationMs: 24 * 60 * 60 * 1000,
      createdAt: now,
      expiresAt: now + 24 * 60 * 60 * 1000,
      revoked: false
    },
    {
      id: 'seed-demo-5m',
      key: 'TL-5MIN-DEMO',
      label: '5-Min Quick Test Key',
      durationLabel: '5 Minutes',
      durationMs: 5 * 60 * 1000,
      createdAt: now,
      expiresAt: now + 5 * 60 * 1000,
      revoked: false
    }
  ];
  localStorage.setItem(KEYS_STORAGE_KEY, JSON.stringify(seeded));
  return seeded;
}

export function loadPassKeys(): PassKeyRecord[] {
  try {
    const raw = localStorage.getItem(KEYS_STORAGE_KEY);
    if (!raw) {
      return seedInitialPassKeys();
    }
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) {
      return seedInitialPassKeys();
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
    if (!parsed || typeof parsed.passKey !== 'string' || typeof parsed.expiresAt !== 'number') {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function saveActiveSession(session: ActiveSession | null): void {
  if (!session) {
    localStorage.removeItem(SESSION_STORAGE_KEY);
  } else {
    localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(session));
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

export function generateRandomPassKey(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const seg = (len: number) => {
    let out = '';
    for (let i = 0; i < len; i++) {
      out += chars[Math.floor(Math.random() * chars.length)];
    }
    return out;
  };
  return `TL-${seg(4)}-${seg(4)}-${seg(4)}`;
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
