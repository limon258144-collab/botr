import 'dotenv/config';
import { FunctionDeclaration, GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import {
  classifyStatusFailure,
  getOrderedKeyPool,
  markKeyFailure,
  markKeySuccess,
  resolveKeyPool
} from './gemini-keys.ts';

export interface TradingTalkHistoryItem {
  sender: 'user' | 'bot';
  text: string;
}

export interface TradingTalkTradeContext {
  direction?: 'UP' | 'DOWN';
  timeframe?: string;
  tradeCount?: number;
  confidence?: number;
  asset?: string;
  entryPrice?: number;
  reason3Words?: string;
  reason3WordsEn?: string;
  rsi?: number;
  emaTrend?: 'BULLISH' | 'BEARISH';
}

export interface TradingCurrentStateContext {
  asset?: string;
  price?: number;
  timeframe?: string;
  tradeCount?: number;
  autoTrade?: boolean;
  tradeAmount?: number;
}

export interface TradingTalkRequestBody {
  message?: string;
  apiKey?: string;
  apiKeys?: string[];
  lang?: 'bn' | 'en';
  lastTrade?: TradingTalkTradeContext | null;
  currentState?: TradingCurrentStateContext | null;
  history?: TradingTalkHistoryItem[];
}

export interface TradingToolCallPayload {
  id?: string;
  name: string;
  args: Record<string, unknown>;
}

export interface TradingTalkResult {
  status: number;
  body: {
    reply?: string;
    toolCalls?: TradingToolCallPayload[];
    error?: string;
  };
}

export const TRADING_TOOL_DECLARATIONS: FunctionDeclaration[] = [
  {
    name: 'scan_market',
    description:
      'Immediately scan and analyze the current live chart with AI, get an UP or DOWN signal, and execute the trade if autoTrade is enabled. Call this whenever the user asks to scan the market, analyze, give a signal, or take an AI trade.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        timeframe: {
          type: Type.STRING,
          description: 'Optional timeframe override: 5s, 10s, 15s, 20s, 30s, or 1m'
        },
        tradeCount: {
          type: Type.INTEGER,
          description:
            'Optional number of trades between 1 and 5. Always extract from words like একটা/1, দুইটা/২টা/2, তিনটা/৩টা/3, চারটা/৪টা/4, পাঁচটা/৫টা/5.'
        },
        autoTrade: {
          type: Type.BOOLEAN,
          description: 'Optional override for auto-trade execution (true to place trade automatically)'
        }
      }
    }
  },
  {
    name: 'change_market',
    description:
      'Switch the active trading market/pair on the chart terminal. Supports EUR/USD (OTC), GBP/JPY (OTC), USD/JPY (OTC), AUD/USD (OTC), BTC/USD, XAU/USD, or "next" to cycle to the next market.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        asset: {
          type: Type.STRING,
          description:
            'Target asset symbol or alias (e.g. "EUR/USD (OTC)", "GBP/JPY (OTC)", "USD/JPY (OTC)", "AUD/USD (OTC)", "BTC/USD", "XAU/USD", "bitcoin", "gold", "next")'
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
      type: Type.OBJECT,
      properties: {
        timeframe: {
          type: Type.STRING,
          description: 'Timeframe: 5s, 10s, 15s, 20s, 30s, or 1m'
        },
        tradeCount: {
          type: Type.INTEGER,
          description: 'Number of trades from 1 to 5'
        },
        autoTrade: {
          type: Type.BOOLEAN,
          description: 'Enable (true) or disable (false) auto-trade'
        },
        tradeAmount: {
          type: Type.NUMBER,
          description: 'Trade amount in USD (e.g., 10, 25, 50, 100)'
        }
      }
    }
  },
  {
    name: 'place_manual_trade',
    description:
      'Immediately place a direct UP (BUY/CALL) or DOWN (SELL/PUT) trade on the current market without waiting.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        direction: {
          type: Type.STRING,
          description: 'Strictly UP or DOWN'
        },
        tradeCount: {
          type: Type.INTEGER,
          description:
            'Number of trades (1-5). Extract from Bengali/English numbers like একটা=1, দুইটা=2, তিনটা=3, চারটা=4, পাঁচটা=5.'
        }
      },
      required: ['direction']
    }
  },
  {
    name: 'get_market_status',
    description:
      'Fetch the current active market pair, live price, timeframe, trade count, auto-trade mode, and last trade analysis.',
    parameters: {
      type: Type.OBJECT,
      properties: {}
    }
  }
];

