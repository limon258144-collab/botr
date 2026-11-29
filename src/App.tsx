import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AdminPanel } from './components/AdminPanel';
import { BotControlPanel } from './components/BotControlPanel';
import { DraggableFloatingOrb } from './components/DraggableFloatingOrb';
import { ExportBotView } from './components/ExportBotView';
import { SignalPopupModal } from './components/SignalPopupModal';
import { TradeLensLogo } from './components/TradeLensLogo';
import { TradingChartTerminal } from './components/TradingChartTerminal';
import {
  ActiveSession,
  ActiveSignal,
  AdminSettings,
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
import { useGeminiLive } from './hooks/useGeminiLive';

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

  const GEMINI_API_STORAGE_KEY = 'tradelens_gemini_api_key_v1';
  const [confirmedApiKey, setConfirmedApiKey] = useState<string>(() => {
    try {
      return localStorage.getItem(GEMINI_API_STORAGE_KEY) || '';
    } catch {
      return '';
    }
  });
  const [isConfirmingApiKey, setIsConfirmingApiKey] = useState(false);
  const [apiKeyError, setApiKeyError] = useState<string | null>(null);
  const [scanError, setScanError] = useState<string | null>(null);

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
      const trimmed = rawKey.trim();
      if (!trimmed) {
        setApiKeyError(
          lang === 'bn'
            ? 'অনুগ্রহ করে আপনার Gemini API Key দিন।'
            : 'Please enter your Gemini API Key.'
        );
        return false;
      }

      setIsConfirmingApiKey(true);
      setApiKeyError(null);
      setScanError(null);

      try {
        const res = await fetch('/api/trade-analyze', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ mode: 'verify', apiKey: trimmed })
        });
        const data = (await res.json().catch(() => ({}))) as {
          ok?: boolean;
          error?: string;
        };
        if (!res.ok || !data.ok) {
          throw new Error(
            data.error ||
              (lang === 'bn'
                ? 'API Key যাচাই করা যায়নি।'
                : 'Could not verify Gemini API Key.')
          );
        }
        try {
          localStorage.setItem(GEMINI_API_STORAGE_KEY, trimmed);
        } catch {
          // Ignore storage errors in private mode
        }
        setConfirmedApiKey(trimmed);
        playSoundFx('signalUp', soundEnabled);
        speakBengali(
          'API Key সফলভাবে কনফার্ম ও ডান হয়েছে।',
          adminSettings.voiceEnabled
        );
        return true;
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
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

  const appendLiveTranscript = useCallback(
    (sender: 'user' | 'bot', chunk: string) => {
      const piece = chunk;
      if (!piece.trim()) return;
      const targetRef = sender === 'user' ? liveUserMsgIdRef : liveBotMsgIdRef;
      const otherRef = sender === 'user' ? liveBotMsgIdRef : liveUserMsgIdRef;
      otherRef.current = null;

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

  const geminiLive = useGeminiLive({
    apiKey: confirmedApiKey,
    lang,
    lastTrade: lastTradeContext,
    onUserTranscript: (chunk) => appendLiveTranscript('user', chunk),
    onBotTranscript: (chunk) => appendLiveTranscript('bot', chunk),
    onTurnComplete: () => {
      liveUserMsgIdRef.current = null;
      liveBotMsgIdRef.current = null;
    }
  });

  const handleClearApiKey = useCallback(() => {
    try {
      localStorage.removeItem(GEMINI_API_STORAGE_KEY);
    } catch {
      // Ignore storage error
    }
    setConfirmedApiKey('');
    setApiKeyError(null);
    talkMutedRef.current = true;
    setTalkActive(false);
    setTalkMuted(true);
    setTalkSecondsLeft(0);
    geminiLive.stopLive();
    stopSpeaking();
  }, [geminiLive]);

  const handleSelectTradeCount = useCallback(
    async (count: TradeCount) => {
      if (!session || !confirmedApiKey || !selectedTimeframe || isScanning || cooldownSeconds > 0) return;

      playSoundFx('launch', soundEnabled);
      setSelectedTradeCount(count);
      setIsScanning(true);
      setScanError(null);
      setActiveSignal(null);

      speakBengali(
        BN_VOICE_MESSAGES.scanStart(selectedTimeframe, count),
        adminSettings.voiceEnabled
      );

      const tfSnapshot = selectedTimeframe;
      const autoSnapshot = autoTrade;
      const soundSnapshot = soundEnabled;
      const assetSnapshot = selectedAsset;
      const startedAt = Date.now();
      const candlesSnapshot = latestCandlesRef.current.slice(-18);
      const priceSnapshot = latestPriceRef.current;

      try {
        const res = await fetch('/api/trade-analyze', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            mode: 'analyze',
            apiKey: confirmedApiKey || undefined,
            lang,
            asset: assetSnapshot,
            timeframe: tfSnapshot,
            tradeCount: count,
            entryPrice: priceSnapshot,
            candles: candlesSnapshot
          })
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

        const elapsed = Date.now() - startedAt;
        if (elapsed < 950) {
          await new Promise((resolve) => window.setTimeout(resolve, 950 - elapsed));
        }

        if (!res.ok || !data.signal) {
          throw new Error(
            data.error ||
              (lang === 'bn'
                ? 'অ্যানালাইসিস ব্যর্থ হয়েছে। আপনার Gemini API Key পরীক্ষা করুন।'
                : 'AI analysis failed. Please check your Gemini API Key.')
          );
        }

        const aiSignal = data.signal;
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
        setCooldownSeconds(5);

        const autoNote =
          lang === 'bn'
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
        speakBengali(
          direction === 'UP'
            ? BN_VOICE_MESSAGES.signalUp(count, autoSnapshot, signal.reason3Words)
            : BN_VOICE_MESSAGES.signalDown(count, autoSnapshot, signal.reason3Words),
          adminSettings.voiceEnabled
        );

        if (autoSnapshot) {
          const safeBtn = findSafeTradeButton(direction);
          setLastAutoClickedAction(direction);
          window.setTimeout(() => setLastAutoClickedAction(null), 1600);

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
            }, (i - 1) * 260);
          }
        }
      } catch (err) {
        const elapsed = Date.now() - startedAt;
        if (elapsed < 600) {
          await new Promise((resolve) => window.setTimeout(resolve, 600 - elapsed));
        }
        const msg = err instanceof Error ? err.message : String(err);
        setIsScanning(false);
        setScanError(msg);
        playSoundFx('signalDown', soundSnapshot);
        speakBengali(msg, adminSettings.voiceEnabled);
      }
    },
    [
      session,
      selectedTimeframe,
      isScanning,
      cooldownSeconds,
      autoTrade,
      soundEnabled,
      selectedAsset,
      lang,
      confirmedApiKey,
      adminSettings.voiceEnabled,
      recordTradeExecution
    ]
  );

  // 10-Second Auto-Mute Countdown for Gemini Live Trading Talk
  useEffect(() => {
    if (!talkActive || talkMuted) return;
    const timer = window.setInterval(() => {
      setTalkSecondsLeft((prev) => {
        if (prev <= 1) {
          talkMutedRef.current = true;
          setTalkActive(false);
          setTalkMuted(true);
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

  const handleStartTalkSession = useCallback(() => {
    if (!confirmedApiKey) return;
    talkMutedRef.current = false;
    liveUserMsgIdRef.current = null;
    liveBotMsgIdRef.current = null;
    setTalkError(null);
    setTalkMuted(false);
    setTalkSecondsLeft(10);
    setTalkActive(true);
    geminiLive.startLive();
  }, [confirmedApiKey, geminiLive.startLive]);

  const handleMuteTalkSession = useCallback(() => {
    talkMutedRef.current = true;
    liveUserMsgIdRef.current = null;
    liveBotMsgIdRef.current = null;
    setTalkActive(false);
    setTalkMuted(true);
    setTalkSecondsLeft(0);
    geminiLive.stopLive();
    stopSpeaking();
  }, [geminiLive.stopLive]);

  const handleAskBotQuestion = useCallback(
    async (questionText: string) => {
      const clean = questionText.trim();
      if (!clean || talkMutedRef.current) return;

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

      try {
        const res = await fetch('/api/trading-talk', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            message: clean,
            apiKey: confirmedApiKey || undefined,
            lang,
            lastTrade: lastTradeContext,
            history: recentHistory
          })
        });
        const data = (await res.json().catch(() => ({}))) as {
          reply?: string;
          error?: string;
        };
        if (!res.ok || !data.reply) {
          throw new Error(data.error || `Request failed (${res.status})`);
        }
        const replyText = data.reply.trim();
        setChatMessages((prev) => [
          ...prev.slice(-24),
          {
            id: `bot-${Date.now() + 1}`,
            sender: 'bot',
            text: replyText,
            timestamp: Date.now() + 1
          }
        ]);
        if (!talkMutedRef.current && adminSettings.voiceEnabled) {
          speakBengali(replyText, true);
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        setTalkError(msg);
      } finally {
        setIsBotThinking(false);
      }
    },
    [lastTradeContext, confirmedApiKey, lang, soundEnabled, adminSettings.voiceEnabled, geminiLive.sendLiveText]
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
              confirmedApiKey={confirmedApiKey}
              isConfirmingApiKey={isConfirmingApiKey}
              apiKeyError={apiKeyError}
              scanError={scanError}
              onConfirmApiKey={handleConfirmApiKey}
              onClearApiKey={handleClearApiKey}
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
        confirmedApiKey={confirmedApiKey}
        isConfirmingApiKey={isConfirmingApiKey}
        apiKeyError={apiKeyError}
        scanError={scanError}
        onConfirmApiKey={handleConfirmApiKey}
        onClearApiKey={handleClearApiKey}
      />
    </div>
  );
}
