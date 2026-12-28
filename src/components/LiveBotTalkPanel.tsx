import React, { useEffect, useRef, useState } from 'react';
import { Mic, MicOff, Power, Send, ShieldCheck, Volume2, VolumeX } from 'lucide-react';
import type { GeminiLiveStatus } from '../hooks/useGeminiLive';
import { BotChatMessage, Language, TradeAnalysisContext } from '../types/trading';
import { playSoundFx } from '../utils/soundFx';
import { stopSpeaking } from '../utils/speech';

interface LiveBotTalkPanelProps {
  lang: Language;
  lastTrade: TradeAnalysisContext | null;
  messages: BotChatMessage[];
  onAskQuestion: (text: string, fromVoice?: boolean) => void;
  onAskAudio?: (audioBase64: string, mimeType: string) => void;
  onSpeakReply: (text: string) => void;
  soundEnabled: boolean;
  talkActive: boolean;
  talkMuted: boolean;
  talkSecondsLeft: number;
  isThinking: boolean;
  talkError: string | null;
  onStartTalkSession: (withMic?: boolean) => void;
  onMuteTalkSession: () => void;
  isScanning?: boolean;
  liveStatus?: GeminiLiveStatus;
  liveMicActive?: boolean;
  isLiveSpeaking?: boolean;
  liveError?: string | null;
  onToggleLiveMic?: () => void;
  micArmSeq?: number;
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
  onAskAudio,
  onSpeakReply,
  soundEnabled,
  talkActive,
  talkMuted,
  talkSecondsLeft,
  isThinking,
  talkError,
  onStartTalkSession,
  onMuteTalkSession,
  isScanning = false,
  liveStatus = 'idle',
  liveMicActive = false,
  isLiveSpeaking = false,
  liveError = null,
  onToggleLiveMic,
  micArmSeq = 0,
  compact = false
}) => {
  const [input, setInput] = useState('');
  const [fallbackListening, setFallbackListening] = useState(false);
  const [micNote, setMicNote] = useState<string | null>(null);
  const listRef = useRef<HTMLDivElement | null>(null);
  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);
  const lastConsumedArmSeqRef = useRef(0);
  const explicitlyMutedRef = useRef(false);
  const onAskRef = useRef(onAskQuestion);
  const onAskAudioRef = useRef(onAskAudio);

  onAskRef.current = onAskQuestion;
  onAskAudioRef.current = onAskAudio;
  const isLive = talkActive && !talkMuted;
  const usingNativeLive = liveStatus === 'connecting' || liveStatus === 'live';
  const listening = usingNativeLive ? liveMicActive : fallbackListening;

  useEffect(() => {
    if (listRef.current) {
      listRef.current.scrollTop = listRef.current.scrollHeight;
    }
  }, [messages, isThinking, isLiveSpeaking]);

  const fallbackRestartTimerRef = useRef<number | null>(null);
  const fatalMicErrRef = useRef(false);
  const speechRecNetworkFailedRef = useRef(false);
  const recStartedAtRef = useRef(0);
  const fastFailCountRef = useRef(0);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const vadCtxRef = useRef<AudioContext | null>(null);
  const vadTimerRef = useRef<number | null>(null);
  const mediaChunksRef = useRef<BlobPart[]>([]);
  const discardMediaRef = useRef(false);

  const clearFallbackRestartTimer = () => {
    if (fallbackRestartTimerRef.current !== null) {
      window.clearTimeout(fallbackRestartTimerRef.current);
      fallbackRestartTimerRef.current = null;
    }
  };

  const stopMediaRecorderCapture = (discard = true) => {
    if (vadTimerRef.current !== null) {
      window.clearInterval(vadTimerRef.current);
      vadTimerRef.current = null;
    }
    if (vadCtxRef.current) {
      try {
        void vadCtxRef.current.close();
      } catch {
        // Ignore AudioContext close errors
      }
      vadCtxRef.current = null;
    }
    discardMediaRef.current = discard;
    const mr = mediaRecorderRef.current;
    if (mr && mr.state !== 'inactive') {
      try {
        mr.stop();
      } catch {
        // Ignore MediaRecorder stop errors
      }
    } else {
      if (mediaStreamRef.current) {
        for (const tr of mediaStreamRef.current.getTracks()) {
          try {
            tr.stop();
          } catch {
            // Ignore track stop errors
          }
        }
        mediaStreamRef.current = null;
      }
      mediaRecorderRef.current = null;
      setFallbackListening(false);
    }
  };

  const stopFallbackMic = (discardMedia = true) => {
    clearFallbackRestartTimer();
    try {
      if (recognitionRef.current) {
        recognitionRef.current.onresult = null;
        recognitionRef.current.onerror = null;
        recognitionRef.current.onend = null;
        recognitionRef.current.abort?.();
        recognitionRef.current.stop();
      }
    } catch {
      // ignore mic cleanup errors
    }
    recognitionRef.current = null;
    stopMediaRecorderCapture(discardMedia);
  };

  const startGeminiAudioRecorder = async () => {
    if (explicitlyMutedRef.current || fatalMicErrRef.current) return;
    if (
      !navigator.mediaDevices ||
      !navigator.mediaDevices.getUserMedia ||
      typeof MediaRecorder === 'undefined'
    ) {
      setMicNote(
        lang === 'bn'
          ? 'মাইক পাওয়া যায়নি—মার্কেট ও চার্ট নিয়ে লিখে বা নিচের বাটনে ট্যাপ করুন।'
          : 'Voice mic unavailable—type or tap a quick market/chart question below.'
      );
      return;
    }

    stopFallbackMic(true);
    fatalMicErrRef.current = false;

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          channelCount: 1,
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true
        }
      });

      if (explicitlyMutedRef.current || fatalMicErrRef.current) {
        for (const t of stream.getTracks()) t.stop();
        return;
      }

      const preferredTypes = [
        'audio/webm;codecs=opus',
        'audio/webm',
        'audio/mp4',
        'audio/ogg;codecs=opus',
        'audio/ogg'
      ];
      let chosenType = '';
      for (const candidate of preferredTypes) {
        if (typeof MediaRecorder.isTypeSupported === 'function' && MediaRecorder.isTypeSupported(candidate)) {
          chosenType = candidate;
          break;
        }
      }

      const mr = chosenType
        ? new MediaRecorder(stream, { mimeType: chosenType })
        : new MediaRecorder(stream);

      mediaChunksRef.current = [];
      discardMediaRef.current = false;
      mediaStreamRef.current = stream;
      mediaRecorderRef.current = mr;

      const startedAt = Date.now();
      let heardSpeech = false;
      let lastSpeechAt = startedAt;

      try {
        const AudioCtx = window.AudioContext;
        const ctx = new AudioCtx();
        if (ctx.state === 'suspended') {
          void ctx.resume();
        }
        const src = ctx.createMediaStreamSource(stream);
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 1024;
        src.connect(analyser);
        vadCtxRef.current = ctx;

        const dataBuf = new Float32Array(analyser.fftSize);
        vadTimerRef.current = window.setInterval(() => {
          if (mediaRecorderRef.current !== mr || mr.state !== 'recording') return;
          analyser.getFloatTimeDomainData(dataBuf);
          let sumSq = 0;
          for (let i = 0; i < dataBuf.length; i++) {
            sumSq += dataBuf[i] * dataBuf[i];
          }
          const rms = Math.sqrt(sumSq / dataBuf.length);
          const now = Date.now();
          if (now - startedAt > 220 && rms > 0.015) {
            heardSpeech = true;
            lastSpeechAt = now;
          }
          if (heardSpeech && now - lastSpeechAt >= 1150) {
            stopMediaRecorderCapture(false);
          } else if (now - startedAt >= 12000) {
            stopMediaRecorderCapture(!heardSpeech);
          } else if (!heardSpeech && now - startedAt >= 8000) {
            setMicNote(
              lang === 'bn'
                ? 'কথা বলতে 🎤 বাটনে ক্লিক করুন বা নিচে লিখুন।'
                : 'Click 🎤 to speak or type below.'
            );
            stopMediaRecorderCapture(true);
          }
        }, 80);
      } catch {
        vadTimerRef.current = window.setInterval(() => {
          if (mediaRecorderRef.current !== mr || mr.state !== 'recording') return;
          if (Date.now() - startedAt >= 6500) {
            stopMediaRecorderCapture(false);
          }
        }, 250);
      }

      mr.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          mediaChunksRef.current.push(ev.data);
        }
      };

      mr.onstop = () => {
        if (vadTimerRef.current !== null) {
          window.clearInterval(vadTimerRef.current);
          vadTimerRef.current = null;
        }
        if (vadCtxRef.current) {
          try {
            void vadCtxRef.current.close();
          } catch {
            // Ignore
          }
          vadCtxRef.current = null;
        }
        if (mediaStreamRef.current === stream) {
          mediaStreamRef.current = null;
        }
        for (const tr of stream.getTracks()) {
          try {
            tr.stop();
          } catch {
            // Ignore
          }
        }
        if (mediaRecorderRef.current === mr) {
          mediaRecorderRef.current = null;
        }
        setFallbackListening(false);

        const shouldDiscard = discardMediaRef.current || explicitlyMutedRef.current;
        const chunks = mediaChunksRef.current;
        mediaChunksRef.current = [];
        if (shouldDiscard || chunks.length === 0) return;

        const actualMime = (mr.mimeType || chosenType || 'audio/webm').split(';')[0].trim() || 'audio/webm';
        const blob = new Blob(chunks, { type: actualMime });
        if (blob.size < 450) return;

        const reader = new FileReader();
        reader.onloadend = () => {
          const dataUrl = typeof reader.result === 'string' ? reader.result : '';
          const commaIdx = dataUrl.indexOf(',');
          const b64 = commaIdx !== -1 ? dataUrl.slice(commaIdx + 1) : '';
          if (b64 && !explicitlyMutedRef.current) {
            onAskAudioRef.current?.(b64, actualMime);
          }
        };
        reader.readAsDataURL(blob);
      };

      explicitlyMutedRef.current = false;
      setMicNote(null);
      setFallbackListening(true);
      mr.start(250);
    } catch (err) {
      setFallbackListening(false);
      const errName = err instanceof DOMException ? err.name : '';
      if (errName === 'NotAllowedError' || errName === 'PermissionDeniedError') {
        fatalMicErrRef.current = true;
        setMicNote(
          lang === 'bn'
            ? 'মাইক্রোফোন অনুমতি পাওয়া যায়নি—ব্রাউজার থেকে Allow করুন বা লিখে বলুন।'
            : 'Microphone permission denied—allow mic or type your command.'
        );
      } else if (errName === 'NotFoundError' || errName === 'DevicesNotFoundError') {
        fatalMicErrRef.current = true;
        setMicNote(
          lang === 'bn'
            ? 'মাইক্রোফোন ডিভাইস পাওয়া যায়নি—মাইক চেক করুন।'
            : 'No microphone device found.'
        );
      } else {
        setMicNote(
          lang === 'bn'
            ? 'কথা বলতে 🎤 বাটনে ক্লিক করুন বা নিচে লিখুন।'
            : 'Click 🎤 to speak or type below.'
        );
      }
    }
  };

  const startFallbackMic = () => {
    const win = window as unknown as {
      SpeechRecognition?: SpeechRecognitionCtor;
      webkitSpeechRecognition?: SpeechRecognitionCtor;
    };
    const Rec = win.SpeechRecognition || win.webkitSpeechRecognition;
    if (!Rec || speechRecNetworkFailedRef.current) {
      void startGeminiAudioRecorder();
      return;
    }

    stopFallbackMic(true);
    fatalMicErrRef.current = false;
    try {
      const rec = new Rec();
      rec.lang = lang === 'bn' ? 'bn-BD' : 'en-US';
      rec.interimResults = false;
      rec.continuous = false;
      rec.maxAlternatives = 1;
      recStartedAtRef.current = Date.now();
      let hadResult = false;
      let hadFatal = false;

      rec.onresult = (ev) => {
        hadResult = true;
        fastFailCountRef.current = 0;
        const spoken = ev.results?.[0]?.[0]?.transcript?.trim();
        stopFallbackMic(true);
        if (spoken && !explicitlyMutedRef.current) {
          onAskRef.current(spoken, true);
        }
      };

      rec.onerror = (ev) => {
        const errCode = ev?.error || '';
        setFallbackListening(false);
        if (errCode === 'not-allowed' || errCode === 'service-not-allowed') {
          hadFatal = true;
          fatalMicErrRef.current = true;
          setMicNote(
            lang === 'bn'
              ? 'মাইক্রোফোন অনুমতি পাওয়া যায়নি—ব্রাউজার থেকে Allow করুন বা লিখে বলুন।'
              : 'Microphone permission denied—allow mic or type your command.'
          );
        } else if (errCode === 'audio-capture') {
          hadFatal = true;
          fatalMicErrRef.current = true;
          setMicNote(
            lang === 'bn'
              ? 'মাইক্রোফোন ডিভাইস পাওয়া যায়নি—মাইক চেক করুন।'
              : 'No microphone device found.'
          );
        } else if (errCode === 'network') {
          hadFatal = true;
          speechRecNetworkFailedRef.current = true;
          setMicNote(null);
          stopFallbackMic(true);
          void startGeminiAudioRecorder();
        }
      };

      rec.onend = () => {
        recognitionRef.current = null;
        setFallbackListening(false);
        const elapsed = Date.now() - recStartedAtRef.current;
        if (
          !hadResult &&
          !hadFatal &&
          !fatalMicErrRef.current &&
          !explicitlyMutedRef.current &&
          talkActive &&
          !talkMuted &&
          liveStatus === 'fallback' &&
          !isScanning &&
          !isThinking
        ) {
          if (elapsed < 450) {
            fastFailCountRef.current += 1;
          } else {
            fastFailCountRef.current = 0;
          }
          if (fastFailCountRef.current < 4) {
            clearFallbackRestartTimer();
            fallbackRestartTimerRef.current = window.setTimeout(() => {
              fallbackRestartTimerRef.current = null;
              if (!explicitlyMutedRef.current && !fatalMicErrRef.current) {
                startFallbackMic();
              }
            }, 260);
          } else {
            setMicNote(
              lang === 'bn'
                ? 'কথা বলতে 🎤 বাটনে ক্লিক করুন বা নিচে লিখুন।'
                : 'Click 🎤 to speak or type below.'
            );
          }
        }
      };

      recognitionRef.current = rec;
      explicitlyMutedRef.current = false;
      setMicNote(null);
      setFallbackListening(true);
      rec.start();
    } catch {
      recognitionRef.current = null;
      setFallbackListening(false);
      void startGeminiAudioRecorder();
    }
  };

  useEffect(() => {
    if (micArmSeq === 0) {
      lastConsumedArmSeqRef.current = 0;
    }
    if (!isLive || liveStatus !== 'fallback' || isScanning) {
      stopFallbackMic();
      if (isScanning) {
        lastConsumedArmSeqRef.current = micArmSeq;
      }
      return;
    }
    explicitlyMutedRef.current = false;
    if (micArmSeq > lastConsumedArmSeqRef.current) {
      lastConsumedArmSeqRef.current = micArmSeq;
      fastFailCountRef.current = 0;
      startFallbackMic();
    }
  }, [isLive, liveStatus, isScanning, micArmSeq, lang]);

  useEffect(() => {
    return () => {
      stopFallbackMic();
    };
  }, []);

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
      explicitlyMutedRef.current = true;
      lastConsumedArmSeqRef.current = micArmSeq;
      playSoundFx('select', soundEnabled);
      stopFallbackMic();
      onMuteTalkSession();
    } else {
      explicitlyMutedRef.current = false;
      playSoundFx('orb', soundEnabled);
      onStartTalkSession(true);
    }
  };

  const handleMicButtonClick = () => {
    explicitlyMutedRef.current = false;
    fatalMicErrRef.current = false;
    if (!isLive) {
      playSoundFx('orb', soundEnabled);
      onStartTalkSession(true);
    } else if (usingNativeLive) {
      stopSpeaking();
      onToggleLiveMic?.();
    } else if (fallbackListening) {
      const activeMr = mediaRecorderRef.current;
      stopFallbackMic(!(activeMr && activeMr.state === 'recording'));
    } else {
      stopSpeaking();
      startFallbackMic();
    }
  };

  const quickQuestions =
    lang === 'bn'
      ? ['মার্কেট এনালাইজ করো', 'মার্কেট এনালাইজ করে ৩টা ট্রেড নাও', 'কেমন আছো বট?']
      : ['Analyze market', 'Analyze & take 3 trades', 'How is the chart?'];

  const progressPct = isLive ? 100 : 0;
  const combinedError = liveError || talkError;

  const liveHeadline = !isLive
    ? lang === 'bn'
      ? compact
        ? 'মিউট · অন করুন'
        : 'মিউট আছে · কমান্ড বা কথা বলতে অন করুন'
      : compact
      ? 'Muted · Turn On'
      : 'Muted · Turn On to Talk'
    : liveStatus === 'connecting'
    ? lang === 'bn'
      ? 'কানেক্ট হচ্ছে...'
      : 'Connecting...'
    : isLiveSpeaking
    ? lang === 'bn'
      ? compact
        ? 'TRADE LENS বলছে...'
        : 'TRADE LENS বাংলায় কথা বলছে...'
      : 'TRADE LENS Speaking...'
    : !listening
    ? lang === 'bn'
      ? compact
        ? 'লাইভ · বলতে 🎤 চাপুন'
        : 'লাইভ চালু · বলতে 🎤 ক্লিক করুন বা লিখুন'
      : compact
      ? 'Live · Click 🎤'
      : 'Live On · Click 🎤 or Type'
    : lang === 'bn'
    ? compact
      ? 'শুনছি · কথা বলুন'
      : 'শুনছি · বাংলায় যা খুশি কথা বা কমান্ড বলুন'
    : compact
    ? 'Listening · Live'
    : 'Listening · Speak Now';

  const lastBotOrUserMsg = messages.length > 0 ? messages[messages.length - 1] : null;

  if (compact) {
    return (
      <div className="space-y-1.5">
        {/* Ultra-Compact Live Voice Status + 10s Bar */}
        <div
          className={`rounded-lg border p-1.5 transition-colors ${
            isLive
              ? 'border-[#22d3ee]/60 bg-gradient-to-r from-[#0b2342] via-[#131d44] to-[#1d123b]'
              : 'border-white/15 bg-[#080f1f]'
          }`}
        >
          <div className="flex items-center justify-between gap-1.5">
            <div className="flex min-w-0 items-center gap-1.5">
              <span
                className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full border ${
                  isLive
                    ? isLiveSpeaking
                      ? 'animate-pulse border-[#a855f7] bg-[#a855f7]/25 text-[#e9d5ff]'
                      : 'animate-pulse border-[#22d3ee] bg-[#22d3ee]/20 text-[#22d3ee]'
                    : 'border-slate-600 bg-slate-800/70 text-slate-400'
                }`}
              >
                {isLive ? (
                  isLiveSpeaking ? (
                    <Volume2 className="h-2.5 w-2.5" />
                  ) : (
                    <Mic className="h-2.5 w-2.5" />
                  )
                ) : (
                  <VolumeX className="h-2.5 w-2.5" />
                )}
              </span>
              <p className="truncate text-[9.5px] font-extrabold text-white">{liveHeadline}</p>
            </div>

            <button
              type="button"
              onClick={handleToggleLiveSession}
              className={`inline-flex shrink-0 items-center gap-1 rounded-md border px-1.5 py-0.5 text-[8.5px] font-extrabold whitespace-nowrap transition-transform active:translate-y-0.5 ${
                isLive
                  ? 'border-[#ef4444]/60 bg-[#ef4444]/20 text-[#fca5a5]'
                  : 'border-[#67e8f9]/70 bg-gradient-to-b from-[#38bdf8] to-[#0284c7] text-[#04101f]'
              }`}
            >
              <Power className="h-2.5 w-2.5" />
              <span>
                {isLive
                  ? lang === 'bn'
                    ? 'মিউট'
                    : 'Mute'
                  : lang === 'bn'
                  ? 'অন করুন'
                  : 'Turn On'}
              </span>
            </button>
          </div>

          <div className="mt-1 h-1 w-full overflow-hidden rounded-full bg-black/50">
            <div
              style={{ width: `${progressPct}%` }}
              className={`h-full transition-all duration-300 ${
                isLive ? 'bg-gradient-to-r from-[#22d3ee] via-[#38bdf8] to-[#a855f7]' : 'bg-slate-700'
              }`}
            />
          </div>
        </div>

        {/* Single Compact Live Caption Strip */}
        {(isThinking || lastBotOrUserMsg) && (
          <div className="max-h-11 overflow-y-auto rounded-md border border-[#22d3ee]/25 bg-[#060c19] px-2 py-1 text-[9.5px] leading-snug text-slate-100">
            {isThinking ? (
              <span className="font-semibold text-[#67e8f9]">
                {lang === 'bn' ? 'TRADE LENS কাজ করছে...' : 'TRADE LENS working...'}
              </span>
            ) : (
              <span>{lastBotOrUserMsg?.text}</span>
            )}
          </div>
        )}

        {false && combinedError && (
          <p className="break-words rounded-md border border-[#ef4444]/40 bg-[#ef4444]/10 px-1.5 py-0.5 text-center text-[8px] font-semibold text-[#fca5a5]">
            {combinedError}
          </p>
        )}

        {false && micNote && (
          <p className="text-center text-[8.5px] font-semibold text-[#fbbf24]">{micNote}</p>
        )}

        {/* Compact Mic + Input Row */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            handleSend();
          }}
          className="flex items-center gap-1"
        >
          <button
            type="button"
            onClick={handleMicButtonClick}
            className={`flex h-6.5 w-6.5 shrink-0 items-center justify-center rounded-md border transition-all active:translate-y-0.5 ${
              isLive && listening
                ? 'border-[#ef4444] bg-[#ef4444] text-white'
                : isLive
                ? 'border-[#22d3ee]/60 bg-[#0d223d] text-[#22d3ee]'
                : 'border-slate-700 bg-slate-900 text-slate-400'
            }`}
          >
            {isLive && listening ? <MicOff className="h-3 w-3" /> : <Mic className="h-3 w-3" />}
          </button>

          <input
            type="text"
            value={input}
            disabled={!isLive || isThinking}
            onChange={(e) => setInput(e.target.value)}
            placeholder={
              !isLive
                ? lang === 'bn'
                  ? 'মিউট — অন করুন'
                  : 'Muted — Turn On'
                : listening
                ? lang === 'bn'
                  ? 'শুনছি (মার্কেট/চার্ট)...'
                  : 'Listening (Market/Chart)...'
                : lang === 'bn'
                ? 'মার্কেট/চার্ট নিয়ে বলুন বা লিখুন...'
                : 'Ask about market or chart...'
            }
            className="h-6.5 min-w-0 flex-1 rounded-md border border-white/15 bg-[#060c19] px-2 text-[9.5px] text-white placeholder:text-slate-500 focus-visible:outline-2 focus-visible:outline-[#22d3ee] disabled:opacity-55"
          />

          <button
            type="submit"
            disabled={!isLive || isThinking}
            aria-label="Send"
            className="flex h-6.5 w-6.5 shrink-0 items-center justify-center rounded-md border border-[#67e8f9]/60 bg-gradient-to-b from-[#38bdf8] to-[#0284c7] text-[#04101f] active:translate-y-0.5 disabled:opacity-45"
          >
            <Send className="h-3 w-3" />
          </button>
        </form>
      </div>
    );
  }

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
        <div className="flex items-center justify-between gap-1.5">
          <div className="flex min-w-0 items-center gap-1.5">
            <span
              className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full border ${
                isLive
                  ? isLiveSpeaking
                    ? 'animate-pulse border-[#a855f7] bg-[#a855f7]/25 text-[#e9d5ff] shadow-[0_0_14px_rgba(168,85,247,0.65)]'
                    : 'animate-pulse border-[#22d3ee] bg-[#22d3ee]/20 text-[#22d3ee] shadow-[0_0_12px_rgba(34,211,238,0.5)]'
                  : 'border-slate-600 bg-slate-800/70 text-slate-400'
              }`}
            >
              {isLive ? (
                isLiveSpeaking ? (
                  <Volume2 className="h-3 w-3" />
                ) : (
                  <Mic className="h-3 w-3" />
                )
              ) : (
                <VolumeX className="h-3 w-3" />
              )}
            </span>
            <div className="min-w-0">
              <p className="truncate text-[11px] font-extrabold text-white">
                {liveHeadline}
              </p>
              <p className="flex items-center gap-1 text-[9px] font-semibold text-[#8ab4e8]">
                <ShieldCheck className="h-2.5 w-2.5 shrink-0 text-[#34d399]" />
                <span className="truncate">
                  {lang === 'bn'
                    ? 'মার্কেট ও চার্ট কথোপকথন · মিউট না করা পর্যন্ত চালু'
                    : 'Market & chart chat · Active until manually muted'}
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
            <Power className="h-2.5 w-2.5" />
            <span>
              {isLive
                ? lang === 'bn'
                  ? 'মিউট'
                  : 'Mute'
                : lang === 'bn'
                ? 'কথা অন করুন'
                : 'Turn On'}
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
        <div className="flex items-center justify-between gap-1.5 rounded-lg border border-[#22d3ee]/30 bg-[#081327] px-3 py-2 text-[11px]">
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
            className="inline-flex shrink-0 items-center gap-1 rounded-md border border-[#22d3ee]/35 bg-[#0f2647] px-2 py-1 text-[10px] font-bold text-[#67e8f9] hover:brightness-110 disabled:opacity-40"
            title={lang === 'bn' ? 'আবার শুনুন' : 'Replay voice'}
          >
            <Volume2 className="h-3 w-3" />
            <span>{lang === 'bn' ? 'শুনুন' : 'Hear'}</span>
          </button>
        </div>
      )}

      {/* Quick Trading Question Chips */}
      <div className="flex flex-wrap gap-1">
        {quickQuestions.map((q) => (
          <button
            key={q}
            type="button"
            disabled={!isLive || isThinking}
            onClick={() => handleSend(q)}
            className="whitespace-nowrap rounded-md border border-[#a855f7]/40 bg-[#1a1336] px-2.5 py-1 text-[10px] font-bold text-[#e9d5ff] shadow-[0_2px_0_#090616] transition-transform hover:border-[#a855f7] active:translate-y-0.5 disabled:cursor-not-allowed disabled:opacity-40"
          >
            {q}
          </button>
        ))}
      </div>

      {/* Chat Messages */}
      <div
        ref={listRef}
        className="h-44 space-y-2 overflow-y-auto rounded-lg border border-white/10 bg-[#060c19] p-2.5 shadow-inner"
      >
        {messages.map((m) => (
          <div
            key={m.id}
            className={`flex ${m.sender === 'user' ? 'justify-end' : 'justify-start'}`}
          >
            <div
              className={`max-w-[90%] rounded-lg px-3 py-2 text-xs leading-relaxed ${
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
            <div className="rounded-lg border border-[#22d3ee]/30 bg-[#0f1d38] px-3 py-2 text-xs font-semibold text-[#67e8f9]">
              {lang === 'bn' ? 'TRADE LENS ভাবছে...' : 'TRADE LENS is thinking...'}
            </div>
          </div>
        )}
      </div>

      {false && combinedError && (
        <p className="rounded-lg border border-[#ef4444]/40 bg-[#ef4444]/10 px-2 py-1 text-center text-[9.5px] font-semibold text-[#fca5a5]">
          {combinedError}
        </p>
      )}

      {false && micNote && (
        <p className="text-center text-[9.5px] font-semibold text-[#fbbf24]">{micNote}</p>
      )}

      {/* Voice + Text Input Bar */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          handleSend();
        }}
        className="flex items-center gap-1"
      >
        <button
          type="button"
          onClick={handleMicButtonClick}
          title={
            isLive
              ? lang === 'bn'
                ? 'মাইক্রোফোন চালু/বন্ধ'
                : 'Toggle mic'
              : lang === 'bn'
              ? 'লাইভ কথা চালু করুন'
              : 'Start live talk'
          }
          className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border transition-all active:translate-y-0.5 ${
            isLive && listening
              ? 'border-[#ef4444] bg-[#ef4444] text-white shadow-[0_0_12px_rgba(239,68,68,0.65)]'
              : isLive
              ? 'border-[#22d3ee]/60 bg-[#0d223d] text-[#22d3ee] hover:bg-[#133054]'
              : 'border-slate-700 bg-slate-900 text-slate-400 hover:border-[#22d3ee]/50 hover:text-[#22d3ee]'
          }`}
        >
          {isLive && listening ? <MicOff className="h-3.5 w-3.5" /> : <Mic className="h-3.5 w-3.5" />}
        </button>

        <input
          type="text"
          value={input}
          disabled={!isLive || isThinking}
          onChange={(e) => setInput(e.target.value)}
          placeholder={
            !isLive
              ? lang === 'bn'
                ? 'মিউট আছে — "কথা অন করুন" চাপুন'
                : 'Muted — Turn On to talk'
              : listening
              ? lang === 'bn'
                ? 'শুনছি — মার্কেট বা চার্ট নিয়ে বলুন...'
                : 'Listening — talk about market or chart...'
              : lang === 'bn'
              ? 'মার্কেট বা ট্রেডিং চার্ট নিয়ে প্রশ্ন লিখুন...'
              : 'Ask about market or trading chart...'
          }
          className="h-9 min-w-0 flex-1 rounded-lg border border-white/15 bg-[#060c19] px-3 text-xs text-white placeholder:text-slate-500 focus-visible:outline-2 focus-visible:outline-[#22d3ee] disabled:opacity-55"
        />

        <button
          type="submit"
          disabled={!isLive || isThinking}
          aria-label="Send"
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[#67e8f9]/60 bg-gradient-to-b from-[#38bdf8] to-[#0284c7] text-[#04101f] shadow-[0_2px_0_#0369a1] active:translate-y-0.5 disabled:opacity-45"
        >
          <Send className="h-3.5 w-3.5" />
        </button>
      </form>
    </div>
  );
};

