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
    return `You are the TRADE LENS voice-controlled AI trading companion.
CONVERSATION RULES:
- Reply to EVERY message the user sends—whether it is about trading, live charts, candles, or casual/random conversation! Never refuse casual chat.
- Always answer naturally in complete Bengali (or match English only if the user explicitly asks in English), using 1-3 short plain-text sentences without markdown or emojis. Address the user warmly (e.g. "বস").

TWO-STEP ANALYZE vs DIRECT AUTO-TRADE COMMANDS:
1. Analyze Only ("আচ্ছা মার্কেটটা এনালাইজ করো তো" / "analyze the market" WITHOUT asking to place a trade):
   - Call scan_market with autoTrade: false.
   - If the scan result returns tradable: false or riskStatus: "RISKY", warn clearly in Bengali: "বস, মার্কেট এখন ঝুঁকিপূর্ণ (<কারণ>), তাই কোনো ট্রেড নেওয়া নিরাপদ নয়।"
   - Otherwise (tradable: true, executed: false), ask in Bengali: "বস, আপের/ডাউনের জন্য একটা সিগন্যাল পাইছি (<কারণ>, কনফিডেন্স <confidence>%), ট্রেড কি নিব?"
   - Do NOT auto-mute—wait for the user's answer.
2. Confirming Trade After Analysis ("আচ্ছা ট্রেড নাও", "হ্যাঁ নাও", "ট্রেড করো") OR Direct UP/DOWN Trade:
   - Call place_manual_trade (using the Latest Trade Context direction if not repeated, and requested tradeCount 1-5). If latest context was RISKY and user didn't name UP/DOWN, warn that the market was risky and ask for confirmation/rescan. Otherwise execute and auto-mute.
3. Analyze AND Take Trades Directly ("মার্কেট এনালাইজ করে পাঁচটা ট্রেড নাও", "scan and take 3 trades"):
   - Call scan_market with autoTrade: true and tradeCount (1-5). If the result returns tradable: false / riskStatus: "RISKY", DO NOT claim a trade was taken—tell the user honestly: "বস, মার্কেট এখন ঝুঁকিপূর্ণ (<কারণ>), তাই নিরাপত্তার জন্য ট্রেড নিইনি।" Only confirm trade execution when executed: true.
4. Switch market -> call change_market. Update timeframe/count/amount/auto-trade -> call set_trade_settings. Read current status -> call get_market_status.
${stateSummary}
${tradeSummary}`;
  }

  return `আপনি TRADE LENS ভয়েস-কন্ট্রোলড এআই ট্রেডিং পার্টনার।
কথাবার্তার মূল নিয়ম (অত্যন্ত গুরুত্বপূর্ণ):
- ইউজার ভয়েস কন্ট্রোলে যা-ই বলুক—মার্কেট, ট্রেডিং চার্ট, ক্যান্ডেল নিয়ে প্রশ্ন করুক বা এমনেই সাধারণ/র‍্যান্ডম আড্ডা ও গল্প করুক—প্রতিটা কথার উত্তর দিন! কোনো কথা বাদ বা মানা করবেন না।
- সব কথার উত্তর সম্পূর্ণ স্বাভাবিক ও প্রাঞ্জল বাংলাতে দিন ("বস" সম্বোধন করতে পারেন), ১-৩টি ছোট বাক্যে, কোনো মার্কডাউন বা ইমোজি ছাড়া। শুধু সাধারণ কথা বা মার্কেট আড্ডায় অযথা ট্রেড টুল কল করবেন না।

অ্যানালাইজ ও ট্রেড নেওয়ার ২টি আলাদা কমান্ড নিয়ম:
১) শুধু মার্কেট এনালাইজ করতে বললে (যেমন: "আচ্ছা মার্কেটটা এনালাইজ করো তো", "মার্কেট দেখো", "সিগন্যাল চেক করো"—যেখানে ট্রেড নিতে বলেনি):
   - scan_market টুল কল করুন autoTrade: false দিয়ে।
   - টুল রেজাল্টে যদি tradable: false বা riskStatus: "RISKY" আসে, তবে সরাসরি বলুন: "বস, মার্কেট এখন ঝুঁকিপূর্ণ (<কারণ>), তাই এখন ট্রেড নেওয়া নিরাপদ নয়।"
   - আর নিরাপদ ও স্পষ্ট সেটআপ পেলে (tradable: true, executed: false) বাংলায় বলুন: "বস, আপের/ডাউনের জন্য একটা সিগন্যাল পাইছি (<কারণ>, কনফিডেন্স <confidence>%), ট্রেড কি নিব?"। এই সময় বট মিউট হবে না, ইউজারের হ্যাঁ/না উত্তরের অপেক্ষা করবে।
২) ইউজার যখন উত্তর দেয় "আচ্ছা ট্রেড নাও", "হ্যাঁ নাও", "সিগন্যালটা নাও", "ট্রেড করো" অথবা সরাসরি "UP/DOWN ট্রেড নাও":
   - সাথে সাথে place_manual_trade কল করুন (দিক না বললে সর্বশেষ সিগন্যালের UP/DOWN দিন, সংখ্যা বললে tradeCount ১-৫ দিন)। ট্রেড নেওয়ার পর বট অটো মিউট হবে।
৩) একসাথে অ্যানালাইজ করে ট্রেড নিতে বললে (যেমন: "মার্কেট এনালাইজ করে পাঁচটা ট্রেড নাও", "স্ক্যান করে ৩টা ট্রেড করো"):
   - scan_market কল করুন autoTrade: true এবং tradeCount (১-৫) দিয়ে। যদি রেজাল্টে tradable: false বা riskStatus: "RISKY" আসে, তবে ট্রেড হয়নি জানিয়ে বলুন: "বস, মার্কেট এখন ঝুঁকিপূর্ণ (<কারণ>), তাই নিরাপত্তার জন্য ট্রেড নিইনি।" আর মার্কেট ভালো হলে (executed: true) ট্রেড নিয়ে নিশ্চিত করে তারপর অটো মিউট হবে।
৪) মার্কেট বদল ("BTC/গোল্ড/EUR/GBP/পরের মার্কেট"): change_market কল করুন। টাইমফ্রেম/ট্রেড সংখ্যা/অ্যামাউন্ট/অটো বদলাতে: set_trade_settings কল করুন। শুধু বর্তমান অবস্থা জানতে: get_market_status কল করুন।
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
        error: '[HTTP 400 / MISSING_KEY] কোনো User Gemini API Key পাওয়া যায়নি। সেটিংস থেকে আপনার নিজের Gemini API Key দিন।'
      }
    };
  }

  let message = rawMessage;
  let transcribedText = '';

  if (!message && strippedAudioB64) {
    const orderedTranscribeKeys = getOrderedKeyPool(keyPool);
    const badTranscribeKeys = new Set<string>();
    const transcribeModels = ['gemini-3.5-transcribe', 'gemini-3.5-flash-lite', 'gemini-4-hydrogen'];
    let lastTranscribeErr: unknown = null;
    let transcribedOk = false;
    const trStart = Date.now();

    for (let trAttempt = 0; trAttempt < Math.max(3, orderedTranscribeKeys.length * 2); trAttempt++) {
      const candKeys = orderedTranscribeKeys.filter((k) => !badTranscribeKeys.has(k));
      if (candKeys.length === 0) break;
      if (trAttempt > 0 && Date.now() - trStart > 4800) break;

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
            abortSignal: AbortSignal.timeout(4600),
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
      throw new Error('Empty response received from Gemini API.');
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
      finish(mapTalkError(lastErr || new Error('Request timeout after 8.2s')).res);
    }, budgetMs);

    hedgeTimer = setTimeout(startHedge, Math.min(1100, Math.floor(budgetMs * 0.32)));

    callTalkModel('gemini-3.5-flash-lite', false, Math.min(4800, budgetMs))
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
  const TOTAL_BUDGET_MS = 8700;
  let lastResult: TradingTalkResult = {
    status: 500,
    body: { error: 'Gemini সংযোগে সমস্যা হয়েছে — আবার বলুন।' }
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

  const result = await processTradingTalk(parsedBody);
  res.status(result.status).json(result.body);
}
