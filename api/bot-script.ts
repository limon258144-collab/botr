import crypto from 'crypto';
import fs from 'fs';
import JavaScriptObfuscator from 'javascript-obfuscator';
import path from 'path';
import { PROTECTED_BOT_BUNDLE } from './_protectedBotBundle.ts';

const PROTECTED_BANNER = '/* TRADE LENS PROTECTED MODULE */';
const obfuscationCache = new Map<string, string>();
let cachedFileSourceKey = '';
let cachedProtectedScript = '';

export function obfuscateBotCode(sourceCode: string, bookmarkletSafe = false): string {
  const trimmed = sourceCode.trim();
  if (!trimmed) {
    throw new Error('Source code is empty.');
  }
  if (trimmed.startsWith(PROTECTED_BANNER)) {
    return trimmed;
  }

  const hash = crypto
    .createHash('sha256')
    .update(`${bookmarkletSafe ? 'bm' : 'js'}:${trimmed}`)
    .digest('hex');

  const cached = obfuscationCache.get(hash);
  if (cached) {
    return cached;
  }

  const result = JavaScriptObfuscator.obfuscate(trimmed, {
    compact: true,
    controlFlowFlattening: !bookmarkletSafe,
    controlFlowFlatteningThreshold: bookmarkletSafe ? 0 : 0.25,
    deadCodeInjection: !bookmarkletSafe,
    deadCodeInjectionThreshold: bookmarkletSafe ? 0 : 0.1,
    debugProtection: false,
    disableConsoleOutput: false,
    identifierNamesGenerator: 'hexadecimal',
    log: false,
    numbersToExpressions: true,
    renameGlobals: false,
    selfDefending: false,
    simplify: true,
    splitStrings: true,
    splitStringsChunkLength: bookmarkletSafe ? 12 : 6,
    stringArray: true,
    stringArrayCallsTransform: true,
    stringArrayCallsTransformThreshold: bookmarkletSafe ? 0.5 : 0.75,
    stringArrayEncoding: ['rc4'],
    stringArrayIndexShift: true,
    stringArrayRotate: true,
    stringArrayShuffle: true,
    stringArrayWrappersCount: bookmarkletSafe ? 1 : 2,
    stringArrayWrappersChainedCalls: false,
    stringArrayWrappersType: 'function',
    transformObjectKeys: true,
    unicodeEscapeSequence: false
  });

  const rawObf = result.getObfuscatedCode().replace(/\r?\n/g, '');
  const obfuscated = `${PROTECTED_BANNER}${rawObf}`;
  if (obfuscationCache.size >= 24) {
    const firstKey = obfuscationCache.keys().next().value;
    if (firstKey) obfuscationCache.delete(firstKey);
  }
  obfuscationCache.set(hash, obfuscated);
  return obfuscated;
}

function getProtectedWidgetBundle(): string | null {
  const candidates = [
    path.resolve(process.cwd(), 'public', 'trade-lens-bot.js'),
    path.resolve(process.cwd(), 'trade-lens-bot.js')
  ];

  for (const filePath of candidates) {
    try {
      if (!fs.existsSync(filePath)) continue;
      const stat = fs.statSync(filePath);
      const cacheKey = `${filePath}:${stat.mtimeMs}:${stat.size}`;
      if (cachedFileSourceKey === cacheKey && cachedProtectedScript) {
        return cachedProtectedScript;
      }
      const raw = fs.readFileSync(filePath, 'utf8');
      const protectedJs = obfuscateBotCode(raw, false);
      cachedFileSourceKey = cacheKey;
      cachedProtectedScript = protectedJs;
      return protectedJs;
    } catch (err) {
      console.warn('[TRADE LENS][bot-script] Runtime obfuscation fallback:', err instanceof Error ? err.message : err);
    }
  }

  return PROTECTED_BOT_BUNDLE || null;
}

interface ReqLike {
  method?: string;
  headers?: Record<string, string | string[] | undefined>;
  body?: unknown;
}

interface ResLike {
  setHeader: (name: string, value: string) => void;
  status: (code: number) => ResLike;
  json: (data: unknown) => void;
  send?: (body: string) => void;
  end: (body?: string) => void;
}

function sendTextOrHtml(res: ResLike, statusCode: number, body: string): void {
  const target = res.status(statusCode);
  if (typeof target.send === 'function') {
    target.send(body);
  } else {
    target.end(body);
  }
}

function isDirectBrowserNavigation(headers: ReqLike['headers']): boolean {
  const h = headers || {};
  const secDest = String(h['sec-fetch-dest'] || '').toLowerCase();
  const secMode = String(h['sec-fetch-mode'] || '').toLowerCase();
  const accept = String(h['accept'] || '').toLowerCase();

  if (secDest === 'document' || secDest === 'iframe') return true;
  if (secMode === 'navigate' && accept.includes('text/html') && secDest !== 'script') return true;
  return false;
}

export function handleServeProtectedBotScript(req: ReqLike, res: ResLike): void {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Robots-Tag', 'noindex, nofollow');
  res.setHeader('Referrer-Policy', 'no-referrer');

  if (req.method === 'OPTIONS') {
    res.status(204).end();
    return;
  }

  if (isDirectBrowserNavigation(req.headers)) {
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store');
    sendTextOrHtml(
      res,
      403,
      '<!doctype html><html><head><meta charset="utf-8"><title>TRADE LENS · Protected</title></head><body style="margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:#060a14;color:#22d3ee;font-family:system-ui,sans-serif"><div style="border:1px solid rgba(34,211,238,0.35);background:#0c1324;padding:24px 28px;border-radius:14px;text-align:center;max-width:360px"><div style="font-size:15px;font-weight:800;letter-spacing:.08em">TRADE LENS · LOCKED</div><p style="margin:10px 0 0;font-size:13px;color:#94a3b8">Direct code viewing is disabled for security protection.</p></div></body></html>'
    );
    return;
  }

  try {
    const protectedBundle = getProtectedWidgetBundle();
    if (!protectedBundle) {
      res.status(404).json({ error: 'Bot bundle not found.' });
      return;
    }

    res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, max-age=0, must-revalidate');
    sendTextOrHtml(res, 200, protectedBundle);
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Failed to serve protected bot bundle.';
    res.status(500).json({ error: msg });
  }
}

export default async function handler(req: ReqLike, res: ResLike): Promise<void> {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') {
    res.status(204).end();
    return;
  }

  if (req.method === 'GET') {
    handleServeProtectedBotScript(req, res);
    return;
  }

  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Method Not Allowed' });
    return;
  }

  let body: { code?: unknown; bookmarkletSafe?: unknown } = {};
  if (typeof req.body === 'string') {
    try {
      body = JSON.parse(req.body) as typeof body;
    } catch {
      res.status(400).json({ error: 'Invalid JSON body.' });
      return;
    }
  } else if (req.body && typeof req.body === 'object') {
    body = req.body as typeof body;
  }

  const code = typeof body.code === 'string' ? body.code : '';
  if (!code.trim()) {
    res.status(400).json({ error: 'Bot code is required.' });
    return;
  }
  if (code.length > 500_000) {
    res.status(413).json({ error: 'Bot source exceeds size limit.' });
    return;
  }

  try {
    const bookmarkletSafe = body.bookmarkletSafe === true;
    const obfuscatedCode = obfuscateBotCode(code, bookmarkletSafe);
    res.status(200).json({ obfuscatedCode });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Obfuscation failed.';
    res.status(500).json({ error: msg });
  }
}
