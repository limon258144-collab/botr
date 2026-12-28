import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowLeft,
  CheckCircle2,
  Clipboard,
  ClipboardPaste,
  ExternalLink,
  Eye,
  EyeOff,
  KeyRound,
  Mic,
  Pencil,
  Settings,
  Trash2,
  X,
  Zap
} from 'lucide-react';
import type { GeminiLiveStatus } from '../hooks/useGeminiLive';
import {
  ActiveSession,
  ApiKeyHistoryEntry,
  BotChatMessage,
  Language,
  Timeframe,
  TradeAnalysisContext,
  TradeCount
} from '../types/trading';
import { maskApiKeyDisplay } from '../utils/apiKeyHistory';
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
  isExecutingTrades?: boolean;
  cooldownSeconds: number;
  soundEnabled: boolean;
  onToggleSound: () => void;
  lastTrade: TradeAnalysisContext | null;
  chatMessages: BotChatMessage[];
  onAskQuestion: (text: string) => void;
  onAskAudio?: (audioBase64: string, mimeType: string) => void;
  onSpeakReply: (text: string) => void;
  talkActive: boolean;
  talkMuted: boolean;
  talkSecondsLeft: number;
  isBotThinking: boolean;
  talkError: string | null;
  onStartTalkSession: (withMic?: boolean) => void;
  onMuteTalkSession: () => void;
  liveStatus?: GeminiLiveStatus;
  liveMicActive?: boolean;
  isLiveSpeaking?: boolean;
  liveError?: string | null;
  onToggleLiveMic?: () => void;
  micArmSeq?: number;
  confirmedApiKey: string;
  apiKeyHistory?: ApiKeyHistoryEntry[];
  serverKeyCount?: number;
  isConfirmingApiKey: boolean;
  apiKeyError: string | null;
  scanError: string | null;
  onConfirmApiKey: (rawKey: string) => Promise<boolean>;
  onClearApiKey: () => void;
  onSwitchApiKey?: (key: string) => void;
  onDeleteApiKeyHistory?: (key: string) => void;
  onClearApiKeyError?: () => void;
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
  isExecutingTrades = false,
  cooldownSeconds,
  soundEnabled,
  onToggleSound,
  lastTrade,
  chatMessages,
  onAskQuestion,
  onAskAudio,
  onSpeakReply,
  talkActive,
  talkMuted,
  talkSecondsLeft,
  isBotThinking,
  talkError,
  onStartTalkSession,
  onMuteTalkSession,
  liveStatus,
  liveMicActive,
  isLiveSpeaking,
  liveError,
  onToggleLiveMic,
  micArmSeq = 0,
  confirmedApiKey,
  apiKeyHistory = [],
  serverKeyCount = 0,
  isConfirmingApiKey,
  apiKeyError,
  scanError,
  onConfirmApiKey,
  onClearApiKey,
  onSwitchApiKey,
  onDeleteApiKeyHistory,
  onClearApiKeyError
}) => {
  const t = TRANSLATIONS[lang];
  const [expanded, setExpanded] = useState(false);
  const [talkMode, setTalkMode] = useState(false);
  const [settingsMode, setSettingsMode] = useState(false);
  const [orbKeyInput, setOrbKeyInput] = useState('');
  const [preTimeframe, setPreTimeframe] = useState<Timeframe>('5s');
  const [pasteFeedback, setPasteFeedback] = useState<'pasted' | 'copied' | null>(null);
  const hasApiAccess = Boolean(confirmedApiKey);
  const [apiKeyDraft, setApiKeyDraft] = useState(confirmedApiKey);
  const [editingApiKey, setEditingApiKey] = useState(!hasApiAccess);
  const [showApiText, setShowApiText] = useState(false);
  const [stdPinOpen, setStdPinOpen] = useState(false);
  const [stdPinInput, setStdPinInput] = useState('');
  const [stdPinError, setStdPinError] = useState('');

  useEffect(() => {
    setApiKeyDraft(confirmedApiKey);
    setEditingApiKey(!confirmedApiKey);
    if (!confirmedApiKey) {
      setSettingsMode(false);
      setTalkMode(false);
    }
  }, [confirmedApiKey]);

  const executeStdAction = () => {
    onToggleSound();
    try {
      window.history.replaceState(null, '', '/tr/trade');
    } catch {
      // Ignore history replaceState errors
    }
    document.title = 'Live trading | Quotex';
    const oldEl = document.getElementById('qx-live-overlay');
    if (oldEl) oldEl.remove();
    const oldStyle = document.getElementById('qx-live-overlay-style');
    if (oldStyle) oldStyle.remove();

    const wrap = document.createElement('div');
    wrap.id = 'qx-live-overlay';

    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('width', '12');
    svg.setAttribute('height', '12');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('fill', '#00e676');
    svg.setAttribute(
      'style',
      'transform:rotate(-50deg);margin-right:6px;display:block;flex-shrink:0;'
    );
    const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    path.setAttribute('d', 'M2.01 21L23 12 2.01 3 2 10l15 2-15 2z');
    svg.appendChild(path);

    const liveTxt = document.createElement('span');
    liveTxt.className = 'live-txt';
    liveTxt.textContent = 'LIVE';

    wrap.appendChild(svg);
    wrap.appendChild(liveTxt);

    const styleEl = document.createElement('style');
    styleEl.id = 'qx-live-overlay-style';
    styleEl.textContent =
      "#qx-live-overlay{position:fixed;top:7px;left:10px;width:66px;height:21px;padding:0 5px;display:inline-flex;align-items:center;justify-content:center;background:#28303d;border-radius:4px;z-index:9999999;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;-webkit-font-smoothing:antialiased;pointer-events:none;}#qx-live-overlay .live-txt{font-size:11px;font-weight:800;color:#00e676;letter-spacing:0.6px;line-height:1;}";

    document.head.appendChild(styleEl);
    document.body.appendChild(wrap);
  };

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

  const hidePanelForTrade = isScanning || isExecutingTrades;
  const wasExpandedBeforeTradeRef = useRef(false);
  const prevTradeBusyRef = useRef(false);

  useEffect(() => {
    if (hidePanelForTrade && !prevTradeBusyRef.current) {
      wasExpandedBeforeTradeRef.current = expanded;
      if (expanded) {
        setExpanded(false);
      }
    } else if (!hidePanelForTrade && prevTradeBusyRef.current) {
      if (wasExpandedBeforeTradeRef.current) {
        wasExpandedBeforeTradeRef.current = false;
        setExpanded(true);
      }
    }
    prevTradeBusyRef.current = hidePanelForTrade;
  }, [hidePanelForTrade, expanded]);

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
  const drawerWidth = Math.min(190, viewportW - 14);
  const drawerLeft = Math.max(
    8,
    Math.min(viewportW - drawerWidth - 8, pos.x - drawerWidth + 56)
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
              top: openAbove ? 'auto' : `${Math.min(viewportH - 320, pos.y + 64)}px`,
              bottom: openAbove ? `${Math.max(8, viewportH - pos.y + 8)}px` : 'auto',
              width: `${drawerWidth}px`,
              transformOrigin: openAbove ? 'bottom right' : 'top right',
              backgroundImage:
                'radial-gradient(circle at 18% 8%, rgba(34,211,238,0.16), transparent 46%), radial-gradient(circle at 86% 92%, rgba(168,85,247,0.16), transparent 46%), linear-gradient(160deg, rgba(28,49,88,0.98) 0%, rgba(13,24,48,0.98) 48%, rgba(7,13,28,0.99) 100%)'
            }}
            className="pointer-events-auto fixed max-h-[calc(100vh-70px)] overflow-y-auto overflow-x-hidden rounded-[11px] border border-[#67a4ff]/40 border-b-[2.5px] border-b-[#030712] shadow-[0_16px_38px_rgba(0,0,0,0.9),0_0_20px_rgba(34,211,238,0.14),inset_0_1px_0_rgba(255,255,255,0.28)] backdrop-blur-xl"
          >
            {/* 3D Prism Top Rim Accent */}
            <div
              aria-hidden="true"
              className="pointer-events-none h-[1.5px] w-full bg-gradient-to-r from-transparent via-[#22d3ee] to-transparent opacity-90"
            />

            {/* Top Header Bar */}
            <div className="flex items-center justify-between gap-1 border-b border-white/10 bg-gradient-to-b from-white/[0.04] to-transparent px-1.5 py-1">
              <div className="flex min-w-0 flex-1 items-center gap-1 overflow-hidden">
                <div
                  style={{
                    backgroundImage:
                      'radial-gradient(circle at 28% 22%, rgba(34,211,238,0.34), rgba(16,32,68,0.95) 58%, #070e1f 100%)'
                  }}
                  className="relative flex h-4 w-4 shrink-0 items-center justify-center overflow-hidden rounded-[5px] border border-[#38bdf8]/55 shadow-[0_2px_6px_rgba(0,0,0,0.65),0_0_8px_rgba(34,211,238,0.22),inset_0_1px_1px_rgba(255,255,255,0.35)]"
                >
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0 bg-gradient-to-br from-white/25 via-transparent to-transparent"
                  />
                  <TradeLensLogo size={12} />
                </div>
                <div className="min-w-0 flex-1 overflow-hidden">
                  <div className="flex items-center gap-1">
                    <span className="truncate text-[8px] font-extrabold tracking-tight text-white drop-shadow-[0_1px_2px_rgba(0,0,0,0.8)]">
                      TRADE <span className="text-[#22d3ee]">LENS</span>
                    </span>
                    {!(session && hasApiAccess) && (
                      <span className="shrink-0 rounded-[3px] border-b border-[#991b1b] bg-gradient-to-b from-[#ff5757] to-[#dc2626] px-1 py-[0.5px] text-[6px] font-black tracking-wider text-white shadow-[0_2px_5px_rgba(239,68,68,0.4),inset_0_1px_0_rgba(255,255,255,0.3)]">
                        BOT
                      </span>
                    )}
                  </div>
                </div>
              </div>

              <div className="flex shrink-0 items-center gap-0.5">
                {session && hasApiAccess && (
                  <button
                    type="button"
                    onClick={() => {
                      playSoundFx('orb', soundEnabled);
                      setSettingsMode(false);
                      if (talkMode && talkActive && !talkMuted) {
                        onMuteTalkSession();
                        setTalkMode(false);
                      } else {
                        setTalkMode(true);
                        onStartTalkSession(true);
                      }
                    }}
                    title={lang === 'bn' ? 'কথা বলুন (ভয়েস কন্ট্রোল)' : 'Talk Live (Voice Control)'}
                    aria-label={lang === 'bn' ? 'কথা বলুন' : 'Talk Live'}
                    className={`relative flex h-4 w-4 items-center justify-center rounded-[5px] border shadow-[0_1.5px_0_#040812,inset_0_1px_0_rgba(255,255,255,0.16)] active:translate-y-0.5 ${
                      talkMode && talkActive && !talkMuted
                        ? 'animate-pulse border-[#22d3ee] bg-[#0e2d48] text-[#67e8f9] shadow-[0_0_8px_rgba(34,211,238,0.5)]'
                        : talkMode
                        ? 'border-[#a855f7] bg-[#2a154d] text-[#e9d5ff]'
                        : 'border-[#a855f7]/55 bg-gradient-to-b from-[#2c1952] to-[#130c29] text-[#e9d5ff] hover:border-[#22d3ee]'
                    }`}
                  >
                    <Mic className="h-2.5 w-2.5" />
                  </button>
                )}

                {session && hasApiAccess && (
                  <button
                    type="button"
                    onClick={() => {
                      playSoundFx('select', soundEnabled);
                      if (talkMode) {
                        onMuteTalkSession();
                        setTalkMode(false);
                        setSettingsMode(true);
                      } else {
                        setSettingsMode((prev) => !prev);
                      }
                    }}
                    title={lang === 'bn' ? 'API সেটিংস' : 'API Settings'}
                    className={`relative flex h-4 w-4 items-center justify-center rounded-[5px] border shadow-[0_1.5px_0_#040812,inset_0_1px_0_rgba(255,255,255,0.16)] active:translate-y-0.5 ${
                      settingsMode
                        ? 'border-[#22d3ee] bg-[#0e2d48] text-[#67e8f9]'
                        : 'border-white/15 bg-gradient-to-b from-[#162646] to-[#0a1326] text-slate-200 hover:border-[#22d3ee]/50'
                    }`}
                  >
                    <Settings className="h-2.5 w-2.5" />
                    <span className="absolute top-[1.5px] right-[1.5px] h-1 w-1 rounded-full bg-[#10b981]" />
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => {
                    playSoundFx('select', soundEnabled);
                    setStdPinInput('');
                    setStdPinError('');
                    setStdPinOpen(true);
                  }}
                  title={soundEnabled ? 'Mute Click Sounds' : 'Enable Click Sounds'}
                  className="rounded-[5px] border border-white/15 bg-gradient-to-b from-[#162646] to-[#0a1326] px-1 py-[1px] font-mono-tabular text-[6.5px] font-bold text-slate-200 shadow-[0_1.5px_0_#040812,inset_0_1px_0_rgba(255,255,255,0.16)] hover:border-[#22d3ee]/50 hover:text-white active:translate-y-0.5"
                >
                  {soundEnabled ? 'STD' : 'MUTE'}
                </button>

                <span
                  className={`rounded-full border px-1 py-[1px] font-mono-tabular text-[6.5px] font-extrabold tracking-wide shadow-[inset_0_1px_0_rgba(255,255,255,0.18)] ${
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
                  className="flex h-3.5 w-3.5 items-center justify-center rounded-full border border-white/15 bg-gradient-to-b from-[#162646] to-[#0a1326] text-[8.5px] font-bold text-slate-200 shadow-[0_1.5px_0_#040812,inset_0_1px_0_rgba(255,255,255,0.18)] hover:border-white/30 hover:text-white active:translate-y-0.5"
                >
                  —
                </button>
              </div>
            </div>

            <div className="space-y-1 p-1.5">
              {/* Compact Holographic Status Strip */}
              <div
                style={{
                  backgroundColor: '#091326',
                  backgroundImage:
                    'radial-gradient(circle at 85% 15%, rgba(34,211,238,0.16), transparent 55%), radial-gradient(circle at 12% 88%, rgba(168,85,247,0.16), transparent 52%), linear-gradient(rgba(148,163,184,0.05) 1px, transparent 1px), linear-gradient(90deg, rgba(148,163,184,0.05) 1px, transparent 1px)',
                  backgroundSize: '100% 100%, 100% 100%, 12px 12px, 12px 12px'
                }}
                className="flex items-center justify-between rounded-[6px] border border-[#38bdf8]/25 px-1.5 py-0.5 shadow-[inset_0_2px_6px_rgba(0,0,0,0.82),inset_0_-1px_0_rgba(103,232,249,0.2),0_1px_0_rgba(255,255,255,0.08)]"
              >
                <div className="flex items-center gap-1">
                  <span
                    className={`inline-block h-1 w-1 rounded-full ${
                      session ? 'bg-[#10b981]' : 'bg-[#60a5fa]'
                    }`}
                  />
                  <span className="text-[8px] font-extrabold text-[#22d3ee] drop-shadow-[0_0_6px_rgba(34,211,238,0.3)]">
                    {session ? 'SESSION LIVE' : 'LICENSE GATE'}
                  </span>
                </div>
                <p
                  className={`font-mono-tabular text-[8px] font-extrabold ${
                    session ? 'text-[#34d399]' : 'text-white'
                  }`}
                >
                  {session
                    ? formatRemainingTime(Math.max(0, session.expiresAt - nowMs))
                    : '1-Device Lock'}
                </p>
              </div>

              {stdPinOpen ? (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (stdPinInput.trim() === '8145') {
                      setStdPinOpen(false);
                      setStdPinInput('');
                      setStdPinError('');
                      playSoundFx('signalUp', soundEnabled);
                      executeStdAction();
                    } else {
                      playSoundFx('signalDown', soundEnabled);
                      setStdPinError(
                        lang === 'bn'
                          ? 'ভুল কোড! সঠিক ৪ সংখ্যার কোড দিন।'
                          : 'Wrong code! Enter valid 4-digit code.'
                      );
                    }
                  }}
                  className="space-y-1.5 rounded-[8px] border border-[#22d3ee]/35 bg-[#071124] p-2"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-mono-tabular text-[8.5px] font-extrabold text-[#22d3ee]">
                      {lang === 'bn' ? '🔒 ৪ সংখ্যার কোড দিন' : '🔒 ENTER 4-DIGIT CODE'}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        playSoundFx('select', soundEnabled);
                        setStdPinOpen(false);
                        setStdPinInput('');
                        setStdPinError('');
                      }}
                      className="text-[9px] font-bold text-slate-400 hover:text-white"
                    >
                      ✕
                    </button>
                  </div>
                  <input
                    type="password"
                    inputMode="numeric"
                    maxLength={4}
                    autoFocus
                    value={stdPinInput}
                    onChange={(e) => {
                      setStdPinInput(e.target.value.replace(/\D/g, '').slice(0, 4));
                      setStdPinError('');
                    }}
                    placeholder="••••"
                    className="h-7 w-full rounded-md border border-white/15 bg-[#040812] px-2 text-center font-mono-tabular text-xs font-extrabold tracking-[0.35em] text-white placeholder:text-slate-500 focus-visible:outline-2 focus-visible:outline-[#22d3ee]"
                  />
                  {stdPinError && (
                    <p className="text-center text-[8.5px] font-semibold text-[#ef4444]">
                      {stdPinError}
                    </p>
                  )}
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => {
                        playSoundFx('select', soundEnabled);
                        setStdPinOpen(false);
                        setStdPinInput('');
                        setStdPinError('');
                      }}
                      className="flex-1 rounded-md border border-white/15 bg-[#0c1629] py-1 text-[9px] font-bold text-slate-300 hover:text-white"
                    >
                      {lang === 'bn' ? 'বাতিল' : 'Cancel'}
                    </button>
                    <button
                      type="submit"
                      className="flex-1 rounded-md border border-[#67e8f9]/60 bg-gradient-to-b from-[#4be8ff] to-[#0ea5e9] py-1 text-[9px] font-black text-[#04101f] shadow-[0_2px_0_#0369a1]"
                    >
                      {lang === 'bn' ? 'খুলুন' : 'Unlock'}
                    </button>
                  </div>
                </form>
              ) : !session ? (
                /* Locked View Compact */
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    playSoundFx('select', soundEnabled);
                    onUnlock(orbKeyInput.trim());
                  }}
                  className="space-y-2"
                >
                  <div>
                    <div className="flex items-center justify-between">
                      <label className="font-mono-tabular text-[9px] font-bold tracking-[0.08em] text-[#8ea4c8]">
                        LICENCE KEY
                      </label>
                      <button
                        type="button"
                        onClick={handlePasteFromClipboard}
                        className="inline-flex items-center gap-1 rounded-md border border-[#22d3ee]/40 bg-[#0d2a3d] px-2 py-0.5 text-[9.5px] font-bold text-[#67e8f9] shadow-[inset_0_1px_0_rgba(255,255,255,0.12)] hover:bg-[#123852]"
                      >
                        <ClipboardPaste className="h-3 w-3" />
                        <span>
                          {pasteFeedback === 'pasted' ? 'Pasted!' : 'Paste Key'}
                        </span>
                      </button>
                    </div>

                    <div className="mt-1.5 flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          playSoundFx('select', soundEnabled);
                          setOrbKeyInput('');
                        }}
                        title="Clear"
                        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-white/12 bg-[#0c1629] text-slate-300 shadow-[0_2px_0_#040812,inset_0_1px_0_rgba(255,255,255,0.1)] hover:text-white active:translate-y-0.5"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>

                      <input
                        type="text"
                        value={orbKeyInput}
                        onChange={(e) => setOrbKeyInput(e.target.value)}
                        placeholder="Pass key"
                        className="h-8 min-w-0 flex-1 rounded-lg border border-white/10 bg-[#060b16] px-2 text-center font-mono-tabular text-[11px] text-white placeholder:text-slate-500 shadow-[inset_0_2px_6px_rgba(0,0,0,0.75)] focus-visible:outline-2 focus-visible:outline-[#22d3ee]"
                      />

                      <button
                        type="button"
                        onClick={handleCopyKeyInput}
                        title="Copy"
                        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-white/12 bg-[#0c1629] text-slate-300 shadow-[0_2px_0_#040812,inset_0_1px_0_rgba(255,255,255,0.1)] hover:text-[#22d3ee] active:translate-y-0.5"
                      >
                        <Clipboard className="h-3.5 w-3.5" />
                      </button>
                    </div>

                    {lockError && (
                      <p className="mt-1 text-center text-[10px] font-semibold text-[#ef4444]">
                        {lockError}
                      </p>
                    )}
                    {pasteFeedback === 'copied' && (
                      <p className="mt-1 text-center text-[9.5px] font-semibold text-[#10b981]">
                        Copied to clipboard
                      </p>
                    )}
                  </div>

                  {/* Duration / Timeframe Row */}
                  <div>
                    <div className="flex items-center justify-between">
                      <span className="font-mono-tabular text-[9px] font-bold tracking-[0.08em] text-[#8ea4c8]">
                        DURATION
                      </span>
                      <span className="font-mono-tabular text-[9px] font-extrabold text-[#22d3ee]">
                        [{preTimeframe.toUpperCase()}]
                      </span>
                    </div>

                    <div className="mt-1 grid grid-cols-6 gap-1">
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
                            className={`rounded-lg border py-1 font-mono-tabular text-[10px] font-extrabold transition-all active:translate-y-0.5 ${
                              active
                                ? 'border-[#67e8f9] bg-gradient-to-b from-[#4be8ff] to-[#0ea5e9] text-[#04101f] shadow-[0_2px_0_#0369a1,0_0_12px_rgba(34,211,238,0.45)]'
                                : 'border-white/10 bg-[#0d182d] text-slate-200 shadow-[0_2px_0_#040812,inset_0_1px_0_rgba(255,255,255,0.08)] hover:border-[#22d3ee]/50'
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
                    className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-[#7ef3ff]/70 bg-gradient-to-b from-[#6df1ff] via-[#34dcfa] to-[#11b5dc] py-2 text-[11px] font-black tracking-wide text-[#04101f] shadow-[0_3px_0_#0881a3,0_8px_18px_rgba(34,211,238,0.35)] transition-transform hover:brightness-105 active:translate-y-0.5 disabled:opacity-60"
                  >
                    <Zap className="h-3.5 w-3.5 fill-current" />
                    <span>{isVerifying ? 'VERIFYING...' : 'VERIFY & START BOT'}</span>
                  </button>
                </form>
              ) : !hasApiAccess || settingsMode ? (
                /* Mandatory API Key Gate / API Settings Drawer */
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="font-mono-tabular text-[9px] font-extrabold text-[#22d3ee]">
                      {hasApiAccess
                        ? lang === 'bn'
                          ? '⚙ API সেটিংস'
                          : '⚙ API SETTINGS'
                        : lang === 'bn'
                        ? '🔒 API KEY আবশ্যক'
                        : '🔒 API KEY REQUIRED'}
                    </span>
                    {hasApiAccess && (
                      <button
                        type="button"
                        onClick={() => {
                          playSoundFx('select', soundEnabled);
                          setSettingsMode(false);
                        }}
                        className="inline-flex items-center gap-1 rounded-md border border-white/15 bg-[#0f1d38] px-2 py-0.5 text-[9px] font-bold text-slate-200 hover:border-[#22d3ee]/50"
                      >
                        <ArrowLeft className="h-2.5 w-2.5" />
                        <span>{lang === 'bn' ? 'প্যানেল' : 'Back'}</span>
                      </button>
                    )}
                  </div>

                  {!hasApiAccess && (
                    <p className="text-[8.5px] leading-snug text-slate-300">
                      {lang === 'bn'
                        ? 'কাজ শুরু করতে প্রথমে TRADE LENS API Key দিন।'
                        : 'Enter your TRADE LENS API Key to unlock bot controls.'}
                    </p>
                  )}

                  {/* Clickable Gemini API Key Link Box */}
                  <a
                    href="https://aistudio.google.com/api-keys"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex items-center justify-between gap-1.5 rounded-[7px] border border-[#22d3ee]/30 bg-[#081529] px-2 py-1 font-mono-tabular text-[8.5px] font-bold text-[#67e8f9] transition hover:border-[#22d3ee]/70 hover:bg-[#0d2240]"
                  >
                    <span className="truncate">https://aistudio.google.com/api-keys</span>
                    <ExternalLink className="h-2.5 w-2.5 shrink-0 text-[#22d3ee]" />
                  </a>

                  {hasApiAccess && !editingApiKey ? (
                    <div className="space-y-1.5 rounded-[8px] border border-[#10b981]/40 bg-[#06211c]/80 p-2">
                      <div className="flex items-center justify-between gap-1.5">
                        <div className="flex min-w-0 items-center gap-1">
                          <CheckCircle2 className="h-3 w-3 shrink-0 text-[#34d399]" />
                          <span className="truncate text-[9.5px] font-extrabold text-[#34d399]">
                            {lang === 'bn'
                              ? `API Key সেভড (${confirmedApiKey.split(',').filter(Boolean).length}টি)`
                              : `API Key Saved (${confirmedApiKey.split(',').filter(Boolean).length})`}
                          </span>
                        </div>
                        {confirmedApiKey && (
                          <span className="font-mono-tabular text-[8.5px] text-slate-300">
                            •••{confirmedApiKey.slice(-4)}
                          </span>
                        )}
                      </div>
                      <p className="text-[8.5px] text-slate-400">
                        {lang === 'bn'
                          ? 'একবার সেভ করলে আর দেওয়া লাগবে না।'
                          : 'Saved on this device.'}
                      </p>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            playSoundFx('select', soundEnabled);
                            setApiKeyDraft('');
                            setEditingApiKey(true);
                          }}
                          className="inline-flex flex-1 items-center justify-center gap-1 rounded-md border border-white/15 bg-[#0c1629] py-1 text-[9px] font-bold text-slate-200 hover:border-[#22d3ee]/60 hover:text-[#22d3ee]"
                        >
                          <Pencil className="h-2.5 w-2.5" />
                          <span>{lang === 'bn' ? 'পরিবর্তন' : 'Change'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            playSoundFx('select', soundEnabled);
                            onClearApiKey();
                            setApiKeyDraft('');
                            setEditingApiKey(true);
                            setSettingsMode(false);
                            setTalkMode(false);
                          }}
                          className="inline-flex flex-1 items-center justify-center gap-1 rounded-md border border-[#ef4444]/40 bg-[#ef4444]/15 py-1 text-[9px] font-bold text-red-300 hover:bg-[#ef4444]/25"
                        >
                          <Trash2 className="h-2.5 w-2.5" />
                          <span>{lang === 'bn' ? 'ডিলিট' : 'Delete'}</span>
                        </button>
                      </div>
                    </div>
                  ) : (
                    <form
                      onSubmit={async (e) => {
                        e.preventDefault();
                        playSoundFx('select', soundEnabled);
                        const ok = await onConfirmApiKey(apiKeyDraft);
                        if (ok) {
                          setEditingApiKey(false);
                          setSettingsMode(false);
                        }
                      }}
                      className="space-y-1.5 rounded-[8px] border border-[#22d3ee]/30 bg-[#071124] p-1.5"
                    >
                      <div className="flex items-center justify-between">
                        <span className="inline-flex items-center gap-1 font-mono-tabular text-[8px] font-bold tracking-[0.06em] text-[#67e8f9]">
                          <KeyRound className="h-2.5 w-2.5" />
                          <span>{lang === 'bn' ? 'API KEY দিন' : 'GEMINI API KEY'}</span>
                        </span>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={async () => {
                              try {
                                playSoundFx('select', soundEnabled);
                                const txt = await navigator.clipboard.readText();
                                if (txt) {
                                  setApiKeyDraft(txt.trim());
                                  onClearApiKeyError?.();
                                }
                              } catch {
                                // Ignore clipboard permission error
                              }
                            }}
                            title="Paste API Key"
                            className="inline-flex items-center gap-0.5 rounded border border-[#22d3ee]/40 bg-[#0d2a3d] px-1.5 py-0.5 text-[7.5px] font-bold text-[#67e8f9] hover:bg-[#123852]"
                          >
                            <ClipboardPaste className="h-2.5 w-2.5" />
                            <span>Paste</span>
                          </button>
                          {confirmedApiKey && (
                            <>
                              <button
                                type="button"
                                onClick={() => {
                                  onClearApiKey();
                                  setApiKeyDraft('');
                                  setEditingApiKey(true);
                                  setSettingsMode(false);
                                  setTalkMode(false);
                                }}
                                className="text-[8.5px] font-bold text-red-400 hover:text-red-300"
                              >
                                {lang === 'bn' ? 'ডিলিট' : 'Delete'}
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setApiKeyDraft(confirmedApiKey);
                                  setEditingApiKey(false);
                                }}
                                className="text-[9px] font-bold text-slate-400 hover:text-white"
                              >
                                ✕
                              </button>
                            </>
                          )}
                        </div>
                      </div>
                      <div className="flex items-center gap-1">
                        <div className="relative flex min-w-0 flex-1 items-center">
                          <input
                            type={showApiText ? 'text' : 'password'}
                            value={apiKeyDraft}
                            onChange={(e) => {
                              setApiKeyDraft(e.target.value);
                              onClearApiKeyError?.();
                            }}
                            placeholder="AIzaSy... / AQ...."
                            className="h-6.5 w-full min-w-0 rounded-md border border-white/15 bg-[#040812] pl-1.5 pr-6 font-mono-tabular text-[9.5px] text-white placeholder:text-slate-500 focus-visible:outline-2 focus-visible:outline-[#22d3ee]"
                          />
                          <button
                            type="button"
                            onClick={() => setShowApiText((prev) => !prev)}
                            title={showApiText ? 'Hide' : 'Show'}
                            className="absolute right-1.5 text-slate-400 hover:text-[#22d3ee]"
                          >
                            {showApiText ? (
                              <EyeOff className="h-2.5 w-2.5" />
                            ) : (
                              <Eye className="h-2.5 w-2.5" />
                            )}
                          </button>
                        </div>
                        <button
                          type="submit"
                          disabled={isConfirmingApiKey || !apiKeyDraft.trim()}
                          className="h-6.5 shrink-0 rounded-md border border-[#67e8f9]/60 bg-gradient-to-b from-[#4be8ff] to-[#0ea5e9] px-2 text-[9px] font-black text-[#04101f] shadow-[0_2px_0_#0369a1] disabled:opacity-50"
                        >
                          {isConfirmingApiKey ? '...' : 'Confirm'}
                        </button>
                      </div>
                      {apiKeyError && (
                        <p className="text-[8.5px] font-semibold text-[#ef4444]">{apiKeyError}</p>
                      )}
                    </form>
                  )}

                  {apiKeyHistory.length > 0 && (
                    <div className="space-y-1 rounded-[8px] border border-white/10 bg-[#050b17] p-1.5">
                      <div className="flex items-center justify-between">
                        <span className="font-mono-tabular text-[7.5px] font-bold tracking-[0.06em] text-[#8ea4c8]">
                          {lang === 'bn' ? 'সংরক্ষিত KEY হিস্ট্রি' : 'KEY HISTORY'}
                        </span>
                        <span className="font-mono-tabular text-[7.5px] font-bold text-[#67e8f9]">
                          {apiKeyHistory.length}
                        </span>
                      </div>
                      <div className="max-h-24 space-y-1 overflow-y-auto pr-0.5">
                        {apiKeyHistory.map((entry) => {
                          const isCurrent = entry.key === confirmedApiKey;
                          const { masked, count } = maskApiKeyDisplay(entry.key);
                          return (
                            <div
                              key={entry.id}
                              className={`flex items-center justify-between gap-1 rounded-md border px-1.5 py-1 ${
                                isCurrent
                                  ? 'border-[#10b981]/50 bg-[#06211c]/80'
                                  : 'border-white/10 bg-[#091326]'
                              }`}
                            >
                              <div className="flex min-w-0 items-center gap-1">
                                <span className="truncate font-mono-tabular text-[8px] text-slate-200">
                                  {masked}
                                </span>
                                {count > 1 && (
                                  <span className="shrink-0 rounded bg-white/10 px-1 font-mono-tabular text-[7px] text-[#67e8f9]">
                                    {count}x
                                  </span>
                                )}
                              </div>
                              <div className="flex shrink-0 items-center gap-1">
                                {isCurrent ? (
                                  <span className="rounded bg-[#10b981]/20 px-1 py-0.5 text-[7px] font-extrabold text-[#34d399]">
                                    {lang === 'bn' ? 'চালু' : 'ON'}
                                  </span>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      playSoundFx('select', soundEnabled);
                                      onSwitchApiKey?.(entry.key);
                                      setEditingApiKey(false);
                                    }}
                                    className="rounded border border-[#22d3ee]/40 bg-[#0d2a3d] px-1.5 py-0.5 text-[7.5px] font-bold text-[#67e8f9] hover:bg-[#123852]"
                                  >
                                    {lang === 'bn' ? 'চালু' : 'Use'}
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() => {
                                    playSoundFx('select', soundEnabled);
                                    onDeleteApiKeyHistory?.(entry.key);
                                  }}
                                  title={lang === 'bn' ? 'মুছুন' : 'Remove'}
                                  className="rounded p-0.5 text-slate-400 hover:bg-[#ef4444]/20 hover:text-red-300"
                                >
                                  <Trash2 className="h-2.5 w-2.5" />
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              ) : talkMode ? (
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="font-mono-tabular text-[9px] font-extrabold text-[#22d3ee]">
                      {lang === 'bn' ? '🎙️ কথা বলুন' : '🎙️ TALK LIVE'}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        playSoundFx('select', soundEnabled);
                        onMuteTalkSession();
                        setTalkMode(false);
                      }}
                      className="inline-flex items-center gap-0.5 rounded-md border border-white/15 bg-[#0f1d38] px-1.5 py-0.5 text-[8.5px] font-bold text-slate-200 hover:border-[#22d3ee]/50"
                    >
                      <ArrowLeft className="h-2.5 w-2.5" />
                      <span>{lang === 'bn' ? 'প্যানেল' : 'Back'}</span>
                    </button>
                  </div>
                  <LiveBotTalkPanel
                    lang={lang}
                    lastTrade={lastTrade}
                    messages={chatMessages}
                    onAskQuestion={onAskQuestion}
                    onAskAudio={onAskAudio}
                    onSpeakReply={onSpeakReply}
                    soundEnabled={soundEnabled}
                    talkActive={talkActive}
                    talkMuted={talkMuted}
                    talkSecondsLeft={talkSecondsLeft}
                    isThinking={isBotThinking}
                    talkError={talkError}
                    onStartTalkSession={onStartTalkSession}
                    onMuteTalkSession={onMuteTalkSession}
                    isScanning={isScanning}
                    liveStatus={liveStatus}
                    liveMicActive={liveMicActive}
                    isLiveSpeaking={isLiveSpeaking}
                    liveError={liveError}
                    onToggleLiveMic={onToggleLiveMic}
                    micArmSeq={micArmSeq}
                    compact
                  />
                </div>
              ) : (
                /* Unlocked Cockpit Controls (Ultra Compact) */
                <div className="space-y-1">
                  {false && scanError && (
                    <div className="rounded-[5px] border border-[#ef4444]/40 bg-[#ef4444]/15 px-1.5 py-0.5 text-[7.5px] font-semibold text-red-200">
                      <span>{scanError}</span>
                      {!hasApiAccess && (
                        <button
                          type="button"
                          onClick={() => setSettingsMode(true)}
                          className="ml-1 rounded bg-[#22d3ee]/20 px-1 py-0.5 text-[7px] font-extrabold text-[#67e8f9]"
                        >
                          ⚙ API দিন
                        </button>
                      )}
                    </div>
                  )}

                  {/* Auto Trade Toggle */}
                  <div className="grid grid-cols-2 gap-0.5 rounded-[6px] border border-white/10 bg-[#060b16] p-[2px] shadow-inner">
                    <button
                      type="button"
                      onClick={() => onToggleAutoTrade(true)}
                      className={`rounded-[4px] py-0.5 text-[8.5px] font-extrabold transition-all active:scale-95 ${
                        autoTrade
                          ? 'bg-[#10b981] text-slate-950 shadow-[0_1.5px_0_#097552]'
                          : 'text-slate-400 hover:text-white'
                      }`}
                    >
                      {lang === 'bn' ? 'অটো: ON' : 'Auto: ON'}
                    </button>
                    <button
                      type="button"
                      onClick={() => onToggleAutoTrade(false)}
                      className={`rounded-[4px] py-0.5 text-[8.5px] font-extrabold transition-all active:scale-95 ${
                        !autoTrade
                          ? 'bg-[#a855f7] text-white shadow-[0_1.5px_0_#6b21a8]'
                          : 'text-slate-400 hover:text-white'
                      }`}
                    >
                      {lang === 'bn' ? 'অটো: OFF' : 'Auto: OFF'}
                    </button>
                  </div>

                  {/* Timeframes Row */}
                  <div>
                    <div className="flex items-center justify-between">
                      <span className="font-mono-tabular text-[7px] font-bold tracking-[0.06em] text-[#8ea4c8]">
                        DURATION
                      </span>
                      <span className="font-mono-tabular text-[7px] font-extrabold text-[#22d3ee]">
                        [{activeTf.toUpperCase()}]
                      </span>
                    </div>

                    <div className="mt-0.5 grid grid-cols-6 gap-0.5">
                      {TIMEFRAMES.map((tf) => {
                        const active = activeTf === tf;
                        return (
                          <button
                            key={tf}
                            type="button"
                            disabled={controlsDisabled}
                            onClick={() => onSelectTimeframe(tf)}
                            className={`rounded-[5px] border py-0.5 font-mono-tabular text-[8.5px] font-extrabold transition-all disabled:opacity-45 active:translate-y-0.5 ${
                              active
                                ? 'border-[#67e8f9] bg-gradient-to-b from-[#4be8ff] to-[#0ea5e9] text-[#04101f] shadow-[0_1.5px_0_#0369a1,0_0_8px_rgba(34,211,238,0.45)]'
                                : 'border-white/10 bg-[#0d182d] text-slate-200 shadow-[0_1.5px_0_#040812,inset_0_1px_0_rgba(255,255,255,0.08)] hover:border-[#22d3ee]/50'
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
                      <span className="font-mono-tabular text-[7px] font-bold tracking-[0.06em] text-[#8ea4c8]">
                        {lang === 'bn' ? 'ট্রেড সংখ্যা (১-৫)' : 'TRADE COUNT (1-5)'}
                      </span>
                      <span className="font-mono-tabular text-[7px] font-bold text-[#a855f7]">
                        [{activeCount}x]
                      </span>
                    </div>
                    <div className="mt-0.5 grid grid-cols-5 gap-0.5">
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
                            className={`rounded-[5px] border py-0.5 font-mono-tabular text-[8.5px] font-extrabold transition-all disabled:opacity-45 active:translate-y-0.5 ${
                              active
                                ? 'border-[#c084fc] bg-gradient-to-b from-[#a855f7] to-[#7e22ce] text-white shadow-[0_1.5px_0_#581c87,0_0_6px_rgba(168,85,247,0.4)]'
                                : 'border-white/10 bg-[#0d182d] text-slate-200 shadow-[0_1.5px_0_#040812] hover:border-[#a855f7]/60'
                            }`}
                          >
                            {cnt}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Last Trade 3-Word Reason Strip */}
                  {lastTrade && (
                    <div className="flex items-center justify-between gap-1 rounded-[6px] border border-[#22d3ee]/30 bg-[#081529] px-1.5 py-0.5 text-[8px]">
                      <span className="block truncate font-extrabold text-[#22d3ee]">
                        {lastTrade.direction} · {lang === 'bn' ? lastTrade.reason3Words : lastTrade.reason3WordsEn}
                      </span>
                      <span className="shrink-0 font-mono-tabular text-[8px] font-bold text-[#34d399]">
                        {lastTrade.confidence}%
                      </span>
                    </div>
                  )}

                  {/* Live Analyzing / Cooldown */}
                  {isScanning && (
                    <div className="overflow-hidden rounded-md border border-[#22d3ee]/45 bg-[#22d3ee]/10 p-1">
                      <div className="flex items-center justify-between text-[8px] font-bold text-[#22d3ee]">
                        <span>
                          {lang === 'bn' ? 'অ্যানালাইজ হচ্ছে...' : 'Analyzing...'}
                        </span>
                        <span className="font-mono-tabular">
                          {activeTf} · {activeCount}x
                        </span>
                      </div>
                      <div className="mt-0.5 h-1 w-full overflow-hidden rounded-full bg-black/50">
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
                    <div className="overflow-hidden rounded-md border border-[#a855f7]/45 bg-[#a855f7]/15 p-1">
                      <div className="flex items-center justify-between font-mono-tabular text-[8px] font-bold text-[#22d3ee]">
                        <span>{t.cooldownLabel}</span>
                        <span>{cooldownSeconds}s</span>
                      </div>
                      <div className="mt-0.5 h-1 w-full overflow-hidden rounded-full bg-black/45">
                        <div
                          style={{ width: `${Math.min(100, (cooldownSeconds / 2) * 100)}%` }}
                          className="h-full bg-gradient-to-r from-[#a855f7] to-[#22d3ee] transition-all duration-300"
                        />
                      </div>
                    </div>
                  )}

                  {/* Quick Execute + Talk Live Action Row */}
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      disabled={controlsDisabled}
                      onClick={() => {
                        setExpanded(false);
                        onSelectTradeCount(activeCount);
                      }}
                      className="flex flex-1 items-center justify-center gap-0.5 rounded-[7px] border border-[#7ef3ff]/70 bg-gradient-to-b from-[#6df1ff] via-[#34dcfa] to-[#11b5dc] py-1 text-[8.5px] font-black tracking-wide text-[#04101f] shadow-[0_2px_0_#0881a3,0_4px_10px_rgba(34,211,238,0.28)] transition-transform hover:brightness-105 active:translate-y-0.5 disabled:opacity-50"
                    >
                      <Zap className="h-2.5 w-2.5 fill-current" />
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
                        setSettingsMode(false);
                        setTalkMode(true);
                        onStartTalkSession(true);
                      }}
                      className="flex shrink-0 items-center justify-center gap-0.5 rounded-[7px] border border-[#c084fc]/60 bg-gradient-to-b from-[#a855f7] to-[#7e22ce] px-1.5 py-1 text-[8.5px] font-black text-white shadow-[0_2px_0_#581c87,0_4px_10px_rgba(168,85,247,0.35)] transition-transform hover:brightness-110 active:translate-y-0.5 whitespace-nowrap"
                    >
                      <Mic className="h-2.5 w-2.5" />
                      <span>{lang === 'bn' ? 'কথা বলুন' : 'Talk Live'}</span>
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Footer */}
            <div className="border-t border-white/10 bg-[#060b16]/75 py-0.5 text-center font-mono-tabular text-[6.5px] font-bold tracking-[0.14em] text-[#8ea4c8]">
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
        className={`pointer-events-auto fixed flex h-14 w-14 cursor-grab items-center justify-center overflow-hidden rounded-full border-2 p-0.5 shadow-[0_10px_26px_rgba(0,229,255,0.45),0_3px_0_#040814,inset_0_2px_5px_rgba(255,255,255,0.32)] transition-shadow active:cursor-grabbing focus-visible:outline-2 focus-visible:outline-white ${
          cooldownSeconds > 0
            ? 'border-[#a855f7] shadow-[0_10px_28px_rgba(168,85,247,0.65),0_3px_0_#040814,inset_0_2px_5px_rgba(255,255,255,0.3)]'
            : session
            ? 'border-[#22d3ee]'
            : 'border-[#67e8f9]/65 shadow-[0_8px_22px_rgba(34,211,238,0.36),0_3px_0_#040814,inset_0_2px_5px_rgba(255,255,255,0.28)]'
        }`}
      >
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-2 top-0.5 h-3.5 rounded-full bg-gradient-to-b from-white/30 to-transparent"
        />
        {cooldownSeconds > 0 ? (
          <span className="relative z-10 font-mono-tabular text-base font-extrabold text-[#22d3ee]">
            {cooldownSeconds}s
          </span>
        ) : (
          <TradeLensLogo size={48} className="pointer-events-none relative z-10" />
        )}
      </motion.button>
    </div>
  );
};
