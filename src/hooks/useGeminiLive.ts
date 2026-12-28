import { useCallback, useEffect, useRef, useState } from 'react';
import { Language, TradeAnalysisContext } from '../types/trading';
import { formatKeyTails } from '../utils/apiKeyHistory';
import {
  buildDirectTradingSystemInstruction,
  DIRECT_TRADING_TOOL_DECLARATIONS,
  isNonFallbackAuthOrQuotaError
} from '../utils/directGeminiClient';

export type GeminiLiveStatus = 'idle' | 'connecting' | 'live' | 'fallback' | 'error';

export interface LiveToolCall {
  id?: string;
  name: string;
  args: Record<string, unknown>;
}

export interface LiveToolResponseItem {
  id?: string;
  name: string;
  response: Record<string, unknown>;
}

export interface LiveCurrentStateContext {
  asset?: string;
  price?: number | string;
  timeframe?: string;
  tradeCount?: number;
  autoTrade?: boolean;
  tradeAmount?: number;
  candleSummary?: string;
  screenShareState?: 'display' | 'dom' | 'off';
}

interface UseGeminiLiveOptions {
  apiKey: string;
  lang: Language;
  lastTrade: TradeAnalysisContext | null;
  currentState?: LiveCurrentStateContext | null;
  onUserTranscript: (chunk: string) => void;
  onBotTranscript: (chunk: string) => void;
  onToolCall?: (calls: LiveToolCall[]) => Promise<LiveToolResponseItem[]>;
  onTurnComplete?: () => void;
  onSpeechActivity?: () => void;
}

function downsampleFloat32To16kPcmBase64(
  input: Float32Array,
  sourceSampleRate: number
): { base64: string; rms: number } {
  const targetRate = 16000;
  let samples: Float32Array;
  if (sourceSampleRate === targetRate || sourceSampleRate <= 0) {
    samples = input;
  } else {
    const ratio = sourceSampleRate / targetRate;
    const outLength = Math.max(1, Math.round(input.length / ratio));
    samples = new Float32Array(outLength);
    for (let i = 0; i < outLength; i++) {
      const idx = i * ratio;
      const idx0 = Math.floor(idx);
      const idx1 = Math.min(input.length - 1, idx0 + 1);
      const frac = idx - idx0;
      samples[i] = input[idx0] * (1 - frac) + input[idx1] * frac;
    }
  }

  let sumSq = 0;
  const pcm = new Int16Array(samples.length);
  for (let i = 0; i < samples.length; i++) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    sumSq += s * s;
    pcm[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
  }
  const rms = samples.length > 0 ? Math.sqrt(sumSq / samples.length) : 0;

  const bytes = new Uint8Array(pcm.buffer);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return { base64: btoa(binary), rms };
}

function decodeBase64PcmToFloat32(base64: string): { float32: Float32Array; rms: number } {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  const int16 = new Int16Array(bytes.buffer, bytes.byteOffset, Math.floor(bytes.byteLength / 2));
  const float32 = new Float32Array(int16.length);
  let sumSq = 0;
  for (let i = 0; i < int16.length; i++) {
    const v = int16[i] / 32768;
    float32[i] = v;
    sumSq += v * v;
  }
  const rms = int16.length > 0 ? Math.sqrt(sumSq / int16.length) : 0;
  return { float32, rms };
}

