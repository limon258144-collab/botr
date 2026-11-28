import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Clipboard,
  ClipboardPaste,
  Volume2,
  VolumeX,
  X,
  Zap
} from 'lucide-react';
import { ActiveSession, Language, Timeframe, TradeCount } from '../types/trading';
import { TRANSLATIONS } from '../utils/i18n';
import { formatRemainingTime } from '../utils/passkeyStorage';
import { playSoundFx } from '../utils/soundFx';
import { TIMEFRAMES, TRADE_COUNTS } from './BotControlPanel';
import { TradeLensLogo } from './TradeLensLogo';

interface DraggableFloatingOrbProps {
  lang: Language;
  nowMs: number;
  session: ActiveSession | null;
  onUnlock: (key: string) => void;
  lockError: string | null;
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
}

export const DraggableFloatingOrb: React.FC<DraggableFloatingOrbProps> = ({
  lang,
  nowMs,
  session,
  onUnlock,
  lockError,
  selectedTimeframe,
  onSelectTimeframe,
  selectedTradeCount,
  onSelectTradeCount,
  autoTrade,
  onToggleAutoTrade,
  isScanning,
  cooldownSeconds,
  soundEnabled,
  onToggleSound
}) => {
  const t = TRANSLATIONS[lang];
  const [expanded, setExpanded] = useState(false);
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
  }, [session, selectedTimeframe, preTimeframe, onSelectTimeframe]);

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
              transformOrigin: openAbove ? 'bottom right' : 'top right'
            }}
            className="pointer-events-auto fixed overflow-hidden rounded-[22px] border border-[#5f89c4]/35 bg-gradient-to-b from-[#162744]/98 via-[#0d172c]/98 to-[#070d1a]/98 shadow-[0_28px_70px_rgba(0,0,0,0.9),inset_0_1px_0_rgba(255,255,255,0.2)] backdrop-blur-xl"
          >
            {/* Top Header Bar */}
            <div className="flex items-center justify-between gap-2 border-b border-white/10 px-4 py-3.5">
              <div className="flex min-w-0 items-center gap-2.5">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-[#22d3ee]/40 bg-[#070d1a] shadow-[0_4px_12px_rgba(0,0,0,0.6),inset_0_1px_0_rgba(255,255,255,0.12)]">
                  <TradeLensLogo size={34} />
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span className="truncate text-sm font-extrabold tracking-tight text-white">
                      TRADE <span className="text-[#22d3ee]">LENS</span>
                    </span>
                    <span className="shrink-0 rounded-md bg-gradient-to-b from-[#ff4d4d] to-[#dc2626] px-1.5 py-0.5 text-[9px] font-black tracking-wider text-white shadow-[0_2px_8px_rgba(239,68,68,0.5)]">
                      BOT
                    </span>
                  </div>
                  <p className="truncate font-mono-tabular text-[9px] font-semibold tracking-[0.14em] text-[#7c93b5]">
                    TRADELENS ENGINE
                  </p>
                </div>
              </div>

              <div className="flex shrink-0 items-center gap-1.5">
                <button
                  type="button"
                  onClick={onToggleSound}
                  title={soundEnabled ? 'Mute Click Sounds' : 'Enable Click Sounds'}
                  className="rounded-lg border border-white/12 bg-[#0b1324] px-2 py-1 font-mono-tabular text-[10px] font-bold text-slate-300 shadow-[inset_0_1px_0_rgba(255,255,255,0.08)] hover:border-[#22d3ee]/50 hover:text-white"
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
                  className={`rounded-full border px-2.5 py-1 font-mono-tabular text-[10px] font-extrabold tracking-wider ${
                    session
                      ? 'border-[#10b981]/55 bg-[#10b981]/15 text-[#10b981]'
                      : 'border-[#f59e0b]/55 bg-[#b45309]/25 text-[#fbbf24]'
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
                  className="flex h-7 w-7 items-center justify-center rounded-full border border-white/12 bg-[#0b1324] text-sm font-bold text-slate-300 shadow-[inset_0_1px_0_rgba(255,255,255,0.1)] hover:border-white/30 hover:text-white"
                >
                  —
                </button>
              </div>
            </div>

            <div className="space-y-3.5 p-4">
              {/* Recessed Bot Engine / License Gate Status Box */}
              <div className="flex items-center justify-between rounded-2xl border border-white/10 bg-[#070d1a]/80 px-3.5 py-3 shadow-[inset_0_2px_8px_rgba(0,0,0,0.65)]">
                <div>
                  <p className="font-mono-tabular text-[9px] font-bold tracking-[0.12em] text-[#7c93b5]">
                    BOT ENGINE
                  </p>
                  <p className="mt-0.5 text-sm font-extrabold text-[#22d3ee]">TRADE LENS</p>
                </div>
                <div className="text-right">
                  <p className="flex items-center justify-end gap-1.5 font-mono-tabular text-[9px] font-bold tracking-[0.12em] text-[#7c93b5]">
                    <span
                      className={`inline-block h-1.5 w-1.5 rounded-full ${
                        session ? 'bg-[#10b981]' : 'bg-[#60a5fa]'
                      }`}
                    />
                    {session ? 'SESSION LIVE' : 'LICENSE GATE'}
                  </p>
                  <p
                    className={`mt-0.5 font-mono-tabular text-xs font-extrabold ${
                      session ? 'text-[#10b981]' : 'text-white'
                    }`}
                  >
                    {session
                      ? formatRemainingTime(Math.max(0, session.expiresAt - nowMs))
                      : 'Auth Required'}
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
                    className="flex w-full items-center justify-center gap-2 rounded-2xl border border-[#7ef3ff]/70 bg-gradient-to-b from-[#6df1ff] via-[#34dcfa] to-[#11b5dc] py-3 text-sm font-black tracking-wide text-[#04101f] shadow-[0_4px_0_#0881a3,0_10px_28px_rgba(34,211,238,0.4)] transition-transform hover:brightness-105 active:translate-y-0.5"
                  >
                    <Zap className="h-4 w-4 fill-current" />
                    <span>VERIFY &amp; START BOT</span>
                  </button>
                </form>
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
                            onClick={() => onSelectTradeCount(cnt)}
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

                  {/* Quick Execute Giant Cyan CTA */}
                  <button
                    type="button"
                    disabled={controlsDisabled}
                    onClick={() => onSelectTradeCount(activeCount)}
                    className="flex w-full items-center justify-center gap-2 rounded-2xl border border-[#7ef3ff]/70 bg-gradient-to-b from-[#6df1ff] via-[#34dcfa] to-[#11b5dc] py-3 text-sm font-black tracking-wide text-[#04101f] shadow-[0_4px_0_#0881a3,0_10px_28px_rgba(34,211,238,0.4)] transition-transform hover:brightness-105 active:translate-y-0.5 disabled:opacity-50"
                  >
                    <Zap className="h-4 w-4 fill-current" />
                    <span>
                      {isScanning
                        ? 'SCANNING MARKET...'
                        : cooldownSeconds > 0
                        ? `WAIT ${cooldownSeconds}S COOLDOWN`
                        : `SCAN & TRADE (${activeTf.toUpperCase()} · ${activeCount}X)`}
                    </span>
                  </button>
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

      {/* Draggable Circular Logo Orb */}
      <motion.button
        type="button"
        whileHover={{ scale: 1.07 }}
        whileTap={{ scale: 0.94 }}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        style={{
          left: `${pos.x}px`,
          top: `${pos.y}px`,
          touchAction: 'none'
        }}
        title={expanded ? t.orbMinimizeTip : t.orbExpandTip}
        aria-label={expanded ? t.orbMinimizeTip : t.orbExpandTip}
        className={`pointer-events-auto fixed flex h-16 w-16 cursor-grab items-center justify-center overflow-hidden rounded-full border-2 bg-gradient-to-b from-[#111c36] to-[#04070f] p-0.5 shadow-[0_8px_28px_rgba(0,229,255,0.45),inset_0_2px_4px_rgba(255,255,255,0.2)] transition-shadow active:cursor-grabbing focus-visible:outline-2 focus-visible:outline-white ${
          cooldownSeconds > 0
            ? 'border-[#a855f7] shadow-[0_8px_30px_rgba(168,85,247,0.6),inset_0_2px_4px_rgba(255,255,255,0.2)]'
            : session
            ? 'border-[#22d3ee]'
            : 'border-slate-500 shadow-[0_6px_18px_rgba(100,116,139,0.35)]'
        }`}
      >
        {cooldownSeconds > 0 ? (
          <span className="font-mono-tabular text-xl font-extrabold text-[#22d3ee]">
            {cooldownSeconds}s
          </span>
        ) : (
          <TradeLensLogo size={56} className="pointer-events-none" />
        )}
      </motion.button>
    </div>
  );
};
