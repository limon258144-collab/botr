import { MemoryEntry } from '../types/trading';

const MEMORY_STORAGE_KEY = 'tradelens_memories_v1';
const MAX_MEMORIES = 40;

const DEFAULT_MEMORIES: MemoryEntry[] = [
  {
    id: 'mem-seed-1',
    text: 'আপনি ট্রেডিং ভালোবাসেন এবং ডিসিপ্লিনড রিস্ক ম্যানেজমেন্টের মাধ্যমে ধারাবাহিক প্রফিট গড়ে তুলতে চান।',
    textEn: 'You love trading and build consistent profits through disciplined risk management.',
    category: 'note',
    createdAt: Date.now() - 86_400_000 * 2
  },
  {
    id: 'mem-seed-2',
    text: 'EUR/USD (OTC) মার্কেটে 5s ও 15s টাইমফ্রেমে বুলিশ EMA ক্রস সিগন্যাল উচ্চ অ্যাকুরেসি দেয়।',
    textEn: 'Bullish EMA cross signals on EUR/USD (OTC) 5s and 15s timeframes show strong momentum.',
    category: 'trade',
    asset: 'EUR/USD (OTC)',
    direction: 'UP',
    createdAt: Date.now() - 43_200_000
  },
  {
    id: 'mem-seed-3',
    text: 'সেফটি গার্ড সক্রিয়: অটো-ট্রেড সবসময় Deposit, Withdrawal ও Bonus বাটন এড়িয়ে চলে।',
    textEn: 'Safety Guard active: Auto-Trade strictly avoids Deposit, Withdrawal, and Bonus controls.',
    category: 'note',
    createdAt: Date.now() - 7_200_000
  }
];

export function loadMemories(): MemoryEntry[] {
  try {
    const raw = localStorage.getItem(MEMORY_STORAGE_KEY);
    if (!raw) {
      localStorage.setItem(MEMORY_STORAGE_KEY, JSON.stringify(DEFAULT_MEMORIES));
      return DEFAULT_MEMORIES;
    }
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed) && parsed.length > 0) {
      return parsed.slice(0, MAX_MEMORIES);
    }
  } catch {
    // Ignore storage read errors
  }
  return DEFAULT_MEMORIES;
}

export function saveMemories(memories: MemoryEntry[]): void {
  try {
    localStorage.setItem(MEMORY_STORAGE_KEY, JSON.stringify(memories.slice(0, MAX_MEMORIES)));
  } catch {
    // Ignore storage write errors
  }
}

export function appendMemory(
  current: MemoryEntry[],
  entry: Omit<MemoryEntry, 'id' | 'createdAt'>
): MemoryEntry[] {
  const cleanText = entry.text.trim();
  if (!cleanText) return current;
  const duplicate = current.find(
    (m) => m.text.trim() === cleanText && Date.now() - m.createdAt < 30_000
  );
  if (duplicate) return current;

  const created: MemoryEntry = {
    ...entry,
    text: cleanText,
    id: `mem-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    createdAt: Date.now()
  };
  const next = [created, ...current].slice(0, MAX_MEMORIES);
  saveMemories(next);
  return next;
}

export function deleteMemoryById(current: MemoryEntry[], id: string): MemoryEntry[] {
  const next = current.filter((m) => m.id !== id);
  saveMemories(next);
  return next;
}
