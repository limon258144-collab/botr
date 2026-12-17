import { Language } from '../types/trading';

export const TRANSLATIONS: Record<Language, {
  appName: string;
  navTerminal: string;
  navAdmin: string;
  navExport: string;
  langToggle: string;
  // Lock & Session
  botLockedTitle: string;
  botLockedDesc: string;
  passkeyInputPlaceholder: string;
  unlockBotBtn: string;
  lockSessionBtn: string;
  sessionActive: string;
  expiresIn: string;
  expiredAlertTitle: string;
  expiredAlertDesc: string;
  invalidPasskeyErr: string;
  expiredPasskeyErr: string;
  revokedPasskeyErr: string;
  alreadyUsedPasskeyErr: string;
  goToAdminBtn: string;
  fillSampleKeyBtn: string;
  // Bot Workflow
  step1Title: string;
  step1Hint: string;
  step2Title: string;
  step2Hint: string;
  autoTradeLabel: string;
  autoTradeOn: string;
  autoTradeOff: string;
  autoTradeOnDesc: string;
  autoTradeOffDesc: string;
  scanningLabel: string;
  cooldownLabel: string;
  cooldownWaitMsg: string;
  voiceOn: string;
  voiceOff: string;
  resetSelection: string;
  // Signal Popup
  signalDetected: string;
  signalUpTitle: string;
  signalDownTitle: string;
  signalRiskyTitle: string;
  signalUpSub: string;
  signalDownSub: string;
  signalRiskySub: string;
  autoExecutedInfo: string;
  manualSignalInfo: string;
  riskySkippedInfo: string;
  closeSignalBtn: string;
  // Trading Terminal
  marketPairLabel: string;
  payoutLabel: string;
  tradeAmountLabel: string;
  buyUpBtn: string;
  sellDownBtn: string;
  depositBtn: string;
  withdrawBtn: string;
  bonusBtn: string;
  demoBtn: string;
  recentTradesTitle: string;
  noTradesYet: string;
  colTime: string;
  colAsset: string;
  colDirection: string;
  colTimeframe: string;
  colEntry: string;
  colMode: string;
  colResult: string;
  safeClickNotice: string;
  // Floating Orb
  orbExpandTip: string;
  orbMinimizeTip: string;
  orbDragHint: string;
  // Admin Panel
  adminLoginTitle: string;
  adminLoginDesc: string;
  adminPinPlaceholder: string;
  adminLoginBtn: string;
  adminQuickDemoBtn: string;
  adminWrongPin: string;
  adminLockBtn: string;
  issueKeyTitle: string;
  passkeyLabel: string;
  generateRandomBtn: string;
  presetSampleKeyBtn: string;
  keyNoteLabel: string;
  keyNotePlaceholder: string;
  expiryDurationLabel: string;
  customDurationLabel: string;
  customMinutes: string;
  customDays: string;
  issueKeyBtn: string;
  issuedKeysTitle: string;
  searchKeysPlaceholder: string;
  filterAll: string;
  filterActive: string;
  filterExpired: string;
  filterRevoked: string;
  colKey: string;
  colDuration: string;
  colCreated: string;
  colExpires: string;
  colStatus: string;
  colActions: string;
  copyBtn: string;
  copiedBtn: string;
  renewBtn: string;
  revokeBtn: string;
  deleteBtn: string;
  noKeysFound: string;
  adminSettingsTitle: string;
  newPinLabel: string;
  savePinBtn: string;
  pinSavedMsg: string;
  renewModalTitle: string;
  newPasskeyOptional: string;
  extendDurationLabel: string;
  confirmRenewBtn: string;
  cancelBtn: string;
  // Export JS Bot
  exportTitle: string;
  exportSubtitle: string;
  copyJsBtn: string;
  downloadJsBtn: string;
  copyBookmarkletBtn: string;
  dragBookmarkletBtn: string;
  includeActiveKeysLabel: string;
  vercelGuideTitle: string;
  vercelGuideSteps: string[];
}> = {
  bn: {
    appName: 'TRADE LENS',
    navTerminal: 'ট্রেডিং বট',
    navAdmin: 'অ্যাডমিন প্যানেল',
    navExport: 'JS বট এক্সপোর্ট',
    langToggle: 'EN',
    botLockedTitle: 'বট সেশন লক করা আছে',
    botLockedDesc: 'ট্রেডিং সিগন্যাল ও অটো ট্রেড চালু করতে একটি বৈধ পাস কী (Pass Key) প্রবেশ করান।',
    passkeyInputPlaceholder: 'আপনার পাস কী লিখুন (যেমন: 12345678910111213141516171820)',
    unlockBotBtn: 'আনলক করুন',
    lockSessionBtn: 'সেশন লক করুন',
    sessionActive: 'সক্রিয় সেশন',
    expiresIn: 'মেয়াদ বাকি',
    expiredAlertTitle: 'পাস কী-এর মেয়াদ শেষ — সিস্টেম অটো লক হয়েছে',
    expiredAlertDesc: 'নির্ধারিত সময় শেষ হওয়ায় বটটি স্বয়ংক্রিয়ভাবে লক করা হয়েছে। পুনরায় ব্যবহার করতে নতুন পাস কী দিন।',
    invalidPasskeyErr: 'পাস কী সঠিক নয়। অনুগ্রহ করে অ্যাডমিন প্যানেল থেকে বৈধ পাস কী সংগ্রহ করুন।',
    expiredPasskeyErr: 'এই পাস কী-এর মেয়াদ শেষ হয়ে গেছে। নতুন পাস কী ব্যবহার করুন।',
    revokedPasskeyErr: 'অ্যাডমিন কর্তৃক এই পাস কী-টি বাতিল (Revoked) করা হয়েছে।',
    alreadyUsedPasskeyErr: 'এই পাস কী-টি ইতিমধ্যে একবার ব্যবহার করা হয়েছে। একই পাস কী দ্বিতীয়বার বা অন্য ডিভাইসে ব্যবহার করা যাবে না।',
    goToAdminBtn: 'অ্যাডমিন প্যানেলে যান',
    fillSampleKeyBtn: 'টেস্ট পাস কী বসান',
    step1Title: '১. টাইমফ্রেম নির্বাচন করুন',
    step1Hint: 'বিশ্লেষণের জন্য একটি সময়সীমা বেছে নিন',
    step2Title: '২. ট্রেড সংখ্যা নির্বাচন করুন',
    step2Hint: 'একসাথে কতটি ট্রেড সিগন্যাল বা এন্ট্রি হবে তা নির্বাচন করুন',
    autoTradeLabel: 'অটো ট্রেড মোড',
    autoTradeOn: 'অটো ট্রেড: ON',
    autoTradeOff: 'অটো ট্রেড: OFF',
    autoTradeOnDesc: 'স্ক্যান শেষে স্বয়ংক্রিয়ভাবে UP/DOWN ট্রেড বাটনে ক্লিক করবে (Deposit/Withdraw এড়িয়ে)।',
    autoTradeOffDesc: 'শুধুমাত্র সিগন্যাল পপআপ ও বাংলা ভয়েস ঘোষণা দেখাবে, অটো ক্লিক করবে না।',
    scanningLabel: 'লেজার মার্কেট স্ক্যান চলছে...',
    cooldownLabel: 'কুলডাউন টাইমার',
    cooldownWaitMsg: 'পরবর্তী ট্রেডের আগে ৫ সেকেন্ড অপেক্ষা করুন',
    voiceOn: 'বাংলা ভয়েস চালু',
    voiceOff: 'ভয়েস মিউট',
    resetSelection: 'রিসেট',
    signalDetected: 'ট্রেড লেন্স সিগন্যাল প্রস্তুত',
    signalUpTitle: 'UP (BUY / CALL)',
    signalDownTitle: 'DOWN (SELL / PUT)',
    signalRiskyTitle: 'সিগন্যাল ঝুঁকিপূর্ণ (RISKY)',
    signalUpSub: 'বুলিশ মোমেন্টাম শনাক্ত হয়েছে — ক্রয় (CALL) সিগন্যাল',
    signalDownSub: 'বেয়ারিশ চাপ শনাক্ত হয়েছে — বিক্রয় (PUT) সিগন্যাল',
    signalRiskySub: 'সিগন্যাল ৬০%-এর নিচে — এখন ট্রেড নেওয়া নিরাপদ নয়',
    autoExecutedInfo: 'অটো ট্রেড সক্রিয়: নির্ধারিত সংখ্যক ট্রেড স্বয়ংক্রিয়ভাবে সম্পন্ন হয়েছে।',
    manualSignalInfo: 'অটো ট্রেড বন্ধ আছে: ম্যানুয়ালি ট্রেড বাটনে ক্লিক করুন।',
    riskySkippedInfo: 'সুরক্ষা গার্ড: কনফিডেন্স ৬০%-এর নিচে থাকায় ট্রেড নেওয়া হয়নি।',
    closeSignalBtn: 'ঠিক আছে',
    marketPairLabel: 'মার্কেট পেয়ার',
    payoutLabel: 'পেআউট',
    tradeAmountLabel: 'ট্রেড অ্যামাউন্ট ($)',
    buyUpBtn: 'UP / BUY',
    sellDownBtn: 'DOWN / SELL',
    depositBtn: 'Deposit',
    withdrawBtn: 'Withdrawal',
    bonusBtn: 'Bonus',
    demoBtn: 'Demo Account',
    recentTradesTitle: 'সম্পন্ন ট্রেড হিস্ট্রি',
    noTradesYet: 'এখনো কোনো ট্রেড সম্পন্ন হয়নি। টাইমফ্রেম ও ট্রেড সংখ্যা বেছে স্ক্যান শুরু করুন।',
    colTime: 'সময়',
    colAsset: 'অ্যাসেট',
    colDirection: 'দিক',
    colTimeframe: 'টাইমফ্রেম',
    colEntry: 'এন্ট্রি প্রাইস',
    colMode: 'মোড',
    colResult: 'ফলাফল',
    safeClickNotice: 'সেফটি গার্ড সক্রিয়: অটো-ট্রেড শুধুমাত্র UP/BUY ও DOWN/SELL বাটনে ক্লিক করে; Deposit, Withdrawal, Bonus বা Demo বাটন সম্পূর্ণ নিরাপদ।',
    orbExpandTip: 'বট প্যানেল খুলুন',
    orbMinimizeTip: 'মিনিমাইজ করুন',
    orbDragHint: 'টেনে যেকোনো জায়গায় সরান',
    adminLoginTitle: 'অ্যাডমিন প্যানেল লগইন',
    adminLoginDesc: 'পাস কী তৈরি, সময়সীমা নির্ধারণ ও সেশন নিয়ন্ত্রণ করতে অ্যাডমিন পিন দিন।',
    adminPinPlaceholder: 'অ্যাডমিন পিন লিখুন',
    adminLoginBtn: 'প্রবেশ করুন',
    adminQuickDemoBtn: 'দ্রুত অ্যাডমিন অ্যাক্সেস (টেস্ট)',
    adminWrongPin: 'ভুল অ্যাডমিন পিন। অনুগ্রহ করে আবার চেষ্টা করুন।',
    adminLockBtn: 'অ্যাডমিন লগআউট',
    issueKeyTitle: 'নতুন পাস কী ইস্যু করুন',
    passkeyLabel: 'পাস কী (Pass Key)',
    generateRandomBtn: 'র‍্যান্ডম জেনারেট',
    presetSampleKeyBtn: '123456...1820 বসান',
    keyNoteLabel: 'ব্যবহারকারীর নাম / নোট',
    keyNotePlaceholder: 'যেমন: VIP Trader #01',
    expiryDurationLabel: 'মেয়াদের সময়সীমা (Expiry Duration)',
    customDurationLabel: 'কাস্টম সময়',
    customMinutes: 'মিনিট',
    customDays: 'দিন',
    issueKeyBtn: 'পাস কী তৈরি ও চালু করুন',
    issuedKeysTitle: 'সকল পাস কী তালিকা',
    searchKeysPlaceholder: 'পাস কী বা নোট দিয়ে খুঁজুন...',
    filterAll: 'সবগুলো',
    filterActive: 'সক্রিয়',
    filterExpired: 'মেয়াদোত্তীর্ণ',
    filterRevoked: 'বাতিল',
    colKey: 'পাস কী',
    colDuration: 'মেয়াদকাল',
    colCreated: 'তৈরির সময়',
    colExpires: 'মেয়াদ শেষ',
    colStatus: 'বাকি সময় / স্ট্যাটাস',
    colActions: 'অ্যাকশন',
    copyBtn: 'কপি',
    copiedBtn: 'কপি হয়েছে',
    renewBtn: 'রিনিউ',
    revokeBtn: 'বাতিল',
    deleteBtn: 'মুছুন',
    noKeysFound: 'কোনো পাস কী পাওয়া যায়নি। উপরের ফর্ম থেকে নতুন পাস কী তৈরি করুন।',
    adminSettingsTitle: 'অ্যাডমিন সেটিংস',
    newPinLabel: 'নতুন অ্যাডমিন পিন পরিবর্তন',
    savePinBtn: 'পিন সংরক্ষণ করুন',
    pinSavedMsg: 'অ্যাডমিন পিন সফলভাবে আপডেট হয়েছে।',
    renewModalTitle: 'পাস কী রিনিউ / মেয়াদ বাড়ান',
    newPasskeyOptional: 'নতুন পাস কী (অপরিবর্তিত রাখতে বর্তমানটি রাখুন)',
    extendDurationLabel: 'নতুন মেয়াদকাল নির্বাচন করুন',
    confirmRenewBtn: 'রিনিউ নিশ্চিত করুন',
    cancelBtn: 'বাতিল',
    exportTitle: 'এক্সপোর্টেবল JS বট ও বুকমার্কলেট জেনারেটর',
    exportSubtitle: 'যেকোনো ট্রেডিং ওয়েবসাইটে কনসোল, বুকমার্কলেট বা GitHub + Vercel CDN দিয়ে সরাসরি ইনজেক্ট করার জন্য সম্পূর্ণ কোড।',
    copyJsBtn: 'JS কোড কপি করুন',
    downloadJsBtn: 'trade-lens-bot.js ডাউনলোড',
    copyBookmarkletBtn: 'Bookmarklet কপি করুন',
    dragBookmarkletBtn: 'TRADE LENS বুকমার্কলেট (বুকমার্ক বারে টেনে রাখুন)',
    includeActiveKeysLabel: 'অ্যাডমিন প্যানেলের সক্রিয় পাস কী-গুলো এক্সপোর্ট কোডে অন্তর্ভুক্ত করুন',
    vercelGuideTitle: 'GitHub ও Vercel-এ হোস্টিং নির্দেশিকা',
    vercelGuideSteps: [
      'এই প্রজেক্টটি GitHub রিপোজিটরিতে পুশ করুন এবং Vercel-এ Import করে Deploy করুন (Framework Preset: Vite)।',
      'যেকোনো ব্রাউজারে ট্রেডিং পেজ খুলে নিচের বুকমার্কলেটটি বুকমার্ক বারে সেভ করুন অথবা DevTools Console-এ JS কোড পেস্ট করুন।',
      'ড্র্যাগেবল TRADE LENS লোগো অর্ব স্ক্রিনে ভেসে উঠবে — পাস কী দিয়ে আনলক করে ৫ সেকেন্ড কুলডাউন ও অটো-ট্রেড ব্যবহার করুন।'
    ]
  },
  en: {
    appName: 'TRADE LENS',
    navTerminal: 'Trading Bot',
    navAdmin: 'Admin Panel',
    navExport: 'JS Bot Export',
    langToggle: 'বাং',
    botLockedTitle: 'Bot Session Locked',
    botLockedDesc: 'Enter a valid, non-expired Pass Key to unlock signal scanning and auto-trade execution.',
    passkeyInputPlaceholder: 'Enter Pass Key (e.g. 12345678910111213141516171820)',
    unlockBotBtn: 'Unlock Bot',
    lockSessionBtn: 'Lock Session',
    sessionActive: 'Active Session',
    expiresIn: 'Expires In',
    expiredAlertTitle: 'Pass Key Expired — System Auto-Locked',
    expiredAlertDesc: 'Your active pass key reached its expiry deadline and the bot was automatically locked. Enter a new valid Pass Key to continue.',
    invalidPasskeyErr: 'Invalid Pass Key. Please obtain an active Pass Key from the Admin Panel.',
    expiredPasskeyErr: 'This Pass Key has expired. Please enter a renewed or new Pass Key.',
    revokedPasskeyErr: 'This Pass Key was revoked by an administrator.',
    alreadyUsedPasskeyErr: 'This Pass Key has already been used once. Single-device keys cannot be reused.',
    goToAdminBtn: 'Open Admin Panel',
    fillSampleKeyBtn: 'Use Test Pass Key',
    step1Title: '1. Select Timeframe',
    step1Hint: 'Choose a market scan window',
    step2Title: '2. Select Trade Count',
    step2Hint: 'Pick how many trades to prepare or execute',
    autoTradeLabel: 'Auto Trade Mode',
    autoTradeOn: 'অটো ট্রেড: ON',
    autoTradeOff: 'অটো ট্রেড: OFF',
    autoTradeOnDesc: 'Automatically clicks Buy/UP or Sell/DOWN trade buttons while avoiding Deposit/Withdrawal/Bonus/Demo.',
    autoTradeOffDesc: 'Displays signal popup and announces in Bengali without auto-clicking trade buttons.',
    scanningLabel: 'Laser Market Scan Running...',
    cooldownLabel: 'Cooldown Timer',
    cooldownWaitMsg: 'Wait 5 seconds before triggering the next trade',
    voiceOn: 'Bengali Voice On',
    voiceOff: 'Voice Muted',
    resetSelection: 'Reset',
    signalDetected: 'Trade Lens Signal Ready',
    signalUpTitle: 'UP (BUY / CALL)',
    signalDownTitle: 'DOWN (SELL / PUT)',
    signalRiskyTitle: 'SIGNAL IS RISKY (SKIP)',
    signalUpSub: 'Bullish momentum confirmed — CALL entry signal',
    signalDownSub: 'Bearish pressure confirmed — PUT entry signal',
    signalRiskySub: 'Confidence below 60% — waiting for stronger setup',
    autoExecutedInfo: 'Auto Trade ON: Selected trade count executed automatically.',
    manualSignalInfo: 'Auto Trade OFF: Click UP / BUY or DOWN / SELL manually.',
    riskySkippedInfo: 'Safety Guard: Signal confidence is below 60% so no trade was placed.',
    closeSignalBtn: 'Dismiss',
    marketPairLabel: 'Asset Pair',
    payoutLabel: 'Payout',
    tradeAmountLabel: 'Trade Amount ($)',
    buyUpBtn: 'UP / BUY',
    sellDownBtn: 'DOWN / SELL',
    depositBtn: 'Deposit',
    withdrawBtn: 'Withdrawal',
    bonusBtn: 'Bonus',
    demoBtn: 'Demo Account',
    recentTradesTitle: 'Executed Trade Ledger',
    noTradesYet: 'No trades executed yet. Select a timeframe and trade count to start scanning.',
    colTime: 'Time',
    colAsset: 'Asset',
    colDirection: 'Direction',
    colTimeframe: 'Timeframe',
    colEntry: 'Entry Price',
    colMode: 'Mode',
    colResult: 'Result',
    safeClickNotice: 'Safety Guard Active: Auto-Trade targets strictly UP/BUY & DOWN/SELL controls and never clicks Deposit, Withdrawal, Bonus, Demo, or header/sidebar elements.',
    orbExpandTip: 'Open Bot Controls',
    orbMinimizeTip: 'Minimize Panel',
    orbDragHint: 'Drag anywhere on screen',
    adminLoginTitle: 'Admin Panel Access',
    adminLoginDesc: 'Authenticate with the Admin PIN to issue, monitor, renew, or revoke time-limited Pass Keys.',
    adminPinPlaceholder: 'Enter Admin PIN',
    adminLoginBtn: 'Unlock Admin Panel',
    adminQuickDemoBtn: 'Quick Admin Access (Test)',
    adminWrongPin: 'Incorrect Admin PIN. Please try again.',
    adminLockBtn: 'Lock Admin',
    issueKeyTitle: 'Issue New Pass Key',
    passkeyLabel: 'Pass Key String',
    generateRandomBtn: 'Generate Random',
    presetSampleKeyBtn: 'Use 123456...1820',
    keyNoteLabel: 'User Label / Note',
    keyNotePlaceholder: 'e.g. VIP Trader #01',
    expiryDurationLabel: 'Expiry Duration',
    customDurationLabel: 'Custom Duration',
    customMinutes: 'Minutes',
    customDays: 'Days',
    issueKeyBtn: 'Create & Activate Pass Key',
    issuedKeysTitle: 'Issued Pass Keys',
    searchKeysPlaceholder: 'Search pass key or label...',
    filterAll: 'All',
    filterActive: 'Active',
    filterExpired: 'Expired',
    filterRevoked: 'Revoked',
    colKey: 'Pass Key',
    colDuration: 'Duration',
    colCreated: 'Created At',
    colExpires: 'Expires At',
    colStatus: 'Remaining / Status',
    colActions: 'Actions',
    copyBtn: 'Copy',
    copiedBtn: 'Copied',
    renewBtn: 'Renew',
    revokeBtn: 'Revoke',
    deleteBtn: 'Delete',
    noKeysFound: 'No pass keys match your filter. Issue a new pass key above.',
    adminSettingsTitle: 'Admin Security Settings',
    newPinLabel: 'Update Admin PIN',
    savePinBtn: 'Save PIN',
    pinSavedMsg: 'Admin PIN updated successfully.',
    renewModalTitle: 'Renew / Extend Pass Key',
    newPasskeyOptional: 'Pass Key (edit to issue replacement key)',
    extendDurationLabel: 'Select New Duration From Now',
    confirmRenewBtn: 'Confirm Renewal',
    cancelBtn: 'Cancel',
    exportTitle: 'Exportable JS Bot & Bookmarklet Generator',
    exportSubtitle: 'Standalone script & bookmarklet containing passkey expiry enforcement, 5s cooldown, laser scan, auto-trade safety filter, and draggable TRADE LENS orb.',
    copyJsBtn: 'Copy JS Code',
    downloadJsBtn: 'Download trade-lens-bot.js',
    copyBookmarkletBtn: 'Copy Bookmarklet URL',
    dragBookmarkletBtn: 'TRADE LENS Bot (Drag to Bookmarks Bar)',
    includeActiveKeysLabel: 'Embed current active Admin Pass Keys in exported script',
    vercelGuideTitle: 'GitHub & Vercel Deployment Guide',
    vercelGuideSteps: [
      'Push this repository to GitHub and import it into Vercel (Vite framework preset, output dist).',
      'Open any trading chart page, drag the Bookmarklet to your bookmarks bar or paste the JS code in DevTools Console.',
      'The draggable TRADE LENS orb appears — unlock with a valid Pass Key to run laser scans, 5s cooldowns, and safe auto-trades.'
    ]
  }
};
