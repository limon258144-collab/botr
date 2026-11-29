import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowLeft,
  Clipboard,
  ClipboardPaste,
  MessageSquare,
  Volume2,
  VolumeX,
  X,
  Zap
} from 'lucide-react';
import {
  ActiveSession,
  BotChatMessage,
  Language,
  Timeframe,
  TradeAnalysisContext,
  TradeCount
} from '../types/trading';
import { TRANSLATIONS } from '../utils/i18n';
import { formatRemainingTime } from '../utils/passkeyStorage';
import { playSoundFx } from '../utils/soundFx';
import { TIMEFRAMES, TRADE_COUNTS } from './BotControlPanel';
import { LiveBotTalkPanel } from './LiveBotTalkPanel';
import { TradeLensLogo } from './TradeLensLogo';

interface DraggableFloatingOrbProps {
  lang: Language;
  nowMs: number;
  session: ActiveSession | null;
  onUnlock: (key: string) => void | Promise<void>;
  lockError: string | null;
  isVerifying?: boolean;
  selectedTimeframe: Timeframe | null;
  onSelectTimeframe: (tf: Timeframe) => void;
  selectedTradeCount: TradeCount | null;
  onSelectTradeCount: (count: TradeCount) => void;
  autoTrade: boolean;
  onToggleAutoTrade: (enabled: boolean) => void;
  isScanning: boolean;
  cooldownSeconds: number;
  soundEnabled: boolean;
  onToggleSound: () => void;
  lastTrade: TradeAnalysisContext | null;
  chatMessages: BotChatMessage[];
  onAskQuestion: (text: string) => void;
  onSpeakReply: (text: string) => void;
  talkActive: boolean;
  talkMuted: boolean;
  talkSecondsLeft: number;
  isBotThinking: boolean;
  talkError: string | null;
  onStartTalkSession: () => void;
  onMuteTalkSession: () => void;
}

