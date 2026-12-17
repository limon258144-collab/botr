import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Bookmark, Check, Code2, Copy, Download, Eye, EyeOff, FileCode2, Lock, Rocket, ShieldCheck } from 'lucide-react';
import { Language, PassKeyRecord } from '../types/trading';
import { fetchTradeLensApi } from '../utils/apiFallback';
import { generateBookmarkletUrl, generateStandaloneBotCode } from '../utils/botGenerator';
import { TRANSLATIONS } from '../utils/i18n';

interface ExportBotViewProps {
  lang: Language;
  passKeys: PassKeyRecord[];
}

function buildNoLinkScriptLoader(targetUrlPrefix: string, appendTimestamp: boolean): string {
  const key = 73;
  const encoded = Array.from(targetUrlPrefix).map((ch) => ch.charCodeAt(0) ^ key);
  const srcExpr = appendTimestamp
    ? `_0x.map(function(c){return String.fromCharCode(c^${key})}).join('')+Date.now()`
    : `_0x.map(function(c){return String.fromCharCode(c^${key})}).join('')`;
  return `javascript:(function(){var _0x=[${encoded.join(',')}],_0xs=document.createElement('script');_0xs.src=${srcExpr};_0xs.onerror=function(){var _0xd=document.createElement('div');_0xd.textContent='TRADE LENS: Blocked by CSP or not deployed yet. Use Offline Bookmarklet below!';_0xd.style.cssText='position:fixed;bottom:20px;left:20px;z-index:2147483647;background:#111a30;color:#00e5ff;border:1px solid #00e5ff;padding:10px 14px;border-radius:10px;font:12px sans-serif';document.body.appendChild(_0xd);setTimeout(function(){_0xd.remove()},4000)};(document.head||document.documentElement).appendChild(_0xs);})();`;
}

function buildFallbackXorWrapper(rawCode: string): string {
  const k1 = 37 + Math.floor(Math.random() * 91);
  const k2 = 13 + Math.floor(Math.random() * 59);
  const salt = 7 + Math.floor(Math.random() * 19);
  const utf8 = new TextEncoder().encode(rawCode);
  const encBytes = new Uint8Array(utf8.length);
  for (let i = 0; i < utf8.length; i++) {
    const mask = ((k1 + i * salt) ^ ((k2 * (i + 3)) & 0xff)) & 0xff;
    encBytes[i] = ((utf8[i] ^ mask) + ((i + k2) & 0x3f)) & 0xff;
  }
  let bin = '';
  for (let i = 0; i < encBytes.length; i += 0x8000) {
    bin += String.fromCharCode(...encBytes.subarray(i, i + 0x8000));
  }
  const b64 = btoa(bin);
  return `(function(_0x0,_0x1,_0x2,_0x3){'use strict';var _0xa=atob(_0x0),_0xb=new Uint8Array(_0xa.length);for(var _0xi=0;_0xi<_0xa.length;_0xi++){var _0xm=((_0x1+_0xi*_0x3)^((_0x2*(_0xi+3))&255))&255;_0xb[_0xi]=(((_0xa.charCodeAt(_0xi)-((_0xi+_0x2)&63))+256)&255)^_0xm;}var _0xs=new TextDecoder().decode(_0xb);(0,Function)(_0xs)();})('${b64}',${k1},${k2},${salt});`;
}

async function copyTextToClipboard(text: string): Promise<boolean> {
  if (!text) return false;
  try {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fallback below
  }
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.top = '-9999px';
    ta.style.left = '-9999px';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.focus();
    ta.select();
    ta.setSelectionRange(0, text.length);
    const ok = document.execCommand('copy');
    document.body.removeChild(ta);
    return ok;
  } catch {
    return false;
  }
}

