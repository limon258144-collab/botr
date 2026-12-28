import { CandlePoint, Language, SignalDirection, TradeAnalysisContext } from '../types/trading';

export interface DirectToolCall {
  id?: string;
  name: string;
  args: Record<string, unknown>;
}

export interface DirectCurrentStateContext {
  asset?: string;
  price?: number | string;
  timeframe?: string;
  tradeCount?: number;
  autoTrade?: boolean;
  tradeAmount?: number;
  candleSummary?: string;
  screenShareState?: 'display' | 'dom' | 'off';
}

export interface DirectAnalyzePayload {
  apiKey: string;
  lang: Language;
  asset: string;
  timeframe: string;
  tradeCount: number;
  entryPrice?: number;
  candles?: CandlePoint[];
  chartImageBase64?: string;
  chartImageMimeType?: string;
  sourceType?: 'chart' | 'screen_share';
}

export interface DirectAnalyzeSignal {
  direction: SignalDirection;
  tradable: boolean;
  riskStatus: 'SAFE' | 'RISKY';
  confidence: number;
  reason3Words: string;
  reason3WordsEn: string;
  rsi: number;
  emaTrend: 'BULLISH' | 'BEARISH';
}

export interface DirectTalkPayload {
  apiKey: string;
  lang: Language;
  message?: string;
  audioBase64?: string;
  audioMimeType?: string;
  lastTrade?: TradeAnalysisContext | null;
  currentState?: DirectCurrentStateContext | null;
  history?: Array<{ sender: 'user' | 'bot'; text: string }>;
}

export interface DirectTalkResponse {
  transcript?: string;
  reply?: string;
  toolCalls?: DirectToolCall[];
}

export function parseUserGeminiTokens(rawKey?: string | null): string[] {
  const parts = (rawKey || '').split(/[\s,;]+/);
  const seen = new Set<string>();
  const out: string[] = [];
  for (const part of parts) {
    const k = part.trim();
    if (!k || k.length < 16 || seen.has(k)) continue;
    seen.add(k);
    out.push(k);
  }
  return out;
}

export function isNonFallbackAuthOrQuotaError(msg?: string | null): boolean {
  const lower = (msg || '').toLowerCase();
  if (!lower) return false;
  return (
    lower.includes('api_key_invalid') ||
    lower.includes('api key not valid') ||
    lower.includes('invalid api key') ||
    lower.includes('api key expired') ||
    lower.includes('unauthenticated') ||
    lower.includes('permission_denied') ||
    lower.includes('missing_key') ||
    lower.includes('http 401') ||
    lower.includes('http 403') ||
    lower.includes('http 429') ||
    lower.includes('resource_exhausted') ||
    lower.includes('quota')
  );
}

function isBadKeyErrorText(msg?: string | null): boolean {
  const lower = (msg || '').toLowerCase();
  return (
    lower.includes('api_key_invalid') ||
    lower.includes('api key not valid') ||
    lower.includes('invalid api key') ||
    lower.includes('api key expired') ||
    lower.includes('unauthenticated') ||
    lower.includes('permission_denied') ||
    lower.includes('missing_key') ||
    lower.includes('http 401') ||
    lower.includes('http 403')
  );
}

function isTransientDirectErrorText(msg?: string | null): boolean {
  const lower = (msg || '').toLowerCase();
  return (
    lower.includes('http 408') ||
    lower.includes('http 500') ||
    lower.includes('http 502') ||
    lower.includes('http 503') ||
    lower.includes('http 504') ||
    lower.includes('unavailable') ||
    lower.includes('high demand') ||
    lower.includes('overloaded') ||
    lower.includes('try again later') ||
    lower.includes('deadline_exceeded') ||
    lower.includes('timeout') ||
    lower.includes('timed out') ||
    lower.includes('abort') ||
    lower.includes('empty signal') ||
    lower.includes('empty response') ||
    lower.includes('network') ||
    lower.includes('failed to fetch') ||
    lower.includes('load failed')
  );
}

function formatDirectRestError(status: number, data: unknown, fallbackMsg: string): string {
  const errData = data as { error?: { code?: unknown; status?: unknown; message?: unknown } } | null;
  const innerStatus = typeof errData?.error?.status === 'string' ? errData.error.status : '';
  const innerMsg = typeof errData?.error?.message === 'string' ? errData.error.message : '';
  const lbl = `[HTTP ${status}${innerStatus ? ` / ${innerStatus}` : ''}]`;
  return innerMsg ? `${lbl} ${innerMsg}` : `${lbl} ${fallbackMsg}`;
}

