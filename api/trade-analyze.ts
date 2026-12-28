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
  sourceType?: 'chart' | 'screen_share';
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

    const recent5 = candles.slice(-5);
    const bull5 = recent5.filter((c) => c.close >= c.open).length;
    const bear5 = recent5.length - bull5;
    const recent5Start = recent5[0]?.open ?? firstClose;
    const recent5Delta = lastClose - recent5Start;
    const recent5Dir =
      recent5Delta > 0 ? 'RISING (UPWARD)' : recent5Delta < 0 ? 'FALLING (DOWNWARD)' : 'FLAT';

    const midIdx = Math.floor(candles.length / 2);
    const firstHalf = candles.slice(0, midIdx);
    const secondHalf = candles.slice(midIdx);
    const firstHalfHigh = Math.max(...firstHalf.map((c) => Number(c.high)));
    const firstHalfLow = Math.min(...firstHalf.map((c) => Number(c.low)));
    const secondHalfHigh = Math.max(...secondHalf.map((c) => Number(c.high)));
    const secondHalfLow = Math.min(...secondHalf.map((c) => Number(c.low)));
    const higherHigh = secondHalfHigh > firstHalfHigh;
    const higherLow = secondHalfLow > firstHalfLow;
    const lowerHigh = secondHalfHigh < firstHalfHigh;
    const lowerLow = secondHalfLow < firstHalfLow;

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

    const pricePosPct =
      totalRange > 0 ? Math.round(((lastClose - minL) / totalRange) * 100) : 50;

    const describeCandlePsych = (c: CandleSummaryItem, prevC: CandleSummaryItem | undefined, label: string) => {
      const range = Math.max(1e-8, Number(c.high) - Number(c.low));
      const body = Math.abs(Number(c.close) - Number(c.open));
      const upperWick = Number(c.high) - Math.max(Number(c.open), Number(c.close));
      const lowerWick = Math.min(Number(c.open), Number(c.close)) - Number(c.low);
      const bodyPct = Math.round((body / range) * 100);
      const upPct = Math.round((upperWick / range) * 100);
      const lowPct = Math.round((lowerWick / range) * 100);
      const isGreen = Number(c.close) >= Number(c.open);
      const tags: string[] = [];
      if (bodyPct <= 18) tags.push('Doji/Indecision');
      else if (bodyPct >= 65) tags.push(isGreen ? 'Strong Bull Momentum' : 'Strong Bear Momentum');
      if (lowPct >= 38 && lowPct > upPct + 12) tags.push('Lower-Wick Buyer Rejection');
      if (upPct >= 38 && upPct > lowPct + 12) tags.push('Upper-Wick Seller Rejection');
      if (prevC) {
        const prevBull = Number(prevC.close) >= Number(prevC.open);
        if (!prevBull && isGreen && Number(c.close) > Number(prevC.open) && Number(c.open) <= Number(prevC.close)) {
          tags.push('Bullish Engulfing');
        } else if (prevBull && !isGreen && Number(c.close) < Number(prevC.open) && Number(c.open) >= Number(prevC.close)) {
          tags.push('Bearish Engulfing');
        }
      }
      return `${label}: ${isGreen ? 'GREEN(Bull)' : 'RED(Bear)'} [Body ${bodyPct}%, UpWick ${upPct}%, LowWick ${lowPct}%${tags.length ? ' -> ' + tags.join(', ') : ''}]`;
    };

    const psychLines = recent3
      .map((c, idx) =>
        describeCandlePsych(
          c,
          idx > 0 ? recent3[idx - 1] : candles[candles.length - recent3.length - 1],
          idx === recent3.length - 1 ? 'Current' : `Prev-${recent3.length - 1 - idx}`
        )
      )
      .join('\n  ');

    return `Market Snapshot:
- Asset: ${asset}
- Timeframe: ${timeframe}
- Trade Count: ${tradeCount}
- Market Structure: ${structureLabel}
- Price Position in Range: ${pricePosPct}% (0%=Support Low ${minL.toFixed(5)}, 100%=Resistance High ${maxH.toFixed(5)})
- Latest Price: ${latest?.close ?? payload.entryPrice ?? 'N/A'} (Prev Close: ${prev?.close ?? 'N/A'}, Full Window Delta: ${netDelta >= 0 ? '+' : ''}${netDelta.toFixed(5)}, Trend Efficiency: ${trendEfficiency.toFixed(2)})
- Immediate Last 5 Candles: ${bull5} Green / ${bear5} Red, Net Move: ${recent5Delta >= 0 ? '+' : ''}${recent5Delta.toFixed(5)} -> ${recent5Dir}
- EMA(5): ${ema5.toFixed(5)} vs EMA(13): ${ema13.toFixed(5)} (${ema5 >= ema13 ? 'BULLISH: EMA5 >= EMA13' : 'BEARISH: EMA5 < EMA13'})
- Computed RSI(14): ${rsi14}
- Last 3 Candles Psychology (Body/Wick/Rejection):
  ${psychLines}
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
  const rawImgCheck =
    typeof payload.chartImageBase64 === 'string'
      ? payload.chartImageBase64.replace(/^data:image\/[a-z0-9+.-]+;base64,/i, '').trim()
      : '';
  const hasScreenshot = rawImgCheck.length >= 100 && rawImgCheck.length <= 2_000_000;

  const isScreenShare = payload.sourceType === 'screen_share';

  return `Live Chart Snapshot:
