import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  Brain,
  Cloud,
  Database,
  Mic,
  MicOff,
  RefreshCw,
  Settings,
  Volume2
} from 'lucide-react';
import type { GeminiLiveStatus } from '../hooks/useGeminiLive';
import { BotChatMessage, Language, TradeAnalysisContext } from '../types/trading';
import { playSoundFx } from '../utils/soundFx';

interface HoloAssistantStageProps {
  lang: Language;
  hasApiAccess: boolean;
  talkActive: boolean;
  talkMuted: boolean;
  liveStatus: GeminiLiveStatus;
  micActive: boolean;
  isSpeaking: boolean;
  audioLevel: number;
  isBotThinking: boolean;
  isScanning: boolean;
  liveError: string | null;
  talkError: string | null;
  soundEnabled: boolean;
  lastTrade: TradeAnalysisContext | null;
  messages: BotChatMessage[];
  onTogglePower: () => void;
  onToggleMic: () => void;
  onSendMessage: (text: string) => void;
  onOpenMemory: () => void;
  onOpenSettings: () => void;
  onOpenDatabase: () => void;
  onOpenCloudExport: () => void;
  onSyncTerminal: () => void;
  memoryCount: number;
}

interface HoloParticle {
  x: number;
  y: number;
  baseAlpha: number;
  radius: number;
  phase: number;
  zone: 'head' | 'hair' | 'shoulder' | 'ambient';
}

function buildSilhouetteParticles(): HoloParticle[] {
  const particles: HoloParticle[] = [];
  const pushPoint = (
    x: number,
    y: number,
    zone: HoloParticle['zone'],
    radius = 1.1,
    alpha = 0.75
  ) => {
    particles.push({
      x,
      y,
      zone,
      radius,
      baseAlpha: alpha,
      phase: (x * 17 + y * 31) % (Math.PI * 2)
    });
  };

  // Crown & face outline + subtle facial stardust
  for (let i = 0; i < 90; i++) {
    const t = (i / 90) * Math.PI * 2;
    const rx = 0.145;
    const ry = 0.185;
    const x = 0.5 + Math.cos(t) * rx + (Math.sin(i * 3.1) * 0.008);
    const y = 0.38 + Math.sin(t) * ry;
    pushPoint(x, y, 'head', 1.15, 0.85);
  }

  // Facial contour & eyes hint (minimal starry silhouette)
  for (let i = 0; i < 75; i++) {
    const u = ((i * 73) % 100) / 100;
    const v = ((i * 37) % 100) / 100;
    const angle = u * Math.PI * 2;
    const dist = Math.sqrt(v) * 0.125;
    const x = 0.5 + Math.cos(angle) * dist * 0.92;
    const y = 0.39 + Math.sin(angle) * dist * 1.15;
    pushPoint(x, y, 'head', 0.85, 0.25 + v * 0.28);
  }

  // Flowing hair strands on left & right matching holographic silhouette
  for (let strand = 0; strand < 18; strand++) {
    const side = strand % 2 === 0 ? -1 : 1;
    const offset = Math.floor(strand / 2);
    for (let step = 0; step < 34; step++) {
      const p = step / 33;
      const startAngle = side * (0.2 + offset * 0.16);
      const x =
        0.5 +
        side * (0.04 + offset * 0.022 + Math.sin(p * 3.4 + offset) * 0.045 + p * 0.14);
      const y = 0.18 + Math.abs(startAngle) * 0.04 + p * 0.58;
      if (x > 0.08 && x < 0.92 && y < 0.84) {
        pushPoint(x, y, 'hair', p < 0.25 ? 1.3 : 1.05, 0.55 + (1 - p) * 0.38);
      }
    }
  }

  // Neck and shoulders particle mesh
  for (let i = 0; i < 240; i++) {
    const u = ((i * 53) % 100) / 100;
    const v = ((i * 89) % 100) / 100;
    const y = 0.57 + v * 0.39;
    const halfWidth = v < 0.24 ? 0.075 + v * 0.35 : 0.16 + (v - 0.24) * 0.44;
    const x = 0.5 + (u - 0.5) * 2 * Math.min(0.42, halfWidth);
    const edgeFactor = Math.abs(u - 0.5) * 2;
    pushPoint(x, y, 'shoulder', edgeFactor > 0.75 ? 1.35 : 0.95, 0.28 + edgeFactor * 0.62);
  }

  // Ambient stardust sparkles
  for (let i = 0; i < 65; i++) {
    const x = 0.06 + (((i * 61) % 97) / 97) * 0.88;
    const y = 0.06 + (((i * 83) % 97) / 97) * 0.88;
    pushPoint(x, y, 'ambient', 0.9, 0.22 + ((i * 19) % 45) / 100);
  }

  return particles;
}