export function useGeminiLive({
  apiKey,
  lang,
  lastTrade,
  currentState,
  onUserTranscript,
  onBotTranscript,
  onToolCall,
  onTurnComplete,
  onSpeechActivity
}: UseGeminiLiveOptions) {
  const [liveStatus, setLiveStatus] = useState<GeminiLiveStatus>('idle');
  const [micActive, setMicActive] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [liveError, setLiveError] = useState<string | null>(null);
  const [audioLevel, setAudioLevel] = useState(0);

  const wsRef = useRef<WebSocket | null>(null);
  const wsModeRef = useRef<'proxy' | 'direct'>('proxy');
  const readyRef = useRef(false);
  const activeRef = useRef(false);
  const hasFatalLiveErrorRef = useRef(false);
  const pendingMicStartRef = useRef(false);
  const connectTimerRef = useRef<number | null>(null);
  const micStreamRef = useRef<MediaStream | null>(null);
  const inputCtxRef = useRef<AudioContext | null>(null);
  const processorRef = useRef<ScriptProcessorNode | null>(null);
  const outputCtxRef = useRef<AudioContext | null>(null);
  const nextStartTimeRef = useRef<number>(0);
  const activeSourcesRef = useRef<Set<AudioBufferSourceNode>>(new Set());
  const lastLevelTickRef = useRef<number>(0);
  const lastActivityTickRef = useRef<number>(0);

  const apiKeyRef = useRef(apiKey);
  apiKeyRef.current = apiKey;
  const langRef = useRef(lang);
  langRef.current = lang;
  const lastTradeRef = useRef(lastTrade);
  lastTradeRef.current = lastTrade;
  const currentStateRef = useRef(currentState ?? null);
  currentStateRef.current = currentState ?? null;
  const onUserTranscriptRef = useRef(onUserTranscript);
  onUserTranscriptRef.current = onUserTranscript;
  const onBotTranscriptRef = useRef(onBotTranscript);
  onBotTranscriptRef.current = onBotTranscript;
  const onToolCallRef = useRef(onToolCall);
  onToolCallRef.current = onToolCall;
  const onTurnCompleteRef = useRef(onTurnComplete);
  onTurnCompleteRef.current = onTurnComplete;
  const onSpeechActivityRef = useRef(onSpeechActivity);
  onSpeechActivityRef.current = onSpeechActivity;

  const updateAudioLevel = useCallback((rms: number, minIntervalMs = 55) => {
    const now = performance.now();
    if (now - lastLevelTickRef.current < minIntervalMs) return;
    lastLevelTickRef.current = now;
    const normalized = Math.max(0, Math.min(1, rms * 5.5));
    setAudioLevel(normalized);
  }, []);

  const stopOutputPlayback = useCallback(() => {
    for (const src of activeSourcesRef.current) {
      try {
        src.stop();
        src.disconnect();
      } catch {
        // Ignore already stopped sources
      }
    }
    activeSourcesRef.current.clear();
    nextStartTimeRef.current = 0;
    setIsSpeaking(false);
    setAudioLevel(0);
  }, []);

  const stopMicCapture = useCallback(() => {
    if (processorRef.current) {
      try {
        processorRef.current.onaudioprocess = null;
        processorRef.current.disconnect();
      } catch {
        // Ignore
      }
      processorRef.current = null;
    }
    if (micStreamRef.current) {
      for (const track of micStreamRef.current.getTracks()) {
        try {
          track.stop();
        } catch {
          // Ignore
        }
      }
      micStreamRef.current = null;
    }
    if (inputCtxRef.current) {
      try {
        void inputCtxRef.current.close();
      } catch {
        // Ignore
      }
      inputCtxRef.current = null;
    }
    setMicActive(false);
  }, []);

  const clearConnectTimer = useCallback(() => {
    if (connectTimerRef.current !== null) {
      window.clearTimeout(connectTimerRef.current);
      connectTimerRef.current = null;
    }
  }, []);

  const stopLive = useCallback(() => {
    activeRef.current = false;
    readyRef.current = false;
    hasFatalLiveErrorRef.current = false;
    pendingMicStartRef.current = false;
    clearConnectTimer();
    stopMicCapture();
    stopOutputPlayback();

    if (wsRef.current) {
      const ws = wsRef.current;
      wsRef.current = null;
      try {
        if (ws.readyState === WebSocket.OPEN && wsModeRef.current === 'proxy') {
          ws.send(JSON.stringify({ type: 'stop' }));
        }
        ws.close();
      } catch {
        // Ignore
      }
    }
    wsModeRef.current = 'proxy';

    if (outputCtxRef.current) {
      try {
        void outputCtxRef.current.close();
      } catch {
        // Ignore
      }
      outputCtxRef.current = null;
    }

    setAudioLevel(0);
    setLiveStatus('idle');
  }, [clearConnectTimer, stopMicCapture, stopOutputPlayback]);

  const schedulePcmPlayback = useCallback(
    (base64Audio: string) => {
      const outputCtx = outputCtxRef.current;
      if (!outputCtx || !activeRef.current) return;

      if (outputCtx.state === 'suspended') {
        void outputCtx.resume();
      }

      const { float32: floatSamples, rms } = decodeBase64PcmToFloat32(base64Audio);
      if (floatSamples.length === 0) return;

      const buffer = outputCtx.createBuffer(1, floatSamples.length, 24000);
      buffer.getChannelData(0).set(floatSamples);

      const source = outputCtx.createBufferSource();
      source.buffer = buffer;
      source.connect(outputCtx.destination);

      const nowTime = outputCtx.currentTime;
      const startAt =
        nextStartTimeRef.current <= nowTime ? nowTime + 0.012 : nextStartTimeRef.current;
      source.start(startAt);
      nextStartTimeRef.current = startAt + buffer.duration;

      activeSourcesRef.current.add(source);
      setIsSpeaking(true);
      updateAudioLevel(rms, 45);

      source.onended = () => {
        activeSourcesRef.current.delete(source);
        if (activeSourcesRef.current.size === 0) {
          setIsSpeaking(false);
          setAudioLevel(0);
        }
      };
    },
    [updateAudioLevel]
  );

  const startMicCapture = useCallback(async () => {
    if (!activeRef.current) return;
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setLiveError(
        langRef.current === 'bn'
          ? 'মাইক্রোফোন সাপোর্ট পাওয়া যায়নি—লিখে কথা বলুন।'
          : 'Microphone unavailable—type to talk with TRADE LENS Live.'
      );
      return;
    }

    stopMicCapture();

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          channelCount: 1,
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true
        }
      });

      if (!activeRef.current) {
        for (const t of stream.getTracks()) t.stop();
        return;
      }

      const AudioCtx = window.AudioContext;
      let inputCtx: AudioContext;
      try {
        inputCtx = new AudioCtx({ sampleRate: 16000 });
      } catch {
        inputCtx = new AudioCtx();
      }
      if (inputCtx.state === 'suspended') {
        await inputCtx.resume();
      }

      const source = inputCtx.createMediaStreamSource(stream);
      // 1024-sample buffer (~64ms at 16kHz) minimizes turn-taking delay while remaining stable
      const processor = inputCtx.createScriptProcessor(1024, 1, 1);
      const silentGain = inputCtx.createGain();
      silentGain.gain.value = 0;

      processor.onaudioprocess = (ev) => {
        const ws = wsRef.current;
        if (!activeRef.current || !readyRef.current || !ws || ws.readyState !== WebSocket.OPEN) {
          return;
        }
        const raw = ev.inputBuffer.getChannelData(0);
        const { base64, rms } = downsampleFloat32To16kPcmBase64(raw, inputCtx.sampleRate);
        if (activeSourcesRef.current.size === 0) {
          updateAudioLevel(rms, 55);
        }
        if (rms > 0.018) {
          const now = performance.now();
          if (now - lastActivityTickRef.current > 350) {
            lastActivityTickRef.current = now;
            onSpeechActivityRef.current?.();
          }
        }
        if (wsModeRef.current === 'direct') {
          ws.send(
            JSON.stringify({
              realtimeInput: {
                mediaChunks: [{ mimeType: 'audio/pcm;rate=16000', data: base64 }]
              }
            })
          );
        } else {
          ws.send(JSON.stringify({ type: 'audio', audio: base64 }));
        }
      };

      source.connect(processor);
      processor.connect(silentGain);
      silentGain.connect(inputCtx.destination);

      micStreamRef.current = stream;
      inputCtxRef.current = inputCtx;
      processorRef.current = processor;
      setMicActive(true);
      setLiveError(null);
    } catch {
      setMicActive(false);
      setLiveError(
        langRef.current === 'bn'
          ? 'মাইক্রোফোন অনুমতি পাওয়া যায়নি—লিখে বা চিপস ট্যাপ করে কথা বলুন।'
          : 'Microphone permission denied—type or tap quick prompts.'
      );
    }
  }, [stopMicCapture, updateAudioLevel]);

  const startLive = useCallback(
    (withMic = true) => {
      stopLive();
      const activeTokens = (apiKeyRef.current || '')
        .split(/[\s,;]+/)
        .map((k) => k.trim())
        .filter(Boolean);
      if (activeTokens.length === 0) {
        setLiveError(
          '[HTTP 400 / MISSING_KEY] কোনো User TRADE LENS API Key পাওয়া যায়নি। সেটিংস থেকে আপনার নিজের Key দিন।'
        );
        setLiveStatus('error');
        return;
      }

      activeRef.current = true;
      readyRef.current = false;
      hasFatalLiveErrorRef.current = false;
      pendingMicStartRef.current = Boolean(withMic);
      setLiveError(null);
      setLiveStatus('connecting');

      try {
        const outCtx = new window.AudioContext({ sampleRate: 24000 });
        if (outCtx.state === 'suspended') {
          void outCtx.resume();
        }
        outputCtxRef.current = outCtx;
        nextStartTimeRef.current = 0;
      } catch {
        // Ignore output AudioContext creation errors
      }

      const openDirectLiveSocket = (tokens: string[], keyIdx: number) => {
        if (!activeRef.current || keyIdx >= tokens.length) {
          readyRef.current = false;
          stopMicCapture();
          setLiveStatus('fallback');
          return;
        }

        const candidateKey = tokens[keyIdx];
        wsModeRef.current = 'direct';
        const directUrl = `wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContent?key=${encodeURIComponent(candidateKey)}`;
        console.log(
          '[TRADE LENS][Client] Direct Gemini Live connecting with user key ending in:',
          `...${candidateKey.slice(-4)}`
        );

        let dws: WebSocket;
        try {
          dws = new WebSocket(directUrl);
        } catch {
          readyRef.current = false;
          stopMicCapture();
          setLiveStatus('fallback');
          return;
        }

        wsRef.current = dws;
        clearConnectTimer();
        connectTimerRef.current = window.setTimeout(() => {
          connectTimerRef.current = null;
          if (!activeRef.current || readyRef.current || wsRef.current !== dws) return;
          try {
            dws.close();
          } catch {
            // Ignore
          }
          if (wsRef.current === dws) wsRef.current = null;
          readyRef.current = false;
          stopMicCapture();
          setLiveStatus('fallback');
        }, 5500);

        dws.onopen = () => {
          if (!activeRef.current || wsRef.current !== dws) {
            try {
              dws.close();
            } catch {
              // Ignore
            }
            return;
          }
          try {
            dws.send(
              JSON.stringify({
                setup: {
                  model: 'models/gemini-4-live',
                  generationConfig: {
                    responseModalities: ['AUDIO'],
                    speechConfig: {
                      voiceConfig: {
                        prebuiltVoiceConfig: { voiceName: 'Zephyr' }
                      }
                    }
                  },
                  systemInstruction: {
                    parts: [
                      {
                        text: buildDirectTradingSystemInstruction(
                          langRef.current,
                          lastTradeRef.current,
                          currentStateRef.current
                        )
                      }
                    ]
                  },
                  tools: [{ functionDeclarations: DIRECT_TRADING_TOOL_DECLARATIONS }],
                  inputAudioTranscription: {},
                  outputAudioTranscription: {}
                }
              })
            );
          } catch {
            readyRef.current = false;
            stopMicCapture();
            setLiveStatus('fallback');
          }
        };

        const handleDirectText = (jsonStr: string) => {
          if (!activeRef.current || wsRef.current !== dws) return;
          let parsed: {
            setupComplete?: unknown;
            toolCall?: { functionCalls?: Array<{ id?: string; name?: string; args?: Record<string, unknown> }> };
            serverContent?: {
              inputTranscription?: { text?: string };
              outputTranscription?: { text?: string };
              modelTurn?: { parts?: Array<{ inlineData?: { data?: string } }> };
              interrupted?: boolean;
              turnComplete?: boolean;
            };
          };
          try {
            parsed = JSON.parse(jsonStr) as typeof parsed;
          } catch {
            return;
          }

          if (parsed.setupComplete && !readyRef.current) {
            clearConnectTimer();
            readyRef.current = true;
            setLiveStatus('live');
            if (pendingMicStartRef.current) {
              pendingMicStartRef.current = false;
              void startMicCapture();
            }
          }

          const toolCalls = parsed.toolCall?.functionCalls;
          if (Array.isArray(toolCalls) && toolCalls.length > 0) {
            const normalizedCalls: LiveToolCall[] = toolCalls
              .filter((c): c is { id?: string; name: string; args?: Record<string, unknown> } =>
                Boolean(c && typeof c.name === 'string')
              )
              .map((c) => ({
                id: c.id,
                name: c.name,
                args: (c.args && typeof c.args === 'object' ? c.args : {}) as Record<string, unknown>
              }));

            if (normalizedCalls.length > 0) {
              const shouldStopMic = normalizedCalls.some((c) => {
                if (
                  c.name === 'place_manual_trade' ||
                  c.name === 'change_market' ||
                  c.name === 'set_trade_settings'
                ) {
                  return true;
                }
                if (c.name === 'scan_market') {
                  const rawAuto = c.args?.autoTrade;
                  const rawCnt = Number(c.args?.tradeCount);
                  return typeof rawAuto === 'boolean' ? rawAuto : Number.isFinite(rawCnt) && rawCnt >= 1;
                }
                return false;
              });
              if (shouldStopMic) {
                pendingMicStartRef.current = false;
                stopMicCapture();
              }
              if (onToolCallRef.current) {
                void onToolCallRef.current(normalizedCalls)
                  .then((responses) => {
                    if (
                      wsRef.current === dws &&
                      dws.readyState === WebSocket.OPEN &&
                      activeRef.current
                    ) {
                      dws.send(
                        JSON.stringify({
                          toolResponse: {
                            functionResponses: responses.map((r) => ({
                              id: r.id,
                              name: r.name,
                              response: r.response || {}
                            }))
                          }
                        })
                      );
                    }
                  })
                  .catch(() => {
                    // Ignore tool response send failure
                  });
              }
            }
          }

          const sc = parsed.serverContent;
          if (sc) {
            if (sc.inputTranscription?.text) {
              onSpeechActivityRef.current?.();
              onUserTranscriptRef.current(sc.inputTranscription.text);
            }
            if (sc.outputTranscription?.text) {
              onSpeechActivityRef.current?.();
              onBotTranscriptRef.current(sc.outputTranscription.text);
            }
            for (const part of sc.modelTurn?.parts ?? []) {
              if (part.inlineData?.data) {
                schedulePcmPlayback(part.inlineData.data);
              }
            }
            if (sc.interrupted) {
              stopOutputPlayback();
              onTurnCompleteRef.current?.();
            }
            if (sc.turnComplete) {
              onTurnCompleteRef.current?.();
            }
          }
        };

        dws.onmessage = (event) => {
          if (!activeRef.current || wsRef.current !== dws) return;
          if (typeof event.data === 'string') {
            handleDirectText(event.data);
          } else if (typeof Blob !== 'undefined' && event.data instanceof Blob) {
            void event.data.text().then(handleDirectText).catch(() => {});
          } else if (typeof ArrayBuffer !== 'undefined' && event.data instanceof ArrayBuffer) {
            try {
              handleDirectText(new TextDecoder().decode(event.data));
            } catch {
              // Ignore binary decode error
            }
          }
        };

        dws.onerror = () => {
          clearConnectTimer();
          if (!activeRef.current || hasFatalLiveErrorRef.current || wsRef.current !== dws) return;
          if (!readyRef.current && keyIdx + 1 < tokens.length) {
            try {
              dws.close();
            } catch {
              // Ignore
            }
            openDirectLiveSocket(tokens, keyIdx + 1);
            return;
          }
          readyRef.current = false;
          stopMicCapture();
          setLiveStatus('fallback');
        };

        dws.onclose = (ev) => {
          clearConnectTimer();
          if (!activeRef.current || hasFatalLiveErrorRef.current || wsRef.current !== dws) return;
          const reason = ev?.reason || '';
          if (!readyRef.current && reason && isNonFallbackAuthOrQuotaError(reason)) {
            if (keyIdx + 1 < tokens.length) {
              openDirectLiveSocket(tokens, keyIdx + 1);
              return;
            }
            hasFatalLiveErrorRef.current = true;
            readyRef.current = false;
            stopMicCapture();
            setLiveError(reason);
            setLiveStatus('error');
            return;
          }
          readyRef.current = false;
          stopMicCapture();
          setLiveStatus('fallback');
        };
      };

      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const host = window.location.host;
      const isStaticOrServerlessHost =
        !host ||
        window.location.protocol === 'file:' ||
        window.location.protocol === 'blob:' ||
        window.location.protocol === 'data:' ||
        host.toLowerCase().endsWith('.vercel.app');

      if (isStaticOrServerlessHost) {
        openDirectLiveSocket(activeTokens, 0);
        return;
      }

      wsModeRef.current = 'proxy';
      const ws = new WebSocket(`${proto}//${host}/ws/gemini-live`);
      wsRef.current = ws;

      const fallbackToDirectOrRest = () => {
        if (!activeRef.current || hasFatalLiveErrorRef.current) return;
        if (!readyRef.current) {
          openDirectLiveSocket(activeTokens, 0);
          return;
        }
        readyRef.current = false;
        stopMicCapture();
        setLiveStatus('fallback');
      };

      clearConnectTimer();
      connectTimerRef.current = window.setTimeout(() => {
        connectTimerRef.current = null;
        if (!activeRef.current || readyRef.current || wsRef.current !== ws) return;
        try {
          ws.close();
        } catch {
          // Ignore
        }
        if (wsRef.current === ws) {
          wsRef.current = null;
        }
        openDirectLiveSocket(activeTokens, 0);
      }, 4500);

      ws.onopen = () => {
        if (!activeRef.current || wsRef.current !== ws) {
          ws.close();
          return;
        }
        console.log(
          '[TRADE LENS][Client] /ws/gemini-live (gemini-4-live) calling Gemini with user key ending in:',
          formatKeyTails(apiKeyRef.current)
        );
        ws.send(
          JSON.stringify({
            type: 'start',
            apiKey: apiKeyRef.current,
            apiKeys: activeTokens,
            lang: langRef.current,
            lastTrade: lastTradeRef.current,
            currentState: currentStateRef.current
          })
        );
      };

      ws.onmessage = (event) => {
        if (!activeRef.current || wsRef.current !== ws) return;
        let msg: {
          type?: string;
          data?: string;
          text?: string;
          error?: string;
          calls?: LiveToolCall[];
        } = {};
        try {
          msg = JSON.parse(String(event.data || '{}')) as typeof msg;
        } catch {
          return;
        }

        if (msg.type === 'ready') {
          clearConnectTimer();
          if (!readyRef.current) {
            readyRef.current = true;
            setLiveStatus('live');
            if (pendingMicStartRef.current) {
              pendingMicStartRef.current = false;
              void startMicCapture();
            }
          }
          return;
        }

        if (msg.type === 'toolCall' && Array.isArray(msg.calls) && msg.calls.length > 0) {
          const shouldStopMic = msg.calls.some((c) => {
            if (
              c.name === 'place_manual_trade' ||
              c.name === 'change_market' ||
              c.name === 'set_trade_settings'
            ) {
              return true;
            }
            if (c.name === 'scan_market') {
              const rawAuto = c.args?.autoTrade;
              const rawCnt = Number(c.args?.tradeCount);
              return typeof rawAuto === 'boolean' ? rawAuto : Number.isFinite(rawCnt) && rawCnt >= 1;
            }
            return false;
          });
          if (shouldStopMic) {
            pendingMicStartRef.current = false;
            stopMicCapture();
          }
          if (onToolCallRef.current) {
            void onToolCallRef.current(msg.calls)
              .then((responses) => {
                if (
                  wsRef.current === ws &&
                  ws.readyState === WebSocket.OPEN &&
                  activeRef.current
                ) {
                  ws.send(JSON.stringify({ type: 'toolResponse', responses }));
                }
              })
              .catch(() => {
                // Ignore tool response send failure
              });
          }
          return;
        }

        if (msg.type === 'audio' && msg.data) {
          schedulePcmPlayback(msg.data);
          return;
        }

        if (msg.type === 'inputTranscript' && msg.text) {
          onSpeechActivityRef.current?.();
          onUserTranscriptRef.current(msg.text);
          return;
        }

        if (msg.type === 'outputTranscript' && msg.text) {
          onSpeechActivityRef.current?.();
          onBotTranscriptRef.current(msg.text);
          return;
        }

        if (msg.type === 'interrupted') {
          stopOutputPlayback();
          onTurnCompleteRef.current?.();
          return;
        }

        if (msg.type === 'turnComplete') {
          onTurnCompleteRef.current?.();
          return;
        }

        if (msg.type === 'error') {
          clearConnectTimer();
          const errText = msg.error || '[HTTP 500] TRADE LENS Live error';
          console.warn('[TRADE LENS][Client] /ws/gemini-live error:', errText);
          const isKeyOrQuotaError = isNonFallbackAuthOrQuotaError(errText);

          readyRef.current = false;
          stopMicCapture();

          if (isKeyOrQuotaError) {
            hasFatalLiveErrorRef.current = true;
            setLiveError(errText);
            if (activeRef.current) {
              setLiveStatus('error');
            }
          } else {
            setLiveError(null);
            fallbackToDirectOrRest();
          }
          return;
        }

        if (msg.type === 'closed') {
          clearConnectTimer();
          if (activeRef.current && !hasFatalLiveErrorRef.current) {
            fallbackToDirectOrRest();
          }
        }
      };

      ws.onerror = () => {
        clearConnectTimer();
        if (!activeRef.current || hasFatalLiveErrorRef.current || wsRef.current !== ws) return;
        fallbackToDirectOrRest();
      };

      ws.onclose = () => {
        clearConnectTimer();
        if (!activeRef.current || hasFatalLiveErrorRef.current || wsRef.current !== ws) return;
        fallbackToDirectOrRest();
      };
    },
    [
      clearConnectTimer,
      schedulePcmPlayback,
      startMicCapture,
      stopLive,
      stopMicCapture,
      stopOutputPlayback
    ]
  );

  const sendLiveText = useCallback(
    (text: string): boolean => {
      const clean = text.trim();
      const ws = wsRef.current;
      if (
        !clean ||
        !activeRef.current ||
        !readyRef.current ||
        !ws ||
        ws.readyState !== WebSocket.OPEN
      ) {
        return false;
      }
      stopOutputPlayback();
      if (wsModeRef.current === 'direct') {
        ws.send(JSON.stringify({ realtimeInput: { text: clean } }));
      } else {
        ws.send(JSON.stringify({ type: 'text', text: clean }));
      }
      return true;
    },
    [stopOutputPlayback]
  );

  const sendVideoFrame = useCallback((base64: string, mimeType = 'image/jpeg'): boolean => {
    const ws = wsRef.current;
    if (
      !base64 ||
      !activeRef.current ||
      !readyRef.current ||
      !ws ||
      ws.readyState !== WebSocket.OPEN
    ) {
      return false;
    }
    try {
      if (wsModeRef.current === 'direct') {
        ws.send(
          JSON.stringify({
            realtimeInput: {
              mediaChunks: [{ mimeType, data: base64 }]
            }
          })
        );
      } else {
        ws.send(JSON.stringify({ type: 'video', data: base64, mimeType }));
      }
      return true;
    } catch {
      return false;
    }
  }, []);

  const requestMicOn = useCallback(() => {
    if (!activeRef.current) return;
    if (readyRef.current) {
      pendingMicStartRef.current = false;
      void startMicCapture();
    } else {
      pendingMicStartRef.current = true;
    }
  }, [startMicCapture]);

  const toggleMic = useCallback(() => {
    if (!activeRef.current) return;
    if (micActive) {
      pendingMicStartRef.current = false;
      stopMicCapture();
    } else {
      requestMicOn();
    }
  }, [micActive, requestMicOn, stopMicCapture]);

  useEffect(() => {
    return () => {
      stopLive();
    };
  }, [stopLive]);

  return {
    liveStatus,
    micActive,
    isSpeaking,
    audioLevel,
    liveError,
    startLive,
    stopLive,
    stopMicCapture,
    requestMicOn,
    toggleMic,
    sendLiveText,
    sendVideoFrame
  };
}
