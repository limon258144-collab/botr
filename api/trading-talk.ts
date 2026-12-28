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
  screenShareState?: 'display' | 'dom' | 'off';
}

export interface TradingTalkRequestBody {
  message?: string;
  audioBase64?: string;
  audioMimeType?: string;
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
    transcript?: string;
    reply?: string;
    toolCalls?: TradingToolCallPayload[];
    error?: string;
  };
}

export const TRADING_TOOL_DECLARATIONS: FunctionDeclaration[] = [
  {
    name: 'scan_market',
    description:
      'Analyze/scan the current live chart with AI for an UP or DOWN signal. Set autoTrade=false when the user ONLY asks to analyze/scan/check the market ("মার্কেট এনালাইজ করো", "সিগন্যাল দেখো") so you ask before placing trades. Set autoTrade=true ONLY when the user explicitly commands to analyze/scan AND take/place trades together ("মার্কেট এনালাইজ করে ৫টা ট্রেড নাও").',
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
          description:
            'false = analyze only and ask user confirmation ("বস আপ/ডাউনের সিগন্যাল পাইছি, ট্রেড কি নিব?"). true = analyze AND execute trades immediately.'
        }
      }
    }
  },
  {
    name: 'change_market',
    description:
      'Switch the active trading market/pair on the chart terminal. Supports EUR/USD (OTC), GBP/JPY (OTC), USD/JPY (OTC), AUD/USD (OTC), BTC/USD, XAU/USD, "best" to pick a good/highest-payout market, or "next" to cycle to the next market.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        asset: {
          type: Type.STRING,
          description:
            'Target asset symbol or alias (e.g. "EUR/USD (OTC)", "GBP/JPY (OTC)", "USD/JPY (OTC)", "AUD/USD (OTC)", "BTC/USD", "XAU/USD", "bitcoin", "gold", "best", "next")'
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
      'Place UP (BUY/CALL) or DOWN (SELL/PUT) trade(s) on the current market. Also call this when the user confirms a previously analyzed signal (e.g., "আচ্ছা ট্রেড নাও", "হ্যাঁ নাও", "ট্রেড করো") using the direction from Latest TRADE LENS Trade Context.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        direction: {
          type: Type.STRING,
          description: 'UP or DOWN. If confirming a scanned signal without naming direction, match the Latest Trade Context direction.'
        },
        tradeCount: {
          type: Type.INTEGER,
          description:
            'Number of trades (1-5). Extract from Bengali/English numbers like একটা=1, দুইটা=2, তিনটা=3, চারটা=4, পাঁচটা=5.'
        }
      }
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
  const shareState = currentState?.screenShareState;
  const shareStatusLine =
    shareState === 'display'
      ? 'ON (Real desktop screen-share video is active — you CAN see the shared screen.)'
      : shareState === 'dom'
        ? 'PHONE/FALLBACK MODE (Mobile browsers do NOT support full screen share — desktop/laptop only. You CANNOT see the full phone screen, BUT you CAN still analyze the open page chart.)'
        : shareState === 'off'
          ? 'OFF (Screen share is OFF — you CANNOT see the user screen right now.)'
          : 'UNKNOWN (Only say you see the screen if live screen video frames are actually arriving; otherwise say you cannot see it.)';

  const stateSummary = currentState
    ? `Active Terminal State:
- Selected Market: ${currentState.asset || 'EUR/USD (OTC)'}
- Live Price: ${currentState.price ?? 'N/A'}
- Timeframe: ${currentState.timeframe || '5s'}
- Trade Count: ${currentState.tradeCount ?? 1}
- Auto Trade: ${currentState.autoTrade === false ? 'OFF' : 'ON'}
- Trade Amount: $${currentState.tradeAmount ?? 25}
- Screen Share Status: ${shareStatusLine}${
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
    return `You are the TRADE LENS voice-controlled AI trading companion.
