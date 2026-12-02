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

function mapGeminiError(
  err: unknown,
  lang: 'bn' | 'en' = 'bn'
): { status: number; message: string; isFatalAuth?: boolean } {
  const raw = err instanceof Error ? err.message : String(err);
  const statusMatch = /\b(400|401|403|404|429|500|502|503|504)\b/.exec(raw);
  const httpStatus = statusMatch ? Number(statusMatch[1]) : 500;
  const lower = raw.toLowerCase();

  const isUnsupportedAuthToken = lower.includes('access_token_type_unsupported');
  const isInvalidKey =
    lower.includes('api_key_invalid') ||
    lower.includes('api key not valid') ||
    lower.includes('invalid api key') ||
    lower.includes('unauthenticated') ||
    httpStatus === 401;
  const isServiceOrPermissionDenied =
    lower.includes('api_key_service_blocked') ||
    lower.includes('service_disabled') ||
    lower.includes('has not been used in project') ||
    lower.includes('permission_denied') ||
    httpStatus === 403;

  if (isUnsupportedAuthToken) {
    return {
      status: 401,
      isFatalAuth: true,
      message:
        lang === 'bn'
          ? 'এই Key-টি Gemini API-তে কাজ করছে না। AI Studio (aistudio.google.com/api-keys) থেকে AIza দিয়ে শুরু নতুন Key দিন।'
          : 'This key type is not supported on Gemini API. Create an AIza... API key in Google AI Studio.'
    };
  }
  if (isInvalidKey) {
    return {
      status: httpStatus === 500 ? 401 : httpStatus,
      isFatalAuth: true,
      message:
        lang === 'bn'
          ? 'আপনার দেওয়া API Key-টি সঠিক নয়। Google AI Studio থেকে সঠিক Gemini API Key দিন।'
          : 'Invalid Gemini API Key. Please enter a valid key from Google AI Studio.'
    };
  }
  if (isServiceOrPermissionDenied) {
    return {
      status: 403,
      isFatalAuth: !lower.includes('http_referrer_blocked'),
      message:
        lang === 'bn'
          ? 'এই API Key-এর প্রজেক্টে Gemini API চালু বা অনুমোদিত নয়। AI Studio থেকে নতুন একটি Key দিন।'
          : 'Gemini API is disabled or restricted for this key. Please create a new key in AI Studio.'
    };
  }
  if (httpStatus === 429 || lower.includes('resource_exhausted') || lower.includes('quota')) {
    return {
      status: 429,
      isFatalAuth: true,
      message:
        lang === 'bn'
          ? 'এই API Key-এর কোটা/লিমিট (429) শেষ হয়েছে। একটু পরে বা অন্য Key দিয়ে চেষ্টা করুন।'
          : 'API Key quota exceeded (429). Try again later or switch key.'
    };
  }
  if (
    lower.includes('abort') ||
    lower.includes('timeout') ||
    httpStatus === 500 ||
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
      message:
        lang === 'bn'
          ? 'সার্ভারে সাময়িক চাপ বেশি — অনুগ্রহ করে আবার স্ক্যান দিন।'
          : 'Server busy — please scan again.'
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
  const rawKeyInput = typeof payload?.apiKey === 'string' ? payload.apiKey : '';
  const userKey = rawKeyInput
    .replace(/[\u200B-\u200D\uFEFF]/g, '')
    .trim()
    .replace(/^['"`]+|['"`]+$/g, '')
    .trim();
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

  const ai = new GoogleGenAI({
    apiKey: userKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build'
      }
    }
  });

  const mode = payload?.mode === 'verify' ? 'verify' : 'analyze';
  const looksLikeGeminiKey = /^(AIza[0-9A-Za-z_-]{20,}|AQ\.[0-9A-Za-z._-]{20,})$/.test(userKey);

  if (mode === 'verify') {
    try {
      await ai.models.list({ config: { pageSize: 1 } });
      return { status: 200, body: { ok: true } };
    } catch (listErr) {
      // Some restricted or AQ keys disallow ListModels but allow generateContent; probe models before rejecting.
      const listMapped = mapGeminiError(listErr, lang);
      try {
        await ai.models.generateContent({
          model: 'gemini-3.1-flash-lite',
          contents: 'ping',
          config: { abortSignal: AbortSignal.timeout(7000) }
        });
        return { status: 200, body: { ok: true } };
      } catch (probeErr) {
        const probeMapped = mapGeminiError(probeErr, lang);
        if (!probeMapped.isFatalAuth && looksLikeGeminiKey) {
          return { status: 200, body: { ok: true } };
        }
        try {
          await ai.models.generateContent({
            model: 'gemini-4-hydrogen',
            contents: 'ping',
            config: {
              abortSignal: AbortSignal.timeout(7000),
              thinkingConfig: { thinkingLevel: ThinkingLevel.LOW }
            }
          });
          return { status: 200, body: { ok: true } };
        } catch (probe2Err) {
          const probe2Mapped = mapGeminiError(probe2Err, lang);
          if (!probe2Mapped.isFatalAuth && looksLikeGeminiKey) {
            return { status: 200, body: { ok: true } };
          }
          const finalErr = probe2Mapped.isFatalAuth ? probe2Mapped : listMapped;
          return { status: finalErr.status, body: { error: finalErr.message } };
        }
      }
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
        : { temperature: 0.2 }),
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

    const runOnce = async () =>
      await ai.models.generateContent({
        model,
        contents: marketPrompt,
        config: reqConfig
      });

    let response;
    let lastAttemptErr: unknown;
    for (let attempt = 0; attempt <= 2; attempt++) {
      try {
        response = await runOnce();
        break;
      } catch (err) {
        lastAttemptErr = err;
        const m = mapGeminiError(err, lang);
        if (attempt < 2 && (m.status === 500 || m.status === 502 || m.status === 503 || m.status === 504)) {
          await new Promise((r) => setTimeout(r, 400 * (attempt + 1)));
          continue;
        }
        throw err;
      }
    }
    if (!response) throw lastAttemptErr;

    let rawText = (response.text ?? '').trim();
    if (rawText.startsWith('```')) {
      rawText = rawText.replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/, '').trim();
    }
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
      callAnalyzeModel('gemini-4-hydrogen', true, 9000)
        .then(finish)
        .catch((err) => {
          lastErr = err;
          pendingCount -= 1;
          if (pendingCount <= 0 && !settled) {
            const mapped = mapGeminiError(lastErr, lang);
            finish({ status: mapped.status, body: { error: mapped.message } });
          }
        });
    };

    hedgeTimer = setTimeout(startHedge, 3500);

    callAnalyzeModel('gemini-3.1-flash-lite', false, 9500)
      .then(finish)
      .catch((err) => {
        lastErr = err;
        pendingCount -= 1;
        const mapped = mapGeminiError(err, lang);
        if (mapped.isFatalAuth) {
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
