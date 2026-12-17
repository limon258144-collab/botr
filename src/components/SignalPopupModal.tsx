import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { AlertTriangle, ArrowDownRight, ArrowUpRight, CheckCircle2, Sparkles, X } from 'lucide-react';
import { ActiveSignal, Language } from '../types/trading';
import { TRANSLATIONS } from '../utils/i18n';

interface SignalPopupModalProps {
  signal: ActiveSignal | null;
  lang: Language;
  onClose: () => void;
}

export const SignalPopupModal: React.FC<SignalPopupModalProps> = ({ signal, lang, onClose }) => {
  const t = TRANSLATIONS[lang];
  const [tilt, setTilt] = useState({ rx: 0, ry: 0 });
  const isRisky = Boolean(
    signal &&
      (typeof signal.confidence === 'number'
        ? signal.confidence < 60
        : signal.tradable === false || signal.riskStatus === 'RISKY')
  );
  const isUp = Boolean(signal && !isRisky && signal.direction === 'UP');

  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = (e.clientX - rect.left) / rect.width - 0.5;
    const y = (e.clientY - rect.top) / rect.height - 0.5;
    setTilt({ rx: Number((-y * 12).toFixed(2)), ry: Number((x * 12).toFixed(2)) });
  };

  const resetTilt = () => setTilt({ rx: 0, ry: 0 });

  useEffect(() => {
    if (!signal) return;
    const timer = window.setTimeout(() => {
      onClose();
    }, 3400);
    return () => window.clearTimeout(timer);
  }, [signal, onClose]);

  return (
    <AnimatePresence>
      {signal && (
        <motion.div
          key={signal.timestamp}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.18 }}
          className="perspective-1000 fixed inset-0 z-50 flex items-center justify-center bg-black/75 px-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-labelledby="signal-popup-title"
          onClick={onClose}
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.84, rotateX: 18, y: 28 }}
            animate={{
              opacity: 1,
              scale: 1,
              rotateX: tilt.rx,
              rotateY: tilt.ry,
              y: 0
            }}
            exit={{ opacity: 0, scale: 0.9, rotateX: -12, y: 16 }}
            transition={{ type: 'spring', stiffness: 320, damping: 24 }}
            onMouseMove={handleMouseMove}
            onMouseLeave={resetTilt}
            onClick={(e) => e.stopPropagation()}
            style={{ transformStyle: 'preserve-3d' }}
            className={`relative w-full max-w-md overflow-hidden rounded-2xl border bg-gradient-to-b from-[#121c36] via-[#0c1324] to-[#070b16] p-6 shadow-2xl ${
              isRisky
                ? 'border-[#f59e0b]/65 shadow-[0_28px_70px_rgba(245,158,11,0.28)]'
                : isUp
                ? 'border-[#10b981]/65 shadow-[0_28px_70px_rgba(16,185,129,0.28)]'
                : 'border-[#ef4444]/65 shadow-[0_28px_70px_rgba(239,68,68,0.28)]'
            }`}
          >
            {/* Top 3D Accent Edge Highlight */}
            <div
              className={`pointer-events-none absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-transparent ${
                isRisky ? 'via-[#f59e0b]' : isUp ? 'via-[#10b981]' : 'via-[#ef4444]'
              } to-transparent`}
            />

            <button
              type="button"
              onClick={onClose}
              aria-label={t.closeSignalBtn}
              className="btn-3d-key absolute right-4 top-4 rounded-lg border border-white/10 bg-[#111a30] p-1.5 text-slate-400 hover:text-white focus-visible:outline-2 focus-visible:outline-[#00e5ff]"
            >
              <X className="h-4 w-4" />
            </button>

            <div className="text-center" style={{ transform: 'translateZ(24px)' }}>
              <p className="font-mono-tabular text-xs font-medium text-slate-400">
                {t.signalDetected} · {signal.timeframe} · {signal.tradeCount}x · {signal.confidence}%
              </p>

              {/* 3D Floating Orbital Arrow Crest */}
              <motion.div
                initial={{ scale: 0.6, rotateY: -45 }}
                animate={{ scale: 1, rotateY: 0 }}
                transition={{ type: 'spring', stiffness: 280, damping: 18, delay: 0.05 }}
                className="relative mx-auto mt-5 flex h-24 w-24 items-center justify-center"
              >
                <motion.div
                  animate={{ rotate: 360 }}
                  transition={{ duration: 9, repeat: Infinity, ease: 'linear' }}
                  className={`absolute inset-0 rounded-2xl border border-dashed ${
                    isRisky
                      ? 'border-[#f59e0b]/45'
                      : isUp
                      ? 'border-[#10b981]/45'
                      : 'border-[#ef4444]/45'
                  }`}
                />
                <motion.div
                  animate={{ y: isUp ? [-3, 3, -3] : [3, -3, 3] }}
                  transition={{ duration: 1.8, repeat: Infinity, ease: 'easeInOut' }}
                  className={`flex h-16 w-16 items-center justify-center rounded-2xl border shadow-lg ${
                    isRisky
                      ? 'border-[#f59e0b]/60 bg-[#f59e0b]/20 text-[#f59e0b] shadow-[0_0_28px_rgba(245,158,11,0.4)]'
                      : isUp
                      ? 'border-[#10b981]/60 bg-[#10b981]/20 text-[#10b981] shadow-[0_0_28px_rgba(16,185,129,0.4)]'
                      : 'border-[#ef4444]/60 bg-[#ef4444]/20 text-[#ef4444] shadow-[0_0_28px_rgba(239,68,68,0.4)]'
                  }`}
                >
                  {isRisky ? (
                    <AlertTriangle className="h-9 w-9" strokeWidth={2.5} />
                  ) : isUp ? (
                    <ArrowUpRight className="h-9 w-9" strokeWidth={2.75} />
                  ) : (
                    <ArrowDownRight className="h-9 w-9" strokeWidth={2.75} />
                  )}
                </motion.div>
              </motion.div>

              <motion.h2
                id="signal-popup-title"
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.09, duration: 0.22 }}
                className={`mt-4 text-3xl font-extrabold tracking-tight ${
                  isRisky ? 'text-[#f59e0b]' : isUp ? 'text-[#10b981]' : 'text-[#ef4444]'
                }`}
              >
                {isRisky ? t.signalRiskyTitle : isUp ? t.signalUpTitle : t.signalDownTitle}
              </motion.h2>

              <p className="mt-2 text-sm text-slate-300">
                {isRisky ? t.signalRiskySub : isUp ? t.signalUpSub : t.signalDownSub}
              </p>

              <div className="mt-4 rounded-xl border border-[#22d3ee]/40 bg-[#081529] px-4 py-2.5 shadow-inner">
                <p className="text-[11px] font-semibold text-slate-400">
                  {isRisky
                    ? lang === 'bn'
                      ? 'সিগন্যাল ঝুঁকিপূর্ণ (<60%) — কারণ:'
                      : 'Signal is Risky (<60%) — Reason:'
                    : lang === 'bn'
                    ? 'আমরা এই ট্রেডটা এইজন্য নিছি:'
                    : 'Reason for this trade:'}
                </p>
                <p className="mt-0.5 text-base font-extrabold text-[#22d3ee]">
                  {lang === 'bn' ? signal.reason3Words : signal.reason3WordsEn}
                </p>
              </div>

              <div className="mt-3 rounded-xl border border-white/10 bg-[#060a14]/90 px-4 py-3 text-xs text-slate-300 shadow-inner">
                <div className="flex items-center justify-center gap-2">
                  {isRisky ? (
                    <AlertTriangle className="h-4 w-4 shrink-0 text-[#f59e0b]" />
                  ) : signal.autoExecuted ? (
                    <CheckCircle2 className="h-4 w-4 shrink-0 text-[#00e5ff]" />
                  ) : (
                    <Sparkles className="h-4 w-4 shrink-0 text-[#a855f7]" />
                  )}
                  <span>
                    {isRisky
                      ? t.riskySkippedInfo
                      : signal.autoExecuted
                      ? t.autoExecutedInfo
                      : t.manualSignalInfo}
                  </span>
                </div>
              </div>

              <button
                type="button"
                onClick={onClose}
                className={`mt-5 w-full rounded-xl px-5 py-3 text-sm font-bold transition-transform active:translate-y-[2px] focus-visible:outline-2 focus-visible:outline-[#00e5ff] ${
                  isRisky
                    ? 'bg-[#f59e0b] text-slate-950 shadow-[0_4px_0_#92400e,0_12px_24px_rgba(245,158,11,0.28)] hover:bg-[#fbbf24]'
                    : isUp
                    ? 'bg-[#10b981] text-slate-950 shadow-[0_4px_0_#097552,0_12px_24px_rgba(16,185,129,0.28)] hover:bg-[#14c98d]'
                    : 'bg-[#ef4444] text-white shadow-[0_4px_0_#991b1b,0_12px_24px_rgba(239,68,68,0.28)] hover:bg-[#f05252]'
                }`}
              >
                {t.closeSignalBtn}
              </button>

              <div className="mt-3 h-1 w-full overflow-hidden rounded-full bg-white/10">
                <motion.div
                  key={`pop-bar-${signal.timestamp}`}
                  initial={{ width: '100%' }}
                  animate={{ width: '0%' }}
                  transition={{ duration: 3.4, ease: 'linear' }}
                  className={
                    isRisky
                      ? 'h-full bg-[#f59e0b]'
                      : isUp
                      ? 'h-full bg-[#10b981]'
                      : 'h-full bg-[#ef4444]'
                  }
                />
              </div>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