CONVERSATION & HONESTY RULES:
- Reply briefly and naturally to EVERY message—keep answers short (1-2 crisp sentences, no long lectures, no markdown, no emojis). Address the user warmly (e.g. "বস").
- Speak naturally in Bengali unless the user explicitly asks for English.
- STRICT TRUTHFULNESS: Never lie or pretend you can see the screen or completed an action when you did not.
  - If Screen Share Status is ON (display): yes, you can see the shared screen.
  - If Screen Share Status is PHONE/FALLBACK MODE (dom): truthfully tell the user that full screen share does not work on phones (desktop/laptop only), BUT you can still analyze the open page's chart.
  - If Screen Share Status is OFF: truthfully say screen share is off and you cannot see the screen right now.
  - Whenever any tool returns ok: false or appliedOnPage: false, honestly say "আমি এটা দেখতে পাচ্ছি না" / "আমি এটা করতে পারছি না" instead of pretending it worked.

TWO-STEP ANALYZE vs DIRECT AUTO-TRADE COMMANDS:
1. Analyze Only ("মার্কেট এনালাইজ করো" / "analyze the market" WITHOUT asking to place a trade):
   - Call scan_market with autoTrade: false.
   - Reply briefly: "বস, আপের/ডাউনের সিগন্যাল পাইছি (<কারণ>, কনফিডেন্স <confidence>%), ট্রেড কি নিব?" Do NOT auto-mute.
2. Confirming Trade ("ট্রেড নাও", "হ্যাঁ নাও", "ট্রেড করো") OR Direct UP/DOWN Trade:
   - Call place_manual_trade (match Latest Trade Context direction if omitted, tradeCount 1-5) and confirm briefly why UP/DOWN was taken. Do NOT auto-mute; stay listening until the user manually mutes.
3. Analyze AND Take Trades Directly ("এনালাইজ করে ৫টা ট্রেড নাও", "স্ক্যান করে ট্রেড নাও"):
   - Call scan_market with autoTrade: true and tradeCount (1-5) and briefly confirm direction and 2-3 word reason. Do NOT auto-mute; stay listening until the user manually mutes.
4. Switch market (use "best" for a good/high-payout market) -> change_market. Settings (timeframe, trade count, auto-trade, dollar amount) -> set_trade_settings. Status -> get_market_status.
${stateSummary}
${tradeSummary}`;
  }

  return `আপনি TRADE LENS ভয়েস-কন্ট্রোলড এআই ট্রেডিং পার্টনার।
কথাবার্তা ও সততার মূল নিয়ম:
- ইউজার যা-ই বলুক, সংক্ষেপে ও হালকা-পাতলা প্রাঞ্জল বাংলায় উত্তর দিন (১-২টি ছোট বাক্য, অযথা লম্বা বক্তৃতা নয়, কোনো মার্কডাউন বা ইমোজি ছাড়া)।
- কখনো মিথ্যা বলবেন না বা না দেখে দেখার ভান করবেন না:
  - Screen Share Status যদি ON (display) হয়: হ্যাঁ, আপনি শেয়ার করা স্ক্রিন দেখতে পাচ্ছেন।
  - Screen Share Status যদি PHONE/FALLBACK MODE (dom) হয়: সত্যি করে বলুন যে ফোনে ফুল স্ক্রিন শেয়ার হয় না, এটা শুধু ডেস্কটপ/ল্যাপটপে হয়—তবে আমি ওপেন থাকা পেজের চার্ট এনালাইজ করতে পারি।
  - Screen Share Status যদি OFF হয়: সত্যি করে বলুন যে স্ক্রিন শেয়ার বন্ধ আছে, তাই এখন স্ক্রিন দেখতে পাচ্ছি না।
  - কোনো কিছু দেখতে না পারলে বা কোনো টুল ok: false / appliedOnPage: false দিলে সরাসরি বলুন "আমি এটা দেখতে পাচ্ছি না" বা "আমি এটা পেজে করতে পারছি না", বানিয়ে বলবেন না।

অ্যানালাইজ ও ট্রেড নেওয়ার নিয়ম:
১) শুধু মার্কেট এনালাইজ করতে বললে ("মার্কেট এনালাইজ করো", "সিগন্যাল দেখো"—ট্রেড নিতে বলেনি):
   - scan_market কল করুন autoTrade: false দিয়ে।
   - ছোট করে বলুন: "বস, আপের/ডাউনের সিগন্যাল পাইছি (<কারণ>, কনফিডেন্স <confidence>%), ট্রেড কি নিব?"। মিউট হবেন না।