export function buildTradingSystemInstruction(
  lang: 'bn' | 'en',
  lastTrade: TradingTalkTradeContext | null | undefined,
  currentState?: TradingCurrentStateContext | null | undefined
): string {
  const stateSummary = currentState
    ? `Active Terminal State:
- Selected Market: ${currentState.asset || 'EUR/USD (OTC)'}
- Live Price: ${currentState.price ?? 'N/A'}
- Timeframe: ${currentState.timeframe || '5s'}
- Trade Count: ${currentState.tradeCount ?? 1}
- Auto Trade: ${currentState.autoTrade === false ? 'OFF' : 'ON'}
- Trade Amount: $${currentState.tradeAmount ?? 25}`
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
    return `TRADE LENS fast trading assistant. Trading topics only; off-topic reply: "I only discuss trading and execute trading commands—please give a trading command or question."
CRITICAL: Always emit the function tool call immediately for action commands—never just say "scanning" or "placing trades" without calling the tool:
- scan/analyze/signal/take N trades: call scan_market (autoTrade:true, tradeCount 1-5, timeframe if given).
- switch market + scan/trade: call change_market AND scan_market together.
- switch market (BTC, Gold/XAU, EUR/USD, GBP/JPY, USD/JPY, AUD/USD, next): call change_market.
- change timeframe/count/amount/auto-trade: call set_trade_settings.
- direct UP/BUY or DOWN/SELL: call place_manual_trade (tradeCount 1-5).
Reply in 1 short plain-text sentence, no markdown or emojis.
${stateSummary}
${tradeSummary}`;
  }

  return `TRADE LENS ফাস্ট ট্রেডিং অ্যাসিস্ট্যান্ট। শুধু ট্রেডিং নিয়ে কথা বলুন; অপ্রাসঙ্গিক হলে বলুন: "আমি শুধুমাত্র ট্রেডিং নিয়েই কথা বলি ও কাজ করি—অনুগ্রহ করে ট্রেডিং সংক্রান্ত কমান্ড বা প্রশ্ন দিন।"
জরুরি রুলস (অ্যাকশন কমান্ডে অবশ্যই একই সাথে ফাংশন টুল কল করুন, শুধু মুখে বলবেন না):
- "মার্কেট স্ক্যান/অ্যানালাইজ করো", "সিগন্যাল দাও", "ট্রেড করো/নাও": সাথে সাথে scan_market কল করুন (autoTrade:true, একটা=1..পাঁচটা=5 থেকে tradeCount দিন)।
- একই বাক্যে মার্কেট বদল ও স্ক্যান/ট্রেড চাইলে: change_market ও scan_market দুটোই একসাথে কল করুন।
- "মার্কেট চেঞ্জ/BTC/গোল্ড/XAU/EUR/GBP/পরের মার্কেট": change_market কল করুন।
- "টাইমফ্রেম/ট্রেড সংখ্যা (১-৫)/অ্যামাউন্ট/অটো অন-অফ": set_trade_settings কল করুন।
- সরাসরি "UP/DOWN ট্রেড নাও": place_manual_trade কল করুন (tradeCount 1-5)।
১-২টি ছোট বাংলা বাক্যে উত্তর দিন, মার্কডাউন বা ইমোজি নয়।
${stateSummary}
${tradeSummary}`;
}