export const DraggableFloatingOrb: React.FC<DraggableFloatingOrbProps> = ({
  lang,
  nowMs,
  session,
  onUnlock,
  lockError,
  isVerifying = false,
  selectedTimeframe,
  onSelectTimeframe,
  selectedTradeCount,
  onSelectTradeCount,
  autoTrade,
  onToggleAutoTrade,
  isScanning,
  cooldownSeconds,
  soundEnabled,
  onToggleSound,
  lastTrade,
  chatMessages,
  onAskQuestion,
  onSpeakReply,
  talkActive,
  talkMuted,
  talkSecondsLeft,
  isBotThinking,
  talkError,
  onStartTalkSession,
  onMuteTalkSession
}) => {
  const t = TRANSLATIONS[lang];
  const [expanded, setExpanded] = useState(false);
  const [talkMode, setTalkMode] = useState(false);
  const [orbKeyInput, setOrbKeyInput] = useState('');
  const [preTimeframe, setPreTimeframe] = useState<Timeframe>('5s');
  const [pasteFeedback, setPasteFeedback] = useState<'pasted' | 'copied' | null>(null);

  const [pos, setPos] = useState<{ x: number; y: number }>(() => {
    if (typeof window === 'undefined') return { x: 24, y: 520 };
    return {
      x: Math.max(16, window.innerWidth - 88),
      y: Math.max(16, window.innerHeight - 92)
    };
  });

  const dragRef = useRef<{
    dragging: boolean;
    moved: boolean;
    startX: number;
    startY: number;
    origX: number;
    origY: number;
  }>({
    dragging: false,
    moved: false,
    startX: 0,
    startY: 0,
    origX: 0,
    origY: 0
  });

  useEffect(() => {
    const onResize = () => {
      setPos((prev) => ({
        x: Math.max(12, Math.min(window.innerWidth - 76, prev.x)),
        y: Math.max(12, Math.min(window.innerHeight - 76, prev.y))
      }));
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  useEffect(() => {
    if (session && !selectedTimeframe) {
      onSelectTimeframe(preTimeframe);
    }
    if (session) {
      setOrbKeyInput('');
    }
  }, [session, selectedTimeframe, preTimeframe, onSelectTimeframe]);

  useEffect(() => {
    if (isScanning) {
      setExpanded(false);
    }
  }, [isScanning]);

  useEffect(() => {
    if (!soundEnabled) return;
    const played = playSoundFx('startup', true);
    if (played) return;
    const unlockAudio = () => {
      playSoundFx('startup', true);
      window.removeEventListener('pointerdown', unlockAudio);
      window.removeEventListener('keydown', unlockAudio);
    };
    window.addEventListener('pointerdown', unlockAudio, { once: true });
    window.addEventListener('keydown', unlockAudio, { once: true });
    return () => {
      window.removeEventListener('pointerdown', unlockAudio);
      window.removeEventListener('keydown', unlockAudio);
    };
  }, []);

  const handlePointerDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    dragRef.current = {
      dragging: true,
      moved: false,
      startX: e.clientX,
      startY: e.clientY,
      origX: pos.x,
      origY: pos.y
    };
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (!dragRef.current.dragging) return;
    const dx = e.clientX - dragRef.current.startX;
    const dy = e.clientY - dragRef.current.startY;
    if (Math.abs(dx) > 5 || Math.abs(dy) > 5) {
      dragRef.current.moved = true;
    }
    if (dragRef.current.moved) {
      const nextX = Math.max(12, Math.min(window.innerWidth - 76, dragRef.current.origX + dx));
      const nextY = Math.max(12, Math.min(window.innerHeight - 76, dragRef.current.origY + dy));
      setPos({ x: nextX, y: nextY });
    }
  };

  const handlePointerUp = () => {
    if (!dragRef.current.dragging) return;
    const wasMoved = dragRef.current.moved;
    dragRef.current.dragging = false;
    if (!wasMoved) {
      playSoundFx('orb', soundEnabled);
      setExpanded((prev) => !prev);
    }
  };

  const handlePasteFromClipboard = async () => {
    try {
      playSoundFx('select', soundEnabled);
      const text = await navigator.clipboard.readText();
      if (text) {
        setOrbKeyInput(text.trim());
        setPasteFeedback('pasted');
        window.setTimeout(() => setPasteFeedback(null), 1400);
      }
    } catch {
      // Clipboard read might require focus/permission
    }
  };

  const handleCopyKeyInput = () => {
    const val = orbKeyInput.trim() || session?.passKey || '';
    if (!val) return;
    playSoundFx('select', soundEnabled);
    navigator.clipboard?.writeText(val);
    setPasteFeedback('copied');
    window.setTimeout(() => setPasteFeedback(null), 1400);
  };

  const viewportW = typeof window !== 'undefined' ? window.innerWidth : 1280;
  const viewportH = typeof window !== 'undefined' ? window.innerHeight : 720;
  const drawerWidth = Math.min(368, viewportW - 24);
  const drawerLeft = Math.max(
    12,
    Math.min(viewportW - drawerWidth - 12, pos.x - drawerWidth + 64)
  );
  const openAbove = pos.y > viewportH / 2;
  const controlsDisabled = isScanning || cooldownSeconds > 0;
  const activeTf = session ? selectedTimeframe || preTimeframe : preTimeframe;
  const activeCount = selectedTradeCount || 1;

  return (
    <div className="perspective-1000 pointer-events-none fixed inset-0 z-40">
      {/* Hardware-HUD 3D Floating Panel */}
      <AnimatePresence>
        {expanded && (
          <motion.div
            key="orb-drawer"
            initial={{
              opacity: 0,
              scale: 0.88,
              rotateX: openAbove ? 12 : -12,
              y: openAbove ? 18 : -18
            }}
            animate={{ opacity: 1, scale: 1, rotateX: 0, y: 0 }}
            exit={{
              opacity: 0,
              scale: 0.9,
              rotateX: openAbove ? 8 : -8,
              y: openAbove ? 12 : -12
            }}
            transition={{ type: 'spring', stiffness: 340, damping: 24 }}
            style={{
              left: `${drawerLeft}px`,
              top: openAbove ? 'auto' : `${Math.min(viewportH - 480, pos.y + 74)}px`,
              bottom: openAbove ? `${Math.max(12, viewportH - pos.y + 12)}px` : 'auto',
              width: `${drawerWidth}px`,
              transformOrigin: openAbove ? 'bottom right' : 'top right',
              backgroundImage:
                'radial-gradient(circle at 18% 8%, rgba(34,211,238,0.16), transparent 46%), radial-gradient(circle at 86% 92%, rgba(168,85,247,0.16), transparent 46%), linear-gradient(160deg, rgba(28,49,88,0.98) 0%, rgba(13,24,48,0.98) 48%, rgba(7,13,28,0.99) 100%)'
            }}
            className="pointer-events-auto fixed max-h-[calc(100vh-96px)] overflow-y-auto overflow-x-hidden rounded-[22px] border border-[#67a4ff]/40 border-b-[4px] border-b-[#030712] shadow-[0_32px_72px_rgba(0,0,0,0.92),0_0_40px_rgba(34,211,238,0.14),inset_0_1.5px_0_rgba(255,255,255,0.28)] backdrop-blur-xl"
          >
            {/* 3D Prism Top Rim Accent */}
            <div
              aria-hidden="true"
              className="pointer-events-none h-[2px] w-full bg-gradient-to-r from-transparent via-[#22d3ee] to-transparent opacity-90"
            />

            {/* Top Header Bar */}
            <div className="flex items-center justify-between gap-2 border-b border-white/10 bg-gradient-to-b from-white/[0.04] to-transparent px-4 py-3.5">
              <div className="flex min-w-0 items-center gap-2.5">
                <div
                  style={{
                    backgroundImage:
                      'radial-gradient(circle at 28% 22%, rgba(34,211,238,0.34), rgba(16,32,68,0.95) 58%, #070e1f 100%)'
                  }}
                  className="relative flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-[#38bdf8]/55 shadow-[0_6px_16px_rgba(0,0,0,0.65),0_0_18px_rgba(34,211,238,0.25),inset_0_1px_1px_rgba(255,255,255,0.35)]"
                >
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0 bg-gradient-to-br from-white/25 via-transparent to-transparent"
                  />
                  <TradeLensLogo size={34} />
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span className="truncate text-sm font-extrabold tracking-tight text-white drop-shadow-[0_1px_2px_rgba(0,0,0,0.8)]">
                      TRADE <span className="text-[#22d3ee]">LENS</span>
                    </span>
                    <span className="shrink-0 rounded-md border-b border-[#991b1b] bg-gradient-to-b from-[#ff5757] to-[#dc2626] px-1.5 py-0.5 text-[9px] font-black tracking-wider text-white shadow-[0_2px_8px_rgba(239,68,68,0.5),inset_0_1px_0_rgba(255,255,255,0.3)]">
                      BOT
                    </span>
                  </div>
                  <p className="truncate font-mono-tabular text-[9px] font-semibold tracking-[0.14em] text-[#8ab4e8]">
                    TRADELENS 3D ENGINE
                  </p>
                </div>
              </div>

              <div className="flex shrink-0 items-center gap-1.5">
                <button
                  type="button"
                  onClick={onToggleSound}
                  title={soundEnabled ? 'Mute Click Sounds' : 'Enable Click Sounds'}
                  className="rounded-lg border border-white/15 bg-gradient-to-b from-[#162646] to-[#0a1326] px-2 py-1 font-mono-tabular text-[10px] font-bold text-slate-200 shadow-[0_2px_0_#040812,inset_0_1px_0_rgba(255,255,255,0.16)] hover:border-[#22d3ee]/50 hover:text-white active:translate-y-0.5"
                >
                  {soundEnabled ? (
                    <span className="inline-flex items-center gap-1">
                      <Volume2 className="h-3 w-3 text-[#22d3ee]" />
                      STD
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1">
                      <VolumeX className="h-3 w-3 text-slate-500" />
                      MUTE
                    </span>
                  )}
                </button>

                <span
                  className={`rounded-full border px-2.5 py-1 font-mono-tabular text-[10px] font-extrabold tracking-wider shadow-[inset_0_1px_0_rgba(255,255,255,0.18)] ${
                    session
                      ? 'border-[#10b981]/55 bg-gradient-to-b from-[#10b981]/25 to-[#065f46]/30 text-[#34d399]'
                      : 'border-[#f59e0b]/55 bg-gradient-to-b from-[#f59e0b]/25 to-[#92400e]/30 text-[#fbbf24]'
                  }`}
                >
                  {session ? 'ACTIVE' : 'LOCKED'}
                </span>

                <button
                  type="button"
                  onClick={() => {
                    playSoundFx('orb', soundEnabled);
                    setExpanded(false);
                  }}
                  title={t.orbMinimizeTip}
                  aria-label={t.orbMinimizeTip}
                  className="flex h-7 w-7 items-center justify-center rounded-full border border-white/15 bg-gradient-to-b from-[#162646] to-[#0a1326] text-sm font-bold text-slate-200 shadow-[0_2px_0_#040812,inset_0_1px_0_rgba(255,255,255,0.18)] hover:border-white/30 hover:text-white active:translate-y-0.5"
                >
                  —
                </button>
              </div>
            </div>

            <div className="space-y-3.5 p-4">
              {/* Sculpted 3D Recessed Holographic Status Bay */}
              <div
                style={{
                  backgroundColor: '#091326',
                  backgroundImage:
                    'radial-gradient(circle at 85% 15%, rgba(34,211,238,0.16), transparent 55%), radial-gradient(circle at 12% 88%, rgba(168,85,247,0.16), transparent 52%), linear-gradient(rgba(148,163,184,0.05) 1px, transparent 1px), linear-gradient(90deg, rgba(148,163,184,0.05) 1px, transparent 1px)',
                  backgroundSize: '100% 100%, 100% 100%, 14px 14px, 14px 14px'
                }}
                className="flex items-center justify-between rounded-2xl border border-[#38bdf8]/25 px-3.5 py-3 shadow-[inset_0_3px_12px_rgba(0,0,0,0.82),inset_0_-1px_0_rgba(103,232,249,0.2),0_1px_0_rgba(255,255,255,0.08)]"
              >
                <div>
                  <p className="font-mono-tabular text-[9px] font-bold tracking-[0.12em] text-[#8ab4e8]">
                    BOT ENGINE
                  </p>
                  <p className="mt-0.5 text-sm font-extrabold text-[#22d3ee] drop-shadow-[0_0_8px_rgba(34,211,238,0.35)]">
                    TRADE LENS
                  </p>
                </div>
                <div className="text-right">
                  <p className="flex items-center justify-end gap-1.5 font-mono-tabular text-[9px] font-bold tracking-[0.12em] text-[#8ab4e8]">
                    <span
                      className={`inline-block h-1.5 w-1.5 rounded-full ${
                        session ? 'bg-[#10b981]' : 'bg-[#60a5fa]'
                      }`}
                    />
                    {session ? 'SESSION LIVE' : 'LICENSE GATE'}
                  </p>
                  <p
                    className={`mt-0.5 font-mono-tabular text-xs font-extrabold ${
                      session ? 'text-[#34d399]' : 'text-white'
                    }`}
                  >
                    {session
                      ? formatRemainingTime(Math.max(0, session.expiresAt - nowMs))
                      : '1-Device Lock'}
                  </p>
                </div>
              </div>

              {!session ? (
                /* Locked View Matching Screenshot */
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    playSoundFx('select', soundEnabled);
                    onUnlock(orbKeyInput.trim());
                  }}
                  className="space-y-3.5"
                >
                  <div>
                    <div className="flex items-center justify-between">
                      <label className="font-mono-tabular text-[10px] font-bold tracking-[0.1em] text-[#8ea4c8]">
                        LICENCE KEY
                      </label>
                      <button
                        type="button"
                        onClick={handlePasteFromClipboard}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-[#22d3ee]/40 bg-[#0d2a3d] px-2.5 py-1 text-[11px] font-bold text-[#67e8f9] shadow-[inset_0_1px_0_rgba(255,255,255,0.12)] hover:bg-[#123852]"
                      >
                        <ClipboardPaste className="h-3.5 w-3.5" />
                        <span>
                          {pasteFeedback === 'pasted' ? 'Pasted!' : 'Paste Licence'}
                        </span>
                      </button>
                    </div>

                    <div className="mt-2 flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          playSoundFx('select', soundEnabled);
                          setOrbKeyInput('');
                        }}
                        title="Clear"
                        className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-white/12 bg-[#0c1629] text-slate-300 shadow-[0_3px_0_#040812,inset_0_1px_0_rgba(255,255,255,0.1)] hover:text-white active:translate-y-0.5"
                      >
                        <X className="h-4 w-4" />
                      </button>

                      <input
                        type="text"
                        value={orbKeyInput}
                        onChange={(e) => setOrbKeyInput(e.target.value)}
                        placeholder="Enter or paste pass key"
                        className="h-10 min-w-0 flex-1 rounded-xl border border-white/10 bg-[#060b16] px-3 text-center font-mono-tabular text-xs text-white placeholder:text-slate-500 shadow-[inset_0_2px_8px_rgba(0,0,0,0.75)] focus-visible:outline-2 focus-visible:outline-[#22d3ee]"
                      />

                      <button
                        type="button"
                        onClick={handleCopyKeyInput}
                        title="Copy"
                        className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-white/12 bg-[#0c1629] text-slate-300 shadow-[0_3px_0_#040812,inset_0_1px_0_rgba(255,255,255,0.1)] hover:text-[#22d3ee] active:translate-y-0.5"
                      >
                        <Clipboard className="h-4 w-4" />
                      </button>
                    </div>

                    {lockError && (
                      <p className="mt-1.5 text-center text-[11px] font-semibold text-[#ef4444]">
                        {lockError}
                      </p>
                    )}
                    {pasteFeedback === 'copied' && (
                      <p className="mt-1 text-center text-[10px] font-semibold text-[#10b981]">
                        Copied to clipboard
                      </p>
                    )}
                  </div>

                  {/* Duration / Timeframe Row */}
                  <div>
                    <div className="flex items-center justify-between">
                      <span className="font-mono-tabular text-[10px] font-bold tracking-[0.1em] text-[#8ea4c8]">
                        DURATION (SECONDS)
                      </span>
                      <span className="font-mono-tabular text-[10px] font-extrabold text-[#22d3ee]">
                        [{preTimeframe.toUpperCase()} READY]
                      </span>
                    </div>

                    <div className="mt-2 grid grid-cols-6 gap-1.5">
                      {TIMEFRAMES.map((tf) => {
                        const active = preTimeframe === tf;
                        return (
                          <button
                            key={tf}
                            type="button"
                            onClick={() => {
                              playSoundFx('select', soundEnabled);
                              setPreTimeframe(tf);
                            }}
                            className={`rounded-xl border py-2 font-mono-tabular text-[11px] font-extrabold transition-all active:translate-y-0.5 ${
                              active
                                ? 'border-[#67e8f9] bg-gradient-to-b from-[#4be8ff] to-[#0ea5e9] text-[#04101f] shadow-[0_3px_0_#0369a1,0_0_16px_rgba(34,211,238,0.45)]'
                                : 'border-white/10 bg-[#0d182d] text-slate-200 shadow-[0_3px_0_#040812,inset_0_1px_0_rgba(255,255,255,0.08)] hover:border-[#22d3ee]/50'
                            }`}
                          >
                            {tf}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={isVerifying}
                    className="flex w-full items-center justify-center gap-2 rounded-2xl border border-[#7ef3ff]/70 bg-gradient-to-b from-[#6df1ff] via-[#34dcfa] to-[#11b5dc] py-3 text-sm font-black tracking-wide text-[#04101f] shadow-[0_4px_0_#0881a3,0_10px_28px_rgba(34,211,238,0.4)] transition-transform hover:brightness-105 active:translate-y-0.5 disabled:opacity-60"
                  >
                    <Zap className="h-4 w-4 fill-current" />
                    <span>{isVerifying ? 'VERIFYING...' : 'VERIFY & START BOT'}</span>
                  </button>
                </form>
              ) : talkMode ? (
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="font-mono-tabular text-[11px] font-extrabold text-[#22d3ee]">
                      {lang === 'bn' ? 'কথা বলুন · GEMINI লাইভ' : 'TALK LIVE · GEMINI VOICE'}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        playSoundFx('select', soundEnabled);
                        onMuteTalkSession();
                        setTalkMode(false);
                      }}
                      className="inline-flex items-center gap-1 rounded-lg border border-white/15 bg-[#0f1d38] px-2.5 py-1 text-[11px] font-bold text-slate-200 hover:border-[#22d3ee]/50"
                    >
                      <ArrowLeft className="h-3 w-3" />
                      <span>{lang === 'bn' ? 'ট্রেড প্যানেল' : 'Controls'}</span>
                    </button>
                  </div>
                  <LiveBotTalkPanel
                    lang={lang}
                    lastTrade={lastTrade}
                    messages={chatMessages}
                    onAskQuestion={onAskQuestion}
                    onSpeakReply={onSpeakReply}
                    soundEnabled={soundEnabled}
                    talkActive={talkActive}
                    talkMuted={talkMuted}
                    talkSecondsLeft={talkSecondsLeft}
                    isThinking={isBotThinking}
                    talkError={talkError}
                    onStartTalkSession={onStartTalkSession}
                    onMuteTalkSession={onMuteTalkSession}
                    compact
                  />
                </div>
              ) : (
                /* Unlocked Cockpit Controls (Same Chassis) */
                <div className="space-y-3.5">
                  {/* Auto Trade Toggle */}
                  <div className="grid grid-cols-2 gap-1.5 rounded-xl border border-white/10 bg-[#060b16] p-1 shadow-inner">
                    <button
                      type="button"
                      onClick={() => onToggleAutoTrade(true)}
                      className={`rounded-lg py-1.5 text-[11px] font-extrabold transition-all active:scale-95 ${
                        autoTrade
                          ? 'bg-[#10b981] text-slate-950 shadow-[0_2px_0_#097552]'
                          : 'text-slate-400 hover:text-white'
                      }`}
                    >
                      {t.autoTradeOn}
                    </button>
                    <button
                      type="button"
                      onClick={() => onToggleAutoTrade(false)}
                      className={`rounded-lg py-1.5 text-[11px] font-extrabold transition-all active:scale-95 ${
                        !autoTrade
                          ? 'bg-[#a855f7] text-white shadow-[0_2px_0_#6b21a8]'
                          : 'text-slate-400 hover:text-white'
                      }`}
                    >
                      {t.autoTradeOff}
                    </button>
                  </div>

                  {/* Timeframes Row */}
                  <div>
                    <div className="flex items-center justify-between">
                      <span className="font-mono-tabular text-[10px] font-bold tracking-[0.1em] text-[#8ea4c8]">
                        DURATION (SECONDS)
                      </span>
                      <span className="font-mono-tabular text-[10px] font-extrabold text-[#22d3ee]">
                        [{activeTf.toUpperCase()} READY]
                      </span>
                    </div>

                    <div className="mt-2 grid grid-cols-6 gap-1.5">
                      {TIMEFRAMES.map((tf) => {
                        const active = activeTf === tf;
                        return (
                          <button
                            key={tf}
                            type="button"
                            disabled={controlsDisabled}
                            onClick={() => onSelectTimeframe(tf)}
                            className={`rounded-xl border py-2 font-mono-tabular text-[11px] font-extrabold transition-all disabled:opacity-45 active:translate-y-0.5 ${
                              active
                                ? 'border-[#67e8f9] bg-gradient-to-b from-[#4be8ff] to-[#0ea5e9] text-[#04101f] shadow-[0_3px_0_#0369a1,0_0_16px_rgba(34,211,238,0.45)]'
                                : 'border-white/10 bg-[#0d182d] text-slate-200 shadow-[0_3px_0_#040812,inset_0_1px_0_rgba(255,255,255,0.08)] hover:border-[#22d3ee]/50'
                            }`}
                          >
                            {tf}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Trade Count 1-5 */}
                  <div>
                    <div className="flex items-center justify-between">
                      <span className="font-mono-tabular text-[10px] font-bold tracking-[0.1em] text-[#8ea4c8]">
                        {lang === 'bn' ? '২. ট্রেড সংখ্যা (১-৫)' : 'TRADE COUNT (1-5)'}
                      </span>
                      <span className="font-mono-tabular text-[10px] font-bold text-[#a855f7]">
                        [{activeCount}x]
                      </span>
                    </div>
                    <div className="mt-2 grid grid-cols-5 gap-1.5">
                      {TRADE_COUNTS.map((cnt) => {
                        const active = selectedTradeCount === cnt;
                        return (
                          <button
                            key={cnt}
                            type="button"
                            disabled={controlsDisabled}
                            onClick={() => {
                              setExpanded(false);
                              onSelectTradeCount(cnt);
                            }}
                            className={`rounded-xl border py-2 font-mono-tabular text-xs font-extrabold transition-all disabled:opacity-45 active:translate-y-0.5 ${
                              active
                                ? 'border-[#c084fc] bg-gradient-to-b from-[#a855f7] to-[#7e22ce] text-white shadow-[0_3px_0_#581c87,0_0_14px_rgba(168,85,247,0.4)]'
                                : 'border-white/10 bg-[#0d182d] text-slate-200 shadow-[0_3px_0_#040812] hover:border-[#a855f7]/60'
                            }`}
                          >
                            {cnt}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Last Trade 3-Word Reason Card */}
                  {lastTrade && (
                    <div className="flex items-center justify-between gap-2 rounded-xl border border-[#22d3ee]/30 bg-[#081529] px-3 py-2 text-[11px]">
                      <div className="min-w-0">
                        <span className="block text-[9px] font-semibold text-slate-400">
                          {lang === 'bn' ? 'আমরা এই ট্রেডটা এইজন্য নিছি:' : 'Trade reason:'}
                        </span>
                        <span className="block truncate font-extrabold text-[#22d3ee]">
                          {lastTrade.direction} · {lang === 'bn' ? lastTrade.reason3Words : lastTrade.reason3WordsEn}
                        </span>
                      </div>
                      <span className="shrink-0 font-mono-tabular text-[10px] font-bold text-[#34d399]">
                        {lastTrade.confidence}%
                      </span>
                    </div>
                  )}

                  {/* Live Analyzing / Cooldown */}
                  {isScanning && (
                    <div className="overflow-hidden rounded-xl border border-[#22d3ee]/45 bg-[#22d3ee]/10 p-2.5">
                      <div className="flex items-center justify-between text-[11px] font-bold text-[#22d3ee]">
                        <span>
                          {lang === 'bn' ? 'মার্কেট অ্যানালাইজ হচ্ছে...' : 'Analyzing Market...'}
                        </span>
                        <span className="font-mono-tabular">
                          {activeTf} · {activeCount}x
                        </span>
                      </div>
                      <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-black/50">
                        <motion.div
                          initial={{ x: '-100%' }}
                          animate={{ x: '100%' }}
                          transition={{ duration: 0.9, repeat: Infinity, ease: 'easeInOut' }}
                          className="h-full w-1/2 rounded-full bg-gradient-to-r from-transparent via-[#22d3ee] to-transparent"
                        />
                      </div>
                    </div>
                  )}

                  {cooldownSeconds > 0 && (
                    <div className="overflow-hidden rounded-xl border border-[#a855f7]/45 bg-[#a855f7]/15 p-2.5">
                      <div className="flex items-center justify-between font-mono-tabular text-xs font-bold text-[#22d3ee]">
                        <span>{t.cooldownLabel}</span>
                        <span>{cooldownSeconds}s</span>
                      </div>
                      <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-black/45">
                        <div
                          style={{ width: `${(cooldownSeconds / 5) * 100}%` }}
                          className="h-full bg-gradient-to-r from-[#a855f7] to-[#22d3ee] transition-all duration-300"
                        />
                      </div>
                    </div>
                  )}

                  {/* Quick Execute + Talk Live Action Row */}
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={controlsDisabled}
                      onClick={() => {
                        setExpanded(false);
                        onSelectTradeCount(activeCount);
                      }}
                      className="flex flex-1 items-center justify-center gap-1.5 rounded-2xl border border-[#7ef3ff]/70 bg-gradient-to-b from-[#6df1ff] via-[#34dcfa] to-[#11b5dc] py-3 text-xs font-black tracking-wide text-[#04101f] shadow-[0_4px_0_#0881a3,0_10px_28px_rgba(34,211,238,0.4)] transition-transform hover:brightness-105 active:translate-y-0.5 disabled:opacity-50"
                    >
                      <Zap className="h-4 w-4 fill-current" />
                      <span>
                        {isScanning
                          ? 'SCANNING...'
                          : cooldownSeconds > 0
                          ? `WAIT ${cooldownSeconds}S`
                          : `SCAN (${activeTf.toUpperCase()}·${activeCount}X)`}
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        playSoundFx('orb', soundEnabled);
                        setTalkMode(true);
                        onStartTalkSession();
                      }}
                      className="flex shrink-0 items-center justify-center gap-1.5 rounded-2xl border border-[#c084fc]/60 bg-gradient-to-b from-[#a855f7] to-[#7e22ce] px-3.5 py-3 text-xs font-black text-white shadow-[0_4px_0_#581c87,0_8px_20px_rgba(168,85,247,0.35)] transition-transform hover:brightness-110 active:translate-y-0.5 whitespace-nowrap"
                    >
                      <MessageSquare className="h-4 w-4" />
                      <span>{lang === 'bn' ? 'কথা বলুন' : 'Talk Live'}</span>
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Footer */}
            <div className="border-t border-white/10 bg-[#060b16]/75 py-2.5 text-center font-mono-tabular text-[10px] font-bold tracking-[0.18em] text-[#8ea4c8]">
              ↵ TRADE LENS
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Draggable 3D Crystal Medallion Orb with Startup Arrival & Halo */}
      <motion.button
        type="button"
        initial={{ opacity: 0, scale: 0.18, rotate: -24, x: 54, y: 54 }}
        animate={{ opacity: 1, scale: 1, rotate: 0, x: 0, y: 0 }}
        transition={{ type: 'spring', stiffness: 250, damping: 17 }}
        whileHover={{ scale: 1.08 }}
        whileTap={{ scale: 0.93 }}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        style={{
          left: `${pos.x}px`,
          top: `${pos.y}px`,
          touchAction: 'none',
          backgroundImage:
            'radial-gradient(circle at 28% 22%, rgba(56,189,248,0.34), #13254b 54%, #050a18 100%)'
        }}
        title={expanded ? t.orbMinimizeTip : t.orbExpandTip}
        aria-label={expanded ? t.orbMinimizeTip : t.orbExpandTip}
        className={`pointer-events-auto fixed flex h-16 w-16 cursor-grab items-center justify-center overflow-hidden rounded-full border-2 p-0.5 shadow-[0_12px_32px_rgba(0,229,255,0.48),0_4px_0_#040814,inset_0_2px_6px_rgba(255,255,255,0.32)] transition-shadow active:cursor-grabbing focus-visible:outline-2 focus-visible:outline-white ${
          cooldownSeconds > 0
            ? 'border-[#a855f7] shadow-[0_12px_34px_rgba(168,85,247,0.65),0_4px_0_#040814,inset_0_2px_6px_rgba(255,255,255,0.3)]'
            : session
            ? 'border-[#22d3ee]'
            : 'border-[#67e8f9]/65 shadow-[0_10px_28px_rgba(34,211,238,0.36),0_4px_0_#040814,inset_0_2px_6px_rgba(255,255,255,0.28)]'
        }`}
      >
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-2 top-0.5 h-4 rounded-full bg-gradient-to-b from-white/30 to-transparent"
        />
        {cooldownSeconds > 0 ? (
          <span className="relative z-10 font-mono-tabular text-xl font-extrabold text-[#22d3ee]">
            {cooldownSeconds}s
          </span>
        ) : (
          <TradeLensLogo size={56} className="pointer-events-none relative z-10" />
        )}
      </motion.button>
    </div>
  );
};
