type SoundEffectType = 'select' | 'toggle' | 'launch' | 'signalUp' | 'signalDown' | 'tradePlace' | 'orb';

let sharedAudioCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctx) return null;
  if (!sharedAudioCtx) {
    sharedAudioCtx = new Ctx();
  }
  if (sharedAudioCtx.state === 'suspended') {
    sharedAudioCtx.resume().catch(() => {});
  }
  return sharedAudioCtx;
}

function playTone(
  ctx: AudioContext,
  freqStart: number,
  freqEnd: number,
  durationSec: number,
  type: OscillatorType,
  gainPeak: number,
  delaySec = 0
) {
  const start = ctx.currentTime + delaySec;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();

  osc.type = type;
  osc.frequency.setValueAtTime(freqStart, start);
  if (freqEnd !== freqStart) {
    osc.frequency.exponentialRampToValueAtTime(Math.max(40, freqEnd), start + durationSec);
  }

  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.exponentialRampToValueAtTime(gainPeak, start + 0.008);
  gain.gain.exponentialRampToValueAtTime(0.0001, start + durationSec);

  osc.connect(gain);
  gain.connect(ctx.destination);

  osc.start(start);
  osc.stop(start + durationSec + 0.01);
}

export function playSoundFx(effect: SoundEffectType, enabled = true): void {
  if (!enabled) return;
  const ctx = getAudioContext();
  if (!ctx) return;

  try {
    switch (effect) {
      case 'orb':
        playTone(ctx, 540, 860, 0.075, 'sine', 0.09);
        break;
      case 'select':
        playTone(ctx, 780, 1180, 0.055, 'triangle', 0.085);
        break;
      case 'toggle':
        playTone(ctx, 480, 740, 0.07, 'sine', 0.09);
        break;
      case 'launch':
        playTone(ctx, 520, 1040, 0.11, 'sine', 0.1);
        playTone(ctx, 780, 1320, 0.1, 'triangle', 0.07, 0.06);
        break;
      case 'signalUp':
        playTone(ctx, 587, 587, 0.09, 'sine', 0.09, 0);
        playTone(ctx, 784, 784, 0.09, 'sine', 0.09, 0.08);
        playTone(ctx, 1046, 1175, 0.16, 'triangle', 0.1, 0.16);
        break;
      case 'signalDown':
        playTone(ctx, 622, 523, 0.1, 'sine', 0.09, 0);
        playTone(ctx, 466, 392, 0.16, 'triangle', 0.1, 0.09);
        break;
      case 'tradePlace':
        playTone(ctx, 980, 1480, 0.06, 'sine', 0.08);
        break;
    }
  } catch {
    // Ignore audio context errors in restricted environments
  }
}
