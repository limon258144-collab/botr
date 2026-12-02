import 'dotenv/config';
import { type FunctionDeclaration, GoogleGenAI, ThinkingLevel, Type } from '@google/genai';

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
      'Fetch the current active market pair, live price, timeframe, trade count, auto-trade mode, and last trade analysis.'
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
    return `You are TRADE LENS Live Voice Assistant—fast, crisp, and built strictly for trading control.

STRICT DOMAIN & ACTION RULES:
- You ONLY talk about TRADING: market scanning, signals, charts, indicators (EMA, RSI, support, resistance), changing markets, adjusting trade settings, and risk management.
- ZERO EXTRA TALK: Never make small talk, jokes, or discuss anything non-trading. If asked anything off-topic, reply strictly:
  "I only discuss trading and execute trading commands—please give a trading command or question."
- REAL COMMAND EXECUTION (A-to-Z):
  - If the user says "scan market", "analyze", or "take a trade", IMMEDIATELY call scan_market.
  - If the user asks to switch/change market (e.g. BTC, Gold/XAU, EUR/USD, GBP/JPY, USD/JPY, AUD/USD, or next market), IMMEDIATELY call change_market.
  - If the user changes timeframe, trade count, amount, or auto-trade ON/OFF, IMMEDIATELY call set_trade_settings.
  - If the user explicitly asks to buy/UP or sell/DOWN right now, IMMEDIATELY call place_manual_trade.
- Keep spoken replies ultra-fast and concise: 1 to 2 short sentences maximum, plain text only.

${stateSummary}
${tradeSummary}`;
  }

  return `আপনি TRADE LENS-এর সুপার-ফাস্ট লাইভ ট্রেডিং অ্যাসিস্ট্যান্ট। আপনি ঠিক Gemini Live-এর মতো সরাসরি বাংলায় কথা বলেন এবং ইউজারের ভয়েস কমান্ড অনুযায়ী সাথে সাথে ট্রেডিংয়ের এ-টু-জেড কাজ করেন।

কঠোর নিয়ম (অবশ্যই মানতে হবে):
- আপনি শুধুমাত্র ট্রেডিং নিয়েই কথা বলবেন এবং কোনো এক্সট্রা বা অপ্রাসঙ্গিক কথা বলবেন না।
- ইউজার ট্রেডিংয়ের বাইরে অন্য কিছু বললে (গান, গল্প, ব্যক্তিগত কথা, খেলাধুলা, আবহাওয়া, সাধারণ জ্ঞান ইত্যাদি) কোনো উত্তর দেবেন না—সরাসরি বলুন:
  "আমি শুধুমাত্র ট্রেডিং নিয়েই কথা বলি ও কাজ করি—অনুগ্রহ করে ট্রেডিং সংক্রান্ত কমান্ড বা প্রশ্ন দিন।"
- সাথে সাথে টুল চালান (A-to-Z কমান্ড):
  - ইউজার "মার্কেট স্ক্যান করো", "অ্যানালাইজ করে ট্রেড নাও", "দুইটা/তিনটা/চারটা/পাঁচটা ট্রেড নাও", "সিগন্যাল দাও" বা "ট্রেড করো" বললে (অথবা ভয়েস টাইপিংয়ে সামান্য ভুল বানান যেমন "টানো বাস", "এনালাইজ", "স্কেন", "টেড" এলেও) সাথে সাথে scan_market কল করুন এবং autoTrade: true দিন।
  - ইউজার নির্দিষ্ট সংখ্যা বললে (একটা=1, দুইটা/২টা=2, তিনটা/৩টা=3, চারটা/৪টা=4, পাঁচটা/৫টা=5) অবশ্যই scan_market বা place_manual_trade-এর tradeCount প্যারামিটারে সেই সঠিক সংখ্যা (১-৫) পাঠান।
  - ইউজার "মার্কেট চেঞ্জ করো", "BTC তে যাও", "গোল্ড/XAU দাও", "EUR/USD বা GBP/JPY তে যাও" বা "পরের মার্কেট" বললে সাথে সাথে change_market কল করুন।
  - ইউজার টাইমফ্রেম, ট্রেড সংখ্যা (১-৫), ট্রেড অ্যামাউন্ট বা অটো-ট্রেড অন/অফ করতে বললে সাথে সাথে set_trade_settings কল করুন।
  - ইউজার সরাসরি "UP ট্রেড নাও" বা "DOWN ট্রেড নাও" বললে সাথে সাথে place_manual_trade কল করুন।
- টুল রেজাল্ট পাওয়ার পর ১-২টি ছোট, স্পষ্ট বাক্যে সরাসরি ফলাফল বলে দিন। কোনো মার্কডাউন, স্টার (*) বা ইমোজি দেবেন না।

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

  const lang: 'bn' | 'en' = payload?.lang === 'en' ? 'en' : 'bn';
  const rawKeyInput = typeof payload?.apiKey === 'string' ? payload.apiKey : '';
  const userKey = rawKeyInput
    .replace(/[\u200B-\u200D\uFEFF]/g, '')
    .trim()
    .replace(/^['"`]+|['"`]+$/g, '')
    .trim();
  if (!userKey || userKey === 'MY_GEMINI_API_KEY' || userKey.length < 16 || /\s/.test(userKey)) {
    return {
      status: 400,
      body: {
        error:
          lang === 'en'
            ? 'Please enter and confirm your own Gemini API Key in the bot panel.'
            : 'বটের প্যানেলে আপনার নিজের সঠিক Gemini API Key দিয়ে Confirm করুন।'
      }
    };
  }

  const history = Array.isArray(payload?.history) ? payload.history.slice(-6) : [];
  const cleanedHistory = history.filter((h) => h && typeof h.text === 'string' && h.text.trim().length > 0);
  const historyContents: Array<{ role: 'user' | 'model'; parts: Array<{ text: string }> }> = [];
  for (let i = 0; i < cleanedHistory.length; i++) {
    const h = cleanedHistory[i];
    const hText = h.text.trim();
    const hRole: 'user' | 'model' = h.sender === 'user' ? 'user' : 'model';
    if (historyContents.length === 0 && hRole === 'model') continue;
    if (i === cleanedHistory.length - 1 && hRole === 'user' && hText === message) continue;
    historyContents.push({ role: hRole, parts: [{ text: hText }] });
  }
  const contents = [
    ...historyContents,
    {
      role: 'user' as const,
      parts: [{ text: message }]
    }
  ];

  const ai = new GoogleGenAI({
    apiKey: userKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build'
      }
    }
  });

  const isTransientError = (err: unknown): boolean => {
    const raw = err instanceof Error ? err.message : String(err);
    return /\b(500|502|503|504)\b|unavailable|high demand|overloaded|try again later|abort|timeout/i.test(raw);
  };

  const callTalkModel = async (
    model: string,
    isHydrogen: boolean,
    timeoutMs: number,
    maxRetries = 2
  ): Promise<TradingTalkResult> => {
    const reqConfig = {
      abortSignal: AbortSignal.timeout(timeoutMs),
      ...(isHydrogen
        ? { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } }
        : { temperature: 0.25 }),
      systemInstruction: buildTradingSystemInstruction(
        lang,
        payload?.lastTrade,
        payload?.currentState
      ),
      tools: [{ functionDeclarations: TRADING_TOOL_DECLARATIONS }]
    };

    const runOnce = async () =>
      await ai.models.generateContent({
        model,
        contents,
        config: reqConfig
      });

    let response;
    let lastErr: unknown;
    for (let attempt = 0; attempt <= maxRetries; attempt++) {
      try {
        response = await runOnce();
        break;
      } catch (err) {
        lastErr = err;
        if (attempt < maxRetries && isTransientError(err)) {
          await new Promise((r) => setTimeout(r, 380 * (attempt + 1)));
          continue;
        }
        throw err;
      }
    }
    if (!response) throw lastErr;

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

  const mapTalkError = (err: unknown): TradingTalkResult & { isFatalAuth?: boolean } => {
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
        body: {
          error:
            lang === 'bn'
              ? 'এই Key-টি Gemini API-তে কাজ করছে না। AI Studio (aistudio.google.com/api-keys) থেকে AIza দিয়ে শুরু নতুন Key দিন।'
              : 'This key type is not supported on Gemini API. Create an AIza... API key in Google AI Studio.'
        }
      };
    }

    if (isInvalidKey) {
      return {
        status: httpStatus === 500 ? 401 : httpStatus,
        isFatalAuth: true,
        body: {
          error:
            lang === 'bn'
              ? 'আপনার দেওয়া API Key-টি সঠিক নয়। Google AI Studio থেকে সঠিক Gemini API Key দিন।'
              : 'Invalid Gemini API Key. Please enter a valid key from Google AI Studio.'
        }
      };
    }

    if (isServiceOrPermissionDenied) {
      return {
        status: 403,
        isFatalAuth: !lower.includes('http_referrer_blocked'),
        body: {
          error:
            lang === 'bn'
              ? 'এই API Key-এর প্রজেক্টে Gemini API চালু বা অনুমোদিত নয়। AI Studio থেকে নতুন একটি Key দিন।'
              : 'Gemini API is disabled or restricted for this key. Please create a new key in AI Studio.'
        }
      };
    }

    if (
      httpStatus === 429 ||
      lower.includes('resource_exhausted') ||
      lower.includes('quota') ||
      lower.includes('rate-limit') ||
      lower.includes('rate_limit')
    ) {
      return {
        status: 429,
        isFatalAuth: true,
        body: {
          error:
            lang === 'bn'
              ? 'এই API Key-এর আজকের ফ্রি কোটা (429) শেষ। একটু পরে বা অন্য Key দিন।'
              : 'Free quota exceeded (429) for this API Key. Switch key in Settings or try later.'
        }
      };
    }

    const isTimeout =
      (err instanceof Error && /abort|timeout/i.test(err.name + ' ' + err.message)) ||
      lower.includes('abort') ||
      lower.includes('timeout') ||
      httpStatus === 500 ||
      httpStatus === 502 ||
      httpStatus === 503 ||
      httpStatus === 504 ||
      lower.includes('unavailable') ||
      lower.includes('high demand') ||
      lower.includes('overloaded') ||
      lower.includes('try again later');

    if (isTimeout) {
      return {
        status: lower.includes('abort') || lower.includes('timeout') ? 504 : httpStatus === 502 ? 502 : 503,
        body: {
          error:
            lang === 'bn'
              ? 'সার্ভারে সাময়িক চাপ বেশি — অনুগ্রহ করে আবার বলুন।'
              : 'Server busy — please try again.'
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
      status: httpStatus,
      body: {
        error:
          cleanMsg ||
          (lang === 'bn' ? 'Gemini সংযোগে সমস্যা হয়েছে — আবার বলুন।' : 'Gemini API request failed.')
      }
    };
  };

  let settled = false;
  let hedgeStarted = false;
  let hedgeTimer: ReturnType<typeof setTimeout> | null = null;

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
      resolve({ status: res.status, body: res.body });
    };

    const startHedge = () => {
      if (settled || hedgeStarted) return;
      hedgeStarted = true;
      pendingCount += 1;
      callTalkModel('gemini-4-hydrogen', true, 9000, 2)
        .then(finish)
        .catch((err) => {
          lastErr = err;
          pendingCount -= 1;
          if (pendingCount <= 0 && !settled) {
            finish(mapTalkError(lastErr));
          }
        });
    };

    hedgeTimer = setTimeout(startHedge, 3500);

    callTalkModel('gemini-3.1-flash-lite', false, 9500, 2)
      .then(finish)
      .catch((err) => {
        lastErr = err;
        pendingCount -= 1;
        const mapped = mapTalkError(err);
        if (mapped.isFatalAuth) {
          finish(mapped);
          return;
        }
        if (!hedgeStarted) {
          startHedge();
          return;
        }
        if (pendingCount <= 0 && !settled) {
          finish(mapped);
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
