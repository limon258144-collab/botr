import React, { useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Ban,
  Check,
  Clock,
  Cloud,
  CloudOff,
  Copy,
  KeyRound,
  Lock,
  Plus,
  RefreshCw,
  Search,
  Settings,
  ShieldCheck,
  Trash2,
  Unlock,
  Wand2,
  X
} from 'lucide-react';
import {
  ADMIN_BOOTSTRAP_EMAIL,
  normalizePasskeyId,
  PassKeyClaimInfo,
  PasskeySavedApiKeyInfo
} from '../firebase';
import { Language, PassKeyRecord, PassKeyStatus } from '../types/trading';
import { maskApiKeyDisplay } from '../utils/apiKeyHistory';
import { TRANSLATIONS } from '../utils/i18n';
import {
  DURATION_PRESETS,
  formatDateTime,
  formatRemainingTime,
  generateSignedPassKey,
  getPassKeyStatus,
  isPasskeyUsedLocally,
  signCustomPassKey,
  verifySignedPassKey
} from '../utils/passkeyStorage';
import { TradeLensLogo } from './TradeLensLogo';

interface AdminPanelProps {
  lang: Language;
  nowMs: number;
  adminPin: string;
  isAdminAuthed: boolean;
  onAdminAuthChange: (authed: boolean) => void;
  onUpdateAdminPin: (newPin: string) => void;
  passKeys: PassKeyRecord[];
  passkeyClaims?: Record<string, PassKeyClaimInfo>;
  passkeyApiKeys?: Record<string, PasskeySavedApiKeyInfo>;
  onRemovePasskeyApiKey?: (passKey: string) => void;
  onResetPasskeyClaim?: (passKey: string) => Promise<boolean> | boolean | void;
  onCreatePassKey: (record: PassKeyRecord) => void;
  onRenewPassKey: (id: string, newKey: string, durationMs: number, durationLabel: string) => void;
  onRevokePassKey: (id: string) => void;
  onDeletePassKey: (id: string) => void;
  cloudSyncActive: boolean;
  cloudUserEmail: string | null;
  cloudAuthLoading: boolean;
  cloudAuthError: string | null;
  onConnectCloud: () => void;
  onDisconnectCloud: () => void;
  onSyncLocalToCloud: () => Promise<{ synced: number; failed: number } | void> | void;
}

