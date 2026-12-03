import 'dotenv/config';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import {
  classifyStatusFailure,
  clearKeyCooldowns,
  getPrioritizedKeyPool,
  getServerEnvGeminiKeys,
  isModelCooledDown,
  looksLikeGeminiKey,
  markKeyFailure,
  markKeySuccess,
  markModelCooldown,
  parseGeminiKeyList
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

function mapGeminiError(err: unknown): { status: number; message: string; isBadKey: boolean } {
  const raw = err instanceof Error ? err.message : String(err);
  const statusMatch = /\b(400|401|403|404|429|500|502|503|504)\b/.exec(raw);
  const httpStatus = statusMatch ? Number(statusMatch[1]) : 500;
  const lower = raw.toLowerCase();

  const isExplicitInvalidKey =
    lower.includes('api_key_invalid') ||
    lower.includes('api key not valid') ||
    lower.includes('invalid api key') ||
    lower.includes('api key expired') ||
    lower.includes('access_token_type_unsupported') ||
    httpStatus === 401 ||
    (httpStatus === 403 && (lower.includes('key') || lower.includes('permission')));

  if (isExplicitInvalidKey) {
    return {
      status: httpStatus === 500 ? 401 : httpStatus,
      message: 'API Key সঠিক নয় বা মেয়াদ শেষ। সঠিক Gemini API Key দিয়ে আবার Confirm করুন।',
      isBadKey: true
    };
  }
  if (httpStatus === 429 || lower.includes('resource_exhausted') || lower.includes('quota') || lower.includes('rate-limit') || lower.includes('exceeded')) {
    return {
      status: 429,
      message: 'এই API Key-এর ফ্রি লিমিট (429) শেষ হয়েছে। Google AI Studio-তে "New Project"-এ নতুন Key তৈরি করে সেটিংসে (⚙) দিন।',
      isBadKey: false
    };
  }
  if (
    lower.includes('abort') ||
    lower.includes('timeout') ||
    httpStatus === 502 ||
    httpStatus === 503 ||
    httpStatus === 504 ||
    lower.includes('unavailable')
  ) {
    return {
      status: lower.includes('abort') || lower.includes('timeout') ? 504 : httpStatus === 502 ? 502 : 503,
      message: 'সার্ভারে সাময়িক চাপ বেশি — অনুগ্রহ করে আবার স্ক্যান দিন।',
      isBadKey: false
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
  return { status: httpStatus, message: cleanMsg || 'Gemini analysis failed.', isBadKey: false };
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

  const serverKeys = getServerEnvGeminiKeys();
  if (mode === 'status') {
    return {
      status: 200,
      body: {
        ok: true,
        serverConfigured: serverKeys.length > 0,
        keyCount: serverKeys.length
      }
    };
  }

  const clientKeys = parseGeminiKeyList(payload?.apiKey, payload?.apiKeys);

  if (mode === 'verify') {
    const keysToCheck = clientKeys.length > 0 ? clientKeys : serverKeys;
    if (keysToCheck.length === 0) {
      return {
        status: 400,
        body: { error: 'আপনার নিজের Gemini API Key দিন এবং Confirm করুন।' }
      };
    }

    let lastVerifyErr: { status: number; message: string; isBadKey: boolean } | null = null;
    let validCount = 0;

    for (const candidateKey of keysToCheck) {
      let verifyTimer: ReturnType<typeof setTimeout> | null = null;
      try {
        const verifyAi = new GoogleGenAI({
          apiKey: candidateKey,
          httpOptions: { headers: { 'User-Agent': 'aistudio-build' } }
        });
        await Promise.race([
          verifyAi.models.list({ config: { pageSize: 1 } }),
          new Promise<never>((_, reject) => {
            verifyTimer = setTimeout(() => reject(new Error('Verification timeout')), 4000);
          })
        ]);
        markKeySuccess(candidateKey);
        clearKeyCooldowns(candidateKey);
        validCount += 1;
        break;
      } catch (err) {
        const mapped = mapGeminiError(err);
        lastVerifyErr = mapped;
        if (mapped.isBadKey && candidateKey.startsWith('AQ.')) {
          try {
            const vxAi = new GoogleGenAI({
              apiKey: candidateKey,
              vertexai: true,
              httpOptions: { headers: { 'User-Agent': 'aistudio-build' } }
            });
            await Promise.race([
              vxAi.models.generateContent({
                model: 'gemini-2.5-flash-lite',
                contents: 'OK',
                config: { maxOutputTokens: 2, thinkingConfig: { thinkingBudget: 0 } }
              }),
              new Promise<never>((_, reject) => {
                setTimeout(() => reject(new Error('Verification timeout')), 3500);
              })
            ]);
            markKeySuccess(candidateKey);
            clearKeyCooldowns(candidateKey);
            validCount += 1;
            break;
          } catch (vxErr) {
            const vxMapped = mapGeminiError(vxErr);
            lastVerifyErr = vxMapped;
            if (!vxMapped.isBadKey) {
              clearKeyCooldowns(candidateKey);
              validCount += 1;
              break;
            }
          }
        }
        if (!mapped.isBadKey && looksLikeGeminiKey(candidateKey)) {
          clearKeyCooldowns(candidateKey);
          validCount += 1;
          break;
        }
      } finally {
        if (verifyTimer) clearTimeout(verifyTimer);
      }
    }

    if (validCount > 0) {
      return { status: 200, body: { ok: true, keyCount: keysToCheck.length } };
    }
    return {
      status: lastVerifyErr?.status || 400,
      body: { error: lastVerifyErr?.message || 'API Key সঠিক নয়। সঠিক Gemini API Key দিন।' }
    };
  }

  const orderedKeys = getPrioritizedKeyPool(payload?.apiKey, payload?.apiKeys);
  if (orderedKeys.length === 0) {
    return {
      status: 400,
      body: {
        error: 'আপনার নিজের Gemini API Key দিন অথবা সার্ভারে GEMINI_API_KEYS সেট করুন।'
      }
    };
  }

  const marketPrompt = summarizeMarketInput(payload);

  const isModelNotFoundErr = (err: unknown): boolean => {
    const raw = (err instanceof Error ? err.message : String(err)).toLowerCase();
    return (
      /\b404\b/.test(raw) ||
      raw.includes('not_found') ||
      raw.includes('not found') ||
      raw.includes('is not supported for generatecontent')
    );
  };

  const ANALYZE_MODELS: Array<{ model: string; mode: 'flash25' | 'lite3' | 'hydrogen' }> = [
    { model: 'gemini-2.5-flash-lite', mode: 'flash25' },
    { model: 'gemini-3.1-flash-lite', mode: 'lite3' },
    { model: 'gemini-2.5-flash', mode: 'flash25' },
    { model: 'gemini-4-hydrogen', mode: 'hydrogen' }
  ];

  const runAnalyzeWithKey = async (activeKey: string, budgetMs: number): Promise<TradeAnalyzeResult> => {
    const stdAi = new GoogleGenAI({
      apiKey: activeKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build'
        }
      }
    });

    const isAqKey = activeKey.startsWith('AQ.');
    let vertexAi: GoogleGenAI | null = null;
    const getVertexAi = () => {
      if (!vertexAi) {
        vertexAi = new GoogleGenAI({
          apiKey: activeKey,
          vertexai: true,
          httpOptions: {
            headers: {
              'User-Agent': 'aistudio-build'
            }
          }
        });
      }
      return vertexAi;
    };

    const callAnalyzeModel = async (
      model: string,
      mode: 'lite3' | 'hydrogen' | 'flash25',
      timeoutMs: number,
      useVertex = false
    ): Promise<TradeAnalyzeResult> => {
      const client = useVertex ? getVertexAi() : stdAi;
      const response = await client.models.generateContent({
        model,
        contents: marketPrompt,
        config: {
          abortSignal: AbortSignal.timeout(timeoutMs),
          ...(mode === 'hydrogen'
            ? { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } }
            : mode === 'lite3'
            ? {
                temperature: 0.1,
                maxOutputTokens: 160,
                thinkingConfig: { thinkingLevel: ThinkingLevel.MINIMAL }
              }
            : {
                temperature: 0.1,
                maxOutputTokens: 160,
                thinkingConfig: { thinkingBudget: 0 }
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
        }
      });

      const rawText = cleanJsonResponseText(response.text ?? '');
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

    const startMs = Date.now();
    let lastErr: unknown = null;
    const recordErr = (err: unknown) => {
      if (!lastErr || isModelNotFoundErr(lastErr)) {
        lastErr = err;
      }
    };

    const available = ANALYZE_MODELS.filter((m) => !isModelCooledDown(activeKey, m.model));
    const modelsToTry =
      available.length > 0
        ? available
        : [
            { model: 'gemini-2.5-flash-lite', mode: 'flash25' as const },
            { model: 'gemini-2.5-flash', mode: 'flash25' as const }
          ];

    let vertexTried = false;

    for (const m of modelsToTry) {
      const remaining = budgetMs - (Date.now() - startMs);
      if (remaining < 1100) break;
      const attemptTimeout = Math.max(1400, Math.min(3400, remaining));

      try {
        return await callAnalyzeModel(m.model, m.mode, attemptTimeout, false);
      } catch (err) {
        recordErr(err);

        if (isModelNotFoundErr(err)) {
          markModelCooldown(activeKey, m.model, 'not_found');
          continue;
        }

        const mapped = mapGeminiError(err);

        if (mapped.isBadKey) {
          if (isAqKey && !vertexTried) {
            vertexTried = true;
            for (const vxModel of ['gemini-2.5-flash-lite', 'gemini-2.5-flash']) {
              const vxLeft = budgetMs - (Date.now() - startMs);
              if (vxLeft < 1100) break;
              try {
                return await callAnalyzeModel(vxModel, 'flash25', Math.max(1400, Math.min(3400, vxLeft)), true);
              } catch (vErr) {
                recordErr(vErr);
                const vMapped = mapGeminiError(vErr);
                if (vMapped.status === 429) {
                  markModelCooldown(activeKey, vxModel, 'rate_limit');
                  continue;
                }
                if (vMapped.isBadKey) {
                  return { status: vMapped.status, body: { error: vMapped.message } };
                }
              }
            }
            const mErr = mapGeminiError(lastErr || err);
            return { status: mErr.status, body: { error: mErr.message } };
          }
          return { status: mapped.status, body: { error: mapped.message } };
        }

        if (mapped.status === 429) {
          markModelCooldown(activeKey, m.model, 'rate_limit');
          continue;
        }

        if (
          mapped.status === 502 ||
          mapped.status === 503 ||
          mapped.status === 504 ||
          mapped.status === 500
        ) {
          continue;
        }

        return { status: mapped.status, body: { error: mapped.message } };
      }
    }

    const finalMapped = mapGeminiError(lastErr || new Error('Request timeout'));
    return { status: finalMapped.status, body: { error: finalMapped.message } };
  };

  const overallStart = Date.now();
  let lastResult: TradeAnalyzeResult = {
    status: 500,
    body: { error: 'Gemini analysis failed.' }
  };

  for (let i = 0; i < orderedKeys.length; i++) {
    const elapsed = Date.now() - overallStart;
    const remaining = 9000 - elapsed;
    if (remaining < 1200 && i > 0) break;
    const perKeyBudget =
      orderedKeys.length > 1
        ? Math.max(2200, Math.min(4400, remaining))
        : Math.max(2500, Math.min(8600, remaining));
    const currentKey = orderedKeys[i];
    const result = await runAnalyzeWithKey(currentKey, perKeyBudget);
    if (result.status === 200) {
      markKeySuccess(currentKey);
      return result;
    }
    lastResult = result;
    const failureKind = classifyStatusFailure(result.status, result.body.error);
    if (failureKind === 'rate_limit' || failureKind === 'invalid_key') {
      markKeyFailure(currentKey, failureKind);
      continue;
    }
    if (
      i < orderedKeys.length - 1 &&
      (result.status === 502 || result.status === 503 || result.status === 504 || result.status === 404 || result.status === 500)
    ) {
      continue;
    }
    break;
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
