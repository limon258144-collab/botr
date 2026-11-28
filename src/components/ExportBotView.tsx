import React, { useMemo, useState } from 'react';
import { Bookmark, Check, Code2, Copy, Download, Rocket } from 'lucide-react';
import { Language, PassKeyRecord } from '../types/trading';
import { generateBookmarkletUrl, generateStandaloneBotCode } from '../utils/botGenerator';
import { TRANSLATIONS } from '../utils/i18n';

interface ExportBotViewProps {
  lang: Language;
  passKeys: PassKeyRecord[];
}

export const ExportBotView: React.FC<ExportBotViewProps> = ({ lang, passKeys }) => {
  const t = TRANSLATIONS[lang];
  const [includeActiveKeys, setIncludeActiveKeys] = useState(true);
  const [copiedMode, setCopiedMode] = useState<'js' | 'bm' | 'short' | 'gh' | null>(null);
  const [ghUser, setGhUser] = useState(() => {
    try {
      return localStorage.getItem('tradelens_gh_user') || 'your-username';
    } catch {
      return 'your-username';
    }
  });
  const [ghRepo, setGhRepo] = useState(() => {
    try {
      return localStorage.getItem('tradelens_gh_repo') || 'trade-lens';
    } catch {
      return 'trade-lens';
    }
  });
  const [ghBranch, setGhBranch] = useState(() => {
    try {
      return localStorage.getItem('tradelens_gh_branch') || 'main';
    } catch {
      return 'main';
    }
  });

  const originUrl =
    typeof window !== 'undefined' && window.location?.origin?.startsWith('http')
      ? window.location.origin
      : 'https://botr-wrys.vercel.app';

  const cleanUser =
    ghUser
      .trim()
      .replace(/^https?:\/\/(www\.)?github\.com\//i, '')
      .split('/')[0] || 'your-username';
  const cleanRepo =
    ghRepo
      .trim()
      .replace(/^https?:\/\/(www\.)?github\.com\/[^/]+\//i, '')
      .replace(/\.git$/i, '')
      .split('/')[0] || 'trade-lens';
  const cleanBranch = ghBranch.trim() || 'main';

  const githubShortCode = `javascript:(function(){var s=document.createElement('script');s.src='https://cdn.jsdelivr.net/gh/${cleanUser}/${cleanRepo}@${cleanBranch}/trade-lens-bot.js';s.onerror=function(){var d=document.createElement('div');d.textContent='TRADE LENS: Blocked by site CSP or repo not public. Use Direct Bookmarklet!';d.style.cssText='position:fixed;bottom:20px;left:20px;z-index:2147483647;background:rgb(17,26,48);color:rgb(0,229,255);border:1px solid rgb(0,229,255);padding:10px 14px;border-radius:10px;font:12px sans-serif';document.body.appendChild(d);setTimeout(function(){d.remove()},4500)};(document.head||document.documentElement).appendChild(s);})();`;

  const shortOneLineLoader = `javascript:(function(){var s=document.createElement('script');s.src='${originUrl}/trade-lens-bot.js?v='+Date.now();s.onerror=function(){var d=document.createElement('div');d.textContent='TRADE LENS: Blocked by CSP or not deployed yet. Use Bookmarklet Copy button below!';d.style.cssText='position:fixed;bottom:20px;left:20px;z-index:2147483647;background:rgb(17,26,48);color:rgb(0,229,255);border:1px solid rgb(0,229,255);padding:10px 14px;border-radius:10px;font:12px sans-serif';document.body.appendChild(d);setTimeout(function(){d.remove()},4500)};(document.head||document.documentElement).appendChild(s);})();`;

  const jsCode = useMemo(
    () => generateStandaloneBotCode(passKeys, includeActiveKeys),
    [passKeys, includeActiveKeys]
  );

  const bookmarkletUrl = useMemo(() => generateBookmarkletUrl(jsCode), [jsCode]);

  const handleCopy = (mode: 'js' | 'bm' | 'short' | 'gh') => {
    const payload =
      mode === 'js'
        ? jsCode
        : mode === 'bm'
        ? bookmarkletUrl
        : mode === 'gh'
        ? githubShortCode
        : shortOneLineLoader;
    navigator.clipboard?.writeText(payload);
    setCopiedMode(mode);
    window.setTimeout(() => setCopiedMode((prev) => (prev === mode ? null : prev)), 1800);
  };

  const handleDownloadJs = () => {
    const blob = new Blob([jsCode], { type: 'application/javascript;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'trade-lens-bot.js';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      {/* Direct GitHub Short Code Generator */}
      <div className="rounded-xl border border-[#10b981]/40 bg-gradient-to-r from-[#0b1f29] to-[#0c1324] p-5 sm:p-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-base font-bold text-white">
              {lang === 'bn'
                ? 'গিটহাব থেকে শর্ট কোড (Vercel ছাড়াই কাজ করবে)'
                : 'Direct GitHub Short Code (jsDelivr CDN)'}
            </h2>
            <p className="mt-1 text-xs text-slate-300">
              {lang === 'bn'
                ? 'প্রজেক্টটি গিটহাবে Public হিসেবে আপলোড করে আপনার GitHub Username ও Repo Name বসালেই কোটেক্সের জন্য শর্ট কোড তৈরি হয়ে যাবে।'
                : 'Make your GitHub repository Public, enter your GitHub username and repository name to get a 1-line short code directly from GitHub.'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => handleCopy('gh')}
            className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg bg-[#10b981] px-4 py-2.5 text-xs font-bold text-slate-950 hover:bg-[#14c98d]"
          >
            {copiedMode === 'gh' ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
            <span>
              {copiedMode === 'gh'
                ? t.copiedBtn
                : lang === 'bn'
                ? 'গিটহাব শর্ট কোড কপি'
                : 'Copy GitHub Short Code'}
            </span>
          </button>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div>
            <label className="block text-[11px] font-medium text-slate-400">
              GitHub Username
            </label>
            <input
              type="text"
              value={ghUser}
              onChange={(e) => {
                const v = e.target.value;
                setGhUser(v);
                try {
                  localStorage.setItem('tradelens_gh_user', v);
                } catch {}
              }}
              placeholder="your-username"
              className="mt-1 w-full rounded-lg border border-white/15 bg-[#060a14] px-3 py-2 font-mono-tabular text-xs text-white focus-visible:outline-2 focus-visible:outline-[#10b981]"
            />
          </div>
          <div>
            <label className="block text-[11px] font-medium text-slate-400">
              GitHub Repository Name
            </label>
            <input
              type="text"
              value={ghRepo}
              onChange={(e) => {
                const v = e.target.value;
                setGhRepo(v);
                try {
                  localStorage.setItem('tradelens_gh_repo', v);
                } catch {}
              }}
              placeholder="trade-lens"
              className="mt-1 w-full rounded-lg border border-white/15 bg-[#060a14] px-3 py-2 font-mono-tabular text-xs text-white focus-visible:outline-2 focus-visible:outline-[#10b981]"
            />
          </div>
          <div>
            <label className="block text-[11px] font-medium text-slate-400">
              Branch
            </label>
            <input
              type="text"
              value={ghBranch}
              onChange={(e) => {
                const v = e.target.value;
                setGhBranch(v);
                try {
                  localStorage.setItem('tradelens_gh_branch', v);
                } catch {}
              }}
              placeholder="main"
              className="mt-1 w-full rounded-lg border border-white/15 bg-[#060a14] px-3 py-2 font-mono-tabular text-xs text-white focus-visible:outline-2 focus-visible:outline-[#10b981]"
            />
          </div>
        </div>

        <pre className="mt-3 overflow-x-auto rounded-lg border border-white/10 bg-[#060a14] p-3 font-mono-tabular text-xs text-[#10b981]">
          <code>{githubShortCode}</code>
        </pre>
      </div>

      {/* Short 1-Line Vercel Loader Card */}
      <div className="rounded-xl border border-[#00e5ff]/35 bg-gradient-to-r from-[#0e1a36] to-[#0c1324] p-5 sm:p-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-base font-bold text-white">
              {lang === 'bn'
                ? 'শর্ট ১-লাইন JS বুকমার্কলেট (Vercel-এর জন্য)'
                : 'Short 1-Line JS Bookmarklet (Vercel Ready)'}
            </h2>
            <p className="mt-1 text-xs text-slate-300">
              {lang === 'bn'
                ? 'Vercel-এ ডিপ্লয় করার পর এই ১ লাইনের শর্ট কোডটি বুকমার্ক হিসেবে সেভ করে কোটেক্স পেজে ক্লিক করলেই ফুল স্ক্রিনে মুভেবল লোগো অর্ব চালু হবে।'
                : 'Save this 1-line loader as a browser bookmark after deploying to Vercel and tap it on Quotex to launch the movable orb.'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => handleCopy('short')}
            className="btn-3d-cyan inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg bg-[#00e5ff] px-4 py-2.5 text-xs font-bold text-slate-950 hover:bg-[#33ecff]"
          >
            {copiedMode === 'short' ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
            <span>
              {copiedMode === 'short'
                ? t.copiedBtn
                : lang === 'bn'
                ? 'শর্ট কোড কপি করুন'
                : 'Copy 1-Line Loader'}
            </span>
          </button>
        </div>

        <pre className="mt-3 overflow-x-auto rounded-lg border border-white/10 bg-[#060a14] p-3 font-mono-tabular text-xs text-[#00e5ff]">
          <code>{shortOneLineLoader}</code>
        </pre>
      </div>

      <div className="rounded-xl border border-white/10 bg-[#0c1324] p-5 sm:p-6">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <div className="flex items-center gap-2 text-[#00e5ff]">
              <Code2 className="h-5 w-5" />
              <h2 className="text-lg font-bold text-white">{t.exportTitle}</h2>
            </div>
            <p className="mt-1.5 max-w-2xl text-sm text-slate-400">{t.exportSubtitle}</p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => handleCopy('js')}
              className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg bg-[#00e5ff] px-4 py-2.5 text-xs font-bold text-slate-950 hover:bg-[#33ecff]"
            >
              {copiedMode === 'js' ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
              <span>{copiedMode === 'js' ? t.copiedBtn : t.copyJsBtn}</span>
            </button>

            <button
              type="button"
              onClick={handleDownloadJs}
              className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border border-white/15 bg-[#111a30] px-4 py-2.5 text-xs font-semibold text-white hover:border-[#00e5ff]/60 hover:text-[#00e5ff]"
            >
              <Download className="h-4 w-4" />
              <span>{t.downloadJsBtn}</span>
            </button>

            <button
              type="button"
              onClick={() => handleCopy('bm')}
              className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border border-[#a855f7]/50 bg-[#a855f7]/15 px-4 py-2.5 text-xs font-semibold text-white hover:bg-[#a855f7]/25"
            >
              {copiedMode === 'bm' ? <Check className="h-4 w-4" /> : <Bookmark className="h-4 w-4" />}
              <span>{copiedMode === 'bm' ? t.copiedBtn : t.copyBookmarkletBtn}</span>
            </button>
          </div>
        </div>

        <div className="mt-5 flex flex-wrap items-center justify-between gap-4 border-t border-white/10 pt-4">
          <label className="flex cursor-pointer items-center gap-2.5 text-xs text-slate-300">
            <input
              type="checkbox"
              checked={includeActiveKeys}
              onChange={(e) => setIncludeActiveKeys(e.target.checked)}
              className="h-4 w-4 accent-[#00e5ff]"
            />
            <span>{t.includeActiveKeysLabel}</span>
          </label>

          {/* Draggable Bookmarklet Link */}
          <a
            href={bookmarkletUrl}
            onClick={(e) => {
              e.preventDefault();
              handleCopy('bm');
            }}
            className="inline-flex items-center gap-2 rounded-lg border border-dashed border-[#00e5ff]/60 bg-[#00e5ff]/10 px-3.5 py-2 text-xs font-semibold text-[#00e5ff] hover:bg-[#00e5ff]/20"
          >
            <Bookmark className="h-3.5 w-3.5" />
            <span>{t.dragBookmarkletBtn}</span>
          </a>
        </div>

        <div className="mt-4 overflow-hidden rounded-xl border border-white/10 bg-[#060a14]">
          <div className="flex items-center justify-between border-b border-white/10 px-4 py-2 text-xs text-slate-400">
            <span className="font-mono-tabular">trade-lens-bot.js</span>
            <span className="font-mono-tabular">{jsCode.length.toLocaleString()} bytes</span>
          </div>
          <pre className="max-h-96 overflow-auto p-4 font-mono-tabular text-xs leading-relaxed text-slate-300">
            <code>{jsCode}</code>
          </pre>
        </div>
      </div>

      {/* GitHub & Vercel Hosting Guide */}
      <div className="rounded-xl border border-white/10 bg-[#0c1324] p-5 sm:p-6">
        <div className="flex items-center gap-2 text-base font-bold text-white">
          <Rocket className="h-5 w-5 text-[#10b981]" />
          <h3>{t.vercelGuideTitle}</h3>
        </div>
        <ol className="mt-4 space-y-3 text-sm text-slate-300">
          {t.vercelGuideSteps.map((step, i) => (
            <li key={i} className="flex gap-3">
              <span className="font-mono-tabular font-bold text-[#00e5ff]">0{i + 1}.</span>
              <span>{step}</span>
            </li>
          ))}
        </ol>
      </div>
    </div>
  );
};