export const AdminPanel: React.FC<AdminPanelProps> = ({
  lang,
  nowMs,
  adminPin,
  isAdminAuthed,
  onAdminAuthChange,
  onUpdateAdminPin,
  passKeys,
  passkeyClaims = {},
  passkeyApiKeys = {},
  onRemovePasskeyApiKey,
  onResetPasskeyClaim,
  onCreatePassKey,
  onRenewPassKey,
  onRevokePassKey,
  onDeletePassKey,
  cloudSyncActive,
  cloudUserEmail,
  cloudAuthLoading,
  cloudAuthError,
  onConnectCloud,
  onDisconnectCloud,
  onSyncLocalToCloud
}) => {
  const t = TRANSLATIONS[lang];

  // Login State
  const [pinInput, setPinInput] = useState('');
  const [pinError, setPinError] = useState(false);

  // Create Key Form State
  const [newKeyStr, setNewKeyStr] = useState(
    () => generateSignedPassKey(24 * 60 * 60 * 1000).key
  );
  const [newKeyLabel, setNewKeyLabel] = useState('');
  const [selectedPresetId, setSelectedPresetId] = useState<string>('1d');
  const [useCustomDuration, setUseCustomDuration] = useState(false);
  const [customValue, setCustomValue] = useState<number>(15);
  const [customUnit, setCustomUnit] = useState<'minutes' | 'days'>('minutes');

  // 3D Preview Card Tilt
  const [cardTilt, setCardTilt] = useState({ rx: 0, ry: 0 });

  // Table Filters & Feedback
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | PassKeyStatus>('ALL');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  // Renew Modal State
  const [renewTarget, setRenewTarget] = useState<PassKeyRecord | null>(null);
  const [renewKeyInput, setRenewKeyInput] = useState('');
  const [renewPresetId, setRenewPresetId] = useState('1d');
  const [renewUseCustom, setRenewUseCustom] = useState(false);
  const [renewCustomVal, setRenewCustomVal] = useState<number>(7);
  const [renewCustomUnit, setRenewCustomUnit] = useState<'minutes' | 'days'>('days');

  // Cloud Push Loading State
  const [isSyncingLocal, setIsSyncingLocal] = useState(false);

  // Admin PIN Change State
  const [newPinValue, setNewPinValue] = useState('');
  const [pinSavedNotice, setPinSavedNotice] = useState(false);

  const showToast = (msg: string) => {
    setToastMsg(msg);
    window.setTimeout(() => {
      setToastMsg((curr) => (curr === msg ? null : curr));
    }, 2200);
  };

  const handlePinSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (pinInput.trim() === adminPin) {
      setPinError(false);
      setPinInput('');
      onAdminAuthChange(true);
    } else {
      setPinError(true);
    }
  };

  const previewDurationLabel = useMemo(() => {
    if (useCustomDuration) {
      const safeVal = Math.max(1, Number(customValue) || 1);
      return customUnit === 'minutes'
        ? lang === 'bn'
          ? `${safeVal} মিনিট`
          : `${safeVal} Minutes`
        : lang === 'bn'
        ? `${safeVal} দিন`
        : `${safeVal} Days`;
    }
    const preset = DURATION_PRESETS.find((p) => p.id === selectedPresetId) || DURATION_PRESETS[2];
    return lang === 'bn' ? preset.labelBn : preset.labelEn;
  }, [useCustomDuration, customValue, customUnit, selectedPresetId, lang]);

  const getSelectedDurationMs = (
    customMode: boolean = useCustomDuration,
    presetId: string = selectedPresetId,
    cVal: number = customValue,
    cUnit: 'minutes' | 'days' = customUnit
  ): number => {
    if (customMode) {
      const safeVal = Math.max(1, Number(cVal) || 1);
      return cUnit === 'minutes' ? safeVal * 60 * 1000 : safeVal * 24 * 60 * 60 * 1000;
    }
    const preset = DURATION_PRESETS.find((p) => p.id === presetId) || DURATION_PRESETS[2];
    return preset.ms;
  };

  const syncSignedKeyForDuration = (durationMs: number) => {
    if (newKeyStr.trim().toUpperCase().startsWith('TL-')) {
      setNewKeyStr(generateSignedPassKey(durationMs).key);
    }
  };

  const handleIssueKey = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanedKey = newKeyStr.trim();
    if (!cleanedKey) return;

    const durationMs = getSelectedDurationMs();
    const isBuiltIn =
      cleanedKey === '12345678910111213141516171820' ||
      cleanedKey.toUpperCase() === 'TL-5MIN-DEMO';
    const existingSigned = verifySignedPassKey(cleanedKey);
    const normalizedCustom = normalizePasskeyId(cleanedKey);
    const useExactCloudKey = cloudSyncActive && !existingSigned && normalizedCustom.length >= 4;

    const issuedSigned =
      isBuiltIn || useExactCloudKey
        ? null
        : existingSigned || signCustomPassKey(cleanedKey, durationMs);

    const finalKey = isBuiltIn
      ? cleanedKey
      : useExactCloudKey
      ? normalizedCustom
      : issuedSigned!.key;
    const now = Date.now();
    const expiresAt = issuedSigned ? issuedSigned.expiresAt : now + durationMs;

    const record: PassKeyRecord = {
      id: useExactCloudKey
        ? normalizedCustom
        : `pk-${now}-${Math.random().toString(36).slice(2, 7)}`,
      key: finalKey,
      label: newKeyLabel.trim() || 'Standard Trader',
      durationLabel: previewDurationLabel,
      durationMs,
      createdAt: now,
      expiresAt,
      revoked: false
    };

    onCreatePassKey(record);
    navigator.clipboard?.writeText(finalKey);
    showToast(
      lang === 'bn'
        ? `পাস কী তৈরি ও কপি হয়েছে: ${finalKey}`
        : `Pass Key issued & copied: ${finalKey}`
    );
    setNewKeyStr(generateSignedPassKey(durationMs).key);
    setNewKeyLabel('');
  };

  const handleCopy = (id: string, value: string) => {
    navigator.clipboard?.writeText(value);
    setCopiedId(id);
    showToast(lang === 'bn' ? 'পাস কী ক্লিপবোর্ডে কপি হয়েছে' : 'Pass Key copied to clipboard');
    window.setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 1600);
  };

  const openRenewModal = (rec: PassKeyRecord) => {
    setRenewTarget(rec);
    const defaultPreset = DURATION_PRESETS[2];
    setRenewPresetId(defaultPreset.id);
    setRenewUseCustom(false);
    setRenewCustomVal(7);
    setRenewCustomUnit('days');
    setRenewKeyInput(
      rec.key === '12345678910111213141516171820' || rec.key === 'TL-5MIN-DEMO' || cloudSyncActive
        ? rec.key
        : generateSignedPassKey(defaultPreset.ms).key
    );
  };

  const confirmRenew = (e: React.FormEvent) => {
    e.preventDefault();
    if (!renewTarget) return;
    const preset = DURATION_PRESETS.find((p) => p.id === renewPresetId) || DURATION_PRESETS[2];
    const safeCustom = Math.max(1, Number(renewCustomVal) || 1);
    const durationMs = renewUseCustom
      ? renewCustomUnit === 'minutes'
        ? safeCustom * 60 * 1000
        : safeCustom * 24 * 60 * 60 * 1000
      : preset.ms;
    const label = renewUseCustom
      ? renewCustomUnit === 'minutes'
        ? lang === 'bn'
          ? `${safeCustom} মিনিট`
          : `${safeCustom} Minutes`
        : lang === 'bn'
        ? `${safeCustom} দিন`
        : `${safeCustom} Days`
      : lang === 'bn'
      ? preset.labelBn
      : preset.labelEn;

    const rawInput = renewKeyInput.trim() || renewTarget.key;
    const isBuiltIn =
      rawInput === '12345678910111213141516171820' || rawInput.toUpperCase() === 'TL-5MIN-DEMO';
    const verified = verifySignedPassKey(rawInput);
    const normalizedCustom = normalizePasskeyId(rawInput);
    const keepExactCloudKey = cloudSyncActive && normalizedCustom.length >= 4;

    const finalKey = isBuiltIn
      ? rawInput
      : keepExactCloudKey
      ? normalizedCustom
      : verified
      ? verified.key
      : signCustomPassKey(rawInput, durationMs).key;
    onRenewPassKey(renewTarget.id, finalKey, durationMs, label);
    navigator.clipboard?.writeText(finalKey);
    showToast(lang === 'bn' ? `পাস কী রিনিউ সম্পন্ন (${label})` : `Pass Key renewed (${label})`);
    setRenewTarget(null);
  };

  const counts = useMemo(() => {
    let active = 0;
    let expired = 0;
    let revoked = 0;
    for (const k of passKeys) {
      const st = getPassKeyStatus(k, nowMs);
      if (st === 'ACTIVE') active += 1;
      else if (st === 'EXPIRED') expired += 1;
      else revoked += 1;
    }
    return { active, expired, revoked, total: passKeys.length };
  }, [passKeys, nowMs]);

  const filteredKeys = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return passKeys.filter((item) => {
      const status = getPassKeyStatus(item, nowMs);
      if (statusFilter !== 'ALL' && status !== statusFilter) return false;
      if (!q) return true;
      return item.key.toLowerCase().includes(q) || item.label.toLowerCase().includes(q);
    });
  }, [passKeys, searchQuery, statusFilter, nowMs]);

  if (!isAdminAuthed) {
    return (
      <div className="perspective-1000 py-8">
        <motion.div
          initial={{ opacity: 0, rotateX: 14, y: 18, scale: 0.96 }}
          animate={{ opacity: 1, rotateX: 0, y: 0, scale: 1 }}
          transition={{ type: 'spring', stiffness: 280, damping: 24 }}
          className="relative mx-auto max-w-lg overflow-hidden rounded-2xl border border-[#00e5ff]/30 bg-gradient-to-b from-[#121c38] via-[#0c1324] to-[#080d1a] p-7 shadow-[0_24px_60px_rgba(0,0,0,0.65)] sm:p-9"
        >
          <div className="pointer-events-none absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-transparent via-[#00e5ff] to-transparent" />

          <div className="flex items-center gap-3.5">
            <div className="flex h-12 w-12 items-center justify-center rounded-xl border border-[#00e5ff]/40 bg-[#00e5ff]/12 text-[#00e5ff] shadow-[0_0_20px_rgba(0,229,255,0.2)]">
              <ShieldCheck className="h-6 w-6" />
            </div>
            <div>
              <h2 className="text-xl font-extrabold text-white">{t.adminLoginTitle}</h2>
              <p className="mt-0.5 text-xs text-slate-400">{t.adminLoginDesc}</p>
            </div>
          </div>

          <form onSubmit={handlePinSubmit} className="mt-7 space-y-4">
            <input
              type="password"
              value={pinInput}
              onChange={(e) => {
                setPinInput(e.target.value);
                setPinError(false);
              }}
              placeholder={t.adminPinPlaceholder}
              className="w-full rounded-xl border border-white/15 bg-[#060a14] px-4 py-3.5 font-mono-tabular text-sm text-white placeholder:text-slate-500 focus-visible:outline-2 focus-visible:outline-[#00e5ff]"
            />

            <AnimatePresence>
              {pinError && (
                <motion.p
                  initial={{ opacity: 0, y: -4 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0 }}
                  className="text-xs font-medium text-[#ef4444]"
                >
                  {t.adminWrongPin}
                </motion.p>
              )}
            </AnimatePresence>

            <div className="pt-1">
              <button
                type="submit"
                className="btn-3d-cyan w-full rounded-xl bg-[#00e5ff] px-5 py-3 text-sm font-bold text-slate-950 hover:bg-[#33ecff]"
              >
                {t.adminLoginBtn}
              </button>
            </div>
          </form>
        </motion.div>
      </div>
    );
  }

  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.24 }}
      className="space-y-6"
    >
      {/* Unified Admin Command Header & Live Key Summary Strip */}
      <div className="overflow-hidden rounded-2xl border border-white/10 bg-gradient-to-r from-[#101933] via-[#0c1324] to-[#111830]">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-white/10 px-5 py-4 sm:px-6">
          <div className="flex items-center gap-3">
            <TradeLensLogo size={32} />
            <div>
              <h2 className="text-base font-extrabold tracking-tight text-white sm:text-lg">
                {lang === 'bn' ? 'অ্যাডমিন পাস-কী কমান্ড সেন্টার' : 'Admin Passkey Command Center'}
              </h2>
              <p className="text-xs text-slate-400">
                {lang === 'bn'
                  ? 'সময়সীমাভিত্তিক পাস কী ইস্যু, রিনিউ ও অটো-লক নিয়ন্ত্রণ'
                  : 'Time-limited passkey issuance, renewal, and live auto-lock control'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => onAdminAuthChange(false)}
            className="btn-3d-key inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-[#111a30] px-3.5 py-2 text-xs font-semibold text-slate-200 hover:border-[#ef4444]/50 hover:text-[#ef4444]"
          >
            <Lock className="h-3.5 w-3.5" />
            <span>{t.adminLockBtn}</span>
          </button>
        </div>

        {/* Firebase Cloud Sync Strip */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 bg-[#080f20]/80 px-5 py-3 sm:px-6">
          <div className="flex items-center gap-2.5 text-xs">
            {cloudSyncActive ? (
              <Cloud className="h-4 w-4 text-[#10b981]" />
            ) : (
              <CloudOff className="h-4 w-4 text-amber-400" />
            )}
            <div>
              <span className="font-bold text-white">
                {cloudSyncActive
                  ? lang === 'bn'
                    ? 'Firebase লাইভ ক্লাউড সিঙ্ক সক্রিয়'
                    : 'Firebase Live Cloud Sync Active'
                  : lang === 'bn'
                  ? 'Firebase ক্লাউড সিঙ্ক সংযুক্ত নয়'
                  : 'Firebase Cloud Sync Not Connected'}
              </span>
              <p className="text-[11px] text-slate-400">
                {cloudSyncActive
                  ? lang === 'bn'
                    ? `${cloudUserEmail} — এখন থেকে তৈরি প্রতিটি পাস কী সরাসরি কোটেক্স বট ও সব ডিভাইসে লাইভ যাচাই হবে।`
                    : `${cloudUserEmail} — All issued, revoked, and expired keys sync live to Quotex.`
                  : lang === 'bn'
                  ? `সব ডিভাইস ও কোটেক্স থেকে পাস কী লাইভ চেক ও বাতিল করতে ${ADMIN_BOOTSTRAP_EMAIL} দিয়ে Google সাইন-ইন করুন।`
                  : `Sign in with ${ADMIN_BOOTSTRAP_EMAIL} to sync passkeys live across devices and Quotex.`}
              </p>
              {cloudAuthError && (
                <p className="mt-1 text-[11px] font-medium text-[#ef4444]">{cloudAuthError}</p>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {cloudSyncActive ? (
              <>
                <button
                  type="button"
                  disabled={isSyncingLocal}
                  onClick={async () => {
                    setIsSyncingLocal(true);
                    try {
                      const res = await onSyncLocalToCloud();
                      if (res && typeof res === 'object') {
                        showToast(
                          lang === 'bn'
                            ? `ক্লাউড সিঙ্ক সম্পন্ন: ${res.synced}টি সফল${res.failed ? `, ${res.failed}টি ব্যর্থ` : ''}`
                            : `Cloud sync done: ${res.synced} synced${res.failed ? `, ${res.failed} failed` : ''}`
                        );
                      } else {
                        showToast(lang === 'bn' ? 'লোকাল কী ক্লাউডে সিঙ্ক হয়েছে' : 'Local keys synced to cloud');
                      }
                    } finally {
                      setIsSyncingLocal(false);
                    }
                  }}
                  className="btn-3d-key rounded-xl border border-[#10b981]/50 bg-[#10b981]/15 px-3 py-1.5 text-xs font-bold text-[#10b981] hover:bg-[#10b981]/25 disabled:opacity-60"
                >
                  {isSyncingLocal
                    ? lang === 'bn'
                      ? 'সিঙ্ক হচ্ছে...'
                      : 'Syncing...'
                    : lang === 'bn'
                    ? 'লোকাল কী সিঙ্ক করুন'
                    : 'Push Local Keys'}
                </button>
                <button
                  type="button"
                  onClick={onDisconnectCloud}
                  className="btn-3d-key rounded-xl border border-white/15 bg-[#111a30] px-3 py-1.5 text-xs font-semibold text-slate-300 hover:border-[#ef4444]/50 hover:text-[#ef4444]"
                >
                  {lang === 'bn' ? 'ডিসকানেক্ট' : 'Sign Out'}
                </button>
              </>
            ) : (
              <button
                type="button"
                disabled={cloudAuthLoading}
                onClick={onConnectCloud}
                className="btn-3d-cyan inline-flex items-center gap-1.5 rounded-xl bg-[#00e5ff] px-4 py-1.5 text-xs font-extrabold text-slate-950 hover:bg-[#33ecff] disabled:opacity-60"
              >
                <Cloud className="h-3.5 w-3.5" />
                <span>
                  {cloudAuthLoading
                    ? lang === 'bn'
                      ? 'সংযুক্ত হচ্ছে...'
                      : 'Connecting...'
                    : lang === 'bn'
                    ? 'Firebase ক্লাউড সিঙ্ক চালু করুন'
                    : 'Connect Firebase Sync'}
                </span>
              </button>
            )}
          </div>
        </div>

        {/* Clean 4-column unboxed stat strip with hairline dividers */}
        <div className="grid grid-cols-2 divide-y divide-white/10 sm:grid-cols-4 sm:divide-x sm:divide-y-0">
          <div className="px-5 py-4">
            <p className="text-xs text-slate-400">
              {lang === 'bn' ? 'মোট পাস কী' : 'Total Keys'}
            </p>
            <p className="mt-1 font-mono-tabular text-2xl font-extrabold text-white">
              {counts.total}
            </p>
          </div>
          <div className="px-5 py-4">
            <p className="text-xs text-slate-400">{t.filterActive}</p>
            <p className="mt-1 font-mono-tabular text-2xl font-extrabold text-[#10b981]">
              {counts.active}
            </p>
          </div>
          <div className="px-5 py-4">
            <p className="text-xs text-slate-400">{t.filterExpired}</p>
            <p className="mt-1 font-mono-tabular text-2xl font-extrabold text-amber-400">
              {counts.expired}
            </p>
          </div>
          <div className="px-5 py-4">
            <p className="text-xs text-slate-400">{t.filterRevoked}</p>
            <p className="mt-1 font-mono-tabular text-2xl font-extrabold text-[#ef4444]">
              {counts.revoked}
            </p>
          </div>
        </div>
      </div>

      {/* Issue Pass Key + Interactive 3D Holographic Preview Card */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-stretch">
        {/* Form Column */}
        <form
          onSubmit={handleIssueKey}
          className="flex flex-col justify-between space-y-5 rounded-2xl border border-white/10 bg-[#0c1324] p-5 sm:p-6 lg:col-span-7"
        >
          <div className="space-y-5">
            <div className="flex items-center gap-2.5 border-b border-white/10 pb-3">
              <KeyRound className="h-5 w-5 text-[#00e5ff]" />
              <h3 className="text-base font-bold text-white">{t.issueKeyTitle}</h3>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300">
                {t.passkeyLabel}
              </label>
              <div className="mt-2 flex flex-wrap gap-2">
                <input
                  type="text"
                  required
                  value={newKeyStr}
                  onChange={(e) => setNewKeyStr(e.target.value)}
                  className="min-w-[200px] flex-1 rounded-xl border border-white/15 bg-[#060a14] px-3.5 py-2.5 font-mono-tabular text-sm text-white focus-visible:outline-2 focus-visible:outline-[#00e5ff]"
                />
                <button
                  type="button"
                  onClick={() => setNewKeyStr(generateSignedPassKey(getSelectedDurationMs()).key)}
                  className="btn-3d-key inline-flex items-center gap-1.5 whitespace-nowrap rounded-xl border border-white/15 bg-[#111a30] px-3 py-2 text-xs font-semibold text-slate-200 hover:border-[#00e5ff]/60 hover:text-[#00e5ff]"
                >
                  <Wand2 className="h-3.5 w-3.5" />
                  <span>{t.generateRandomBtn}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setNewKeyStr('12345678910111213141516171820')}
                  className="btn-3d-key whitespace-nowrap rounded-xl border border-white/15 bg-[#111a30] px-3 py-2 font-mono-tabular text-xs font-semibold text-slate-300 hover:border-[#a855f7]/60 hover:text-white"
                >
                  {t.presetSampleKeyBtn}
                </button>
              </div>
              <p className="mt-1.5 text-[11px] text-slate-400">
                {lang === 'bn'
                  ? 'TL-... সাইনড পাস কী সরাসরি কোটেক্স বট এবং ড্যাশবোর্ড—উভয় জায়গায় তাৎক্ষণিক কাজ করে।'
                  : 'Signed TL-... pass keys work immediately on both the dashboard and external Quotex scripts.'}
              </p>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300">
                {t.keyNoteLabel}
              </label>
              <input
                type="text"
                value={newKeyLabel}
                onChange={(e) => setNewKeyLabel(e.target.value)}
                placeholder={t.keyNotePlaceholder}
                className="mt-2 w-full rounded-xl border border-white/15 bg-[#060a14] px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 focus-visible:outline-2 focus-visible:outline-[#00e5ff]"
              />
            </div>

            <div>
              <p className="text-xs font-medium text-slate-300">{t.expiryDurationLabel}</p>
              <div className="mt-2 flex flex-wrap gap-2">
                {DURATION_PRESETS.map((preset) => {
                  const active = !useCustomDuration && selectedPresetId === preset.id;
                  return (
                    <motion.button
                      key={preset.id}
                      type="button"
                      whileTap={{ y: 2, scale: 0.97 }}
                      onClick={() => {
                        setUseCustomDuration(false);
                        setSelectedPresetId(preset.id);
                        syncSignedKeyForDuration(preset.ms);
                      }}
                      className={`btn-3d-key whitespace-nowrap rounded-xl border px-3.5 py-2 text-xs font-bold ${
                        active
                          ? 'border-[#00e5ff] bg-[#00e5ff]/20 text-[#00e5ff] shadow-[0_3px_0_#00778c]'
                          : 'border-white/10 bg-[#111a30] text-slate-300 hover:border-white/25 hover:text-white'
                      }`}
                    >
                      {lang === 'bn' ? preset.labelBn : preset.labelEn}
                    </motion.button>
                  );
                })}

                <motion.button
                  type="button"
                  whileTap={{ y: 2, scale: 0.97 }}
                  onClick={() => {
                    setUseCustomDuration(true);
                    syncSignedKeyForDuration(
                      getSelectedDurationMs(true, selectedPresetId, customValue, customUnit)
                    );
                  }}
                  className={`btn-3d-key whitespace-nowrap rounded-xl border px-3.5 py-2 text-xs font-bold ${
                    useCustomDuration
                      ? 'border-[#a855f7] bg-[#a855f7]/25 text-white shadow-[0_3px_0_#6b21a8]'
                      : 'border-white/10 bg-[#111a30] text-slate-300 hover:border-white/25 hover:text-white'
                  }`}
                >
                  {t.customDurationLabel}
                </motion.button>
              </div>

              <AnimatePresence>
                {useCustomDuration && (
                  <motion.div
                    initial={{ opacity: 0, height: 0, y: -6 }}
                    animate={{ opacity: 1, height: 'auto', y: 0 }}
                    exit={{ opacity: 0, height: 0, y: -4 }}
                    transition={{ duration: 0.18 }}
                    className="mt-3 flex flex-wrap items-center gap-2 overflow-hidden"
                  >
                    <input
                      type="number"
                      min={1}
                      max={3650}
                      value={customValue}
                      onChange={(e) => {
                        const nextVal = Math.max(1, Number(e.target.value) || 1);
                        setCustomValue(nextVal);
                        syncSignedKeyForDuration(
                          getSelectedDurationMs(true, selectedPresetId, nextVal, customUnit)
                        );
                      }}
                      className="w-28 rounded-xl border border-white/15 bg-[#060a14] px-3 py-2 font-mono-tabular text-sm text-white focus-visible:outline-2 focus-visible:outline-[#00e5ff]"
                    />
                    <div className="flex rounded-xl border border-white/10 bg-[#060a14] p-1">
                      <button
                        type="button"
                        onClick={() => {
                          setCustomUnit('minutes');
                          syncSignedKeyForDuration(
                            getSelectedDurationMs(true, selectedPresetId, customValue, 'minutes')
                          );
                        }}
                        className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${
                          customUnit === 'minutes'
                            ? 'bg-[#a855f7] text-white'
                            : 'text-slate-400 hover:text-white'
                        }`}
                      >
                        {t.customMinutes}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setCustomUnit('days');
                          syncSignedKeyForDuration(
                            getSelectedDurationMs(true, selectedPresetId, customValue, 'days')
                          );
                        }}
                        className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${
                          customUnit === 'days'
                            ? 'bg-[#a855f7] text-white'
                            : 'text-slate-400 hover:text-white'
                        }`}
                      >
                        {t.customDays}
                      </button>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          </div>

          <div className="flex justify-end pt-2">
            <button
              type="submit"
              className="btn-3d-cyan inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#00e5ff] px-6 py-3 text-sm font-extrabold text-slate-950 hover:bg-[#33ecff] sm:w-auto"
            >
              <Plus className="h-4 w-4" strokeWidth={2.5} />
              <span>{t.issueKeyBtn}</span>
            </button>
          </div>
        </form>

        {/* Live 3D Interactive Holographic Pass Key Preview Card */}
        <div className="perspective-1000 flex flex-col justify-between rounded-2xl border border-white/10 bg-[#0c1324] p-5 sm:p-6 lg:col-span-5">
          <div>
            <p className="text-xs font-semibold text-slate-400">
              {lang === 'bn' ? 'লাইভ 3D পাস-কী কার্ড প্রিভিউ' : 'Live 3D Pass Key Card Preview'}
            </p>
          </div>

          <motion.div
            animate={{ rotateX: cardTilt.rx, rotateY: cardTilt.ry }}
            transition={{ type: 'spring', stiffness: 260, damping: 20 }}
            onMouseMove={(e) => {
              const r = e.currentTarget.getBoundingClientRect();
              const x = (e.clientX - r.left) / r.width - 0.5;
              const y = (e.clientY - r.top) / r.height - 0.5;
              setCardTilt({
                rx: Number((-y * 14).toFixed(2)),
                ry: Number((x * 14).toFixed(2))
              });
            }}
            onMouseLeave={() => setCardTilt({ rx: 0, ry: 0 })}
            style={{ transformStyle: 'preserve-3d' }}
            className="relative my-5 overflow-hidden rounded-2xl border border-[#00e5ff]/45 bg-gradient-to-br from-[#132042] via-[#0b1328] to-[#1a1036] p-5 shadow-[0_24px_48px_rgba(0,0,0,0.75),inset_0_1px_0_rgba(255,255,255,0.18)]"
          >
            <div className="pointer-events-none absolute -right-12 -top-12 h-36 w-36 rounded-full bg-[#00e5ff]/15 blur-2xl" />
            <div className="pointer-events-none absolute -bottom-12 -left-12 h-36 w-36 rounded-full bg-[#a855f7]/20 blur-2xl" />

            <div className="flex items-center justify-between" style={{ transform: 'translateZ(18px)' }}>
              <div className="flex items-center gap-2.5">
                <TradeLensLogo size={34} />
                <div>
                  <p className="text-xs font-extrabold tracking-wider text-white">TRADE LENS</p>
                  <p className="text-[11px] text-[#00e5ff]">
                    {newKeyLabel.trim() || 'Standard Trader'}
                  </p>
                </div>
              </div>
              <span className="font-mono-tabular text-xs font-bold text-[#10b981]">
                {previewDurationLabel}
              </span>
            </div>

            <div
              className="mt-6 rounded-xl border border-white/10 bg-[#060a14]/85 px-3.5 py-3"
              style={{ transform: 'translateZ(26px)' }}
            >
              <p className="text-[10px] text-slate-400">
                {lang === 'bn' ? 'অ্যাক্টিভেশন কী' : 'Activation Key'}
              </p>
              <p className="mt-1 break-all font-mono-tabular text-sm font-bold tracking-wide text-white">
                {newKeyStr.trim() || 'TL-XXXX-XXXX-XXXX'}
              </p>
            </div>

            <div
              className="mt-4 flex items-center justify-between text-[11px] text-slate-300"
              style={{ transform: 'translateZ(14px)' }}
            >
              <span className="inline-flex items-center gap-1.5">
                <Clock className="h-3.5 w-3.5 text-[#a855f7]" />
                <span>
                  {lang === 'bn' ? 'মেয়াদ শেষে অটো-লক সক্রিয়' : 'Auto-Lock on Expiry'}
                </span>
              </span>
              <span className="font-mono-tabular text-[#00e5ff]">ACTIVE</span>
            </div>
          </motion.div>

          <p className="text-xs text-slate-400">
            {lang === 'bn'
              ? 'কার্ডের ওপর মাউস নাড়িয়ে 3D প্রিভিউ দেখুন। ইস্যু করার সাথে সাথেই মেয়াদের কাউন্টডাউন শুরু হবে।'
              : 'Hover over the card for 3D depth. Expiry countdown begins immediately upon issuance.'}
          </p>
        </div>
      </div>

      {/* Pass Keys Table */}
      <div className="overflow-hidden rounded-2xl border border-white/10 bg-[#0c1324]">
        <div className="flex flex-col gap-3 border-b border-white/10 p-4 sm:flex-row sm:items-center sm:justify-between">
          <h3 className="text-base font-bold text-white">
            {t.issuedKeysTitle} ({filteredKeys.length})
          </h3>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={t.searchKeysPlaceholder}
                className="w-52 rounded-xl border border-white/15 bg-[#060a14] py-2 pl-8 pr-3 text-xs text-white placeholder:text-slate-500 focus-visible:outline-2 focus-visible:outline-[#00e5ff]"
              />
            </div>

            <div className="flex items-center gap-1 rounded-xl border border-white/10 bg-[#060a14] p-1">
              {(['ALL', 'ACTIVE', 'EXPIRED', 'REVOKED'] as const).map((st) => {
                const label =
                  st === 'ALL'
                    ? t.filterAll
                    : st === 'ACTIVE'
                    ? t.filterActive
                    : st === 'EXPIRED'
                    ? t.filterExpired
                    : t.filterRevoked;
                return (
                  <button
                    key={st}
                    type="button"
                    onClick={() => setStatusFilter(st)}
                    className={`whitespace-nowrap rounded-lg px-2.5 py-1 text-xs font-semibold transition-colors ${
                      statusFilter === st
                        ? 'bg-[#162344] text-[#00e5ff]'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    {label}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {filteredKeys.length === 0 ? (
          <div className="px-4 py-12 text-center text-sm text-slate-400">{t.noKeysFound}</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-white/10 bg-[#080d1a] text-slate-400">
                  <th className="px-4 py-3 font-medium">{t.colKey}</th>
                  <th className="px-4 py-3 font-medium">{t.colDuration}</th>
                  <th className="px-4 py-3 font-medium">{t.colCreated}</th>
                  <th className="px-4 py-3 font-medium">{t.colExpires}</th>
                  <th className="px-4 py-3 font-medium">{t.colStatus}</th>
                  <th className="px-4 py-3 text-right font-medium">{t.colActions}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5">
                <AnimatePresence initial={false}>
                  {filteredKeys.map((item) => {
                    const status = getPassKeyStatus(item, nowMs);
                    const remaining = Math.max(0, item.expiresAt - nowMs);
                    const keyId = normalizePasskeyId(item.key);
                    const claim = passkeyClaims[keyId];
                    const apiInfo = passkeyApiKeys[keyId];
                    const hasSavedApi = Boolean(apiInfo && apiInfo.apiKey && !apiInfo.clearedByAdmin);
                    const maskedApi = hasSavedApi && apiInfo ? maskApiKeyDisplay(apiInfo.apiKey) : null;
                    const isUsed = Boolean(claim) || isPasskeyUsedLocally(item.key);
                    return (
                      <motion.tr
                        key={item.id}
                        initial={{ opacity: 0, y: -6 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, x: 20 }}
                        transition={{ duration: 0.18 }}
                        className="hover:bg-white/[0.025]"
                      >
                        <td className="px-4 py-3.5">
                          <div className="font-mono-tabular font-semibold text-white">
                            {item.key}
                          </div>
                          <div className="mt-0.5 text-[11px] text-slate-400">
                            {item.label} ·{' '}
                            <span className={isUsed ? 'text-amber-300' : 'text-[#22d3ee]'}>
                              {isUsed
                                ? lang === 'bn'
                                  ? `ব্যবহৃত (${claim ? claim.deviceId : '১ ডিভাইস লক'})`
                                  : `Used (${claim ? claim.deviceId : '1-Device Locked'})`
                                : lang === 'bn'
                                ? '১ বার ব্যবহারযোগ্য'
                                : '1-Time Ready'}
                            </span>
                          </div>
                          <div className="mt-1 text-[11px]">
                            {hasSavedApi && maskedApi ? (
                              <span className="font-mono-tabular text-[#10b981]">
                                API: {maskedApi.masked}
                                {maskedApi.count > 1 ? ` (${maskedApi.count}x)` : ''}
                              </span>
                            ) : apiInfo?.clearedByAdmin ? (
                              <span className="text-amber-300/80">
                                {lang === 'bn'
                                  ? 'API Key রিমুভড (নতুন Key লাগবে)'
                                  : 'API Key removed (re-entry required)'}
                              </span>
                            ) : (
                              <span className="text-slate-500">
                                {lang === 'bn' ? 'API Key: যুক্ত হয়নি' : 'API Key: Not set'}
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="whitespace-nowrap px-4 py-3.5 font-mono-tabular text-slate-300">
                          {item.durationLabel}
                        </td>
                        <td className="whitespace-nowrap px-4 py-3.5 font-mono-tabular text-slate-400">
                          {formatDateTime(item.createdAt)}
                        </td>
                        <td className="whitespace-nowrap px-4 py-3.5 font-mono-tabular text-slate-400">
                          {formatDateTime(item.expiresAt)}
                        </td>
                        <td className="whitespace-nowrap px-4 py-3.5">
                          <span
                            className={`font-mono-tabular font-bold ${
                              status === 'ACTIVE'
                                ? 'text-[#10b981]'
                                : status === 'EXPIRED'
                                ? 'text-amber-400'
                                : 'text-[#ef4444]'
                            }`}
                          >
                            {status}
                          </span>
                          {status === 'ACTIVE' && (
                            <span className="ml-2 font-mono-tabular text-slate-300">
                              · {formatRemainingTime(remaining)}
                            </span>
                          )}
                        </td>
                        <td className="whitespace-nowrap px-4 py-3.5 text-right">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => handleCopy(item.id, item.key)}
                              className="btn-3d-key inline-flex items-center gap-1 rounded-lg border border-white/10 bg-[#111a30] px-2.5 py-1.5 text-[11px] font-medium text-slate-200 hover:border-[#00e5ff]/50 hover:text-[#00e5ff]"
                            >
                              {copiedId === item.id ? (
                                <Check className="h-3 w-3 text-[#10b981]" />
                              ) : (
                                <Copy className="h-3 w-3" />
                              )}
                              <span>{copiedId === item.id ? t.copiedBtn : t.copyBtn}</span>
                            </button>

                            <button
                              type="button"
                              onClick={() => openRenewModal(item)}
                              className="btn-3d-key inline-flex items-center gap-1 rounded-lg border border-white/10 bg-[#111a30] px-2.5 py-1.5 text-[11px] font-medium text-slate-200 hover:border-[#a855f7]/60 hover:text-[#a855f7]"
                            >
                              <RefreshCw className="h-3 w-3" />
                              <span>{t.renewBtn}</span>
                            </button>

                            {isUsed && onResetPasskeyClaim && (
                              <button
                                type="button"
                                onClick={async () => {
                                  const ok = await onResetPasskeyClaim(item.key);
                                  showToast(
                                    ok !== false
                                      ? lang === 'bn'
                                        ? 'ডিভাইস লক রিসেট হয়েছে — ইউজার নতুন ডিভাইসে ব্যবহার করতে পারবেন'
                                        : 'Device lock reset — key is ready for reuse'
                                      : lang === 'bn'
                                      ? 'ডিভাইস লক রিসেট ব্যর্থ হয়েছে'
                                      : 'Failed to reset device lock'
                                  );
                                }}
                                className="btn-3d-key inline-flex items-center gap-1 rounded-lg border border-cyan-400/30 bg-[#111a30] px-2.5 py-1.5 text-[11px] font-medium text-[#22d3ee] hover:border-cyan-400/60"
                              >
                                <Unlock className="h-3 w-3" />
                                <span>{lang === 'bn' ? 'ডিভাইস আনলক' : 'Unlock Device'}</span>
                              </button>
                            )}

                            {hasSavedApi && onRemovePasskeyApiKey && (
                              <button
                                type="button"
                                onClick={() => {
                                  onRemovePasskeyApiKey(item.key);
                                  showToast(
                                    lang === 'bn'
                                      ? 'ইউজারের API Key রিমুভ করা হয়েছে — ডিভাইসে নতুন Key চাইবে'
                                      : 'User API Key removed — device will require a new key'
                                  );
                                }}
                                className="btn-3d-key inline-flex items-center gap-1 rounded-lg border border-amber-400/30 bg-[#111a30] px-2.5 py-1.5 text-[11px] font-medium text-amber-300 hover:border-amber-400/60"
                              >
                                <KeyRound className="h-3 w-3" />
                                <span>{lang === 'bn' ? 'API মুছুন' : 'Remove API'}</span>
                              </button>
                            )}

                            {status === 'ACTIVE' && (
                              <button
                                type="button"
                                onClick={() => {
                                  onRevokePassKey(item.id);
                                  showToast(
                                    lang === 'bn'
                                      ? 'পাস কী বাতিল (Revoked) করা হয়েছে'
                                      : 'Pass Key revoked'
                                  );
                                }}
                                className="btn-3d-key inline-flex items-center gap-1 rounded-lg border border-white/10 bg-[#111a30] px-2.5 py-1.5 text-[11px] font-medium text-amber-300 hover:border-amber-400/50"
                              >
                                <Ban className="h-3 w-3" />
                                <span>{t.revokeBtn}</span>
                              </button>
                            )}

                            <button
                              type="button"
                              onClick={() => {
                                onDeletePassKey(item.id);
                                showToast(
                                  lang === 'bn' ? 'পাস কী মুছে ফেলা হয়েছে' : 'Pass Key deleted'
                                );
                              }}
                              aria-label={t.deleteBtn}
                              className="btn-3d-key inline-flex items-center gap-1 rounded-lg border border-white/10 bg-[#111a30] px-2 py-1.5 text-[11px] font-medium text-[#ef4444] hover:border-[#ef4444]/50"
                            >
                              <Trash2 className="h-3 w-3" />
                            </button>
                          </div>
                        </td>
                      </motion.tr>
                    );
                  })}
                </AnimatePresence>
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Admin Settings */}
      <div className="rounded-2xl border border-white/10 bg-[#0c1324] p-5">
        <div className="flex items-center gap-2 text-sm font-bold text-white">
          <Settings className="h-4 w-4 text-[#a855f7]" />
          <h3>{t.adminSettingsTitle}</h3>
        </div>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const cleaned = newPinValue.trim();
            if (cleaned.length < 4) {
              showToast(
                lang === 'bn'
                  ? 'নতুন পিন কমপক্ষে ৪ অক্ষরের হতে হবে'
                  : 'New PIN must be at least 4 characters'
              );
              return;
            }
            onUpdateAdminPin(cleaned);
            setNewPinValue('');
            setPinSavedNotice(true);
            window.setTimeout(() => setPinSavedNotice(false), 2500);
          }}
          className="mt-3 flex flex-wrap items-center gap-3"
        >
          <input
            type="text"
            value={newPinValue}
            onChange={(e) => setNewPinValue(e.target.value)}
            placeholder={t.newPinLabel}
            className="w-60 rounded-xl border border-white/15 bg-[#060a14] px-3.5 py-2 font-mono-tabular text-xs text-white focus-visible:outline-2 focus-visible:outline-[#00e5ff]"
          />
          <button
            type="submit"
            className="btn-3d-key rounded-xl border border-[#a855f7]/50 bg-[#a855f7]/20 px-4 py-2 text-xs font-semibold text-white hover:bg-[#a855f7]/30"
          >
            {t.savePinBtn}
          </button>
          {pinSavedNotice && (
            <span className="text-xs font-medium text-[#10b981]">{t.pinSavedMsg}</span>
          )}
        </form>
      </div>

      {/* 3D Animated Renew / Extend Modal */}
      <AnimatePresence>
        {renewTarget && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16 }}
            className="perspective-1000 fixed inset-0 z-50 flex items-center justify-center bg-black/75 px-4 backdrop-blur-sm"
            role="dialog"
            aria-modal="true"
            onClick={() => setRenewTarget(null)}
          >
            <motion.form
              initial={{ opacity: 0, scale: 0.88, rotateX: 16, y: 20 }}
              animate={{ opacity: 1, scale: 1, rotateX: 0, y: 0 }}
              exit={{ opacity: 0, scale: 0.9, rotateX: -10, y: 14 }}
              transition={{ type: 'spring', stiffness: 320, damping: 24 }}
              onClick={(e) => e.stopPropagation()}
              onSubmit={confirmRenew}
              className="relative w-full max-w-md overflow-hidden rounded-2xl border border-[#00e5ff]/45 bg-gradient-to-b from-[#131e3a] to-[#0a1020] p-6 shadow-[0_28px_70px_rgba(0,0,0,0.85)]"
            >
              <div className="pointer-events-none absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-transparent via-[#00e5ff] to-transparent" />

              <div className="flex items-center justify-between">
                <h3 className="text-base font-bold text-white">{t.renewModalTitle}</h3>
                <button
                  type="button"
                  onClick={() => setRenewTarget(null)}
                  className="rounded-lg p-1 text-slate-400 hover:bg-white/10 hover:text-white"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="mt-4 space-y-4">
                <div>
                  <label className="block text-xs font-medium text-slate-300">
                    {t.newPasskeyOptional}
                  </label>
                  <div className="mt-1.5 flex items-center gap-2">
                    <input
                      type="text"
                      value={renewKeyInput}
                      onChange={(e) => setRenewKeyInput(e.target.value)}
                      className="min-w-0 flex-1 rounded-xl border border-white/15 bg-[#060a14] px-3.5 py-2.5 font-mono-tabular text-xs text-white focus-visible:outline-2 focus-visible:outline-[#00e5ff]"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        const preset = DURATION_PRESETS.find((p) => p.id === renewPresetId) || DURATION_PRESETS[2];
                        const safeC = Math.max(1, Number(renewCustomVal) || 1);
                        const ms = renewUseCustom
                          ? renewCustomUnit === 'minutes'
                            ? safeC * 60_000
                            : safeC * 86_400_000
                          : preset.ms;
                        setRenewKeyInput(generateSignedPassKey(ms).key);
                      }}
                      className="btn-3d-key shrink-0 rounded-xl border border-white/15 bg-[#111a30] px-2.5 py-2.5 text-[11px] font-semibold text-[#00e5ff] hover:border-[#00e5ff]/60"
                    >
                      {lang === 'bn' ? 'নতুন কী' : 'New Key'}
                    </button>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-300">
                    {t.extendDurationLabel}
                  </label>
                  <div className="mt-2 grid grid-cols-3 gap-2">
                    {DURATION_PRESETS.map((p) => (
                      <motion.button
                        key={p.id}
                        type="button"
                        whileTap={{ y: 1.5, scale: 0.96 }}
                        onClick={() => {
                          setRenewUseCustom(false);
                          setRenewPresetId(p.id);
                          if (!cloudSyncActive && renewKeyInput.trim().toUpperCase().startsWith('TL-')) {
                            setRenewKeyInput(generateSignedPassKey(p.ms).key);
                          }
                        }}
                        className={`btn-3d-key rounded-xl border py-2 text-xs font-bold ${
                          !renewUseCustom && renewPresetId === p.id
                            ? 'border-[#00e5ff] bg-[#00e5ff]/20 text-[#00e5ff]'
                            : 'border-white/10 bg-[#111a30] text-slate-300 hover:border-white/25'
                        }`}
                      >
                        {lang === 'bn' ? p.labelBn : p.labelEn}
                      </motion.button>
                    ))}
                  </div>

                  <div className="mt-2">
                    <button
                      type="button"
                      onClick={() => setRenewUseCustom((prev) => !prev)}
                      className={`btn-3d-key w-full rounded-xl border py-2 text-xs font-bold ${
                        renewUseCustom
                          ? 'border-[#a855f7] bg-[#a855f7]/25 text-white'
                          : 'border-white/10 bg-[#111a30] text-slate-300 hover:border-white/25'
                      }`}
                    >
                      {t.customDurationLabel}
                    </button>
                    {renewUseCustom && (
                      <div className="mt-2 flex items-center gap-2">
                        <input
                          type="number"
                          min={1}
                          max={3650}
                          value={renewCustomVal}
                          onChange={(e) => setRenewCustomVal(Math.max(1, Number(e.target.value) || 1))}
                          className="w-24 rounded-xl border border-white/15 bg-[#060a14] px-3 py-2 font-mono-tabular text-xs text-white focus-visible:outline-2 focus-visible:outline-[#00e5ff]"
                        />
                        <div className="flex flex-1 rounded-xl border border-white/10 bg-[#060a14] p-1">
                          <button
                            type="button"
                            onClick={() => setRenewCustomUnit('minutes')}
                            className={`flex-1 rounded-lg py-1.5 text-xs font-semibold ${
                              renewCustomUnit === 'minutes'
                                ? 'bg-[#a855f7] text-white'
                                : 'text-slate-400 hover:text-white'
                            }`}
                          >
                            {t.customMinutes}
                          </button>
                          <button
                            type="button"
                            onClick={() => setRenewCustomUnit('days')}
                            className={`flex-1 rounded-lg py-1.5 text-xs font-semibold ${
                              renewCustomUnit === 'days'
                                ? 'bg-[#a855f7] text-white'
                                : 'text-slate-400 hover:text-white'
                            }`}
                          >
                            {t.customDays}
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              </div>

              <div className="mt-6 flex justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setRenewTarget(null)}
                  className="btn-3d-key rounded-xl border border-white/10 bg-[#111a30] px-4 py-2 text-xs font-medium text-slate-300 hover:text-white"
                >
                  {t.cancelBtn}
                </button>
                <button
                  type="submit"
                  className="btn-3d-cyan rounded-xl bg-[#00e5ff] px-5 py-2 text-xs font-bold text-slate-950 hover:bg-[#33ecff]"
                >
                  {t.confirmRenewBtn}
                </button>
              </div>
            </motion.form>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Action Confirmation Toast */}
      <AnimatePresence>
        {toastMsg && (
          <motion.div
            initial={{ opacity: 0, y: 20, scale: 0.92 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 16, scale: 0.92 }}
            transition={{ type: 'spring', stiffness: 360, damping: 24 }}
            className="fixed bottom-6 left-1/2 z-50 -translate-x-1/2 rounded-xl border border-[#00e5ff]/50 bg-[#0d1730]/95 px-4 py-2.5 text-xs font-semibold text-white shadow-[0_14px_32px_rgba(0,0,0,0.65)] backdrop-blur-md"
          >
            {toastMsg}
          </motion.div>
        )}
      </AnimatePresence>
    </motion.div>
  );
};
