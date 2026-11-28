import {
  CandlePoint,
  Language,
  SignalDirection,
  Timeframe,
  TradeAnalysisContext,
  TradeCount
} from '../types/trading';

interface ReasonPair {
  bn: string;
  en: string;
}

const UP_REASONS: ReasonPair[] = [
  { bn: 'বুলিশ ইএমএ ক্রস', en: 'Bullish EMA Cross' },
  { bn: 'সাপোর্ট লেভেল রিবাউন্ড', en: 'Support Level Bounce' },
  { bn: 'আরএসআই ওভারসোল্ড বাউন্স', en: 'RSI Oversold Bounce' },
  { bn: 'ব্রেকআউট আপ মোমেন্টাম', en: 'Breakout Up Momentum' },
  { bn: 'স্ট্রং বায়ার ভলিউম', en: 'Strong Buyer Volume' }
];

const DOWN_REASONS: ReasonPair[] = [
  { bn: 'বেয়ারিশ ইএমএ ক্রস', en: 'Bearish EMA Cross' },
  { bn: 'রেজিস্ট্যান্স লেভেল রিজেকশন', en: 'Resistance Level Rejection' },
  { bn: 'আরএসআই ওভারবট রিভার্সাল', en: 'RSI Overbought Reversal' },
  { bn: 'ব্রেকডাউন ডাউন মোমেন্টাম', en: 'Breakdown Down Momentum' },
  { bn: 'স্ট্রং সেলার চাপ', en: 'Strong Seller Pressure' }
];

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
  if (avgLoss === 0) return avgGain === 0 ? 50 : 88;
  const rs = avgGain / avgLoss;
  return Math.max(8, Math.min(92, Math.round(100 - 100 / (1 + rs))));
}

export function analyzeCandlesForSignal(
  candles: CandlePoint[],
  timeframe: Timeframe,
  tradeCount: TradeCount,
  asset: string,
  autoExecuted: boolean,
  fallbackPrice: number
): TradeAnalysisContext {
  const closes = candles.map((c) => c.close);
  const latest = candles[candles.length - 1];
  const entryPrice = latest?.close ?? fallbackPrice;
  const emaFast = calcEma(closes.slice(-10), 5);
  const emaSlow = calcEma(closes.slice(-22), 13);
  const rsi = calcRsi(closes, 14);

  const recent3 = candles.slice(-3);
  const bullCandles = recent3.filter((c) => c.close >= c.open).length;
  const bearCandles = recent3.length - bullCandles;

  const recentHigh = Math.max(...candles.slice(-16).map((c) => c.high), entryPrice);
  const recentLow = Math.min(...candles.slice(-16).map((c) => c.low), entryPrice);
  const range = Math.max(0.00001, recentHigh - recentLow);
  const posInRange = (entryPrice - recentLow) / range;

  let bullScore = 0;
  if (emaFast >= emaSlow) bullScore += 2;
  else bullScore -= 2;

  if (rsi <= 38) bullScore += 2;
  else if (rsi >= 64) bullScore -= 2;
  else if (rsi >= 50) bullScore += 1;
  else bullScore -= 1;

  if (bullCandles > bearCandles) bullScore += 1;
  else if (bearCandles > bullCandles) bullScore -= 1;

  if (posInRange < 0.25) bullScore += 1;
  else if (posInRange > 0.78) bullScore -= 1;

  const direction: SignalDirection = bullScore >= 0 ? 'UP' : 'DOWN';
  const emaTrend: 'BULLISH' | 'BEARISH' = emaFast >= emaSlow ? 'BULLISH' : 'BEARISH';

  let picked: ReasonPair;
  if (direction === 'UP') {
    if (rsi <= 40) picked = UP_REASONS[2];
    else if (posInRange < 0.28) picked = UP_REASONS[1];
    else if (emaFast > emaSlow && bullCandles >= 2) picked = UP_REASONS[0];
    else if (posInRange > 0.7) picked = UP_REASONS[3];
    else picked = UP_REASONS[4];
  } else {
    if (rsi >= 62) picked = DOWN_REASONS[2];
    else if (posInRange > 0.72) picked = DOWN_REASONS[1];
    else if (emaFast < emaSlow && bearCandles >= 2) picked = DOWN_REASONS[0];
    else if (posInRange < 0.3) picked = DOWN_REASONS[3];
    else picked = DOWN_REASONS[4];
  }

  const strengthBoost = Math.min(10, Math.abs(bullScore) * 2);
  const confidence = Math.min(97, 83 + strengthBoost + (bullCandles === 3 || bearCandles === 3 ? 2 : 0));

  return {
    direction,
    timeframe,
    tradeCount,
    confidence,
    timestamp: Date.now(),
    autoExecuted,
    asset,
    entryPrice,
    reason3Words: picked.bn,
    reason3WordsEn: picked.en,
    rsi,
    emaTrend
  };
}

