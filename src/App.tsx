import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AdminPanel } from './components/AdminPanel';
import { BotControlPanel } from './components/BotControlPanel';
import { DraggableFloatingOrb } from './components/DraggableFloatingOrb';
import { ExportBotView } from './components/ExportBotView';
import { SignalPopupModal } from './components/SignalPopupModal';
import { TradeLensLogo } from './components/TradeLensLogo';
import { ASSETS, TradingChartTerminal } from './components/TradingChartTerminal';
import {
  ActiveSession,
  ActiveSignal,
  AdminSettings,
  ApiKeyHistoryEntry,
  BotChatMessage,
  CandlePoint,
  Language,
  PassKeyRecord,
  SignalDirection,
  Timeframe,
  TradeAnalysisContext,
  TradeCount,
  TradeExecutionRecord
} from './types/trading';
import {
  loadActiveApiKey,
  loadApiKeyHistory,
  removeApiKeyFromHistory,
  saveActiveApiKey,
  upsertApiKeyHistory
} from './utils/apiKeyHistory';
import { User } from 'firebase/auth';
import {
  ADMIN_BOOTSTRAP_EMAIL,
  checkPassKeyClaimInFirestore,
  claimPassKeyInFirestore,
  deletePassKeyFromFirestore,
  isAuthorizedAdminUser,
  isValidPasskeyId,
  normalizePasskeyId,
  PassKeyClaimInfo,
  renewPassKeyInFirestore,
  revokePassKeyInFirestore,
  savePassKeyToFirestore,
  signInAdminWithGoogle,
  signOutAdminGoogle,
  subscribeAdminPassKeys,
  subscribeAuthState,
  subscribePasskeyClaimsByIds,
  verifyPassKeyInFirestore
} from './firebase';
import { TRANSLATIONS } from './utils/i18n';
import {
  getOrCreateDeviceId,
  getPassKeyStatus,
  isPasskeyUsedLocally,
  loadActiveSession,
  loadAdminSettings,
  loadPassKeys,
  loadTradeHistory,
  markPasskeyUsedLocally,
  saveActiveSession,
  saveAdminSettings,
  savePassKeys,
  saveTradeHistory,
  unmarkPasskeyUsedLocally,
  verifySignedPassKey
} from './utils/passkeyStorage';
import { BN_VOICE_MESSAGES, speakBengali, stopSpeaking } from './utils/speech';
import { playSoundFx } from './utils/soundFx';
import {
  LiveToolCall,
  LiveToolResponseItem,
  useGeminiLive
} from './hooks/useGeminiLive';

const MANUAL_LOCK_STORAGE_KEY = 'tradelens_manual_lock_v1';
const DIRECT_ACCESS_KEY = 'DIRECT-ACCESS';

function createDirectAccessSession(): ActiveSession {
  const now = Date.now();
  return {
    passKey: DIRECT_ACCESS_KEY,
    unlockedAt: now,
    expiresAt: now + 24 * 60 * 60 * 1000
  };
}

type ActiveTab = 'terminal' | 'admin' | 'export';

function findSafeTradeButton(direction: SignalDirection): HTMLElement | null {
  const blockedPattern = /deposit|withdraw|withdrawal|bonus|demo|promo|cashier|wallet|header|nav|sidebar/i;
  const explicitSelector =
    direction === 'UP' ? '[data-trade-action="buy"]' : '[data-trade-action="sell"]';
  const explicitBtn = document.querySelector<HTMLElement>(explicitSelector);
  if (explicitBtn && !explicitBtn.hasAttribute('data-non-trade')) {
    return explicitBtn;
  }

  const candidates = Array.from(document.querySelectorAll<HTMLElement>('button, [role="button"]'));
  const targetPattern = direction === 'UP' ? /\b(up|buy|call)\b/i : /\b(down|sell|put)\b/i;

  for (const el of candidates) {
    if (el.closest('header, nav, aside')) continue;
    if (el.hasAttribute('data-non-trade')) continue;
    const text = (el.innerText || el.getAttribute('aria-label') || '').trim();
    if (!text || blockedPattern.test(text)) continue;
    if (targetPattern.test(text)) return el;
  }
  return null;
}

const VALID_TIMEFRAMES: Timeframe[] = ['5s', '10s', '15s', '20s', '30s', '1m'];

function resolveMarketSymbol(rawAsset: unknown, currentAsset: string): string {
  const clean = typeof rawAsset === 'string' ? rawAsset.trim().toLowerCase() : '';
  const symbols = ASSETS.map((a) => a.symbol);
  if (!clean || /\b(next|change|switch)\b|পরের|চেঞ্জ|পরিবর্তন|অন্য/.test(clean)) {
    const idx = symbols.indexOf(currentAsset);
    return symbols[(idx + 1) % symbols.length];
  }
  if (/btc|bitcoin|বিটকয়েন|বিটকয়েন/.test(clean)) return 'BTC/USD';
  if (/xau|gold|গোল্ড|সোনা/.test(clean)) return 'XAU/USD';
  if (/gbp|জিবিপি|pound/.test(clean)) return 'GBP/JPY (OTC)';
  if (/usd\/?jpy|usdjpy|usd|ডলার/.test(clean)) return 'USD/JPY (OTC)';
  if (/aud|এইউডি/.test(clean)) return 'AUD/USD (OTC)';
  if (/eur|euro|ইউরো/.test(clean)) return 'EUR/USD (OTC)';

  const compact = clean.replace(/[^a-z0-9]/g, '');
  const exact = symbols.find((s) => s.toLowerCase().replace(/[^a-z0-9]/g, '').includes(compact));
  if (exact) return exact;

  const idx = symbols.indexOf(currentAsset);
  return symbols[(idx + 1) % symbols.length];
}

function normalizeBnDigits(input: string): string {
  const bnMap: Record<string, string> = {
    '০': '0',
    '১': '1',
    '২': '2',
    '৩': '3',
    '৪': '4',
    '৫': '5',
    '৬': '6',
    '৭': '7',
    '৮': '8',
    '৯': '9'
  };
  return input.replace(/[০-৯]/g, (ch) => bnMap[ch] || ch);
}