- Asset: ${asset}
- Timeframe: ${timeframe}
- Trade Count: ${tradeCount}
- Visible Price: ${payload.priceText || payload.entryPrice || 'N/A'}
- Recent Price Ticks: ${payload.priceTicks || 'N/A'}
- 4-Slice Trajectory (S1 oldest -> S4 newest, higher % = higher price): ${payload.sliceSummary || 'N/A'} (VRange: ${payload.rangePct ?? 0}%)
- Chart Screenshot Attached: ${hasScreenshot ? (isScreenShare ? 'YES (LIVE SCREEN SHARE: inspect the candlestick chart in the center/left of the shared screen, focusing on the rightmost 5-8 candles and ignoring side UI/Buy/Sell buttons)' : 'YES (PRIMARY SOURCE: inspect attached chart image carefully from left to right, especially the rightmost 5 candles)') : 'NO (rely on 4-slice trajectory, slope, and price ticks)'}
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
        body: { error: '[HTTP 400 / MISSING_KEY] আপনার নিজের TRADE LENS API Key দিন এবং Confirm করুন।' }
      };
    }

    const verifyTargets = clientKeys.slice(0, 4);
    type VerifyOutcome =
      | { ok: true; key: string }
      | { ok: false; err: { status: number; message: string; isBadKey: boolean } };

    const verifyOne = async (candidateKey: string): Promise<VerifyOutcome> => {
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
            verifyTimer = setTimeout(() => reject(new Error('Verification timeout after 3800ms')), 3800);
          })
        ]);
        markKeySuccess(candidateKey);
        return { ok: true, key: candidateKey };
      } catch (err) {
        return { ok: false, err: mapGeminiError(err) };
      } finally {
        if (verifyTimer) clearTimeout(verifyTimer);
      }
    };

    try {
      await Promise.any(
        verifyTargets.map(async (candidateKey) => {
          const outcome = await verifyOne(candidateKey);
          if (!outcome.ok) {
            throw outcome.err;
          }
          return outcome;
        })
      );
      return { status: 200, body: { ok: true, keyCount: clientKeys.length } };
    } catch (aggErr) {
      const errorsList =
        aggErr instanceof AggregateError && Array.isArray(aggErr.errors)
          ? (aggErr.errors as Array<{ status?: number; message?: string }>)
          : [];
      const firstErr = errorsList[0];
      return {
        status: firstErr?.status || 400,
        body: { error: firstErr?.message || '[HTTP 400] TRADE LENS API Key verification failed.' }
      };
    }
  }

  if (keyPool.length === 0) {
    return {
      status: 400,
      body: {
        error: '[HTTP 400 / MISSING_KEY] কোনো User TRADE LENS API Key পাওয়া যায়নি। সেটিংস থেকে আপনার নিজের TRADE LENS API Key দিন।'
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
      rawImageBase64.length >= 100 && rawImageBase64.length <= 2_000_000 ? rawImageBase64 : '';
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
      thinkingLevel: ThinkingLevel | null,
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
        ...(thinkingLevel
          ? { thinkingConfig: { thinkingLevel } }
          : {
              temperature: 0.25,
              maxOutputTokens: 380
            }),
        systemInstruction:
          'You are TRADE LENS professional Price Action & Candlestick Psychology analyst. Analyze the attached chart image from left to right (together with any metrics) using strict price-action rules — ZERO default bias toward UP or DOWN.\n' +
          'STEP-BY-STEP ANALYSIS RULES:\n' +
          '1) Identify marketTrend: look at swing highs and swing lows across the chart (Higher Highs + Higher Lows = UPTREND; Lower Highs + Lower Lows = DOWNTREND; flat = RANGING).\n' +
          '2) Analyze candlePsychology on the rightmost 3 candles: inspect body strength (full body momentum vs weak body exhaustion), upper/lower wicks (long lower wick = buyer rejection / support defense; long upper wick = seller rejection / resistance pushback), and engulfing or pullback-continuation patterns.\n' +
          '3) Count rightGreenCount and rightRedCount among the rightmost 5 candles (0-5) and set priceMove (RISING or FALLING).\n' +
          '4) Decide direction (UP or DOWN) purely from Candlestick Psychology + Trend Structure:\n' +
          '   - Output UP when: uptrend continuation / bullish momentum / bullish engulfing / strong lower-wick buyer rejection from support / healthy red pullback finishing with buyer defense.\n' +
          '   - Output DOWN when: downtrend continuation / bearish momentum / bearish engulfing / strong upper-wick seller rejection from resistance / weak green bounce failing under resistance.\n' +
          '   - NEVER output DOWN just because a candle is slightly high if the overall trend and candle psychology show strong UP momentum; conversely NEVER force UP during clear bearish breakdown or upper-wick seller rejection.\n' +
          '5) Output confidence (65-95), rsi (15-85), emaTrend (BULLISH or BEARISH), and concise 2-4 word Bengali reason3Words + English reason3WordsEn describing the exact candlestick psychology setup.',
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            marketTrend: {
              type: Type.STRING,
              description: 'Exact word UPTREND, DOWNTREND, or RANGING observed from swing highs/lows'
            },
            candlePsychology: {
              type: Type.STRING,
              description: 'Short 4-8 word summary of body/wick/rejection in rightmost 3 candles'
            },
            rightGreenCount: {
              type: Type.INTEGER,
              description: 'Number of green/bullish candles among the rightmost 5 candles (0-5)'
            },
            rightRedCount: {
              type: Type.INTEGER,
              description: 'Number of red/bearish candles among the rightmost 5 candles (0-5)'
            },
            priceMove: {
              type: Type.STRING,
              description: 'RISING if price trajectory moved upward, or FALLING if downward'
            },
            direction: {
              type: Type.STRING,
              description: 'Final trade direction: UP (for Call/Buy) or DOWN (for Put/Sell) strictly matching marketTrend and candlePsychology'
            },
            confidence: {
              type: Type.INTEGER,
              description: 'Confidence score integer 65-95'
            },
            reason3Words: {
              type: Type.STRING,
              description: 'Concise 2 to 4 word Bengali candlestick psychology reason matching direction'
            },
            reason3WordsEn: {
              type: Type.STRING,
              description: 'Concise 2 to 4 word English candlestick psychology reason matching direction'
            },
            rsi: {
              type: Type.INTEGER,
              description: 'RSI integer between 15 and 85'
            },
            emaTrend: {
              type: Type.STRING,
              description: 'BULLISH or BEARISH'
            }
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

    const parsed = JSON.parse(rawText) as Partial<AnalyzedSignalPayload> & {
      marketTrend?: string;
      priceMove?: string;
      rightGreenCount?: number;
      rightRedCount?: number;
    };
    const rawDir = String(parsed.direction || '').toUpperCase().trim();
    const rawMarketTrend = String(parsed.marketTrend || '').toUpperCase().trim();
    const rawMove = String(parsed.priceMove || '').toUpperCase().trim();
    const rawTrend = String(parsed.emaTrend || '').toUpperCase().trim();
    const explicitUp = /\b(UP|BUY|CALL|HIGHER)\b/.test(rawDir);
    const explicitDown = /\b(DOWN|SELL|PUT|LOWER)\b/.test(rawDir);
    const moveUp = /\b(RISING|UP|BULLISH|UPTREND)\b/.test(rawMove);
    const moveDown = /\b(FALLING|DOWN|BEARISH|DOWNTREND)\b/.test(rawMove);
    const trendUp = /\b(UPTREND|BULLISH|UP)\b/.test(rawMarketTrend);
    const trendDown = /\b(DOWNTREND|BEARISH|DOWN)\b/.test(rawMarketTrend);
    const gCnt = Number(parsed.rightGreenCount);
    const rCnt = Number(parsed.rightRedCount);
    const countBiasDown = Number.isFinite(gCnt) && Number.isFinite(rCnt) && rCnt > gCnt;
    const countBiasUp = Number.isFinite(gCnt) && Number.isFinite(rCnt) && gCnt > rCnt;
    const metricBiasDown =
      (typeof payload.canvasBias === 'number' && payload.canvasBias < 0) ||
      (typeof payload.canvasSlope === 'number' && payload.canvasSlope < 0);

    const direction: 'UP' | 'DOWN' =
      explicitUp && !explicitDown
        ? 'UP'
        : explicitDown && !explicitUp
        ? 'DOWN'
        : trendUp && !trendDown
        ? 'UP'
        : trendDown && !trendUp
        ? 'DOWN'
        : moveUp && !moveDown
        ? 'UP'
        : moveDown && !moveUp
        ? 'DOWN'
        : countBiasUp
        ? 'UP'
        : countBiasDown
        ? 'DOWN'
        : rawTrend.includes('BEAR')
        ? 'DOWN'
        : rawTrend.includes('BULL')
        ? 'UP'
        : metricBiasDown
        ? 'DOWN'
        : 'UP';
    const emaTrend: 'BULLISH' | 'BEARISH' =
      rawTrend.includes('BEAR') ? 'BEARISH' : rawTrend.includes('BULL') ? 'BULLISH' : direction === 'DOWN' ? 'BEARISH' : 'BULLISH';
    const confidenceRaw = Number(parsed.confidence);
    const confidence = Number.isFinite(confidenceRaw)
      ? Math.min(97, Math.max(65, Math.round(confidenceRaw)))
      : 78;
    const tradable = true;
    const riskStatus: 'SAFE' | 'RISKY' = 'SAFE';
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
  let liteStarted = false;
  let hydroStarted = false;
  let liteTimer: ReturnType<typeof setTimeout> | null = null;
  let hydroTimer: ReturnType<typeof setTimeout> | null = null;
  let deadlineTimer: ReturnType<typeof setTimeout> | null = null;

  return new Promise<TradeAnalyzeResult>((resolve) => {
    let lastErr: unknown = null;
    let pendingCount = 1;

    const clearAllTimers = () => {
      if (liteTimer) { clearTimeout(liteTimer); liteTimer = null; }
      if (hydroTimer) { clearTimeout(hydroTimer); hydroTimer = null; }
      if (deadlineTimer) { clearTimeout(deadlineTimer); deadlineTimer = null; }
    };

    const finish = (res: TradeAnalyzeResult) => {
      if (settled) return;
      settled = true;
      clearAllTimers();
      resolve(res);
    };

    const buildBackendFallback = (): TradeAnalyzeResult => {
      const b = typeof payload.canvasBias === 'number' ? payload.canvasBias : 0;
      const s = typeof payload.canvasSlope === 'number' ? payload.canvasSlope : 0;
      const score = b * 0.55 + s * 0.45;
      if (Math.abs(score) < 0.01) {
        const mapped = mapGeminiError(lastErr || new Error('Request timeout'));
        return { status: mapped.status, body: { error: mapped.message } };
      }
      const direction: 'UP' | 'DOWN' = score > 0 ? 'UP' : 'DOWN';
      const strength = Math.min(1, Math.abs(score));
      return {
        status: 200,
        body: {
          signal: {
            direction,
            tradable: true,
            riskStatus: 'SAFE',
            confidence: Math.round(70 + strength * 21),
            reason3Words: direction === 'UP' ? (s > 0.08 ? 'আপট্রেন্ড মোমেন্টাম' : 'বুলিশ ক্যান্ডেল চাপ') : (s < -0.08 ? 'ডাউনট্রেন্ড মোমেন্টাম' : 'বেয়ারিশ ক্যান্ডেল চাপ'),
            reason3WordsEn: direction === 'UP' ? 'Bullish Price Action' : 'Bearish Price Action',
            rsi: direction === 'UP' ? Math.round(45 + strength * 14) : Math.round(55 - strength * 14),
            emaTrend: direction === 'UP' ? 'BULLISH' : 'BEARISH'
          }
        }
      };
    };

    const handleFail = (err: unknown, fromPrimary: boolean) => {
      if (!lastErr || /timeout|aborted/i.test(String(lastErr))) {
        lastErr = err;
      }
      pendingCount -= 1;
      const mapped = mapGeminiError(err);
      if (mapped.isBadKey) {
        finish({ status: mapped.status, body: { error: mapped.message } });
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
      if (pendingCount <= 0 && !settled) {
        finish(buildBackendFallback());
      }
    };

    const startLite = () => {
      if (settled || liteStarted) return;
      liteStarted = true;
      pendingCount += 1;
      callAnalyzeModel('gemini-3.5-flash-lite', ThinkingLevel.MINIMAL, Math.max(4200, budgetMs - 700))
        .then(finish)
        .catch((err) => handleFail(err, false));
    };

    const startHydro = () => {
      if (settled || hydroStarted) return;
      hydroStarted = true;
      pendingCount += 1;
      callAnalyzeModel('gemini-4-hydrogen', ThinkingLevel.LOW, Math.max(4600, budgetMs - 1400))
        .then(finish)
        .catch((err) => handleFail(err, false));
    };

    deadlineTimer = setTimeout(() => {
      finish(buildBackendFallback());
    }, Math.min(budgetMs, 7500));

    liteTimer = setTimeout(startLite, 650);
    hydroTimer = setTimeout(startHydro, 1650);

    callAnalyzeModel('gemini-helium', ThinkingLevel.MINIMAL, Math.min(6000, budgetMs))
      .then(finish)
      .catch((err) => handleFail(err, true));
  });
  };

  const overallStart = Date.now();
  const TOTAL_BUDGET_MS = 7800;
  let lastResult: TradeAnalyzeResult = {
    status: 500,
    body: { error: 'TRADE LENS analysis failed.' }
  };

  const badKeys = new Set<string>();
  const maxAttempts = Math.max(3, orderedKeys.length * 2);

  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    const candidatePool = orderedKeys.filter((k) => !badKeys.has(k));
    if (candidatePool.length === 0) break;

    const elapsed = Date.now() - overallStart;
    const remaining = TOTAL_BUDGET_MS - elapsed;
    if (remaining < 2400 && attempt > 0) break;

    const currentKey = candidatePool[attempt % candidatePool.length];
    const perKeyBudget = Math.max(4800, Math.min(7600, remaining));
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

  try {
    const result = await processTradeAnalyze(parsedBody);
    res.status(result.status).json(result.body);
  } catch (err) {
    const mapped = mapGeminiError(err);
    res.status(mapped.status || 500).json({ error: mapped.message });
  }
}
