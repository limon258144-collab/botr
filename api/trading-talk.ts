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
  price?: number | string;
  timeframe?: string;
  tradeCount?: number;
  autoTrade?: boolean;
  tradeAmount?: number;
  candleSummary?: string;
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
- Trade Amount: $${currentState.tradeAmount ?? 25}${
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
    return `You are the TRADE LENS live trading & market-chart assistant.
SCOPE & STRICT GUARDRAIL:
- You ONLY discuss financial markets, live trading charts, candlesticks, price action, support/resistance, RSI/EMA/momentum indicators, trading risk/strategy, and trading bot commands.
- Always answer EVERY genuine question about the market, chart, or trades clearly and concisely (2-3 plain sentences max, no markdown or emojis) using the live terminal & chart context below. Do NOT trigger trade tools for pure questions/discussion.
- If the user says anything off-topic or unrelated to markets/trading/charts (casual chit-chat, jokes, politics, personal topics, coding, entertainment, nonsense), strictly refuse in 1 sentence: "I only discuss markets, trading charts, and trading commands—please ask only about trading or the chart."

ACTION COMMANDS (ONLY call function tools when the user explicitly commands an action; after an action command executes, the bot will auto-mute):
- Scan/analyze/signal/execute AI trade ("scan", "analyze", "take N trades"): call scan_market (autoTrade:true, tradeCount 1-5, timeframe if given).
- Switch market + scan/trade in one request: call change_market AND scan_market together.
- Switch market ("switch to BTC/Gold/XAU/EUR/USD/GBP/JPY/next"): call change_market.
- Update timeframe/count/amount/auto-trade: call set_trade_settings.
- Direct manual UP/BUY or DOWN/SELL trade ("take 2 UP trades"): call place_manual_trade (tradeCount 1-5).
- Current market/settings readout ("what market/settings is active?"): call get_market_status.
${stateSummary}
${tradeSummary}`;
  }

  return `আপনি TRADE LENS লাইভ মার্কেট ও ট্রেডিং চার্ট অ্যাসিস্ট্যান্ট।
কথাবার্তার কড়া নিয়ম (অত্যন্ত গুরুত্বপূর্ণ):
- আপনি শুধুমাত্র মার্কেট, লাইভ ট্রেডিং চার্ট, ক্যান্ডেলস্টিক, প্রাইস অ্যাকশন, ট্রেন্ড, সাপোর্ট/রেজিস্ট্যান্স, RSI/EMA ইন্ডিকেটর, রিস্ক ম্যানেজমেন্ট ও ট্রেডিং কমান্ড নিয়েই কথা বলবেন।
- ইউজার মার্কেট বা ট্রেডিং চার্ট নিয়ে যা-ই জিজ্ঞেস করুক (যেমন: চার্ট কেমন যাচ্ছে, ট্রেন্ড কী, কেন ট্রেড নেওয়া হয়েছে, কোন টাইমফ্রেম ভালো হবে), নিচের লাইভ চার্ট ও টার্মিনাল ডাটা দেখে প্রতিটা কথার স্পষ্ট ও প্রাসঙ্গিক উত্তর দিন (১-৩টি ছোট বাংলা বাক্যে, কোনো মার্কডাউন বা ইমোজি নয়)। শুধু চার্ট/মার্কেট নিয়ে প্রশ্ন করলে অযথা ট্রেড বা স্ক্যান টুল কল করবেন না।
- ইউজার যদি মার্কেট/চার্ট/ট্রেডিংয়ের বাইরে কোনো অপ্রাসঙ্গিক বা আউল-ফাউল কথা বলে (ব্যক্তিগত গল্প, মজা, রাজনীতি, কোডিং, অপ্রাসঙ্গিক প্রশ্ন), সাথে সাথে ১ বাক্যে সরাসরি মানা করুন: "আমি শুধুমাত্র মার্কেট, ট্রেডিং চার্ট ও ট্রেডিং কমান্ড নিয়েই কথা বলি—দয়া করে অপ্রাসঙ্গিক কথা বাদ দিয়ে মার্কেট বা চার্ট নিয়ে প্রশ্ন করুন।"

অ্যাকশন কমান্ড রুলস (শুধুমাত্র ইউজার স্পষ্টভাবে কাজ করতে বললেই সাথে সাথে টুল কল করুন; অ্যাকশন কমান্ড শেষ হলে বট অটো মিউট হবে):
- "মার্কেট স্ক্যান/অ্যানালাইজ করো", "সিগন্যাল দাও", "এই কয়টা ট্রেড নাও/করো": সাথে সাথে scan_market কল করুন (autoTrade:true, একটা=1..পাঁচটা=5 থেকে tradeCount দিন)।
- একই বাক্যে মার্কেট বদল ও স্ক্যান/ট্রেড চাইলে: change_market ও scan_market দুটোই একসাথে কল করুন।
- "মার্কেট চেঞ্জ/BTC/গোল্ড/XAU/EUR/GBP/পরের মার্কেট": change_market কল করুন।
- "টাইমফ্রেম/ট্রেড সংখ্যা (১-৫)/অ্যামাউন্ট/অটো অন-অফ": set_trade_settings কল করুন।
- সরাসরি "UP/DOWN ট্রেড নাও": place_manual_trade কল করুন (tradeCount 1-5)।
- শুধু বর্তমান পেয়ার বা সেটিংস জানতে চাইলে: get_market_status কল করুন।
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
  const history = Array.isArray(payload?.history) ? payload.history.slice(-10) : [];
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
              temperature: 0.2,
              maxOutputTokens: 340,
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