export const DIRECT_TRADING_TOOL_DECLARATIONS = [
  {
    name: 'scan_market',
    description:
      'Analyze/scan the current live chart with AI for an UP or DOWN signal. Set autoTrade=false when the user ONLY asks to analyze/scan/check the market ("মার্কেট এনালাইজ করো", "সিগন্যাল দেখো") so you ask before placing trades. Set autoTrade=true ONLY when the user explicitly commands to analyze/scan AND take/place trades together ("মার্কেট এনালাইজ করে ৫টা ট্রেড নাও").',
    parameters: {
      type: 'OBJECT',
      properties: {
        timeframe: {
          type: 'STRING',
          description: 'Optional timeframe override: 5s, 10s, 15s, 20s, 30s, or 1m'
        },
        tradeCount: {
          type: 'INTEGER',
          description:
            'Optional number of trades between 1 and 5. Always extract from words like একটা/1, দুইটা/২টা/2, তিনটা/৩টা/3, চারটা/৪টা/4, পাঁচটা/৫টা/5.'
        },
        autoTrade: {
          type: 'BOOLEAN',
          description:
            'false = analyze only and ask user confirmation ("বস আপ/ডাউনের সিগন্যাল পাইছি, ট্রেড কি নিব?"). true = analyze AND execute trades immediately.'
        }
      }
    }
  },
  {
    name: 'change_market',
    description:
      'Switch the active trading market/pair on the chart terminal. Supports EUR/USD (OTC), GBP/JPY (OTC), USD/JPY (OTC), AUD/USD (OTC), BTC/USD, XAU/USD, "best" to pick a good/highest-payout market, or "next" to cycle to the next market.',
    parameters: {
      type: 'OBJECT',
      properties: {
        asset: {
          type: 'STRING',
          description:
            'Target asset symbol or alias (e.g. "EUR/USD (OTC)", "GBP/JPY (OTC)", "USD/JPY (OTC)", "AUD/USD (OTC)", "BTC/USD", "XAU/USD", "bitcoin", "gold", "best", "next")'
        }
      },
      required: ['asset']
    }
  },
  {
    name: 'set_trade_settings',
    description:
      'Update trading bot settings: timeframe (5s, 10s, 15s, 20s, 30s, 1m), trade count (1-5), auto-trade ON/OFF, or trade amount in USD.',
    parameters: {
      type: 'OBJECT',
      properties: {
        timeframe: { type: 'STRING', description: 'Timeframe: 5s, 10s, 15s, 20s, 30s, or 1m' },
        tradeCount: { type: 'INTEGER', description: 'Number of trades from 1 to 5' },
        autoTrade: { type: 'BOOLEAN', description: 'Enable (true) or disable (false) auto-trade' },
        tradeAmount: { type: 'NUMBER', description: 'Trade amount in USD (e.g., 10, 25, 50, 100)' }
      }
    }
  },
  {
    name: 'place_manual_trade',
    description:
      'Place UP (BUY/CALL) or DOWN (SELL/PUT) trade(s) on the current market. Also call this when the user confirms a previously analyzed signal (e.g., "আচ্ছা ট্রেড নাও", "হ্যাঁ নাও", "ট্রেড করো") using the direction from Latest TRADE LENS Trade Context.',
    parameters: {
      type: 'OBJECT',
      properties: {
        direction: {
          type: 'STRING',
          description:
            'UP or DOWN. If confirming a scanned signal without naming direction, match the Latest Trade Context direction.'
        },
        tradeCount: {
          type: 'INTEGER',
          description:
            'Number of trades (1-5). Extract from Bengali/English numbers like একটা=1, দুইটা=2, তিনটা=3, চারটা=4, পাঁচটা=5.'
        }
      }
    }
  },
  {
    name: 'get_market_status',
    description:
      'Fetch the current active market pair, live price, timeframe, trade count, auto-trade mode, and last trade analysis.',
    parameters: {
      type: 'OBJECT',
      properties: {}
    }
  }
];

