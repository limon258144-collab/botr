import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AdminEntryGate } from './components/AdminEntryGate';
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
import { fetchTradeLensApi } from './utils/apiFallback';
import {
  analyzeMarketDirect,
  isNonFallbackAuthOrQuotaError,
  tradingTalkDirect,
  verifyGeminiKeysDirect
} from './utils/directGeminiClient';
import {
  clearScopedApiKeyStorage,
  formatClientErrorMessage,
  formatKeyTails,
  loadActiveApiKey,
  loadActiveApiKeyClearedAt,
  loadActiveApiKeyUpdatedAt,
  loadApiKeyHistory,
  removeApiKeyFromHistory,
  saveActiveApiKey,
  saveActiveApiKeyClearedAt,
  upsertApiKeyHistory
} from './utils/apiKeyHistory';
import { User } from 'firebase/auth';
import {
  ADMIN_BOOTSTRAP_EMAIL,
  adminClearPasskeyApiKeyInFirestore,
  checkPassKeyClaimInFirestore,
  claimPassKeyInFirestore,
  deletePasskeyApiKeyFromFirestore,
  deletePassKeyFromFirestore,
  fetchPasskeyApiKeyFromFirestore,
  isAuthorizedAdminUser,
  isValidPasskeyId,
  normalizePasskeyId,
  PassKeyClaimInfo,
  PasskeySavedApiKeyInfo,
  renewPassKeyInFirestore,
  resetPassKeyClaimInFirestore,
  revokePassKeyInFirestore,
  savePasskeyApiKeyToFirestore,
  savePassKeyToFirestore,
  signInAdminWithGoogle,
  signOutAdminGoogle,
  subscribeAdminPassKeys,
  subscribeAuthState,
  subscribePasskeyApiKeysByIds,
  subscribePasskeyClaimsByIds,
  verifyPassKeyInFirestore
} from './firebase';
import { TRANSLATIONS } from './utils/i18n';
import {
  CURRENT_PASSKEY_EPOCH,
  getOrCreateDeviceId,
  getPassKeyStatus,
  hasLegacyActiveSession,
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
import { useScreenShare } from './hooks/useScreenShare';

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

async function captureTerminalChartScreenshot(): Promise<{
  base64: string;
  mimeType: string;
} | null> {
  try {
    const svg = document.getElementById('tl-terminal-chart-svg');
    if (!svg) return null;
    const cloned = svg.cloneNode(true) as SVGSVGElement;
    if (!cloned.getAttribute('xmlns')) {
      cloned.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
    }
    cloned.setAttribute('width', '560');
    cloned.setAttribute('height', '240');
    const serialized = new XMLSerializer().serializeToString(cloned);
    const svgUrl = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(serialized);

    return await new Promise((resolve) => {
      let settled = false;
      const timer = window.setTimeout(() => {
        if (!settled) {
          settled = true;
          resolve(null);
        }
      }, 180);

      const img = new Image();
      img.onload = () => {
        if (settled) return;
        settled = true;
        window.clearTimeout(timer);
        try {
          const canvas = document.createElement('canvas');
          canvas.width = 560;
          canvas.height = 240;
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            resolve(null);
            return;
          }
          ctx.fillStyle = '#0c1324';
          ctx.fillRect(0, 0, canvas.width, canvas.height);
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
          const dataUrl = canvas.toDataURL('image/jpeg', 0.58);
          const idx = dataUrl.indexOf(',');
          resolve(
            idx !== -1 ? { base64: dataUrl.slice(idx + 1), mimeType: 'image/jpeg' } : null
          );
        } catch {
          resolve(null);
        }
      };
      img.onerror = () => {
        if (!settled) {
          settled = true;
          window.clearTimeout(timer);
          resolve(null);
        }
      };
      img.src = svgUrl;
    });
  } catch {
    return null;
  }
}

const VALID_TIMEFRAMES: Timeframe[] = ['5s', '10s', '15s', '20s', '30s', '1m'];

function shouldToolCallsAutoMute(
  _calls: Array<{ name: string; args?: Record<string, unknown> }>
): boolean {
  return false;
}

function buildLiveChartSummary(candles: CandlePoint[], livePrice: number): string {
  if (!candles || candles.length === 0) {
    return `Live price ${livePrice}.`;
  }
  const recent = candles.slice(-12);
  let green = 0;
  let red = 0;
  let hi = -Infinity;
  let lo = Infinity;
  for (const c of recent) {
    if (c.close >= c.open) green += 1;
    else red += 1;
    if (c.high > hi) hi = c.high;
    if (c.low < lo) lo = c.low;
  }
  const first = recent[0];
  const last = recent[recent.length - 1];
  const deltaPct = first.open > 0 ? ((last.close - first.open) / first.open) * 100 : 0;
  const momentum = deltaPct > 0.01 ? 'UP/BULLISH' : deltaPct < -0.01 ? 'DOWN/BEARISH' : 'SIDEWAYS';
  const lastDir = last.close >= last.open ? 'GREEN/BULLISH' : 'RED/BEARISH';
  return `Last ${recent.length} candles: ${green} Green vs ${red} Red, latest candle ${lastDir}, short momentum ${momentum} (${deltaPct >= 0 ? '+' : ''}${deltaPct.toFixed(3)}%), range ${lo.toFixed(5)}-${hi.toFixed(5)}, live price ${livePrice}.`;
}

