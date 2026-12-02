import 'dotenv/config';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';

export interface CandleSummaryItem {
  time?: number;
  open: number;
  high: number;
  low: number;
  close: number;
}

export interface TradeAnalyzeRequestBody {
  mode?: 'verify' | 'analyze';
  apiKey?: string;
  lang?: 'bn' | 'en';
  asset?: string;
  timeframe?: string;
  tradeCount?: number;
  entryPrice?: number;
  candles?: CandleSummaryItem[];
  canvasBias?: number;
  priceText?: string;
}

export interface AnalyzedSignalPayload {
  direction: 'UP' | 'DOWN';
  confidence: number;
  reason3Words: string;
  reason3WordsEn: string;
  rsi: number;
  emaTrend: 'BULLISH' | 'BEARISH';
}

export interface TradeAnalyzeResult {
  status: number;
  body: {
    ok?: boolean;
    signal?: AnalyzedSignalPayload;
    error?: string;
  };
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

function summarizeMarketInput(payload: TradeAnalyzeRequestBody): string {
  const asset = payload.asset || 'EUR/USD (OTC)';
  const timeframe = payload.timeframe || '5s';
  const tradeCount = payload.tradeCount || 1;
  const candles = Array.isArray(payload.candles) ? payload.candles.slice(-18) : [];

  if (candles.length >= 4) {
    const closes = candles.map((c) => Number(c.close)).filter((n) => Number.isFinite(n));
    const latest = candles[candles.length - 1];
    const prev = candles[candles.length - 2];
    const ema5 = calcEma(closes.slice(-10), 5);
    const ema13 = calcEma(closes, 13);
    const rsi14 = calcRsi(closes, 14);
    const recent3 = candles.slice(-3);
    const bull3 = recent3.filter((c) => c.close >= c.open).length;
    const recentSeries = candles
      .slice(-8)
      .map((c) => `${Number(c.open).toFixed(5)}>${Number(c.close).toFixed(5)}`)
      .join(', ');

    return `Market Snapshot:
- Asset: ${asset}
- Timeframe: ${timeframe}
- Trade Count: ${tradeCount}
- Latest Price: ${latest?.close ?? payload.entryPrice ?? 'N/A'} (Prev Close: ${prev?.close ?? 'N/A'})
- EMA(5): ${ema5.toFixed(5)} vs EMA(13): ${ema13.toFixed(5)} (${ema5 >= ema13 ? 'EMA5 >= EMA13' : 'EMA5 < EMA13'})
- Computed RSI(14): ${rsi14}
- Last 3 Candles Bullish Count: ${bull3}/3
- Recent 8 OHLC (open>close): ${recentSeries}`;
  }

  const biasNum = typeof payload.canvasBias === 'number' && Number.isFinite(payload.canvasBias)
    ? payload.canvasBias
    : 0;
  const biasDesc =
    biasNum > 0.12
      ? 'Strong Green Candle Dominance'
      : biasNum < -0.12
      ? 'Strong Red Candle Dominance'
      : 'Balanced / Consolidation Candles';

  return `Live Chart Snapshot:
- Asset: ${asset}
- Timeframe: ${timeframe}
- Trade Count: ${tradeCount}
- Visible Price: ${payload.priceText || payload.entryPrice || 'N/A'}
- Chart Visual Candle Bias (-1 bear to +1 bull): ${biasNum.toFixed(3)} (${biasDesc})
- Scan Timestamp: ${new Date().toISOString()}`;
}

function mapGeminiError(err: unknown): { status: number; message: string } {
  const raw = err instanceof Error ? err.message : String(err);
  const statusMatch = /\b(400|401|403|404|429|500|502|503)\b/.exec(raw);
  const httpStatus = statusMatch ? Number(statusMatch[1]) : 500;
  const lower = raw.toLowerCase();

  if (
    lower.includes('api_key_invalid') ||
    lower.includes('api key not valid') ||
    lower.includes('invalid api key') ||
    httpStatus === 401 ||
    httpStatus === 403
  ) {
    return {
      status: httpStatus === 500 ? 400 : httpStatus,
      message: 'API Key সঠিক নয়। সঠিক Gemini API Key দিয়ে আবার Confirm করুন।'
    };
  }
  if (httpStatus === 429 || lower.includes('resource_exhausted') || lower.includes('quota')) {
    return {
      status: 429,
      message: 'এই API Key-এর কোটা/লিমিট শেষ হয়েছে। একটু পরে বা অন্য Key দিয়ে চেষ্টা করুন।'
    };
  }
  if (
    lower.includes('abort') ||
    lower.includes('timeout') ||
    httpStatus === 502 ||
    httpStatus === 503 ||
    httpStatus === 504 ||
    lower.includes('unavailable') ||
    lower.includes('high demand') ||
    lower.includes('overloaded') ||
    lower.includes('try again later')
  ) {
    return {
      status: lower.includes('abort') || lower.includes('timeout') ? 504 : httpStatus === 502 ? 502 : 503,
      message: 'সার্ভারে সাময়িক চাপ বেশি — অনুগ্রহ করে আবার স্ক্যান দিন।'
    };
  }
  let cleanMsg = raw;
  if (raw.trim().startsWith('{')) {
    try {
      const parsedErr = JSON.parse(raw) as { error?: { message?: string }; message?: string };
      cleanMsg = parsedErr?.error?.message || parsedErr?.message || raw;
    } catch {
      cleanMsg = raw;
    }
  }
  if (cleanMsg.length > 140) {
    cleanMsg = cleanMsg.slice(0, 137) + '...';
  }
  return { status: httpStatus, message: cleanMsg || 'Gemini analysis failed.' };
}

export async function processTradeAnalyze(
  payload: TradeAnalyzeRequestBody
): Promise<TradeAnalyzeResult> {
  const userKey = typeof payload?.apiKey === 'string' ? payload.apiKey.trim() : '';
  const lang: 'bn' | 'en' = payload?.lang === 'en' ? 'en' : 'bn';

  if (!userKey || userKey === 'MY_GEMINI_API_KEY' || userKey.length < 16 || /\s/.test(userKey)) {
    return {
      status: 400,
      body: {
        error:
          lang === 'en'
            ? 'Please enter and confirm your own Gemini API Key in the bot panel.'
            : 'বটের প্যানেলে আপনার নিজের সঠিক Gemini API Key দিন এবং Confirm করুন।'
      }
    };
  }

  const makeClient = (vertexai: boolean) =>
    new GoogleGenAI({
      apiKey: userKey,
      ...(vertexai ? { vertexai: true } : {}),
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build'
        }
      }
    });

  const ai = makeClient(false);
  const vertexAi = userKey.startsWith('AQ.') ? makeClient(true) : null;

  const mode = payload?.mode === 'verify' ? 'verify' : 'analyze';
  const looksLikeGeminiKey = /^(AIza[0-9A-Za-z_-]{20,}|AQ\.[0-9A-Za-z._-]{20,})$/.test(userKey);

  if (mode === 'verify') {
    try {
      await ai.models.list({ config: { pageSize: 1 } });
      return { status: 200, body: { ok: true } };
    } catch (err) {
      if (vertexAi) {
        try {
          await vertexAi.models.generateContent({
            model: 'gemini-4-hydrogen',
            contents: 'ok',
            config: {
              abortSignal: AbortSignal.timeout(6000),
              maxOutputTokens: 2,
              thinkingConfig: { thinkingLevel: ThinkingLevel.LOW }
            }
          });
          return { status: 200, body: { ok: true } };
        } catch (vErr) {
          const vMapped = mapGeminiError(vErr);
          const vBadKey = vMapped.status === 400 || vMapped.status === 401 || vMapped.status === 403;
          if (!vBadKey && looksLikeGeminiKey) {
            return { status: 200, body: { ok: true } };
          }
        }
      }
      const mapped = mapGeminiError(err);
      const isBadKey = mapped.status === 400 || mapped.status === 401 || mapped.status === 403;
      if (!isBadKey && looksLikeGeminiKey) {
        return { status: 200, body: { ok: true } };
      }
      return { status: mapped.status, body: { error: mapped.message } };
    }
  }

  const marketPrompt = summarizeMarketInput(payload);

  const callAnalyzeModel = async (
    model: string,
    isHydrogen: boolean,
    timeoutMs: number
  ): Promise<TradeAnalyzeResult> => {
    const reqConfig = {
      abortSignal: AbortSignal.timeout(timeoutMs),
      ...(isHydrogen
        ? { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } }
        : {
            temperature: 0.2,
            maxOutputTokens: 200,
            thinkingConfig: { thinkingLevel: ThinkingLevel.MINIMAL }
          }),
      systemInstruction:
        'You are TRADE LENS quantitative short-term trading signal analyzer. Analyze the market metrics fast and decide strictly UP or DOWN. Set reason3Words to a crisp 2-to-4 word Bengali trading reason (e.g. "বুলিশ ইএমএ ক্রস", "সাপোর্ট লেভেল রিবাউন্ড", "রেজিস্ট্যান্স লেভেল রিজেকশন", "আরএসআই ওভারবট রিভার্সাল", "ব্রেকআউট আপ মোমেন্টাম"). Set reason3WordsEn to the concise 2-to-4 word English equivalent. Return valid JSON matching the schema.',
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          direction: {
            type: Type.STRING,
            description: 'Strictly UP or DOWN'
          },
          confidence: {
            type: Type.INTEGER,
            description: 'Confidence score integer between 78 and 97'
          },
          reason3Words: {
            type: Type.STRING,
            description: 'Concise 2 to 4 word Bengali technical reason'
          },
          reason3WordsEn: {
            type: Type.STRING,
            description: 'Concise 2 to 4 word English technical reason'
          },
          rsi: {
            type: Type.INTEGER,
            description: 'RSI integer between 15 and 85'
          },
          emaTrend: {
            type: Type.STRING,
            description: 'Strictly BULLISH or BEARISH'
          }
        },
        required: [
          'direction',
          'confidence',
          'reason3Words',
          'reason3WordsEn',
          'rsi',
          'emaTrend'
        ]
      }
    };

    const runOnce = async () => {
      try {
        return await ai.models.generateContent({
          model,
          contents: marketPrompt,
          config: reqConfig
        });
      } catch (err) {
        const mapped = mapGeminiError(err);
        if (vertexAi && (mapped.status === 400 || mapped.status === 401 || mapped.status === 403 || mapped.status === 404)) {
          return await vertexAi.models.generateContent({
            model,
            contents: marketPrompt,
            config: reqConfig
          });
        }
        throw err;
      }
    };

    let response;
    let lastAttemptErr: unknown;
    for (let attempt = 0; attempt <= 1; attempt++) {
      try {
        response = await runOnce();
        break;
      } catch (err) {
        lastAttemptErr = err;
        const m = mapGeminiError(err);
        if (attempt === 0 && (m.status === 500 || m.status === 502 || m.status === 503 || m.status === 504)) {
          await new Promise((r) => setTimeout(r, 380));
          continue;
        }
        throw err;
      }
    }
    if (!response) throw lastAttemptErr;

    const rawText = (response.text ?? '').trim();
    if (!rawText) {
      throw new Error('Empty signal response');
    }

    const parsed = JSON.parse(rawText) as Partial<AnalyzedSignalPayload>;
    const direction: 'UP' | 'DOWN' =
      String(parsed.direction || '').toUpperCase().includes('DOWN') ? 'DOWN' : 'UP';
    const emaTrend: 'BULLISH' | 'BEARISH' =
      String(parsed.emaTrend || '').toUpperCase().includes('BEAR') || direction === 'DOWN'
        ? String(parsed.emaTrend || '').toUpperCase().includes('BULL')
          ? 'BULLISH'
          : 'BEARISH'
        : 'BULLISH';
    const confidenceRaw = Number(parsed.confidence);
    const confidence = Number.isFinite(confidenceRaw)
      ? Math.min(97, Math.max(75, Math.round(confidenceRaw)))
      : 88;
    const rsiRaw = Number(parsed.rsi);
    const rsi = Number.isFinite(rsiRaw)
      ? Math.min(88, Math.max(15, Math.round(rsiRaw)))
      : direction === 'UP'
      ? 42
      : 61;

    const reason3Words =
      typeof parsed.reason3Words === 'string' && parsed.reason3Words.trim()
        ? parsed.reason3Words.trim()
        : direction === 'UP'
        ? 'বুলিশ ইএমএ ক্রস'
        : 'বেয়ারিশ ইএমএ ক্রস';
    const reason3WordsEn =
      typeof parsed.reason3WordsEn === 'string' && parsed.reason3WordsEn.trim()
        ? parsed.reason3WordsEn.trim()
        : direction === 'UP'
        ? 'Bullish EMA Cross'
        : 'Bearish EMA Cross';

    return {
      status: 200,
      body: {
        signal: {
          direction,
          confidence,
          reason3Words,
          reason3WordsEn,
          rsi,
          emaTrend
        }
      }
    };
  };

  let settled = false;
  let hedgeStarted = false;
  let hedgeTimer: ReturnType<typeof setTimeout> | null = null;

  return new Promise<TradeAnalyzeResult>((resolve) => {
    let lastErr: unknown = null;
    let pendingCount = 1;

    const finish = (res: TradeAnalyzeResult) => {
      if (settled) return;
      settled = true;
      if (hedgeTimer) {
        clearTimeout(hedgeTimer);
        hedgeTimer = null;
      }
      resolve(res);
    };

    const startHedge = () => {
      if (settled || hedgeStarted) return;
      hedgeStarted = true;
      pendingCount += 1;
      callAnalyzeModel('gemini-4-hydrogen', true, 7000)
        .then(finish)
        .catch((err) => {
          lastErr = err;
          pendingCount -= 1;
          if (pendingCount <= 0 && !settled) {
            const mapped = mapGeminiError(lastErr);
            finish({ status: mapped.status, body: { error: mapped.message } });
          }
        });
    };

    hedgeTimer = setTimeout(startHedge, 4500);

    callAnalyzeModel('gemini-3.1-flash-lite', false, 9000)
      .then(finish)
      .catch((err) => {
        lastErr = err;
        pendingCount -= 1;
        const mapped = mapGeminiError(err);
        const isAuthErr = mapped.status === 400 || mapped.status === 401 || mapped.status === 403;
        if (isAuthErr) {
          finish({ status: mapped.status, body: { error: mapped.message } });
          return;
        }
        if (!hedgeStarted) {
          startHedge();
          return;
        }
        if (pendingCount <= 0 && !settled) {
          finish({ status: mapped.status, body: { error: mapped.message } });
        }
      });
  });
}

interface VercelReqLike {
  method?: string;
  body?: unknown;
}

interface VercelResLike {
  setHeader: (name: string, value: string) => void;
  status: (code: number) => VercelResLike;
  json: (data: unknown) => void;
  end: () => void;
}

export default async function handler(req: VercelReqLike, res: VercelResLike): Promise<void> {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') {
    res.status(204).end();
    return;
  }

  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Method Not Allowed' });
    return;
  }

  let parsedBody: TradeAnalyzeRequestBody = {};
  if (typeof req.body === 'string') {
    try {
      parsedBody = JSON.parse(req.body) as TradeAnalyzeRequestBody;
    } catch {
      res.status(400).json({ error: 'Invalid JSON request body.' });
      return;
    }
  } else if (req.body && typeof req.body === 'object') {
    parsedBody = req.body as TradeAnalyzeRequestBody;
  }

  const result = await processTradeAnalyze(parsedBody);
  res.status(result.status).json(result.body);
}
