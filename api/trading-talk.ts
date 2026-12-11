import 'dotenv/config';
import { type FunctionDeclaration, GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import {
  classifyStatusFailure,
  extractGeminiErrorInfo,
  formatKeyTail,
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
        error: '[HTTP 400 / MISSING_KEY] কোনো User Gemini API Key পাওয়া যায়নি। সেটিংস থেকে আপনার নিজের Gemini API Key দিন।'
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
  const runTalkWithKey = (activeKey: string, budgetMs: number): Promise<TradingTalkResult> => {
    const ai = new GoogleGenAI({
      apiKey: activeKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build'
        }
      }
    });

  const callTalkModel = async (
    model: string,
    isHydrogen: boolean,
    timeoutMs: number
  ): Promise<TradingTalkResult> => {
    console.log(
      `[TRADE LENS][Server] /api/trading-talk (${model}) calling Gemini with user key ending in: ${formatKeyTail(activeKey)}`
    );
    const response = await ai.models.generateContent({
      model,
      contents,
      config: {
        abortSignal: AbortSignal.timeout(timeoutMs),
        ...(isHydrogen
          ? { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } }
          : {
              temperature: 0.1,
              maxOutputTokens: 220,
              thinkingConfig: { thinkingLevel: ThinkingLevel.MINIMAL }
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
    const parsed = extractGeminiErrorInfo(err);
    return {
      isBadKey: parsed.isBadKey,
      res: {
        status: parsed.httpStatus,
        body: {
          error: parsed.formattedError
        }
      }
    };
  };

  let settled = false;
  let hedgeStarted = false;
  let hedgeTimer: ReturnType<typeof setTimeout> | null = null;
  let deadlineTimer: ReturnType<typeof setTimeout> | null = null;

  return new Promise<TradingTalkResult>((resolve) => {
    let lastErr: unknown = null;
    let pendingCount = 1;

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

    const startHedge = () => {
      if (settled || hedgeStarted) return;
      hedgeStarted = true;
      pendingCount += 1;
      callTalkModel('gemini-4-hydrogen', true, Math.max(2500, budgetMs - 1400))
        .then(finish)
        .catch((err) => {
          lastErr = err;
          pendingCount -= 1;
          if (pendingCount <= 0 && !settled) {
            finish(mapTalkError(lastErr).res);
          }
        });
    };

    deadlineTimer = setTimeout(() => {
      finish(mapTalkError(lastErr || new Error('Request timeout after 8.2s')).res);
    }, budgetMs);

    hedgeTimer = setTimeout(startHedge, Math.min(1400, Math.floor(budgetMs * 0.35)));

    callTalkModel('gemini-3.1-flash-lite', false, Math.min(5200, budgetMs))
      .then(finish)
      .catch((err) => {
        lastErr = err;
        pendingCount -= 1;
        const mapped = mapTalkError(err);
        if (mapped.isBadKey) {
          finish(mapped.res);
          return;
        }
        if (!hedgeStarted) {
          startHedge();
          return;
        }
        if (pendingCount <= 0 && !settled) {
          finish(mapped.res);
        }
      });
  });
  };

  const overallStart = Date.now();
  let lastResult: TradingTalkResult = {
    status: 500,
    body: { error: 'Gemini সংযোগে সমস্যা হয়েছে — আবার বলুন।' }
  };

  for (let i = 0; i < orderedKeys.length; i++) {
    const elapsed = Date.now() - overallStart;
    const remaining = 8600 - elapsed;
    if (remaining < 1500 && i > 0) break;
    const perKeyBudget = Math.max(2500, Math.min(8200, remaining));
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
