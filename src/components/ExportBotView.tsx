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
  const [copiedMode, setCopiedMode] = useState<'js' | 'bm' | null>(null);

  const jsCode = useMemo(
    () => generateStandaloneBotCode(passKeys, includeActiveKeys),
    [passKeys, includeActiveKeys]
  );

  const bookmarkletUrl = useMemo(() => generateBookmarkletUrl(jsCode), [jsCode]);

  const handleCopy = (mode: 'js' | 'bm') => {
    const payload = mode === 'js' ? jsCode : bookmarkletUrl;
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