function tryFastLocalCommand(rawText: string): LiveToolCall[] | null {
  const clean = rawText.trim();
  if (!clean || clean.includes('?') || clean.includes('？')) return null;

  if (
    /\b(why|how|what|when|which|explain|should|reason|think|hello|hi)\b|কেন|কিভাবে|কীভাবে|কেমন|ব্যাখ্যা|কারণ|উচিত|মনে\s*হয়|মনে\s*হয়|সম্পর্কে|বিস্তারিত|হ্যালো|হাই/i.test(
      clean
    )
  ) {
    return null;
  }

  const norm = normalizeBnDigits(clean);

  // Extract timeframe cleanly and remove matched timeframe phrase from countSearch
  let tf: Timeframe | undefined;
  let countSearch = norm;
  const tfMinMatch = /\b(1\s*(?:m|min|minute)|60\s*(?:s|sec|seconds?))\b|এক\s*মিনিট|1\s*মিনিট/i.exec(norm);
  if (tfMinMatch) {
    tf = '1m';
    countSearch = countSearch.replace(tfMinMatch[0], ' ');
  } else {
    const tfSecMatch = /\b(5|10|15|20|30)\s*(?:s|sec|seconds?)\b|(5|10|15|20|30)\s*(?:সেকেন্ড|সে\.?)/i.exec(norm);
    if (tfSecMatch) {
      const secVal = tfSecMatch[1] || tfSecMatch[2];
      const cand = `${secVal}s` as Timeframe;
      if (VALID_TIMEFRAMES.includes(cand)) {
        tf = cand;
        countSearch = countSearch.replace(tfSecMatch[0], ' ');
      }
    } else if (/পাঁচ\s*সেকেন্ড/.test(norm)) {
      tf = '5s';
      countSearch = countSearch.replace(/পাঁচ\s*সেকেন্ড/g, ' ');
    } else if (/দশ\s*সেকেন্ড/.test(norm)) {
      tf = '10s';
      countSearch = countSearch.replace(/দশ\s*সেকেন্ড/g, ' ');
    } else if (/পনেরো?\s*সেকেন্ড/.test(norm)) {
      tf = '15s';
      countSearch = countSearch.replace(/পনেরো?\s*সেকেন্ড/g, ' ');
    } else if (/বিশ\s*সেকেন্ড/.test(norm)) {
      tf = '20s';
      countSearch = countSearch.replace(/বিশ\s*সেকেন্ড/g, ' ');
    } else if (/ত্রিশ\s*সেকেন্ড/.test(norm)) {
      tf = '30s';
      countSearch = countSearch.replace(/ত্রিশ\s*সেকেন্ড/g, ' ');
    }
  }

  // Extract trade amount if present and remove from countSearch
  let tradeAmountVal: number | undefined;
  const amtMatch = /\$\s*(\d{1,4})\b|\b(\d{1,4})\s*(?:ডলার|usd|dollars?)\b|অ্যামাউন্ট\s*(\d{1,4})/i.exec(countSearch);
  if (amtMatch) {
    const num = Number(amtMatch[1] || amtMatch[2] || amtMatch[3]);
    if (Number.isFinite(num) && num >= 1 && num <= 5000) {
      tradeAmountVal = Math.round(num);
      countSearch = countSearch.replace(amtMatch[0], ' ');
    }
  }

  // Extract trade count (1-5)
  let tradeCountVal: TradeCount | undefined;
  if (/পাঁচটা|পাঁচটি|5টা|5টি|\b5x\b|\b5\s*trades?\b|\bfive\b/i.test(countSearch)) {
    tradeCountVal = 5;
  } else if (/চারটা|চারটি|4টা|4টি|\b4x\b|\b4\s*trades?\b|\bfour\b/i.test(countSearch)) {
    tradeCountVal = 4;
  } else if (/তিনটা|তিনটি|3টা|3টি|\b3x\b|\b3\s*trades?\b|\bthree\b/i.test(countSearch)) {
    tradeCountVal = 3;
  } else if (/দুইটা|দুটি|দুটো|2টা|2টি|\b2x\b|\b2\s*trades?\b|\btwo\b/i.test(countSearch)) {
    tradeCountVal = 2;
  } else if (/একটা|একটি|1টা|1টি|\b1x\b|\b1\s*trade\b|\bone\b/i.test(countSearch)) {
    tradeCountVal = 1;
  } else {
    const digitTradeMatch = /(?:^|\s)([1-5])\s*(?:টা|টি|x|ট্রেড|trades?)\b/i.exec(countSearch);
    if (digitTradeMatch) {
      tradeCountVal = Number(digitTradeMatch[1]) as TradeCount;
    }
  }

  // Extract auto-trade toggle
  let autoVal: boolean | undefined;
  if (/অটো\s*(?:ট্রেড\s*)?(?:অফ|বন্ধ)|auto\s*(?:trade\s*)?off|disable\s*auto/i.test(norm)) {
    autoVal = false;
  } else if (/অটো\s*(?:ট্রেড\s*)?(?:অন|চালু|শুরু)|auto\s*(?:trade\s*)?on|enable\s*auto/i.test(norm)) {
    autoVal = true;
  }

  // Extract explicit market target
  let marketTarget: string | undefined;
  if (/\bbtc\b|bitcoin|বিটকয়েন|বিটকয়েন/i.test(norm)) {
    marketTarget = 'BTC/USD';
  } else if (/\bxau\b|\bgold\b|গোল্ড|সোনা/i.test(norm)) {
    marketTarget = 'XAU/USD';
  } else if (/gbp\s*\/?\s*jpy|gbpjpy|জিবিপি/i.test(norm)) {
    marketTarget = 'GBP/JPY (OTC)';
  } else if (/usd\s*\/?\s*jpy|usdjpy/i.test(norm)) {
    marketTarget = 'USD/JPY (OTC)';
  } else if (/aud\s*\/?\s*usd|audusd|এইউডি/i.test(norm)) {
    marketTarget = 'AUD/USD (OTC)';
  } else if (/eur\s*\/?\s*usd|eurusd|ইউরো/i.test(norm)) {
    marketTarget = 'EUR/USD (OTC)';
  } else if (
    /মার্কেট\s*(?:চেঞ্জ|পরিবর্তন|বদলাও|বদল|পাল্টাও|সুইচ)|পরের\s*মার্কেট|\b(?:next|change|switch)\s*market\b/i.test(
      norm
    )
  ) {
    marketTarget = 'next';
  }

  const hasScanIntent = /স্ক্যান|এনালাইজ|অ্যানালাইজ|বিশ্লেষণ|সিগন্যাল|\bscan\b|\banaly[sz]e\b|\bsignal\b/i.test(
    norm
  );
  const wantsUp = /(?:\b(?:up|buy|call)\b|আপ\s+ট্রেড|বাই\s+ট্রেড|উপরে(?:র)?\s*ট্রেড|আপ\s+নাও)/i.test(norm);
  const wantsDown = /(?:\b(?:down|sell|put)\b|ডাউন\s+ট্রেড|সেল\s+ট্রেড|নিচে(?:র)?\s*ট্রেড|ডাউন\s+নাও)/i.test(
    norm
  );
  const hasTradeAction = /ট্রেড\s*(?:নাও|করো|কর|দাও|প্লেস|মারো|নে|দিন|নিবেন|করুন)|place\s*trade|take\s*(?:\d+\s*)?trades?|\btrade\b/i.test(
    norm
  );

  const calls: LiveToolCall[] = [];

  if (marketTarget && (hasScanIntent || hasTradeAction)) {
    calls.push({ name: 'change_market', args: { asset: marketTarget } });
    calls.push({
      name: 'scan_market',
      args: {
        ...(tf ? { timeframe: tf } : {}),
        ...(tradeCountVal ? { tradeCount: tradeCountVal } : {}),
        autoTrade: autoVal !== undefined ? autoVal : true
      }
    });
    return calls;
  }

  if (hasScanIntent || (hasTradeAction && !wantsUp && !wantsDown)) {
    calls.push({
      name: 'scan_market',
      args: {
        ...(tf ? { timeframe: tf } : {}),
        ...(tradeCountVal ? { tradeCount: tradeCountVal } : {}),
        autoTrade: autoVal !== undefined ? autoVal : true
      }
    });
    return calls;
  }

  if (wantsUp && !wantsDown) {
    calls.push({
      name: 'place_manual_trade',
      args: {
        direction: 'UP',
        ...(tradeCountVal ? { tradeCount: tradeCountVal } : {})
      }
    });
    return calls;
  }

  if (wantsDown && !wantsUp) {
    calls.push({
      name: 'place_manual_trade',
      args: {
        direction: 'DOWN',
        ...(tradeCountVal ? { tradeCount: tradeCountVal } : {})
      }
    });
    return calls;
  }

  if (marketTarget) {
    calls.push({ name: 'change_market', args: { asset: marketTarget } });
    return calls;
  }

  if (
    (tf || tradeCountVal || autoVal !== undefined || tradeAmountVal !== undefined) &&
    /সেট|করো|কর|অফ|অন|বন্ধ|চালু|\bset\b|\bchange\b|\bturn\b|\bauto\b|টাইমফ্রেম|অ্যামাউন্ট/i.test(norm)
  ) {
    calls.push({
      name: 'set_trade_settings',
      args: {
        ...(tf ? { timeframe: tf } : {}),
        ...(tradeCountVal ? { tradeCount: tradeCountVal } : {}),
        ...(autoVal !== undefined ? { autoTrade: autoVal } : {}),
        ...(tradeAmountVal !== undefined ? { tradeAmount: tradeAmountVal } : {})
      }
    });
    return calls;
  }

  return null;
}

