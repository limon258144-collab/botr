import 'dotenv/config';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import {
  classifyStatusFailure,
  extractGeminiErrorInfo,
  formatKeyTail,
  getOrderedKeyPool,
  markKeyFailure,
  markKeySuccess,
  parseGeminiKeyList,
  resolveKeyPool
} from './gemini-keys.ts';

export interface CandleSummaryItem {
  time?: number;
  open: number;
  high: number;
  low: number;
  close: number;
}

export interface TradeAnalyzeRequestBody {
  mode?: 'verify' | 'analyze' | 'status';
  apiKey?: string;
  apiKeys?: string[];
  lang?: 'bn' | 'en';
  asset?: string;
  timeframe?: string;
  tradeCount?: number;
  entryPrice?: number;
  candles?: CandleSummaryItem[];
  canvasBias?: number;
  canvasSlope?: number;
  sliceSummary?: string;
  rangePct?: number;
  priceTicks?: string;
  priceText?: string;
  chartImageBase64?: string;
  chartImageMimeType?: string;
}

export interface AnalyzedSignalPayload {
  direction: 'UP' | 'DOWN';
  tradable: boolean;
  riskStatus: 'SAFE' | 'RISKY';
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
    serverConfigured?: boolean;
    keyCount?: number;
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
    const bear3 = recent3.length - bull3;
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

    return `Market Snapshot:
- Asset: ${asset}
- Timeframe: ${timeframe}
- Trade Count: ${tradeCount}
- Latest Price: ${latest?.close ?? payload.entryPrice ?? 'N/A'} (Prev Close: ${prev?.close ?? 'N/A'}, Window Net Change: ${netDelta >= 0 ? '+' : ''}${netDelta.toFixed(5)}, Trend Efficiency: ${trendEfficiency.toFixed(2)})
- EMA(5): ${ema5.toFixed(5)} vs EMA(13): ${ema13.toFixed(5)} (${ema5 >= ema13 ? 'BULLISH: EMA5 >= EMA13' : 'BEARISH: EMA5 < EMA13'})
- Computed RSI(14): ${rsi14}
- Last 3 Candles: ${bull3} Bullish / ${bear3} Bearish
- Recent 8 OHLC (open>close): ${recentSeries}`;
  }

  const biasNum = typeof payload.canvasBias === 'number' && Number.isFinite(payload.canvasBias)
    ? payload.canvasBias
    : 0;
  const slopeNum = typeof payload.canvasSlope === 'number' && Number.isFinite(payload.canvasSlope)
    ? payload.canvasSlope
    : 0;
  const biasDesc =
    biasNum > 0.08
      ? 'Bullish / Green Candle & Upward Dominance'
      : biasNum < -0.08
      ? 'Bearish / Red Candle & Downward Dominance'
      : 'Balanced / Mixed Candles';
  const slopeDesc =
    slopeNum > 0.04
      ? 'Rising / Uptrend Slope'
      : slopeNum < -0.04
      ? 'Falling / Downtrend Slope'
      : 'Flat / Sideways Slope';
  const hasScreenshot =
    typeof payload.chartImageBase64 === 'string' && payload.chartImageBase64.trim().length > 100;

  return `Live Chart Snapshot:
- Asset: ${asset}
- Timeframe: ${timeframe}
- Trade Count: ${tradeCount}
- Visible Price: ${payload.priceText || payload.entryPrice || 'N/A'}
- Recent Price Ticks: ${payload.priceTicks || 'N/A'}
- 4-Slice Trajectory (S1 oldest -> S4 newest, higher % = higher price): ${payload.sliceSummary || 'N/A'} (VRange: ${payload.rangePct ?? 0}%)
- Chart Screenshot Attached: ${hasScreenshot ? 'YES (PRIMARY SOURCE: inspect attached chart image carefully)' : 'NO (rely on 4-slice trajectory, slope, and price ticks)'}
- Chart Visual Candle Bias (-1 bear to +1 bull): ${biasNum.toFixed(3)} (${biasDesc})
- Visual Candle Slope (-1 downtrend to +1 uptrend): ${slopeNum.toFixed(3)} (${slopeDesc})
- Scan Timestamp: ${new Date().toISOString()}`;
}

