import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  ExternalLink,
  Eye,
  EyeOff,
  History,
  KeyRound,
  Lock,
  Mic,
  Monitor,
  MonitorOff,
  Pencil,
  RotateCcw,
  Settings,
  ShieldAlert,
  Sparkles,
  Trash2,
  Volume2,
  VolumeX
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
import { LiveBotTalkPanel } from './LiveBotTalkPanel';

export const TIMEFRAMES: Timeframe[] = ['5s', '10s', '15s', '20s', '30s', '1m'];
export const TRADE_COUNTS: TradeCount[] = [1, 2, 3, 4, 5];

interface BotControlPanelProps {
  lang: Language;
  nowMs: number;
  session: ActiveSession | null;
  expiredReason: boolean;
  lockError: string | null;
  isVerifying?: boolean;
  onUnlock: (key: string) => void | Promise<void>;
  onLockSession: () => void;
  onNavigateAdmin: () => void;
  selectedTimeframe: Timeframe | null;
  onSelectTimeframe: (tf: Timeframe) => void;
  selectedTradeCount: TradeCount | null;
  onSelectTradeCount: (count: TradeCount) => void;
  onResetSelection: () => void;
  autoTrade: boolean;
  onToggleAutoTrade: (enabled: boolean) => void;
  isScanning: boolean;
  cooldownSeconds: number;
  voiceEnabled: boolean;
  onToggleVoice: () => void;
  soundEnabled: boolean;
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
  screenSharing?: boolean;
  screenError?: string | null;
  onToggleScreenShare?: () => void;
}