export const ExportBotView: React.FC<ExportBotViewProps> = ({ lang, passKeys }) => {
  const t = TRANSLATIONS[lang];
  const [includeActiveKeys, setIncludeActiveKeys] = useState(true);
  const [protectCode, setProtectCode] = useState(true);
  const [copiedMode, setCopiedMode] = useState<'js' | 'bm' | 'short' | 'gh' | 'fullapp' | null>(null);
  const [protectedJsCode, setProtectedJsCode] = useState<string>('');
  const [protectedBmJsCode, setProtectedBmJsCode] = useState<string>('');
  const [isObfuscating, setIsObfuscating] = useState(false);
  const [completeAppHtml, setCompleteAppHtml] = useState<string>('');
  const [loadingCompleteApp, setLoadingCompleteApp] = useState(false);
  const [completeAppError, setCompleteAppError] = useState<string | null>(null);
  const [showCompleteAppCode, setShowCompleteAppCode] = useState(false);
  const requestSeqRef = useRef(0);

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

  const originUrl = (() => {
    if (typeof window === 'undefined' || !window.location?.origin?.startsWith('http')) {
      return 'https://botr-wrys.vercel.app';
    }
    const host = window.location.hostname.toLowerCase();
    if (host === 'localhost' || host === '127.0.0.1' || host.endsWith('.run.app')) {
      return 'https://botr-wrys.vercel.app';
    }
    return window.location.origin;
  })();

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

  const githubShortCode = useMemo(
    () =>
      buildNoLinkScriptLoader(
        `https://cdn.jsdelivr.net/gh/${cleanUser}/${cleanRepo}@${cleanBranch}/trade-lens-bot.js`,
        false
      ),
    [cleanUser, cleanRepo, cleanBranch]
  );

  const shortOneLineLoader = useMemo(
    () => buildNoLinkScriptLoader(`${originUrl}/trade-lens-bot.js?v=`, true),
    [originUrl]
  );

  const rawJsCode = useMemo(
    () => generateStandaloneBotCode(passKeys, includeActiveKeys),
    [passKeys, includeActiveKeys]
  );

  useEffect(() => {
    if (!protectCode) {
      setProtectedJsCode(rawJsCode);
      setProtectedBmJsCode(rawJsCode);
      setIsObfuscating(false);
      return;
    }

    const seq = ++requestSeqRef.current;
    let cancelled = false;
    setIsObfuscating(true);

    const requestProtected = async (bookmarkletSafe: boolean): Promise<string> => {
      try {
        const res = await fetchTradeLensApi('/api/bot-script', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ code: rawJsCode, bookmarkletSafe })
        });
        const data = (await res.json().catch(() => ({}))) as { obfuscatedCode?: string };
        if (res.ok && data.obfuscatedCode) {
          return data.obfuscatedCode;
        }
      } catch {
        // Fallback to local XOR wrapper if offline
      }
      return buildFallbackXorWrapper(rawJsCode);
    };

    void (async () => {
      const heavyOut = await requestProtected(false);
      if (cancelled || seq !== requestSeqRef.current) return;
      const bmOut = await requestProtected(true);
      if (cancelled || seq !== requestSeqRef.current) return;
      setProtectedJsCode(heavyOut);
      setProtectedBmJsCode(bmOut);
      setIsObfuscating(false);
    })();

    return () => {
      cancelled = true;
    };
  }, [rawJsCode, protectCode]);

  const loadCompleteAppBundle = async (): Promise<string> => {
    if (completeAppHtml) return completeAppHtml;
    setLoadingCompleteApp(true);
    setCompleteAppError(null);
    try {
      const tryFetch = async (url: string): Promise<string> => {
        const res = await fetch(url);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const txt = await res.text();
        if (!txt || !txt.toLowerCase().includes('<html')) {
          throw new Error('Invalid bundle response');
        }
        return txt;
      };
      let htmlText = '';
      try {
        htmlText = await tryFetch('/trade-lens-complete.html');
      } catch {
        htmlText = await tryFetch('https://botr-wrys.vercel.app/trade-lens-complete.html');
      }
      setCompleteAppHtml(htmlText);
      return htmlText;
    } catch {
      const errMsg =
        lang === 'bn'
          ? 'সম্পূর্ণ অ্যাপ কোড লোড করা যায়নি। অনুগ্রহ করে আবার চেষ্টা করুন।'
          : 'Could not load complete app bundle. Please try again.';
      setCompleteAppError(errMsg);
      return '';
    } finally {
      setLoadingCompleteApp(false);
    }
  };

  useEffect(() => {
    void loadCompleteAppBundle();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const activeJsCode = protectCode
    ? protectedJsCode || buildFallbackXorWrapper(rawJsCode)
    : rawJsCode;

  const activeBmJsCode = protectCode
    ? protectedBmJsCode || buildFallbackXorWrapper(rawJsCode)
    : rawJsCode;

  const bookmarkletUrl = useMemo(() => generateBookmarkletUrl(activeBmJsCode), [activeBmJsCode]);

  const handleCopy = async (mode: 'js' | 'bm' | 'short' | 'gh' | 'fullapp') => {
    let payload = '';
    if (mode === 'fullapp') {
      payload = await loadCompleteAppBundle();
      if (!payload) return;
    } else {
      payload =
        mode === 'js'
          ? activeJsCode
          : mode === 'bm'
          ? bookmarkletUrl
          : mode === 'gh'
          ? githubShortCode
          : shortOneLineLoader;
    }
    const ok = await copyTextToClipboard(payload);
    if (ok) {
      setCopiedMode(mode);
      window.setTimeout(() => setCopiedMode((prev) => (prev === mode ? null : prev)), 2200);
    }
  };

  const handleDownloadCompleteApp = async () => {
    const htmlPayload = await loadCompleteAppBundle();
    if (!htmlPayload) return;
    const blob = new Blob([htmlPayload], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'trade-lens-complete.html';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleDownloadJs = () => {
    const blob = new Blob([activeJsCode], { type: 'application/javascript;charset=utf-8' });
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
      {/* Complete A-to-Z Standalone Full App Code (1-Click Copy & Paste Anywhere) */}
      <div className="rounded-xl border border-[#f59e0b]/45 bg-gradient-to-r from-[#1c1608] via-[#13172b] to-[#0c1324] p-5 sm:p-6">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <FileCode2 className="h-5 w-5 text-[#fbbf24]" />
              <h2 className="text-base font-bold text-white sm:text-lg">
                {lang === 'bn'
                  ? 'সম্পূর্ণ অ্যাপ A-to-Z কোড (এক ফাইলে পুরো সিস্টেম কপি করুন)'
                  : 'Complete A-to-Z Full App Code (Single-File Clone)'}
              </h2>
              <span className="inline-flex items-center gap-1 rounded-md border border-[#fbbf24]/40 bg-[#fbbf24]/15 px-2 py-0.5 text-[10px] font-bold text-[#fcd34d]">
                <span>{lang === 'bn' ? 'সব ফিচারসহ A-Z' : 'All Features Included'}</span>
              </span>
            </div>
            <p className="mt-1.5 max-w-3xl text-xs leading-relaxed text-slate-300">
              {lang === 'bn'
                ? 'এই একটি সম্পূর্ণ HTML কোডের ভেতরে পুরো TRADE LENS অ্যাপের A-to-Z সব ফিচার আছে—চার্ট টার্মিনাল, পাস কী লক, অ্যাডমিন প্যানেল, ফায়ারবেজ সিঙ্ক, Gemini অ্যানালাইসিস, বাংলা ভয়েস কন্ট্রোল ও বট এক্সপোর্ট। এটি কপি করে যেকোনো HTML ফাইল, হোস্টিং, Blogger বা নতুন প্রজেক্টে পেস্ট করলেই সাথে সাথে হুবহু এই পুরো অ্যাপটি তৈরি হয়ে যাবে।'
                : 'Contains the entire A-to-Z TRADE LENS web app in a single self-contained HTML bundle—Chart Terminal, PassKey Gate, Admin Panel, Firebase Sync, Gemini AI Scan, Voice Control, and Bot Exporter. Paste into any HTML file or static host and it launches identically.'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void handleCopy('fullapp')}
              disabled={loadingCompleteApp}
              className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg bg-[#fbbf24] px-4 py-2.5 text-xs font-bold text-slate-950 hover:bg-[#fcd34d] disabled:opacity-60"
            >
              {copiedMode === 'fullapp' ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
              <span>
                {copiedMode === 'fullapp'
                  ? t.copiedBtn
                  : loadingCompleteApp
                  ? lang === 'bn'
                    ? 'কোড প্রস্তুত হচ্ছে...'
                    : 'Preparing...'
                  : lang === 'bn'
                  ? 'সম্পূর্ণ A-to-Z কোড কপি করুন'
                  : 'Copy Complete A-to-Z Code'}
              </span>
            </button>

            <button
              type="button"
              onClick={() => void handleDownloadCompleteApp()}
              disabled={loadingCompleteApp}
              className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-white/15 bg-[#111a30] px-4 py-2.5 text-xs font-semibold text-white hover:border-[#fbbf24]/60 hover:text-[#fcd34d] disabled:opacity-60"
            >
              <Download className="h-4 w-4" />
              <span>
                {lang === 'bn' ? 'HTML ফাইল ডাউনলোড' : 'Download HTML'}
              </span>
            </button>

            <button
              type="button"
              onClick={() => {
                if (!completeAppHtml) void loadCompleteAppBundle();
                setShowCompleteAppCode((prev) => !prev);
              }}
              className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-white/15 bg-[#060a14] px-3.5 py-2.5 text-xs font-semibold text-slate-200 hover:border-white/30"
            >
              {showCompleteAppCode ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              <span>
                {showCompleteAppCode
                  ? lang === 'bn'
                    ? 'কোড লুকান'
                    : 'Hide Code'
                  : lang === 'bn'
                  ? 'কোড দেখুন'
                  : 'View Code'}
              </span>
            </button>
          </div>
        </div>

        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400">
          <span className="font-mono-tabular">
            trade-lens-complete.html · {completeAppHtml ? `${(completeAppHtml.length / 1024).toFixed(1)} KB (${completeAppHtml.length.toLocaleString()} chars)` : loadingCompleteApp ? '...' : 'Ready'}
          </span>
          {completeAppError && <span className="text-[#ef4444]">{completeAppError}</span>}
        </div>

        {showCompleteAppCode && (
          <div className="mt-3 overflow-hidden rounded-xl border border-white/10 bg-[#060a14]">
            <textarea
              readOnly
              value={completeAppHtml || (loadingCompleteApp ? '// Loading complete A-to-Z app bundle...' : '')}
              onFocus={(e) => e.currentTarget.select()}
              rows={10}
              className="w-full resize-y bg-transparent p-3 font-mono-tabular text-[11px] leading-relaxed text-[#fcd34d] focus:outline-none"
            />
          </div>
        )}
      </div>

      {/* Direct GitHub No-Link Short Code Generator */}
      <div className="rounded-xl border border-[#10b981]/40 bg-gradient-to-r from-[#0b1f29] to-[#0c1324] p-5 sm:p-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-base font-bold text-white">
                {lang === 'bn'
                  ? 'গিটহাব লিংক-মুক্ত শর্ট কোড (কোড হাইড ও প্রোটেক্টেড)'
                  : 'No-Link Protected GitHub Short Code'}
              </h2>
              <span className="inline-flex items-center gap-1 rounded-md border border-[#10b981]/40 bg-[#10b981]/15 px-2 py-0.5 text-[10px] font-bold text-[#34d399]">
                <Lock className="h-3 w-3" />
                <span>{lang === 'bn' ? 'কোনো লিংক শো করবে না' : 'Zero Plain URL'}</span>
              </span>
            </div>
            <p className="mt-1 text-xs text-slate-300">
              {lang === 'bn'
                ? 'এই শর্ট কোডের ভেতরে কোনো http/https লিংক নেই—তাই হোয়াটসঅ্যাপ বা মেসেঞ্জারে শেয়ার করলেও লিংক তৈরি হবে না এবং কেউ কোড দেখতে পারবে না।'
                : 'Contains zero plain URLs so sharing on WhatsApp/Telegram will not turn into a clickable link or expose source.'}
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
                ? 'লিংক-মুক্ত গিটহাব কোড কপি'
                : 'Copy No-Link GitHub Code'}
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

      {/* No-Link Short 1-Line Vercel Loader Card */}
      <div className="rounded-xl border border-[#00e5ff]/35 bg-gradient-to-r from-[#0e1a36] to-[#0c1324] p-5 sm:p-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-base font-bold text-white">
                {lang === 'bn'
                  ? 'লিংক-মুক্ত সিকিউর শর্ট কোড (Vercel / হোয়াটসঅ্যাপ সেফ)'
                  : 'No-Link Protected 1-Line Bookmarklet (WhatsApp Safe)'}
              </h2>
              <span className="inline-flex items-center gap-1 rounded-md border border-[#00e5ff]/40 bg-[#00e5ff]/15 px-2 py-0.5 text-[10px] font-bold text-[#67e8f9]">
                <ShieldCheck className="h-3 w-3" />
                <span>{lang === 'bn' ? 'অ্যান্টি-থেফট লকড' : 'Direct View Blocked'}</span>
              </span>
            </div>
            <p className="mt-1 text-xs text-slate-300">
              {lang === 'bn'
                ? 'এতে কোনো প্লেইন লিংক নেই—কাউকে দিলে লিংক হিসেবে ওপেন হবে না এবং ব্রাউজারে সরাসরি খুলতে চাইলে ব্লক করে দেবে। শুধু বুকমার্ক করে কোটেক্সে চালাতে পারবে।'
                : 'Hides the URL via encoded bytes so sharing it never produces a clickable link, while direct browser visits are blocked with 403.'}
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
                ? 'লিংক-মুক্ত শর্ট কোড কপি'
                : 'Copy No-Link Short Code'}
            </span>
          </button>
        </div>

        <pre className="mt-3 overflow-x-auto rounded-lg border border-white/10 bg-[#060a14] p-3 font-mono-tabular text-xs text-[#00e5ff]">
          <code>{shortOneLineLoader}</code>
        </pre>
      </div>

      {/* Full Protected / Obfuscated JS & Offline Bookmarklet */}
      <div className="rounded-xl border border-white/10 bg-[#0c1324] p-5 sm:p-6">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <div className="flex flex-wrap items-center gap-2 text-[#00e5ff]">
              <Code2 className="h-5 w-5" />
              <h2 className="text-lg font-bold text-white">{t.exportTitle}</h2>
              {protectCode && (
                <span className="inline-flex items-center gap-1 rounded-md border border-[#a855f7]/50 bg-[#a855f7]/20 px-2 py-0.5 text-[10px] font-bold text-[#e9d5ff]">
                  <Lock className="h-3 w-3" />
                  <span>
                    {isObfuscating
                      ? lang === 'bn'
                        ? 'কোড এনক্রিপ্ট হচ্ছে...'
                        : 'Obfuscating...'
                      : lang === 'bn'
                      ? 'কোড হাইড (Obfuscated _0x + RC4)'
                      : 'Protected (_0x + RC4)'}
                  </span>
                </span>
              )}
            </div>
            <p className="mt-1.5 max-w-2xl text-sm text-slate-400">{t.exportSubtitle}</p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => handleCopy('js')}
              disabled={protectCode && isObfuscating}
              className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg bg-[#00e5ff] px-4 py-2.5 text-xs font-bold text-slate-950 hover:bg-[#33ecff] disabled:opacity-60"
            >
              {copiedMode === 'js' ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
              <span>{copiedMode === 'js' ? t.copiedBtn : t.copyJsBtn}</span>
            </button>

            <button
              type="button"
              onClick={handleDownloadJs}
              disabled={protectCode && isObfuscating}
              className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border border-white/15 bg-[#111a30] px-4 py-2.5 text-xs font-semibold text-white hover:border-[#00e5ff]/60 hover:text-[#00e5ff] disabled:opacity-60"
            >
              <Download className="h-4 w-4" />
              <span>{t.downloadJsBtn}</span>
            </button>

            <button
              type="button"
              onClick={() => handleCopy('bm')}
              disabled={protectCode && isObfuscating}
              className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border border-[#a855f7]/50 bg-[#a855f7]/15 px-4 py-2.5 text-xs font-semibold text-white hover:bg-[#a855f7]/25 disabled:opacity-60"
            >
              {copiedMode === 'bm' ? <Check className="h-4 w-4" /> : <Bookmark className="h-4 w-4" />}
              <span>
                {copiedMode === 'bm'
                  ? t.copiedBtn
                  : lang === 'bn'
                  ? 'অফলাইন বুকমার্কলেট কপি (লিংক ছাড়া)'
                  : t.copyBookmarkletBtn}
              </span>
            </button>
          </div>
        </div>

        <div className="mt-5 flex flex-wrap items-center justify-between gap-4 border-t border-white/10 pt-4">
          <div className="flex flex-wrap items-center gap-5">
            <label className="flex cursor-pointer items-center gap-2.5 text-xs text-slate-300">
              <input
                type="checkbox"
                checked={protectCode}
                onChange={(e) => setProtectCode(e.target.checked)}
                className="h-4 w-4 accent-[#a855f7]"
              />
              <span className="font-semibold text-[#e9d5ff]">
                {lang === 'bn'
                  ? 'কোড হাইড সিকিউরিটি অন (_0x আবল-তাবল কোড, কেউ চুরি করতে পারবে না)'
                  : 'Code Protection & Obfuscation ON (Anti-Theft)'}
              </span>
            </label>

            <label className="flex cursor-pointer items-center gap-2.5 text-xs text-slate-300">
              <input
                type="checkbox"
                checked={includeActiveKeys}
                onChange={(e) => setIncludeActiveKeys(e.target.checked)}
                className="h-4 w-4 accent-[#00e5ff]"
              />
              <span>{t.includeActiveKeysLabel}</span>
            </label>
          </div>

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
            <span className="font-mono-tabular">
              trade-lens-bot.js {protectCode ? '· PROTECTED' : '· SOURCE'}
            </span>
            <span className="font-mono-tabular">
              {isObfuscating ? '...' : `${activeJsCode.length.toLocaleString()} bytes`}
            </span>
          </div>
          <pre className="max-h-96 overflow-auto p-4 font-mono-tabular text-xs leading-relaxed text-slate-300">
            <code>
              {protectCode && isObfuscating
                ? lang === 'bn'
                  ? '// সিকিউর আবল-তাবল কোড (_0x + RC4) তৈরি হচ্ছে...'
                  : '// Generating protected obfuscated code...'
                : activeJsCode}
            </code>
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