function mapGeminiError(err: unknown): { status: number; message: string; isBadKey: boolean } {
  const parsed = extractGeminiErrorInfo(err);
  return {
    status: parsed.httpStatus,
    message: parsed.formattedError,
    isBadKey: parsed.isBadKey
  };
}

function cleanJsonResponseText(raw: string): string {
  const trimmed = raw.trim();
  const fenced = /^```(?:json)?\s*([\s\S]*?)\s*```$/i.exec(trimmed);
  return fenced ? fenced[1].trim() : trimmed;
}

export async function processTradeAnalyze(
  payload: TradeAnalyzeRequestBody
): Promise<TradeAnalyzeResult> {
  const mode =
    payload?.mode === 'verify'
      ? 'verify'
      : payload?.mode === 'status'
      ? 'status'
      : 'analyze';

  if (mode === 'status') {
    return {
      status: 200,
      body: {
        ok: true,
        serverConfigured: false,
        keyCount: 0
      }
    };
  }

  const clientKeys = parseGeminiKeyList(payload?.apiKey, payload?.apiKeys);
  const keyPool = resolveKeyPool(payload?.apiKey, payload?.apiKeys);

  if (mode === 'verify') {
    if (clientKeys.length === 0) {
      return {
        status: 400,
        body: { error: '[HTTP 400 / MISSING_KEY] আপনার নিজের Gemini API Key দিন এবং Confirm করুন।' }
      };
    }

    let lastVerifyErr: { status: number; message: string; isBadKey: boolean } | null = null;
    let validCount = 0;

    for (const candidateKey of clientKeys) {
      let verifyTimer: ReturnType<typeof setTimeout> | null = null;
      try {
        console.log(
          `[TRADE LENS][Server] /api/trade-analyze (verify) calling Gemini with user key ending in: ${formatKeyTail(candidateKey)}`
        );
        const verifyAi = new GoogleGenAI({
          apiKey: candidateKey,
          httpOptions: { headers: { 'User-Agent': 'aistudio-build' } }
        });
        await Promise.race([
          verifyAi.models.list({ config: { pageSize: 1 } }),
          new Promise<never>((_, reject) => {
            verifyTimer = setTimeout(() => reject(new Error('Verification timeout after 4000ms')), 4000);
          })
        ]);
        markKeySuccess(candidateKey);
        validCount += 1;
        break;
      } catch (err) {
        const mapped = mapGeminiError(err);
        lastVerifyErr = mapped;
      } finally {
        if (verifyTimer) clearTimeout(verifyTimer);
      }
    }

    if (validCount > 0) {
      return { status: 200, body: { ok: true, keyCount: clientKeys.length } };
    }
    return {
      status: lastVerifyErr?.status || 400,
      body: { error: lastVerifyErr?.message || '[HTTP 400] Gemini API Key verification failed.' }
    };
  }

  if (keyPool.length === 0) {
    return {
      status: 400,
      body: {
        error: '[HTTP 400 / MISSING_KEY] কোনো User Gemini API Key পাওয়া যায়নি। সেটিংস থেকে আপনার নিজের Gemini API Key দিন।'
      }
    };
  }

  const marketPrompt = summarizeMarketInput(payload);
  const orderedKeys = getOrderedKeyPool(keyPool);

  const runAnalyzeWithKey = (activeKey: string, budgetMs: number): Promise<TradeAnalyzeResult> => {
    const ai = new GoogleGenAI({
      apiKey: activeKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build'
        }
      }
    });

    const rawImageBase64 =
      typeof payload.chartImageBase64 === 'string'
        ? payload.chartImageBase64.replace(/^data:image\/[a-z0-9+.-]+;base64,/i, '').trim()
        : '';
    const validImageBase64 =
      rawImageBase64.length >= 100 && rawImageBase64.length <= 600_000 ? rawImageBase64 : '';
    const imageMimeType =
      payload.chartImageMimeType === 'image/png' || payload.chartImageMimeType === 'image/webp'
        ? payload.chartImageMimeType
        : 'image/jpeg';

    const userParts: Array<
      | { inlineData: { mimeType: string; data: string } }
      | { text: string }
    > = validImageBase64
      ? [{ inlineData: { mimeType: imageMimeType, data: validImageBase64 } }, { text: marketPrompt }]
      : [{ text: marketPrompt }];

    const callAnalyzeModel = async (
      model: string,
      isHydrogen: boolean,
      timeoutMs: number
    ): Promise<TradeAnalyzeResult> => {
    console.log(
      `[TRADE LENS][Server] /api/trade-analyze (analyze:${model}:${validImageBase64 ? 'IMG' : 'TXT'}) calling Gemini with user key ending in: ${formatKeyTail(activeKey)}`
    );
    const response = await ai.models.generateContent({
      model,
      contents: [{ role: 'user', parts: userParts }],
      config: {
        abortSignal: AbortSignal.timeout(timeoutMs),
        ...(isHydrogen
          ? { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } }
          : {
              temperature: 0.1,
              maxOutputTokens: 360,
              thinkingConfig: { thinkingLevel: ThinkingLevel.MINIMAL }
            }),
        systemInstruction:
          'You are TRADE LENS quantitative short-term chart pattern analyst. Inspect the attached live chart screenshot (if provided), OHLC / 4-slice trajectory (S1->S4), slope, and live price ticks carefully.\nRULES:\n1) Always determine the stronger immediate directional edge (UP or DOWN) completely objectively without bias toward either side.\n2) Classify marketCondition honestly into one of 5 chart patterns: STRONG_TREND (clear directional climb/drop), ACTIVE_SWING (support bounce or resistance rejection), PULLBACK (brief 1-2 candle pause in an ongoing move), CHOPPY_SIDEWAYS (completely flat dead horizontal range with near-zero movement and 50/50 tiny dojis), or EXTREME_WHIPSAW (violent large spikes shooting equally up and down on consecutive bars). Do NOT label normal active charts as CHOPPY_SIDEWAYS or EXTREME_WHIPSAW.\n3) Set confidence 65-95 for clear setups, 54-64 for moderate swing/pullback setups, and 40-55 only for dead-flat or extreme whipsaws.\n4) Set reason3Words to a crisp 2-to-4 word Bengali reason (UP: "বুলিশ ইএমএ ক্রস" / "সাপোর্ট লেভেল রিবাউন্ড" / "আপওয়ার্ড মোমেন্টাম"; DOWN: "বেয়ারিশ ট্রেন্ড পতন" / "রেজিস্ট্যান্স লেভেল রিজেকশন" / "সেলার চাপ বৃদ্ধি"; FLAT/WHIPSAW: "চরম অস্থির হুইপস" / "ডেড ফ্ল্যাট সাইডওয়েজ"). Set reason3WordsEn to the concise English equivalent. Return valid JSON matching the schema.',
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            direction: {
              type: Type.STRING,
              enum: ['UP', 'DOWN'],
              description: 'Stronger immediate directional call UP or DOWN based on candles, slice trajectory, and price ticks'
            },
            marketCondition: {
              type: Type.STRING,
              enum: ['STRONG_TREND', 'ACTIVE_SWING', 'PULLBACK', 'CHOPPY_SIDEWAYS', 'EXTREME_WHIPSAW'],
              description: 'Objective chart structure classification'
            },
            confidence: {
              type: Type.INTEGER,
              description: 'Confidence score integer 40-96'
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
              enum: ['BULLISH', 'BEARISH'],
              description: 'Strictly BULLISH or BEARISH'
            }
          },
          required: [
            'direction',
            'marketCondition',
            'confidence',
            'reason3Words',
            'reason3WordsEn',
            'rsi',
            'emaTrend'
          ]
        }
      }
    });

    const candidateParts = response.candidates?.[0]?.content?.parts ?? [];
    const nonThoughtText = candidateParts
      .map((p) => {
        const part = p as { text?: string; thought?: boolean };
        return typeof part.text === 'string' && !part.thought ? part.text : '';
      })
      .join('');
    const rawText = cleanJsonResponseText(nonThoughtText || response.text || '');
    if (!rawText) {
      throw new Error('Empty signal response');
    }

    const parsed = JSON.parse(rawText) as Partial<AnalyzedSignalPayload> & { marketCondition?: string };
    const rawDir = String(parsed.direction || '').toUpperCase();
    const rawTrend = String(parsed.emaTrend || '').toUpperCase();
    const hasDownCue = /\b(DOWN|SELL|PUT|BEAR|LOWER)\b/.test(rawDir);
    const hasUpCue = /\b(UP|BUY|CALL|BULL|HIGHER)\b/.test(rawDir);
    const fallbackDown = rawTrend.includes('BEAR');
    const direction: 'UP' | 'DOWN' = hasDownCue
      ? 'DOWN'
      : hasUpCue
      ? 'UP'
      : fallbackDown
      ? 'DOWN'
      : 'UP';
    const emaTrend: 'BULLISH' | 'BEARISH' =
      rawTrend.includes('BEAR') ? 'BEARISH' : rawTrend.includes('BULL') ? 'BULLISH' : direction === 'DOWN' ? 'BEARISH' : 'BULLISH';
    const confidenceRaw = Number(parsed.confidence);
    const confidence = Number.isFinite(confidenceRaw)
      ? Math.min(97, Math.max(40, Math.round(confidenceRaw)))
      : 82;
    const rawRisk = String(parsed.riskStatus || '').toUpperCase();
    const rawCond = String(parsed.marketCondition || '').toUpperCase();
    const biasNumVal = typeof payload.canvasBias === 'number' && Number.isFinite(payload.canvasBias) ? payload.canvasBias : 0;
    const slopeNumVal = typeof payload.canvasSlope === 'number' && Number.isFinite(payload.canvasSlope) ? payload.canvasSlope : 0;
    const rangePctVal = typeof payload.rangePct === 'number' && Number.isFinite(payload.rangePct) ? payload.rangePct : 0;
    const candleList = Array.isArray(payload.candles) ? payload.candles.slice(-18) : [];
    let ohlcEff = 0.5;
    if (candleList.length >= 4) {
      const cFirst = Number(candleList[0].close) || 0;
      const cLast = Number(candleList[candleList.length - 1].close) || 0;
      const cHigh = Math.max(...candleList.map((c) => Number(c.high) || cLast));
      const cLow = Math.min(...candleList.map((c) => Number(c.low) || cLast));
      const cRange = Math.max(0, cHigh - cLow);
      ohlcEff = cRange > 0 ? Math.abs(cLast - cFirst) / cRange : 0;
    }

    let isRisky = false;
    if (rawCond === 'EXTREME_WHIPSAW') {
      isRisky =
        confidence < 62 ||
        (candleList.length >= 4 ? ohlcEff < 0.16 : Math.abs(biasNumVal) < 0.12 && rangePctVal > 18);
    } else if (rawCond === 'CHOPPY_SIDEWAYS') {
      isRisky =
        confidence < 56 &&
        (candleList.length >= 4
          ? ohlcEff < 0.10
          : rangePctVal <= 6 && Math.abs(biasNumVal) < 0.08 && Math.abs(slopeNumVal) < 0.05);
    } else if (rawRisk.includes('RISK') || parsed.tradable === false) {
      isRisky = confidence < 56;
    } else {
      isRisky =
        rawDir.includes('RISK') ||
        rawDir.includes('HOLD') ||
        rawDir.includes('WAIT') ||
        rawDir.includes('SKIP') ||
        confidence < 50;
    }
    const tradable = !isRisky;
    const riskStatus: 'SAFE' | 'RISKY' = tradable ? 'SAFE' : 'RISKY';
    const rsiRaw = Number(parsed.rsi);
    const rsi = Number.isFinite(rsiRaw)
      ? Math.min(88, Math.max(15, Math.round(rsiRaw)))
      : direction === 'UP'
      ? 42
      : 61;

    const reason3Words =
      typeof parsed.reason3Words === 'string' && parsed.reason3Words.trim()
        ? parsed.reason3Words.trim()
        : !tradable
        ? 'সাইডওয়েজ অস্থির মার্কেট'
        : direction === 'UP'
        ? 'বুলিশ ইএমএ ক্রস'
        : 'বেয়ারিশ ইএমএ ক্রস';
    const reason3WordsEn =
      typeof parsed.reason3WordsEn === 'string' && parsed.reason3WordsEn.trim()
        ? parsed.reason3WordsEn.trim()
        : !tradable
        ? 'Sideways Risky Market'
        : direction === 'UP'
        ? 'Bullish EMA Cross'
        : 'Bearish EMA Cross';

    return {
      status: 200,
      body: {
        signal: {
          direction,
          tradable,
          riskStatus,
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
  let deadlineTimer: ReturnType<typeof setTimeout> | null = null;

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
      if (deadlineTimer) {
        clearTimeout(deadlineTimer);
        deadlineTimer = null;
      }
      resolve(res);
    };

    const startHedge = () => {
      if (settled || hedgeStarted) return;
      hedgeStarted = true;
      pendingCount += 1;
      callAnalyzeModel('gemini-3.5-flash-lite', false, Math.max(2400, budgetMs - 2200))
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

    deadlineTimer = setTimeout(() => {
      const mapped = mapGeminiError(lastErr || new Error('Request timeout after 8.2s'));
      finish({ status: mapped.status, body: { error: mapped.message } });
    }, budgetMs);

    hedgeTimer = setTimeout(startHedge, Math.min(2500, Math.floor(budgetMs * 0.48)));

    callAnalyzeModel('gemini-4-hydrogen', true, Math.min(5400, budgetMs))
      .then(finish)
      .catch((err) => {
        lastErr = err;
        pendingCount -= 1;
        const mapped = mapGeminiError(err);
        if (mapped.isBadKey) {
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
  };

  const overallStart = Date.now();
  const TOTAL_BUDGET_MS = 8700;
  let lastResult: TradeAnalyzeResult = {
    status: 500,
    body: { error: 'Gemini analysis failed.' }
  };

  const badKeys = new Set<string>();
  const maxAttempts = Math.max(3, orderedKeys.length * 2);

  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    const candidatePool = orderedKeys.filter((k) => !badKeys.has(k));
    if (candidatePool.length === 0) break;

    const elapsed = Date.now() - overallStart;
    const remaining = TOTAL_BUDGET_MS - elapsed;
    if (remaining < 1800 && attempt > 0) break;

    const currentKey = candidatePool[attempt % candidatePool.length];
    const perKeyBudget = Math.max(2200, Math.min(5400, remaining));
    const result = await runAnalyzeWithKey(currentKey, perKeyBudget);
    if (result.status === 200) {
      markKeySuccess(currentKey);
      return result;
    }

    lastResult = result;
    const failureKind = classifyStatusFailure(result.status, result.body.error);
    if (failureKind === 'invalid_key') {
      badKeys.add(currentKey);
      markKeyFailure(currentKey, 'invalid_key');
      continue;
    }
    if (failureKind === 'rate_limit') {
      markKeyFailure(currentKey, 'rate_limit');
      if (candidatePool.length > 1) {
        continue;
      }
      if (attempt >= 1) break;
    } else if (failureKind !== 'transient') {
      break;
    }

    const backoffBase = attempt === 0 ? 450 : attempt === 1 ? 850 : 1200;
    const delayMs = backoffBase + Math.floor(Math.random() * 240);
    const remainingAfterAttempt = TOTAL_BUDGET_MS - (Date.now() - overallStart);
    if (remainingAfterAttempt - delayMs < 1800) break;
    await new Promise((r) => setTimeout(r, delayMs));
  }

  return lastResult;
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