export const HoloAssistantStage: React.FC<HoloAssistantStageProps> = ({
  lang,
  hasApiAccess,
  talkActive,
  talkMuted,
  liveStatus,
  micActive,
  isSpeaking,
  audioLevel,
  isBotThinking,
  isScanning,
  liveError,
  talkError,
  soundEnabled,
  lastTrade,
  messages,
  onTogglePower,
  onToggleMic,
  onSendMessage,
  onOpenMemory,
  onOpenSettings,
  onOpenDatabase,
  onOpenCloudExport,
  onSyncTerminal,
  memoryCount
}) => {
  const [input, setInput] = useState('');
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const particles = useMemo(() => buildSilhouetteParticles(), []);

  const isLiveOn = talkActive && !talkMuted;
  const activeEnergyRef = useRef({ isLiveOn, isSpeaking, micActive, audioLevel, isScanning });
  activeEnergyRef.current = { isLiveOn, isSpeaking, micActive, audioLevel, isScanning };

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;
    const start = performance.now();
    const reduceMotion =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    const render = (now: number) => {
      const rect = canvas.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const width = Math.max(180, Math.round(rect.width * dpr));
      const height = Math.max(220, Math.round(rect.height * dpr));
      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
      }

      ctx.clearRect(0, 0, width, height);
      const t = reduceMotion ? 0 : (now - start) / 1000;
      const state = activeEnergyRef.current;
      const energy = state.isLiveOn
        ? 0.45 + state.audioLevel * 0.75 + (state.isSpeaking ? 0.35 : 0)
        : 0.18;

      // Subtle emerald aura behind silhouette
      const grad = ctx.createRadialGradient(
        width * 0.5,
        height * 0.45,
        width * 0.04,
        width * 0.5,
        height * 0.48,
        width * 0.56
      );
      grad.addColorStop(0, `rgba(0, 255, 136, ${0.14 + energy * 0.16})`);
      grad.addColorStop(0.55, `rgba(16, 185, 129, ${0.06 + energy * 0.08})`);
      grad.addColorStop(1, 'rgba(2, 8, 5, 0)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, width, height);

      // Draw holographic figure outline glow
      ctx.save();
      ctx.strokeStyle = `rgba(52, 255, 165, ${state.isLiveOn ? 0.72 : 0.42})`;
      ctx.lineWidth = (state.isLiveOn ? 1.8 : 1.2) * dpr;
      ctx.shadowColor = '#00ff88';
      ctx.shadowBlur = (state.isLiveOn ? 16 : 8) * dpr;
      ctx.beginPath();
      ctx.ellipse(width * 0.5, height * 0.38, width * 0.135, height * 0.175, 0, 0, Math.PI * 2);
      ctx.stroke();

      // Shoulders contour arc
      ctx.beginPath();
      ctx.moveTo(width * 0.12, height * 0.96);
      ctx.quadraticCurveTo(width * 0.18, height * 0.67, width * 0.42, height * 0.63);
      ctx.quadraticCurveTo(width * 0.45, height * 0.56, width * 0.44, height * 0.52);
      ctx.moveTo(width * 0.88, height * 0.96);
      ctx.quadraticCurveTo(width * 0.82, height * 0.67, width * 0.58, height * 0.63);
      ctx.quadraticCurveTo(width * 0.55, height * 0.56, width * 0.56, height * 0.52);
      ctx.stroke();
      ctx.restore();

      // Draw cosmic particle cloud
      for (const p of particles) {
        const driftX =
          p.zone === 'hair'
            ? Math.sin(t * 2.1 + p.phase) * (1.8 + energy * 3.5) * dpr
            : Math.sin(t * 1.1 + p.phase) * 0.8 * dpr;
        const driftY = Math.cos(t * 1.4 + p.phase) * 1.0 * dpr;
        const px = p.x * width + driftX;
        const py = p.y * height + driftY;
        const twinkle = 0.7 + 0.3 * Math.sin(t * 2.8 + p.phase);
        const alpha = Math.min(1, p.baseAlpha * twinkle * (state.isLiveOn ? 1.18 : 0.88));

        ctx.fillStyle =
          p.zone === 'ambient'
            ? `rgba(110, 231, 183, ${alpha})`
            : `rgba(52, 255, 162, ${alpha})`;
        ctx.beginPath();
        ctx.arc(px, py, p.radius * dpr * (p.zone === 'hair' && state.isSpeaking ? 1.18 : 1), 0, Math.PI * 2);
        ctx.fill();
      }

      if (!reduceMotion) {
        rafId = window.requestAnimationFrame(render);
      }
    };

    rafId = window.requestAnimationFrame(render);
    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, [particles]);

  const handleFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = input.trim();
    if (!clean) return;
    playSoundFx('select', soundEnabled);
    setInput('');
    onSendMessage(clean);
  };

  const combinedError = liveError || talkError;
  const lastMsg = messages.length > 0 ? messages[messages.length - 1] : null;
  const waveformBars = 23;

  const statusLabel = !hasApiAccess
    ? lang === 'bn'
      ? 'সেটিংস থেকে API Key দিন'
      : 'Add API Key in Settings'
    : !isLiveOn
    ? lang === 'bn'
      ? 'ট্রেড লেন্স অফ · অন করতে সুইচ চাপুন'
      : 'Standby · Switch ON to talk'
    : liveStatus === 'connecting'
    ? lang === 'bn'
      ? 'TRADE LENS Live কানেক্ট হচ্ছে...'
      : 'Connecting TRADE LENS Live...'
    : isSpeaking
    ? lang === 'bn'
      ? 'উত্তর দিচ্ছে... (কথা বললে থামবে)'
      : 'Speaking... (speak anytime to interrupt)'
    : isBotThinking
    ? lang === 'bn'
      ? 'চিন্তা করছে...'
      : 'Thinking...'
    : micActive || liveStatus === 'fallback'
    ? lang === 'bn'
      ? 'শুনছি... সরাসরি বলুন'
      : 'Listening... Speak now'
    : lang === 'bn'
    ? 'প্রস্তুত · বলুন বা লিখুন'
    : 'Ready · Speak or type';

  const quickPrompts =
    lang === 'bn'
      ? ['মার্কেট স্ক্যান করো', 'BTC তে যাও', 'কেন এই ট্রেড নিলে?']
      : ['Scan market', 'Switch to BTC', 'Why this trade?'];

  return (
    <section className="relative flex flex-col justify-between overflow-hidden rounded-3xl border border-[#10b981]/50 bg-[#020805] p-4 shadow-[0_0_45px_rgba(16,185,129,0.16),inset_0_1px_0_rgba(110,231,183,0.18)] sm:p-5">
      {/* Ambient Emerald Silk Wave Backdrop */}
      <svg
        aria-hidden="true"
        viewBox="0 0 600 260"
        preserveAspectRatio="none"
        className="pointer-events-none absolute inset-x-0 bottom-0 h-44 w-full opacity-55"
      >
        <defs>
          <linearGradient id="emeraldWaveGrad" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor="#059669" stopOpacity="0.1" />
            <stop offset="50%" stopColor="#00ff88" stopOpacity="0.65" />
            <stop offset="100%" stopColor="#059669" stopOpacity="0.1" />
          </linearGradient>
        </defs>
        <path
          d="M0 190 Q150 120 300 175 T600 140 L600 260 L0 260 Z"
          fill="url(#emeraldWaveGrad)"
          opacity="0.14"
        />
        <path
          d="M0 180 C140 120, 260 220, 420 155 C510 120, 560 145, 600 130"
          fill="none"
          stroke="url(#emeraldWaveGrad)"
          strokeWidth="1.5"
        />
        <path
          d="M0 205 C160 155, 310 230, 470 175 C540 150, 575 170, 600 160"
          fill="none"
          stroke="url(#emeraldWaveGrad)"
          strokeWidth="1.1"
          opacity="0.7"
        />
      </svg>

      {/* Top Center Power Pill Toggle (Exact match to "Maya: ON" in mockup) */}
      <div className="relative z-10 flex items-center justify-center">
        <button
          type="button"
          onClick={() => {
            playSoundFx('orb', soundEnabled);
            onTogglePower();
          }}
          aria-pressed={isLiveOn}
          className={`group inline-flex items-center gap-3 rounded-full border px-4 py-1.5 transition-all active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-[#00ff88] ${
            isLiveOn
              ? 'border-[#00ff88]/80 bg-[#041d11]/95 shadow-[0_0_24px_rgba(0,255,136,0.32)]'
              : 'border-[#10b981]/35 bg-[#04120b]/90 hover:border-[#10b981]/65'
          }`}
        >
          <span className="text-sm font-semibold tracking-wide text-white whitespace-nowrap">
            Trade Lens: <span className={isLiveOn ? 'text-[#4ade80]' : 'text-slate-400'}>{isLiveOn ? 'ON' : 'OFF'}</span>
          </span>
          <span
            className={`relative flex h-6 w-11 items-center rounded-full border p-0.5 transition-colors ${
              isLiveOn
                ? 'border-[#4ade80] bg-[#10b981]'
                : 'border-white/20 bg-black/70'
            }`}
          >
            <span
              className={`h-4.5 w-4.5 rounded-full bg-white shadow-md transition-transform duration-200 ${
                isLiveOn ? 'translate-x-5 shadow-[0_0_10px_#ffffff]' : 'translate-x-0 bg-slate-300'
              }`}
            />
          </span>
        </button>
      </div>

      {/* Middle Stage: Left Vertical Icon Rail + Center Holographic AI Frame */}
      <div className="relative z-10 mt-4 flex items-stretch gap-3.5 sm:gap-4">
        {/* Left Vertical Rail */}
        <div className="flex shrink-0 flex-col items-center justify-between py-1">
          <div className="flex flex-col items-center gap-3">
            {[
              {
                id: 'db',
                icon: Database,
                label: lang === 'bn' ? 'ডাটাবেস' : 'Database',
                onClick: onOpenDatabase
              },
              {
                id: 'cloud',
                icon: Cloud,
                label: lang === 'bn' ? 'ক্লাউড' : 'Cloud',
                onClick: onOpenCloudExport
              },
              {
                id: 'sync',
                icon: RefreshCw,
                label: lang === 'bn' ? 'সিঙ্ক' : 'Sync',
                onClick: onSyncTerminal
              },
              {
                id: 'settings',
                icon: Settings,
                label: lang === 'bn' ? 'সেটিংস' : 'Settings',
                onClick: onOpenSettings
              }
            ].map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    playSoundFx('select', soundEnabled);
                    item.onClick();
                  }}
                  className="group flex flex-col items-center gap-1 focus-visible:outline-2 focus-visible:outline-[#00ff88]"
                >
                  <span className="flex h-10 w-10 items-center justify-center rounded-full border border-[#10b981]/55 bg-[#04140c]/90 text-[#34d399] shadow-[0_0_14px_rgba(16,185,129,0.2)] transition-all group-hover:border-[#00ff88] group-hover:text-[#00ff88] group-hover:shadow-[0_0_18px_rgba(0,255,136,0.4)]">
                    <Icon className="h-4 w-4" />
                  </span>
                  <span className="text-[10px] font-medium text-slate-300 group-hover:text-[#6ee7b7]">
                    {item.label}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Glowing Memory Square Tile (exact match to Screen 1 & 2 bottom-left) */}
          <button
            type="button"
            onClick={() => {
              playSoundFx('orb', soundEnabled);
              onOpenMemory();
            }}
            className="mt-3 flex w-14 flex-col items-center justify-center gap-1 rounded-2xl border border-[#00ff88]/80 bg-[#042414]/95 px-2 py-2.5 text-[#4ade80] shadow-[0_0_22px_rgba(0,255,136,0.32),inset_0_1px_0_rgba(167,243,208,0.3)] transition-all hover:scale-[1.03] hover:border-[#6ee7b7] active:scale-95 focus-visible:outline-2 focus-visible:outline-[#00ff88]"
          >
            <Brain className="h-5 w-5" />
            <span className="text-[10px] font-semibold text-white">
              {lang === 'bn' ? 'মেমোরি' : 'Memory'}
            </span>
            <span className="font-mono-tabular text-[9px] text-[#6ee7b7]">{memoryCount}</span>
          </button>
        </div>

        {/* Center Hologram Portrait + Active Ripple Arcs */}
        <div className="relative flex min-w-0 flex-1 flex-col items-center justify-center">
          <div className="relative w-full max-w-[290px]">
            {/* Concentric Sonar Ripples on Left & Right when Active (Screen 2) */}
            {isLiveOn && (
              <>
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute top-1/2 -left-3 h-36 w-8 -translate-y-1/2 rounded-l-full border-l-2 border-[#00ff88]/70 opacity-80 shadow-[-6px_0_16px_rgba(0,255,136,0.45)]"
                />
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute top-1/2 -left-6 h-48 w-10 -translate-y-1/2 rounded-l-full border-l border-[#00ff88]/40 opacity-65"
                />
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute top-1/2 -right-3 h-36 w-8 -translate-y-1/2 rounded-r-full border-r-2 border-[#00ff88]/70 opacity-80 shadow-[6px_0_16px_rgba(0,255,136,0.45)]"
                />
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute top-1/2 -right-6 h-48 w-10 -translate-y-1/2 rounded-r-full border-r border-[#00ff88]/40 opacity-65"
                />
              </>
            )}

            {/* Portrait Glass Card */}
            <div
              className={`relative aspect-[4/4.8] w-full overflow-hidden rounded-2xl border bg-[#020a06]/95 transition-all ${
                isLiveOn
                  ? 'border-[#00ff88]/85 shadow-[0_0_32px_rgba(0,255,136,0.34),inset_0_-12px_28px_rgba(0,255,136,0.2)]'
                  : 'border-[#10b981]/50 shadow-[0_0_20px_rgba(16,185,129,0.18)]'
              }`}
            >
              <canvas
                ref={canvasRef}
                className="h-full w-full"
                aria-label="Trade Lens Holographic Assistant"
              />

              {/* Subtle Top Right Live Mode Indicator */}
              {isLiveOn && (
                <div className="absolute top-2.5 right-2.5 flex items-center gap-1.5 rounded-md bg-black/55 px-2 py-0.5 text-[10px] font-semibold text-[#6ee7b7] backdrop-blur-sm">
                  {isSpeaking ? (
                    <Volume2 className="h-3 w-3 text-[#00ff88]" />
                  ) : (
                    <span className="h-1.5 w-1.5 rounded-full bg-[#00ff88]" />
                  )}
                  <span className="font-mono-tabular">
                    {liveStatus === 'live' ? 'GEMINI 4 LIVE' : 'FLASH VOICE'}
                  </span>
                </div>
              )}

              {/* Bottom Glowing Edge Line (exact signature rim glow from mockup) */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-4 bottom-0 h-[3px] rounded-full bg-gradient-to-r from-transparent via-[#6ee7b7] to-transparent shadow-[0_0_16px_4px_rgba(0,255,136,0.75)]"
              />
            </div>
          </div>

          {/* Real-time Audio Waveform + Status Text (Screen 2) */}
          <div className="mt-3 flex flex-col items-center">
            <div className="flex h-7 items-center justify-center gap-[3px]" aria-hidden="true">
              {Array.from({ length: waveformBars }).map((_, idx) => {
                const centerDist = Math.abs(idx - Math.floor(waveformBars / 2));
                const envelope = Math.max(0.2, 1 - centerDist / 12);
                const liveAmp = isLiveOn
                  ? Math.max(0.18, audioLevel * 1.15 + (isSpeaking ? 0.35 : micActive ? 0.14 : 0.05))
                  : 0.12;
                const waveOffset = Math.abs(Math.sin(idx * 0.9 + audioLevel * 12));
                const barH = Math.round(4 + 20 * envelope * liveAmp * (0.45 + waveOffset * 0.55));
                return (
                  <span
                    key={idx}
                    style={{ height: `${barH}px` }}
                    className={`w-[2.5px] rounded-full transition-[height] duration-75 ${
                      isLiveOn ? 'bg-[#34d399] shadow-[0_0_8px_rgba(0,255,136,0.65)]' : 'bg-[#10b981]/35'
                    }`}
                  />
                );
              })}
            </div>
            <p className="mt-1 text-center text-xs font-medium tracking-wide text-[#6ee7b7]">
              {statusLabel}
            </p>
          </div>
        </div>
      </div>

      {/* Compact Live Transcript + Quick Prompts */}
      <div className="relative z-10 mt-3 space-y-2">
        {(lastMsg || lastTrade) && (
          <div className="rounded-xl border border-[#10b981]/30 bg-[#03120b]/90 px-3 py-2 text-xs text-slate-200">
            {lastMsg ? (
              <p className="line-clamp-2 leading-relaxed">
                <span className="font-semibold text-[#4ade80]">
                  {lastMsg.sender === 'user' ? (lang === 'bn' ? 'আপনি: ' : 'You: ') : 'AI: '}
                </span>
                {lastMsg.text}
              </p>
            ) : null}
            {lastTrade && (
              <p className="mt-1 font-mono-tabular text-[11px] text-[#6ee7b7]">
                {lastTrade.asset} · {lastTrade.direction} ({lastTrade.confidence}%) ·{' '}
                {lang === 'bn' ? lastTrade.reason3Words : lastTrade.reason3WordsEn}
              </p>
            )}
          </div>
        )}

        {false && combinedError && (
          <p className="rounded-xl border border-[#ef4444]/45 bg-[#ef4444]/10 px-3 py-1.5 text-center text-[11px] font-medium text-red-200">
            {combinedError}
          </p>
        )}

        <div className="flex flex-wrap items-center justify-center gap-1.5">
          {quickPrompts.map((prompt) => (
            <button
              key={prompt}
              type="button"
              disabled={!hasApiAccess || isBotThinking}
              onClick={() => {
                playSoundFx('select', soundEnabled);
                onSendMessage(prompt);
              }}
              className="whitespace-nowrap rounded-lg border border-[#10b981]/35 bg-[#04170e] px-2.5 py-1 text-[11px] font-medium text-[#a7f3d0] transition-colors hover:border-[#00ff88] hover:text-white disabled:opacity-45"
            >
              {prompt}
            </button>
          ))}
        </div>

        {/* Bottom Glowing Input & Mic Bar (Exact match to Screens 1 & 2) */}
        <form onSubmit={handleFormSubmit} className="flex items-center gap-2.5 pt-1">
          <button
            type="button"
            onClick={() => {
              playSoundFx('orb', soundEnabled);
              onToggleMic();
            }}
            aria-label={micActive ? 'Mute microphone' : 'Activate microphone'}
            className={`relative flex h-11 w-11 shrink-0 items-center justify-center rounded-full border transition-all active:scale-95 focus-visible:outline-2 focus-visible:outline-[#00ff88] ${
              isLiveOn && micActive
                ? 'border-[#00ff88] bg-[#063820] text-[#4ade80] shadow-[0_0_24px_rgba(0,255,136,0.65),0_0_0_4px_rgba(0,255,136,0.16)]'
                : 'border-[#10b981]/50 bg-[#03130b] text-[#34d399] hover:border-[#00ff88]'
            }`}
          >
            {isLiveOn && !micActive && liveStatus === 'live' ? (
              <MicOff className="h-4.5 w-4.5" />
            ) : (
              <Mic className="h-4.5 w-4.5" />
            )}
          </button>

          <div className="flex min-w-0 flex-1 items-center gap-2 rounded-full border border-[#10b981]/55 bg-[#03120a]/95 py-1.5 pl-4 pr-1.5 shadow-[0_0_18px_rgba(16,185,129,0.14)] focus-within:border-[#00ff88]">
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              disabled={!hasApiAccess || isBotThinking}
              placeholder={
                !hasApiAccess
                  ? lang === 'bn'
                    ? 'সেটিংস থেকে API Key দিন...'
                    : 'Set API Key in Settings...'
                  : isLiveOn && micActive
                  ? lang === 'bn'
                    ? 'সরাসরি বলুন বা লিখুন...'
                    : 'Speak now...'
                  : lang === 'bn'
                  ? 'ট্রেড লেন্স-কে জিজ্ঞাসা করুন...'
                  : 'Ask Trade Lens...'
              }
              className="min-w-0 flex-1 bg-transparent text-xs text-white placeholder:text-slate-400 focus:outline-none disabled:opacity-50 sm:text-sm"
            />
            <button
              type="submit"
              disabled={!hasApiAccess || isBotThinking || !input.trim()}
              aria-label="Send message"
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#10b981] text-[#02120a] shadow-[0_0_14px_rgba(16,185,129,0.55)] transition-transform hover:bg-[#34d399] active:scale-95 disabled:opacity-40"
            >
              <ArrowRight className="h-4 w-4" strokeWidth={2.5} />
            </button>
          </div>
        </form>
      </div>
    </section>
  );
};
