import React, { useEffect, useRef, useState } from 'react';
import { Mic, MicOff, Power, Send, ShieldCheck, Volume2, VolumeX } from 'lucide-react';
import { BotChatMessage, Language, TradeAnalysisContext } from '../types/trading';
import { playSoundFx } from '../utils/soundFx';

interface LiveBotTalkPanelProps {
  lang: Language;
  lastTrade: TradeAnalysisContext | null;
  messages: BotChatMessage[];
  onAskQuestion: (text: string) => void;
  onSpeakReply: (text: string) => void;
  soundEnabled: boolean;
  talkActive: boolean;
  talkMuted: boolean;
  talkSecondsLeft: number;
  isThinking: boolean;
  talkError: string | null;
  onStartTalkSession: () => void;
  onMuteTalkSession: () => void;
  compact?: boolean;
}

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}

interface SpeechRecognitionResultLike {
  0: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionEventLike {
  results: ArrayLike<SpeechRecognitionResultLike>;
}

interface SpeechRecognitionInstance {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  maxAlternatives: number;
  onresult: ((ev: SpeechRecognitionEventLike) => void) | null;
  onerror: ((ev?: { error?: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort?: () => void;
}

type SpeechRecognitionCtor = new () => SpeechRecognitionInstance;

export const LiveBotTalkPanel: React.FC<LiveBotTalkPanelProps> = ({
  lang,
  lastTrade,
  messages,
  onAskQuestion,
  onSpeakReply,
  soundEnabled,
  talkActive,
  talkMuted,
  talkSecondsLeft,
  isThinking,
  talkError,
  onStartTalkSession,
  onMuteTalkSession,
  compact = false
}) => {
  const [input, setInput] = useState('');
  const [listening, setListening] = useState(false);
  const [micNote, setMicNote] = useState<string | null>(null);
  const listRef = useRef<HTMLDivElement | null>(null);
  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);
  const activeSessionRef = useRef(false);
  const onAskRef = useRef(onAskQuestion);

  onAskRef.current = onAskQuestion;
  const isLive = talkActive && !talkMuted && talkSecondsLeft > 0;
  activeSessionRef.current = isLive;

  useEffect(() => {
    if (listRef.current) {
      listRef.current.scrollTop = listRef.current.scrollHeight;
    }
  }, [messages.length, isThinking]);

  const stopMic = () => {
    try {
      recognitionRef.current?.abort?.();
      recognitionRef.current?.stop();
    } catch {
      // ignore mic cleanup errors
    }
    recognitionRef.current = null;
    setListening(false);
  };

  const startMic = () => {
    const win = window as unknown as {
      SpeechRecognition?: SpeechRecognitionCtor;
      webkitSpeechRecognition?: SpeechRecognitionCtor;
    };
    const Rec = win.SpeechRecognition || win.webkitSpeechRecognition;
    if (!Rec) {
      setMicNote(
        lang === 'bn'
          ? 'এই ব্রাউজারে লাইভ ভয়েস মাইক নেই—লিখে বা নিচের বাটনে ট্যাপ করুন (১০ সেকেন্ড লাইভ)।'
          : 'Voice mic unavailable in this browser—type or tap a quick question during the 10s live window.'
      );
      return;
    }

    stopMic();
    try {
      const rec = new Rec();
      rec.lang = lang === 'bn' ? 'bn-BD' : 'en-US';
      rec.interimResults = false;
      rec.continuous = false;
      rec.maxAlternatives = 1;

      rec.onresult = (ev) => {
        const spoken = ev.results?.[0]?.[0]?.transcript?.trim();
        if (spoken && activeSessionRef.current) {
          onAskRef.current(spoken);
        }
      };

      rec.onerror = (ev) => {
        const errCode = ev?.error || '';
        setListening(false);
        if (errCode === 'not-allowed' || errCode === 'service-not-allowed') {
          setMicNote(
            lang === 'bn'
              ? 'মাইক্রোফোন অনুমতি পাওয়া যায়নি—লিখে প্রশ্ন করুন।'
              : 'Microphone permission denied—type your trading question.'
          );
        }
      };

      rec.onend = () => {
        setListening(false);
        if (activeSessionRef.current) {
          window.setTimeout(() => {
            if (activeSessionRef.current && !recognitionRef.current) {
              startMic();
            }
          }, 180);
        }
      };

      recognitionRef.current = rec;
      setMicNote(null);
      setListening(true);
      rec.start();
    } catch {
      setListening(false);
    }
  };

  // Automatically start/stop live voice recognition in lockstep with the 10-second live gate
  useEffect(() => {
    if (isLive) {
      startMic();
    } else {
      stopMic();
    }
    return () => {
      stopMic();
    };
  }, [isLive, lang]);

  const handleSend = (raw?: string) => {
    if (!isLive || isThinking) return;
    const text = (raw ?? input).trim();
    if (!text) return;
    playSoundFx('select', soundEnabled);
    if (!raw) setInput('');
    onAskQuestion(text);
  };

  const handleToggleLiveSession = () => {
    if (isLive) {
      playSoundFx('select', soundEnabled);
      stopMic();
      onMuteTalkSession();
    } else {
      playSoundFx('orb', soundEnabled);
      onStartTalkSession();
    }
  };

  const quickQuestions =
    lang === 'bn'
      ? ['কেন এই ট্রেড নিলে?', 'মার্কেট ট্রেন্ড কী?', 'রিস্ক ম্যানেজমেন্ট বলো']
      : ['Why this trade?', 'Market trend?', 'Risk management tip'];

  const progressPct = Math.max(0, Math.min(100, (talkSecondsLeft / 10) * 100));

  return (
    <div className="space-y-2.5">
      {/* Gemini-Style 10s Live Voice Gate Banner */}
      <div
        className={`rounded-xl border p-2.5 transition-colors ${
          isLive
            ? 'border-[#22d3ee]/60 bg-gradient-to-r from-[#0b2342] via-[#131d44] to-[#1d123b]'
            : 'border-white/15 bg-[#080f1f]'
        }`}
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2">
            <span
              className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full border ${
                isLive
                  ? 'animate-pulse border-[#22d3ee] bg-[#22d3ee]/20 text-[#22d3ee] shadow-[0_0_14px_rgba(34,211,238,0.5)]'
                  : 'border-slate-600 bg-slate-800/70 text-slate-400'
              }`}
            >
              {isLive ? <Mic className="h-3.5 w-3.5" /> : <VolumeX className="h-3.5 w-3.5" />}
            </span>
            <div className="min-w-0">
              <p className="truncate text-[11px] font-extrabold text-white">
                {isLive
                  ? lang === 'bn'
                    ? `Gemini লাইভ চালু · ${talkSecondsLeft} সেকেন্ড বাকি`
                    : `Gemini Live Active · ${talkSecondsLeft}s left`
                  : lang === 'bn'
                  ? 'অটো মিউট হয়েছে (১০ সেকেন্ড শেষ)'
                  : 'Auto-Muted (10s window ended)'}
              </p>
              <p className="flex items-center gap-1 text-[9px] font-semibold text-[#8ab4e8]">
                <ShieldCheck className="h-3 w-3 shrink-0 text-[#34d399]" />
                <span className="truncate">
                  {lang === 'bn'
                    ? 'শুধু ট্রেডিং নিয়েই কথা বলে'
                    : 'Strictly trading topics only'}
                </span>
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleToggleLiveSession}
            className={`inline-flex shrink-0 items-center gap-1 rounded-lg border px-2.5 py-1.5 text-[10px] font-extrabold whitespace-nowrap transition-transform active:translate-y-0.5 ${
              isLive
                ? 'border-[#ef4444]/60 bg-[#ef4444]/20 text-[#fca5a5] hover:bg-[#ef4444]/30'
                : 'border-[#67e8f9]/70 bg-gradient-to-b from-[#38bdf8] to-[#0284c7] text-[#04101f] shadow-[0_2px_0_#0369a1]'
            }`}
          >
            <Power className="h-3 w-3" />
            <span>
              {isLive
                ? lang === 'bn'
                  ? `মিউট (${talkSecondsLeft}s)`
                  : `Mute (${talkSecondsLeft}s)`
                : lang === 'bn'
                ? 'আবার অন করুন (১০সে)'
                : 'Turn On (10s)'}
            </span>
          </button>
        </div>

        {/* 10s Countdown Bar */}
        <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-black/50">
          <div
            style={{ width: `${progressPct}%` }}
            className={`h-full transition-all duration-300 ${
              isLive
                ? 'bg-gradient-to-r from-[#22d3ee] via-[#38bdf8] to-[#a855f7]'
                : 'bg-slate-700'
            }`}
          />
        </div>
      </div>

      {lastTrade && (
        <div className="flex items-center justify-between gap-2 rounded-xl border border-[#22d3ee]/30 bg-[#081327] px-3 py-2 text-[11px]">
          <div className="min-w-0">
            <span className="font-mono-tabular font-bold text-slate-400">
              {lastTrade.direction} · {lastTrade.timeframe} · RSI {lastTrade.rsi}
            </span>
            <p className="truncate font-bold text-[#22d3ee]">
              {lang === 'bn'
                ? `কারণ: ${lastTrade.reason3Words}`
                : `Reason: ${lastTrade.reason3WordsEn}`}
            </p>
          </div>
          <button
            type="button"
            disabled={!isLive}
            onClick={() =>
              onSpeakReply(
                lang === 'bn'
                  ? `আমরা এই ${lastTrade.direction === 'UP' ? 'আপ' : 'ডাউন'} ট্রেডটা ${lastTrade.reason3Words} এর জন্য নিছি।`
                  : `We took this ${lastTrade.direction} trade for ${lastTrade.reason3WordsEn}.`
              )
            }
            className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-[#22d3ee]/35 bg-[#0f2647] px-2 py-1 text-[10px] font-bold text-[#67e8f9] hover:brightness-110 disabled:opacity-40"
            title={lang === 'bn' ? 'আবার শুনুন' : 'Replay voice'}
          >
            <Volume2 className="h-3 w-3" />
            <span>{lang === 'bn' ? 'শুনুন' : 'Hear'}</span>
          </button>
        </div>
      )}

      {/* Quick Trading Question Chips */}
      <div className="flex flex-wrap gap-1.5">
        {quickQuestions.map((q) => (
          <button
            key={q}
            type="button"
            disabled={!isLive || isThinking}
            onClick={() => handleSend(q)}
            className="whitespace-nowrap rounded-lg border border-[#a855f7]/40 bg-[#1a1336] px-2.5 py-1 text-[10px] font-bold text-[#e9d5ff] shadow-[0_2px_0_#090616] transition-transform hover:border-[#a855f7] active:translate-y-0.5 disabled:cursor-not-allowed disabled:opacity-40"
          >
            {q}
          </button>
        ))}
      </div>

      {/* Chat Messages */}
      <div
        ref={listRef}
        className={`${
          compact ? 'h-36' : 'h-44'
        } space-y-2 overflow-y-auto rounded-xl border border-white/10 bg-[#060c19] p-2.5 shadow-inner`}
      >
        {messages.map((m) => (
          <div
            key={m.id}
            className={`flex ${m.sender === 'user' ? 'justify-end' : 'justify-start'}`}
          >
            <div
              className={`max-w-[88%] rounded-xl px-3 py-2 text-xs leading-relaxed ${
                m.sender === 'user'
                  ? 'bg-gradient-to-b from-[#0ea5e9] to-[#0284c7] font-semibold text-white'
                  : 'border border-[#22d3ee]/25 bg-[#0f1d38] text-slate-100'
              }`}
            >
              {m.text}
            </div>
          </div>
        ))}
        {isThinking && (
          <div className="flex justify-start">
            <div className="rounded-xl border border-[#22d3ee]/30 bg-[#0f1d38] px-3 py-2 text-xs font-semibold text-[#67e8f9]">
              {lang === 'bn' ? 'Gemini ভাবছে...' : 'Gemini is thinking...'}
            </div>
          </div>
        )}
      </div>

      {talkError && (
        <p className="rounded-lg border border-[#ef4444]/40 bg-[#ef4444]/10 px-2.5 py-1.5 text-center text-[10px] font-semibold text-[#fca5a5]">
          {talkError}
        </p>
      )}

      {micNote && (
        <p className="text-center text-[10px] font-semibold text-[#fbbf24]">{micNote}</p>
      )}

      {/* Voice + Text Input Bar */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          handleSend();
        }}
        className="flex items-center gap-1.5"
      >
        <button
          type="button"
          onClick={() => {
            if (!isLive) {
              handleToggleLiveSession();
            } else if (listening) {
              stopMic();
            } else {
              startMic();
            }
          }}
          title={
            isLive
              ? lang === 'bn'
                ? 'মাইক্রোফোন চালু/বন্ধ'
                : 'Toggle mic'
              : lang === 'bn'
              ? '১০ সেকেন্ড লাইভ চালু করুন'
              : 'Start 10s live talk'
          }
          className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border transition-all active:translate-y-0.5 ${
            isLive && listening
              ? 'border-[#ef4444] bg-[#ef4444] text-white shadow-[0_0_16px_rgba(239,68,68,0.65)]'
              : isLive
              ? 'border-[#22d3ee]/60 bg-[#0d223d] text-[#22d3ee] hover:bg-[#133054]'
              : 'border-slate-700 bg-slate-900 text-slate-400 hover:border-[#22d3ee]/50 hover:text-[#22d3ee]'
          }`}
        >
          {isLive && listening ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
        </button>

        <input
          type="text"
          value={input}
          disabled={!isLive || isThinking}
          onChange={(e) => setInput(e.target.value)}
          placeholder={
            !isLive
              ? lang === 'bn'
                ? 'মিউট আছে — "আবার অন করুন (১০সে)" চাপুন'
                : 'Auto-muted — press Turn On (10s)'
              : listening
              ? lang === 'bn'
                ? `শুনছি (${talkSecondsLeft}s)... ট্রেডিং প্রশ্ন করুন`
                : `Listening (${talkSecondsLeft}s)... ask about trading`
              : lang === 'bn'
              ? 'ট্রেডিং নিয়ে প্রশ্ন লিখুন বা বলুন...'
              : 'Ask anything about trading...'
          }
          className="h-9 min-w-0 flex-1 rounded-xl border border-white/15 bg-[#060c19] px-3 text-xs text-white placeholder:text-slate-500 focus-visible:outline-2 focus-visible:outline-[#22d3ee] disabled:opacity-55"
        />

        <button
          type="submit"
          disabled={!isLive || isThinking}
          aria-label="Send"
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[#67e8f9]/60 bg-gradient-to-b from-[#38bdf8] to-[#0284c7] text-[#04101f] shadow-[0_2px_0_#0369a1] active:translate-y-0.5 disabled:opacity-45"
        >
          <Send className="h-4 w-4" />
        </button>
      </form>
    </div>
  );
};
