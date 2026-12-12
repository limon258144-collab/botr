export function speakBengali(text: string, enabled = true, onEnd?: () => void): void {
  let finished = false;
  const finishOnce = () => {
    if (finished) return;
    finished = true;
    onEnd?.();
  };

  if (!enabled || typeof window === 'undefined' || !('speechSynthesis' in window)) {
    finishOnce();
    return;
  }
  try {
    const synth = window.speechSynthesis;
    const wasBusy = synth.speaking || synth.pending;
    if (wasBusy) {
      synth.cancel();
    }
    if (synth.paused) {
      synth.resume();
    }

    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = 'bn-BD';
    utterance.rate = 1.06;
    utterance.pitch = 1.0;

    const voices = synth.getVoices();
    const bnVoice = voices.find((v) => v.lang.toLowerCase().startsWith('bn'));
    if (bnVoice) {
      utterance.voice = bnVoice;
    }

    if (onEnd) {
      const safetyMs = Math.min(14000, Math.max(2400, text.length * 95));
      const timer = window.setTimeout(finishOnce, safetyMs);
      utterance.onend = () => {
        window.clearTimeout(timer);
        finishOnce();
      };
      utterance.onerror = () => {
        window.clearTimeout(timer);
        finishOnce();
      };
    }

    if (wasBusy) {
      window.setTimeout(() => {
        try {
          if (synth.paused) synth.resume();
          synth.speak(utterance);
        } catch {
          finishOnce();
        }
      }, 45);
    } else {
      synth.speak(utterance);
    }
  } catch {
    finishOnce();
  }
}

export function stopSpeaking(): void {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
    return;
  }
  try {
    window.speechSynthesis.cancel();
  } catch {
    // Ignore speech synthesis cancel errors
  }
}

export const BN_VOICE_MESSAGES = {
  scanStart: (timeframe: string, count: number) =>
    `ট্রেড লেন্স লেজার স্ক্যান শুরু হচ্ছে। টাইমফ্রেম ${timeframe}, ট্রেড সংখ্যা ${count}।`,
  signalUp: (count: number, autoOn: boolean, reason3Words = 'বুলিশ ইএমএ ক্রস') =>
    autoOn
      ? `সিগন্যাল পাওয়া গেছে: আপ বা বাই। আমরা এই ট্রেডটা ${reason3Words} এর জন্য নিছি। ${count}টি অটো ট্রেড সম্পন্ন হচ্ছে।`
      : `সিগন্যাল পাওয়া গেছে: আপ বা বাই। আমরা এই সিগন্যালটা ${reason3Words} এর জন্য পেয়েছি।`,
  signalDown: (count: number, autoOn: boolean, reason3Words = 'বেয়ারিশ ইএমএ ক্রস') =>
    autoOn
      ? `সিগন্যাল পাওয়া গেছে: ডাউন বা সেল। আমরা এই ট্রেডটা ${reason3Words} এর জন্য নিছি। ${count}টি অটো ট্রেড সম্পন্ন হচ্ছে।`
      : `সিগন্যাল পাওয়া গেছে: ডাউন বা সেল। আমরা এই সিগন্যালটা ${reason3Words} এর জন্য পেয়েছি।`,
  unlocked: 'পাস কী সফলভাবে যাচাই হয়েছে। ট্রেড লেন্স সিস্টেম আনলক করা হয়েছে।',
  expiredLock:
    'সতর্কতা: আপনার পাস কী-এর মেয়াদ শেষ হয়ে গেছে। সিস্টেম এখন স্বয়ংক্রিয়ভাবে লক করা হয়েছে। নতুন পাস কী প্রবেশ করান।'
};
