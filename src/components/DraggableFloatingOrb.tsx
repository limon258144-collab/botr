import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Lock, Minimize2, Move, Volume2, VolumeX, Zap } from 'lucide-react';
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

  const viewportW = typeof window !== 'undefined' ? window.innerWidth : 1280;
  const viewportH = typeof window !== 'undefined' ? window.innerHeight : 720;
  const drawerWidth = 330;
  const drawerLeft = Math.max(
    12,
    Math.min(viewportW - drawerWidth - 12, pos.x - drawerWidth + 64)
  );
  const openAbove = pos.y > viewportH / 2;
  const controlsDisabled = isScanning || cooldownSeconds > 0;

  return (
    <div className="perspective-1000 pointer-events-none fixed inset-0 z-40">
      {/* Sculpted 3D Floating Cockpit HUD Drawer */}
      <AnimatePresence>
        {expanded && (
          <motion.div
            key="orb-drawer"
            initial={{
              opacity: 0,
              scale: 0.85,
              rotateX: openAbove ? 15 : -15,
              y: openAbove ? 20 : -20
            }}
            animate={{ opacity: 1, scale: 1, rotateX: 0, y: 0 }}
            exit={{
              opacity: 0,
              scale: 0.88,
              rotateX: openAbove ? 10 : -10,
              y: openAbove ? 14 : -14
            }}
            transition={{ type: 'spring', stiffness: 340, damping: 24 }}
            style={{
              left: `${drawerLeft}px`,
              top: openAbove ? 'auto' : `${Math.min(viewportH - 430, pos.y + 74)}px`,
              bottom: openAbove ? `${Math.max(12, viewportH - pos.y + 12)}px` : 'auto',
              width: `${drawerWidth}px`,
              transformOrigin: openAbove ? 'bottom right' : 'top right'
            }}
            className="pointer-events-auto fixed overflow-hidden rounded-2xl border border-[#00e5ff]/40 bg-gradient-to-b from-[#121e3b]/95 via-[#0b1224]/95 to-[#060a14]/98 p-4 shadow-[0_28px_70px_rgba(0,0,0,0.88),0_0_34px_rgba(0,229,255,0.16),inset_0_1px_0_rgba(255,255,255,0.14)] backdrop-blur-xl"
          >
            {/* Futuristic Corner Brackets & Top Accent Rail */}
            <div className="pointer-events-none absolute inset-x-0 top-0 h-[2px] bg-gradient-to-r from-[#a855f7]/60 via-[#00e5ff] to-[#a855f7]/60" />
            <span className="pointer-events-none absolute left-2 top-2 h-2.5 w-2.5 rounded-tl border-l-2 border-t-2 border-[#00e5ff]/75" />
            <span className="pointer-events-none absolute right-2 top-2 h-2.5 w-2.5 rounded-tr border-r-2 border-t-2 border-[#a855f7]/75" />
            <span className="pointer-events-none absolute bottom-2 left-2 h-2.5 w-2.5 rounded-bl border-b-2 border-l-2 border-[#a855f7]/75" />
            <span className="pointer-events-none absolute bottom-2 right-2 h-2.5 w-2.5 rounded-br border-b-2 border-r-2 border-[#00e5ff]/75" />

            {/* HUD Header */}
            <div className="flex items-center justify-between border-b border-white/10 pb-3">
              <div className="flex items-center gap-2.5">
                <div className="rounded-full border border-[#00e5ff]/50 p-0.5 shadow-[0_0_14px_rgba(0,229,255,0.3)]">
                  <TradeLensLogo size={26} />
                </div>
                <div>
                  <span className="block text-xs font-extrabold tracking-wider text-white">
                    TRADE <span className="text-[#00e5ff]">LENS</span>
                  </span>
                  {session && (
                    <span className="block font-mono-tabular text-[11px] font-semibold text-[#10b981]">
                      {formatRemainingTime(Math.max(0, session.expiresAt - nowMs))}
                    </span>
                  )}
                </div>
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={onToggleSound}
                  title={soundEnabled ? 'Mute Click Sounds' : 'Enable Click Sounds'}
                  aria-label={soundEnabled ? 'Mute Click Sounds' : 'Enable Click Sounds'}
                  className={`btn-3d-key rounded-lg border p-1.5 ${
                    soundEnabled
                      ? 'border-[#00e5ff]/45 bg-[#00e5ff]/12 text-[#00e5ff]'
                      : 'border-white/10 bg-[#111a30] text-slate-500'
                  }`}
                >
                  {soundEnabled ? (
                    <Volume2 className="h-3.5 w-3.5" />
                  ) : (
                    <VolumeX className="h-3.5 w-3.5" />
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => {
                    playSoundFx('orb', soundEnabled);
                    setExpanded(false);
                  }}
                  title={t.orbMinimizeTip}
                  aria-label={t.orbMinimizeTip}
                  className="btn-3d-key rounded-lg border border-white/10 bg-[#111a30] p-1.5 text-slate-400 hover:border-white/25 hover:text-white"
                >
                  <Minimize2 className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>

            {!session ? (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  playSoundFx('select', soundEnabled);
                  onUnlock(orbKeyInput.trim());
                }}
                className="mt-3.5 space-y-3"
              >
                <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-200">
                  <Lock className="h-3.5 w-3.5 text-[#ef4444]" />
                  <span>{t.botLockedTitle}</span>
                </div>
                <input
                  type="text"
                  value={orbKeyInput}
                  onChange={(e) => setOrbKeyInput(e.target.value)}
                  placeholder="Pass Key..."
                  className="w-full rounded-xl border border-white/15 bg-[#060a14] px-3 py-2.5 font-mono-tabular text-xs text-white focus-visible:outline-2 focus-visible:outline-[#00e5ff]"
                />
                {lockError && <p className="text-[11px] text-[#ef4444]">{lockError}</p>}
                <button
                  type="submit"
                  className="btn-3d-cyan w-full rounded-xl bg-[#00e5ff] py-2.5 text-xs font-extrabold text-slate-950 hover:bg-[#33ecff]"
                >
                  {t.unlockBotBtn}
                </button>
              </form>
            ) : (
              <div className="mt-3.5 space-y-3.5">
                {/* Tactile 3D Auto Trade Rocker */}
                <div className="grid grid-cols-2 gap-1.5 rounded-xl border border-white/10 bg-[#050811] p-1.5 shadow-inner">
                  <button
                    type="button"
                    onClick={() => onToggleAutoTrade(true)}
                    className={`rounded-lg py-2 text-[11px] font-extrabold transition-all active:scale-95 ${
                      autoTrade
                        ? 'bg-[#10b981] text-slate-950 shadow-[0_3px_0_#097552,0_6px_16px_rgba(16,185,129,0.3)]'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    {t.autoTradeOn}
                  </button>
                  <button
                    type="button"
                    onClick={() => onToggleAutoTrade(false)}
                    className={`rounded-lg py-2 text-[11px] font-extrabold transition-all active:scale-95 ${
                      !autoTrade
                        ? 'bg-[#a855f7] text-white shadow-[0_3px_0_#6b21a8,0_6px_16px_rgba(168,85,247,0.3)]'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    {t.autoTradeOff}
                  </button>
                </div>

                {/* Step 1: Timeframe Keycaps */}
                <div>
                  <div className="flex items-center justify-between">
                    <p className="text-[11px] font-bold text-slate-200">{t.step1Title}</p>
                    <span className="font-mono-tabular text-[10px] text-[#00e5ff]">
                      {selectedTimeframe ? selectedTimeframe : 'STEP 01'}
                    </span>
                  </div>
                  <div className="mt-2 grid grid-cols-3 gap-2">
                    {TIMEFRAMES.map((tf) => {
                      const active = selectedTimeframe === tf;
                      return (
                        <motion.button
                          key={tf}
                          type="button"
                          whileHover={controlsDisabled ? undefined : { y: -1.5, scale: 1.03 }}
                          whileTap={controlsDisabled ? undefined : { y: 2, scale: 0.95 }}
                          disabled={controlsDisabled}
                          onClick={() => onSelectTimeframe(tf)}
                          className={`btn-3d-key rounded-xl border py-2 font-mono-tabular text-xs font-extrabold disabled:opacity-40 ${
                            active
                              ? 'border-[#00e5ff] bg-gradient-to-b from-[#00e5ff]/25 to-[#00e5ff]/10 text-[#00e5ff] shadow-[0_3px_0_#00778c,0_6px_16px_rgba(0,229,255,0.25)]'
                              : 'border-white/10 bg-gradient-to-b from-[#172340] to-[#0f172c] text-slate-200 hover:border-[#00e5ff]/55 hover:text-[#00e5ff]'
                          }`}
                        >
                          {tf}
                        </motion.button>
                      );
                    })}
                  </div>
                </div>

                {/* Step 2: 3D Unfolding Trade Count Action Deck */}
                <AnimatePresence mode="wait">
                  {selectedTimeframe && (
                    <motion.div
                      key={`orb-cnt-${selectedTimeframe}`}
                      initial={{ opacity: 0, rotateX: -16, y: -8 }}
                      animate={{ opacity: 1, rotateX: 0, y: 0 }}
                      exit={{ opacity: 0, y: -4 }}
                      transition={{ type: 'spring', stiffness: 320, damping: 24 }}
                      className="rounded-xl border border-[#a855f7]/45 bg-gradient-to-b from-[#131936]/90 to-[#080d1d]/95 p-3 shadow-[inset_0_1px_0_rgba(255,255,255,0.08)]"
                    >
                      <div className="flex items-center justify-between">
                        <p className="text-[11px] font-bold text-white">{t.step2Title}</p>
                        <Zap className="h-3.5 w-3.5 text-[#a855f7]" />
                      </div>
                      <p className="mt-0.5 text-[10px] text-slate-400">
                        {lang === 'bn'
                          ? 'সংখ্যায় ক্লিক করলেই অ্যানালাইজ ও অটো ট্রেড শুরু হবে'
                          : 'Tap a number to auto-analyze & place trade'}
                      </p>

                      <div className="mt-2.5 grid grid-cols-5 gap-2">
                        {TRADE_COUNTS.map((cnt, idx) => {
                          const active = selectedTradeCount === cnt;
                          return (
                            <motion.button
                              key={cnt}
                              type="button"
                              initial={{ opacity: 0, scale: 0.85, y: 6 }}
                              animate={{ opacity: 1, scale: 1, y: 0 }}
                              transition={{ delay: idx * 0.03, type: 'spring', stiffness: 320, damping: 20 }}
                              whileHover={controlsDisabled ? undefined : { y: -1.5, scale: 1.04 }}
                              whileTap={controlsDisabled ? undefined : { y: 2, scale: 0.94 }}
                              disabled={controlsDisabled}
                              onClick={() => onSelectTradeCount(cnt)}
                              className={`btn-3d-key rounded-xl border py-2 font-mono-tabular text-xs font-extrabold disabled:opacity-40 ${
                                active
                                  ? 'border-[#a855f7] bg-gradient-to-b from-[#a855f7]/40 to-[#a855f7]/20 text-white shadow-[0_3px_0_#6b21a8,0_6px_16px_rgba(168,85,247,0.35)]'
                                  : 'border-white/15 bg-gradient-to-b from-[#172340] to-[#0f172c] text-slate-100 hover:border-[#a855f7]/70 hover:text-white'
                              }`}
                            >
                              {cnt}
                            </motion.button>
                          );
                        })}
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>

                {/* Live Analyzing Radar Bar Inside HUD */}
                <AnimatePresence>
                  {isScanning && (
                    <motion.div
                      initial={{ opacity: 0, scale: 0.95 }}
                      animate={{ opacity: 1, scale: 1 }}
                      exit={{ opacity: 0, scale: 0.95 }}
                      className="overflow-hidden rounded-xl border border-[#00e5ff]/50 bg-[#00e5ff]/10 p-2.5"
                    >
                      <div className="flex items-center justify-between text-[11px] font-bold text-[#00e5ff]">
                        <span>
                          {lang === 'bn' ? 'মার্কেট অ্যানালাইজ হচ্ছে...' : 'Analyzing Market...'}
                        </span>
                        <span className="font-mono-tabular">
                          {selectedTimeframe} · {selectedTradeCount}x
                        </span>
                      </div>
                      <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-black/50">
                        <motion.div
                          initial={{ x: '-100%' }}
                          animate={{ x: '100%' }}
                          transition={{ duration: 0.9, repeat: Infinity, ease: 'easeInOut' }}
                          className="h-full w-1/2 rounded-full bg-gradient-to-r from-transparent via-[#00e5ff] to-transparent"
                        />
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>

                {/* Live 5s Cooldown Bar */}
                <AnimatePresence>
                  {cooldownSeconds > 0 && (
                    <motion.div
                      initial={{ opacity: 0, scale: 0.94 }}
                      animate={{ opacity: 1, scale: 1 }}
                      exit={{ opacity: 0, scale: 0.94 }}
                      className="overflow-hidden rounded-xl border border-[#a855f7]/45 bg-[#a855f7]/15 p-2.5"
                    >
                      <div className="flex items-center justify-between font-mono-tabular text-xs font-bold text-[#00e5ff]">
                        <span>{t.cooldownLabel}</span>
                        <span>{cooldownSeconds}s</span>
                      </div>
                      <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-black/45">
                        <motion.div
                          initial={{ width: '100%' }}
                          animate={{ width: `${(cooldownSeconds / 5) * 100}%` }}
                          transition={{ duration: 0.35 }}
                          className="h-full bg-gradient-to-r from-[#a855f7] to-[#00e5ff]"
                        />
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            )}

            <div className="mt-3.5 flex items-center justify-center gap-1.5 border-t border-white/10 pt-2.5 text-[10px] text-slate-400">
              <Move className="h-3 w-3 text-[#00e5ff]/70" />
              <span>{t.orbDragHint}</span>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Draggable Circular Logo Orb with 3D Bezel */}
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
            ? 'border-[#00e5ff]'
            : 'border-slate-500 shadow-[0_6px_18px_rgba(100,116,139,0.35)]'
        }`}
      >
        {cooldownSeconds > 0 ? (
          <span className="font-mono-tabular text-xl font-extrabold text-[#00e5ff]">
            {cooldownSeconds}s
          </span>
        ) : (
          <TradeLensLogo size={56} className="pointer-events-none" />
        )}
      </motion.button>
    </div>
  );
};