export const BotControlPanel: React.FC<BotControlPanelProps> = ({
  lang,
  nowMs,
  session,
  expiredReason,
  lockError,
  isVerifying = false,
  onUnlock,
  onLockSession,
  onNavigateAdmin,
  selectedTimeframe,
  onSelectTimeframe,
  selectedTradeCount,
  onSelectTradeCount,
  onResetSelection,
  autoTrade,
  onToggleAutoTrade,
  isScanning,
  cooldownSeconds,
  voiceEnabled,
  onToggleVoice,
  soundEnabled,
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
  onClearApiKeyError,
  screenSharing = false,
  screenError = null,
  onToggleScreenShare
}) => {
  const t = TRANSLATIONS[lang];
  const [keyInput, setKeyInput] = useState('');
  const [showTalkPanel, setShowTalkPanel] = useState(false);
  const [showApiSettings, setShowApiSettings] = useState(false);
  const hasApiAccess = Boolean(confirmedApiKey);
  const [geminiKeyDraft, setGeminiKeyDraft] = useState(confirmedApiKey);
  const [editingApiKey, setEditingApiKey] = useState(!hasApiAccess);
  const [showApiText, setShowApiText] = useState(false);

  useEffect(() => {
    setGeminiKeyDraft(confirmedApiKey);
    setEditingApiKey(!confirmedApiKey);
    if (!confirmedApiKey) {
      setShowApiSettings(false);
      setShowTalkPanel(false);
    }
  }, [confirmedApiKey]);

  const handleConfirmApiSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const ok = await onConfirmApiKey(geminiKeyDraft);
    if (ok) {
      setEditingApiKey(false);
      setShowApiSettings(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onUnlock(keyInput.trim());
  };

  if (!session) {
    return (
      <motion.div
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.25 }}
        className="rounded-xl border border-white/10 bg-gradient-to-b from-[#101933] to-[#0b1120] p-5 shadow-xl sm:p-6"
      >
        <AnimatePresence>
          {expiredReason && (
            <motion.div
              initial={{ opacity: 0, scale: 0.96, y: -6 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96 }}
              className="mb-5 flex items-start gap-3 rounded-xl border border-[#ef4444]/40 bg-[#ef4444]/10 p-4 text-xs text-red-200"
            >
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#ef4444]" />
              <div>
                <p className="font-semibold text-white">{t.expiredAlertTitle}</p>
                <p className="mt-1 text-red-200/80">{t.expiredAlertDesc}</p>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        <div className="flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
          <div className="max-w-xl">
            <div className="flex items-center gap-2.5 text-[#00e5ff]">
              <Lock className="h-5 w-5" />
              <h2 className="text-lg font-bold text-white">{t.botLockedTitle}</h2>
            </div>
            <p className="mt-1.5 text-sm text-slate-400">{t.botLockedDesc}</p>
          </div>

          <form onSubmit={handleSubmit} className="flex w-full max-w-xl flex-col gap-2.5 sm:flex-row">
            <div className="relative flex-1">
              <KeyRound className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={keyInput}
                onChange={(e) => setKeyInput(e.target.value)}
                placeholder={t.passkeyInputPlaceholder}
                className="w-full rounded-xl border border-white/15 bg-[#060a14] py-2.5 pl-9 pr-3 font-mono-tabular text-sm text-white placeholder:text-slate-500 focus-visible:outline-2 focus-visible:outline-[#00e5ff]"
              />
            </div>
            <button
              type="submit"
              disabled={isVerifying}
              className="btn-3d-cyan whitespace-nowrap rounded-xl bg-[#00e5ff] px-5 py-2.5 text-sm font-bold text-slate-950 hover:bg-[#33ecff] focus-visible:outline-2 focus-visible:outline-white disabled:opacity-60"
            >
              {isVerifying
                ? lang === 'bn'
                  ? 'যাচাই হচ্ছে...'
                  : 'Verifying...'
                : t.unlockBotBtn}
            </button>
          </form>
        </div>

        <AnimatePresence>
          {lockError && (
            <motion.div
              initial={{ opacity: 0, y: -4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              className="mt-3 flex items-center gap-2 text-xs font-medium text-[#ef4444]"
            >
              <ShieldAlert className="h-4 w-4 shrink-0" />
              <span>{lockError}</span>
            </motion.div>
          )}
        </AnimatePresence>
      </motion.div>
    );
  }

  const remainingMs = Math.max(0, session.expiresAt - nowMs);
  const controlsDisabled = isScanning || cooldownSeconds > 0;

  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.24 }}
      className="perspective-1000 rounded-xl border border-white/10 bg-gradient-to-b from-[#101933] to-[#0c1324] p-5 shadow-xl"
    >
      {/* Session & Voice Top Utility Strip */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 pb-4">
        <div className="flex flex-wrap items-center gap-3 text-xs">
          <span className="font-semibold text-[#10b981]">{t.sessionActive}</span>
          <span aria-hidden="true" className="text-slate-600">·</span>
          <span className="font-mono-tabular text-slate-300">
            {session.passKey.length > 18
              ? `${session.passKey.slice(0, 8)}...${session.passKey.slice(-6)}`
              : session.passKey}
          </span>
          <span aria-hidden="true" className="text-slate-600">·</span>
          <span className="inline-flex items-center gap-1.5 text-slate-300">
            <Clock className="h-3.5 w-3.5 text-[#00e5ff]" />
            <span>{t.expiresIn}:</span>
            <strong
              className={`font-mono-tabular ${
                remainingMs < 60_000 ? 'text-[#ef4444]' : 'text-[#00e5ff]'
              }`}
            >
              {formatRemainingTime(remainingMs)}
            </strong>
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {hasApiAccess && (
            <button
              type="button"
              onClick={() => {
                if (!showTalkPanel) {
                  setShowTalkPanel(true);
                  onStartTalkSession(true);
                } else {
                  setShowTalkPanel(false);
                  onMuteTalkSession();
                }
              }}
              className={`btn-3d-key inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border px-3 py-1.5 text-xs font-bold ${
                showTalkPanel
                  ? 'border-[#a855f7] bg-[#a855f7] text-white'
                  : 'border-[#a855f7]/50 bg-[#a855f7]/15 text-[#e9d5ff] hover:bg-[#a855f7]/25'
              }`}
            >
              <Mic className="h-3.5 w-3.5" />
              <span>
                {talkActive && !talkMuted
                  ? lang === 'bn'
                    ? 'লাইভ চালু'
                    : 'Live On'
                  : lang === 'bn'
                  ? 'কথা বলুন'
                  : 'Talk Live'}
              </span>
            </button>
          )}

          {hasApiAccess && onToggleScreenShare && (
            <button
              type="button"
              onClick={onToggleScreenShare}
              className={`btn-3d-key inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border px-3 py-1.5 text-xs font-bold ${
                screenSharing
                  ? 'border-[#10b981] bg-[#10b981]/20 text-[#34d399]'
                  : 'border-[#00e5ff]/40 bg-[#00e5ff]/10 text-[#67e8f9] hover:bg-[#00e5ff]/20'
              }`}
            >
              {screenSharing ? <Monitor className="h-3.5 w-3.5" /> : <MonitorOff className="h-3.5 w-3.5" />}
              <span>
                {screenSharing
                  ? lang === 'bn'
                    ? 'স্ক্রিন শেয়ার চালু'
                    : 'Screen Live'
                  : lang === 'bn'
                  ? 'স্ক্রিন শেয়ার'
                  : 'Share Screen'}
              </span>
            </button>
          )}

          <button
            type="button"
            onClick={onToggleVoice}
            className={`btn-3d-key inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border px-3 py-1.5 text-xs font-medium ${
              voiceEnabled
                ? 'border-[#00e5ff]/45 bg-[#00e5ff]/12 text-[#00e5ff]'
                : 'border-white/10 bg-[#111a30] text-slate-400'
            }`}
          >
            {voiceEnabled ? <Volume2 className="h-3.5 w-3.5" /> : <VolumeX className="h-3.5 w-3.5" />}
            <span>{voiceEnabled ? t.voiceOn : t.voiceOff}</span>
          </button>

          {hasApiAccess && (
            <button
              type="button"
              onClick={() => setShowApiSettings((prev) => !prev)}
              title={lang === 'bn' ? 'API সেটিংস' : 'API Settings'}
              className={`btn-3d-key relative inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border px-2.5 py-1.5 text-xs font-semibold ${
                showApiSettings
                  ? 'border-[#22d3ee] bg-[#0e2d48] text-[#67e8f9]'
                  : 'border-white/15 bg-[#111a30] text-slate-200 hover:border-[#22d3ee]/50'
              }`}
            >
              <Settings className="h-3.5 w-3.5" />
              <span>API</span>
              <span className="h-1.5 w-1.5 rounded-full bg-[#10b981]" />
            </button>
          )}

          <button
            type="button"
            onClick={onLockSession}
            className="btn-3d-key inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border border-white/10 bg-[#111a30] px-3 py-1.5 text-xs font-medium text-slate-300 hover:border-[#ef4444]/50 hover:text-[#ef4444]"
          >
            <Lock className="h-3.5 w-3.5" />
            <span>{t.lockSessionBtn}</span>
          </button>
        </div>
      </div>

      {(!hasApiAccess || showApiSettings) && (
        <>
          {/* Compact Clickable Gemini API Key Link Box */}
          <a
            href="https://aistudio.google.com/api-keys"
            target="_blank"
            rel="noopener noreferrer"
            className="mt-3 flex items-center justify-between gap-2 rounded-lg border border-[#22d3ee]/30 bg-[#081529] px-3 py-1.5 text-xs font-mono-tabular text-[#67e8f9] transition hover:border-[#22d3ee]/70 hover:bg-[#0d2240]"
          >
            <span className="truncate">https://aistudio.google.com/api-keys</span>
            <ExternalLink className="h-3.5 w-3.5 shrink-0 text-[#22d3ee]" />
          </a>

          {/* Gemini API Key Box (Auto transitions to Done on Confirm) */}
          <div className="mt-2 rounded-xl border border-[#22d3ee]/25 bg-[#081225] p-3">
        {hasApiAccess && !editingApiKey ? (
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs">
              <CheckCircle2 className="h-4 w-4 shrink-0 text-[#10b981]" />
              <span className="font-bold text-[#34d399]">
                {lang === 'bn'
                  ? `TRADE LENS API Key: ডান ✓ (${confirmedApiKey.split(',').filter(Boolean).length}টি)`
                  : `TRADE LENS API Key: Done ✓ (${confirmedApiKey.split(',').filter(Boolean).length})`}
              </span>
              {confirmedApiKey && (
                <span className="rounded bg-white/5 px-2 py-0.5 font-mono-tabular text-[11px] text-slate-400">
                  •••{confirmedApiKey.slice(-4)}
                </span>
              )}
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setGeminiKeyDraft('');
                  setEditingApiKey(true);
                }}
                className="inline-flex items-center gap-1 rounded-lg border border-white/15 bg-[#111a30] px-2.5 py-1 text-xs font-semibold text-slate-200 hover:border-[#22d3ee]/50 hover:text-white"
              >
                <Pencil className="h-3 w-3" />
                <span>{lang === 'bn' ? 'পরিবর্তন' : 'Change'}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  onClearApiKey();
                  setGeminiKeyDraft('');
                  setEditingApiKey(true);
                  setShowApiSettings(false);
                  setShowTalkPanel(false);
                }}
                className="rounded-lg border border-[#ef4444]/30 bg-[#ef4444]/10 px-2.5 py-1 text-xs font-semibold text-red-300 hover:bg-[#ef4444]/20"
              >
                {lang === 'bn' ? 'মুছুন' : 'Remove'}
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleConfirmApiSubmit} className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-xs font-bold text-[#22d3ee]">
                <Sparkles className="h-3.5 w-3.5" />
                <span>
                  {lang === 'bn'
                    ? 'TRADE LENS API Key দিন (Confirm করলে অটো Done হবে)'
                    : 'Enter TRADE LENS API Key (Confirm to activate AI analysis)'}
                </span>
              </div>
              {confirmedApiKey && (
                <button
                  type="button"
                  onClick={() => {
                    setGeminiKeyDraft(confirmedApiKey);
                    setEditingApiKey(false);
                  }}
                  className="text-xs font-semibold text-slate-400 hover:text-white"
                >
                  {lang === 'bn' ? 'বাতিল' : 'Cancel'}
                </button>
              )}
            </div>
            <div className="flex flex-col gap-2 sm:flex-row">
              <div className="relative flex flex-1 items-center">
                <input
                  type={showApiText ? 'text' : 'password'}
                  value={geminiKeyDraft}
                  onChange={(e) => {
                    setGeminiKeyDraft(e.target.value);
                    onClearApiKeyError?.();
                  }}
                  placeholder="AIzaSy... / AQ.... (কমা দিয়ে একাধিক)"
                  className="min-w-0 w-full rounded-lg border border-white/15 bg-[#050914] py-2 pl-3 pr-9 font-mono-tabular text-xs text-white placeholder:text-slate-500 focus-visible:outline-2 focus-visible:outline-[#22d3ee]"
                />
                <button
                  type="button"
                  onClick={() => setShowApiText((prev) => !prev)}
                  title={showApiText ? 'Hide key' : 'Show key'}
                  className="absolute right-2.5 text-slate-400 hover:text-[#22d3ee]"
                >
                  {showApiText ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                </button>
              </div>
              <button
                type="submit"
                disabled={isConfirmingApiKey || !geminiKeyDraft.trim()}
                className="btn-3d-cyan whitespace-nowrap rounded-lg bg-[#22d3ee] px-4 py-2 text-xs font-extrabold text-slate-950 hover:bg-[#67e8f9] disabled:opacity-50"
              >
                {isConfirmingApiKey
                  ? lang === 'bn'
                    ? 'যাচাই হচ্ছে...'
                    : 'Verifying...'
                  : lang === 'bn'
                  ? 'Confirm'
                  : 'Confirm'}
              </button>
            </div>
            {apiKeyError && (
              <p className="text-xs font-medium text-[#ef4444]">{apiKeyError}</p>
            )}
          </form>
        )}

          {apiKeyHistory.length > 0 && (
            <div className="mt-3 border-t border-white/10 pt-2.5">
              <div className="mb-1.5 flex items-center justify-between text-[11px] font-semibold text-slate-300">
                <span className="inline-flex items-center gap-1.5">
                  <History className="h-3.5 w-3.5 text-[#22d3ee]" />
                  <span>{lang === 'bn' ? 'সংরক্ষিত Key হিস্ট্রি' : 'Saved Key History'}</span>
                </span>
                <span className="font-mono-tabular text-slate-400">
                  {apiKeyHistory.length}
                </span>
              </div>
              <div className="max-h-36 space-y-1.5 overflow-y-auto pr-0.5">
                {apiKeyHistory.map((entry) => {
                  const isCurrent = entry.key === confirmedApiKey;
                  const { masked, count } = maskApiKeyDisplay(entry.key);
                  return (
                    <div
                      key={entry.id}
                      className={`flex items-center justify-between gap-2 rounded-lg border px-2.5 py-1.5 text-xs ${
                        isCurrent
                          ? 'border-[#10b981]/45 bg-[#10b981]/10'
                          : 'border-white/10 bg-[#050b17]'
                      }`}
                    >
                      <div className="flex min-w-0 items-center gap-2">
                        <span className="truncate font-mono-tabular text-[11px] text-slate-200">
                          {masked}
                        </span>
                        {count > 1 && (
                          <span className="shrink-0 rounded bg-white/10 px-1.5 py-0.5 font-mono-tabular text-[10px] text-[#67e8f9]">
                            {lang === 'bn' ? `${count}টি Key` : `${count} keys`}
                          </span>
                        )}
                      </div>
                      <div className="flex shrink-0 items-center gap-1.5">
                        {isCurrent ? (
                          <span className="rounded-md bg-[#10b981]/20 px-2 py-0.5 text-[11px] font-bold text-[#34d399]">
                            {lang === 'bn' ? 'চালু' : 'Active'}
                          </span>
                        ) : (
                          <button
                            type="button"
                            onClick={() => {
                              onSwitchApiKey?.(entry.key);
                              setEditingApiKey(false);
                            }}
                            className="rounded-md border border-[#22d3ee]/40 bg-[#22d3ee]/15 px-2 py-0.5 text-[11px] font-bold text-[#67e8f9] hover:bg-[#22d3ee]/25"
                          >
                            {lang === 'bn' ? 'চালু করুন' : 'Use'}
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => onDeleteApiKeyHistory?.(entry.key)}
                          title={lang === 'bn' ? 'হিস্ট্রি থেকে মুছুন' : 'Remove from history'}
                          aria-label={lang === 'bn' ? 'হিস্ট্রি থেকে মুছুন' : 'Remove from history'}
                          className="rounded-md border border-white/10 bg-white/5 p-1 text-slate-400 hover:border-[#ef4444]/40 hover:bg-[#ef4444]/15 hover:text-red-300"
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
          </div>
        </>
      )}

      {false && scanError && (
        <div className="mt-3 flex items-center gap-2 rounded-xl border border-[#ef4444]/40 bg-[#ef4444]/10 px-3.5 py-2.5 text-xs font-medium text-red-200">
          <ShieldAlert className="h-4 w-4 shrink-0 text-[#ef4444]" />
          <span>{scanError}</span>
        </div>
      )}

      {!hasApiAccess ? (
        <div className="mt-4 flex items-center gap-2.5 rounded-xl border border-[#f59e0b]/35 bg-[#f59e0b]/10 px-4 py-3 text-xs text-amber-100">
          <Lock className="h-4 w-4 shrink-0 text-[#fbbf24]" />
          <span>
            {lang === 'bn'
              ? 'কাজ শুরু করতে উপরে আপনার TRADE LENS API Key দিয়ে Confirm করুন — এরপর বটের সব ট্রেডিং অপশন চালু হবে।'
              : 'Enter and confirm your TRADE LENS API Key above to unlock all bot trading controls.'}
          </span>
        </div>
      ) : (
        <>
          {/* Latest Trade 3-Word Rationale & Live Talk Drawer */}
          {(lastTrade || showTalkPanel) && (
        <div className="mt-4 space-y-3">
          {lastTrade && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#22d3ee]/30 bg-[#081327] px-4 py-2.5 text-xs">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-semibold text-slate-400">
                  {lang === 'bn' ? 'আমরা এই ট্রেডটা এইজন্য নিছি:' : 'Reason for last trade:'}
                </span>
                <span className="font-extrabold text-[#22d3ee]">
                  {lang === 'bn' ? lastTrade.reason3Words : lastTrade.reason3WordsEn}
                </span>
                <span className="font-mono-tabular text-slate-400">
                  ({lastTrade.direction} · {lastTrade.asset} · {lastTrade.timeframe} · {lastTrade.confidence}%)
                </span>
              </div>
              {!showTalkPanel && (
                <button
                  type="button"
                  onClick={() => {
                    setShowTalkPanel(true);
                    onStartTalkSession(true);
                  }}
                  className="font-bold text-[#c084fc] hover:underline whitespace-nowrap"
                >
                  {lang === 'bn' ? 'বটের সাথে কথা বলুন →' : 'Ask bot why →'}
                </button>
              )}
            </div>
          )}

          {showTalkPanel && (
            <div className="space-y-2 rounded-xl border border-[#a855f7]/35 bg-[#091022] p-3.5">
              {onToggleScreenShare && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-white/10 bg-[#060a14] px-3 py-2 text-xs">
                  <div className="flex items-center gap-2">
                    <Monitor className={`h-3.5 w-3.5 ${screenSharing ? 'text-[#10b981]' : 'text-[#00e5ff]'}`} />
                    <span className="text-slate-300">
                      {screenSharing
                        ? lang === 'bn'
                          ? 'স্ক্রিন শেয়ার চালু আছে — বট সরাসরি আপনার চার্ট দেখে স্ক্যান করবে।'
                          : 'Screen Share is live — bot watches and screenshots your shared chart.'
                        : lang === 'bn'
                        ? 'বটকে লাইভ চার্ট দেখাতে স্ক্রিন শেয়ারের অনুমতি দিন।'
                        : 'Allow Screen Share so the bot can see and scan your live chart.'}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={onToggleScreenShare}
                    className={`rounded-md px-2.5 py-1 text-[11px] font-bold ${
                      screenSharing
                        ? 'border border-[#ef4444]/40 bg-[#ef4444]/15 text-red-300 hover:bg-[#ef4444]/25'
                        : 'bg-[#00e5ff] text-slate-950 hover:bg-[#33ecff]'
                    }`}
                  >
                    {screenSharing
                      ? lang === 'bn'
                        ? 'বন্ধ করুন'
                        : 'Stop Share'
                      : lang === 'bn'
                      ? 'অনুমতি দিন'
                      : 'Allow Screen'}
                  </button>
                </div>
              )}
              {false && screenError && (
                <p className="text-[11px] font-medium text-[#fbbf24]">{screenError}</p>
              )}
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
              />
            </div>
          )}
        </div>
      )}

      {/* Main Bot Controls Grid */}
      <div className="mt-5 grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Auto Trade Two-Option Toggle */}
        <div className="lg:col-span-4">
          <p className="text-xs font-semibold text-slate-300">{t.autoTradeLabel}</p>
          <div className="mt-2.5 grid grid-cols-2 gap-2 rounded-xl border border-white/10 bg-[#060a14] p-1.5 shadow-inner">
            <button
              type="button"
              onClick={() => onToggleAutoTrade(true)}
              className={`relative whitespace-nowrap rounded-lg px-3 py-2 text-xs font-bold transition-all active:scale-[0.97] focus-visible:outline-2 focus-visible:outline-[#00e5ff] ${
                autoTrade
                  ? 'bg-[#10b981] text-slate-950 shadow-[0_3px_0_#097552,0_6px_16px_rgba(16,185,129,0.28)]'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              {t.autoTradeOn}
            </button>
            <button
              type="button"
              onClick={() => onToggleAutoTrade(false)}
              className={`relative whitespace-nowrap rounded-lg px-3 py-2 text-xs font-bold transition-all active:scale-[0.97] focus-visible:outline-2 focus-visible:outline-[#00e5ff] ${
                !autoTrade
                  ? 'bg-[#a855f7] text-white shadow-[0_3px_0_#6b21a8,0_6px_16px_rgba(168,85,247,0.3)]'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              {t.autoTradeOff}
            </button>
          </div>
          <p className="mt-2.5 text-xs leading-relaxed text-slate-400">
            {autoTrade ? t.autoTradeOnDesc : t.autoTradeOffDesc}
          </p>
        </div>

        {/* Step 1: Timeframe & Step 2: Trade Count */}
        <div className="space-y-5 lg:col-span-8">
          <div>
            <div className="flex items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-white">{t.step1Title}</h3>
                <p className="text-xs text-slate-400">{t.step1Hint}</p>
              </div>
              {selectedTimeframe && (
                <button
                  type="button"
                  disabled={controlsDisabled}
                  onClick={onResetSelection}
                  className="btn-3d-key inline-flex items-center gap-1 whitespace-nowrap rounded-lg border border-white/10 bg-[#111a30] px-2.5 py-1 text-xs text-slate-300 hover:border-white/25 hover:text-white disabled:opacity-40"
                >
                  <RotateCcw className="h-3 w-3" />
                  <span>{t.resetSelection}</span>
                </button>
              )}
            </div>

            <div className="mt-3 grid grid-cols-3 gap-2.5 sm:grid-cols-6">
              {TIMEFRAMES.map((tf) => {
                const isSelected = selectedTimeframe === tf;
                return (
                  <motion.button
                    key={tf}
                    type="button"
                    whileHover={controlsDisabled ? undefined : { y: -2, scale: 1.02 }}
                    whileTap={controlsDisabled ? undefined : { y: 2, scale: 0.97 }}
                    disabled={controlsDisabled}
                    onClick={() => onSelectTimeframe(tf)}
                    className={`btn-3d-key relative min-h-[44px] rounded-xl border font-mono-tabular text-sm font-bold focus-visible:outline-2 focus-visible:outline-[#00e5ff] disabled:cursor-not-allowed disabled:opacity-45 ${
                      isSelected
                        ? 'border-[#00e5ff] bg-[#00e5ff]/20 text-[#00e5ff] shadow-[0_3px_0_#00778c,0_8px_20px_rgba(0,229,255,0.22)]'
                        : 'border-white/10 bg-[#111a30] text-slate-200 hover:border-[#00e5ff]/55 hover:text-[#00e5ff]'
                    }`}
                  >
                    {tf}
                  </motion.button>
                );
              })}
            </div>
          </div>

          <AnimatePresence mode="wait">
            {selectedTimeframe && (
              <motion.div
                key={`step2-${selectedTimeframe}`}
                initial={{ opacity: 0, rotateX: -18, y: -10, scale: 0.97 }}
                animate={{ opacity: 1, rotateX: 0, y: 0, scale: 1 }}
                exit={{ opacity: 0, rotateX: 12, y: -6, scale: 0.97 }}
                transition={{ type: 'spring', stiffness: 300, damping: 24 }}
                style={{ transformOrigin: 'top center' }}
                className="rounded-xl border border-[#a855f7]/35 bg-[#091020]/90 p-4 shadow-[0_12px_30px_rgba(0,0,0,0.4)]"
              >
                <h3 className="text-sm font-bold text-white">{t.step2Title}</h3>
                <p className="text-xs text-slate-400">{t.step2Hint}</p>

                <div className="mt-3 grid grid-cols-5 gap-2.5">
                  {TRADE_COUNTS.map((cnt, idx) => {
                    const isSelected = selectedTradeCount === cnt;
                    return (
                      <motion.button
                        key={cnt}
                        type="button"
                        initial={{ opacity: 0, y: 8, scale: 0.9 }}
                        animate={{ opacity: 1, y: 0, scale: 1 }}
                        transition={{ delay: idx * 0.035, type: 'spring', stiffness: 320, damping: 20 }}
                        whileHover={controlsDisabled ? undefined : { y: -2, scale: 1.03 }}
                        whileTap={controlsDisabled ? undefined : { y: 2, scale: 0.96 }}
                        disabled={controlsDisabled}
                        onClick={() => onSelectTradeCount(cnt)}
                        className={`btn-3d-key min-h-[44px] rounded-xl border font-mono-tabular text-sm font-bold focus-visible:outline-2 focus-visible:outline-[#00e5ff] disabled:cursor-not-allowed disabled:opacity-45 ${
                          isSelected
                            ? 'border-[#a855f7] bg-[#a855f7]/25 text-white shadow-[0_3px_0_#6b21a8,0_8px_20px_rgba(168,85,247,0.3)]'
                            : 'border-white/15 bg-[#111a30] text-slate-200 hover:border-[#a855f7]/65 hover:text-white'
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

          <AnimatePresence>
            {cooldownSeconds > 0 && (
              <motion.div
                initial={{ opacity: 0, scale: 0.95, y: 6 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.95, y: -4 }}
                className="overflow-hidden rounded-xl border border-[#a855f7]/50 bg-[#a855f7]/12 px-4 py-3 shadow-[0_10px_24px_rgba(168,85,247,0.18)]"
              >
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-xs font-semibold text-white">{t.cooldownLabel}</p>
                    <p className="text-xs text-purple-200/80">{t.cooldownWaitMsg}</p>
                  </div>
                  <span className="font-mono-tabular text-2xl font-extrabold text-[#00e5ff]">
                    {cooldownSeconds}s
                  </span>
                </div>
                <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-black/40">
                  <motion.div
                    initial={{ width: '100%' }}
                    animate={{ width: `${Math.min(100, (cooldownSeconds / 2) * 100)}%` }}
                    transition={{ duration: 0.35, ease: 'easeOut' }}
                    className="h-full bg-gradient-to-r from-[#a855f7] to-[#00e5ff]"
                  />
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>
        </>
      )}
    </motion.div>
  );
};