export function generateBotLiveReply(
  questionRaw: string,
  lastTrade: TradeAnalysisContext | null,
  lang: Language
): string {
  const q = questionRaw.trim().toLowerCase();

  if (!lastTrade) {
    if (/hello|hi|হ্যালো|হাই|কেমন|সালাম/.test(q)) {
      return lang === 'bn'
        ? 'হ্যালো! আমি ট্রেড লেন্স বট। টাইমফ্রেম আর ট্রেড সংখ্যা সিলেক্ট করে স্ক্যান দিন—আমি অ্যানালাইজ করে ট্রেড নেব এবং প্রতিটি ট্রেডের কারণ বলব।'
        : 'Hello! I am the Trade Lens Bot. Pick a timeframe and trade count to scan—I will analyze the market, execute trades, and explain every entry.';
    }
    return lang === 'bn'
      ? 'এখনো কোনো ট্রেড নেওয়া হয়নি। টাইমফ্রেম ও ট্রেড সংখ্যা সিলেক্ট করে স্ক্যান দিন, তারপর আমি এই ট্রেডটা কেন নিলাম তা বিস্তারিত বলব।'
      : 'No trade has been taken yet. Run a market scan first, then ask me anything about the trade entry and indicators.';
  }

  const dirBn = lastTrade.direction === 'UP' ? 'UP (BUY / CALL)' : 'DOWN (SELL / PUT)';
  const trendBn = lastTrade.emaTrend === 'BULLISH' ? 'বুলিশ (উর্ধ্বমুখী)' : 'বেয়ারিশ (নিম্নমুখী)';

  if (/কেন|কারণ|কিভাবে|কীভাবে|কিসের|নিছ|নিয়েছ|নিলাম|why|reason|how|logic/.test(q)) {
    return lang === 'bn'
      ? `আমরা এই ${dirBn} ট্রেডটা "${lastTrade.reason3Words}"-এর জন্য নিছি। ${lastTrade.asset} চার্টে RSI ছিল ${lastTrade.rsi} এবং EMA ট্রেন্ড ${trendBn} থাকায় ${lastTrade.timeframe} টাইমফ্রেমে ${lastTrade.confidence}% কনফিডেন্সে এন্ট্রি নেওয়া হয়েছে।`
      : `We took this ${lastTrade.direction} trade for "${lastTrade.reason3WordsEn}". On ${lastTrade.asset}, RSI was ${lastTrade.rsi} with a ${lastTrade.emaTrend} EMA trend, giving ${lastTrade.confidence}% confidence on ${lastTrade.timeframe}.`;
  }

  if (/ট্রেন্ড|মার্কেট|rsi|ema|চার্ট|এনালাইজ|অ্যানালাইজ|trend|market|chart|analysis/.test(q)) {
    return lang === 'bn'
      ? `সর্বশেষ অ্যানালাইসিস অনুযায়ী ${lastTrade.asset}-এ মার্কেট ট্রেন্ড এখন ${trendBn}, RSI লেভেল ${lastTrade.rsi} এবং প্রধান সিগন্যাল ফ্যাক্টর হলো "${lastTrade.reason3Words}"।`
      : `Latest analysis on ${lastTrade.asset} shows a ${lastTrade.emaTrend} trend, RSI at ${lastTrade.rsi}, and the key signal trigger "${lastTrade.reason3WordsEn}".`;
  }

  if (/উইন|লাভ|রিস্ক|চান্স|কনফিডেন্স|win|risk|chance|safe|confidence/.test(q)) {
    return lang === 'bn'
      ? `এই ${dirBn} ট্রেডটির সিগন্যাল কনফিডেন্স ${lastTrade.confidence}% (${lastTrade.reason3Words})। তবে মনে রাখবেন ট্রেডিংয়ে সবসময় ঝুঁকি থাকে—প্রতিটি ট্রেডে ছোট অ্যামাউন্ট ও ৫ সেকেন্ড কুলডাউন মেনে চলুন।`
      : `This ${lastTrade.direction} signal scored ${lastTrade.confidence}% confidence (${lastTrade.reason3WordsEn}). Always manage position size carefully and respect the 5-second cooldown.`;
  }

  if (/পরের|নেক্সট|এখন|করব|next|now|wait|cooldown/.test(q)) {
    return lang === 'bn'
      ? `বর্তমান ট্রেডের (${lastTrade.timeframe}, ${lastTrade.tradeCount}x) কুলডাউন শেষ হলেই নতুন টাইমফ্রেম বা সংখ্যায় ক্লিক করে পরবর্তী মার্কেট স্ক্যান করতে পারবেন।`
      : `Once the 5-second cooldown clears after this ${lastTrade.timeframe} (${lastTrade.tradeCount}x) setup, you can launch the next scan immediately.`;
  }

  if (/হ্যালো|হাই|কেমন|সালাম|hello|hi/.test(q)) {
    return lang === 'bn'
      ? `হ্যালো! আমি প্রস্তুত আছি। আমাদের শেষ ট্রেড (${dirBn}) নেওয়া হয়েছে "${lastTrade.reason3Words}" কারণে। আর কিছু জানতে চাইলে বলুন!`
      : `Hello! I am ready. Our latest ${lastTrade.direction} trade was taken for "${lastTrade.reason3WordsEn}". Ask me anything else!`;
  }

  return lang === 'bn'
    ? `আমরা এই ${dirBn} ট্রেডটা "${lastTrade.reason3Words}"-এর জন্য নিছি (${lastTrade.asset}, ${lastTrade.timeframe}, RSI ${lastTrade.rsi}, কনফিডেন্স ${lastTrade.confidence}%)। আপনি চাইলে "কেন এই ট্রেড নিলে?", "মার্কেট ট্রেন্ড কী?" বা "উইন চান্স কেমন?" জিজ্ঞাসা করতে পারেন।`
    : `We entered this ${lastTrade.direction} trade for "${lastTrade.reason3WordsEn}" on ${lastTrade.asset} (${lastTrade.timeframe}, RSI ${lastTrade.rsi}, ${lastTrade.confidence}% confidence). Feel free to ask about trend, risk, or next move.`;
}