export async function processTradingTalk(
  payload: TradingTalkRequestBody
): Promise<TradingTalkResult> {
  const message = typeof payload?.message === 'string' ? payload.message.trim() : '';
  if (!message) {
    return { status: 400, body: { error: 'Message is required.' } };
  }

  const keyPool = resolveKeyPool(payload?.apiKey, payload?.apiKeys);
  if (keyPool.length === 0) {
    return {
      status: 400,
      body: {
        error: 'আপনার নিজের Gemini API Key দিয়ে Confirm করুন অথবা সার্ভারে GEMINI_API_KEYS সেট করুন।'
      }
    };
  }

  const lang: 'bn' | 'en' = payload?.lang === 'en' ? 'en' : 'bn';
  const history = Array.isArray(payload?.history) ? payload.history.slice(-4) : [];
  const contents = [
    ...history
      .filter((h) => h && typeof h.text === 'string' && h.text.trim().length > 0)
      .map((h) => ({
        role: h.sender === 'user' ? ('user' as const) : ('model' as const),
        parts: [{ text: h.text.trim() }]
      })),
    {
      role: 'user' as const,
      parts: [{ text: message }]
    }
  ];

  const orderedKeys = getOrderedKeyPool(keyPool);

  const isModelNotFoundErr = (err: unknown): boolean => {
    const raw = (err instanceof Error ? err.message : String(err)).toLowerCase();
    return /\b404\b/.test(raw) || raw.includes('not_found') || raw.includes('not found') || raw.includes('is not supported for generatecontent');
  };

  const runTalkWithKey = (activeKey: string, budgetMs: number): Promise<TradingTalkResult> => {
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

    const callTalkModel = async (
      model: string,
      mode: 'lite3' | 'hydrogen' | 'flash25',
      timeoutMs: number,
      useVertex = false
    ): Promise<TradingTalkResult> => {
      const client = useVertex ? getVertexAi() : stdAi;
      const response = await client.models.generateContent({
        model,
        contents,
        config: {
          abortSignal: AbortSignal.timeout(timeoutMs),
          ...(mode === 'hydrogen'
            ? { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } }
            : mode === 'lite3'
            ? {
                temperature: 0.1,
                maxOutputTokens: 220,
                thinkingConfig: { thinkingLevel: ThinkingLevel.MINIMAL }
              }
            : {
                temperature: 0.1,
                maxOutputTokens: 220,
                thinkingConfig: { thinkingBudget: 0 }
              }),
          systemInstruction: buildTradingSystemInstruction(
            lang,
            payload?.lastTrade,
            payload?.currentState
          ),
          tools: [{ functionDeclarations: TRADING_TOOL_DECLARATIONS }]
        }
      });

      const calls = (response.functionCalls ?? [])
        .filter((c) => c && typeof c.name === 'string')
        .map((c) => ({
          id: c.id,
          name: c.name as string,
          args: (c.args && typeof c.args === 'object' ? c.args : {}) as Record<string, unknown>
        }));

      const reply = (response.text ?? '').trim();
      if (!reply && calls.length === 0) {
        throw new Error('Empty response received from Gemini API.');
      }

      return {
        status: 200,
        body: {
          ...(reply ? { reply } : {}),
          ...(calls.length > 0 ? { toolCalls: calls } : {})
        }
      };
    };

    const mapTalkError = (err: unknown): { res: TradingTalkResult; isBadKey: boolean } => {
      const raw = err instanceof Error ? err.message : String(err);
      const statusMatch = /\b(400|401|403|404|429|500|502|503|504)\b/.exec(raw);
      const httpStatus = statusMatch ? Number(statusMatch[1]) : 500;
      const lower = raw.toLowerCase();

      const isBadKey =
        lower.includes('api_key_invalid') ||
        lower.includes('api key not valid') ||
        lower.includes('invalid api key') ||
        lower.includes('api key expired') ||
        lower.includes('access_token_type_unsupported') ||
        httpStatus === 401 ||
        (httpStatus === 403 && (lower.includes('key') || lower.includes('permission')));

      if (isBadKey) {
        return {
          isBadKey: true,
          res: {
            status: httpStatus === 500 ? 401 : httpStatus,
            body: {
              error:
                lang === 'bn'
                  ? 'API Key সঠিক নয়। সেটিংস (⚙) থেকে সঠিক Gemini API Key দিন।'
                  : 'Invalid API Key. Please update your Gemini API Key in Settings.'
            }
          }
        };
      }

      if (
        httpStatus === 429 ||
        lower.includes('resource_exhausted') ||
        lower.includes('quota') ||
        lower.includes('rate-limit') ||
        lower.includes('exceeded')
      ) {
        return {
          isBadKey: false,
          res: {
            status: 429,
            body: {
              error:
                lang === 'bn'
                  ? 'এই API Key-এর আজকের ফ্রি কোটা (429) শেষ। সেটিংস (⚙) থেকে অন্য Key দিন।'
                  : 'Free quota exceeded (429) for this API Key. Switch key in Settings or try later.'
            }
          }
        };
      }

      const isTimeout =
        (err instanceof Error && /abort|timeout/i.test(err.name + ' ' + err.message)) ||
        lower.includes('abort') ||
        lower.includes('timeout') ||
        httpStatus === 502 ||
        httpStatus === 503 ||
        httpStatus === 504 ||
        lower.includes('unavailable');

      if (isTimeout) {
        return {
          isBadKey: false,
          res: {
            status: lower.includes('abort') || lower.includes('timeout') ? 504 : httpStatus === 502 ? 502 : 503,
            body: {
              error:
                lang === 'bn'
                  ? 'সার্ভারে সাময়িক চাপ বেশি — অনুগ্রহ করে আবার বলুন।'
                  : 'Server busy — please try again.'
            }
          }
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

      return {
        isBadKey: false,
        res: {
          status: httpStatus,
          body: {
            error:
              cleanMsg ||
              (lang === 'bn' ? 'Gemini সংযোগে সমস্যা হয়েছে — আবার বলুন।' : 'Gemini API request failed.')
          }
        }
      };
    };

    let settled = false;
    let hedgeStarted = false;
    let fallbackStarted = false;
    let vertexTried = false;
    let hedgeTimer: ReturnType<typeof setTimeout> | null = null;
    let deadlineTimer: ReturnType<typeof setTimeout> | null = null;

    return new Promise<TradingTalkResult>((resolve) => {
      let lastErr: unknown = null;
      let pendingCount = 1;

      const recordErr = (err: unknown) => {
        if (!lastErr || !isModelNotFoundErr(err)) {
          lastErr = err;
        }
      };

      const finish = (res: TradingTalkResult) => {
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

      const checkDoneOrFallback = (err: unknown) => {
        recordErr(err);
        pendingCount -= 1;
        const mapped = mapTalkError(err);

        if (mapped.isBadKey && isAqKey && !vertexTried) {
          vertexTried = true;
          pendingCount += 1;
          callTalkModel('gemini-2.5-flash-lite', 'flash25', Math.max(2000, budgetMs - 400), true)
            .then(finish)
            .catch((vErr) => {
              recordErr(vErr);
              pendingCount -= 1;
              if (pendingCount <= 0 && !settled) {
                finish(mapTalkError(lastErr || vErr).res);
              }
            });
          return;
        }

        if (mapped.isBadKey && (!isAqKey || vertexTried)) {
          finish(mapped.res);
          return;
        }

        if (!hedgeStarted) {
          startHedge();
          return;
        }

        if (pendingCount <= 0 && !fallbackStarted) {
          fallbackStarted = true;
          pendingCount += 1;
          callTalkModel('gemini-2.5-flash', 'flash25', Math.max(2000, budgetMs - 800), false)
            .then(finish)
            .catch((fbErr) => {
              recordErr(fbErr);
              pendingCount -= 1;
              if (pendingCount <= 0 && !settled) {
                finish(mapTalkError(lastErr || fbErr).res);
              }
            });
          return;
        }

        if (pendingCount <= 0 && !settled) {
          finish(mapTalkError(lastErr || err).res);
        }
      };

      const startHedge = () => {
        if (settled || hedgeStarted) return;
        hedgeStarted = true;
        const hedgeTimeout = Math.max(2000, budgetMs - 650);
        pendingCount += 2;

        callTalkModel('gemini-2.5-flash-lite', 'flash25', hedgeTimeout, false)
          .then(finish)
          .catch(checkDoneOrFallback);

        callTalkModel('gemini-4-hydrogen', 'hydrogen', hedgeTimeout, false)
          .then(finish)
          .catch(checkDoneOrFallback);
      };

      deadlineTimer = setTimeout(() => {
        finish(mapTalkError(lastErr || new Error('Request timeout')).res);
      }, budgetMs);

      hedgeTimer = setTimeout(startHedge, Math.min(700, Math.floor(budgetMs * 0.25)));

      callTalkModel('gemini-3.1-flash-lite', 'lite3', Math.min(3500, budgetMs), false)
        .then(finish)
        .catch(checkDoneOrFallback);
    });
  };

  const overallStart = Date.now();
  let lastResult: TradingTalkResult = {
    status: 500,
    body: { error: 'Gemini সংযোগে সমস্যা হয়েছে — আবার বলুন।' }
  };

  for (let i = 0; i < orderedKeys.length; i++) {
    const elapsed = Date.now() - overallStart;
    const remaining = 8800 - elapsed;
    if (remaining < 1400 && i > 0) break;
    const perKeyBudget =
      orderedKeys.length > 1
        ? Math.max(2200, Math.min(4200, remaining))
        : Math.max(2500, Math.min(8200, remaining));
    const currentKey = orderedKeys[i];
    const result = await runTalkWithKey(currentKey, perKeyBudget);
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

  let parsedBody: TradingTalkRequestBody = {};
  if (typeof req.body === 'string') {
    try {
      parsedBody = JSON.parse(req.body) as TradingTalkRequestBody;
    } catch {
      res.status(400).json({ error: 'Invalid JSON request body.' });
      return;
    }
  } else if (req.body && typeof req.body === 'object') {
    parsedBody = req.body as TradingTalkRequestBody;
  }

  const result = await processTradingTalk(parsedBody);
  res.status(result.status).json(result.body);
}
