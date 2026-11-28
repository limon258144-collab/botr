import React, { useCallback, useEffect, useRef, useState } from 'react';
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
  Language,
  PassKeyRecord,
  SignalDirection,
  Timeframe,
  TradeCount,
  TradeExecutionRecord
} from './types/trading';
import { TRANSLATIONS } from './utils/i18n';
import {
  getPassKeyStatus,
  loadActiveSession,
  loadAdminSettings,
  loadPassKeys,
  loadTradeHistory,
  saveActiveSession,
  saveAdminSettings,
  savePassKeys,
  saveTradeHistory,
  verifySignedPassKey
} from './utils/passkeyStorage';
import { BN_VOICE_MESSAGES, speakBengali } from './utils/speech';
import { playSoundFx } from './utils/soundFx';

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
    if (!saved) return null;
    if (Date.now() >= saved.expiresAt) {
      saveActiveSession(null);
      return null;
    }
    return saved;
  });
  const [adminSettings, setAdminSettings] = useState<AdminSettings>(() => loadAdminSettings());
  const [trades, setTrades] = useState<TradeExecutionRecord[]>(() => loadTradeHistory());

  // Admin Session State
  const [isAdminAuthed, setIsAdminAuthed] = useState(false);

  // Lock & Error Feedback
  const [expiredReason, setExpiredReason] = useState(false);
  const [lockError, setLockError] = useState<string | null>(null);

  // Bot Workflow State
  const [selectedTimeframe, setSelectedTimeframe] = useState<Timeframe | null>(null);
  const [selectedTradeCount, setSelectedTradeCount] = useState<TradeCount | null>(null);
  const [autoTrade, setAutoTrade] = useState(true);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [isScanning, setIsScanning] = useState(false);
  const [cooldownSeconds, setCooldownSeconds] = useState(0);
  const [activeSignal, setActiveSignal] = useState<ActiveSignal | null>(null);
  const [lastAutoClickedAction, setLastAutoClickedAction] = useState<SignalDirection | null>(null);

  // Simulated Market Terminal State
  const [selectedAsset, setSelectedAsset] = useState('EUR/USD (OTC)');
  const [tradeAmount, setTradeAmount] = useState(25);
  const latestPriceRef = useRef<number>(1.0842);
  const autoClickContextRef = useRef<{
    timeframe: Timeframe;
    count: number;
    idx: number;
  } | null>(null);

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

  // Continuous 1-Second Interval: Passkey Expiry Auto-Lock + 5s Cooldown Countdown
  useEffect(() => {
    const interval = window.setInterval(() => {
      const current = Date.now();
      setNowMs(current);

      setCooldownSeconds((prev) => (prev > 0 ? prev - 1 : 0));

      setSession((currentSession) => {
        if (!currentSession) return null;
        const matchedRecord = passKeys.find(
          (k) =>
            k.key === currentSession.passKey ||
            (k.key.startsWith('TL-') &&
              k.key.toUpperCase() === currentSession.passKey.toUpperCase())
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
    (rawKey: string) => {
      const trimmed = rawKey.trim();
      if (!trimmed) {
        setLockError(t.invalidPasskeyErr);
        return;
      }
      const match = passKeys.find(
        (k) =>
          k.key === trimmed ||
          (k.key.startsWith('TL-') && k.key.toUpperCase() === trimmed.toUpperCase())
      );

      let unlockedKey = '';
      let unlockedExpiresAt = 0;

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
    },
    [passKeys, t, adminSettings.voiceEnabled, soundEnabled]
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

  const handleSelectTradeCount = useCallback(
    (count: TradeCount) => {
      if (!session || !selectedTimeframe || isScanning || cooldownSeconds > 0) return;

      playSoundFx('launch', soundEnabled);
      setSelectedTradeCount(count);
      setIsScanning(true);
      setActiveSignal(null);

      speakBengali(
        BN_VOICE_MESSAGES.scanStart(selectedTimeframe, count),
        adminSettings.voiceEnabled
      );

      const tfSnapshot = selectedTimeframe;
      const autoSnapshot = autoTrade;
      const soundSnapshot = soundEnabled;

      window.setTimeout(() => {
        setIsScanning(false);

        const direction: SignalDirection = Math.random() >= 0.48 ? 'UP' : 'DOWN';
        const signal: ActiveSignal = {
          direction,
          timeframe: tfSnapshot,
          tradeCount: count,
          confidence: 86 + Math.floor(Math.random() * 11),
          timestamp: Date.now(),
          autoExecuted: autoSnapshot
        };

        setActiveSignal(signal);
        setCooldownSeconds(5);

        playSoundFx(direction === 'UP' ? 'signalUp' : 'signalDown', soundSnapshot);
        speakBengali(
          direction === 'UP'
            ? BN_VOICE_MESSAGES.signalUp(count, autoSnapshot)
            : BN_VOICE_MESSAGES.signalDown(count, autoSnapshot),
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
      }, 2150);
    },
    [
      session,
      selectedTimeframe,
      isScanning,
      cooldownSeconds,
      autoTrade,
      soundEnabled,
      adminSettings.voiceEnabled,
      recordTradeExecution
    ]
  );

  // Admin Handlers
  const handleCreatePassKey = (record: PassKeyRecord) => {
    setPassKeys((prev) => [record, ...prev]);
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
    setPassKeys((prev) =>
      prev.map((item) => (item.id === id ? { ...item, revoked: true } : item))
    );
  };

  const handleDeletePassKey = (id: string) => {
    setPassKeys((prev) => prev.filter((item) => item.id !== id));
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
            onCreatePassKey={handleCreatePassKey}
            onRenewPassKey={handleRenewPassKey}
            onRevokePassKey={handleRevokePassKey}
            onDeletePassKey={handleDeletePassKey}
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
      />
    </div>
  );
}
