export type Timeframe = '5s' | '10s' | '15s' | '20s' | '30s' | '1m';

export type TradeCount = 1 | 2 | 3 | 4 | 5;

export type SignalDirection = 'UP' | 'DOWN';

export type Language = 'bn' | 'en';

export type PassKeyStatus = 'ACTIVE' | 'EXPIRED' | 'REVOKED';

export interface PassKeyRecord {
  id: string;
  key: string;
  label: string;
  durationLabel: string;
  durationMs: number;
  createdAt: number;
  updatedAt?: number;
  expiresAt: number;
  revoked: boolean;
  deletedByAdmin?: boolean;
}

export interface ActiveSession {
  passKey: string;
  unlockedAt: number;
  expiresAt: number;
  cloudBacked?: boolean;
  sessionVersion?: number;
}

export interface AdminSettings {
  pin: string;
  voiceEnabled: boolean;
}

export interface CandlePoint {
  time: number;
  open: number;
  high: number;
  low: number;
  close: number;
}

export interface TradeExecutionRecord {
  id: string;
  asset: string;
  direction: SignalDirection;
  timeframe: Timeframe;
  amount: number;
  entryPrice: number;
  executedAt: number;
  mode: 'AUTO' | 'MANUAL';
  batchIndex: number;
  batchTotal: number;
  outcome: 'OPEN' | 'WIN' | 'LOSS';
}

export interface ActiveSignal {
  direction: SignalDirection;
  tradable?: boolean;
  riskStatus?: 'SAFE' | 'RISKY';
  timeframe: Timeframe;
  tradeCount: TradeCount;
  confidence: number;
  timestamp: number;
  autoExecuted: boolean;
  asset: string;
  entryPrice: number;
  reason3Words: string;
  reason3WordsEn: string;
  rsi: number;
  emaTrend: 'BULLISH' | 'BEARISH';
}

export interface TradeAnalysisContext extends ActiveSignal {}

export interface BotChatMessage {
  id: string;
  sender: 'user' | 'bot';
  text: string;
  timestamp: number;
}

export interface ApiKeyHistoryEntry {
  id: string;
  key: string;
  addedAt: number;
  lastUsedAt: number;
}

export interface MemoryEntry {
  id: string;
  text: string;
  textEn?: string;
  category: 'trade' | 'voice' | 'note';
  createdAt: number;
  asset?: string;
  direction?: SignalDirection;
}