export default function App() {
  const [lang, setLang] = useState<Language>('bn');
  const [activeTab, setActiveTab] = useState<ActiveTab>('terminal');
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  // Persisted PassKeys, Session, Admin Settings, Trades
  const [passKeys, setPassKeys] = useState<PassKeyRecord[]>(() => loadPassKeys());
  const [session, setSession] = useState<ActiveSession | null>(() => {
    const saved = loadActiveSession();
    if (saved) {
      if (Date.now() >= saved.expiresAt) {
        saveActiveSession(null);
        return null;
      }
      return saved;
    }
    try {
      if (localStorage.getItem(MANUAL_LOCK_STORAGE_KEY) === '1') {
        return null;
      }
    } catch {
      // Ignore storage read errors
    }
    return createDirectAccessSession();
  });
  const [adminSettings, setAdminSettings] = useState<AdminSettings>(() => loadAdminSettings());
  const [trades, setTrades] = useState<TradeExecutionRecord[]>(() => loadTradeHistory());

  // Admin Session & Firebase Cloud Sync State
  const [isAdminAuthed, setIsAdminAuthed] = useState(false);
  const [cloudUser, setCloudUser] = useState<User | null>(null);
  const [cloudAuthLoading, setCloudAuthLoading] = useState(false);
  const [cloudAuthError, setCloudAuthError] = useState<string | null>(null);
  const [passkeyClaims, setPasskeyClaims] = useState<Record<string, PassKeyClaimInfo>>({});
  const [deviceId] = useState<string>(() => getOrCreateDeviceId());
  const cloudSyncActive = isAuthorizedAdminUser(cloudUser);

  // Lock & Error Feedback
  const [expiredReason, setExpiredReason] = useState(false);
  const [lockError, setLockError] = useState<string | null>(null);
  const [isVerifyingKey, setIsVerifyingKey] = useState(false);

  // Bot Workflow State
  const [selectedTimeframe, setSelectedTimeframe] = useState<Timeframe | null>(null);
  const [selectedTradeCount, setSelectedTradeCount] = useState<TradeCount | null>(null);
  const [autoTrade, setAutoTrade] = useState(true);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [isScanning, setIsScanning] = useState(false);
  const [isExecutingTrades, setIsExecutingTrades] = useState(false);
  const [cooldownSeconds, setCooldownSeconds] = useState(0);
  const [activeSignal, setActiveSignal] = useState<ActiveSignal | null>(null);
  const [lastTradeContext, setLastTradeContext] = useState<TradeAnalysisContext | null>(null);
  const [chatMessages, setChatMessages] = useState<BotChatMessage[]>(() => [
    {
      id: 'bot-welcome',
      sender: 'bot',
      text: 'হ্যালো! আমি ট্রেড লেন্স Gemini লাইভ বট। শুধুমাত্র ট্রেডিং, চার্ট অ্যানালাইসিস ও সিগন্যাল নিয়ে কথা বলুন—প্রতিবার অন করলে ১০ সেকেন্ড লাইভ থাকবে, তারপর অটো মিউট হবে।',
      timestamp: Date.now()
    }
  ]);
  const [talkActive, setTalkActive] = useState(false);
  const [talkMuted, setTalkMuted] = useState(true);
  const [talkSecondsLeft, setTalkSecondsLeft] = useState(0);
  const [isBotThinking, setIsBotThinking] = useState(false);
  const [talkError, setTalkError] = useState<string | null>(null);
  const [micArmSeq, setMicArmSeq] = useState(0);
  const talkMutedRef = useRef(true);
  talkMutedRef.current = talkMuted;
  const chatMessagesRef = useRef<BotChatMessage[]>(chatMessages);
  chatMessagesRef.current = chatMessages;
  const [lastAutoClickedAction, setLastAutoClickedAction] = useState<SignalDirection | null>(null);

  // Simulated Market Terminal State
  const [selectedAsset, setSelectedAsset] = useState('EUR/USD (OTC)');
  const [tradeAmount, setTradeAmount] = useState(25);
  const latestPriceRef = useRef<number>(1.0842);
  const latestCandlesRef = useRef<CandlePoint[]>([]);
  const autoClickContextRef = useRef<{
    timeframe: Timeframe;
    count: number;
    idx: number;
  } | null>(null);

  const [confirmedApiKey, setConfirmedApiKey] = useState<string>(() => loadActiveApiKey());
  const [apiKeyHistory, setApiKeyHistory] = useState<ApiKeyHistoryEntry[]>(() =>
    loadApiKeyHistory(loadActiveApiKey())
  );
  const [serverKeyCount, setServerKeyCount] = useState<number>(0);
  const [isConfirmingApiKey, setIsConfirmingApiKey] = useState(false);
  const [apiKeyError, setApiKeyError] = useState<string | null>(null);
  const [scanError, setScanError] = useState<string | null>(null);
  const hasActiveApiAccess = Boolean(confirmedApiKey) || serverKeyCount > 0;

  useEffect(() => {
    let active = true;
    fetch('/api/trade-analyze', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ mode: 'status' })
    })
      .then((res) => res.json().catch(() => ({})))
      .then((data: { serverConfigured?: boolean; keyCount?: number }) => {
        if (!active) return;
        if (data.serverConfigured && typeof data.keyCount === 'number' && data.keyCount > 0) {
          setServerKeyCount(data.keyCount);
        }
      })
      .catch(() => {
        // Ignore status check errors
      });
    return () => {
      active = false;
    };
  }, []);

  const t = TRANSLATIONS[lang];

  // Persist PassKeys
  useEffect(() => {
    savePassKeys(passKeys);
  }, [passKeys]);

  // Persist Admin Settings
  useEffect(() => {
    saveAdminSettings(adminSettings);
  }, [adminSettings]);

  // Persist Trades
  useEffect(() => {
    saveTradeHistory(trades);
  }, [trades]);

  // Listen to Firebase Auth state
  useEffect(() => {
    const unsub = subscribeAuthState((user) => {
      setCloudUser(user);
      if (user && !isAuthorizedAdminUser(user)) {
        setCloudAuthError(
          lang === 'bn'
            ? `অনুগ্রহ করে অ্যাডমিন ইমেইল (${ADMIN_BOOTSTRAP_EMAIL}) দিয়ে সাইন-ইন করুন।`
            : `Please sign in with the admin email (${ADMIN_BOOTSTRAP_EMAIL}).`
        );
      } else {
        setCloudAuthError(null);
      }
    });
    return unsub;
  }, [lang]);

  // Subscribe to Firestore passkeys & single-device claims when authorized admin is connected
  useEffect(() => {
    if (!cloudSyncActive || !cloudUser?.uid) return;
    const unsubKeys = subscribeAdminPassKeys(cloudUser.uid, (cloudKeys) => {
      setPassKeys((prev) => {
        const cloudKeySet = new Set(cloudKeys.map((k) => normalizePasskeyId(k.key)));
        const localOnly = prev.filter(
          (k) =>
            (k.id.startsWith('seed-') || !cloudKeySet.has(normalizePasskeyId(k.key))) &&
            !cloudKeys.some((c) => c.key.toUpperCase() === k.key.toUpperCase())
        );
        return [...cloudKeys, ...localOnly];
      });
    });
    return () => {
      unsubKeys();
    };
  }, [cloudSyncActive, cloudUser?.uid]);

  const validPassKeySignature = useMemo(() => {
    const unique = new Set<string>();
    passKeys.forEach((k) => {
      const nid = normalizePasskeyId(k.key);
      if (isValidPasskeyId(nid)) unique.add(nid);
    });
    return Array.from(unique).sort().join(',');
  }, [passKeys]);

  // Subscribe to per-key single-device claims via exact-ID document get listeners (zero collection list queries)
  useEffect(() => {
    if (!cloudSyncActive || !cloudUser?.uid) return;
    const keyIds = validPassKeySignature ? validPassKeySignature.split(',').slice(0, 40) : [];
    const unsubClaims = subscribePasskeyClaimsByIds(keyIds, (claims) => {
      setPasskeyClaims(claims);
    });
    return () => {
      unsubClaims();
    };
  }, [cloudSyncActive, cloudUser?.uid, validPassKeySignature]);

  // Periodic 15s cloud revocation/expiry/device-claim check for active passkey session
  useEffect(() => {
    if (!session || session.passKey === DIRECT_ACCESS_KEY) return;
    const checkCloud = async () => {
      const [cloudRec, claimInfo] = await Promise.all([
        verifyPassKeyInFirestore(session.passKey),
        checkPassKeyClaimInFirestore(session.passKey)
      ]);
      if (claimInfo && claimInfo.deviceId !== deviceId) {
        saveActiveSession(null);
        setSession(null);
        setIsScanning(false);
        setActiveSignal(null);
        setSelectedTradeCount(null);
        setLockError(t.alreadyUsedPasskeyErr);
        speakBengali(BN_VOICE_MESSAGES.expiredLock, adminSettings.voiceEnabled);
        return;
      }
      if (!cloudRec) return;
      if (cloudRec.revoked || Date.now() >= cloudRec.expiresAt) {
        saveActiveSession(null);
        setSession(null);
        setIsScanning(false);
        setActiveSignal(null);
        setSelectedTradeCount(null);
        setExpiredReason(true);
        speakBengali(BN_VOICE_MESSAGES.expiredLock, adminSettings.voiceEnabled);
      } else if (cloudRec.expiresAt !== session.expiresAt) {
        const synced: ActiveSession = {
          passKey: cloudRec.key,
          unlockedAt: session.unlockedAt,
          expiresAt: cloudRec.expiresAt
        };
        saveActiveSession(synced);
        setSession(synced);
      }
    };
    void checkCloud();
    const timer = window.setInterval(checkCloud, 15000);
    return () => window.clearInterval(timer);
  }, [
    session?.passKey,
    session?.unlockedAt,
    session?.expiresAt,
    deviceId,
    t.alreadyUsedPasskeyErr,
    adminSettings.voiceEnabled
  ]);

  // Continuous 1-Second Interval: Passkey Expiry Auto-Lock + 5s Cooldown Countdown
  useEffect(() => {
    const interval = window.setInterval(() => {
      const current = Date.now();
      setNowMs(current);

      setCooldownSeconds((prev) => (prev > 0 ? prev - 1 : 0));

      setSession((currentSession) => {
        if (!currentSession) return null;
        if (currentSession.passKey === DIRECT_ACCESS_KEY) {
          return currentSession;
        }
        const matchedRecord = passKeys.find(
          (k) =>
            k.key === currentSession.passKey ||
            k.key.toUpperCase() === currentSession.passKey.toUpperCase()
        );
        const signedValid = matchedRecord
          ? null
          : verifySignedPassKey(currentSession.passKey);
        const recordExpiredOrRevoked = matchedRecord
          ? getPassKeyStatus(matchedRecord, current) !== 'ACTIVE'
          : !signedValid || current >= signedValid.expiresAt;
        const sessionTimeExpired = current >= currentSession.expiresAt;

        if (sessionTimeExpired || recordExpiredOrRevoked) {
          saveActiveSession(null);
          setIsScanning(false);
          setActiveSignal(null);
          setSelectedTradeCount(null);
          setExpiredReason(true);
          speakBengali(BN_VOICE_MESSAGES.expiredLock, adminSettings.voiceEnabled);
          return null;
        }
        return currentSession;
      });
    }, 1000);

    return () => window.clearInterval(interval);
  }, [passKeys, adminSettings.voiceEnabled]);

  const handleUnlock = useCallback(
    async (rawKey: string) => {
      const trimmed = rawKey.trim();
      if (!trimmed) {
        setLockError(t.invalidPasskeyErr);
        return;
      }

      if (isPasskeyUsedLocally(trimmed)) {
        setLockError(t.alreadyUsedPasskeyErr);
        return;
      }

      setIsVerifyingKey(true);
      setLockError(null);

      try {
        let unlockedKey = '';
        let unlockedExpiresAt = 0;

        const [cloudRec, existingClaim] = await Promise.all([
          verifyPassKeyInFirestore(trimmed),
          checkPassKeyClaimInFirestore(trimmed)
        ]);

        if (existingClaim) {
          markPasskeyUsedLocally(trimmed, existingClaim.deviceId);
          setLockError(t.alreadyUsedPasskeyErr);
          return;
        }

        if (cloudRec) {
          if (cloudRec.revoked) {
            setLockError(t.revokedPasskeyErr);
            return;
          }
          if (Date.now() >= cloudRec.expiresAt) {
            setLockError(t.expiredPasskeyErr);
            return;
          }
          const claimResult = await claimPassKeyInFirestore(cloudRec.key, deviceId);
          if (claimResult === 'ALREADY_CLAIMED') {
            markPasskeyUsedLocally(cloudRec.key, deviceId);
            setLockError(t.alreadyUsedPasskeyErr);
            return;
          }
          unlockedKey = cloudRec.key;
          unlockedExpiresAt = cloudRec.expiresAt;
        } else {
          const match = passKeys.find(
            (k) => k.key === trimmed || k.key.toUpperCase() === trimmed.toUpperCase()
          );

          if (match) {
            const status = getPassKeyStatus(match, Date.now());
            if (status === 'REVOKED') {
              setLockError(t.revokedPasskeyErr);
              return;
            }
            if (status === 'EXPIRED') {
              setLockError(t.expiredPasskeyErr);
              return;
            }
            unlockedKey = match.key;
            unlockedExpiresAt = match.expiresAt;
          } else {
            const signed = verifySignedPassKey(trimmed);
            if (!signed) {
              setLockError(t.invalidPasskeyErr);
              return;
            }
            if (Date.now() >= signed.expiresAt) {
              setLockError(t.expiredPasskeyErr);
              return;
            }
            unlockedKey = signed.key;
            unlockedExpiresAt = signed.expiresAt;
          }
        }

        markPasskeyUsedLocally(unlockedKey, deviceId);
        try {
          localStorage.removeItem(MANUAL_LOCK_STORAGE_KEY);
        } catch {
          // Ignore storage error
        }
        const nextSession: ActiveSession = {
          passKey: unlockedKey,
          unlockedAt: Date.now(),
          expiresAt: unlockedExpiresAt
        };
        saveActiveSession(nextSession);
        setSession(nextSession);
        setLockError(null);
        setExpiredReason(false);
        playSoundFx('signalUp', soundEnabled);
        speakBengali(BN_VOICE_MESSAGES.unlocked, adminSettings.voiceEnabled);
      } finally {
        setIsVerifyingKey(false);
      }
    },
    [passKeys, deviceId, t, adminSettings.voiceEnabled, soundEnabled]
  );

  const handleLockSession = useCallback(() => {
    try {
      localStorage.setItem(MANUAL_LOCK_STORAGE_KEY, '1');
    } catch {
      // Ignore storage error
    }
    saveActiveSession(null);
    setSession(null);
    setIsScanning(false);
    setActiveSignal(null);
    setSelectedTimeframe(null);
    setSelectedTradeCount(null);
  }, []);

  const recordTradeExecution = useCallback(
    (
      direction: SignalDirection,
      price: number,
      mode: 'AUTO' | 'MANUAL',
      timeframe: Timeframe,
      batchIndex: number,
      batchTotal: number
    ) => {
      const id = `tr-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      const entry: TradeExecutionRecord = {
        id,
        asset: selectedAsset,
        direction,
        timeframe,
        amount: tradeAmount,
        entryPrice: price,
        executedAt: Date.now(),
        mode,
        batchIndex,
        batchTotal,
        outcome: 'OPEN'
      };
      setTrades((prev) => [entry, ...prev].slice(0, 60));

      const settleDelay =
        timeframe === '5s' ? 3500 : timeframe === '10s' ? 4500 : 5500;
      window.setTimeout(() => {
        const won = Math.random() >= 0.36;
        setTrades((prev) =>
          prev.map((item) =>
            item.id === id ? { ...item, outcome: won ? 'WIN' : 'LOSS' } : item
          )
        );
      }, settleDelay);
    },
    [selectedAsset, tradeAmount]
  );

  const handleManualTradeClick = useCallback(
    (direction: SignalDirection, price: number) => {
      const ctx = autoClickContextRef.current;
      if (ctx) {
        recordTradeExecution(direction, price, 'AUTO', ctx.timeframe, ctx.idx, ctx.count);
      } else {
        recordTradeExecution(
          direction,
          price,
          'MANUAL',
          selectedTimeframe || '15s',
          1,
          1
        );
      }
    },
    [recordTradeExecution, selectedTimeframe]
  );

  const handleToggleAutoTrade = useCallback(
    (enabled: boolean) => {
      playSoundFx('toggle', soundEnabled);
      setAutoTrade(enabled);
    },
    [soundEnabled]
  );

  const handleSelectTimeframe = useCallback(
    (tf: Timeframe) => {
      if (!session || isScanning || cooldownSeconds > 0) return;
      playSoundFx('select', soundEnabled);
      setSelectedTimeframe(tf);
      setSelectedTradeCount(null);
    },
    [session, isScanning, cooldownSeconds, soundEnabled]
  );

  const handleConfirmApiKey = useCallback(
    async (rawKey: string): Promise<boolean> => {
      const tokens = rawKey
        .split(/[\s,;]+/)
        .map((k) => k.trim())
        .filter(Boolean);
      const uniqueTokens = Array.from(new Set(tokens));
      const trimmed = uniqueTokens.join(',');

      if (uniqueTokens.length === 0) {
        setApiKeyError(
          lang === 'bn'
            ? 'অনুগ্রহ করে আপনার Gemini API Key দিন।'
            : 'Please enter your Gemini API Key.'
        );
        return false;
      }

      if (uniqueTokens.some((k) => k.length < 16)) {
        setApiKeyError(
          lang === 'bn'
            ? 'সঠিক Gemini API Key দিন (প্রতিটি Key কমা বা নতুন লাইনে আলাদা করুন)।'
            : 'Enter valid Gemini API Key(s) separated by commas or new lines.'
        );
        return false;
      }

      const looksLikeGeminiKey = uniqueTokens.every((k) =>
        /^(?:AIza|AQ\.)[0-9A-Za-z._-]{20,}$/.test(k)
      );
      setIsConfirmingApiKey(true);
      setApiKeyError(null);
      setScanError(null);

      try {
        const res = await fetch('/api/trade-analyze', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ mode: 'verify', apiKey: trimmed, apiKeys: uniqueTokens })
        });
        const data = (await res.json().catch(() => ({}))) as {
          ok?: boolean;
          error?: string;
        };

        const errStr = (data.error || '').toLowerCase();
        const isExplicitBadKey =
          res.status === 401 ||
          res.status === 403 ||
          (res.status === 400 &&
            (/api_key_invalid|not valid|invalid|সঠিক নয়/i.test(errStr) || !looksLikeGeminiKey));

        if ((!res.ok || !data.ok) && (isExplicitBadKey || !looksLikeGeminiKey)) {
          throw new Error(
            data.error ||
              (lang === 'bn'
                ? 'API Key সঠিক নয়। সঠিক Gemini API Key দিয়ে আবার Confirm করুন।'
                : 'Could not verify Gemini API Key.')
          );
        }

        saveActiveApiKey(trimmed);
        setConfirmedApiKey(trimmed);
        setApiKeyHistory((prev) => upsertApiKeyHistory(prev, trimmed));
        setApiKeyError(null);
        playSoundFx('signalUp', soundEnabled);
        speakBengali(
          uniqueTokens.length > 1
            ? `${uniqueTokens.length}টি API Key সফলভাবে যুক্ত হয়েছে।`
            : 'API Key সফলভাবে যুক্ত হয়েছে।',
          adminSettings.voiceEnabled
        );
        return true;
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        const isNetworkError =
          err instanceof TypeError || /failed to fetch|network/i.test(msg);
        if (isNetworkError && looksLikeGeminiKey) {
          saveActiveApiKey(trimmed);
          setConfirmedApiKey(trimmed);
          setApiKeyHistory((prev) => upsertApiKeyHistory(prev, trimmed));
          setApiKeyError(null);
          playSoundFx('signalUp', soundEnabled);
          return true;
        }
        setApiKeyError(msg);
        playSoundFx('signalDown', soundEnabled);
        return false;
      } finally {
        setIsConfirmingApiKey(false);
      }
    },
    [lang, soundEnabled, adminSettings.voiceEnabled]
  );

  const liveUserMsgIdRef = useRef<string | null>(null);
  const liveBotMsgIdRef = useRef<string | null>(null);
  const executeToolCallsRef = useRef<((calls: LiveToolCall[]) => Promise<LiveToolResponseItem[]>) | null>(null);

  const appendLiveTranscript = useCallback(
    (sender: 'user' | 'bot', chunk: string) => {
      const piece = chunk;
      if (!piece.trim()) return;
      const targetRef = sender === 'user' ? liveUserMsgIdRef : liveBotMsgIdRef;
      const otherRef = sender === 'user' ? liveBotMsgIdRef : liveUserMsgIdRef;
      otherRef.current = null;

      if (sender === 'user') {
        setTalkSecondsLeft(10);
      }

      if (!targetRef.current) {
        const newId = `live-${sender}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
        targetRef.current = newId;
        setChatMessages((prev) => [
          ...prev.slice(-24),
          {
            id: newId,
            sender,
            text: piece.trimStart(),
            timestamp: Date.now()
          }
        ]);
      } else {
        const currentId = targetRef.current;
        setChatMessages((prev) =>
          prev.map((m) => (m.id === currentId ? { ...m, text: m.text + piece } : m))
        );
      }
    },
    []
  );

  const liveCurrentState = useMemo(
    () => ({
      asset: selectedAsset,
      price: latestPriceRef.current,
      timeframe: selectedTimeframe || '5s',
      tradeCount: selectedTradeCount || 1,
      autoTrade,
      tradeAmount
    }),
    [selectedAsset, selectedTimeframe, selectedTradeCount, autoTrade, tradeAmount]
  );

  const geminiLive = useGeminiLive({
    apiKey: confirmedApiKey,
    lang,
    lastTrade: lastTradeContext,
    currentState: liveCurrentState,
    onUserTranscript: (chunk) => appendLiveTranscript('user', chunk),
    onBotTranscript: (chunk) => appendLiveTranscript('bot', chunk),
    onToolCall: (calls) =>
      executeToolCallsRef.current ? executeToolCallsRef.current(calls) : Promise.resolve([]),
    onTurnComplete: () => {
      liveUserMsgIdRef.current = null;
      liveBotMsgIdRef.current = null;
    }
  });

  const stopLiveMicRef = useRef(geminiLive.stopMicCapture);
  stopLiveMicRef.current = geminiLive.stopMicCapture;

  const handleClearApiKey = useCallback(() => {
    saveActiveApiKey('');
    setConfirmedApiKey('');
    setApiKeyError(null);
    talkMutedRef.current = true;
    setTalkActive(false);
    setTalkMuted(true);
    setTalkSecondsLeft(0);
    setMicArmSeq(0);
    geminiLive.stopLive();
    stopSpeaking();
  }, [geminiLive]);

  const handleSwitchApiKey = useCallback(
    (entryKey: string) => {
      const normalized = entryKey.trim();
      if (!normalized) return;
      saveActiveApiKey(normalized);
      setConfirmedApiKey(normalized);
      setApiKeyHistory((prev) => upsertApiKeyHistory(prev, normalized));
      setApiKeyError(null);
      setScanError(null);
      talkMutedRef.current = true;
      setTalkActive(false);
      setTalkMuted(true);
      setTalkSecondsLeft(0);
      setMicArmSeq(0);
      geminiLive.stopLive();
      stopSpeaking();
      playSoundFx('signalUp', soundEnabled);
    },
    [geminiLive, soundEnabled]
  );

  const handleDeleteApiKeyFromHistory = useCallback(
    (entryKey: string) => {
      setApiKeyHistory((prev) => removeApiKeyFromHistory(prev, entryKey));
      if (entryKey.trim() === confirmedApiKey) {
        handleClearApiKey();
      } else {
        playSoundFx('select', soundEnabled);
      }
    },
    [confirmedApiKey, handleClearApiKey, soundEnabled]
  );

  const latestAppStateRef = useRef({
    session,
    confirmedApiKey,
    hasActiveApiAccess,
    selectedAsset,
    selectedTimeframe,
    selectedTradeCount,
    autoTrade,
    tradeAmount,
    soundEnabled,
    lang,
    voiceEnabled: adminSettings.voiceEnabled,
    lastTradeContext,
    isScanning
  });
  latestAppStateRef.current = {
    session,
    confirmedApiKey,
    hasActiveApiAccess,
    selectedAsset,
    selectedTimeframe,
    selectedTradeCount,
    autoTrade,
    tradeAmount,
    soundEnabled,
    lang,
    voiceEnabled: adminSettings.voiceEnabled,
    lastTradeContext,
    isScanning
  };

  const executeScanForSignal = useCallback(
    async (
      tfOverride?: Timeframe,
      countOverride?: TradeCount,
      autoOverride?: boolean,
      silentVoice = false,
      assetOverride?: string
    ): Promise<{
      ok: boolean;
      direction?: SignalDirection;
      asset?: string;
      timeframe?: Timeframe;
      tradeCount?: TradeCount;
      confidence?: number;
      reason3Words?: string;
      reason3WordsEn?: string;
      rsi?: number;
      emaTrend?: 'BULLISH' | 'BEARISH';
      executed?: boolean;
      error?: string;
    }> => {
      const snap = latestAppStateRef.current;
      if (!snap.session || !snap.hasActiveApiAccess) {
        return { ok: false, error: 'Session locked or API key missing.' };
      }
      if (snap.isScanning) {
        return { ok: false, error: 'Scan already in progress.' };
      }

      const tfSnapshot: Timeframe = tfOverride || snap.selectedTimeframe || '5s';
      const count: TradeCount = countOverride || snap.selectedTradeCount || 1;
      const autoSnapshot: boolean =
        typeof autoOverride === 'boolean' ? autoOverride : snap.autoTrade;
      const soundSnapshot = snap.soundEnabled;
      const assetSnapshot = assetOverride || snap.selectedAsset;
      const langSnapshot = snap.lang;
      const voiceSnapshot = !silentVoice && snap.voiceEnabled;
      const candlesSnapshot = latestCandlesRef.current.slice(-16);
      const priceSnapshot = latestPriceRef.current;

      playSoundFx('launch', soundSnapshot);
      setMicArmSeq(0);
      stopLiveMicRef.current();
      setSelectedTimeframe(tfSnapshot);
      setSelectedTradeCount(count);
      setCooldownSeconds(0);
      setIsScanning(true);
      setScanError(null);
      setActiveSignal(null);

      if (voiceSnapshot) {
        speakBengali(BN_VOICE_MESSAGES.scanStart(tfSnapshot, count), true);
      }

      try {
        const bodyPayload = JSON.stringify({
          mode: 'analyze',
          apiKey: snap.confirmedApiKey || undefined,
          lang: langSnapshot,
          asset: assetSnapshot,
          timeframe: tfSnapshot,
          tradeCount: count,
          entryPrice: priceSnapshot,
          candles: candlesSnapshot
        });

        const fetchSignal = async (attempt = 0): Promise<{
          direction: SignalDirection;
          confidence: number;
          reason3Words: string;
          reason3WordsEn: string;
          rsi: number;
          emaTrend: 'BULLISH' | 'BEARISH';
        }> => {
          try {
            const res = await fetch('/api/trade-analyze', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: bodyPayload
            });
            const data = (await res.json().catch(() => ({}))) as {
              signal?: {
                direction: SignalDirection;
                confidence: number;
                reason3Words: string;
                reason3WordsEn: string;
                rsi: number;
                emaTrend: 'BULLISH' | 'BEARISH';
              };
              error?: string;
            };

            if (!res.ok || !data.signal) {
              if ((res.status === 502 || res.status === 503 || res.status === 504) && attempt < 1) {
                await new Promise((r) => window.setTimeout(r, 250));
                return fetchSignal(attempt + 1);
              }
              throw new Error(
                data.error ||
                  (langSnapshot === 'bn'
                    ? 'অ্যানালাইসিস ব্যর্থ হয়েছে। আপনার Gemini API Key পরীক্ষা করুন।'
                    : 'AI analysis failed. Please check your Gemini API Key.')
              );
            }
            return data.signal;
          } catch (err) {
            const m = err instanceof Error ? err.message : String(err);
            if (attempt < 1 && /failed to fetch|network|load failed/i.test(m)) {
              await new Promise((r) => window.setTimeout(r, 250));
              return fetchSignal(attempt + 1);
            }
            throw err;
          }
        };

        const aiSignal = await fetchSignal(0);
        const direction: SignalDirection = aiSignal.direction === 'DOWN' ? 'DOWN' : 'UP';
        const signal: TradeAnalysisContext = {
          direction,
          timeframe: tfSnapshot,
          tradeCount: count,
          confidence: aiSignal.confidence,
          timestamp: Date.now(),
          autoExecuted: autoSnapshot,
          asset: assetSnapshot,
          entryPrice: priceSnapshot,
          reason3Words: aiSignal.reason3Words,
          reason3WordsEn: aiSignal.reason3WordsEn,
          rsi: aiSignal.rsi,
          emaTrend: aiSignal.emaTrend
        };

        setIsScanning(false);
        setActiveSignal(signal);
        setLastTradeContext(signal);
        setCooldownSeconds(2);

        const autoNote =
          langSnapshot === 'bn'
            ? `আমরা এই ${direction === 'UP' ? 'UP (BUY)' : 'DOWN (SELL)'} ট্রেডটা "${signal.reason3Words}"-এর জন্য নিছি (${signal.asset}, ${signal.timeframe}, কনফিডেন্স ${signal.confidence}%)।`
            : `We took this ${direction} trade for "${signal.reason3WordsEn}" (${signal.asset}, ${signal.timeframe}, ${signal.confidence}% confidence).`;

        setChatMessages((prev) => [
          ...prev.slice(-24),
          {
            id: `bot-sig-${Date.now()}`,
            sender: 'bot',
            text: autoNote,
            timestamp: Date.now()
          }
        ]);

        playSoundFx(direction === 'UP' ? 'signalUp' : 'signalDown', soundSnapshot);
        if (voiceSnapshot) {
          speakBengali(
            direction === 'UP'
              ? BN_VOICE_MESSAGES.signalUp(count, autoSnapshot, signal.reason3Words)
              : BN_VOICE_MESSAGES.signalDown(count, autoSnapshot, signal.reason3Words),
            true
          );
        }

        if (autoSnapshot) {
          setIsExecutingTrades(true);
          try {
            const safeBtn = findSafeTradeButton(direction);
            setLastAutoClickedAction(direction);
            window.setTimeout(() => setLastAutoClickedAction(null), 1400);

            for (let i = 1; i <= count; i++) {
              window.setTimeout(() => {
                playSoundFx('tradePlace', soundSnapshot);
                if (safeBtn) {
                  autoClickContextRef.current = {
                    timeframe: tfSnapshot,
                    count,
                    idx: i
                  };
                  safeBtn.click();
                  autoClickContextRef.current = null;
                } else {
                  recordTradeExecution(
                    direction,
                    latestPriceRef.current,
                    'AUTO',
                    tfSnapshot,
                    i,
                    count
                  );
                }
              }, (i - 1) * 180);
            }

            await new Promise((resolve) =>
              window.setTimeout(resolve, (Math.max(1, count) - 1) * 180 + 450)
            );
          } finally {
            setIsExecutingTrades(false);
          }
        }

        return {
          ok: true,
          direction,
          asset: signal.asset,
          timeframe: tfSnapshot,
          tradeCount: count,
          confidence: signal.confidence,
          reason3Words: signal.reason3Words,
          reason3WordsEn: signal.reason3WordsEn,
          rsi: signal.rsi,
          emaTrend: signal.emaTrend,
          executed: autoSnapshot
        };
      } catch (err) {
        const rawMsg = err instanceof Error ? err.message : String(err);
        const msg = /abort|timeout|timed out|504|gateway/i.test(rawMsg)
          ? langSnapshot === 'bn'
            ? 'সার্ভারে সাময়িক চাপ বেশি — অনুগ্রহ করে আবার স্ক্যান দিন।'
            : 'Server busy — please scan again.'
          : rawMsg;
        setIsScanning(false);
        setScanError(msg);
        window.setTimeout(() => setScanError(null), 5000);
        playSoundFx('signalDown', soundSnapshot);
        if (voiceSnapshot) {
          speakBengali(msg, true);
        }
        return { ok: false, error: msg };
      }
    },
    [recordTradeExecution]
  );

  const handleSelectTradeCount = useCallback(
    async (count: TradeCount) => {
      if (!session || !hasActiveApiAccess || !selectedTimeframe || isScanning || cooldownSeconds > 0) return;
      await executeScanForSignal(selectedTimeframe, count, autoTrade, false);
    },
    [session, hasActiveApiAccess, selectedTimeframe, isScanning, cooldownSeconds, autoTrade, executeScanForSignal]
  );

  const executeLiveToolCalls = useCallback(
    async (calls: LiveToolCall[]): Promise<LiveToolResponseItem[]> => {
      const responses: LiveToolResponseItem[] = [];
      let effectiveAsset = latestAppStateRef.current.selectedAsset;
      let effectiveTf: Timeframe = latestAppStateRef.current.selectedTimeframe || '5s';
      let effectiveCount: TradeCount = latestAppStateRef.current.selectedTradeCount || 1;
      let effectiveAuto = latestAppStateRef.current.autoTrade;

      for (const call of calls) {
        const args = call.args || {};
        const snap = latestAppStateRef.current;

        if (call.name === 'scan_market') {
          const rawTf = typeof args.timeframe === 'string' ? args.timeframe.trim() : '';
          const validTf = VALID_TIMEFRAMES.includes(rawTf as Timeframe)
            ? (rawTf as Timeframe)
            : effectiveTf;
          const rawCnt = Number(args.tradeCount);
          const validCnt =
            Number.isFinite(rawCnt) && rawCnt >= 1 && rawCnt <= 5
              ? (Math.round(rawCnt) as TradeCount)
              : effectiveCount;
          const autoOverride = typeof args.autoTrade === 'boolean' ? args.autoTrade : true;
          setAutoTrade(autoOverride);
          latestAppStateRef.current.autoTrade = autoOverride;
          const result = await executeScanForSignal(
            validTf,
            validCnt,
            autoOverride,
            true,
            effectiveAsset
          );
          responses.push({
            id: call.id,
            name: call.name,
            response: result as Record<string, unknown>
          });
          continue;
        }

        if (call.name === 'change_market') {
          const prevAsset = effectiveAsset;
          const targetAsset = resolveMarketSymbol(args.asset, prevAsset);
          effectiveAsset = targetAsset;
          latestAppStateRef.current.selectedAsset = targetAsset;
          setSelectedAsset(targetAsset);
          playSoundFx('select', snap.soundEnabled);
          responses.push({
            id: call.id,
            name: call.name,
            response: {
              ok: true,
              previousAsset: prevAsset,
              selectedAsset: targetAsset,
              availableMarkets: ASSETS.map((a) => a.symbol)
            }
          });
          continue;
        }

        if (call.name === 'set_trade_settings') {
          let nextTf = effectiveTf;
          let nextCnt = effectiveCount;
          let nextAuto = effectiveAuto;
          let nextAmount = snap.tradeAmount;

          if (typeof args.timeframe === 'string') {
            const tfCand = args.timeframe.trim() as Timeframe;
            if (VALID_TIMEFRAMES.includes(tfCand)) {
              nextTf = tfCand;
              effectiveTf = tfCand;
              latestAppStateRef.current.selectedTimeframe = tfCand;
              setSelectedTimeframe(tfCand);
            }
          }
          if (args.tradeCount !== undefined) {
            const cnt = Math.round(Number(args.tradeCount));
            if (cnt >= 1 && cnt <= 5) {
              nextCnt = cnt as TradeCount;
              effectiveCount = nextCnt;
              latestAppStateRef.current.selectedTradeCount = nextCnt;
              setSelectedTradeCount(nextCnt);
            }
          }
          if (typeof args.autoTrade === 'boolean') {
            nextAuto = args.autoTrade;
            effectiveAuto = nextAuto;
            latestAppStateRef.current.autoTrade = nextAuto;
            setAutoTrade(nextAuto);
          }
          if (args.tradeAmount !== undefined) {
            const amt = Math.round(Number(args.tradeAmount));
            if (Number.isFinite(amt) && amt >= 1 && amt <= 5000) {
              nextAmount = amt;
              latestAppStateRef.current.tradeAmount = amt;
              setTradeAmount(amt);
            }
          }

          playSoundFx('toggle', snap.soundEnabled);
          responses.push({
            id: call.id,
            name: call.name,
            response: {
              ok: true,
              timeframe: nextTf,
              tradeCount: nextCnt,
              autoTrade: nextAuto,
              tradeAmount: nextAmount
            }
          });
          continue;
        }

        if (call.name === 'place_manual_trade') {
          const dir: SignalDirection =
            String(args.direction || 'UP').toUpperCase() === 'DOWN' ? 'DOWN' : 'UP';
          const cntRaw = Math.round(Number(args.tradeCount || snap.selectedTradeCount || 1));
          const count: TradeCount = (Math.max(1, Math.min(5, cntRaw)) as TradeCount) || 1;
          const tf = snap.selectedTimeframe || '5s';
          const safeBtn = findSafeTradeButton(dir);

          setIsExecutingTrades(true);
          try {
            setLastAutoClickedAction(dir);
            window.setTimeout(() => setLastAutoClickedAction(null), 1400);
            playSoundFx(dir === 'UP' ? 'signalUp' : 'signalDown', snap.soundEnabled);

            for (let i = 1; i <= count; i++) {
              window.setTimeout(() => {
                playSoundFx('tradePlace', snap.soundEnabled);
                if (safeBtn) {
                  autoClickContextRef.current = { timeframe: tf, count, idx: i };
                  safeBtn.click();
                  autoClickContextRef.current = null;
                } else {
                  recordTradeExecution(dir, latestPriceRef.current, 'AUTO', tf, i, count);
                }
              }, (i - 1) * 180);
            }

            await new Promise((resolve) =>
              window.setTimeout(resolve, (Math.max(1, count) - 1) * 180 + 450)
            );
          } finally {
            setIsExecutingTrades(false);
          }

          responses.push({
            id: call.id,
            name: call.name,
            response: {
              ok: true,
              direction: dir,
              asset: snap.selectedAsset,
              timeframe: tf,
              tradeCount: count,
              entryPrice: latestPriceRef.current
            }
          });
          continue;
        }

        if (call.name === 'get_market_status') {
          responses.push({
            id: call.id,
            name: call.name,
            response: {
              ok: true,
              asset: snap.selectedAsset,
              livePrice: latestPriceRef.current,
              timeframe: snap.selectedTimeframe || '5s',
              tradeCount: snap.selectedTradeCount || 1,
              autoTrade: snap.autoTrade,
              tradeAmount: snap.tradeAmount,
              lastTrade: snap.lastTradeContext,
              availableMarkets: ASSETS.map((a) => a.symbol)
            }
          });
          continue;
        }

        responses.push({
          id: call.id,
          name: call.name,
          response: { ok: false, error: `Unknown tool: ${call.name}` }
        });
      }

      return responses;
    },
    [executeScanForSignal, recordTradeExecution]
  );

  executeToolCallsRef.current = executeLiveToolCalls;

  // 10-Second Inactivity Auto-Mute Countdown for Gemini Live Trading Talk
  const talkBusyRef = useRef(false);
  talkBusyRef.current = isBotThinking || isScanning || isExecutingTrades || geminiLive.isSpeaking;

  useEffect(() => {
    if (!talkActive || talkMuted) return;
    const timer = window.setInterval(() => {
      if (talkBusyRef.current) return;
      setTalkSecondsLeft((prev) => {
        if (prev <= 1) {
          talkMutedRef.current = true;
          setTalkActive(false);
          setTalkMuted(true);
          setMicArmSeq(0);
          liveUserMsgIdRef.current = null;
          liveBotMsgIdRef.current = null;
          geminiLive.stopLive();
          stopSpeaking();
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(timer);
  }, [talkActive, talkMuted, geminiLive.stopLive]);

  const handleStartTalkSession = useCallback(
    (withMic = true) => {
      if (!hasActiveApiAccess) return;
      talkMutedRef.current = false;
      liveUserMsgIdRef.current = null;
      liveBotMsgIdRef.current = null;
      setTalkError(null);
      setTalkMuted(false);
      setTalkSecondsLeft(10);
      setTalkActive(true);
      setMicArmSeq((prev) => (withMic ? prev + 1 : 0));
      geminiLive.startLive(withMic);
    },
    [hasActiveApiAccess, geminiLive.startLive]
  );

  const handleMuteTalkSession = useCallback(() => {
    talkMutedRef.current = true;
    liveUserMsgIdRef.current = null;
    liveBotMsgIdRef.current = null;
    setTalkActive(false);
    setTalkMuted(true);
    setTalkSecondsLeft(0);
    setMicArmSeq(0);
    geminiLive.stopLive();
    stopSpeaking();
  }, [geminiLive.stopLive]);

  const handleAskBotQuestion = useCallback(
    async (questionText: string) => {
      const clean = questionText.trim();
      if (!clean || !hasActiveApiAccess) return;

      talkMutedRef.current = false;
      setTalkMuted(false);
      setTalkActive(true);
      setTalkSecondsLeft(10);
      liveUserMsgIdRef.current = null;
      liveBotMsgIdRef.current = null;

      const userMsg: BotChatMessage = {
        id: `usr-${Date.now()}`,
        sender: 'user',
        text: clean,
        timestamp: Date.now()
      };
      const recentHistory = [...chatMessagesRef.current, userMsg]
        .slice(-6)
        .map((m) => ({ sender: m.sender, text: m.text }));

      setChatMessages((prev) => [...prev.slice(-24), userMsg]);
      setTalkError(null);
      playSoundFx('orb', soundEnabled);

      if (geminiLive.sendLiveText(clean)) {
        return;
      }

      setIsBotThinking(true);

      const formatToolSummary = (results: LiveToolResponseItem[]): string =>
        results
          .map((r) => {
            const resp = r.response;
            if (r.name === 'scan_market') {
              if (!resp.ok) return String(resp.error || 'স্ক্যান ব্যর্থ');
              return lang === 'bn'
                ? `${resp.asset} (${resp.timeframe}) স্ক্যান সম্পন্ন: ${resp.direction} (${resp.reason3Words}, ${resp.confidence}%)।`
                : `Scanned ${resp.asset} (${resp.timeframe}): ${resp.direction} (${resp.reason3WordsEn}, ${resp.confidence}%).`;
            }
            if (r.name === 'change_market') {
              return lang === 'bn'
                ? `মার্কেট পরিবর্তন হয়ে ${resp.selectedAsset} সেট হয়েছে।`
                : `Switched market to ${resp.selectedAsset}.`;
            }
            if (r.name === 'set_trade_settings') {
              return lang === 'bn'
                ? `সেটিংস আপডেট: ${resp.timeframe}, ${resp.tradeCount}x ট্রেড, অটো ${resp.autoTrade ? 'ON' : 'OFF'}, $${resp.tradeAmount}।`
                : `Updated settings: ${resp.timeframe}, ${resp.tradeCount}x, Auto ${resp.autoTrade ? 'ON' : 'OFF'}, $${resp.tradeAmount}.`;
            }
            if (r.name === 'place_manual_trade') {
              return lang === 'bn'
                ? `${resp.asset}-এ ${resp.tradeCount}x ${resp.direction} ট্রেড নেওয়া হয়েছে।`
                : `Placed ${resp.tradeCount}x ${resp.direction} trade on ${resp.asset}.`;
            }
            return lang === 'bn'
              ? `${resp.asset} · দাম ${resp.livePrice} · ${resp.timeframe} · ${resp.tradeCount}x।`
              : `${resp.asset} · Price ${resp.livePrice} · ${resp.timeframe} · ${resp.tradeCount}x.`;
          })
          .join(' ');

      try {
        const fastCalls = tryFastLocalCommand(clean);
        let summaryReply = '';

        if (fastCalls && fastCalls.length > 0) {
          const fastResults = await executeLiveToolCalls(fastCalls);
          summaryReply = formatToolSummary(fastResults);
        } else {
          const talkBody = JSON.stringify({
            message: clean,
            apiKey: confirmedApiKey || undefined,
            lang,
            lastTrade: lastTradeContext,
            currentState: {
              asset: selectedAsset,
              price: latestPriceRef.current,
              timeframe: selectedTimeframe || '5s',
              tradeCount: selectedTradeCount || 1,
              autoTrade,
              tradeAmount
            },
            history: recentHistory
          });

          const fetchTalk = async (attempt = 0): Promise<{
            reply?: string;
            toolCalls?: LiveToolCall[];
            error?: string;
          }> => {
            try {
              const res = await fetch('/api/trading-talk', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: talkBody
              });
              const data = (await res.json().catch(() => ({}))) as {
                reply?: string;
                toolCalls?: LiveToolCall[];
                error?: string;
              };
              if (!res.ok || (!data.reply && (!data.toolCalls || data.toolCalls.length === 0))) {
                if ((res.status === 502 || res.status === 503 || res.status === 504) && attempt < 1) {
                  await new Promise((r) => window.setTimeout(r, 250));
                  return fetchTalk(attempt + 1);
                }
                throw new Error(data.error || `Request failed (${res.status})`);
              }
              return data;
            } catch (err) {
              const m = err instanceof Error ? err.message : String(err);
              if (attempt < 1 && /failed to fetch|network|load failed/i.test(m)) {
                await new Promise((r) => window.setTimeout(r, 250));
                return fetchTalk(attempt + 1);
              }
              throw err;
            }
          };

          const data = await fetchTalk(0);

          summaryReply = (data.reply || '').trim();
          if (data.toolCalls && data.toolCalls.length > 0) {
            const results = await executeLiveToolCalls(data.toolCalls);
            if (!summaryReply) {
              summaryReply = formatToolSummary(results);
            }
          }
        }

        if (summaryReply) {
          setChatMessages((prev) => [
            ...prev.slice(-24),
            {
              id: `bot-${Date.now() + 1}`,
              sender: 'bot',
              text: summaryReply,
              timestamp: Date.now() + 1
            }
          ]);
          if (adminSettings.voiceEnabled) {
            speakBengali(summaryReply, true);
          }
          if (!talkMutedRef.current) {
            setTalkSecondsLeft(10);
          }
        }
      } catch (err) {
        const rawMsg = err instanceof Error ? err.message : String(err);
        let friendly = rawMsg;
        if (/429|resource_exhausted|quota|rate-limit|exceeded/i.test(rawMsg)) {
          friendly =
            lang === 'bn'
              ? 'এই API Key-এর ফ্রি লিমিট (429) শেষ। Google AI Studio-তে "New Project"-এ নতুন Key তৈরি করে সেটিংসে (⚙) দিন।'
              : 'Free quota limit (429) reached. Create a key in a New Project in Google AI Studio and set it in Settings.';
        } else if (/api_key_invalid|api key not valid|invalid api key/i.test(rawMsg)) {
          friendly =
            lang === 'bn'
              ? 'API Key সঠিক নয়। সেটিংস (⚙) থেকে সঠিক Key দিন।'
              : 'Invalid API Key. Please check Settings.';
        } else if (/abort|timeout|timed out|504|gateway/i.test(rawMsg)) {
          friendly =
            lang === 'bn'
              ? 'সার্ভারে সাময়িক চাপ বেশি — অনুগ্রহ করে আবার বলুন।'
              : 'Server busy — please try again.';
        } else if (rawMsg.trim().startsWith('{')) {
          friendly =
            lang === 'bn'
              ? 'Gemini সংযোগে সমস্যা হয়েছে — আবার চেষ্টা করুন।'
              : 'Gemini connection error — please try again.';
        }
        setTalkError(friendly);
        window.setTimeout(() => setTalkError(null), 7000);
      } finally {
        setIsBotThinking(false);
      }
    },
    [
      lastTradeContext,
      confirmedApiKey,
      hasActiveApiAccess,
      lang,
      soundEnabled,
      adminSettings.voiceEnabled,
      geminiLive.sendLiveText,
      selectedAsset,
      selectedTimeframe,
      selectedTradeCount,
      autoTrade,
      tradeAmount,
      executeLiveToolCalls
    ]
  );

  const handleSpeakBotReply = useCallback((text: string) => {
    if (talkMutedRef.current) return;
    speakBengali(text, true);
  }, []);

  // Admin Handlers
  const handleConnectCloud = async () => {
    setCloudAuthLoading(true);
    setCloudAuthError(null);
    try {
      const user = await signInAdminWithGoogle();
      if (!isAuthorizedAdminUser(user)) {
        setCloudAuthError(
          lang === 'bn'
            ? `এই অ্যাকাউন্ট (${user.email || 'Unknown'}) অনুমোদিত নয়। ${ADMIN_BOOTSTRAP_EMAIL} দিয়ে লগইন করুন।`
            : `Unauthorized account (${user.email || 'Unknown'}). Sign in with ${ADMIN_BOOTSTRAP_EMAIL}.`
        );
      }
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      if (msg.includes('unauthorized-domain')) {
        setCloudAuthError(
          lang === 'bn'
            ? `এই ডোমেইনটি (${window.location.hostname}) Firebase Authorized Domains-এ যোগ করুন।`
            : `Add ${window.location.hostname} to Firebase Console -> Authentication -> Authorized domains.`
        );
      } else {
        setCloudAuthError(msg);
      }
    } finally {
      setCloudAuthLoading(false);
    }
  };

  const handleDisconnectCloud = async () => {
    await signOutAdminGoogle();
    setCloudAuthError(null);
  };

  const handleSyncLocalToCloud = async () => {
    if (!cloudSyncActive) return;
    for (const rec of passKeys) {
      if (getPassKeyStatus(rec) === 'ACTIVE') {
        await savePassKeyToFirestore(rec);
      }
    }
  };

  const handleCreatePassKey = (record: PassKeyRecord) => {
    setPassKeys((prev) => [record, ...prev]);
    if (cloudSyncActive) {
      void savePassKeyToFirestore(record);
    }
  };

  const handleRenewPassKey = (
    id: string,
    newKey: string,
    durationMs: number,
    durationLabel: string
  ) => {
    const now = Date.now();
    const signed = verifySignedPassKey(newKey);
    const nextExpires = signed ? signed.expiresAt : now + durationMs;
    const normalizedKey = signed ? signed.key : newKey;
    const targetOld = passKeys.find((k) => k.id === id);

    unmarkPasskeyUsedLocally(normalizedKey);
    if (targetOld) unmarkPasskeyUsedLocally(targetOld.key);

    setPassKeys((prev) =>
      prev.map((item) =>
        item.id === id
          ? {
              ...item,
              key: normalizedKey,
              durationMs,
              durationLabel,
              expiresAt: nextExpires,
              revoked: false
            }
          : item
      )
    );

    if (cloudSyncActive && targetOld) {
      void renewPassKeyInFirestore(targetOld.key, {
        ...targetOld,
        key: normalizedKey,
        durationMs,
        durationLabel,
        expiresAt: nextExpires,
        revoked: false
      });
    }

    // Sync active session if it belongs to this key
    setSession((curr) => {
      if (
        curr &&
        (curr.passKey === normalizedKey ||
          passKeys.find((k) => k.id === id)?.key === curr.passKey)
      ) {
        const updated: ActiveSession = {
          passKey: normalizedKey,
          unlockedAt: curr.unlockedAt,
          expiresAt: nextExpires
        };
        saveActiveSession(updated);
        return updated;
      }
      return curr;
    });
  };

  const handleRevokePassKey = (id: string) => {
    const target = passKeys.find((k) => k.id === id);
    setPassKeys((prev) =>
      prev.map((item) => (item.id === id ? { ...item, revoked: true } : item))
    );
    if (cloudSyncActive && target) {
      void revokePassKeyInFirestore(target.key);
    }
  };

  const handleDeletePassKey = (id: string) => {
    const target = passKeys.find((k) => k.id === id);
    if (target) unmarkPasskeyUsedLocally(target.key);
    setPassKeys((prev) => prev.filter((item) => item.id !== id));
    if (cloudSyncActive && target) {
      void deletePassKeyFromFirestore(target.key);
    }
  };

  return (
    <div className="min-h-screen bg-[#060a14] text-slate-100">
      {/* Full-Viewport Top-to-Bottom Laser Scan Overlay */}
      {isScanning && (
        <div
          className="pointer-events-none fixed inset-0 z-50 overflow-hidden"
          aria-hidden="true"
        >
          <div className="animate-laser-sweep h-1.5 w-full bg-gradient-to-r from-transparent via-[#00e5ff] to-transparent shadow-[0_0_32px_8px_rgba(0,229,255,0.8)]" />
        </div>
      )}

      {/* 3-Zone Top Navigation Contract */}
      <header className="sticky top-0 z-30 border-b border-white/10 bg-[#060a14]/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-[1440px] items-center justify-between gap-4 px-4 py-3.5 sm:gap-8 sm:px-6">
          {/* Zone 1: Brand Wordmark */}
          <button
            type="button"
            onClick={() => setActiveTab('terminal')}
            className="flex shrink-0 items-center gap-2.5 whitespace-nowrap text-left focus-visible:outline-2 focus-visible:outline-[#00e5ff]"
          >
            <TradeLensLogo size={26} />
            <span className="text-base font-extrabold tracking-tight text-white sm:text-lg">
              {t.appName}
            </span>
          </button>

          {/* Zone 2: Clean Single-Line Nav Links */}
          <nav className="flex items-center gap-4 overflow-x-auto sm:gap-7" aria-label="Primary">
            {(
              [
                { id: 'terminal', label: t.navTerminal },
                { id: 'admin', label: t.navAdmin },
                { id: 'export', label: t.navExport }
              ] as const
            ).map((item) => {
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={`shrink-0 whitespace-nowrap border-b-2 py-1 text-xs font-semibold transition-colors sm:text-sm ${
                    active
                      ? 'border-[#00e5ff] text-[#00e5ff]'
                      : 'border-transparent text-slate-400 hover:text-white'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: 1 Primary Action (Language Toggle) */}
          <div className="shrink-0">
            <button
              type="button"
              onClick={() => setLang((prev) => (prev === 'bn' ? 'en' : 'bn'))}
              className="whitespace-nowrap rounded-lg border border-white/15 bg-[#0c1324] px-3.5 py-1.5 text-xs font-bold text-[#00e5ff] transition-colors hover:border-[#00e5ff]/60 focus-visible:outline-2 focus-visible:outline-[#00e5ff]"
            >
              {t.langToggle}
            </button>
          </div>
        </div>
      </header>

      {/* Main Content Viewport */}
      <main className="mx-auto max-w-[1440px] space-y-6 px-4 py-6 pb-28 sm:px-6">
        {activeTab === 'terminal' && (
          <>
            <BotControlPanel
              lang={lang}
              nowMs={nowMs}
              session={session}
              expiredReason={expiredReason}
              lockError={lockError}
              isVerifying={isVerifyingKey}
              onUnlock={handleUnlock}
              onLockSession={handleLockSession}
              onNavigateAdmin={() => setActiveTab('admin')}
              selectedTimeframe={selectedTimeframe}
              onSelectTimeframe={handleSelectTimeframe}
              selectedTradeCount={selectedTradeCount}
              onSelectTradeCount={handleSelectTradeCount}
              onResetSelection={() => {
                playSoundFx('select', soundEnabled);
                setSelectedTimeframe(null);
                setSelectedTradeCount(null);
              }}
              autoTrade={autoTrade}
              onToggleAutoTrade={handleToggleAutoTrade}
              isScanning={isScanning}
              cooldownSeconds={cooldownSeconds}
              voiceEnabled={adminSettings.voiceEnabled}
              onToggleVoice={() => {
                playSoundFx('toggle', soundEnabled);
                setAdminSettings((prev) => ({ ...prev, voiceEnabled: !prev.voiceEnabled }));
              }}
              soundEnabled={soundEnabled}
              lastTrade={lastTradeContext}
              chatMessages={chatMessages}
              onAskQuestion={handleAskBotQuestion}
              onSpeakReply={handleSpeakBotReply}
              talkActive={talkActive}
              talkMuted={talkMuted}
              talkSecondsLeft={talkSecondsLeft}
              isBotThinking={isBotThinking}
              talkError={talkError}
              onStartTalkSession={handleStartTalkSession}
              onMuteTalkSession={handleMuteTalkSession}
              liveStatus={geminiLive.liveStatus}
              liveMicActive={geminiLive.micActive}
              isLiveSpeaking={geminiLive.isSpeaking}
              liveError={geminiLive.liveError}
              onToggleLiveMic={geminiLive.toggleMic}
              micArmSeq={micArmSeq}
              confirmedApiKey={confirmedApiKey}
              apiKeyHistory={apiKeyHistory}
              serverKeyCount={serverKeyCount}
              isConfirmingApiKey={isConfirmingApiKey}
              apiKeyError={apiKeyError}
              scanError={scanError}
              onConfirmApiKey={handleConfirmApiKey}
              onClearApiKey={handleClearApiKey}
              onSwitchApiKey={handleSwitchApiKey}
              onDeleteApiKeyHistory={handleDeleteApiKeyFromHistory}
              onClearApiKeyError={() => setApiKeyError(null)}
            />

            <TradingChartTerminal
              lang={lang}
              isScanning={isScanning}
              trades={trades}
              selectedAsset={selectedAsset}
              onSelectAsset={setSelectedAsset}
              tradeAmount={tradeAmount}
              onChangeTradeAmount={setTradeAmount}
              onManualTradeClick={handleManualTradeClick}
              lastAutoClickedAction={lastAutoClickedAction}
              onPriceChange={(price) => {
                latestPriceRef.current = price;
              }}
              onCandlesChange={(c) => {
                latestCandlesRef.current = c;
              }}
            />
          </>
        )}

        {activeTab === 'admin' && (
          <AdminPanel
            lang={lang}
            nowMs={nowMs}
            adminPin={adminSettings.pin}
            isAdminAuthed={isAdminAuthed}
            onAdminAuthChange={setIsAdminAuthed}
            onUpdateAdminPin={(newPin) =>
              setAdminSettings((prev) => ({ ...prev, pin: newPin }))
            }
            passKeys={passKeys}
            passkeyClaims={passkeyClaims}
            onCreatePassKey={handleCreatePassKey}
            onRenewPassKey={handleRenewPassKey}
            onRevokePassKey={handleRevokePassKey}
            onDeletePassKey={handleDeletePassKey}
            cloudSyncActive={cloudSyncActive}
            cloudUserEmail={cloudUser?.email || null}
            cloudAuthLoading={cloudAuthLoading}
            cloudAuthError={cloudAuthError}
            onConnectCloud={handleConnectCloud}
            onDisconnectCloud={handleDisconnectCloud}
            onSyncLocalToCloud={handleSyncLocalToCloud}
          />
        )}

        {activeTab === 'export' && <ExportBotView lang={lang} passKeys={passKeys} />}
      </main>

      {/* Bold Centered Signal Popup */}
      <SignalPopupModal
        signal={activeSignal}
        lang={lang}
        onClose={() => setActiveSignal(null)}
      />

      {/* Draggable Floating Logo Orb */}
      <DraggableFloatingOrb
        lang={lang}
        nowMs={nowMs}
        session={session}
        onUnlock={handleUnlock}
        lockError={lockError}
        isVerifying={isVerifyingKey}
        selectedTimeframe={selectedTimeframe}
        onSelectTimeframe={handleSelectTimeframe}
        selectedTradeCount={selectedTradeCount}
        onSelectTradeCount={handleSelectTradeCount}
        autoTrade={autoTrade}
        onToggleAutoTrade={handleToggleAutoTrade}
        isScanning={isScanning}
        isExecutingTrades={isExecutingTrades}
        cooldownSeconds={cooldownSeconds}
        soundEnabled={soundEnabled}
        onToggleSound={() => {
          const next = !soundEnabled;
          setSoundEnabled(next);
          if (next) playSoundFx('toggle', true);
        }}
        lastTrade={lastTradeContext}
        chatMessages={chatMessages}
        onAskQuestion={handleAskBotQuestion}
        onSpeakReply={handleSpeakBotReply}
        talkActive={talkActive}
        talkMuted={talkMuted}
        talkSecondsLeft={talkSecondsLeft}
        isBotThinking={isBotThinking}
        talkError={talkError}
        onStartTalkSession={handleStartTalkSession}
        onMuteTalkSession={handleMuteTalkSession}
        liveStatus={geminiLive.liveStatus}
        liveMicActive={geminiLive.micActive}
        isLiveSpeaking={geminiLive.isSpeaking}
        liveError={geminiLive.liveError}
        onToggleLiveMic={geminiLive.toggleMic}
        micArmSeq={micArmSeq}
        confirmedApiKey={confirmedApiKey}
        apiKeyHistory={apiKeyHistory}
        serverKeyCount={serverKeyCount}
        isConfirmingApiKey={isConfirmingApiKey}
        apiKeyError={apiKeyError}
        scanError={scanError}
        onConfirmApiKey={handleConfirmApiKey}
        onClearApiKey={handleClearApiKey}
        onSwitchApiKey={handleSwitchApiKey}
        onDeleteApiKeyHistory={handleDeleteApiKeyFromHistory}
        onClearApiKeyError={() => setApiKeyError(null)}
      />
    </div>
  );
}