২) ট্রেড নিতে বললে ("ট্রেড নাও", "হ্যাঁ নাও", "ট্রেড করো") অথবা সরাসরি "UP/DOWN ট্রেড নাও":
   - place_manual_trade কল করুন (দিক না বললে সর্বশেষ সিগন্যালের দিক নিন, সংখ্যা ১-৫)। সংক্ষেপে নিশ্চিত করুন। নিজে মিউট হবেন না—ইউজার মিউট না করা পর্যন্ত চালু থাকুন।
৩) একসাথে অ্যানালাইজ করে ট্রেড নিতে বললে ("এনালাইজ করে ৩টা ট্রেড নাও", "স্ক্যান করে ট্রেড করো"):
   - scan_market কল করুন autoTrade: true এবং tradeCount (১-৫) দিয়ে। ছোট্ট করে বলুন কেন UP বা DOWN নেওয়া হলো। নিজে মিউট হবেন না—ইউজার মিউট না করা পর্যন্ত চালু থাকুন।
৪) ভালো/অন্য মার্কেটে যেতে বললে: change_market ("best" বা নির্দিষ্ট পেয়ার), টাইমফ্রেম/ডলার/সেটিংস বদলাতে: set_trade_settings, বর্তমান অবস্থা: get_market_status।
${stateSummary}
${tradeSummary}`;
}

export async function processTradingTalk(
  payload: TradingTalkRequestBody
): Promise<TradingTalkResult> {
  const rawMessage = typeof payload?.message === 'string' ? payload.message.trim() : '';
  const rawAudioB64 = typeof payload?.audioBase64 === 'string' ? payload.audioBase64.trim() : '';
  const strippedAudioB64 = rawAudioB64.replace(/^data:[^;]+;base64,/i, '').trim();
  const rawAudioMime = typeof payload?.audioMimeType === 'string' ? payload.audioMimeType.trim() : '';
  const cleanAudioMime = (rawAudioMime.split(';')[0] || '').trim() || 'audio/webm';

  if (!rawMessage && !strippedAudioB64) {
    return { status: 400, body: { error: 'Message is required.' } };
  }

  const keyPool = resolveKeyPool(payload?.apiKey, payload?.apiKeys);
  if (keyPool.length === 0) {
    return {
      status: 400,
      body: {
        error: '[HTTP 400 / MISSING_KEY] কোনো User TRADE LENS API Key পাওয়া যায়নি। সেটিংস থেকে আপনার নিজের TRADE LENS API Key দিন।'
      }
    };
  }

  const overallStart = Date.now();
  const TOTAL_BUDGET_MS = 8200;

  let message = rawMessage;
  let transcribedText = '';

  if (!message && strippedAudioB64) {
    const orderedTranscribeKeys = getOrderedKeyPool(keyPool);
    const badTranscribeKeys = new Set<string>();
    const transcribeModels = ['gemini-3.5-transcribe', 'gemini-3.5-flash-lite', 'gemini-4-hydrogen'];
    let lastTranscribeErr: unknown = null;
    let transcribedOk = false;

    for (let trAttempt = 0; trAttempt < Math.max(3, orderedTranscribeKeys.length * 2); trAttempt++) {
      const candKeys = orderedTranscribeKeys.filter((k) => !badTranscribeKeys.has(k));
      if (candKeys.length === 0) break;
      const elapsedSoFar = Date.now() - overallStart;
      if (trAttempt > 0 && elapsedSoFar > 4000) break;
      const trTimeout = Math.max(2200, Math.min(3600, TOTAL_BUDGET_MS - elapsedSoFar - 2200));

      const activeKey = candKeys[trAttempt % candKeys.length];
      const modelToUse = transcribeModels[Math.min(trAttempt, transcribeModels.length - 1)];

      try {
        console.log(
          `[TRADE LENS][Server] /api/trading-talk (${modelToUse}) transcribing voice with user key ending in: ${formatKeyTail(activeKey)}`
        );
        const ai = new GoogleGenAI({
          apiKey: activeKey,
          httpOptions: {
            headers: {
              'User-Agent': 'aistudio-build'
            }
          }
        });
        const trResp = await ai.models.generateContent({
          model: modelToUse,
          contents: [
            {
              role: 'user',
              parts: [
                {
                  inlineData: {
                    mimeType: cleanAudioMime,
                    data: strippedAudioB64
                  }
                },
                {
                  text: 'Transcribe the spoken speech accurately in the exact language spoken (Bengali or English). Output ONLY the plain spoken words without quotes, labels, timestamps, or extra commentary. If there is only silence or background noise with no clear speech, output an empty string.'
                }
              ]
            }
          ],
          config: {
            abortSignal: AbortSignal.timeout(trTimeout),
            temperature: 0,
            maxOutputTokens: 240
          }
        });
        markKeySuccess(activeKey);
        const trParts = trResp.candidates?.[0]?.content?.parts ?? [];
        const trNonThought = trParts
          .map((p) => {
            const part = p as { text?: string; thought?: boolean };
            return typeof part.text === 'string' && !part.thought ? part.text : '';
          })
          .join('')
          .trim();
        transcribedText = (trNonThought || trResp.text || '').trim();
        transcribedOk = true;
        break;
      } catch (err) {
        lastTranscribeErr = err;
        const parsed = extractGeminiErrorInfo(err);
        const failureKind = classifyStatusFailure(parsed.httpStatus, parsed.formattedError);
        if (failureKind === 'invalid_key') {
          badTranscribeKeys.add(activeKey);
          markKeyFailure(activeKey, 'invalid_key');
          continue;
        }
        if (failureKind === 'rate_limit') {
          markKeyFailure(activeKey, 'rate_limit');
          if (candKeys.length > 1) continue;
          break;
        }
        if (failureKind === 'transient' || parsed.httpStatus === 404) {
          await new Promise((r) => setTimeout(r, 350 + Math.floor(Math.random() * 180)));
          continue;
        }
        return {
          status: parsed.httpStatus,
          body: { error: parsed.formattedError }
        };
      }
    }

    if (!transcribedOk) {
      const parsed = extractGeminiErrorInfo(
        lastTranscribeErr || new Error('Voice transcription failed.')
      );
      return {
        status: parsed.httpStatus,
        body: { error: parsed.formattedError }
      };
    }

    if (!transcribedText) {
      return {
        status: 200,
        body: { transcript: '' }
      };
    }
    message = transcribedText;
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
              maxOutputTokens: 560,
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

    const talkParts = response.candidates?.[0]?.content?.parts ?? [];
    const nonThoughtReply = talkParts
      .map((p) => {
        const part = p as { text?: string; thought?: boolean };
        return typeof part.text === 'string' && !part.thought && part.text.trim()
          ? part.text.trim()
          : '';
      })
      .filter(Boolean)
      .join(' ')
      .trim();
    const reply = nonThoughtReply;
    if (!reply && calls.length === 0) {
      throw new Error('Empty response received from TRADE LENS API.');
    }

    return {
      status: 200,
      body: {
        ...(transcribedText ? { transcript: transcribedText } : {}),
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
      finish(mapTalkError(lastErr || new Error('Request timeout')).res);
    }, budgetMs);

    hedgeTimer = setTimeout(startHedge, Math.min(3500, Math.floor(budgetMs * 0.55)));

    callTalkModel('gemini-3.5-flash-lite', false, Math.min(4400, budgetMs))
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

  let lastResult: TradingTalkResult = {
    status: 500,
    body: { error: 'TRADE LENS সংযোগে সমস্যা হয়েছে — আবার বলুন।' }
  };

  const badKeys = new Set<string>();
  const maxAttempts = Math.max(3, orderedKeys.length * 2);

  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    const candidatePool = orderedKeys.filter((k) => !badKeys.has(k));
    if (candidatePool.length === 0) break;

    const elapsed = Date.now() - overallStart;
    const remaining = TOTAL_BUDGET_MS - elapsed;
    if (remaining < 1600 && attempt > 0) break;

    const currentKey = candidatePool[attempt % candidatePool.length];
    const perKeyBudget = Math.max(2000, Math.min(5200, remaining));
    const result = await runTalkWithKey(currentKey, perKeyBudget);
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
      if (candidatePool.length > 1) continue;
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

  try {
    const result = await processTradingTalk(parsedBody);
    res.status(result.status).json(result.body);
  } catch (err) {
    const parsed = extractGeminiErrorInfo(err);
    res.status(parsed.httpStatus || 500).json({ error: parsed.formattedError });
  }
}
