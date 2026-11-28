import React, { useEffect, useRef, useState } from 'react';
import { Mic, MicOff, Send, Volume2 } from 'lucide-react';
import { BotChatMessage, Language, TradeAnalysisContext } from '../types/trading';
import { playSoundFx } from '../utils/soundFx';

interface LiveBotTalkPanelProps {
  lang: Language;
  lastTrade: TradeAnalysisContext | null;
  messages: BotChatMessage[];
  onAskQuestion: (text: string) => void;
  onSpeakReply: (text: string) => void;
  soundEnabled: boolean;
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
  maxAlternatives: number;
  onresult: ((ev: SpeechRecognitionEventLike) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

type SpeechRecognitionCtor = new () => SpeechRecognitionInstance;

export const LiveBotTalkPanel: React.FC<LiveBotTalkPanelProps> = ({
  lang,
  lastTrade,
  messages,
  onAskQuestion,
  onSpeakReply,
  soundEnabled,
  compact = false
}) => {
  const [input, setInput] = useState('');
  const [listening, setListening] = useState(false);
  const [micNote, setMicNote] = useState<string | null>(null);
  const listRef = useRef<HTMLDivElement | null>(null);
  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);

  useEffect(() => {
    if (listRef.current) {
      listRef.current.scrollTop = listRef.current.scrollHeight;
    }
  }, [messages.length]);

  useEffect(() => {
    return () => {
      try {
        recognitionRef.current?.stop();
      } catch {
        // ignore cleanup
      }
    };
  }, []);

  const handleSend = (raw?: string) => {
    const text = (raw ?? input).trim();
    if (!text) return;
    playSoundFx('select', soundEnabled);
    if (!raw) setInput('');
    onAskQuestion(text);
  };

  const handleToggleMic = () => {
    playSoundFx('orb', soundEnabled);
    if (listening && recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {
        // ignore
      }
      setListening(false);
      return;
    }

    const win = window as unknown as {
      SpeechRecognition?: SpeechRecognitionCtor;
      webkitSpeechRecognition?: SpeechRecognitionCtor;
    };
    const Rec = win.SpeechRecognition || win.webkitSpeechRecognition;
    if (!Rec) {
      setMicNote(
        lang === 'bn'
          ? 'এই ব্রাউজারে লাইভ ভয়েস মাইক সাপোর্ট নেই—লিখে বা নিচের বাটনে ট্যাপ করে প্রশ্ন করুন।'
          : 'Voice mic is unavailable in this browser—type or tap a quick question.'
      );
      window.setTimeout(() => setMicNote(null), 3200);
      return;
    }

    try {
      const rec = new Rec();
      rec.lang = lang === 'bn' ? 'bn-BD' : 'en-US';
      rec.interimResults = false;
      rec.maxAlternatives = 1;
      rec.onresult = (ev) => {
        const spoken = ev.results?.[0]?.[0]?.transcript?.trim();
        if (spoken) {
          onAskQuestion(spoken);
        }
      };
      rec.onerror = () => {
        setListening(false);
        setMicNote(
          lang === 'bn'
            ? 'মাইক্রোফোন অনুমতি পাওয়া যায়নি। লিখে প্রশ্ন করুন।'
            : 'Microphone permission denied. Please type your question.'
        );
        window.setTimeout(() => setMicNote(null), 2800);
      };
      rec.onend = () => {
        setListening(false);
      };
      recognitionRef.current = rec;
      setListening(true);
      setMicNote(null);
      rec.start();
    } catch {
      setListening(false);
    }
  };

  const quickQuestions =
    lang === 'bn'
      ? ['কেন এই ট্রেড নিলে?', 'মার্কেট ট্রেন্ড কী?', 'উইন চান্স কেমন?']
      : ['Why this trade?', 'Market trend?', 'Win chance?'];

  return (
    <div className="space-y-2.5">
      {lastTrade && (
        <div className="flex items-center justify-between gap-2 rounded-xl border border-[#22d3ee]/30 bg-[#081327] px-3 py-2 text-[11px]">
          <div className="min-w-0">
            <span className="font-mono-tabular font-bold text-slate-400">
              {lastTrade.direction} · {lastTrade.timeframe}
            </span>
            <p className="truncate font-bold text-[#22d3ee]">
              {lang === 'bn'
                ? `কারণ: ${lastTrade.reason3Words}`
                : `Reason: ${lastTrade.reason3WordsEn}`}
            </p>
          </div>
          <button
            type="button"
            onClick={() =>
              onSpeakReply(
                lang === 'bn'
                  ? `আমরা এই ${lastTrade.direction === 'UP' ? 'আপ' : 'ডাউন'} ট্রেডটা ${lastTrade.reason3Words} এর জন্য নিছি।`
                  : `We took this ${lastTrade.direction} trade for ${lastTrade.reason3WordsEn}.`
              )
            }
            className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-[#22d3ee]/35 bg-[#0f2647] px-2 py-1 text-[10px] font-bold text-[#67e8f9] hover:brightness-110"
            title={lang === 'bn' ? 'আবার শুনুন' : 'Replay voice'}
          >
            <Volume2 className="h-3 w-3" />
            <span>{lang === 'bn' ? 'শুনুন' : 'Hear'}</span>
          </button>
        </div>
      )}

      {/* Quick Question Chips */}
      <div className="flex flex-wrap gap-1.5">
        {quickQuestions.map((q) => (
          <button
            key={q}
            type="button"
            onClick={() => handleSend(q)}
            className="whitespace-nowrap rounded-lg border border-[#a855f7]/40 bg-[#1a1336] px-2.5 py-1 text-[10px] font-bold text-[#e9d5ff] shadow-[0_2px_0_#090616] transition-transform hover:border-[#a855f7] active:translate-y-0.5"
          >
            {q}
          </button>
        ))}
      </div>

      {/* Chat Messages */}
      <div
        ref={listRef}
        className={`${
          compact ? 'h-40' : 'h-48'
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
      </div>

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
          onClick={handleToggleMic}
          title={lang === 'bn' ? 'ভয়েস দিয়ে কথা বলুন' : 'Speak live'}
          className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border transition-all active:translate-y-0.5 ${
            listening
              ? 'border-[#ef4444] bg-[#ef4444] text-white shadow-[0_0_16px_rgba(239,68,68,0.65)]'
              : 'border-[#22d3ee]/40 bg-[#0d223d] text-[#22d3ee] hover:bg-[#133054]'
          }`}
        >
          {listening ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
        </button>

        <input
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder={
            listening
              ? lang === 'bn'
                ? 'শুনছি... কথা বলুন'
                : 'Listening...'
              : lang === 'bn'
              ? 'কেন ট্রেড নিলো জিজ্ঞাসা করুন...'
              : 'Ask why this trade was taken...'
          }
          className="h-9 min-w-0 flex-1 rounded-xl border border-white/15 bg-[#060c19] px-3 text-xs text-white placeholder:text-slate-500 focus-visible:outline-2 focus-visible:outline-[#22d3ee]"
        />

        <button
          type="submit"
          aria-label="Send"
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[#67e8f9]/60 bg-gradient-to-b from-[#38bdf8] to-[#0284c7] text-[#04101f] shadow-[0_2px_0_#0369a1] active:translate-y-0.5"
        >
          <Send className="h-4 w-4" />
        </button>
      </form>
    </div>
  );
};