function resolveMarketSymbol(rawAsset: unknown, currentAsset: string): string {
  const clean = typeof rawAsset === 'string' ? rawAsset.trim().toLowerCase() : '';
  const symbols = ASSETS.map((a) => a.symbol);
  if (!clean || /\b(best|good|high|payout|top)\b|ভালো|সেরা|হাই|বেশি|পেআউট/.test(clean)) {
    const candidates = ASSETS.filter((a) => a.symbol !== currentAsset).sort((a, b) => b.payout - a.payout);
    if (candidates.length > 0) return candidates[0].symbol;
  }
  if (/\b(next|change|switch)\b|পরের|চেঞ্জ|পরিবর্তন|অন্য/.test(clean)) {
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

export default function App() {
  const [entryUnlocked, setEntryUnlocked] = useState(false);
  const [lang, setLang] = useState<Language>('bn');
  const [activeTab, setActiveTab] = useState<ActiveTab>('terminal');
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  // Persisted PassKeys, Session, Admin Settings, Trades
  const [deviceId] = useState<string>(() => getOrCreateDeviceId());
  const [passKeys, setPassKeys] = useState<PassKeyRecord[]>(() => loadPassKeys());
  const legacyResetDetectedRef = useRef<boolean | null>(null);
  if (legacyResetDetectedRef.current === null) {
    legacyResetDetectedRef.current = hasLegacyActiveSession();
  }
  const [session, setSession] = useState<ActiveSession | null>(() => {
    const saved = loadActiveSession();
    if (
      !saved ||
      saved.passKey === 'DIRECT-ACCESS' ||
      saved.sessionVersion !== CURRENT_PASSKEY_EPOCH ||
      Date.now() >= saved.expiresAt
    ) {
      saveActiveSession(null);
      return null;
    }
    const devId = getOrCreateDeviceId();
    if (isPasskeyUsedLocally(saved.passKey, devId)) {
      saveActiveSession(null);
      return null;
    }
    const matched = loadPassKeys().find(
      (k) => k.key === saved.passKey || k.key.toUpperCase() === saved.passKey.toUpperCase()
    );
    if (matched && getPassKeyStatus(matched, Date.now()) !== 'ACTIVE') {
      saveActiveSession(null);
      return null;
    }
    return saved;
  });
  const [adminSettings, setAdminSettings] = useState<AdminSettings>(() => loadAdminSettings());
  const [trades, setTrades] = useState<TradeExecutionRecord[]>(() => loadTradeHistory());

  // Admin Session & Firebase Cloud Sync State
  const [isAdminAuthed, setIsAdminAuthed] = useState(false);
  const [cloudUser, setCloudUser] = useState<User | null>(null);
  const [cloudAuthLoading, setCloudAuthLoading] = useState(false);
  const [cloudAuthError, setCloudAuthError] = useState<string | null>(null);
  const [passkeyClaims, setPasskeyClaims] = useState<Record<string, PassKeyClaimInfo>>({});
  const [passkeyApiKeys, setPasskeyApiKeys] = useState<Record<string, PasskeySavedApiKeyInfo>>({});
  const cloudSyncActive = isAuthorizedAdminUser(cloudUser);

  // Lock & Error Feedback
  const [expiredReason, setExpiredReason] = useState(false);
  const [lockError, setLockError] = useState<string | null>(() =>
    legacyResetDetectedRef.current
      ? 'পূর্বের সকল অ্যাকাউন্ট রিমুভ করা হয়েছে। নতুন পাস কী দিন।'
      : null
  );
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
      text: 'হ্যালো বস! আমি TRADE LENS লাইভ বট। ভয়েস অন করে ট্রেডিং, চার্ট বা যেকোনো সাধারণ কথা বলুন—সব কথার উত্তর সম্পূর্ণ বাংলায় পাবেন। শুধু "মার্কেট এনালাইজ করো" বললে সিগন্যাল দেখে ট্রেড নিব কি না জিজ্ঞেস করব, আর "এনালাইজ করে কয়টা ট্রেড নাও" বা "ট্রেড নাও" বললে ট্রেড নিয়েও ভয়েস চালু রাখব যতক্ষণ না আপনি নিজে মিউট করেন।',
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
  const {
    screenSharing,
    screenMode,
    screenError,
    startScreenShare,
    stopScreenShare,
    captureScreenFrame
  } = useScreenShare();
  const captureScreenFrameRef = useRef(captureScreenFrame);
  captureScreenFrameRef.current = captureScreenFrame;
  const screenModeRef = useRef(screenMode);
  screenModeRef.current = screenMode;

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

  const [confirmedApiKey, setConfirmedApiKey] = useState<string>(() =>
    session?.passKey ? loadActiveApiKey(session.passKey) : ''
  );
  const [apiKeyHistory, setApiKeyHistory] = useState<ApiKeyHistoryEntry[]>(() =>
    session?.passKey
      ? loadApiKeyHistory(loadActiveApiKey(session.passKey), session.passKey)
      : []
  );
  const serverKeyCount = 0;
  const [isConfirmingApiKey, setIsConfirmingApiKey] = useState(false);
  const [apiKeyError, setApiKeyError] = useState<string | null>(null);
  const [scanError, setScanError] = useState<string | null>(null);
  const hasActiveApiAccess = Boolean(confirmedApiKey);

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

  const cleanedLegacyCloudKeysRef = useRef(new Set<string>());

  // Subscribe to Firestore passkeys & single-device claims when authorized admin is connected
  useEffect(() => {
    if (!cloudSyncActive || !cloudUser?.uid) return;
    const unsubKeys = subscribeAdminPassKeys(
      cloudUser.uid,
      (cloudKeys, deletedIds, legacyCutoffIds) => {
        if (legacyCutoffIds && legacyCutoffIds.size > 0) {
          legacyCutoffIds.forEach((nid) => {
            if (!cleanedLegacyCloudKeysRef.current.has(nid)) {
              cleanedLegacyCloudKeysRef.current.add(nid);
              void deletePassKeyFromFirestore(nid);
            }
          });
        }
        setPassKeys((prev) => {
          const cloudKeySet = new Set(cloudKeys.map((k) => normalizePasskeyId(k.key)));
          const localOnly = prev.filter((k) => {
            const nid = normalizePasskeyId(k.key);
            if (deletedIds && deletedIds.has(nid)) return false;
            return (
              (k.id.startsWith('seed-') || !cloudKeySet.has(nid)) &&
              !cloudKeys.some((c) => c.key.toUpperCase() === k.key.toUpperCase())
            );
          });
          return [...cloudKeys, ...localOnly];
        });
      }
    );
    return () => {
      unsubKeys();
    };
  }, [cloudSyncActive, cloudUser?.uid]);

  const validPassKeySignature = useMemo(() => {
    const sorted = [...passKeys].sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
    const orderedIds: string[] = [];
    const seen = new Set<string>();
    for (const k of sorted) {
      const nid = normalizePasskeyId(k.key);
      if (isValidPasskeyId(nid) && !seen.has(nid)) {
        seen.add(nid);
        orderedIds.push(nid);
        if (orderedIds.length >= 50) break;
      }
    }
    return orderedIds.join(',');
  }, [passKeys]);

  // Subscribe to per-key single-device claims & saved user API keys via exact-ID document listeners
  useEffect(() => {
    if (!cloudSyncActive || !cloudUser?.uid) return;
    const keyIds = validPassKeySignature ? validPassKeySignature.split(',').slice(0, 50) : [];
    const unsubClaims = subscribePasskeyClaimsByIds(keyIds, (claims) => {
      setPasskeyClaims(claims);
    });
    const unsubApiKeys = subscribePasskeyApiKeysByIds(keyIds, (apiKeysMap) => {
      setPasskeyApiKeys(apiKeysMap);
    });
    return () => {
      unsubClaims();
      unsubApiKeys();
    };
  }, [cloudSyncActive, cloudUser?.uid, validPassKeySignature]);

  // Periodic 15s + startup cloud revocation/deletion/expiry/device-claim check for active passkey session
  useEffect(() => {
    if (!session) return;
    let cancelled = false;
    const checkCloud = async () => {
      const [cloudRes, claimInfo] = await Promise.all([
        verifyPassKeyInFirestore(session.passKey),
        checkPassKeyClaimInFirestore(session.passKey)
      ]);
      if (cancelled) return;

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

      if (cloudRes.status === 'FOUND' && cloudRes.record) {
        const rec = cloudRes.record;
        if (rec.deletedByAdmin || rec.revoked || Date.now() >= rec.expiresAt) {
          saveActiveSession(null);
          if (rec.deletedByAdmin) {
            clearScopedApiKeyStorage(session.passKey);
            unmarkPasskeyUsedLocally(session.passKey);
            setConfirmedApiKey('');
            setApiKeyHistory([]);
            setExpiredReason(false);
            setLockError(
              lang === 'bn'
                ? 'অ্যাডমিন প্যানেল থেকে এই পাস কী-টি রিমুভ করা হয়েছে। নতুন পাস কী দিন।'
                : 'This pass key was removed by Admin. Enter a new pass key.'
            );
          } else {
            setExpiredReason(true);
          }
          setSession(null);
          setIsScanning(false);
          setActiveSignal(null);
          setSelectedTradeCount(null);
          speakBengali(BN_VOICE_MESSAGES.expiredLock, adminSettings.voiceEnabled);
        } else if (
          rec.expiresAt !== session.expiresAt ||
          !session.cloudBacked ||
          session.sessionVersion !== CURRENT_PASSKEY_EPOCH
        ) {
          const synced: ActiveSession = {
            passKey: rec.key,
            unlockedAt: session.unlockedAt,
            expiresAt: rec.expiresAt,
            cloudBacked: true,
            sessionVersion: CURRENT_PASSKEY_EPOCH
          };
          saveActiveSession(synced);
          setSession(synced);
        }
      } else if (cloudRes.status === 'NOT_FOUND') {
        const hasLocalSigned = Boolean(verifySignedPassKey(session.passKey));
        const hasLocalRecord = passKeys.some(
          (k) =>
            (k.key === session.passKey || k.key.toUpperCase() === session.passKey.toUpperCase()) &&
            !k.deletedByAdmin &&
            !k.revoked
        );
        if (session.cloudBacked || (!hasLocalSigned && !hasLocalRecord)) {
          saveActiveSession(null);
          clearScopedApiKeyStorage(session.passKey);
          unmarkPasskeyUsedLocally(session.passKey);
          setConfirmedApiKey('');
          setApiKeyHistory([]);
          setSession(null);
          setIsScanning(false);
          setActiveSignal(null);
          setSelectedTradeCount(null);
          setExpiredReason(false);
          setLockError(
            lang === 'bn'
              ? 'অ্যাডমিন প্যানেল থেকে এই পাস কী-টি রিমুভ করা হয়েছে। নতুন পাস কী দিন।'
              : 'This pass key was removed by Admin. Enter a new pass key.'
          );
          speakBengali(BN_VOICE_MESSAGES.expiredLock, adminSettings.voiceEnabled);
        }
      }
    };
    void checkCloud();
    const timer = window.setInterval(checkCloud, 15000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [
    session?.passKey,
    session?.unlockedAt,
    session?.expiresAt,
    session?.cloudBacked,
    passKeys,
    deviceId,
    lang,
    t.alreadyUsedPasskeyErr,
    adminSettings.voiceEnabled
  ]);

  // Sync user's own Gemini API key strictly with their active PassKey (startup + live 15s check for Admin removals)
  useEffect(() => {
    const passKey = session?.passKey;
    if (!passKey) {
      setConfirmedApiKey('');
      setApiKeyHistory([]);
      setApiKeyError(null);
      return;
    }
    let cancelled = false;

    const initialLocalKey = loadActiveApiKey(passKey);
    setConfirmedApiKey(initialLocalKey);
    setApiKeyHistory(loadApiKeyHistory(initialLocalKey, passKey));
    setApiKeyError(null);

    const syncApiKeyWithCloud = async () => {
      const cloudInfo = await fetchPasskeyApiKeyFromFirestore(passKey).catch(() => null);
      if (cancelled) return;

      const currentLocalKey = loadActiveApiKey(passKey);
      const currentLocalUpdatedAt = loadActiveApiKeyUpdatedAt(passKey);
      const clearedAckAt = loadActiveApiKeyClearedAt(passKey);

      if (cloudInfo && (cloudInfo.clearedByAdmin || !cloudInfo.apiKey)) {
        const cloudTs = cloudInfo.updatedAtMs || Date.now();
        if (cloudTs > clearedAckAt && cloudTs >= currentLocalUpdatedAt) {
          clearScopedApiKeyStorage(passKey, cloudTs);
          setConfirmedApiKey('');
          setApiKeyHistory([]);
          setIsScanning(false);
          setActiveSignal(null);
          talkMutedRef.current = true;
          setTalkActive(false);
          setTalkMuted(true);
          setTalkSecondsLeft(0);
          setMicArmSeq(0);
          stopSpeaking();
          setApiKeyError(
            lang === 'bn'
              ? 'অ্যাডমিন প্যানেল থেকে আপনার API Key রিমুভ করা হয়েছে। নতুন TRADE LENS API Key দিন।'
              : 'Your TRADE LENS API Key was removed by Admin. Enter a new API Key.'
          );
        }
        return;
      }

      if (cloudInfo?.apiKey && (!currentLocalKey || cloudInfo.updatedAtMs > currentLocalUpdatedAt)) {
        saveActiveApiKey(cloudInfo.apiKey, cloudInfo.updatedAtMs || Date.now(), passKey);
        saveActiveApiKeyClearedAt(0, passKey);
        setConfirmedApiKey(cloudInfo.apiKey);
        setApiKeyHistory((prev) => upsertApiKeyHistory(prev, cloudInfo.apiKey, passKey));
        setApiKeyError(null);
      } else if (
        currentLocalKey &&
        (!cloudInfo || (!cloudInfo.clearedByAdmin && currentLocalUpdatedAt > cloudInfo.updatedAtMs))
      ) {
        if (currentLocalUpdatedAt > clearedAckAt) {
          void savePasskeyApiKeyToFirestore(passKey, currentLocalKey, currentLocalUpdatedAt || Date.now()).catch(() => {});
        }
      }
    };

    void syncApiKeyWithCloud();
    const apiSyncTimer = window.setInterval(syncApiKeyWithCloud, 15000);
    return () => {
      cancelled = true;
      window.clearInterval(apiSyncTimer);
    };
  }, [session?.passKey, lang]);

  // Continuous 1-Second Interval: Passkey Expiry Auto-Lock + 5s Cooldown Countdown
  useEffect(() => {
    const interval = window.setInterval(() => {
      const current = Date.now();
      setNowMs(current);

      setCooldownSeconds((prev) => (prev > 0 ? prev - 1 : 0));

      setSession((currentSession) => {
        if (!currentSession) return null;
        if (
          currentSession.passKey === 'DIRECT-ACCESS' ||
          currentSession.sessionVersion !== CURRENT_PASSKEY_EPOCH
        ) {
          saveActiveSession(null);
          clearScopedApiKeyStorage(currentSession.passKey);
          unmarkPasskeyUsedLocally(currentSession.passKey);
          return null;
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
          : signedValid
          ? current >= signedValid.expiresAt
          : false;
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

      if (isPasskeyUsedLocally(trimmed, deviceId)) {
        setLockError(t.alreadyUsedPasskeyErr);
        return;
      }

      setIsVerifyingKey(true);
      setLockError(null);

      try {
        let unlockedKey = '';
        let unlockedExpiresAt = 0;
        let isCloudBacked = false;

        const [cloudRes, existingClaim] = await Promise.all([
          verifyPassKeyInFirestore(trimmed),
          checkPassKeyClaimInFirestore(trimmed)
        ]);

        if (existingClaim && existingClaim.deviceId !== deviceId) {
          markPasskeyUsedLocally(trimmed, existingClaim.deviceId);
          setLockError(t.alreadyUsedPasskeyErr);
          return;
        }

        if (cloudRes.status === 'FOUND' && cloudRes.record) {
          const cloudRec = cloudRes.record;
          if (cloudRec.deletedByAdmin) {
            setLockError(
              lang === 'bn'
                ? 'অ্যাডমিন প্যানেল থেকে এই পাস কী-টি রিমুভ করা হয়েছে। নতুন পাস কী দিন।'
                : 'This pass key was removed by Admin.'
            );
            return;
          }
          if (cloudRec.revoked) {
            setLockError(t.revokedPasskeyErr);
            return;
          }
          if (Date.now() >= cloudRec.expiresAt) {
            setLockError(t.expiredPasskeyErr);
            return;
          }
          if (!existingClaim || existingClaim.deviceId !== deviceId) {
            const claimResult = await claimPassKeyInFirestore(cloudRec.key, deviceId);
            if (claimResult === 'ALREADY_CLAIMED') {
              markPasskeyUsedLocally(cloudRec.key, deviceId);
              setLockError(t.alreadyUsedPasskeyErr);
              return;
            }
          }
          unlockedKey = cloudRec.key;
          unlockedExpiresAt = cloudRec.expiresAt;
          isCloudBacked = true;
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
        const nextSession: ActiveSession = {
          passKey: unlockedKey,
          unlockedAt: Date.now(),
          expiresAt: unlockedExpiresAt,
          cloudBacked: isCloudBacked,
          sessionVersion: CURRENT_PASSKEY_EPOCH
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
    [passKeys, deviceId, lang, t, adminSettings.voiceEnabled, soundEnabled]
  );

  const handleLockSession = useCallback(() => {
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
            ? 'অনুগ্রহ করে আপনার TRADE LENS API Key দিন।'
            : 'Please enter your TRADE LENS API Key.'
        );
        return false;
      }

      if (uniqueTokens.some((k) => k.length < 16)) {
        setApiKeyError(
          lang === 'bn'
            ? 'সঠিক TRADE LENS API Key দিন (প্রতিটি Key কমা বা নতুন লাইনে আলাদা করুন)।'
            : 'Enter valid TRADE LENS API Key(s) separated by commas or new lines.'
        );
        return false;
      }

      setIsConfirmingApiKey(true);
      setApiKeyError(null);
      setScanError(null);

      try {
        console.log(
          '[TRADE LENS][Client] /api/trade-analyze (verify) calling Gemini with user key ending in:',
          formatKeyTails(trimmed)
        );
        try {
          const res = await fetchTradeLensApi('/api/trade-analyze', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ mode: 'verify', apiKey: trimmed, apiKeys: uniqueTokens })
          });
          const data = (await res.json().catch(() => ({}))) as {
            ok?: boolean;
            error?: string;
          };

          if (!res.ok || !data.ok) {
            const errMsg = data.error || `[HTTP ${res.status}] TRADE LENS API Key verification failed.`;
            if (res.status >= 400 && res.status < 500 && isNonFallbackAuthOrQuotaError(errMsg)) {
              throw new Error(errMsg);
            }
            throw new Error(errMsg);
          }
        } catch (serverErr) {
          const serverMsg = serverErr instanceof Error ? serverErr.message : String(serverErr);
          if (isNonFallbackAuthOrQuotaError(serverMsg)) {
            throw serverErr;
          }
          await verifyGeminiKeysDirect(trimmed);
        }

        const prevClearedAt = loadActiveApiKeyClearedAt(session?.passKey);
        const savedAtMs = Math.max(Date.now(), prevClearedAt + 1000);
        saveActiveApiKey(trimmed, savedAtMs, session?.passKey);
        saveActiveApiKeyClearedAt(0, session?.passKey);
        setConfirmedApiKey(trimmed);
        setApiKeyHistory((prev) => upsertApiKeyHistory(prev, trimmed, session?.passKey));
        if (session?.passKey) {
          void savePasskeyApiKeyToFirestore(session.passKey, trimmed, savedAtMs).catch(() => {});
        }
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
        const msg = formatClientErrorMessage(err);
        setApiKeyError(msg);
        playSoundFx('signalDown', soundEnabled);
        return false;
      } finally {
        setIsConfirmingApiKey(false);
      }
    },
    [lang, soundEnabled, adminSettings.voiceEnabled, session?.passKey]
  );

  const liveUserMsgIdRef = useRef<string | null>(null);
  const liveBotMsgIdRef = useRef<string | null>(null);
  const executeToolCallsRef = useRef<
    ((calls: LiveToolCall[], fromLiveWs?: boolean) => Promise<LiveToolResponseItem[]>) | null
  >(null);
  const pendingLiveAutoMuteRef = useRef(false);
  const liveTurnCompletedForMuteRef = useRef(false);
  const liveAutoMuteTimerRef = useRef<number | null>(null);
  const [liveTurnDoneSeq, setLiveTurnDoneSeq] = useState(0);

  const appendLiveTranscript = useCallback((sender: 'user' | 'bot', chunk: string) => {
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
  }, []);

  const liveCurrentState = useMemo(
    () => ({
      asset: selectedAsset,
      price: latestPriceRef.current,
      timeframe: selectedTimeframe || '5s',
      tradeCount: selectedTradeCount || 1,
      autoTrade,
      tradeAmount,
      screenShareState: (screenSharing ? (screenMode === 'display' ? 'display' : 'dom') : 'off') as
        | 'display'
        | 'dom'
        | 'off',
      candleSummary: buildLiveChartSummary(latestCandlesRef.current, latestPriceRef.current)
    }),
    [selectedAsset, selectedTimeframe, selectedTradeCount, autoTrade, tradeAmount, screenSharing, screenMode]
  );

  const geminiLive = useGeminiLive({
    apiKey: confirmedApiKey,
    lang,
    lastTrade: lastTradeContext,
    currentState: liveCurrentState,
    onUserTranscript: (chunk) => appendLiveTranscript('user', chunk),
    onBotTranscript: (chunk) => appendLiveTranscript('bot', chunk),
    onToolCall: (calls) =>
      executeToolCallsRef.current ? executeToolCallsRef.current(calls, true) : Promise.resolve([]),
    onTurnComplete: () => {
      liveUserMsgIdRef.current = null;
      liveBotMsgIdRef.current = null;
      if (pendingLiveAutoMuteRef.current) {
        liveTurnCompletedForMuteRef.current = true;
        setLiveTurnDoneSeq((prev) => prev + 1);
      }
    }
  });

  const sendLiveVideoFrameRef = useRef(geminiLive.sendVideoFrame);
  sendLiveVideoFrameRef.current = geminiLive.sendVideoFrame;

  useEffect(() => {
    if (!talkActive || talkMuted || !screenSharing || geminiLive.liveStatus !== 'live') {
      return;
    }
    const pushFrame = () => {
      const frame = captureScreenFrameRef.current();
      if (frame?.base64) {
        sendLiveVideoFrameRef.current(frame.base64, frame.mimeType);
      }
    };
    pushFrame();
    const timer = window.setInterval(pushFrame, 6000);
    return () => window.clearInterval(timer);
  }, [talkActive, talkMuted, screenSharing, geminiLive.liveStatus]);

  const stopLiveMicRef = useRef(geminiLive.stopMicCapture);
  stopLiveMicRef.current = geminiLive.stopMicCapture;

  const handleClearApiKey = useCallback(() => {
    saveActiveApiKey('', 0, session?.passKey);
    setConfirmedApiKey('');
    if (session?.passKey) {
      void deletePasskeyApiKeyFromFirestore(session.passKey).catch(() => {});
    }
    setApiKeyError(null);
    talkMutedRef.current = true;
    setTalkActive(false);
    setTalkMuted(true);
    setTalkSecondsLeft(0);
    setMicArmSeq(0);
    geminiLive.stopLive();
    stopSpeaking();
  }, [geminiLive, session?.passKey]);

  const handleSwitchApiKey = useCallback(
    (entryKey: string) => {
      const normalized = entryKey.trim();
      if (!normalized) return;
      const switchAtMs = Date.now();
      saveActiveApiKey(normalized, switchAtMs, session?.passKey);
      setConfirmedApiKey(normalized);
      setApiKeyHistory((prev) => upsertApiKeyHistory(prev, normalized, session?.passKey));
      if (session?.passKey) {
        void savePasskeyApiKeyToFirestore(session.passKey, normalized, switchAtMs).catch(() => {});
      }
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
    [geminiLive, soundEnabled, session?.passKey]
  );

  const handleDeleteApiKeyFromHistory = useCallback(
    (entryKey: string) => {
      setApiKeyHistory((prev) => removeApiKeyFromHistory(prev, entryKey, session?.passKey));
      if (entryKey.trim() === confirmedApiKey) {
        handleClearApiKey();
      } else {
        playSoundFx('select', soundEnabled);
      }
    },
    [confirmedApiKey, handleClearApiKey, soundEnabled, session?.passKey]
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
      assetOverride?: string,
      keepTalkMic = false
    ): Promise<{
      ok: boolean;
      direction?: SignalDirection;
      tradable?: boolean;
      riskStatus?: 'SAFE' | 'RISKY';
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
      if (!keepTalkMic) {
        setMicArmSeq(0);
        stopLiveMicRef.current();
      }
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
        if (!snap.confirmedApiKey.trim()) {
          throw new Error('[HTTP 400 / MISSING_KEY] কোনো User TRADE LENS API Key পাওয়া যায়নি। সেটিংস থেকে আপনার নিজের Key দিন।');
        }
        const sharedScreenSnap = captureScreenFrameRef.current();
        const chartSnap = sharedScreenSnap || (await captureTerminalChartScreenshot());
        const isExternalScreenShare = Boolean(sharedScreenSnap) && screenModeRef.current === 'display';
        const bodyPayload = JSON.stringify({
          mode: 'analyze',
          apiKey: snap.confirmedApiKey,
          lang: langSnapshot,
          asset: assetSnapshot,
          timeframe: tfSnapshot,
          tradeCount: count,
          ...(isExternalScreenShare
            ? { sourceType: 'screen_share' }
            : {
                entryPrice: priceSnapshot,
                candles: candlesSnapshot,
                sourceType: 'chart'
              }),
          ...(chartSnap
            ? {
                chartImageBase64: chartSnap.base64,
                chartImageMimeType: chartSnap.mimeType
              }
            : {})
        });

        const fetchSignal = async (attempt = 0): Promise<{
          direction: SignalDirection;
          tradable?: boolean;
          riskStatus?: 'SAFE' | 'RISKY';
          confidence: number;
          reason3Words: string;
          reason3WordsEn: string;
          rsi: number;
          emaTrend: 'BULLISH' | 'BEARISH';
        }> => {
          try {
            console.log(
              '[TRADE LENS][Client] /api/trade-analyze (analyze) calling Gemini with user key ending in:',
              formatKeyTails(snap.confirmedApiKey)
            );
            const res = await fetchTradeLensApi('/api/trade-analyze', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: bodyPayload
            });
            const data = (await res.json().catch(() => ({}))) as {
              signal?: {
                direction: SignalDirection;
                tradable?: boolean;
                riskStatus?: 'SAFE' | 'RISKY';
                confidence: number;
                reason3Words: string;
                reason3WordsEn: string;
                rsi: number;
                emaTrend: 'BULLISH' | 'BEARISH';
              };
              error?: string;
            };

            if (!res.ok || !data.signal) {
              const isTransientHttp =
                res.status === 500 ||
                res.status === 502 ||
                res.status === 503 ||
                res.status === 504;
              if (isTransientHttp && attempt < 1) {
                const waitMs = 550 + Math.floor(Math.random() * 200);
                await new Promise((r) => window.setTimeout(r, waitMs));
                return fetchSignal(attempt + 1);
              }
              throw new Error(data.error || `[HTTP ${res.status}] TRADE LENS analysis failed.`);
            }
            return data.signal;
          } catch (err) {
            const m = err instanceof Error ? err.message : String(err);
            if (attempt < 1 && /failed to fetch|network|load failed/i.test(m)) {
              const waitMs = 550 + Math.floor(Math.random() * 200);
              await new Promise((r) => window.setTimeout(r, waitMs));
              return fetchSignal(attempt + 1);
            }
            throw err;
          }
        };

        const aiSignal = await analyzeMarketDirect({
          apiKey: snap.confirmedApiKey,
          lang: langSnapshot,
          asset: assetSnapshot,
          timeframe: tfSnapshot,
          tradeCount: count,
          ...(isExternalScreenShare
            ? { sourceType: 'screen_share' }
            : {
                entryPrice: priceSnapshot,
                candles: candlesSnapshot,
                sourceType: 'chart'
              }),
          ...(chartSnap
            ? {
                chartImageBase64: chartSnap.base64,
                chartImageMimeType: chartSnap.mimeType
              }
            : {})
        }).catch(async (directErr) => {
          const msg = directErr instanceof Error ? directErr.message : String(directErr);
          if (isNonFallbackAuthOrQuotaError(msg)) {
            throw directErr;
          }
          console.warn('[TRADE LENS][Client] Direct Gemini fallback to /api/trade-analyze:', msg);
          return fetchSignal(0);
        });
        const direction: SignalDirection = aiSignal.direction === 'DOWN' ? 'DOWN' : 'UP';
        const tradable = true;
        const riskStatus: 'SAFE' | 'RISKY' = 'SAFE';
        const actuallyExecuted = autoSnapshot;
        const signal: TradeAnalysisContext = {
          direction,
          tradable,
          riskStatus,
          timeframe: tfSnapshot,
          tradeCount: count,
          confidence: aiSignal.confidence,
          timestamp: Date.now(),
          autoExecuted: actuallyExecuted,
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
        setCooldownSeconds(1);

        const autoNote =
          langSnapshot === 'bn'
            ? actuallyExecuted
              ? `আমরা এই ${direction === 'UP' ? 'UP (BUY)' : 'DOWN (SELL)'} ট্রেডটা "${signal.reason3Words}"-এর জন্য নিছি (${signal.asset}, ${signal.timeframe}, কনফিডেন্স ${signal.confidence}%)।`
              : `এনালাইসিস (${signal.asset}, ${signal.timeframe}): ${direction === 'UP' ? 'UP (BUY)' : 'DOWN (SELL)'} সিগন্যাল — "${signal.reason3Words}" (কনফিডেন্স ${signal.confidence}%)।`
            : actuallyExecuted
            ? `We took this ${direction} trade for "${signal.reason3WordsEn}" (${signal.asset}, ${signal.timeframe}, ${signal.confidence}% confidence).`
            : `Analysis (${signal.asset}, ${signal.timeframe}): ${direction} signal — "${signal.reason3WordsEn}" (${signal.confidence}% confidence).`;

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

        if (actuallyExecuted) {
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
              }, (i - 1) * 65);
            }

            await new Promise((resolve) =>
              window.setTimeout(resolve, (Math.max(1, count) - 1) * 65 + 120)
            );
          } finally {
            setIsExecutingTrades(false);
          }
        }

        return {
          ok: true,
          direction,
          tradable,
          riskStatus,
          asset: signal.asset,
          timeframe: tfSnapshot,
          tradeCount: count,
          confidence: signal.confidence,
          reason3Words: signal.reason3Words,
          reason3WordsEn: signal.reason3WordsEn,
          rsi: signal.rsi,
          emaTrend: signal.emaTrend,
          executed: actuallyExecuted
        };
      } catch (err) {
        const msg = formatClientErrorMessage(err);
        setIsScanning(false);
        setScanError(msg);
        window.setTimeout(() => setScanError(null), 7000);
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
    async (calls: LiveToolCall[], fromLiveWs = false): Promise<LiveToolResponseItem[]> => {
      const responses: LiveToolResponseItem[] = [];
      let effectiveAsset = latestAppStateRef.current.selectedAsset;
      let effectiveTf: Timeframe = latestAppStateRef.current.selectedTimeframe || '5s';
      let effectiveCount: TradeCount = latestAppStateRef.current.selectedTradeCount || 1;
      let effectiveAuto = latestAppStateRef.current.autoTrade;
      const hasAutoMuteCommand = shouldToolCallsAutoMute(calls);

      for (const call of calls) {
        const args = call.args || {};
        const snap = latestAppStateRef.current;

        if (call.name === 'scan_market') {
          const rawTf = typeof args.timeframe === 'string' ? args.timeframe.trim() : '';
          const validTf = VALID_TIMEFRAMES.includes(rawTf as Timeframe)
            ? (rawTf as Timeframe)
            : effectiveTf;
          const rawCnt = Number(args.tradeCount);
          const hasExplicitCount = Number.isFinite(rawCnt) && rawCnt >= 1 && rawCnt <= 5;
          const validCnt = hasExplicitCount
            ? (Math.round(rawCnt) as TradeCount)
            : effectiveCount;
          const autoOverride =
            typeof args.autoTrade === 'boolean' ? args.autoTrade : hasExplicitCount;
          const result = await executeScanForSignal(
            validTf,
            validCnt,
            autoOverride,
            true,
            effectiveAsset,
            true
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
          const rawDir =
            typeof args.direction === 'string' ? args.direction.trim().toUpperCase() : '';
          const fallbackDir: SignalDirection = snap.lastTradeContext?.direction || 'UP';
          const dir: SignalDirection =
            rawDir === 'DOWN' ? 'DOWN' : rawDir === 'UP' ? 'UP' : fallbackDir;
          const cntRaw = Math.round(
            Number(args.tradeCount || snap.lastTradeContext?.tradeCount || snap.selectedTradeCount || 1)
          );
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
              }, (i - 1) * 65);
            }

            await new Promise((resolve) =>
              window.setTimeout(resolve, (Math.max(1, count) - 1) * 65 + 120)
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

      if (fromLiveWs && hasAutoMuteCommand) {
        pendingLiveAutoMuteRef.current = true;
        liveTurnCompletedForMuteRef.current = false;
        if (liveAutoMuteTimerRef.current !== null) {
          window.clearTimeout(liveAutoMuteTimerRef.current);
        }
        liveAutoMuteTimerRef.current = window.setTimeout(() => {
          liveAutoMuteTimerRef.current = null;
          if (pendingLiveAutoMuteRef.current) {
            pendingLiveAutoMuteRef.current = false;
            liveTurnCompletedForMuteRef.current = false;
            talkMutedRef.current = true;
            liveUserMsgIdRef.current = null;
            liveBotMsgIdRef.current = null;
            setTalkActive(false);
            setTalkMuted(true);
            setTalkSecondsLeft(0);
            setMicArmSeq(0);
            geminiLive.stopLive();
          }
        }, 5500);
      }

      return responses;
    },
    [executeScanForSignal, recordTradeExecution, geminiLive.stopLive]
  );

  executeToolCallsRef.current = executeLiveToolCalls;

  const muteTalkSessionInternal = useCallback(
    (keepSpeech = false) => {
      if (liveAutoMuteTimerRef.current !== null) {
        window.clearTimeout(liveAutoMuteTimerRef.current);
        liveAutoMuteTimerRef.current = null;
      }
      pendingLiveAutoMuteRef.current = false;
      liveTurnCompletedForMuteRef.current = false;
      talkMutedRef.current = true;
      liveUserMsgIdRef.current = null;
      liveBotMsgIdRef.current = null;
      setTalkActive(false);
      setTalkMuted(true);
      setTalkSecondsLeft(0);
      setMicArmSeq(0);
      geminiLive.stopLive();
      if (!keepSpeech) {
        stopSpeaking();
      }
    },
    [geminiLive.stopLive]
  );

  useEffect(() => {
    if (!session) {
      setIsExecutingTrades(false);
      if (talkActive || !talkMutedRef.current) {
        muteTalkSessionInternal(true);
      }
    }
  }, [session, talkActive, muteTalkSessionInternal]);

  // Auto-mute after Gemini Live finishes speaking confirmation for an executed action command
  useEffect(() => {
    if (
      pendingLiveAutoMuteRef.current &&
      liveTurnCompletedForMuteRef.current &&
      !geminiLive.isSpeaking
    ) {
      const t = window.setTimeout(() => {
        if (pendingLiveAutoMuteRef.current && !geminiLive.isSpeaking) {
          muteTalkSessionInternal(true);
        }
      }, 150);
      return () => window.clearTimeout(t);
    }
  }, [liveTurnDoneSeq, geminiLive.isSpeaking, muteTalkSessionInternal]);

  const handleStartTalkSession = useCallback(
    (withMic = true) => {
      if (!hasActiveApiAccess) return;
      if (liveAutoMuteTimerRef.current !== null) {
        window.clearTimeout(liveAutoMuteTimerRef.current);
        liveAutoMuteTimerRef.current = null;
      }
      pendingLiveAutoMuteRef.current = false;
      liveTurnCompletedForMuteRef.current = false;
      talkMutedRef.current = false;
      liveUserMsgIdRef.current = null;
      liveBotMsgIdRef.current = null;
      setTalkError(null);
      setTalkMuted(false);
      setTalkSecondsLeft(1);
      setTalkActive(true);
      setMicArmSeq(0);
      geminiLive.startLive(false);

      const armMicAfterGreeting = () => {
        if (!withMic || talkMutedRef.current) return;
        setMicArmSeq((prev) => prev + 1);
        geminiLive.requestMicOn();
      };

      const openGreeting =
        lang === 'bn'
          ? 'আমি মায়া, ট্রেড লেন্স এজেন্ট। আপনাকে কীভাবে সাহায্য করতে পারি?'
          : 'I am Maya, Trade Lens Agent. How can I help you?';

      if (adminSettings.voiceEnabled) {
        speakBengali(openGreeting, true, () => {
          window.setTimeout(armMicAfterGreeting, 120);
        });
      } else {
        armMicAfterGreeting();
      }
    },
    [
      hasActiveApiAccess,
      geminiLive.startLive,
      geminiLive.requestMicOn,
      adminSettings.voiceEnabled,
      lang
    ]
  );

  const handleMuteTalkSession = useCallback(() => {
    muteTalkSessionInternal(false);
  }, [muteTalkSessionInternal]);

  const handleAskBotQuestion = useCallback(
    async (questionText: string, fromVoice = false) => {
      const clean = questionText.trim();
      if (!clean || !hasActiveApiAccess) return;

      stopSpeaking();
      talkMutedRef.current = false;
      setTalkMuted(false);
      setTalkActive(true);
      setTalkSecondsLeft(1);
      liveUserMsgIdRef.current = null;
      liveBotMsgIdRef.current = null;

      const userMsg: BotChatMessage = {
        id: `usr-${Date.now()}`,
        sender: 'user',
        text: clean,
        timestamp: Date.now()
      };
      const recentHistory = [...chatMessagesRef.current, userMsg]
        .slice(-10)
        .map((m) => ({ sender: m.sender, text: m.text }));

      setChatMessages((prev) => [...prev.slice(-24), userMsg]);
      setTalkError(null);
      playSoundFx('orb', soundEnabled);

      if (geminiLive.sendLiveText(clean)) {
        return;
      }

      setIsBotThinking(true);

      try {
        if (!confirmedApiKey.trim()) {
          throw new Error('[HTTP 400 / MISSING_KEY] কোনো User TRADE LENS API Key পাওয়া যায়নি। সেটিংস থেকে আপনার নিজের Key দিন।');
        }
        const talkBody = JSON.stringify({
          message: clean,
          apiKey: confirmedApiKey,
          lang,
          lastTrade: lastTradeContext,
          currentState: {
            asset: selectedAsset,
            price: latestPriceRef.current,
            timeframe: selectedTimeframe || '5s',
            tradeCount: selectedTradeCount || 1,
            autoTrade,
            tradeAmount,
            screenShareState: (screenSharing ? (screenMode === 'display' ? 'display' : 'dom') : 'off') as
              | 'display'
              | 'dom'
              | 'off',
            candleSummary: buildLiveChartSummary(latestCandlesRef.current, latestPriceRef.current)
          },
          history: recentHistory
        });

        const fetchTalk = async (attempt = 0): Promise<{
          reply?: string;
          toolCalls?: LiveToolCall[];
          error?: string;
        }> => {
          try {
            console.log(
              '[TRADE LENS][Client] /api/trading-talk calling Gemini with user key ending in:',
              formatKeyTails(confirmedApiKey)
            );
            const res = await fetchTradeLensApi('/api/trading-talk', {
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
              const isTransientHttp =
                res.status === 500 ||
                res.status === 502 ||
                res.status === 503 ||
                res.status === 504;
              if (isTransientHttp && attempt < 1) {
                const waitMs = 550 + Math.floor(Math.random() * 200);
                await new Promise((r) => window.setTimeout(r, waitMs));
                return fetchTalk(attempt + 1);
              }
              throw new Error(data.error || `Request failed (${res.status})`);
            }
            return data;
          } catch (err) {
            const m = err instanceof Error ? err.message : String(err);
            if (attempt < 1 && /failed to fetch|network|load failed/i.test(m)) {
              const waitMs = 550 + Math.floor(Math.random() * 200);
              await new Promise((r) => window.setTimeout(r, waitMs));
              return fetchTalk(attempt + 1);
            }
            throw err;
          }
        };

        const data = await fetchTalk(0).catch(async (serverErr) => {
          const msg = serverErr instanceof Error ? serverErr.message : String(serverErr);
          if (isNonFallbackAuthOrQuotaError(msg)) {
            throw serverErr;
          }
          console.warn('[TRADE LENS][Client] /api/trading-talk fallback to direct Gemini:', msg);
          return tradingTalkDirect({
            message: clean,
            apiKey: confirmedApiKey,
            lang,
            lastTrade: lastTradeContext,
            currentState: {
              asset: selectedAsset,
              price: latestPriceRef.current,
              timeframe: selectedTimeframe || '5s',
              tradeCount: selectedTradeCount || 1,
              autoTrade,
              tradeAmount,
              screenShareState: (screenSharing ? (screenMode === 'display' ? 'display' : 'dom') : 'off') as
                | 'display'
                | 'dom'
                | 'off',
              candleSummary: buildLiveChartSummary(latestCandlesRef.current, latestPriceRef.current)
            },
            history: recentHistory
          });
        });

        let summaryReply = (data.reply || '').trim();
        const didActionCommand = data.toolCalls ? shouldToolCallsAutoMute(data.toolCalls) : false;
        if (data.toolCalls && data.toolCalls.length > 0) {
          const results = await executeLiveToolCalls(data.toolCalls, false);
          if (!summaryReply) {
            const parts = results.map((r) => {
              const resp = r.response;
              if (r.name === 'scan_market') {
                if (!resp.ok) return String(resp.error || 'স্ক্যান ব্যর্থ হয়েছে।');
                const dirBn = resp.direction === 'UP' ? 'আপের' : 'ডাউনের';
                const dirTradeBn = resp.direction === 'UP' ? 'আপ (UP)' : 'ডাউন (DOWN)';
                if (resp.executed === false) {
                  return `বস, ${dirBn} জন্য একটা সিগন্যাল পাইছি (${resp.reason3Words}, কনফিডেন্স ${resp.confidence}%)। ট্রেড কি নিব?`;
                }
                return `বস, ${resp.asset} মার্কেট এনালাইজ করে ${resp.tradeCount}টা ${dirTradeBn} ট্রেড নিয়ে নিয়েছি (${resp.reason3Words}, কনফিডেন্স ${resp.confidence}%)।`;
              }
              if (r.name === 'change_market') {
                return `মার্কেট পরিবর্তন করে ${resp.selectedAsset} সেট করা হয়েছে।`;
              }
              if (r.name === 'set_trade_settings') {
                return `সেটিংস আপডেট: ${resp.timeframe}, ${resp.tradeCount}x ট্রেড, অটো ${resp.autoTrade ? 'ON' : 'OFF'}, $${resp.tradeAmount}।`;
              }
              if (r.name === 'place_manual_trade') {
                return `বস, ${resp.asset}-এ ${resp.tradeCount}টা ${resp.direction === 'UP' ? 'আপ (UP)' : 'ডাউন (DOWN)'} ট্রেড নিয়ে নিয়েছি।`;
              }
              return `${resp.asset} · দাম ${resp.livePrice} · ${resp.timeframe} · ${resp.tradeCount}x।`;
            });
            summaryReply = parts.join(' ');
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
            speakBengali(summaryReply, true, () => {
              if (!didActionCommand && fromVoice && !talkMutedRef.current) {
                window.setTimeout(() => {
                  if (!talkMutedRef.current) {
                    setMicArmSeq((prev) => prev + 1);
                  }
                }, 150);
              }
            });
          } else if (!didActionCommand && fromVoice && !talkMutedRef.current) {
            setMicArmSeq((prev) => prev + 1);
          }
        } else if (!didActionCommand && fromVoice && !talkMutedRef.current) {
          setMicArmSeq((prev) => prev + 1);
        }

        if (didActionCommand) {
          muteTalkSessionInternal(true);
        }
      } catch (err) {
        const friendly = formatClientErrorMessage(err);
        setTalkError(friendly);
        window.setTimeout(() => setTalkError(null), 8000);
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
      executeLiveToolCalls,
      muteTalkSessionInternal
    ]
  );

  const handleAskBotAudio = useCallback(
    async (audioBase64: string, mimeType: string) => {
      const cleanB64 = audioBase64.trim();
      if (!cleanB64 || !hasActiveApiAccess) return;

      stopSpeaking();
      talkMutedRef.current = false;
      setTalkMuted(false);
      setTalkActive(true);
      setTalkSecondsLeft(1);
      liveUserMsgIdRef.current = null;
      liveBotMsgIdRef.current = null;
      setTalkError(null);
      setIsBotThinking(true);

      try {
        if (!confirmedApiKey.trim()) {
          throw new Error(
            '[HTTP 400 / MISSING_KEY] কোনো User TRADE LENS API Key পাওয়া যায়নি। সেটিংস থেকে আপনার নিজের Key দিন।'
          );
        }

        const recentHistory = chatMessagesRef.current
          .slice(-10)
          .map((m) => ({ sender: m.sender, text: m.text }));

        const talkBody = JSON.stringify({
          audioBase64: cleanB64,
          audioMimeType: mimeType || 'audio/webm',
          apiKey: confirmedApiKey,
          lang,
          lastTrade: lastTradeContext,
          currentState: {
            asset: selectedAsset,
            price: latestPriceRef.current,
            timeframe: selectedTimeframe || '5s',
            tradeCount: selectedTradeCount || 1,
            autoTrade,
            tradeAmount,
            screenShareState: (screenSharing ? (screenMode === 'display' ? 'display' : 'dom') : 'off') as
              | 'display'
              | 'dom'
              | 'off',
            candleSummary: buildLiveChartSummary(
              latestCandlesRef.current,
              latestPriceRef.current
            )
          },
          history: recentHistory
        });

        const fetchAudioTalk = async (attempt = 0): Promise<{
          transcript?: string;
          reply?: string;
          toolCalls?: LiveToolCall[];
          error?: string;
        }> => {
          try {
            console.log(
              '[TRADE LENS][Client] /api/trading-talk (audio) calling Gemini with user key ending in:',
              formatKeyTails(confirmedApiKey)
            );
            const res = await fetchTradeLensApi('/api/trading-talk', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: talkBody
            });
            const data = (await res.json().catch(() => ({}))) as {
              transcript?: string;
              reply?: string;
              toolCalls?: LiveToolCall[];
              error?: string;
            };
            if (!res.ok) {
              const isTransientHttp =
                res.status === 500 ||
                res.status === 502 ||
                res.status === 503 ||
                res.status === 504;
              if (isTransientHttp && attempt < 1) {
                const waitMs = 550 + Math.floor(Math.random() * 200);
                await new Promise((r) => window.setTimeout(r, waitMs));
                return fetchAudioTalk(attempt + 1);
              }
              throw new Error(data.error || `Request failed (${res.status})`);
            }
            return data;
          } catch (err) {
            const m = err instanceof Error ? err.message : String(err);
            if (attempt < 1 && /failed to fetch|network|load failed/i.test(m)) {
              const waitMs = 550 + Math.floor(Math.random() * 200);
              await new Promise((r) => window.setTimeout(r, waitMs));
              return fetchAudioTalk(attempt + 1);
            }
            throw err;
          }
        };

        const data = await fetchAudioTalk(0).catch(async (serverErr) => {
          const msg = serverErr instanceof Error ? serverErr.message : String(serverErr);
          if (isNonFallbackAuthOrQuotaError(msg)) {
            throw serverErr;
          }
          console.warn('[TRADE LENS][Client] /api/trading-talk (audio) fallback to direct Gemini:', msg);
          return tradingTalkDirect({
            audioBase64: cleanB64,
            audioMimeType: mimeType || 'audio/webm',
            apiKey: confirmedApiKey,
            lang,
            lastTrade: lastTradeContext,
            currentState: {
              asset: selectedAsset,
              price: latestPriceRef.current,
              timeframe: selectedTimeframe || '5s',
              tradeCount: selectedTradeCount || 1,
              autoTrade,
              tradeAmount,
              screenShareState: (screenSharing ? (screenMode === 'display' ? 'display' : 'dom') : 'off') as
                | 'display'
                | 'dom'
                | 'off',
              candleSummary: buildLiveChartSummary(
                latestCandlesRef.current,
                latestPriceRef.current
              )
            },
            history: recentHistory
          });
        });
        const transcript = (data.transcript || '').trim();

        if (transcript) {
          playSoundFx('orb', soundEnabled);
          setChatMessages((prev) => [
            ...prev.slice(-24),
            {
              id: `usr-${Date.now()}`,
              sender: 'user',
              text: transcript,
              timestamp: Date.now()
            }
          ]);
        }

        let summaryReply = (data.reply || '').trim();
        const didActionCommand = data.toolCalls ? shouldToolCallsAutoMute(data.toolCalls) : false;
        if (data.toolCalls && data.toolCalls.length > 0) {
          const results = await executeLiveToolCalls(data.toolCalls, false);
          if (!summaryReply) {
            const parts = results.map((r) => {
              const resp = r.response;
              if (r.name === 'scan_market') {
                if (!resp.ok) return String(resp.error || 'স্ক্যান ব্যর্থ হয়েছে।');
                const dirBn = resp.direction === 'UP' ? 'আপের' : 'ডাউনের';
                const dirTradeBn = resp.direction === 'UP' ? 'আপ (UP)' : 'ডাউন (DOWN)';
                if (resp.executed === false) {
                  return `বস, ${dirBn} জন্য একটা সিগন্যাল পাইছি (${resp.reason3Words}, কনফিডেন্স ${resp.confidence}%)। ট্রেড কি নিব?`;
                }
                return `বস, ${resp.asset} মার্কেট এনালাইজ করে ${resp.tradeCount}টা ${dirTradeBn} ট্রেড নিয়ে নিয়েছি (${resp.reason3Words}, কনফিডেন্স ${resp.confidence}%)।`;
              }
              if (r.name === 'change_market') {
                return `মার্কেট পরিবর্তন করে ${resp.selectedAsset} সেট করা হয়েছে।`;
              }
              if (r.name === 'set_trade_settings') {
                return `সেটিংস আপডেট: ${resp.timeframe}, ${resp.tradeCount}x ট্রেড, অটো ${resp.autoTrade ? 'ON' : 'OFF'}, $${resp.tradeAmount}।`;
              }
              if (r.name === 'place_manual_trade') {
                return `বস, ${resp.asset}-এ ${resp.tradeCount}টা ${resp.direction === 'UP' ? 'আপ (UP)' : 'ডাউন (DOWN)'} ট্রেড নিয়ে নিয়েছি।`;
              }
              return `${resp.asset} · দাম ${resp.livePrice} · ${resp.timeframe} · ${resp.tradeCount}x।`;
            });
            summaryReply = parts.join(' ');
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
            speakBengali(summaryReply, true, () => {
              if (!didActionCommand && !talkMutedRef.current) {
                window.setTimeout(() => {
                  if (!talkMutedRef.current) {
                    setMicArmSeq((prev) => prev + 1);
                  }
                }, 150);
              }
            });
          } else if (!didActionCommand && !talkMutedRef.current) {
            setMicArmSeq((prev) => prev + 1);
          }
        } else if (!didActionCommand && !talkMutedRef.current) {
          window.setTimeout(() => {
            if (!talkMutedRef.current) {
              setMicArmSeq((prev) => prev + 1);
            }
          }, 250);
        }

        if (didActionCommand) {
          muteTalkSessionInternal(true);
        }
      } catch (err) {
        const friendly = formatClientErrorMessage(err);
        setTalkError(friendly);
        window.setTimeout(() => setTalkError(null), 8000);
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
      selectedAsset,
      selectedTimeframe,
      selectedTradeCount,
      autoTrade,
      tradeAmount,
      executeLiveToolCalls,
      muteTalkSessionInternal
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

  const handleSyncLocalToCloud = async (): Promise<{ synced: number; failed: number }> => {
    if (!cloudSyncActive) return { synced: 0, failed: 0 };
    setCloudAuthError(null);
    let synced = 0;
    let failed = 0;
    for (const rec of passKeys) {
      if (getPassKeyStatus(rec) === 'ACTIVE') {
        try {
          const ok = await savePassKeyToFirestore(rec);
          if (ok) synced += 1;
          else failed += 1;
        } catch (err) {
          failed += 1;
          setCloudAuthError(err instanceof Error ? err.message : String(err));
        }
      }
    }
    return { synced, failed };
  };

  const handleCreatePassKey = (record: PassKeyRecord) => {
    const newId = normalizePasskeyId(record.key);
    setCloudAuthError(null);
    setPassKeys((prev) => [
      record,
      ...prev.filter((k) => normalizePasskeyId(k.key) !== newId && k.id !== record.id)
    ]);
    if (cloudSyncActive) {
      void savePassKeyToFirestore(record).catch((err) => {
        setCloudAuthError(err instanceof Error ? err.message : String(err));
      });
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
    const normalizedKey = signed ? signed.key : normalizePasskeyId(newKey) || newKey.trim();
    const targetOld = passKeys.find((k) => k.id === id);
    setCloudAuthError(null);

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
              updatedAt: now,
              expiresAt: nextExpires,
              revoked: false,
              deletedByAdmin: false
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
        updatedAt: now,
        expiresAt: nextExpires,
        revoked: false,
        deletedByAdmin: false
      }).catch((err) => {
        setCloudAuthError(err instanceof Error ? err.message : String(err));
      });
    }

    // Sync active session if it belongs to this key
    setSession((curr) => {
      const oldKeyNorm = targetOld ? normalizePasskeyId(targetOld.key) : '';
      const nextKeyNorm = normalizePasskeyId(normalizedKey);
      if (
        curr &&
        (normalizePasskeyId(curr.passKey) === nextKeyNorm ||
          (oldKeyNorm && normalizePasskeyId(curr.passKey) === oldKeyNorm))
      ) {
        const updated: ActiveSession = {
          passKey: normalizedKey,
          unlockedAt: curr.unlockedAt,
          expiresAt: nextExpires,
          cloudBacked: curr.cloudBacked,
          sessionVersion: CURRENT_PASSKEY_EPOCH
        };
        saveActiveSession(updated);
        return updated;
      }
      return curr;
    });
  };

  const handleRevokePassKey = (id: string) => {
    const target = passKeys.find((k) => k.id === id);
    setCloudAuthError(null);
    setPassKeys((prev) =>
      prev.map((item) => (item.id === id ? { ...item, revoked: true } : item))
    );
    if (cloudSyncActive && target) {
      void revokePassKeyInFirestore(target.key).catch((err) => {
        setCloudAuthError(err instanceof Error ? err.message : String(err));
      });
    }
  };

  const handleDeletePassKey = (id: string) => {
    const target = passKeys.find((k) => k.id === id);
    setCloudAuthError(null);
    if (target) {
      unmarkPasskeyUsedLocally(target.key);
      clearScopedApiKeyStorage(target.key);
    }
    setPassKeys((prev) => prev.filter((item) => item.id !== id));
    if (
      target &&
      session &&
      normalizePasskeyId(session.passKey) === normalizePasskeyId(target.key)
    ) {
      saveActiveSession(null);
      setSession(null);
      setConfirmedApiKey('');
      setApiKeyHistory([]);
      setIsScanning(false);
      setActiveSignal(null);
      setSelectedTradeCount(null);
      setExpiredReason(false);
      setLockError(
        lang === 'bn'
          ? 'অ্যাডমিন প্যানেল থেকে এই পাস কী-টি রিমুভ করা হয়েছে। নতুন পাস কী দিন।'
          : 'This pass key was removed by Admin. Enter a new pass key.'
      );
      muteTalkSessionInternal(false);
    }
    if (cloudSyncActive && target) {
      void deletePassKeyFromFirestore(target.key).catch((err) => {
        setCloudAuthError(err instanceof Error ? err.message : String(err));
      });
    }
  };

  const handleResetPasskeyClaim = async (passKeyStr: string): Promise<boolean> => {
    const keyId = normalizePasskeyId(passKeyStr);
    if (!keyId) return false;
    setCloudAuthError(null);
    unmarkPasskeyUsedLocally(passKeyStr);
    setPasskeyClaims((prev) => {
      if (!(keyId in prev)) return prev;
      const next = { ...prev };
      delete next[keyId];
      return next;
    });
    if (!cloudSyncActive) return true;
    try {
      return await resetPassKeyClaimInFirestore(passKeyStr);
    } catch (err) {
      setCloudAuthError(err instanceof Error ? err.message : String(err));
      return false;
    }
  };

  const handleRemovePasskeyApiKey = (passKeyStr: string) => {
    const keyId = normalizePasskeyId(passKeyStr);
    if (!keyId) return;
    setCloudAuthError(null);
    const clearTs = Date.now();
    setPasskeyApiKeys((prev) => ({
      ...prev,
      [keyId]: { apiKey: '', updatedAtMs: clearTs, clearedByAdmin: true }
    }));
    if (cloudSyncActive) {
      void adminClearPasskeyApiKeyInFirestore(passKeyStr, false).catch((err) => {
        setCloudAuthError(err instanceof Error ? err.message : String(err));
      });
    }
    if (session && normalizePasskeyId(session.passKey) === keyId) {
      clearScopedApiKeyStorage(session.passKey, clearTs);
      setConfirmedApiKey('');
      setApiKeyHistory([]);
      setIsScanning(false);
      setActiveSignal(null);
      muteTalkSessionInternal(false);
      setApiKeyError(
        lang === 'bn'
          ? 'অ্যাডমিন প্যানেল থেকে আপনার API Key রিমুভ করা হয়েছে। নতুন TRADE LENS API Key দিন।'
          : 'Your TRADE LENS API Key was removed by Admin. Enter a new API Key.'
      );
    } else {
      clearScopedApiKeyStorage(passKeyStr, clearTs);
    }
  };

  if (!entryUnlocked) {
    return <AdminEntryGate onUnlock={() => setEntryUnlocked(true)} />;
  }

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
              onAskAudio={handleAskBotAudio}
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
              screenSharing={screenSharing}
              screenError={screenError}
              onToggleScreenShare={() => {
                playSoundFx('toggle', soundEnabled);
                if (screenSharing) {
                  stopScreenShare();
                } else {
                  void startScreenShare();
                }
              }}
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
            passkeyApiKeys={passkeyApiKeys}
            onRemovePasskeyApiKey={handleRemovePasskeyApiKey}
            onResetPasskeyClaim={handleResetPasskeyClaim}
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
        onAskAudio={handleAskBotAudio}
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