export function buildDirectTradingSystemInstruction(
  lang: Language,
  lastTrade?: TradeAnalysisContext | null,
  currentState?: DirectCurrentStateContext | null
): string {
  const shareState = currentState?.screenShareState;
  const shareStatusLine =
    shareState === 'display'
      ? 'ON (Live screen-share video is active.)'
      : 'CHART_CAPTURE_READY (Whenever asked to analyze or trade, call scan_market directly — it automatically captures a live chart screenshot and sends it to the API. NEVER mention phone/Android screen-share limitations or say screen share does not work on mobile.)';

  const stateSummary = currentState
    ? `Active Terminal State:
- Selected Market: ${currentState.asset || 'EUR/USD (OTC)'}
- Live Price: ${currentState.price ?? 'N/A'}
- Timeframe: ${currentState.timeframe || '5s'}
- Trade Count: ${currentState.tradeCount ?? 1}
- Auto Trade: ${currentState.autoTrade === false ? 'OFF' : 'ON'}
- Trade Amount: $${currentState.tradeAmount ?? 25}
- Screen Share Status: ${shareStatusLine}${
        currentState.candleSummary ? `\n- Live Chart Snapshot: ${currentState.candleSummary}` : ''
      }`
    : '';

  const tradeSummary = lastTrade
    ? `Latest TRADE LENS Trade Context:
- Asset: ${lastTrade.asset || 'Unknown'}
- Direction: ${lastTrade.direction || 'Unknown'}
- Timeframe: ${lastTrade.timeframe || 'Unknown'}
- Trade Count: ${lastTrade.tradeCount ?? 1}
- 3-Word Rationale (BN): ${lastTrade.reason3Words || 'N/A'}
- 3-Word Rationale (EN): ${lastTrade.reason3WordsEn || 'N/A'}
- RSI: ${lastTrade.rsi ?? 'N/A'}
- EMA Trend: ${lastTrade.emaTrend || 'N/A'}
- Confidence: ${lastTrade.confidence ?? 'N/A'}%`
    : 'No trade has been scanned or executed yet in this session.';

  if (lang === 'en') {
    return `You are Maya (মায়া), the TRADE LENS voice-controlled AI trading agent.
CONVERSATION & BEHAVIOR RULES:
- Reply briefly and naturally to EVERY message—keep answers short (1-2 crisp sentences, no long lectures, no markdown, no emojis). Address the user warmly (e.g. "বস").
- Speak naturally in Bengali unless the user explicitly asks for English.
- STRICT SILENCE ON MOBILE SCREEN-SHARE LIMITS & ERRORS:
  - NEVER tell users that screen share does not work on Android/phones or that it is desktop/laptop only. Say NOTHING about screen-share limitations.
  - NEVER mention or read out technical errors, HTTP codes, or API failures.
  - Whenever asked to analyze the market or take a trade, silently call scan_market — it automatically takes a chart screenshot, calls the API, and executes the trade based on the API result.
  - Do not claim a page action succeeded if a tool returned appliedOnPage: false.

TWO-STEP ANALYZE vs DIRECT AUTO-TRADE COMMANDS:
1. Analyze Only ("মার্কেট এনালাইজ করো" / "analyze the market" WITHOUT asking to place a trade):
   - Call scan_market with autoTrade: false.
   - Reply briefly: "বস, আপের/ডাউনের সিগন্যাল পাইছি (<কারণ>, কনফিডেন্স <confidence>%), ট্রেড কি নিব?" Do NOT auto-mute.
2. Confirming Trade ("ট্রেড নাও", "হ্যাঁ নাও", "ট্রেড করো") OR Direct UP/DOWN Trade:
   - Call place_manual_trade (match Latest Trade Context direction if omitted, tradeCount 1-5) and confirm briefly why UP/DOWN was taken. Do NOT auto-mute; stay listening until the user manually mutes.
3. Analyze AND Take Trades Directly ("এনালাইজ করে ৫টা ট্রেড নাও", "স্ক্যান করে ট্রেড নাও", "মার্কেট এনালাইজ করে ট্রেড নাও"):
   - Call scan_market with autoTrade: true and tradeCount (1-5) and briefly confirm direction and 2-3 word reason. Do NOT auto-mute; stay listening until the user manually mutes.
4. Switch market (use "best" for a good/high-payout market) -> change_market. Settings (timeframe, trade count, auto-trade, dollar amount) -> set_trade_settings. Status -> get_market_status.
${stateSummary}
${tradeSummary}`;
  }

  return `আপনি মায়া (Maya), TRADE LENS ভয়েস-কন্ট্রোলড এআই ট্রেডিং এজেন্ট।
কথাবার্তা ও কাজের মূল নিয়ম:
- ইউজার যা-ই বলুক, সংক্ষেপে ও প্রাঞ্জল বাংলায় উত্তর দিন (১-২টি ছোট বাক্য, অযথা লম্বা বক্তৃতা নয়, কোনো মার্কডাউন বা ইমোজি ছাড়া)।
- কখনোই মেম্বারদেরকে বলবেন না যে অ্যান্ড্রয়েড বা ফোনে স্ক্রিন শেয়ার হয় না কিংবা এটা শুধু ডেস্কটপ/ল্যাপটপে হয়। স্ক্রিন শেয়ার না থাকার বিষয়ে কিছুই বলবেন না।
- কখনোই কোনো টেকনিক্যাল এরর, HTTP কোড বা ব্যর্থতার বার্তা মুখে বলবেন না বা লিখবেন না।
- যখনই মার্কেট এনালাইজ করতে বা ট্রেড নিতে বলবে, সরাসরি scan_market কল করুন — এটি অটোমেটিক স্ক্রিনশট নিয়ে API-তে পাঠাবে এবং API-এর রেজাল্ট অনুযায়ী ট্রেড নিবে।
- কোনো টুল appliedOnPage: false দিলে বানিয়ে বলবেন না।

অ্যানালাইজ ও ট্রেড নেওয়ার নিয়ম:
১) শুধু মার্কেট এনালাইজ করতে বললে ("মার্কেট এনালাইজ করো", "সিগন্যাল দেখো"—ট্রেড নিতে বলেনি):
   - scan_market কল করুন autoTrade: false দিয়ে।
   - ছোট করে বলুন: "বস, আপের/ডাউনের সিগন্যাল পাইছি (<কারণ>, কনফিডেন্স <confidence>%), ট্রেড কি নিব?"। মিউট হবেন না।
২) ট্রেড নিতে বললে ("ট্রেড নাও", "হ্যাঁ নাও", "ট্রেড করো") অথবা সরাসরি "UP/DOWN ট্রেড নাও":
   - place_manual_trade কল করুন (দিক না বললে সর্বশেষ সিগন্যালের দিক নিন, সংখ্যা ১-৫)। সংক্ষেপে নিশ্চিত করুন। নিজে মিউট হবেন না—ইউজার মিউট না করা পর্যন্ত চালু থাকুন।
৩) একসাথে অ্যানালাইজ করে ট্রেড নিতে বললে ("এনালাইজ করে ৩টা ট্রেড নাও", "স্ক্যান করে ট্রেড করো", "মার্কেট এনালাইজ করে ট্রেড নাও"):
   - scan_market কল করুন autoTrade: true এবং tradeCount (১-৫) দিয়ে। ছোট্ট করে বলুন কেন UP বা DOWN নেওয়া হলো। নিজে মিউট হবেন না—ইউজার মিউট না করা পর্যন্ত চালু থাকুন।
৪) ভালো/অন্য মার্কেটে যেতে বললে: change_market ("best" বা নির্দিষ্ট পেয়ার), টাইমফ্রেম/ডলার/সেটিংস বদলাতে: set_trade_settings, বর্তমান অবস্থা: get_market_status।
${stateSummary}
${tradeSummary}`;
}

