export function speakBengali(text: string, enabled = true): void {
  if (!enabled || typeof window === 'undefined' || !('speechSynthesis' in window)) {
    return;
  }
  try {
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = 'bn-BD';
    utterance.rate = 1.02;
    utterance.pitch = 1.0;

    const voices = window.speechSynthesis.getVoices();
    const bnVoice = voices.find((v) => v.lang.toLowerCase().startsWith('bn'));
    if (bnVoice) {
      utterance.voice = bnVoice;
    }

    window.speechSynthesis.speak(utterance);
  } catch {
    // Gracefully ignore speech synthesis errors in restricted environments
  }
}

export const BN_VOICE_MESSAGES = {
  scanStart: (timeframe: string, count: number) =>
    `ট্রেড লেন্স লেজার স্ক্যান শুরু হচ্ছে। টাইমফ্রেম ${timeframe}, ট্রেড সংখ্যা ${count}।`,
  signalUp: (count: number, autoOn: boolean) =>
    autoOn
      ? `সিগন্যাল পাওয়া গেছে: আপ বা বাই। ${count}টি অটো ট্রেড সম্পন্ন হচ্ছে।`
      : `সিগন্যাল পাওয়া গেছে: আপ বা বাই। অনুগ্রহ করে ম্যানুয়ালি বাই বাটনে ক্লিক করুন।`,
  signalDown: (count: number, autoOn: boolean) =>
    autoOn
      ? `সিগন্যাল পাওয়া গেছে: ডাউন বা সেল। ${count}টি অটো ট্রেড সম্পন্ন হচ্ছে।`
      : `সিগন্যাল পাওয়া গেছে: ডাউন বা সেল। অনুগ্রহ করে ম্যানুয়ালি সেল বাটনে ক্লিক করুন।`,
  unlocked: 'পাস কী সফলভাবে যাচাই হয়েছে। ট্রেড লেন্স সিস্টেম আনলক করা হয়েছে।',
  expiredLock:
    'সতর্কতা: আপনার পাস কী-এর মেয়াদ শেষ হয়ে গেছে। সিস্টেম এখন স্বয়ংক্রিয়ভাবে লক করা হয়েছে। নতুন পাস কী প্রবেশ করান।'
};
