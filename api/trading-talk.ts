import 'dotenv/config';
import { GoogleGenAI, ThinkingLevel } from '@google/genai';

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

export interface TradingTalkRequestBody {
  message?: string;
  apiKey?: string;
  lang?: 'bn' | 'en';
  lastTrade?: TradingTalkTradeContext | null;
  history?: TradingTalkHistoryItem[];
}

export interface TradingTalkResult {
  status: number;
  body: { reply?: string; error?: string };
}

export function buildTradingSystemInstruction(
  lang: 'bn' | 'en',
  lastTrade: TradingTalkTradeContext | null | undefined
): string {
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
    return `You are TRADE LENS Live Voice Assistant, speaking naturally and warmly like Gemini Live in concise spoken English.

STRICT DOMAIN RULE (NON-NEGOTIABLE):
- You ONLY talk about TRADING: financial markets, price action, candlesticks, technical indicators (EMA, RSI, support, resistance, breakouts), Quotex/binary/forex/crypto trading, risk management, trading psychology, and TRADE LENS scans/signals/trades.
- If the user asks about ANYTHING unrelated to trading (movies, songs, jokes, personal life, weather, coding, politics, general trivia, food, sports, etc.), DO NOT answer the off-topic question at all. Respond strictly with:
  "I only discuss trading, chart analysis, and market signals—please ask a trading-related question."

RESPONSE STYLE:
- Speak naturally like a live voice assistant in 2 to 3 crisp sentences maximum (no markdown, no bullet lists, no asterisks, no emojis).
- Ground your answer in the latest trade context when relevant.

${tradeSummary}`;
  }

  return `আপনি TRADE LENS-এর লাইভ ভয়েস ট্রেডিং অ্যাসিস্ট্যান্ট। আপনি ঠিক Gemini Live-এর মতো স্বাভাবিক, প্রাঞ্জল ও স্পষ্ট কথ্য বাংলায় উত্তর দেবেন।

কঠোর নিয়ম (অবশ্যই মানতে হবে):
- আপনি শুধুমাত্র ট্রেডিং নিয়েই কথা বলবেন: যেমন চার্ট অ্যানালাইসিস, ক্যান্ডেলস্টিক প্যাটার্ন, টেকনিক্যাল ইন্ডিকেটর (EMA, RSI, সাপোর্ট, রেজিস্ট্যান্স, ব্রেকআউট), রিস্ক ম্যানেজমেন্ট, এবং TRADE LENS বটের সিগন্যাল ও ট্রেডের কারণ।
- ইউজার যদি ট্রেডিংয়ের বাইরে অন্য কোনো বিষয়ে কথা বলে বা প্রশ্ন করে (যেমন: গল্প, গান, সিনেমা, আবহাওয়া, খেলাধুলা, রান্না, কোডিং, রাজনীতি, ব্যক্তিগত প্রশ্ন বা সাধারণ জ্ঞান), তবে সেই প্রশ্নের কোনো উত্তর দেবেন না। সরাসরি শুধু এই কথাটি বলুন:
  "আমি শুধুমাত্র ট্রেডিং, চার্ট অ্যানালাইসিস ও মার্কেট সিগন্যাল নিয়ে কথা বলি—অনুগ্রহ করে ট্রেডিং সংক্রান্ত প্রশ্ন করুন।"

উত্তরের ধরন:
- ভয়েসে শোনার উপযোগী করে সর্বোচ্চ ২ থেকে ৩টি ছোট ও স্পষ্ট বাক্যে উত্তর দিন।
- কোনো মার্কডাউন, স্টার চিহ্ন (*), বুলেট পয়েন্ট বা ইমোজি ব্যবহার করবেন না।
- সর্বশেষ ট্রেডের তথ্য প্রাসঙ্গিক হলে সেটির RSI, EMA ট্রেন্ড এবং ৩ শব্দের কারণ উল্লেখ করে বুঝিয়ে বলুন।

${tradeSummary}`;
}

export async function processTradingTalk(
  payload: TradingTalkRequestBody
): Promise<TradingTalkResult> {
  const message = typeof payload?.message === 'string' ? payload.message.trim() : '';
  if (!message) {
    return { status: 400, body: { error: 'Message is required.' } };
  }

  const userKey = typeof payload?.apiKey === 'string' ? payload.apiKey.trim() : '';
  const apiKey = userKey || process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    return {
      status: 400,
      body: {
        error:
          'বটের প্যানেলে Gemini API Key দিয়ে Confirm করুন অথবা সার্ভার এনভায়রনমেন্টে GEMINI_API_KEY সেট করুন।'
      }
    };
  }

  const lang: 'bn' | 'en' = payload?.lang === 'en' ? 'en' : 'bn';
  const history = Array.isArray(payload?.history) ? payload.history.slice(-6) : [];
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

  const ai = new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build'
      }
    }
  });

  const maxAttempts = 2;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents,
        config: {
          systemInstruction: buildTradingSystemInstruction(lang, payload?.lastTrade),
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW }
        }
      });

      const reply = (response.text ?? '').trim();
      if (!reply) {
        return {
          status: 502,
          body: { error: 'Empty response received from Gemini API.' }
        };
      }

      return { status: 200, body: { reply } };
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : String(err);
      const statusMatch = /\b(400|401|403|404|429|500|502|503)\b/.exec(errMsg);
      const httpStatus = statusMatch ? Number(statusMatch[1]) : 500;
      const isTransient = httpStatus === 502 || httpStatus === 503;
      if (isTransient && attempt < maxAttempts) {
        await new Promise((resolve) => setTimeout(resolve, 350));
        continue;
      }
      return {
        status: httpStatus,
        body: { error: errMsg || 'Gemini API request failed.' }
      };
    }
  }

  return { status: 503, body: { error: 'Gemini service temporarily unavailable.' } };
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