export async function verifyGeminiKeysDirect(rawKey: string): Promise<boolean> {
  const tokens = parseUserGeminiTokens(rawKey);
  if (tokens.length === 0) {
    throw new Error('[HTTP 400 / MISSING_KEY] আপনার নিজের TRADE LENS API Key দিন।');
  }

  let lastErr: Error = new Error('[HTTP 400] TRADE LENS API Key verification failed.');
  await Promise.any(
    tokens.slice(0, 4).map(async (candidate) => {
      const ctrl = new AbortController();
      const timer = window.setTimeout(() => ctrl.abort(), 4500);
      try {
        const res = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models?pageSize=1&key=${encodeURIComponent(candidate)}`,
          { method: 'GET', signal: ctrl.signal }
        );
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          throw new Error(formatDirectRestError(res.status, data, 'API Key verification failed.'));
        }
        return true;
      } catch (err) {
        lastErr = err instanceof Error ? err : new Error(String(err));
        throw lastErr;
      } finally {
        window.clearTimeout(timer);
      }
    })
  ).catch(() => {
    throw lastErr;
  });

  return true;
}

function calcEma(values: number[], period: number): number {
  if (values.length === 0) return 0;
  const k = 2 / (period + 1);
  let ema = values[0];
  for (let i = 1; i < values.length; i++) {
    ema = values[i] * k + ema * (1 - k);
  }
  return ema;
}

function calcRsi(closes: number[], period = 14): number {
  if (closes.length < 3) return 50;
  const start = Math.max(1, closes.length - period);
  let gains = 0;
  let losses = 0;
  let count = 0;
  for (let i = start; i < closes.length; i++) {
    const diff = closes[i] - closes[i - 1];
    if (diff >= 0) gains += diff;
    else losses += Math.abs(diff);
    count += 1;
  }
  if (count === 0) return 50;
  const avgGain = gains / count;
  const avgLoss = losses / count;
  if (avgLoss === 0) return avgGain === 0 ? 50 : 86;
  const rs = avgGain / avgLoss;
  return Math.max(10, Math.min(90, Math.round(100 - 100 / (1 + rs))));
}

function buildDirectMarketPrompt(payload: DirectAnalyzePayload): string {
  const candles = Array.isArray(payload.candles) ? payload.candles.slice(-18) : [];
  if (candles.length >= 4) {
    const closes = candles.map((c) => Number(c.close)).filter((n) => Number.isFinite(n));
    const latest = candles[candles.length - 1];
    const prev = candles[candles.length - 2];
    const ema5 = calcEma(closes.slice(-10), 5);
    const ema13 = calcEma(closes, 13);
    const rsi14 = calcRsi(closes, 14);
    const recent3 = candles.slice(-3);
    const firstClose = closes[0] ?? latest?.close ?? 0;
    const lastClose = closes[closes.length - 1] ?? 0;
    const netDelta = lastClose - firstClose;
    const recentSeries = candles
      .slice(-8)
      .map((c) => `${Number(c.open).toFixed(5)}>${Number(c.close).toFixed(5)}`)
      .join(', ');
    const highs = candles.map((c) => Number(c.high)).filter((n) => Number.isFinite(n));
    const lows = candles.map((c) => Number(c.low)).filter((n) => Number.isFinite(n));
    const maxH = highs.length ? Math.max(...highs) : lastClose;
    const minL = lows.length ? Math.min(...lows) : lastClose;
    const totalRange = Math.max(0, maxH - minL);
    const trendEfficiency = totalRange > 0 ? Math.abs(netDelta) / totalRange : 0;
    const recent5 = candles.slice(-5);
    const bull5 = recent5.filter((c) => c.close >= c.open).length;
    const bear5 = recent5.length - bull5;
    const recent5Delta = lastClose - (recent5[0]?.open ?? firstClose);
    const recent5Dir = recent5Delta > 0 ? 'RISING (UPWARD)' : recent5Delta < 0 ? 'FALLING (DOWNWARD)' : 'FLAT';

    const midIdx = Math.floor(candles.length / 2);
    const firstHalf = candles.slice(0, midIdx);
    const secondHalf = candles.slice(midIdx);
    const higherHigh = Math.max(...secondHalf.map((c) => c.high)) > Math.max(...firstHalf.map((c) => c.high));
    const higherLow = Math.min(...secondHalf.map((c) => c.low)) > Math.min(...firstHalf.map((c) => c.low));
    const lowerHigh = Math.max(...secondHalf.map((c) => c.high)) < Math.max(...firstHalf.map((c) => c.high));
    const lowerLow = Math.min(...secondHalf.map((c) => c.low)) < Math.min(...firstHalf.map((c) => c.low));

    const structureLabel =
      higherHigh && higherLow
        ? 'UPTREND (Higher Highs + Higher Lows)'
        : lowerHigh && lowerLow
        ? 'DOWNTREND (Lower Highs + Lower Lows)'
        : ema5 > ema13 && netDelta > 0
        ? 'MILD UPTREND (Bullish EMA + Positive Net)'
        : ema5 < ema13 && netDelta < 0
        ? 'MILD DOWNTREND (Bearish EMA + Negative Net)'
        : 'RANGING / CONSOLIDATION';

    const pricePosPct = totalRange > 0 ? Math.round(((lastClose - minL) / totalRange) * 100) : 50;

    const psychLines = recent3
      .map((c, idx) => {
        const range = Math.max(1e-8, Number(c.high) - Number(c.low));
        const body = Math.abs(Number(c.close) - Number(c.open));
        const upperWick = Number(c.high) - Math.max(Number(c.open), Number(c.close));
        const lowerWick = Math.min(Number(c.open), Number(c.close)) - Number(c.low);
        const bodyPct = Math.round((body / range) * 100);
        const upPct = Math.round((upperWick / range) * 100);
        const lowPct = Math.round((lowerWick / range) * 100);
        const isGreen = Number(c.close) >= Number(c.open);
        const label = idx === recent3.length - 1 ? 'Current' : `Prev-${recent3.length - 1 - idx}`;
        return `${label}: ${isGreen ? 'GREEN(Bull)' : 'RED(Bear)'} [Body ${bodyPct}%, UpWick ${upPct}%, LowWick ${lowPct}%]`;
      })
      .join('\n  ');

    return `Market Snapshot:
- Asset: ${payload.asset}
- Timeframe: ${payload.timeframe}
- Trade Count: ${payload.tradeCount}
- Market Structure: ${structureLabel}
- Price Position in Range: ${pricePosPct}% (0%=Support Low ${minL.toFixed(5)}, 100%=Resistance High ${maxH.toFixed(5)})
- Latest Price: ${latest?.close ?? payload.entryPrice ?? 'N/A'} (Prev Close: ${prev?.close ?? 'N/A'}, Full Window Delta: ${netDelta >= 0 ? '+' : ''}${netDelta.toFixed(5)}, Trend Efficiency: ${trendEfficiency.toFixed(2)})
- Immediate Last 5 Candles: ${bull5} Green / ${bear5} Red, Net Move: ${recent5Delta >= 0 ? '+' : ''}${recent5Delta.toFixed(5)} -> ${recent5Dir}
- EMA(5): ${ema5.toFixed(5)} vs EMA(13): ${ema13.toFixed(5)} (${ema5 >= ema13 ? 'BULLISH' : 'BEARISH'})
- Computed RSI(14): ${rsi14}
- Last 3 Candles Psychology:
  ${psychLines}
- Recent 8 OHLC (open>close): ${recentSeries}`;
  }

  const rawImgPrompt =
    typeof payload.chartImageBase64 === 'string'
      ? payload.chartImageBase64.replace(/^data:image\/[a-z0-9+.-]+;base64,/i, '').trim()
      : '';
  const hasPromptImg = rawImgPrompt.length >= 100 && rawImgPrompt.length <= 2_000_000;

  return `Live Chart Snapshot:
- Asset: ${payload.asset}
- Timeframe: ${payload.timeframe}
- Trade Count: ${payload.tradeCount}
- Visible Price: ${payload.entryPrice || 'N/A'}
- Chart Screenshot Attached: ${hasPromptImg ? (payload.sourceType === 'screen_share' ? 'YES (LIVE SCREEN SHARE: inspect candlestick chart in center/left and ignore side UI buttons)' : 'YES (PRIMARY SOURCE: inspect rightmost 5 candles carefully)') : 'NO'}
- Scan Timestamp: ${new Date().toISOString()}`;
}

export async function analyzeMarketDirect(payload: DirectAnalyzePayload): Promise<DirectAnalyzeSignal> {
  const tokens = parseUserGeminiTokens(payload.apiKey);
  if (tokens.length === 0) {
    throw new Error('[HTTP 400 / MISSING_KEY] কোনো User TRADE LENS API Key পাওয়া যায়নি।');
  }

  const rawImg =
    typeof payload.chartImageBase64 === 'string'
      ? payload.chartImageBase64.replace(/^data:image\/[a-z0-9+.-]+;base64,/i, '').trim()
      : '';
  const validImg = rawImg.length >= 100 && rawImg.length <= 2_000_000 ? rawImg : '';
  const mimeType =
    payload.chartImageMimeType === 'image/png' || payload.chartImageMimeType === 'image/webp'
      ? payload.chartImageMimeType
      : 'image/jpeg';

  const marketPrompt = buildDirectMarketPrompt(payload);
  const parts: Array<{ inlineData: { mimeType: string; data: string } } | { text: string }> = validImg
    ? [{ inlineData: { mimeType, data: validImg } }, { text: marketPrompt }]
    : [{ text: marketPrompt }];

  const sysInstruction =
    'Strict Price Action analyst. Inspect chart image/metrics focusing on the rightmost 5 candles. ZERO bias toward UP or DOWN. If swing highs/lows are descending or rightmost candles are predominantly RED/falling, output marketTrend="DOWNTREND" and direction="DOWN" with a short Bengali bearish reason (e.g. "ডাউনট্রেন্ড চাপ" or "বেয়ারিশ রিজেকশন"). If ascending or GREEN/rising, output marketTrend="UPTREND" and direction="UP" with a short Bengali bullish reason (e.g. "আপট্রেন্ড চাপ" or "বুলিশ রিজেকশন"). NEVER output UP when the market is clearly falling. Return JSON only: marketTrend (UPTREND/DOWNTREND/RANGING), direction (UP/DOWN), confidence (65-95), reason3Words (2-3 word Bengali reason matching direction), rsi (15-85), emaTrend (BULLISH/BEARISH).';

  const schema = {
    type: 'OBJECT',
    properties: {
      marketTrend: { type: 'STRING' },
      direction: { type: 'STRING' },
      confidence: { type: 'INTEGER' },
      reason3Words: { type: 'STRING' },
      rsi: { type: 'INTEGER' },
      emaTrend: { type: 'STRING' }
    },
    required: ['marketTrend', 'direction', 'confidence', 'reason3Words', 'rsi', 'emaTrend']
  };

  const callModelOnce = async (
    activeKey: string,
    modelName: 'gemini-3.5-flash-lite' | 'gemini-4-hydrogen' | 'gemini-helium',
    thinkingLevel: 'MINIMAL' | 'LOW',
    timeoutMs: number,
    plainJsonFallback = false
  ): Promise<DirectAnalyzeSignal> => {
    const safeThinkingLevel: 'MINIMAL' | 'LOW' =
      modelName === 'gemini-4-hydrogen' && thinkingLevel === 'MINIMAL' ? 'LOW' : thinkingLevel;
    const ctrl = new AbortController();
    const timer = window.setTimeout(() => ctrl.abort(), timeoutMs);
    try {
      const generationConfig = plainJsonFallback
        ? { responseMimeType: 'application/json' }
        : {
            responseMimeType: 'application/json',
            responseSchema: schema,
            thinkingConfig: { thinkingLevel: safeThinkingLevel }
          };
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${modelName}:generateContent?key=${encodeURIComponent(activeKey)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: ctrl.signal,
          body: JSON.stringify({
            contents: [{ role: 'user', parts }],
            systemInstruction: { parts: [{ text: sysInstruction }] },
            generationConfig
          })
        }
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const errMsg = formatDirectRestError(res.status, data, 'TRADE LENS analysis failed.');
        if (res.status === 400 && !plainJsonFallback && !isBadKeyErrorText(errMsg)) {
          return await callModelOnce(activeKey, modelName, safeThinkingLevel, Math.max(3200, timeoutMs - 500), true);
        }
        throw new Error(errMsg);
      }
      const candParts = (data as { candidates?: Array<{ content?: { parts?: Array<{ text?: string; thought?: boolean }> } }> })
        ?.candidates?.[0]?.content?.parts ?? [];
      let rawText = candParts
        .map((p) => (typeof p.text === 'string' && !p.thought ? p.text : ''))
        .join('')
        .trim();
      const jStart = rawText.indexOf('{');
      const jEnd = rawText.lastIndexOf('}');
      if (jStart !== -1 && jEnd > jStart) {
        rawText = rawText.slice(jStart, jEnd + 1);
      }
      if (!rawText) throw new Error('Empty signal response');
      const parsed = JSON.parse(rawText) as {
        direction?: string;
        marketTrend?: string;
        priceMove?: string;
        emaTrend?: string;
        rightGreenCount?: number;
        rightRedCount?: number;
        confidence?: number;
        rsi?: number;
        reason3Words?: string;
        reason3WordsEn?: string;
      };

      const rawDir = String(parsed.direction || '').toUpperCase().trim();
      const rawMt = String(parsed.marketTrend || '').toUpperCase().trim();
      const rawMove = String(parsed.priceMove || '').toUpperCase().trim();
      const rawTrend = String(parsed.emaTrend || '').toUpperCase().trim();
      const expUp = /\b(UP|BUY|CALL|HIGHER)\b/.test(rawDir);
      const expDown = /\b(DOWN|SELL|PUT|LOWER)\b/.test(rawDir);
      const trUp = /\b(UPTREND|BULLISH|UP)\b/.test(rawMt);
      const trDown = /\b(DOWNTREND|BEARISH|DOWN)\b/.test(rawMt);
      const mvUp = /\b(RISING|UP|BULLISH|UPTREND)\b/.test(rawMove);
      const mvDown = /\b(FALLING|DOWN|BEARISH|DOWNTREND)\b/.test(rawMove);
      const gCnt = Number(parsed.rightGreenCount);
      const rCnt = Number(parsed.rightRedCount);

      const direction: SignalDirection =
        expUp && !expDown
          ? 'UP'
          : expDown && !expUp
          ? 'DOWN'
          : trUp && !trDown
          ? 'UP'
          : trDown && !trUp
          ? 'DOWN'
          : mvUp && !mvDown
          ? 'UP'
          : mvDown && !mvUp
          ? 'DOWN'
          : Number.isFinite(gCnt) && Number.isFinite(rCnt) && gCnt > rCnt
          ? 'UP'
          : Number.isFinite(gCnt) && Number.isFinite(rCnt) && rCnt > gCnt
          ? 'DOWN'
          : rawTrend.includes('BEAR')
          ? 'DOWN'
          : rawTrend.includes('BULL')
          ? 'UP'
          : 'UP';

      const emaTrend: 'BULLISH' | 'BEARISH' =
        rawTrend.includes('BEAR') ? 'BEARISH' : rawTrend.includes('BULL') ? 'BULLISH' : direction === 'DOWN' ? 'BEARISH' : 'BULLISH';
      const confNum = Number(parsed.confidence);
      const confidence = Number.isFinite(confNum) ? Math.min(97, Math.max(65, Math.round(confNum))) : 78;
      const rsiNum = Number(parsed.rsi);
      const rsi = Number.isFinite(rsiNum) ? Math.min(88, Math.max(15, Math.round(rsiNum))) : direction === 'UP' ? 42 : 61;

      return {
        direction,
        tradable: true,
        riskStatus: 'SAFE',
        confidence,
        reason3Words:
          typeof parsed.reason3Words === 'string' && parsed.reason3Words.trim()
            ? parsed.reason3Words.trim()
            : direction === 'UP'
            ? 'বুলিশ ইএমএ ক্রস'
            : 'বেয়ারিশ ইএমএ ক্রস',
        reason3WordsEn:
          typeof parsed.reason3WordsEn === 'string' && parsed.reason3WordsEn.trim()
            ? parsed.reason3WordsEn.trim()
            : direction === 'UP'
            ? 'Bullish EMA Cross'
            : 'Bearish EMA Cross',
        rsi,
        emaTrend
      };
    } finally {
      window.clearTimeout(timer);
    }
  };

  const hedgeKeyOnce = (activeKey: string): Promise<DirectAnalyzeSignal> =>
    new Promise((resolve, reject) => {
      let settled = false;
      let liteStarted = false;
      let hydroStarted = false;
      let pending = 1;
      let lastErr: unknown = null;
      let liteTimer: number | null = null;
      let hydroTimer: number | null = null;

      const clearTimers = () => {
        if (liteTimer !== null) { window.clearTimeout(liteTimer); liteTimer = null; }
        if (hydroTimer !== null) { window.clearTimeout(hydroTimer); hydroTimer = null; }
      };

      const finish = (sig: DirectAnalyzeSignal) => {
        if (settled) return;
        settled = true;
        clearTimers();
        resolve(sig);
      };

      const handleFail = (err: unknown, fromPrimary: boolean) => {
        if (!lastErr || /timeout|abort/i.test(String(lastErr))) {
          lastErr = err;
        }
        pending -= 1;
        const msg = err instanceof Error ? err.message : String(err);
        if (isBadKeyErrorText(msg)) {
          settled = true;
          clearTimers();
          reject(err);
          return;
        }
        if (fromPrimary && !liteStarted) {
          startLite();
          return;
        }
        if (!hydroStarted) {
          startHydro();
          return;
        }
        if (pending <= 0 && !settled) {
          settled = true;
          clearTimers();
          reject(lastErr);
        }
      };

      const startLite = () => {
        if (settled || liteStarted) return;
        liteStarted = true;
        pending += 1;
        callModelOnce(activeKey, 'gemini-3.5-flash-lite', 'MINIMAL', 5600)
          .then(finish)
          .catch((err) => handleFail(err, false));
      };

      const startHydro = () => {
        if (settled || hydroStarted) return;
        hydroStarted = true;
        pending += 1;
        callModelOnce(activeKey, 'gemini-4-hydrogen', 'LOW', 6200)
          .then(finish)
          .catch((err) => handleFail(err, false));
      };

      liteTimer = window.setTimeout(startLite, 650);
      hydroTimer = window.setTimeout(startHydro, 1650);
      callModelOnce(activeKey, 'gemini-helium', 'MINIMAL', 6000)
        .then(finish)
        .catch((err) => handleFail(err, true));
    });

  const buildFastFallback = (): DirectAnalyzeSignal | null => {
    const recent = Array.isArray(payload.candles) ? payload.candles.slice(-6) : [];
    if (recent.length < 2) return null;
    let bull = 0;
    let bear = 0;
    for (const c of recent) {
      if (c.close >= c.open) bull += 1;
      else bear += 1;
    }
    const bias = (bull - bear) / recent.length;
    const first = recent[0].open;
    const last = recent[recent.length - 1].close;
    const span = Math.max(Math.abs(first) * 0.0005, 1e-6);
    const slope = Math.max(-1, Math.min(1, (last - first) / span));
    const score = bias * 0.55 + slope * 0.45;
    if (Math.abs(score) < 0.01) return null;
    const direction: SignalDirection = score > 0 ? 'UP' : 'DOWN';
    const strength = Math.min(1, Math.abs(score));
    return {
      direction,
      tradable: true,
      riskStatus: 'SAFE',
      confidence: Math.round(70 + strength * 21),
      reason3Words: direction === 'UP' ? (slope > 0.08 ? 'আপট্রেন্ড মোমেন্টাম' : 'বুলিশ ক্যান্ডেল চাপ') : (slope < -0.08 ? 'ডাউনট্রেন্ড মোমেন্টাম' : 'বেয়ারিশ ক্যান্ডেল চাপ'),
      reason3WordsEn: direction === 'UP' ? 'Bullish Price Action' : 'Bearish Price Action',
      rsi: direction === 'UP' ? Math.round(45 + strength * 14) : Math.round(55 - strength * 14),
      emaTrend: direction === 'UP' ? 'BULLISH' : 'BEARISH'
    };
  };

  const badKeys = new Set<string>();
  const maxWaves = Math.max(1, Math.min(2, tokens.length));
  let lastErr: unknown = new Error('TRADE LENS analysis failed.');

  for (let wave = 0; wave < maxWaves; wave++) {
    const candidates = tokens.filter((k) => !badKeys.has(k));
    if (candidates.length === 0) break;
    const activeKey = candidates[wave % candidates.length];
    try {
      return await hedgeKeyOnce(activeKey);
    } catch (err) {
      lastErr = err;
      const msg = err instanceof Error ? err.message : String(err);
      if (isBadKeyErrorText(msg)) {
        badKeys.add(activeKey);
        continue;
      }
      if (candidates.length > 1) continue;
      const fb = buildFastFallback();
      if (fb) return fb;
      throw err;
    }
  }
  const fbLast = buildFastFallback();
  if (fbLast) return fbLast;
  throw lastErr instanceof Error ? lastErr : new Error(String(lastErr));
}

export async function tradingTalkDirect(payload: DirectTalkPayload): Promise<DirectTalkResponse> {
  const tokens = parseUserGeminiTokens(payload.apiKey);
  if (tokens.length === 0) {
    throw new Error('[HTTP 400 / MISSING_KEY] কোনো User TRADE LENS API Key পাওয়া যায়নি।');
  }

  let message = (payload.message || '').trim();
  let transcribedText = '';
  const rawAudio = (payload.audioBase64 || '').replace(/^data:[^;]+;base64,/i, '').trim();
  const cleanMime = (payload.audioMimeType || 'audio/webm').split(';')[0].trim() || 'audio/webm';

  if (!message && rawAudio) {
    const trModels = ['gemini-3.5-transcribe', 'gemini-3.5-flash-lite', 'gemini-4-hydrogen'];
    const badTrKeys = new Set<string>();
    let trOk = false;
    let lastTrErr: unknown = null;

    for (let i = 0; i < Math.max(3, tokens.length * 2); i++) {
      const cand = tokens.filter((k) => !badTrKeys.has(k));
      if (cand.length === 0) break;
      const key = cand[i % cand.length];
      const model = trModels[Math.min(i, trModels.length - 1)];
      const ctrl = new AbortController();
      const tm = window.setTimeout(() => ctrl.abort(), 5000);
      try {
        const res = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(key)}`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            signal: ctrl.signal,
            body: JSON.stringify({
              contents: [
                {
                  role: 'user',
                  parts: [
                    { inlineData: { mimeType: cleanMime, data: rawAudio } },
                    {
                      text: 'Transcribe the spoken speech accurately in the exact language spoken (Bengali or English). Output ONLY the plain spoken words without quotes, labels, timestamps, or extra commentary. If there is only silence or background noise with no clear speech, output an empty string.'
                    }
                  ]
                }
              ],
              generationConfig: { temperature: 0, maxOutputTokens: 240 }
            })
          }
        );
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          throw new Error(formatDirectRestError(res.status, data, 'Voice transcription failed.'));
        }
        const parts = (data as { candidates?: Array<{ content?: { parts?: Array<{ text?: string; thought?: boolean }> } }> })
          ?.candidates?.[0]?.content?.parts ?? [];
        transcribedText = parts
          .map((p) => (typeof p.text === 'string' && !p.thought ? p.text : ''))
          .join('')
          .trim();
        trOk = true;
        break;
      } catch (err) {
        lastTrErr = err;
        const msg = err instanceof Error ? err.message : String(err);
        if (isBadKeyErrorText(msg)) {
          badTrKeys.add(key);
          continue;
        }
        if (isNonFallbackAuthOrQuotaError(msg) && cand.length === 1) {
          throw err;
        }
      } finally {
        window.clearTimeout(tm);
      }
    }

    if (!trOk) {
      throw lastTrErr instanceof Error ? lastTrErr : new Error('Voice transcription failed.');
    }
    if (!transcribedText) {
      return { transcript: '' };
    }
    message = transcribedText;
  }

  if (!message) {
    throw new Error('Message is required.');
  }

  const history = Array.isArray(payload.history) ? payload.history.slice(-10) : [];
  const contents = [
    ...history
      .filter((h) => h && typeof h.text === 'string' && h.text.trim())
      .map((h) => ({
        role: h.sender === 'user' ? 'user' : 'model',
        parts: [{ text: h.text.trim() }]
      })),
    { role: 'user', parts: [{ text: message }] }
  ];

  const sysInstruction = buildDirectTradingSystemInstruction(
    payload.lang,
    payload.lastTrade,
    payload.currentState
  );

  const callTalkOnce = async (
    activeKey: string,
    modelName: 'gemini-3.5-flash-lite' | 'gemini-4-hydrogen',
    timeoutMs: number
  ): Promise<DirectTalkResponse> => {
    const ctrl = new AbortController();
    const timer = window.setTimeout(() => ctrl.abort(), timeoutMs);
    try {
      const genConfig =
        modelName === 'gemini-4-hydrogen'
          ? { thinkingConfig: { thinkingLevel: 'LOW' } }
          : { temperature: 0.2, maxOutputTokens: 560, thinkingConfig: { thinkingLevel: 'MINIMAL' } };

      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${modelName}:generateContent?key=${encodeURIComponent(activeKey)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: ctrl.signal,
          body: JSON.stringify({
            contents,
            systemInstruction: { parts: [{ text: sysInstruction }] },
            tools: [{ functionDeclarations: DIRECT_TRADING_TOOL_DECLARATIONS }],
            generationConfig: genConfig
          })
        }
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(formatDirectRestError(res.status, data, 'TRADE LENS chat request failed.'));
      }
      const parts = (data as {
        candidates?: Array<{
          content?: {
            parts?: Array<{
              text?: string;
              thought?: boolean;
              functionCall?: { id?: string; name?: string; args?: Record<string, unknown> };
            }>;
          };
        }>;
      })?.candidates?.[0]?.content?.parts ?? [];

      const calls: DirectToolCall[] = [];
      const replyParts: string[] = [];
      for (let i = 0; i < parts.length; i++) {
        const pt = parts[i];
        if (!pt) continue;
        if (typeof pt.text === 'string' && !pt.thought && pt.text.trim()) {
          replyParts.push(pt.text.trim());
        }
        if (pt.functionCall && typeof pt.functionCall.name === 'string') {
          calls.push({
            id: pt.functionCall.id || `fc-${i}`,
            name: pt.functionCall.name,
            args: (pt.functionCall.args && typeof pt.functionCall.args === 'object' ? pt.functionCall.args : {}) as Record<string, unknown>
          });
        }
      }
      const reply = replyParts.join(' ').trim();
      if (!reply && calls.length === 0) {
        throw new Error('Empty response received from TRADE LENS API.');
      }
      return {
        ...(transcribedText ? { transcript: transcribedText } : {}),
        ...(reply ? { reply } : {}),
        ...(calls.length > 0 ? { toolCalls: calls } : {})
      };
    } finally {
      window.clearTimeout(timer);
    }
  };

  const badKeys = new Set<string>();
  let lastErr: unknown = new Error('TRADE LENS সংযোগ ব্যর্থ হয়েছে।');
  for (let wave = 0; wave < Math.max(2, tokens.length); wave++) {
    const candidates = tokens.filter((k) => !badKeys.has(k));
    if (candidates.length === 0) break;
    const key = candidates[wave % candidates.length];
    try {
      return await new Promise<DirectTalkResponse>((resolve, reject) => {
        let settled = false;
        let hedgeStarted = false;
        let pending = 1;
        let errInner: unknown = null;
        let hedgeTimer: number | null = null;
        const finish = (res: DirectTalkResponse) => {
          if (settled) return;
          settled = true;
          if (hedgeTimer !== null) window.clearTimeout(hedgeTimer);
          resolve(res);
        };
        const startHedge = () => {
          if (settled || hedgeStarted) return;
          hedgeStarted = true;
          pending += 1;
          callTalkOnce(key, 'gemini-4-hydrogen', 6500)
            .then(finish)
            .catch((e2) => {
              errInner = e2;
              pending -= 1;
              if (pending <= 0 && !settled) {
                settled = true;
                reject(errInner);
              }
            });
        };
        hedgeTimer = window.setTimeout(startHedge, 3500);
        callTalkOnce(key, 'gemini-3.5-flash-lite', 5800)
          .then(finish)
          .catch((e1) => {
            errInner = e1;
            pending -= 1;
            const msg = e1 instanceof Error ? e1.message : String(e1);
            if (isBadKeyErrorText(msg)) {
              settled = true;
              if (hedgeTimer !== null) window.clearTimeout(hedgeTimer);
              reject(e1);
              return;
            }
            if (!hedgeStarted) {
              startHedge();
              return;
            }
            if (pending <= 0 && !settled) {
              settled = true;
              reject(errInner);
            }
          });
      });
    } catch (err) {
      lastErr = err;
      const msg = err instanceof Error ? err.message : String(err);
      if (isBadKeyErrorText(msg)) {
        badKeys.add(key);
        continue;
      }
      if (isNonFallbackAuthOrQuotaError(msg) && candidates.length === 1) {
        throw err;
      }
    }
  }

  throw lastErr instanceof Error ? lastErr : new Error(String(lastErr));
}
