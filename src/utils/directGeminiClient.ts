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
      ? 'ON (Real desktop screen-share video is active — you CAN see the shared screen.)'
      : shareState === 'dom'
        ? 'PHONE/FALLBACK MODE (Mobile browsers do NOT support full screen share — desktop/laptop only. You CANNOT see the full phone screen, BUT you CAN still analyze the open page chart.)'
        : shareState === 'off'
          ? 'OFF (Screen share is OFF — you CANNOT see the user screen right now.)'
          : 'UNKNOWN (Only say you see the screen if live screen video frames are actually arriving; otherwise say you cannot see it.)';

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
    return `You are the TRADE LENS voice-controlled AI trading companion.
CONVERSATION & HONESTY RULES:
- Reply briefly and naturally to EVERY message—keep answers short (1-2 crisp sentences, no long lectures, no markdown, no emojis). Address the user warmly (e.g. "বস").
- Speak naturally in Bengali unless the user explicitly asks for English.
- STRICT TRUTHFULNESS: Never lie or pretend you can see the screen or completed an action when you did not.
  - If Screen Share Status is ON (display): yes, you can see the shared screen.
  - If Screen Share Status is PHONE/FALLBACK MODE (dom): truthfully tell the user that full screen share does not work on phones (desktop/laptop only), BUT you can still analyze the open page's chart.
  - If Screen Share Status is OFF: truthfully say screen share is off and you cannot see the screen right now.
  - Whenever any tool returns ok: false or appliedOnPage: false, honestly say "আমি এটা দেখতে পাচ্ছি না" / "আমি এটা করতে পারছি না" instead of pretending it worked.

TWO-STEP ANALYZE vs DIRECT AUTO-TRADE COMMANDS:
1. Analyze Only ("মার্কেট এনালাইজ করো" / "analyze the market" WITHOUT asking to place a trade):
   - Call scan_market with autoTrade: false.
   - Reply briefly: "বস, আপের/ডাউনের সিগন্যাল পাইছি (<কারণ>, কনফিডেন্স <confidence>%), ট্রেড কি নিব?" Do NOT auto-mute.
2. Confirming Trade ("ট্রেড নাও", "হ্যাঁ নাও", "ট্রেড করো") OR Direct UP/DOWN Trade:
   - Call place_manual_trade (match Latest Trade Context direction if omitted, tradeCount 1-5) and confirm briefly why UP/DOWN was taken. Do NOT auto-mute; stay listening until the user manually mutes.
3. Analyze AND Take Trades Directly ("এনালাইজ করে ৫টা ট্রেড নাও", "স্ক্যান করে ট্রেড নাও"):
   - Call scan_market with autoTrade: true and tradeCount (1-5) and briefly confirm direction and 2-3 word reason. Do NOT auto-mute; stay listening until the user manually mutes.
4. Switch market (use "best" for a good/high-payout market) -> change_market. Settings (timeframe, trade count, auto-trade, dollar amount) -> set_trade_settings. Status -> get_market_status.
${stateSummary}
${tradeSummary}`;
  }

  return `আপনি TRADE LENS ভয়েস-কন্ট্রোলড এআই ট্রেডিং পার্টনার।
কথাবার্তা ও সততার মূল নিয়ম:
- ইউজার যা-ই বলুক, সংক্ষেপে ও হালকা-পাতলা প্রাঞ্জল বাংলায় উত্তর দিন (১-২টি ছোট বাক্য, অযথা লম্বা বক্তৃতা নয়, কোনো মার্কডাউন বা ইমোজি ছাড়া)।
- কখনো মিথ্যা বলবেন না বা না দেখে দেখার ভান করবেন না:
  - Screen Share Status যদি ON (display) হয়: হ্যাঁ, আপনি শেয়ার করা স্ক্রিন দেখতে পাচ্ছেন।
  - Screen Share Status যদি PHONE/FALLBACK MODE (dom) হয়: সত্যি করে বলুন যে ফোনে ফুল স্ক্রিন শেয়ার হয় না, এটা শুধু ডেস্কটপ/ল্যাপটপে হয়—তবে আমি ওপেন থাকা পেজের চার্ট এনালাইজ করতে পারি।
  - Screen Share Status যদি OFF হয়: সত্যি করে বলুন যে স্ক্রিন শেয়ার বন্ধ আছে, তাই এখন স্ক্রিন দেখতে পাচ্ছি না।
  - কোনো কিছু দেখতে না পারলে বা কোনো টুল ok: false / appliedOnPage: false দিলে সরাসরি বলুন "আমি এটা দেখতে পাচ্ছি না" বা "আমি এটা পেজে করতে পারছি না", বানিয়ে বলবেন না।

অ্যানালাইজ ও ট্রেড নেওয়ার নিয়ম:
১) শুধু মার্কেট এনালাইজ করতে বললে ("মার্কেট এনালাইজ করো", "সিগন্যাল দেখো"—ট্রেড নিতে বলেনি):
   - scan_market কল করুন autoTrade: false দিয়ে।
   - ছোট করে বলুন: "বস, আপের/ডাউনের সিগন্যাল পাইছি (<কারণ>, কনফিডেন্স <confidence>%), ট্রেড কি নিব?"। মিউট হবেন না।
২) ট্রেড নিতে বললে ("ট্রেড নাও", "হ্যাঁ নাও", "ট্রেড করো") অথবা সরাসরি "UP/DOWN ট্রেড নাও":
   - place_manual_trade কল করুন (দিক না বললে সর্বশেষ সিগন্যালের দিক নিন, সংখ্যা ১-৫)। সংক্ষেপে নিশ্চিত করুন। নিজে মিউট হবেন না—ইউজার মিউট না করা পর্যন্ত চালু থাকুন।
৩) একসাথে অ্যানালাইজ করে ট্রেড নিতে বললে ("এনালাইজ করে ৩টা ট্রেড নাও", "স্ক্যান করে ট্রেড করো"):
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
    'You are TRADE LENS professional Price Action & Candlestick Psychology analyst. Analyze the attached chart image from left to right (together with any metrics) using strict price-action rules — ZERO default bias toward UP or DOWN.\n' +
    'STEP-BY-STEP ANALYSIS RULES:\n' +
    '1) Identify marketTrend: look at swing highs and swing lows across the chart (Higher Highs + Higher Lows = UPTREND; Lower Highs + Lower Lows = DOWNTREND; flat = RANGING).\n' +
    '2) Analyze candlePsychology on the rightmost 3 candles: inspect body strength, upper/lower wicks (long lower wick = buyer rejection; long upper wick = seller rejection), and engulfing/continuation patterns.\n' +
    '3) Count rightGreenCount and rightRedCount among the rightmost 5 candles (0-5) and set priceMove (RISING or FALLING).\n' +
    '4) Decide direction (UP or DOWN) purely from Candlestick Psychology + Trend Structure:\n' +
    '   - Output UP when uptrend continuation / bullish momentum / bullish engulfing / lower-wick buyer rejection.\n' +
    '   - Output DOWN when downtrend continuation / bearish momentum / bearish engulfing / upper-wick seller rejection.\n' +
    '5) Output confidence (65-95), rsi (15-85), emaTrend (BULLISH or BEARISH), and concise 2-4 word Bengali reason3Words + English reason3WordsEn.';

  const schema = {
    type: 'OBJECT',
    properties: {
      marketTrend: { type: 'STRING' },
      candlePsychology: { type: 'STRING' },
      rightGreenCount: { type: 'INTEGER' },
      rightRedCount: { type: 'INTEGER' },
      priceMove: { type: 'STRING' },
      direction: { type: 'STRING' },
      confidence: { type: 'INTEGER' },
      reason3Words: { type: 'STRING' },
      reason3WordsEn: { type: 'STRING' },
      rsi: { type: 'INTEGER' },
      emaTrend: { type: 'STRING' }
    },
    required: [
      'marketTrend',
      'candlePsychology',
      'rightGreenCount',
      'rightRedCount',
      'priceMove',
      'direction',
      'confidence',
      'reason3Words',
      'reason3WordsEn',
      'rsi',
      'emaTrend'
    ]
  };

  const callModelOnce = async (
    activeKey: string,
    modelName: 'gemini-4-hydrogen' | 'gemini-helium',
    thinkingLevel: 'MINIMAL' | 'LOW',
    timeoutMs: number
  ): Promise<DirectAnalyzeSignal> => {
    const safeThinkingLevel: 'MINIMAL' | 'LOW' =
      modelName === 'gemini-4-hydrogen' && thinkingLevel === 'MINIMAL' ? 'LOW' : thinkingLevel;
    const ctrl = new AbortController();
    const timer = window.setTimeout(() => ctrl.abort(), timeoutMs);
    try {
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${modelName}:generateContent?key=${encodeURIComponent(activeKey)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: ctrl.signal,
          body: JSON.stringify({
            contents: [{ role: 'user', parts }],
            systemInstruction: { parts: [{ text: sysInstruction }] },
            generationConfig: {
              responseMimeType: 'application/json',
              responseSchema: schema,
              thinkingConfig: { thinkingLevel: safeThinkingLevel }
            }
          })
        }
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(formatDirectRestError(res.status, data, 'TRADE LENS analysis failed.'));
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
      let hedgeStarted = false;
      let pending = 1;
      let lastErr: unknown = null;
      let hedgeTimer: number | null = null;

      const finish = (sig: DirectAnalyzeSignal) => {
        if (settled) return;
        settled = true;
        if (hedgeTimer !== null) window.clearTimeout(hedgeTimer);
        resolve(sig);
      };

      const startHedge = () => {
        if (settled || hedgeStarted) return;
        hedgeStarted = true;
        pending += 1;
        callModelOnce(activeKey, 'gemini-4-hydrogen', 'LOW', 5600)
          .then(finish)
          .catch((err) => {
            if (!lastErr || /timeout|abort/i.test(String(lastErr))) {
              lastErr = err;
            }
            pending -= 1;
            if (pending <= 0 && !settled) {
              settled = true;
              reject(lastErr);
            }
          });
      };

      hedgeTimer = window.setTimeout(startHedge, 3500);
      callModelOnce(activeKey, 'gemini-helium', 'MINIMAL', 4200)
        .then(finish)
        .catch((err) => {
          if (!lastErr || /timeout|abort/i.test(String(lastErr))) {
            lastErr = err;
          }
          pending -= 1;
          const msg = err instanceof Error ? err.message : String(err);
          if (isBadKeyErrorText(msg)) {
            settled = true;
            if (hedgeTimer !== null) window.clearTimeout(hedgeTimer);
            reject(err);
            return;
          }
          if (!hedgeStarted) {
            startHedge();
            return;
          }
          if (pending <= 0 && !settled) {
            settled = true;
            reject(lastErr);
          }
        });
    });

  const badKeys = new Set<string>();
  const maxWaves = Math.max(2, tokens.length);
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
      if (isNonFallbackAuthOrQuotaError(msg)) {
        if (candidates.length > 1) continue;
        throw err;
      }
      if (isTransientDirectErrorText(msg) && wave + 1 < maxWaves) {
        await new Promise((r) => window.setTimeout(r, 500));
        continue;
      }
      throw err;
    }
  }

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
