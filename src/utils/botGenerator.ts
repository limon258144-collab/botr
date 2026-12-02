import { FIREBASE_PUBLIC_CONFIG } from '../firebase';
import { PassKeyRecord } from '../types/trading';
import { getPassKeyStatus } from './passkeyStorage';

export function generateStandaloneBotCode(
  passKeys: PassKeyRecord[],
  includeActiveKeys: boolean
): string {
  const activeRecords = includeActiveKeys
    ? passKeys
        .filter((k) => getPassKeyStatus(k) === 'ACTIVE')
        .map((k) => ({ key: k.key, expiresAt: k.expiresAt, label: k.label }))
    : [
        {
          key: '12345678910111213141516171820',
          expiresAt: Date.now() + 24 * 60 * 60 * 1000,
          label: 'Default 24h Key'
        }
      ];

  const serializedKeys = JSON.stringify(activeRecords, null, 2);
  const appOrigin =
    typeof window !== 'undefined' &&
    window.location &&
    window.location.origin &&
    window.location.origin.indexOf('http') === 0
      ? window.location.origin.replace('://ais-dev-', '://ais-pre-')
      : 'https://ais-pre-e6tjtgjchuhceufh5ffprz-179064301585.asia-southeast1.run.app';

  return `(function () {
  'use strict';
  if (window.__TRADE_LENS_LOADED__) {
    var existing = document.getElementById('tl-root-host');
    if (existing) existing.style.display = 'block';
    if (typeof window.__TRADE_LENS_OPEN__ === 'function') window.__TRADE_LENS_OPEN__();
    return;
  }
  window.__TRADE_LENS_LOADED__ = true;

  var FB_PROJECT_ID = '${FIREBASE_PUBLIC_CONFIG.projectId}';
  var FB_DATABASE_ID = '${FIREBASE_PUBLIC_CONFIG.databaseId}';
  var FB_API_KEY = '${FIREBASE_PUBLIC_CONFIG.apiKey}';
  var PASSKEYS = ${serializedKeys};
  var SESSION_KEY = 'tradelens_injected_session_v1';
  var DEVICE_ID_KEY = 'tradelens_device_id_v1';
  var USED_KEYS_KEY = 'tradelens_used_keys_v1';
  var API_KEY_STORAGE = 'tradelens_user_gemini_api_key_v2';
  var API_MODE_STORAGE = 'tradelens_user_gemini_mode_v2';
  var TIMEFRAMES = ['5s', '10s', '15s', '20s', '30s', '1m'];
  var COUNTS = [1, 2, 3, 4, 5];

  function getDeviceId() {
    try {
      var cur = localStorage.getItem(DEVICE_ID_KEY);
      if (cur && /^[A-Z0-9_-]{6,64}$/.test(cur)) return cur;
      var chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
      var out = 'DEV-';
      for (var i = 0; i < 10; i++) {
        out += chars.charAt(Math.floor(Math.random() * chars.length));
      }
      localStorage.setItem(DEVICE_ID_KEY, out);
      return out;
    } catch (e) {
      return 'DEV-QUOTEX01';
    }
  }
  var MY_DEVICE_ID = getDeviceId();

  var state = {
    unlocked: false,
    activeKey: null,
    expiresAt: 0,
    expanded: false,
    talkMode: false,
    settingsMode: false,
    verifying: false,
    timeframe: '5s',
    tradeCount: 1,
    autoTrade: true,
    soundEnabled: true,
    cooldown: 0,
    scanning: false,
    keyInput: '',
    errorMsg: '',
    apiKey: '',
    apiEndpoint: 'gemini',
    apiKeyInput: '',
    apiKeyDone: false,
    apiKeyEditing: false,
    apiKeyVerifying: false,
    apiKeyError: '',
    scanError: '',
    lastTrade: null,
    chatInput: '',
    micListening: false,
    micNote: '',
    talkActive: false,
    talkMuted: true,
    talkSeconds: 0,
    talkThinking: false,
    talkError: '',
    chatMessages: [
      {
        sender: 'bot',
        text: 'হ্যালো! আমি ট্রেড লেন্স Gemini লাইভ বট। শুধুমাত্র ট্রেডিং, চার্ট অ্যানালাইসিস ও সিগন্যাল নিয়ে কথা বলুন—প্রতিবার অন করলে ১০ সেকেন্ড লাইভ থাকবে, তারপর অটো মিউট হবে।'
      }
    ]
  };

  var audioCtx = null;
  function getAudioCtx() {
    var Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return null;
    if (!audioCtx) audioCtx = new Ctx();
    if (audioCtx.state === 'suspended') {
      try { audioCtx.resume(); } catch (e) {}
    }
    return audioCtx;
  }
  function playToneAt(ctx, f1, f2, dur, type, peak, delay) {
    var start = ctx.currentTime + (delay || 0);
    var osc = ctx.createOscillator();
    var g = ctx.createGain();
    osc.type = type || 'triangle';
    osc.frequency.setValueAtTime(f1, start);
    if (f2 !== f1) osc.frequency.exponentialRampToValueAtTime(Math.max(40, f2), start + dur);
    g.gain.setValueAtTime(0.001, start);
    g.gain.exponentialRampToValueAtTime(peak || 0.08, start + 0.01);
    g.gain.exponentialRampToValueAtTime(0.001, start + dur);
    osc.connect(g);
    g.connect(ctx.destination);
    osc.start(start);
    osc.stop(start + dur + 0.01);
  }
  function playFx(f1, f2, dur) {
    if (!state.soundEnabled) return;
    try {
      var ctx = getAudioCtx();
      if (!ctx) return;
      playToneAt(ctx, f1, f2, dur, 'triangle', 0.08, 0);
    } catch (e) {}
  }
  function playStartupChime() {
    if (!state.soundEnabled) return false;
    try {
      var ctx = getAudioCtx();
      if (!ctx) return false;
      playToneAt(ctx, 523.25, 587.33, 0.14, 'sine', 0.085, 0);
      playToneAt(ctx, 659.25, 783.99, 0.15, 'triangle', 0.085, 0.09);
      playToneAt(ctx, 987.77, 1046.5, 0.22, 'sine', 0.095, 0.18);
      playToneAt(ctx, 1318.5, 1567.98, 0.28, 'sine', 0.06, 0.26);
      return ctx.state === 'running';
    } catch (e) {
      return false;
    }
  }

  function speakBn(text) {
    try {
      if (!('speechSynthesis' in window)) return;
      window.speechSynthesis.cancel();
      var u = new SpeechSynthesisUtterance(text);
      u.lang = 'bn-BD';
      u.rate = 1.02;
      window.speechSynthesis.speak(u);
    } catch (e) {}
  }

  function stopSpeakBn() {
    try {
      if ('speechSynthesis' in window) window.speechSynthesis.cancel();
    } catch (e) {}
  }

  function formatLeft(ms) {
    if (ms <= 0) return '00:00:00';
    var s = Math.floor(ms / 1000);
    var d = Math.floor(s / 86400);
    var h = Math.floor((s % 86400) / 3600);
    var m = Math.floor((s % 3600) / 60);
    var sec = s % 60;
    var p = function (n) { return (n < 10 ? '0' : '') + n; };
    return (d > 0 ? d + 'd ' : '') + p(h) + ':' + p(m) + ':' + p(sec);
  }

  var EPOCH_BASE_MS = 1700000000000;
  function signPassKeyPayload(payload) {
    var s1 = 2166136261;
    var s2 = 3735928559;
    var full = payload + '|TRADELENS_2026_VAULT_991';
    for (var i = 0; i < full.length; i++) {
      var c = full.charCodeAt(i);
      s1 ^= c;
      s1 = Math.imul(s1, 16777619);
      s2 ^= c + i * 17;
      s2 = Math.imul(s2, 2246822519);
    }
    var h = ((s1 >>> 0).toString(36) + (s2 >>> 0).toString(36)).toUpperCase();
    return (h + '000000').slice(0, 6);
  }
  function normalizePasskeyId(raw) {
    return (raw || '')
      .replace(/^\\s+|\\s+$/g, '')
      .toUpperCase()
      .replace(/[^A-Z0-9_-]/g, '-')
      .replace(/-+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 64);
  }
  function loadUsedKeys() {
    try {
      var raw = localStorage.getItem(USED_KEYS_KEY);
      if (!raw) return {};
      var parsed = JSON.parse(raw);
      return parsed && typeof parsed === 'object' ? parsed : {};
    } catch (e) {
      return {};
    }
  }
  function isKeyUsedLocally(rawKey) {
    var docId = normalizePasskeyId(rawKey);
    if (!docId) return false;
    var used = loadUsedKeys();
    return Boolean(used[docId] || used[(rawKey || '').trim().toUpperCase()]);
  }
  function markKeyUsedLocally(rawKey, deviceId) {
    var docId = normalizePasskeyId(rawKey);
    if (!docId) return;
    try {
      var used = loadUsedKeys();
      used[docId] = { deviceId: deviceId || MY_DEVICE_ID, usedAt: Date.now() };
      localStorage.setItem(USED_KEYS_KEY, JSON.stringify(used));
    } catch (e) {}
  }

  function fetchFirestorePassKey(rawKey) {
    var docId = normalizePasskeyId(rawKey);
    if (!/^[A-Z0-9_-]{4,64}$/.test(docId) || typeof fetch !== 'function') {
      return Promise.resolve({ status: 'SKIP' });
    }
    var url =
      'https://firestore.googleapis.com/v1/projects/' +
      FB_PROJECT_ID +
      '/databases/' +
      FB_DATABASE_ID +
      '/documents/passkeys/' +
      encodeURIComponent(docId) +
      '?key=' +
      FB_API_KEY;
    return fetch(url, { method: 'GET', cache: 'no-store' })
      .then(function (res) {
        if (res.status === 404) return { status: 'NOT_FOUND' };
        if (!res.ok) return { status: 'ERROR' };
        return res.json().then(function (doc) {
          var f = (doc && doc.fields) || {};
          var keyStr = (f.key && f.key.stringValue) || docId;
          var revoked = Boolean(f.revoked && f.revoked.booleanValue);
          var expRaw = f.expiresAtMs && (f.expiresAtMs.integerValue || f.expiresAtMs.doubleValue);
          var expiresAt = expRaw ? Number(expRaw) : 0;
          if (!expiresAt) return { status: 'NOT_FOUND' };
          return {
            status: 'FOUND',
            record: { key: keyStr, expiresAt: expiresAt, revoked: revoked }
          };
        });
      })
      .catch(function () {
        return { status: 'ERROR' };
      });
  }

  function fetchFirestoreClaim(rawKey) {
    var docId = normalizePasskeyId(rawKey);
    if (!/^[A-Z0-9_-]{4,64}$/.test(docId) || typeof fetch !== 'function') {
      return Promise.resolve({ status: 'SKIP' });
    }
    var url =
      'https://firestore.googleapis.com/v1/projects/' +
      FB_PROJECT_ID +
      '/databases/' +
      FB_DATABASE_ID +
      '/documents/passkey_claims/' +
      encodeURIComponent(docId) +
      '?key=' +
      FB_API_KEY;
    return fetch(url, { method: 'GET', cache: 'no-store' })
      .then(function (res) {
        if (res.status === 404) return { status: 'FREE' };
        if (!res.ok) return { status: 'ERROR' };
        return res.json().then(function (doc) {
          var f = (doc && doc.fields) || {};
          var dev = (f.deviceId && f.deviceId.stringValue) || 'OTHER';
          return { status: 'CLAIMED', deviceId: dev };
        });
      })
      .catch(function () {
        return { status: 'ERROR' };
      });
  }

  function claimFirestorePassKey(rawKey) {
    var docId = normalizePasskeyId(rawKey);
    if (!/^[A-Z0-9_-]{4,64}$/.test(docId) || typeof fetch !== 'function') {
      return Promise.resolve('ERROR');
    }
    var url =
      'https://firestore.googleapis.com/v1/projects/' +
      FB_PROJECT_ID +
      '/databases/' +
      FB_DATABASE_ID +
      '/documents:commit?key=' +
      FB_API_KEY;
    var body = {
      writes: [
        {
          update: {
            name:
              'projects/' +
              FB_PROJECT_ID +
              '/databases/' +
              FB_DATABASE_ID +
              '/documents/passkey_claims/' +
              docId,
            fields: {
              passkeyId: { stringValue: docId },
              deviceId: { stringValue: MY_DEVICE_ID },
              claimedAtMs: { integerValue: String(Date.now()) }
            }
          },
          updateTransforms: [
            {
              fieldPath: 'claimedAt',
              setToServerValue: 'REQUEST_TIME'
            }
          ],
          currentDocument: { exists: false }
        }
      ]
    };
    return fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    })
      .then(function (res) {
        if (res.ok) return 'CLAIMED';
        return fetchFirestoreClaim(docId).then(function (c) {
          if (c && c.status === 'CLAIMED') return 'ALREADY_CLAIMED';
          return 'ERROR';
        });
      })
      .catch(function () {
        return 'ERROR';
      });
  }

  function verifySignedPassKey(rawKey) {
    var upper = (rawKey || '').replace(/^\\s+|\\s+$/g, '').toUpperCase();
    var tlMatch = /^TL-([A-Z0-9]{4})-([A-Z0-9]{4,10})-([A-Z0-9]{6})$/.exec(upper);
    if (tlMatch) {
      if (signPassKeyPayload(tlMatch[1] + '-' + tlMatch[2]) !== tlMatch[3]) return null;
      var tlSec = parseInt(tlMatch[2], 36);
      if (!isFinite(tlSec) || tlSec <= 0) return null;
      return { key: upper, expiresAt: EPOCH_BASE_MS + tlSec * 1000 };
    }
    var customMatch = /^([A-Z0-9]{1,16})-([A-Z0-9]{4,10})-([A-Z0-9]{6})$/.exec(upper);
    if (customMatch) {
      if (signPassKeyPayload(customMatch[1] + '-' + customMatch[2]) !== customMatch[3]) return null;
      var cSec = parseInt(customMatch[2], 36);
      if (!isFinite(cSec) || cSec <= 0) return null;
      return { key: upper, expiresAt: EPOCH_BASE_MS + cSec * 1000 };
    }
    return null;
  }

  function restoreSession() {
    try {
      var raw = localStorage.getItem(SESSION_KEY);
      if (!raw) return;
      var parsed = JSON.parse(raw);
      if (
        parsed &&
        parsed.expiresAt &&
        Date.now() < parsed.expiresAt &&
        (!parsed.deviceId || parsed.deviceId === MY_DEVICE_ID)
      ) {
        state.unlocked = true;
        state.activeKey = parsed.key;
        state.expiresAt = parsed.expiresAt;
      } else {
        localStorage.removeItem(SESSION_KEY);
      }
    } catch (e) {}
  }

  function isBtnVisible(el) {
    if (!el || typeof el.getBoundingClientRect !== 'function') return false;
    var r = el.getBoundingClientRect();
    if (r.width < 28 || r.height < 22) return false;
    try {
      var st = window.getComputedStyle(el);
      if (st.display === 'none' || st.visibility === 'hidden' || st.opacity === '0') return false;
    } catch (e) {}
    return true;
  }

  function isBlockedTradeEl(el) {
    if (!el) return true;
    if (el.closest('#tl-root-host, header, nav, [class*="header"], [class*="navbar"], [class*="navigation"], [class*="main-menu"], [class*="left-menu"], [class*="modal"], [class*="popup"]')) {
      return true;
    }
    var r = el.getBoundingClientRect();
    if (r.top < 54) return true;
    if (r.left < 72 && r.width < 110) return true;
    var blockedRe = /deposit|withdraw|withdrawal|bonus|demo|promo|cashier|wallet|support|chat|profile|settings|tournament|top\\s?up|account|refresh|reload|ডেপোজিট|উইথড্র|বোনাস|ডেমো/i;
    var txt = [
      el.innerText || '',
      el.textContent || '',
      el.getAttribute('aria-label') || '',
      el.getAttribute('title') || '',
      el.id || '',
      typeof el.className === 'string' ? el.className : ''
    ].join(' ');
    return blockedRe.test(txt);
  }

  function findSafeTradeButton(direction) {
    var buySel = '[data-trade-action="buy"], .call-btn, [class*="call-btn"], [class*="button--success"], [class*="btn-call"], [class*="up-btn"], [class*="buy-btn"]';
    var sellSel = '[data-trade-action="sell"], .put-btn, [class*="put-btn"], [class*="button--danger"], [class*="btn-put"], [class*="down-btn"], [class*="sell-btn"]';
    var explicitList = document.querySelectorAll(direction === 'UP' ? buySel : sellSel);
    for (var k = 0; k < explicitList.length; k++) {
      var ex = explicitList[k];
      if (isBtnVisible(ex) && !isBlockedTradeEl(ex)) return ex;
    }

    var buyRe = /(\\bup\\b|\\bbuy\\b|\\bcall\\b|\\bhigher\\b|call-btn|button--success|btn-call|up-btn|buy-btn|উপরে|বাই|আপ)/i;
    var sellRe = /(\\bdown\\b|\\bsell\\b|\\bput\\b|\\blower\\b|put-btn|button--danger|btn-put|down-btn|sell-btn|নিচে|সেল|ডাউন)/i;
    var targetRe = direction === 'UP' ? buyRe : sellRe;

    var candidates = Array.prototype.slice.call(
      document.querySelectorAll('button, [role="button"], a.btn, div[class*="btn"], div[class*="button"], div[class*="call"], div[class*="put"]')
    );

    for (var i = 0; i < candidates.length; i++) {
      var el = candidates[i];
      if (!isBtnVisible(el) || isBlockedTradeEl(el)) continue;
      var txt = [
        el.innerText || '',
        el.getAttribute('aria-label') || '',
        el.getAttribute('title') || '',
        typeof el.className === 'string' ? el.className : ''
      ].join(' ').trim();
      if (txt && targetRe.test(txt)) return el;
    }

    var dealAreaCandidates = Array.prototype.slice.call(
      document.querySelectorAll('[class*="trading"] button, [class*="deal"] button, [class*="sidebar"] button, aside button')
    );
    for (var m = 0; m < dealAreaCandidates.length; m++) {
      var btn = dealAreaCandidates[m];
      if (!isBtnVisible(btn) || isBlockedTradeEl(btn)) continue;
      var br = btn.getBoundingClientRect();
      if (br.left < window.innerWidth * 0.45 && br.top < window.innerHeight * 0.45) continue;
      try {
        var bg = window.getComputedStyle(btn).backgroundColor || '';
        var rgb = /rgba?\\((\\d+),\\s*(\\d+),\\s*(\\d+)/.exec(bg);
        if (rgb) {
          var cr = parseInt(rgb[1], 10);
          var cg = parseInt(rgb[2], 10);
          var cb = parseInt(rgb[3], 10);
          if (direction === 'UP' && cg > cr + 25 && cg > cb + 15) return btn;
          if (direction === 'DOWN' && cr > cg + 25 && cr > cb + 15) return btn;
        }
      } catch (e) {}
    }

    return null;
  }

  function triggerSafeClick(el) {
    if (!el || isBlockedTradeEl(el)) return false;
    try {
      var r = el.getBoundingClientRect();
      var cx = r.left + r.width / 2;
      var cy = r.top + r.height / 2;
      var opts = { bubbles: true, cancelable: true, view: window, clientX: cx, clientY: cy };
      if (typeof PointerEvent === 'function') {
        el.dispatchEvent(new PointerEvent('pointerdown', opts));
      }
      el.dispatchEvent(new MouseEvent('mousedown', opts));
      if (typeof PointerEvent === 'function') {
        el.dispatchEvent(new PointerEvent('pointerup', opts));
      }
      el.dispatchEvent(new MouseEvent('mouseup', opts));
      el.click();
      return true;
    } catch (e) {
      try { el.click(); return true; } catch (e2) { return false; }
    }
  }

  var UP_REASONS_BN = [
    'বুলিশ ইএমএ ক্রস',
    'সাপোর্ট লেভেল রিবাউন্ড',
    'আরএসআই ওভারসোল্ড বাউন্স',
    'ব্রেকআউট আপ মোমেন্টাম',
    'স্ট্রং বায়ার ভলিউম'
  ];
  var DOWN_REASONS_BN = [
    'বেয়ারিশ ইএমএ ক্রস',
    'রেজিস্ট্যান্স লেভেল রিজেকশন',
    'আরএসআই ওভারবট রিভার্সাল',
    'ব্রেকডাউন ডাউন মোমেন্টাম',
    'স্ট্রং সেলার চাপ'
  ];

  function detectQuotexAssetName() {
    try {
      var sels = document.querySelectorAll('[class*="asset"] [class*="name"], [class*="pair"], [class*="tab"][class*="active"], button[class*="asset"]');
      for (var i = 0; i < sels.length; i++) {
        var t = (sels[i].innerText || '').trim();
        if (t && t.length >= 3 && t.length <= 24 && t.indexOf('/') !== -1) {
          return t.split('\\n')[0].trim();
        }
      }
    } catch (e) {}
    return 'Quotex Pair';
  }

  function sampleQuotexCanvasBias() {
    try {
      var canvases = document.querySelectorAll('canvas');
      var best = null;
      var bestArea = 0;
      for (var i = 0; i < canvases.length; i++) {
        var cv = canvases[i];
        var area = (cv.width || 0) * (cv.height || 0);
        if (area > bestArea && cv.width > 200 && cv.height > 120) {
          best = cv;
          bestArea = area;
        }
      }
      if (!best) return 0;
      var ctx2d = best.getContext('2d');
      if (!ctx2d) return 0;
      var xStart = Math.max(0, Math.floor(best.width * 0.52));
      var w = Math.max(10, Math.floor(best.width * 0.35));
      var yStart = Math.floor(best.height * 0.15);
      var h = Math.max(10, Math.floor(best.height * 0.7));
      var img = ctx2d.getImageData(xStart, yStart, w, h).data;
      var greenPx = 0;
      var redPx = 0;
      for (var p = 0; p < img.length; p += 16) {
        var r = img[p];
        var g = img[p + 1];
        var b = img[p + 2];
        if (g > r + 28 && g > b + 20 && g > 90) greenPx += 1;
        else if (r > g + 28 && r > b + 20 && r > 90) redPx += 1;
      }
      if (greenPx + redPx < 8) return 0;
      return (greenPx - redPx) / (greenPx + redPx);
    } catch (e) {
      return 0;
    }
  }

  function detectQuotexPriceText() {
    try {
      var sels = document.querySelectorAll('[class*="price"], [class*="quote"], [class*="rate"]');
      for (var i = 0; i < sels.length; i++) {
        var txt = (sels[i].innerText || '').trim();
        var m = /^\\d+\\.\\d{2,6}$/.exec(txt);
        if (m) return m[0];
      }
    } catch (e) {}
    return '';
  }

  function sanitizeApiKeyInput(raw) {
    return (raw || '')
      .toString()
      .replace(/[\\u200B-\\u200D\\uFEFF]/g, '')
      .trim()
      .replace(/^['"\`]+|['"\`]+$/g, '')
      .trim();
  }

  function restoreApiKey() {
    try {
      localStorage.removeItem('tradelens_gemini_api_key_v1');
      localStorage.removeItem(API_MODE_STORAGE);
      var saved = sanitizeApiKeyInput(localStorage.getItem(API_KEY_STORAGE) || '');
      if (saved && saved.length >= 16 && !/\\s/.test(saved)) {
        state.apiKey = saved;
        state.apiEndpoint = 'gemini';
        state.apiKeyInput = saved;
        state.apiKeyDone = true;
        state.apiKeyEditing = false;
      }
    } catch (e) {}
  }

  restoreSession();
  restoreApiKey();
  state.expanded = !state.unlocked;

  var IS_SAME_ORIGIN = (typeof window !== 'undefined' && window.location && window.location.origin === '${appOrigin}');
  var TALK_API_URL = '${appOrigin}/api/trading-talk';
  var ANALYZE_API_URL = '${appOrigin}/api/trade-analyze';
  var LOGO_URL = 'data:image/webp;base64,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';
  var ROBOT_ORB_SVG =
    '<svg width="48" height="48" viewBox="0 0 120 120" fill="none" style="position:relative;z-index:1;display:block;pointer-events:none;border-radius:9999px">' +
      '<defs>' +
        '<linearGradient id="tlGold" x1="35" y1="10" x2="85" y2="34" gradientUnits="userSpaceOnUse"><stop offset="0%" stop-color="#fef08a"/><stop offset="50%" stop-color="#f59e0b"/><stop offset="100%" stop-color="#b45309"/></linearGradient>' +
        '<linearGradient id="tlCWing" x1="12" y1="36" x2="45" y2="78" gradientUnits="userSpaceOnUse"><stop offset="0%" stop-color="#67e8f9"/><stop offset="55%" stop-color="#06b6d4"/><stop offset="100%" stop-color="#1d4ed8"/></linearGradient>' +
        '<linearGradient id="tlPWing" x1="108" y1="36" x2="75" y2="78" gradientUnits="userSpaceOnUse"><stop offset="0%" stop-color="#f0abfc"/><stop offset="55%" stop-color="#c026d3"/><stop offset="100%" stop-color="#6d28d9"/></linearGradient>' +
        '<linearGradient id="tlHelm" x1="42" y1="30" x2="78" y2="76" gradientUnits="userSpaceOnUse"><stop offset="0%" stop-color="#334155"/><stop offset="50%" stop-color="#0f172a"/><stop offset="100%" stop-color="#020617"/></linearGradient>' +
        '<linearGradient id="tlBan" x1="18" y1="86" x2="102" y2="86" gradientUnits="userSpaceOnUse"><stop offset="0%" stop-color="#22d3ee"/><stop offset="50%" stop-color="#3b82f6"/><stop offset="100%" stop-color="#d946ef"/></linearGradient>' +
      '</defs>' +
      '<circle cx="60" cy="60" r="59" fill="#02040a"/>' +
      '<path d="M16 36 L44 54 L42 63 L22 50 Z M20 50 L44 62 L42 70 L24 62 Z M26 63 L45 70 L43 76 L29 72 Z" fill="url(#tlCWing)"/>' +
      '<path d="M104 36 L76 54 L78 63 L98 50 Z M100 50 L76 62 L78 70 L96 62 Z M94 63 L75 70 L77 76 L91 72 Z" fill="url(#tlPWing)"/>' +
      '<path d="M40 33 L37 18 L49 25 L60 11 L71 25 L83 18 L80 33 Z" fill="url(#tlGold)" stroke="#fef08a" stroke-width="1" stroke-linejoin="round"/>' +
      '<polygon points="60,17 63.5,23 60,29 56.5,23" fill="#22d3ee" stroke="#e0f2fe" stroke-width="0.8"/>' +
      '<path d="M41 37 C45 29 75 29 79 37 L82 54 L72 74 L60 79 L48 74 L38 54 Z" fill="url(#tlHelm)" stroke="#38bdf8" stroke-width="1.2"/>' +
      '<path d="M43 49 L56 54 L53 59 L43 54 Z" fill="#00f0ff"/>' +
      '<path d="M77 49 L64 54 L67 59 L77 54 Z" fill="#00f0ff"/>' +
      '<path d="M58 32 L62 32 L61 48 L59 48 Z" fill="#38bdf8" opacity="0.85"/>' +
      '<polygon points="22,78 98,78 106,88 98,98 22,98 14,88" fill="#050a18" stroke="url(#tlBan)" stroke-width="2.2"/>' +
      '<text x="60" y="92" text-anchor="middle" font-family="system-ui,sans-serif" font-weight="900" font-style="italic" font-size="13.5" letter-spacing="0.5"><tspan fill="#ffffff">TRADE </tspan><tspan fill="#22d3ee">LENS</tspan></text>' +
      '<polygon points="60,97 65,103 60,109 55,103" fill="#22d3ee" stroke="#e0f2fe" stroke-width="0.8"/>' +
    '</svg>';
  var ROBOT_HDR_SVG =
    '<svg width="14" height="14" viewBox="0 0 120 120" fill="none" style="position:relative;z-index:1;display:block;pointer-events:none;border-radius:3px">' +
      '<circle cx="60" cy="60" r="59" fill="#02040a"/>' +
      '<path d="M16 36 L44 54 L42 63 L22 50 Z M20 50 L44 62 L42 70 L24 62 Z" fill="#22d3ee"/>' +
      '<path d="M104 36 L76 54 L78 63 L98 50 Z M100 50 L76 62 L78 70 L96 62 Z" fill="#c026d3"/>' +
      '<path d="M39 33 L36 16 L49 24 L60 9 L71 24 L84 16 L81 33 Z" fill="#f59e0b"/>' +
      '<path d="M39 37 C44 28 76 28 81 37 L84 56 L73 79 L60 85 L47 79 L36 56 Z" fill="#0f172a" stroke="#38bdf8" stroke-width="3"/>' +
      '<path d="M42 49 L57 55 L53 61 L42 55 Z" fill="#00f0ff"/>' +
      '<path d="M78 49 L63 55 L67 61 L78 55 Z" fill="#00f0ff"/>' +
      '<polygon points="20,84 100,84 106,95 100,105 20,105 14,95" fill="#050a18" stroke="#22d3ee" stroke-width="4"/>' +
    '</svg>';
  var imgBlocked = false;
  function getOrbLogoHtml() {
    return ROBOT_ORB_SVG + (imgBlocked ? '' : '<img src="' + LOGO_URL + '" alt="TRADE LENS" draggable="false" style="position:absolute;inset:0;z-index:2;width:100%!important;height:100%!important;border-radius:9999px;object-fit:cover;pointer-events:none"/>');
  }
  function getHeaderLogoHtml() {
    return ROBOT_HDR_SVG + (imgBlocked ? '' : '<img src="' + LOGO_URL + '" alt="TL" draggable="false" style="position:absolute;inset:0;z-index:2;width:100%!important;height:100%!important;border-radius:4px;object-fit:cover;pointer-events:none"/>');
  }

  function extractRestErrorMessage(data, fallbackMsg) {
    if (data && data.error) {
      if (typeof data.error === 'string') return data.error;
      if (data.error.message) return data.error.message;
    }
    if (data && typeof data.message === 'string') return data.message;
    return fallbackMsg || 'Request failed';
  }

  function isTransientApiErr(err) {
    var st = err && err.httpStatus;
    var msg = (err && err.message) ? err.message : '';
    return st === 500 || st === 502 || st === 503 || st === 504 || /high demand|spikes in demand|unavailable|overloaded|try again later|abort|timeout|timed out/i.test(msg);
  }

  function isFatalKeyErr(err) {
    var st = err && err.httpStatus;
    var msg = (err && err.message) ? err.message : '';
    var lower = msg.toLowerCase();
    if (lower.indexOf('http_referrer_blocked') !== -1) return false;
    return (
      st === 401 ||
      st === 429 ||
      /access_token_type_unsupported|api_key_invalid|api key not valid|invalid api key|unauthenticated|api_key_service_blocked|service_disabled|resource_exhausted|quota/i.test(msg)
    );
  }

  function runGeminiSteps(steps) {
    var idx = 0;
    var lastErr = null;
    function next() {
      if (idx >= steps.length) {
        return Promise.reject(lastErr || new Error('Request failed'));
      }
      var fn = steps[idx++];
      return fn().catch(function (err) {
        lastErr = err;
        if (isFatalKeyErr(err)) {
          return Promise.reject(err);
        }
        return next();
      });
    }
    return next();
  }

  function callGeminiEndpoint(apiKey, model, bodyObj, maxRetries, timeoutMs) {
    var retries = typeof maxRetries === 'number' ? maxRetries : 2;
    var waitMs = typeof timeoutMs === 'number' ? timeoutMs : 11000;
    var baseUrl = 'https://generativelanguage.googleapis.com/v1beta/models/' + encodeURIComponent(model) + ':generateContent';

    function singleFetch(useQueryKey) {
      var targetUrl = useQueryKey ? (baseUrl + '?key=' + encodeURIComponent(apiKey)) : baseUrl;
      var headers = useQueryKey
        ? { 'Content-Type': 'application/json' }
        : { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey };
      var ctrl = typeof AbortController === 'function' ? new AbortController() : null;
      var timer = ctrl ? setTimeout(function () { try { ctrl.abort(); } catch (e) {} }, waitMs) : null;
      var fetchOpts = {
        method: 'POST',
        headers: headers,
        body: JSON.stringify(bodyObj)
      };
      if (ctrl) fetchOpts.signal = ctrl.signal;

      return fetch(targetUrl, fetchOpts).then(function (res) {
        if (timer) clearTimeout(timer);
        return res.json().catch(function () { return {}; }).then(function (data) {
          if (!res.ok) {
            var err = new Error(extractRestErrorMessage(data, 'HTTP ' + res.status));
            err.httpStatus = res.status;
            throw err;
          }
          return data;
        });
      }).catch(function (err) {
        if (timer) clearTimeout(timer);
        throw err;
      });
    }

    function doAttempt(attempt) {
      return singleFetch(false).catch(function (err) {
        var st = err && err.httpStatus;
        var em = (err && err.message) ? err.message : '';
        var tryQueryFallback = st === 400 || st === 401 || st === 403 || /failed to fetch|network|load failed/i.test(em);
        if (tryQueryFallback) {
          return singleFetch(true);
        }
        throw err;
      }).catch(function (err) {
        if (attempt < retries && isTransientApiErr(err)) {
          return new Promise(function (resolve) {
            setTimeout(resolve, 500 * (attempt + 1));
          }).then(function () {
            return doAttempt(attempt + 1);
          });
        }
        throw err;
      });
    }

    return doAttempt(0);
  }

  function verifyDirectGeminiKey(trimmed) {
    var looksLikeGeminiKey = /^(AIza[0-9A-Za-z_-]{20,}|AQ\\.[0-9A-Za-z._-]{20,})$/.test(trimmed);
    return fetch(
      'https://generativelanguage.googleapis.com/v1beta/models?pageSize=1&key=' + encodeURIComponent(trimmed),
      { method: 'GET' }
    )
      .then(function (res) {
        if (res.ok) return 'gemini';
        return fetch(
          'https://generativelanguage.googleapis.com/v1beta/models?pageSize=1',
          {
            method: 'GET',
            headers: { 'x-goog-api-key': trimmed }
          }
        ).then(function (hRes) {
          if (hRes.ok) return 'gemini';
          return hRes.json().catch(function () { return {}; }).then(function (hData) {
            var hMsg = extractRestErrorMessage(hData, 'HTTP ' + hRes.status);
            if (hRes.status === 400 || hRes.status === 401 || hRes.status === 403) {
              // Some restricted or AQ keys disallow ListModels but work on generateContent; probe models first.
              return callGeminiEndpoint(
                trimmed,
                'gemini-3.1-flash-lite',
                { contents: [{ role: 'user', parts: [{ text: 'ping' }] }] },
                0,
                7000
              ).then(function () {
                return 'gemini';
              }).catch(function (probeErr) {
                if (isTransientApiErr(probeErr) && looksLikeGeminiKey) return 'gemini';
                return callGeminiEndpoint(
                  trimmed,
                  'gemini-4-hydrogen',
                  {
                    contents: [{ role: 'user', parts: [{ text: 'ping' }] }],
                    generationConfig: { thinkingConfig: { thinkingLevel: 'LOW' } }
                  },
                  0,
                  7000
                ).then(function () {
                  return 'gemini';
                }).catch(function (probe2Err) {
                  if (!isFatalKeyErr(probe2Err) && looksLikeGeminiKey) return 'gemini';
                  var rawErr = probe2Err || probeErr || { message: hMsg, httpStatus: hRes.status };
                  var outErr = new Error(normalizeWidgetError(rawErr, 'API Key সঠিক নয়। সঠিক Gemini API Key দিন।'));
                  outErr.httpStatus = (rawErr && rawErr.httpStatus) || hRes.status;
                  throw outErr;
                });
              });
            }
            if (looksLikeGeminiKey) return 'gemini';
            var otherErr = new Error(normalizeWidgetError({ message: hMsg, httpStatus: hRes.status }, 'API Key সঠিক নয়। সঠিক Gemini API Key দিন।'));
            otherErr.httpStatus = hRes.status;
            throw otherErr;
          });
        });
      })
      .catch(function (err) {
        var em = (err && err.message) ? err.message : '';
        if (/failed to fetch|network|load failed/i.test(em) && looksLikeGeminiKey) {
          return 'gemini';
        }
        throw err;
      });
  }

  function directGeminiAnalyze(apiKey, endpointMode, assetName, tf, count, canvasBias, priceText) {
    var biasDesc = canvasBias > 0.12
      ? 'Strong Green Candle Dominance'
      : canvasBias < -0.12
      ? 'Strong Red Candle Dominance'
      : 'Balanced / Consolidation Candles';
    var promptText =
      'Live Chart Snapshot:\\n' +
      '- Asset: ' + assetName + '\\n' +
      '- Timeframe: ' + tf + '\\n' +
      '- Trade Count: ' + count + '\\n' +
      '- Visible Price: ' + (priceText || 'N/A') + '\\n' +
      '- Chart Visual Candle Bias (-1 bear to +1 bull): ' + Number(canvasBias || 0).toFixed(3) + ' (' + biasDesc + ')\\n' +
      '- Scan Timestamp: ' + new Date().toISOString();

    var sysAnalyzeText = 'You are TRADE LENS quantitative short-term trading signal analyzer. Analyze the market metrics fast and decide strictly UP or DOWN. Set reason3Words to a crisp 2-to-4 word Bengali trading reason (e.g. "বুলিশ ইএমএ ক্রস", "সাপোর্ট লেভেল রিবাউন্ড", "রেজিস্ট্যান্স লেভেল রিজেকশন", "আরএসআই ওভারবট রিভার্সাল", "ব্রেকআউট আপ মোমেন্টাম"). Set reason3WordsEn to the concise 2-to-4 word English equivalent. Return valid JSON matching the schema.';
    var analyzeSchema = {
      type: 'OBJECT',
      properties: {
        direction: { type: 'STRING' },
        confidence: { type: 'INTEGER' },
        reason3Words: { type: 'STRING' },
        reason3WordsEn: { type: 'STRING' },
        rsi: { type: 'INTEGER' },
        emaTrend: { type: 'STRING' }
      },
      required: ['direction', 'confidence', 'reason3Words', 'reason3WordsEn', 'rsi', 'emaTrend']
    };

    function buildAnalyzeBody(isHydrogen) {
      return {
        systemInstruction: { parts: [{ text: sysAnalyzeText }] },
        contents: [{ role: 'user', parts: [{ text: promptText }] }],
        generationConfig: isHydrogen
          ? {
              thinkingConfig: { thinkingLevel: 'LOW' },
              responseMimeType: 'application/json',
              responseSchema: analyzeSchema
            }
          : {
              temperature: 0.2,
              responseMimeType: 'application/json',
              responseSchema: analyzeSchema
            }
      };
    }

    function runModel(modelName) {
      var isHydrogen = modelName.indexOf('hydrogen') !== -1;
      return callGeminiEndpoint(apiKey, modelName, buildAnalyzeBody(isHydrogen), 2, 11000).then(function (data) {
        var parts = (data && data.candidates && data.candidates[0] && data.candidates[0].content && data.candidates[0].content.parts) || [];
        var rawText = '';
        for (var i = 0; i < parts.length; i++) {
          if (parts[i] && typeof parts[i].text === 'string') rawText += parts[i].text;
        }
        rawText = rawText.trim();
        if (rawText.indexOf('\`\`\`') === 0) {
          rawText = rawText.replace(/^\`\`\`(?:json)?\\s*/i, '').replace(/\`\`\`\\s*$/, '').trim();
        }
        if (!rawText) throw new Error('Empty signal response');
        var parsed = JSON.parse(rawText);
        var dir = String(parsed.direction || '').toUpperCase().indexOf('DOWN') !== -1 ? 'DOWN' : 'UP';
        var conf = Number(parsed.confidence);
        var rsiNum = Number(parsed.rsi);
        return {
          direction: dir,
          confidence: isFinite(conf) ? Math.min(97, Math.max(75, Math.round(conf))) : 88,
          reason3Words: (parsed.reason3Words && String(parsed.reason3Words).trim()) || (dir === 'UP' ? 'বুলিশ ইএমএ ক্রস' : 'বেয়ারিশ ইএমএ ক্রস'),
          reason3WordsEn: (parsed.reason3WordsEn && String(parsed.reason3WordsEn).trim()) || (dir === 'UP' ? 'Bullish EMA Cross' : 'Bearish EMA Cross'),
          rsi: isFinite(rsiNum) ? Math.min(88, Math.max(15, Math.round(rsiNum))) : (dir === 'UP' ? 42 : 61),
          emaTrend: String(parsed.emaTrend || '').toUpperCase().indexOf('BEAR') !== -1 ? 'BEARISH' : (dir === 'DOWN' ? 'BEARISH' : 'BULLISH')
        };
      });
    }

    return runGeminiSteps([
      function () { return runModel('gemini-3.1-flash-lite'); },
      function () { return runModel('gemini-4-hydrogen'); }
    ]);
  }

  function directGeminiTalk(apiKey, endpointMode, message, history, lastTrade, currentState) {
    var sysText =
      'You are TRADE LENS (ট্রেড লেন্স), a live bilingual voice & text trading controller embedded directly inside Quotex.\\n' +
      'SCOPE: Respond ONLY to trading, technical indicators, market direction, timeframes, risk control, and bot commands.\\n' +
      'LANGUAGE: Reply concisely in natural Bengali (1 to 2 crisp sentences).\\n' +
      'ACTION RULE: When the user asks to scan, analyze, check market, or take trades (even if Bengali voice-to-text slightly misspells words, e.g. "মার্কেট টানো বাস করে দুইটা ট্রেড নাও" / "এনালাইজ" / "স্কেন" / "টেড নাও"), ALWAYS invoke scan_market with the requested tradeCount (একটা=1, দুইটা=2, তিনটা=3, চারটা=4, পাঁচটা=5) and autoTrade: true. When asked to switch pair, change settings, place direct UP/DOWN trade, or check status, ALWAYS call the matching tool.\\n' +
      'Current State: Asset=' + (currentState.asset || 'Quotex Pair') + ', Timeframe=' + (currentState.timeframe || '5s') + ', TradeCount=' + (currentState.tradeCount || 1) + 'x, AutoTrade=' + (currentState.autoTrade ? 'ON' : 'OFF') +
      (lastTrade ? ('. Last Signal: ' + lastTrade.direction + ' on ' + lastTrade.asset + ' (' + lastTrade.reason3Words + ', ' + lastTrade.confidence + '%)') : '.');

    var contents = [];
    if (Array.isArray(history)) {
      for (var i = 0; i < history.length; i++) {
        var h = history[i];
        if (h && typeof h.text === 'string' && h.text.trim()) {
          var hText = h.text.trim();
          var hRole = h.sender === 'user' ? 'user' : 'model';
          if (contents.length === 0 && hRole === 'model') continue;
          if (i === history.length - 1 && hRole === 'user' && hText === message.trim()) continue;
          contents.push({
            role: hRole,
            parts: [{ text: hText }]
          });
        }
      }
    }
    contents.push({ role: 'user', parts: [{ text: message }] });

    var talkTools = [{
      functionDeclarations: [
        {
          name: 'scan_market',
          description: 'Run laser scan signal analysis and auto-trade if enabled.',
          parameters: {
            type: 'OBJECT',
            properties: {
              timeframe: { type: 'STRING' },
              tradeCount: { type: 'INTEGER' },
              autoTrade: { type: 'BOOLEAN' }
            }
          }
        },
        {
          name: 'change_market',
          description: 'Switch the active trading asset pair.',
          parameters: {
            type: 'OBJECT',
            properties: { asset: { type: 'STRING' } }
          }
        },
        {
          name: 'set_trade_settings',
          description: 'Update timeframe, trade count, or auto-trade.',
          parameters: {
            type: 'OBJECT',
            properties: {
              timeframe: { type: 'STRING' },
              tradeCount: { type: 'INTEGER' },
              autoTrade: { type: 'BOOLEAN' }
            }
          }
        },
        {
          name: 'place_manual_trade',
          description: 'Execute an immediate UP or DOWN trade.',
          parameters: {
            type: 'OBJECT',
            properties: {
              direction: { type: 'STRING' },
              tradeCount: { type: 'INTEGER' }
            },
            required: ['direction']
          }
        },
        {
          name: 'get_market_status',
          description: 'Read the current asset, timeframe, and auto-trade status.'
        }
      ]
    }];

    function buildTalkBody(isHydrogen) {
      return {
        systemInstruction: { parts: [{ text: sysText }] },
        contents: contents,
        generationConfig: isHydrogen
          ? { thinkingConfig: { thinkingLevel: 'LOW' } }
          : { temperature: 0.25 },
        tools: talkTools
      };
    }

    function runTalk(modelName) {
      var isHydrogen = modelName.indexOf('hydrogen') !== -1;
      return callGeminiEndpoint(apiKey, modelName, buildTalkBody(isHydrogen), 2, 11000).then(function (data) {
        var parts = (data && data.candidates && data.candidates[0] && data.candidates[0].content && data.candidates[0].content.parts) || [];
        var toolCalls = [];
        var replyParts = [];
        for (var p = 0; p < parts.length; p++) {
          var part = parts[p];
          if (part && part.functionCall && part.functionCall.name) {
            toolCalls.push({ name: part.functionCall.name, args: part.functionCall.args || {} });
          } else if (part && typeof part.text === 'string' && part.text.trim()) {
            replyParts.push(part.text.trim());
          }
        }
        var reply = replyParts.join(' ').trim();
        if (!reply && toolCalls.length === 0) throw new Error('Empty response received from Gemini API.');
        return { reply: reply, toolCalls: toolCalls };
      });
    }

    return runGeminiSteps([
      function () { return runTalk('gemini-3.1-flash-lite'); },
      function () { return runTalk('gemini-4-hydrogen'); }
    ]);
  }

  function verifyAndSaveApiKey(rawKey) {
    var trimmed = sanitizeApiKeyInput(rawKey);
    state.apiKeyInput = trimmed;
    if (!trimmed) {
      state.apiKeyError = 'Gemini API Key দিন।';
      renderPanel();
      return;
    }
    if (trimmed.length < 16 || /\\s/.test(trimmed)) {
      state.apiKeyError = 'সঠিক Gemini API Key দিন (কোনো স্পেস ছাড়া)।';
      renderPanel();
      return;
    }
    if (state.apiKeyVerifying) return;
    var looksLikeGeminiKey = /^(AIza[0-9A-Za-z_-]{20,}|AQ\\.[0-9A-Za-z._-]{20,})$/.test(trimmed);

    function commitApiKey(endpointMode) {
      var finalMode = endpointMode === 'vertex' ? 'vertex' : 'gemini';
      try {
        localStorage.setItem(API_KEY_STORAGE, trimmed);
        localStorage.setItem(API_MODE_STORAGE, finalMode);
      } catch (e) {}
      state.apiKey = trimmed;
      state.apiEndpoint = finalMode;
      state.apiKeyInput = trimmed;
      state.apiKeyDone = true;
      state.apiKeyEditing = false;
      state.settingsMode = false;
      state.apiKeyVerifying = false;
      state.apiKeyError = '';
      playFx(587, 1046, 0.14);
      speakBn('API Key সফলভাবে যুক্ত হয়েছে।');
      renderPanel();
    }

    state.apiKeyVerifying = true;
    state.apiKeyError = '';
    state.scanError = '';
    renderPanel();

    function verifyViaServerProxy() {
      return fetch(ANALYZE_API_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mode: 'verify', apiKey: trimmed })
      }).then(function (res) {
        return res.json().catch(function () { return {}; }).then(function (data) {
          var isExplicitBadKey = res.status === 400 || res.status === 401 || res.status === 403;
          if ((!res.ok || !data.ok) && (isExplicitBadKey || !looksLikeGeminiKey)) {
            var proxyErr = new Error(data.error || 'API Key সঠিক নয়।');
            proxyErr.httpStatus = res.status;
            throw proxyErr;
          }
          return 'gemini';
        });
      });
    }

    var verifyPromise = IS_SAME_ORIGIN
      ? verifyViaServerProxy().catch(function (err) {
          var m = (err && err.message) ? err.message : '';
          if (/failed to fetch|network|load failed|404/i.test(m)) {
            return verifyDirectGeminiKey(trimmed);
          }
          throw err;
        })
      : verifyDirectGeminiKey(trimmed).catch(function (err) {
          var m = (err && err.message) ? err.message : '';
          var st = err && err.httpStatus;
          if (st === 403 || /failed to fetch|network|load failed|referrer/i.test(m)) {
            return verifyViaServerProxy().catch(function () { throw err; });
          }
          throw err;
        });

    verifyPromise
      .then(function (modeUsed) {
        commitApiKey(modeUsed);
      })
      .catch(function (err) {
        var msg = (err && err.message) ? err.message : 'API Key যাচাই করা যায়নি।';
        var isNetworkErr = /failed to fetch|network|load failed/i.test(msg);
        if (isNetworkErr && looksLikeGeminiKey) {
          commitApiKey('gemini');
          return;
        }
        state.apiKeyVerifying = false;
        state.apiKeyError = normalizeWidgetError(err, msg);
        playFx(240, 160, 0.12);
        renderPanel();
      });
  }

  var activeRec = null;
  function stopTalkMic() {
    try {
      if (activeRec) {
        if (typeof activeRec.abort === 'function') activeRec.abort();
        activeRec.stop();
      }
    } catch (e) {}
    activeRec = null;
    state.micListening = false;
  }

  function trySwitchQuotexMarket(rawAsset) {
    var clean = (rawAsset || '').toString().trim().toLowerCase();
    try {
      var tabs = Array.prototype.slice.call(
        document.querySelectorAll('[class*="asset"], [class*="pair"], [class*="tab"]')
      );
      var pairEls = [];
      for (var i = 0; i < tabs.length; i++) {
        var el = tabs[i];
        var txt = (el.innerText || '').trim().split('\\n')[0].trim();
        if (txt && txt.length >= 4 && txt.length <= 24 && txt.indexOf('/') !== -1) {
          pairEls.push({ el: el, name: txt });
        }
      }
      if (pairEls.length > 0) {
        if (!clean || /next|change|switch|পরের|চেঞ্জ|পরিবর্তন|অন্য/.test(clean)) {
          var current = detectQuotexAssetName();
          for (var j = 0; j < pairEls.length; j++) {
            if (pairEls[j].name !== current) {
              triggerSafeClick(pairEls[j].el);
              return pairEls[j].name;
            }
          }
        } else {
          for (var k = 0; k < pairEls.length; k++) {
            if (pairEls[k].name.toLowerCase().indexOf(clean.replace(/\\(otc\\)/g, '').trim()) !== -1) {
              triggerSafeClick(pairEls[k].el);
              return pairEls[k].name;
            }
          }
        }
      }
    } catch (e) {}
    return rawAsset || detectQuotexAssetName();
  }

  function executeWidgetToolCalls(calls, onComplete) {
    var idx = 0;
    var messages = [];

    function next() {
      if (idx >= calls.length) {
        onComplete(messages.join(' '));
        return;
      }
      var call = calls[idx++];
      var args = (call && call.args) || {};

      if (call.name === 'scan_market') {
        var tf = (typeof args.timeframe === 'string' && TIMEFRAMES.indexOf(args.timeframe.trim()) !== -1)
          ? args.timeframe.trim()
          : state.timeframe;
        var cntNum = parseInt(args.tradeCount, 10);
        var cnt = (cntNum >= 1 && cntNum <= 5) ? cntNum : state.tradeCount;
        if (typeof args.autoTrade === 'boolean') state.autoTrade = args.autoTrade;
        state.timeframe = tf;
        state.tradeCount = cnt;
        state.cooldown = 0;
        runScan(tf, cnt, function (err, sig) {
          if (err) {
            messages.push(err.message || 'স্ক্যান ব্যর্থ হয়েছে।');
          } else if (sig) {
            messages.push(sig.asset + ' (' + sig.timeframe + ') স্ক্যান সম্পন্ন: ' + sig.direction + ' (' + sig.reason3Words + ', ' + sig.confidence + '%)।');
          }
          next();
        }, true);
        return;
      }

      if (call.name === 'change_market') {
        var switched = trySwitchQuotexMarket(args.asset);
        playFx(620, 920, 0.06);
        messages.push('মার্কেট পরিবর্তন করে ' + switched + ' সিলেক্ট করা হয়েছে।');
        next();
        return;
      }

      if (call.name === 'set_trade_settings') {
        if (typeof args.timeframe === 'string' && TIMEFRAMES.indexOf(args.timeframe.trim()) !== -1) {
          state.timeframe = args.timeframe.trim();
        }
        var cNum = parseInt(args.tradeCount, 10);
        if (cNum >= 1 && cNum <= 5) state.tradeCount = cNum;
        if (typeof args.autoTrade === 'boolean') state.autoTrade = args.autoTrade;
        playFx(480, 760, 0.07);
        messages.push('সেটিংস আপডেট: ' + state.timeframe + ', ' + state.tradeCount + 'x, অটো ' + (state.autoTrade ? 'ON' : 'OFF') + '।');
        next();
        return;
      }

      if (call.name === 'place_manual_trade') {
        var dir = String(args.direction || 'UP').toUpperCase() === 'DOWN' ? 'DOWN' : 'UP';
        var tCnt = Math.max(1, Math.min(5, parseInt(args.tradeCount, 10) || state.tradeCount || 1));
        var wasOpenManual = state.expanded;
        if (wasOpenManual) {
          state.expanded = false;
          renderPanel();
        }
        for (var t = 0; t < tCnt; t++) {
          (function (step) {
            setTimeout(function () {
              playFx(980, 1480, 0.06);
              var targetBtn = findSafeTradeButton(dir);
              if (targetBtn) triggerSafeClick(targetBtn);
            }, step * 180);
          })(t);
        }
        var manualDoneDelay = (Math.max(1, tCnt) - 1) * 180 + 450;
        setTimeout(function () {
          if (wasOpenManual) {
            state.expanded = true;
          }
          messages.push(tCnt + 'x ' + dir + ' ট্রেড নেওয়া হয়েছে।');
          next();
        }, manualDoneDelay);
        return;
      }

      if (call.name === 'get_market_status') {
        messages.push(detectQuotexAssetName() + ' · ' + state.timeframe + ' · ' + state.tradeCount + 'x · অটো ' + (state.autoTrade ? 'ON' : 'OFF') + '।');
        next();
        return;
      }

      next();
    }

    next();
  }

  var talkErrTimer = null;

  function normalizeWidgetError(raw, fallbackMsg) {
    var st = raw && typeof raw === 'object' ? raw.httpStatus : 0;
    var msg = (raw && typeof raw === 'object' ? (raw.message || '') : (raw || '')).toString().trim();
    if (!msg) return fallbackMsg;
    if (/access_token_type_unsupported/i.test(msg)) {
      return 'এই Key-টি Gemini API-তে কাজ করছে না। AI Studio থেকে AIza দিয়ে শুরু নতুন Key দিন।';
    }
    if (st === 401 || /api_key_invalid|api key not valid|invalid api key|unauthenticated|invalid authentication|\b401\b/i.test(msg)) {
      return 'আপনার দেওয়া API Key-টি সঠিক নয়। সেটিংস (⚙) থেকে সঠিক Gemini API Key দিন।';
    }
    if (st === 403 || /api_key_service_blocked|service_disabled|permission_denied|agent platform api|has not been used in project|\b403\b/i.test(msg)) {
      return 'এই API Key-এর প্রজেক্টে Gemini API চালু বা অনুমোদিত নয়। AI Studio থেকে নতুন Key দিন।';
    }
    if (st === 429 || /429|resource_exhausted|quota|rate-limit|rate_limit/i.test(msg)) {
      return 'আপনার দেওয়া API Key-এর কোটা/লিমিট (429) শেষ। একটু পরে বা অন্য Key দিন।';
    }
    if (st === 500 || st === 502 || st === 503 || st === 504 || /\b(500|502|503|504)\b|high demand|spikes in demand|unavailable|overloaded|try again later|temporarily|abort|timeout|timed out|gateway/i.test(msg)) {
      return 'সার্ভারে সাময়িক চাপ বেশি — ২ সেকেন্ড পর আবার চেষ্টা করুন।';
    }
    if (st === 404 || /404|not found|unsupported/i.test(msg)) {
      return 'সার্ভার মডেল সাময়িকভাবে পাওয়া যায়নি — আবার চেষ্টা করুন।';
    }
    if (/failed to fetch|network|load failed/i.test(msg)) {
      return 'নেটওয়ার্ক সংযোগে সমস্যা — আবার চেষ্টা করুন।';
    }
    if (msg.charAt(0) === '{') {
      try {
        var parsed = JSON.parse(msg);
        var inner = (parsed && parsed.error && parsed.error.message) || (parsed && parsed.message) || '';
        if (inner) return normalizeWidgetError({ message: inner, httpStatus: st }, fallbackMsg);
      } catch (e) {}
      return fallbackMsg;
    }
    return msg.length > 120 ? msg.slice(0, 117) + '...' : msg;
  }

  function askGeminiTrading(txt) {
    var clean = (txt || '').trim();
    if (!clean || state.talkThinking) return;
    if (!state.apiKeyDone || !state.apiKey) {
      state.settingsMode = true;
      state.talkError = 'আপনার নিজের Gemini API Key দিয়ে Confirm করুন।';
      renderPanel();
      return;
    }
    if (talkErrTimer) {
      clearTimeout(talkErrTimer);
      talkErrTimer = null;
    }
    state.talkActive = true;
    state.talkMuted = false;
    state.talkSeconds = 10;
    state.chatInput = '';
    state.talkError = '';
    state.talkThinking = true;
    state.chatMessages.push({ sender: 'user', text: clean });
    if (state.chatMessages.length > 26) state.chatMessages = state.chatMessages.slice(-26);
    playFx(540, 860, 0.06);
    renderPanel();

    var historyPayload = state.chatMessages.slice(-6).map(function (m) {
      return { sender: m.sender, text: m.text };
    });
    var curStatePayload = {
      asset: detectQuotexAssetName(),
      timeframe: state.timeframe,
      tradeCount: state.tradeCount,
      autoTrade: state.autoTrade
    };
    var payloadStr = JSON.stringify({
      message: clean,
      apiKey: state.apiKey || undefined,
      lang: 'bn',
      lastTrade: state.lastTrade,
      currentState: curStatePayload,
      history: historyPayload
    });

    function fetchServerTalk(attempt) {
      return fetch(TALK_API_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: payloadStr
      })
        .then(function (res) {
          return res.json().catch(function () { return {}; }).then(function (data) {
            var hasCalls = Array.isArray(data.toolCalls) && data.toolCalls.length > 0;
            if (!res.ok || (!data.reply && !hasCalls)) {
              if (res.status === 404 && IS_SAME_ORIGIN) {
                return directGeminiTalk(state.apiKey, state.apiEndpoint, clean, historyPayload, state.lastTrade, curStatePayload);
              }
              var retryable = res.status === 502 || res.status === 503 || res.status === 504;
              if (retryable && attempt < 1) {
                return new Promise(function (resolve) { setTimeout(resolve, 350); }).then(function () {
                  return fetchServerTalk(attempt + 1);
                });
              }
              var errObj = new Error(normalizeWidgetError({ message: data.error, httpStatus: res.status }, 'Request failed (' + res.status + ')'));
              errObj.httpStatus = res.status;
              throw errObj;
            }
            return data;
          });
        });
    }

    function postTalk(attempt) {
      if (!IS_SAME_ORIGIN) {
        return directGeminiTalk(state.apiKey, state.apiEndpoint, clean, historyPayload, state.lastTrade, curStatePayload)
          .catch(function (err) {
            var st = err && err.httpStatus;
            var em = (err && err.message) ? err.message : '';
            if (st === 403 || /failed to fetch|network|load failed|referrer/i.test(em)) {
              return fetchServerTalk(0).catch(function () { throw err; });
            }
            throw err;
          });
      }
      return fetchServerTalk(attempt).catch(function (err) {
        var em = (err && err.message) ? err.message : '';
        if (/failed to fetch|network|load failed/i.test(em)) {
          return directGeminiTalk(state.apiKey, state.apiEndpoint, clean, historyPayload, state.lastTrade, curStatePayload);
        }
        if (attempt < 1 && /abort|timeout/i.test(em)) {
          return new Promise(function (resolve) { setTimeout(resolve, 250); }).then(function () {
            return postTalk(attempt + 1);
          });
        }
        throw err;
      });
    }

    postTalk(0)
      .then(function (data) {
        var hasCalls = Array.isArray(data.toolCalls) && data.toolCalls.length > 0;
        if (hasCalls) {
          executeWidgetToolCalls(data.toolCalls, function (toolSummary) {
            state.talkThinking = false;
            if (!state.talkMuted && state.talkActive) state.talkSeconds = 10;
            var finalMsg = (data.reply && data.reply.trim()) ? data.reply.trim() : toolSummary;
            if (finalMsg) {
              state.chatMessages.push({ sender: 'bot', text: finalMsg });
              if (state.chatMessages.length > 26) state.chatMessages = state.chatMessages.slice(-26);
              if (state.soundEnabled && state.talkMode) {
                speakBn(finalMsg);
              }
            }
            renderPanel();
          });
          return;
        }
        state.talkThinking = false;
        if (!state.talkMuted && state.talkActive) state.talkSeconds = 10;
        state.chatMessages.push({ sender: 'bot', text: data.reply });
        if (state.chatMessages.length > 26) state.chatMessages = state.chatMessages.slice(-26);
        if (state.soundEnabled && state.talkMode) {
          speakBn(data.reply);
        }
        renderPanel();
      })
      .catch(function (err) {
        state.talkThinking = false;
        state.talkError = normalizeWidgetError(err, 'Gemini সংযোগ ব্যর্থ হয়েছে।');
        renderPanel();
        talkErrTimer = setTimeout(function () {
          state.talkError = '';
          renderPanel();
        }, 7000);
      });
  }

  function startTalkMic() {
    if (!state.talkActive || state.talkMuted || state.talkSeconds <= 0) return;
    var Rec = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!Rec) {
      state.micNote = 'এই ব্রাউজারে মাইক সাপোর্ট নেই—লিখে বা উপরের বাটনে ট্যাপ করুন।';
      return;
    }
    stopTalkMic();
    try {
      var rec = new Rec();
      rec.lang = 'bn-BD';
      rec.interimResults = false;
      rec.maxAlternatives = 1;
      rec.onresult = function (ev) {
        state.micListening = false;
        var spoken = ev.results && ev.results[0] && ev.results[0][0] && ev.results[0][0].transcript;
        if (spoken && state.talkMode) {
          askGeminiTrading(spoken);
        }
      };
      rec.onerror = function (ev) {
        state.micListening = false;
        if (ev && (ev.error === 'not-allowed' || ev.error === 'service-not-allowed')) {
          state.micNote = 'মাইক্রোফোন অনুমতি পাওয়া যায়নি—লিখে প্রশ্ন করুন।';
        }
        renderPanel();
      };
      rec.onend = function () {
        state.micListening = false;
        activeRec = null;
        if (state.talkActive && !state.talkMuted && state.talkSeconds > 0 && state.talkMode) {
          setTimeout(function () {
            if (state.talkActive && !state.talkMuted && state.talkSeconds > 0 && state.talkMode) {
              startTalkMic();
              renderPanel();
            }
          }, 180);
        }
      };
      activeRec = rec;
      state.micListening = true;
      state.micNote = '';
      rec.start();
    } catch (e) {
      state.micListening = false;
    }
  }

  function startTalkSession() {
    if (!state.unlocked || !state.apiKeyDone) {
      state.talkMode = false;
      renderPanel();
      return;
    }
    state.talkMuted = false;
    state.talkActive = true;
    state.talkSeconds = 10;
    state.talkError = '';
    playFx(600, 960, 0.08);
    startTalkMic();
    renderPanel();
  }

  function muteTalkSession() {
    state.talkActive = false;
    state.talkMuted = true;
    state.talkSeconds = 0;
    stopTalkMic();
    stopSpeakBn();
    renderPanel();
  }

  var style = document.createElement('style');
  style.textContent = [
    '#tl-root-host{position:fixed;inset:0;pointer-events:none;z-index:2147483647;font-family:system-ui,-apple-system,BlinkMacSystemFont,Segoe UI,sans-serif;color:#f1f5f9;perspective:1100px}',
    '#tl-orb{position:fixed;left:24px;bottom:24px;width:54px;height:54px;border-radius:9999px;background:#02040a;border:2.5px solid #22d3ee;box-shadow:0 0 18px rgba(34,211,238,0.55),0 6px 20px rgba(0,0,0,0.88),inset 0 1px 4px rgba(255,255,255,0.22);display:flex;align-items:center;justify-content:center;cursor:grab;pointer-events:auto;user-select:none;touch-action:none;overflow:hidden;animation:tlOrbArrive .68s cubic-bezier(0.22,1,0.36,1) both}',
    '#tl-orb::before{content:"";position:absolute;left:9px;right:9px;top:2px;height:11px;border-radius:9999px;background:linear-gradient(180deg,rgba(255,255,255,0.24),transparent);pointer-events:none;z-index:3}',
    '#tl-orb::after{content:"";position:absolute;inset:-5px;border-radius:9999px;border:2px solid rgba(34,211,238,0.6);pointer-events:none;animation:tlOrbHalo 1.1s ease-out forwards}',
    '#tl-orb:active{cursor:grabbing;transform:scale(0.95)}',
    '@keyframes tlOrbArrive{0%{opacity:0;transform:translate3d(56px,56px,0) scale(0.18) rotate(-28deg)}66%{opacity:1;transform:translate3d(-4px,-4px,0) scale(1.1) rotate(5deg)}100%{opacity:1;transform:translate3d(0,0,0) scale(1) rotate(0deg)}}',
    '@keyframes tlOrbHalo{0%{opacity:0.9;transform:scale(0.75)}100%{opacity:0;transform:scale(1.55)}}',
    '@keyframes tlPanelIn{0%{opacity:0;transform:perspective(900px) rotateX(10deg) translateY(18px) scale(0.9)}100%{opacity:1;transform:perspective(900px) rotateX(0deg) translateY(0) scale(1)}}',
    '@keyframes tlPopIn{0%{opacity:0;transform:translate(-50%,-44%) scale(0.86)}100%{opacity:1;transform:translate(-50%,-50%) scale(1)}}',
    '@keyframes tlBarShrink{0%{width:100%}100%{width:0%}}',
    '#tl-panel{position:fixed;width:min(190px,calc(100vw - 14px));max-height:calc(100vh - 68px);overflow-y:auto;background:radial-gradient(circle at 18% 8%,rgba(34,211,238,0.16),transparent 46%),radial-gradient(circle at 86% 92%,rgba(168,85,247,0.16),transparent 46%),linear-gradient(160deg,rgba(28,49,88,0.98) 0%,rgba(13,24,48,0.98) 48%,rgba(7,13,28,0.99) 100%);border:1px solid rgba(103,164,255,0.42);border-bottom:2.5px solid #030712;border-radius:11px;box-shadow:0 14px 34px rgba(0,0,0,0.9),0 0 18px rgba(34,211,238,0.14),inset 0 1px 0 rgba(255,255,255,0.28);pointer-events:auto;overflow-x:hidden;backdrop-filter:blur(16px)}',
    '#tl-panel.tl-open-anim{animation:tlPanelIn .26s cubic-bezier(0.22,1,0.36,1) both}',
    '.tl-prism{height:1.5px;width:100%;background:linear-gradient(90deg,transparent,#22d3ee 28%,#a855f7 68%,transparent);opacity:.9}',
    '.tl-hdr{display:flex;align-items:center;justify-content:space-between;gap:3px;padding:3.5px 5px;border-bottom:1px solid rgba(255,255,255,0.1);background:linear-gradient(180deg,rgba(255,255,255,0.04),transparent)}',
    '.tl-logo-box{position:relative;width:16px;height:16px;border-radius:5px;border:1px solid rgba(56,189,248,0.6);background:#02040a;display:flex;align-items:center;justify-content:center;overflow:hidden;flex-shrink:0;box-shadow:0 2px 6px rgba(0,0,0,0.65),0 0 8px rgba(34,211,238,0.22)}',
    '.tl-logo-box::after{content:"";position:absolute;inset:0;background:linear-gradient(135deg,rgba(255,255,255,0.18) 0%,transparent 55%);pointer-events:none;z-index:3}',
    '.tl-bot-pill{background:linear-gradient(180deg,#ff5757,#dc2626);border-bottom:1px solid #991b1b;color:#fff;font-size:6px;font-weight:900;padding:0.5px 3px;border-radius:3px;letter-spacing:.04em;box-shadow:0 2px 5px rgba(239,68,68,0.4),inset 0 1px 0 rgba(255,255,255,0.3);flex-shrink:0}',
    '.tl-pill-btn{border:1px solid rgba(255,255,255,0.16);background:linear-gradient(180deg,#162646,#0a1326);color:#e2e8f0;border-radius:5px;padding:1px 3px;font-size:6.5px;font-weight:700;cursor:pointer;font-family:monospace;box-shadow:0 1.5px 0 #040812,inset 0 1px 0 rgba(255,255,255,0.16)}',
    '.tl-pill-btn:active{transform:translateY(1px)}',
    '.tl-status-locked{border:1px solid rgba(245,158,11,0.55);background:linear-gradient(180deg,rgba(245,158,11,0.25),rgba(146,64,14,0.3));color:#fbbf24;border-radius:9999px;padding:1px 3.5px;font-size:6.5px;font-weight:800;font-family:monospace;letter-spacing:.02em;box-shadow:inset 0 1px 0 rgba(255,255,255,0.18)}',
    '.tl-status-active{border:1px solid rgba(16,185,129,0.55);background:linear-gradient(180deg,rgba(16,185,129,0.25),rgba(6,95,70,0.3));color:#34d399;border-radius:9999px;padding:1px 3.5px;font-size:6.5px;font-weight:800;font-family:monospace;letter-spacing:.02em;box-shadow:inset 0 1px 0 rgba(255,255,255,0.18)}',
    '.tl-min-btn{width:15px;height:15px;border-radius:9999px;border:1px solid rgba(255,255,255,0.16);background:linear-gradient(180deg,#162646,#0a1326);color:#e2e8f0;font-size:8.5px;font-weight:700;cursor:pointer;display:flex;align-items:center;justify-content:center;box-shadow:0 1.5px 0 #040812,inset 0 1px 0 rgba(255,255,255,0.18)}',
    '.tl-min-btn:active{transform:translateY(1px)}',
    '.tl-body{padding:4px 5.5px;display:flex;flex-direction:column;gap:3.5px}',
    '.tl-gate-card{display:flex;align-items:center;justify-content:space-between;border:1px solid rgba(56,189,248,0.26);background-color:#091326;background-image:radial-gradient(circle at 85% 15%,rgba(34,211,238,0.16),transparent 55%),radial-gradient(circle at 12% 88%,rgba(168,85,247,0.16),transparent 52%),linear-gradient(rgba(148,163,184,0.05) 1px,transparent 1px),linear-gradient(90deg,rgba(148,163,184,0.05) 1px,transparent 1px);background-size:100% 100%,100% 100%,12px 12px,12px 12px;border-radius:6px;padding:2.5px 5px;box-shadow:inset 0 2px 6px rgba(0,0,0,0.82),inset 0 -1px 0 rgba(103,232,249,0.2),0 1px 0 rgba(255,255,255,0.08)}',
    '.tl-paste-btn{border:1px solid rgba(34,211,238,0.48);background:linear-gradient(180deg,#143a54,#0a2034);color:#67e8f9;border-radius:5px;padding:2px 5px;font-size:8px;font-weight:700;cursor:pointer;box-shadow:0 1.5px 0 #040c18,inset 0 1px 0 rgba(255,255,255,0.18)}',
    '.tl-paste-btn:hover{filter:brightness(1.1)}',
    '.tl-sq-btn{width:23px;height:23px;border-radius:6px;border:1px solid rgba(103,164,255,0.22);background:linear-gradient(180deg,#152444,#0a1326);color:#e2e8f0;font-size:10px;font-weight:700;cursor:pointer;box-shadow:0 1.5px 0 #040812,inset 0 1px 0 rgba(255,255,255,0.14);flex-shrink:0}',
    '.tl-sq-btn:active{transform:translateY(1px)}',
    '.tl-key-in{flex:1;min-width:0;height:23px;border-radius:6px;border:1px solid rgba(56,189,248,0.24);background-color:#081124;background-image:linear-gradient(rgba(148,163,184,0.04) 1px,transparent 1px),linear-gradient(90deg,rgba(148,163,184,0.04) 1px,transparent 1px);background-size:10px 10px;color:#fff;text-align:center;font-family:monospace;font-size:9px;padding:0 5px;box-shadow:inset 0 2px 6px rgba(0,0,0,0.8),inset 0 -1px 0 rgba(56,189,248,0.18);outline:none}',
    '.tl-key-in:focus{border-color:#22d3ee}',
    '.tl-grid6{display:grid;grid-template-columns:repeat(6,1fr);gap:2px;margin-top:2px}',
    '.tl-grid5{display:grid;grid-template-columns:repeat(5,1fr);gap:2px;margin-top:2px}',
    '.tl-keycap{border:1px solid rgba(103,164,255,0.18);background:linear-gradient(180deg,#142342,#0b152b);color:#e2e8f0;border-radius:5px;padding:2.5px 0;font-family:monospace;font-size:8.5px;font-weight:800;cursor:pointer;box-shadow:0 1.5px 0 #040812,inset 0 1px 0 rgba(255,255,255,0.12);transition:all .14s}',
    '.tl-keycap:hover{border-color:rgba(34,211,238,0.6)}',
    '.tl-keycap:active{transform:translateY(1px);box-shadow:0 1px 0 #040812}',
    '.tl-keycap.active{border-color:#67e8f9;background:linear-gradient(180deg,#4be8ff,#0ea5e9);color:#04101f;box-shadow:0 1.5px 0 #0369a1,0 0 8px rgba(34,211,238,0.45),inset 0 1px 0 rgba(255,255,255,0.45)}',
    '.tl-keycap.cnt-active{border-color:#c084fc;background:linear-gradient(180deg,#a855f7,#7e22ce);color:#fff;box-shadow:0 1.5px 0 #581c87,0 0 7px rgba(168,85,247,0.4),inset 0 1px 0 rgba(255,255,255,0.35)}',
    '.tl-cta{width:100%;border:1px solid rgba(126,243,255,0.75);background:linear-gradient(180deg,#7cf3ff 0%,#34dcfa 48%,#0ea5ce 100%);color:#04101f;border-radius:7px;padding:4.5px 6px;font-size:8.5px;font-weight:900;letter-spacing:.02em;cursor:pointer;box-shadow:0 2px 0 #087a99,0 4px 10px rgba(34,211,238,0.28),inset 0 1px 0 rgba(255,255,255,0.55)}',
    '.tl-cta:active{transform:translateY(1.5px);box-shadow:0 1px 0 #087a99}',
    '.tl-cta:disabled{opacity:.5;cursor:not-allowed}',
    '.tl-ftr{border-top:1px solid rgba(255,255,255,0.1);background:linear-gradient(180deg,rgba(8,15,32,0.85),rgba(5,9,20,0.95));padding:2px;text-align:center;font-family:monospace;font-size:6.5px;font-weight:700;letter-spacing:.14em;color:#8ab4e8}',
    '#tl-laser{position:fixed;left:0;right:0;top:0;height:4px;background:linear-gradient(90deg,transparent,#22d3ee,#a855f7,#22d3ee,transparent);box-shadow:0 0 24px 6px rgba(34,211,238,0.75);display:none;pointer-events:none;z-index:2147483647}',
    '@keyframes tlSweep{0%{transform:translateY(-20px);opacity:0}10%{opacity:1}90%{opacity:1}100%{transform:translateY(100vh);opacity:0}}',
    '#tl-laser.run{display:block;animation:tlSweep 2s ease-in-out forwards}',
    '#tl-popup{position:fixed;left:50%;top:50%;transform:translate(-50%,-50%);min-width:220px;padding:13px 16px;border-radius:14px;background:linear-gradient(160deg,#132242,#081022);border:2px solid #22d3ee;box-shadow:0 20px 50px rgba(0,0,0,0.88),inset 0 1px 0 rgba(255,255,255,0.2);text-align:center;pointer-events:auto;display:none;animation:tlPopIn .22s cubic-bezier(0.22,1,0.36,1) both;overflow:hidden}'
  ].join('');
  document.head.appendChild(style);

  var host = document.createElement('div');
  host.id = 'tl-root-host';
  host.innerHTML =
    '<div id="tl-laser"></div>' +
    '<div id="tl-popup"></div>' +
    '<div id="tl-panel"></div>' +
    '<div id="tl-orb" title="TRADE LENS">' + getOrbLogoHtml() + '</div>';
  document.body.appendChild(host);

  var orb = document.getElementById('tl-orb');
  var panel = document.getElementById('tl-panel');
  var laser = document.getElementById('tl-laser');
  var popup = document.getElementById('tl-popup');

  if (!playStartupChime()) {
    var wakeAudio = function () {
      playStartupChime();
      window.removeEventListener('pointerdown', wakeAudio);
      window.removeEventListener('keydown', wakeAudio);
    };
    window.addEventListener('pointerdown', wakeAudio, { once: true });
    window.addEventListener('keydown', wakeAudio, { once: true });
  }

  function bindImgFallbacks() {
    var orbImg = orb.querySelector('img');
    if (orbImg) {
      if (orbImg.complete && orbImg.naturalWidth === 0) {
        imgBlocked = true;
        orbImg.remove();
      } else {
        orbImg.onerror = function () {
          imgBlocked = true;
          this.remove();
        };
      }
    }
    var hdrBox = panel.querySelector('.tl-logo-box');
    var hdrImg = hdrBox ? hdrBox.querySelector('img') : null;
    if (hdrImg) {
      if (hdrImg.complete && hdrImg.naturalWidth === 0) {
        imgBlocked = true;
        hdrImg.remove();
      } else {
        hdrImg.onerror = function () {
          imgBlocked = true;
          this.remove();
        };
      }
    }
  }

  function finishUnlock(keyStr, expiresAt) {
    state.verifying = false;
    state.errorMsg = '';
    state.unlocked = true;
    state.activeKey = keyStr;
    state.expiresAt = expiresAt;
    markKeyUsedLocally(keyStr, MY_DEVICE_ID);
    localStorage.setItem(
      SESSION_KEY,
      JSON.stringify({ key: keyStr, expiresAt: expiresAt, deviceId: MY_DEVICE_ID })
    );
    playFx(587, 1046, 0.14);
    speakBn('পাস কী সফলভাবে যাচাই হয়েছে। এই ডিভাইসের জন্য ট্রেড লেন্স আনলক করা হয়েছে।');
    renderPanel();
  }

  function tryUnlock(rawVal) {
    var val = (rawVal || '').trim();
    state.keyInput = val;
    if (!val) {
      state.errorMsg = 'পাস কী লিখুন বা পেস্ট করুন।';
      renderPanel();
      return;
    }
    if (isKeyUsedLocally(val)) {
      state.errorMsg = 'এই পাস কী-টি ইতিমধ্যে একবার ব্যবহার করা হয়েছে — আর ব্যবহার করা যাবে না।';
      playFx(240, 160, 0.12);
      renderPanel();
      return;
    }
    if (state.verifying) return;
    state.verifying = true;
    state.errorMsg = '';
    renderPanel();

    Promise.all([fetchFirestorePassKey(val), fetchFirestoreClaim(val)]).then(function (results) {
      var cloudRes = results[0];
      var claimRes = results[1];

      if (claimRes && claimRes.status === 'CLAIMED') {
        state.verifying = false;
        markKeyUsedLocally(val, claimRes.deviceId);
        state.errorMsg = 'এই পাস কী-টি ইতিমধ্যে একবার ব্যবহার করা হয়েছে। অন্য ডিভাইসে বা দ্বিতীয়বার ব্যবহার করা যাবে না।';
        playFx(240, 160, 0.12);
        renderPanel();
        return;
      }

      if (cloudRes && cloudRes.status === 'FOUND') {
        var rec = cloudRes.record;
        if (rec.revoked) {
          state.verifying = false;
          state.errorMsg = 'অ্যাডমিন কর্তৃক এই পাস কী-টি বাতিল (Revoked) করা হয়েছে।';
          playFx(240, 160, 0.12);
          renderPanel();
          return;
        }
        if (Date.now() >= rec.expiresAt) {
          state.verifying = false;
          state.errorMsg = 'পাস কী-এর মেয়াদ শেষ হয়ে গেছে।';
          playFx(240, 160, 0.12);
          renderPanel();
          return;
        }
        claimFirestorePassKey(rec.key).then(function (claimStatus) {
          state.verifying = false;
          if (claimStatus === 'ALREADY_CLAIMED') {
            markKeyUsedLocally(rec.key, MY_DEVICE_ID);
            state.errorMsg = 'এই পাস কী-টি ইতিমধ্যে অন্য ডিভাইসে ব্যবহার করা হয়েছে।';
            playFx(240, 160, 0.12);
            renderPanel();
            return;
          }
          finishUnlock(rec.key, rec.expiresAt);
        });
        return;
      }

      state.verifying = false;
      var found = null;
      for (var i = 0; i < PASSKEYS.length; i++) {
        if (
          PASSKEYS[i].key === val ||
          PASSKEYS[i].key.toUpperCase() === val.toUpperCase()
        ) {
          found = PASSKEYS[i];
          break;
        }
      }
      if (!found) {
        found = verifySignedPassKey(val);
      }
      if (!found) {
        state.errorMsg = 'পাস কী সঠিক নয়।';
        playFx(240, 160, 0.12);
        renderPanel();
        return;
      }
      if (Date.now() >= found.expiresAt) {
        state.errorMsg = 'পাস কী-এর মেয়াদ শেষ হয়ে গেছে।';
        playFx(240, 160, 0.12);
        renderPanel();
        return;
      }
      finishUnlock(found.key, found.expiresAt);
    });
  }

  var wasPanelOpen = false;
  var popupTimer = null;

  function renderPanel() {
    var justOpened = state.expanded && !wasPanelOpen;
    wasPanelOpen = state.expanded;
    panel.style.display = state.expanded ? 'block' : 'none';
    if (justOpened) {
      panel.classList.remove('tl-open-anim');
      void panel.offsetWidth;
      panel.classList.add('tl-open-anim');
    }
    if (state.cooldown > 0) {
      orb.innerHTML = '<span style="position:relative;z-index:2;font-family:monospace;font-size:17px;font-weight:800;color:#22d3ee">' + state.cooldown + 's</span>';
    } else if (state.scanning) {
      orb.innerHTML = '<span style="position:relative;z-index:2;font-family:monospace;font-size:10px;font-weight:900;color:#22d3ee">SCAN</span>';
    } else {
      orb.innerHTML = getOrbLogoHtml();
    }

    var gearSvg = '<svg width="9" height="9" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33h.01a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51h.01a1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82v.01a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>';

    var hdrHtml =
      '<div class="tl-prism"></div>' +
      '<div class="tl-hdr">' +
        '<div style="display:flex;align-items:center;gap:3px;min-width:0;flex:1;overflow:hidden">' +
          '<div class="tl-logo-box">' + getHeaderLogoHtml() + '</div>' +
          '<div style="display:flex;align-items:center;gap:2px;min-width:0;overflow:hidden">' +
            '<span style="font-size:8px;font-weight:800;color:#fff;letter-spacing:-0.02em;text-shadow:0 1px 2px rgba(0,0,0,0.8);white-space:nowrap;overflow:hidden;text-overflow:ellipsis">TRADE <span style="color:#22d3ee">LENS</span></span>' +
            (!(state.unlocked && state.apiKeyDone) ? '<span class="tl-bot-pill">BOT</span>' : '') +
          '</div>' +
        '</div>' +
        '<div style="display:flex;align-items:center;gap:1.5px;flex-shrink:0">' +
          (state.unlocked && state.apiKeyDone
            ? '<button id="tl-hdr-talk" class="tl-pill-btn" title="কথা বলুন (ভয়েস কন্ট্রোল)" style="display:inline-flex;align-items:center;justify-content:center;width:16px;height:15px;padding:0;font-size:8px;' + (state.talkMode && state.talkActive && !state.talkMuted ? 'border-color:#22d3ee;background:linear-gradient(180deg,#123957,#092036);color:#67e8f9' : 'border-color:rgba(168,85,247,0.6);background:linear-gradient(180deg,#2c1952,#130c29);color:#e9d5ff') + '">🎙️</button>' +
              '<button id="tl-settings-btn" class="tl-pill-btn" title="API Settings" style="position:relative;display:inline-flex;align-items:center;justify-content:center;width:16px;height:15px;padding:0;' + (state.settingsMode ? 'border-color:#22d3ee;background:linear-gradient(180deg,#123957,#092036);color:#67e8f9' : '') + '">' + gearSvg + '<span style="position:absolute;top:1px;right:1px;width:3.5px;height:3.5px;border-radius:9999px;background:#10b981"></span></button>'
            : '') +
          '<button id="tl-snd" class="tl-pill-btn">' + (state.soundEnabled ? 'STD' : 'MUTE') + '</button>' +
          '<span class="' + (state.unlocked ? 'tl-status-active' : 'tl-status-locked') + '">' + (state.unlocked ? 'ACTIVE' : 'LOCKED') + '</span>' +
          '<button id="tl-min" class="tl-min-btn">—</button>' +
        '</div>' +
      '</div>';

    var leftStr = state.unlocked ? formatLeft(state.expiresAt - Date.now()) : '1-Device Lock';
    var gateCardHtml =
      '<div class="tl-gate-card">' +
        '<div style="display:flex;align-items:center;gap:3px">' +
          '<span style="display:inline-block;width:4px;height:4px;border-radius:9999px;background:' + (state.unlocked ? '#10b981' : '#60a5fa') + '"></span>' +
          '<span style="font-size:8px;font-weight:800;color:#22d3ee;text-shadow:0 0 6px rgba(34,211,238,0.3)">' + (state.unlocked ? 'SESSION LIVE' : 'LICENSE GATE') + '</span>' +
        '</div>' +
        '<div id="tl-timer" style="font-family:monospace;font-size:8px;font-weight:800;color:' + (state.unlocked ? '#34d399' : '#fff') + '">' + leftStr + '</div>' +
      '</div>';

    var tfHtml = TIMEFRAMES.map(function (tf) {
      return '<button class="tl-keycap tl-tf ' + (state.timeframe === tf ? 'active' : '') + '" data-tf="' + tf + '">' + tf + '</button>';
    }).join('');

    var bodyHtml = '';
    if (!state.unlocked) {
      bodyHtml =
        '<div class="tl-body">' +
          gateCardHtml +
          '<div>' +
            '<div style="display:flex;align-items:center;justify-content:space-between">' +
              '<span style="font-family:monospace;font-size:7.5px;font-weight:700;letter-spacing:.06em;color:#8ea4c8">LICENCE KEY (1-USE)</span>' +
              '<button id="tl-paste-top" class="tl-paste-btn">Paste Key</button>' +
            '</div>' +
            '<div style="display:flex;align-items:center;gap:3.5px;margin-top:3.5px">' +
              '<button id="tl-clr" class="tl-sq-btn" title="Clear">✕</button>' +
              '<input id="tl-key-in" class="tl-key-in" type="text" value="' + state.keyInput.replace(/"/g, '&quot;') + '" placeholder="Pass key"/>' +
              '<button id="tl-copy-in" class="tl-sq-btn" title="Paste / Copy">📋</button>' +
            '</div>' +
            (state.errorMsg ? '<div id="tl-err" style="font-size:8.5px;font-weight:700;color:#ef4444;text-align:center;margin-top:3px">' + state.errorMsg + '</div>' : '<div id="tl-err"></div>') +
          '</div>' +
          '<div>' +
            '<div style="display:flex;align-items:center;justify-content:space-between">' +
              '<span style="font-family:monospace;font-size:7.5px;font-weight:700;letter-spacing:.06em;color:#8ea4c8">DURATION</span>' +
              '<span style="font-family:monospace;font-size:7.5px;font-weight:800;color:#22d3ee">[' + state.timeframe.toUpperCase() + ']</span>' +
            '</div>' +
            '<div class="tl-grid6">' + tfHtml + '</div>' +
          '</div>' +
          '<button id="tl-unlock" class="tl-cta" ' + (state.verifying ? 'disabled' : '') + '>' + (state.verifying ? 'VERIFYING...' : '⚡ VERIFY &amp; START BOT') + '</button>' +
        '</div>';
    } else if (!state.apiKeyDone || state.settingsMode) {
      var apiLinkBoxHtml =
        '<a href="https://aistudio.google.com/api-keys" target="_blank" rel="noopener noreferrer" style="display:flex;align-items:center;justify-content:space-between;gap:4px;border-radius:6px;border:1px solid rgba(56,189,248,0.35);background:linear-gradient(180deg,#0b1b36,#071124);padding:3px 5.5px;text-decoration:none;color:#67e8f9;font-family:monospace;font-size:7.5px;font-weight:700">' +
          '<span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">https://aistudio.google.com/api-keys</span>' +
          '<span style="flex-shrink:0;font-size:8.5px;color:#22d3ee">↗</span>' +
        '</a>';

      var settingsApiHtml = (state.apiKeyDone && !state.apiKeyEditing)
        ? '<div style="border-radius:7px;border:1px solid rgba(16,185,129,0.42);background:rgba(6,33,28,0.85);padding:5px;display:flex;flex-direction:column;gap:4px">' +
            '<div style="display:flex;align-items:center;justify-content:space-between;gap:4px">' +
              '<span style="font-size:8.5px;font-weight:800;color:#34d399">✓ API Key সেভড</span>' +
              '<span style="font-family:monospace;font-size:8px;color:#cbd5e1">•••' + state.apiKey.slice(-4) + '</span>' +
            '</div>' +
            '<div style="font-size:7.5px;color:#94a3b8">একবার সেভ করলে আর দেওয়া লাগবে না।</div>' +
            '<div style="display:flex;align-items:center;gap:4px">' +
              '<button id="tl-api-edit" class="tl-paste-btn" style="flex:1;padding:3px 5px">✎ পরিবর্তন</button>' +
              '<button id="tl-api-clear" style="flex:1;border:1px solid rgba(239,68,68,0.45);background:rgba(239,68,68,0.16);color:#fca5a5;border-radius:5px;padding:3px 5px;font-size:8px;font-weight:800;cursor:pointer">🗑 ডিলিট</button>' +
            '</div>' +
          '</div>'
        : '<div style="border-radius:7px;border:1px solid rgba(34,211,238,0.32);background:#071124;padding:4.5px 5.5px">' +
            '<div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:3px">' +
              '<span style="font-family:monospace;font-size:7px;font-weight:800;color:#67e8f9;letter-spacing:.04em">GEMINI API KEY দিন</span>' +
              '<div style="display:flex;align-items:center;gap:5px">' +
                '<button id="tl-api-paste" class="tl-paste-btn" style="padding:1px 4px;font-size:7px">Paste</button>' +
                (state.apiKeyDone
                  ? '<button id="tl-api-clear" style="background:none;border:none;color:#f87171;font-size:7.5px;font-weight:700;cursor:pointer;padding:0">ডিলিট</button>' +
                    '<button id="tl-api-cancel" style="background:none;border:none;color:#94a3b8;font-size:8.5px;font-weight:700;cursor:pointer;padding:0">✕</button>'
                  : '') +
              '</div>' +
            '</div>' +
            '<div style="display:flex;align-items:center;gap:3px">' +
              '<input id="tl-api-in" class="tl-key-in" style="height:22px;text-align:left;font-size:8.5px;padding:0 5px" type="text" value="' + (state.apiKeyInput || '').replace(/"/g, '&quot;') + '" placeholder="AIzaSy..."/>' +
              '<button id="tl-api-confirm" class="tl-paste-btn" style="height:22px;padding:0 6px;background:linear-gradient(180deg,#4be8ff,#0ea5e9);color:#04101f;border-color:#67e8f9;font-weight:900" ' + (state.apiKeyVerifying ? 'disabled' : '') + '>' + (state.apiKeyVerifying ? '...' : 'Confirm') + '</button>' +
            '</div>' +
            (state.apiKeyError ? '<div style="font-size:7.5px;font-weight:700;color:#ef4444;margin-top:3px">' + state.apiKeyError + '</div>' : '') +
          '</div>';

      bodyHtml =
        '<div class="tl-body">' +
          (!state.apiKeyDone ? gateCardHtml : '') +
          '<div style="display:flex;align-items:center;justify-content:space-between">' +
            '<span style="font-family:monospace;font-size:8px;font-weight:800;color:#22d3ee">' + (state.apiKeyDone ? '⚙ API সেটিংস' : '🔒 API KEY আবশ্যক') + '</span>' +
            (state.apiKeyDone ? '<button id="tl-settings-back" class="tl-pill-btn">← প্যানেল</button>' : '') +
          '</div>' +
          (!state.apiKeyDone ? '<div style="font-size:7.5px;color:#cbd5e1;line-height:1.3">কাজ শুরু করতে আপনার নিজের Gemini API Key দিন — শুধু আপনার ডিভাইসেই সেভ থাকবে।</div>' : '') +
          apiLinkBoxHtml +
          settingsApiHtml +
        '</div>';
    } else if (state.talkMode) {
      var isLiveTalk = state.talkActive && !state.talkMuted && state.talkSeconds > 0;
      var talkPct = Math.max(0, Math.min(100, (state.talkSeconds / 10) * 100));
      var latestCaption = state.talkThinking
        ? 'Gemini কাজ করছে...'
        : (state.chatMessages.length ? state.chatMessages[state.chatMessages.length - 1].text : '');

      bodyHtml =
        '<div class="tl-body" style="padding:4px 5.5px;gap:3.5px">' +
          '<div style="display:flex;align-items:center;justify-content:space-between;gap:3px">' +
            '<span style="font-family:monospace;font-size:8px;font-weight:800;color:#22d3ee">🎙️ কথা বলুন</span>' +
            '<button id="tl-talk-back" class="tl-pill-btn" style="padding:1px 5px;font-size:7px">← প্যানেল</button>' +
          '</div>' +
          '<div style="border-radius:6px;padding:3.5px 5px;border:1px solid ' + (isLiveTalk ? 'rgba(34,211,238,0.5)' : 'rgba(255,255,255,0.14)') + ';background:' + (isLiveTalk ? 'linear-gradient(90deg,#0b2342,#131d44,#1d123b)' : '#080f1f') + '">' +
            '<div style="display:flex;align-items:center;justify-content:space-between;gap:3px">' +
              '<div id="tl-talk-status" style="font-size:8.5px;font-weight:800;color:#fff;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">' + (isLiveTalk ? '🎙️ শুনছি · ' + state.talkSeconds + 's' : '🔇 মিউট (১০সে)') + '</div>' +
              '<button id="tl-talk-toggle" class="tl-paste-btn" style="flex-shrink:0;padding:1px 5px;font-size:7px;' + (isLiveTalk ? 'background:rgba(239,68,68,0.2);border-color:rgba(239,68,68,0.6);color:#fca5a5' : 'background:linear-gradient(180deg,#38bdf8,#0284c7);color:#04101f;border-color:#67e8f9') + '">' +
                (isLiveTalk ? 'মিউট (' + state.talkSeconds + 's)' : 'অন (১০সে)') +
              '</button>' +
            '</div>' +
            '<div style="margin-top:3px;height:2.5px;width:100%;border-radius:9999px;background:rgba(0,0,0,0.45);overflow:hidden">' +
              '<div id="tl-talk-bar" style="height:100%;width:' + talkPct + '%;background:' + (isLiveTalk ? 'linear-gradient(90deg,#22d3ee,#a855f7)' : '#334155') + ';transition:width .25s"></div>' +
            '</div>' +
          '</div>' +
          (latestCaption
            ? '<div id="tl-chat-box" style="max-height:32px;overflow-y:auto;padding:3px 5px;border-radius:6px;background:#060c19;border:1px solid rgba(34,211,238,0.26);font-size:8.5px;line-height:1.25;color:' + (state.talkThinking ? '#67e8f9' : '#f1f5f9') + '">' + latestCaption + '</div>'
            : '') +
          (state.talkError
            ? '<div style="border-radius:6px;border:1px solid rgba(239,68,68,0.45);background:rgba(239,68,68,0.14);padding:3px 5px;font-size:7.5px;font-weight:700;color:#fecaca;text-align:center;word-break:break-word;line-height:1.3">' +
                state.talkError +
                ((!state.apiKeyDone || /Key|কোটা|লিমিট|429|401|403|quota|invalid|permission|সঠিক নয়|অনুমতি|সাপোর্ট/i.test(state.talkError))
                  ? ' <button id="tl-talk-open-settings" style="margin-left:3px;border:none;background:rgba(34,211,238,0.22);color:#67e8f9;border-radius:4px;padding:1px 4px;font-size:7px;font-weight:800;cursor:pointer">⚙ Key বদলান</button>'
                  : '') +
              '</div>'
            : '') +
          (state.micNote ? '<div style="font-size:7.5px;font-weight:700;color:#fbbf24;text-align:center">' + state.micNote + '</div>' : '') +
          '<div style="display:flex;align-items:center;gap:3px">' +
            '<button id="tl-mic-btn" class="tl-sq-btn" title="মাইক / অন" style="width:22px;height:22px;font-size:9px;' + (isLiveTalk && state.micListening ? 'background:#ef4444;border-color:#ef4444;color:#fff' : isLiveTalk ? 'color:#22d3ee;border-color:rgba(34,211,238,0.55)' : 'color:#94a3b8;border-color:rgba(148,163,184,0.25)') + '">' + (isLiveTalk && state.micListening ? '⏹' : '🎤') + '</button>' +
            '<input id="tl-chat-in" class="tl-key-in" style="height:22px;text-align:left;font-family:inherit;font-size:8.5px;padding:0 5px" type="text" ' + (isLiveTalk && !state.talkThinking ? '' : 'disabled') + ' value="' + (state.chatInput || '').replace(/"/g, '&quot;') + '" placeholder="' + (!isLiveTalk ? 'মিউট — অন করুন' : state.micListening ? 'শুনছি (' + state.talkSeconds + 's)...' : 'বলুন বা লিখুন...') + '"/>' +
            '<button id="tl-chat-send" class="tl-sq-btn" ' + (isLiveTalk && !state.talkThinking ? '' : 'disabled') + ' style="width:22px;height:22px;font-size:9px;background:linear-gradient(180deg,#38bdf8,#0284c7);color:#04101f;border-color:#67e8f9">➤</button>' +
          '</div>' +
        '</div>';
    } else {
      var cntHtml = COUNTS.map(function (c) {
        return '<button class="tl-keycap tl-cnt ' + (state.tradeCount === c ? 'cnt-active' : '') + '" data-cnt="' + c + '">' + c + '</button>';
      }).join('');

      bodyHtml =
        '<div class="tl-body">' +
          gateCardHtml +
          (state.scanError
            ? '<div style="border-radius:6px;border:1px solid rgba(239,68,68,0.45);background:rgba(239,68,68,0.14);padding:3px 5px;font-size:7.5px;font-weight:700;color:#fecaca;text-align:center;word-break:break-word;line-height:1.3">' +
                state.scanError +
                ((!state.apiKeyDone || /Key|কোটা|লিমিট|429|401|403|quota|invalid|permission|সঠিক নয়|অনুমতি|সাপোর্ট/i.test(state.scanError)) ? ' <button id="tl-open-settings-err" style="margin-left:3px;border:none;background:rgba(34,211,238,0.2);color:#67e8f9;border-radius:4px;padding:1px 4px;font-size:7px;font-weight:800;cursor:pointer">⚙ Key বদলান</button>' : '') +
              '</div>'
            : '') +
          '<div style="display:grid;grid-template-columns:1fr 1fr;gap:2.5px;background:#081124;border:1px solid rgba(56,189,248,0.22);border-radius:6px;padding:2px;box-shadow:inset 0 2px 5px rgba(0,0,0,0.75)">' +
            '<button id="tl-auto-on" style="border:none;border-radius:4px;padding:2.5px;font-size:8.5px;font-weight:800;cursor:pointer;' + (state.autoTrade ? 'background:linear-gradient(180deg,#34d399,#10b981);color:#04101f;box-shadow:0 1.5px 0 #047857' : 'background:transparent;color:#94a3b8') + '">অটো: ON</button>' +
            '<button id="tl-auto-off" style="border:none;border-radius:4px;padding:2.5px;font-size:8.5px;font-weight:800;cursor:pointer;' + (!state.autoTrade ? 'background:linear-gradient(180deg,#c084fc,#9333ea);color:#fff;box-shadow:0 1.5px 0 #581c87' : 'background:transparent;color:#94a3b8') + '">অটো: OFF</button>' +
          '</div>' +
          '<div>' +
            '<div style="display:flex;align-items:center;justify-content:space-between">' +
              '<span style="font-family:monospace;font-size:7px;font-weight:700;letter-spacing:.06em;color:#8ea4c8">DURATION</span>' +
              '<span style="font-family:monospace;font-size:7px;font-weight:800;color:#22d3ee">[' + state.timeframe.toUpperCase() + ']</span>' +
            '</div>' +
            '<div class="tl-grid6">' + tfHtml + '</div>' +
          '</div>' +
          '<div>' +
            '<div style="display:flex;align-items:center;justify-content:space-between">' +
              '<span style="font-family:monospace;font-size:7px;font-weight:700;letter-spacing:.06em;color:#8ea4c8">ট্রেড সংখ্যা (১-৫)</span>' +
              '<span style="font-family:monospace;font-size:7px;font-weight:800;color:#a855f7">[' + state.tradeCount + 'x]</span>' +
            '</div>' +
            '<div class="tl-grid5">' + cntHtml + '</div>' +
          '</div>' +
          (state.lastTrade
            ? '<div style="display:flex;align-items:center;justify-content:space-between;gap:4px;padding:2.5px 5px;border-radius:6px;background:#081529;border:1px solid rgba(34,211,238,0.3);font-size:8px">' +
                '<div style="min-width:0">' +
                  '<div style="font-weight:800;color:#22d3ee;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">' + state.lastTrade.direction + ' · ' + state.lastTrade.reason3Words + '</div>' +
                '</div>' +
                '<span style="font-family:monospace;font-size:8px;font-weight:800;color:#34d399;flex-shrink:0">' + state.lastTrade.confidence + '%</span>' +
              '</div>'
            : '') +
          (state.cooldown > 0
            ? '<div style="padding:3px;border-radius:6px;background:rgba(168,85,247,0.16);border:1px solid rgba(168,85,247,0.45);font-size:8px;font-weight:700;text-align:center;font-family:monospace;color:#e9d5ff">কুলডাউন: ' + state.cooldown + 's</div>'
            : '') +
          '<div style="display:flex;align-items:center;gap:3px">' +
            '<button id="tl-exec" class="tl-cta" style="flex:1;padding:4.5px 5px;font-size:8.5px" ' + (state.scanning || state.cooldown > 0 ? 'disabled' : '') + '>' +
              (state.scanning ? 'SCANNING...' : state.cooldown > 0 ? 'WAIT ' + state.cooldown + 'S' : '⚡ SCAN (' + state.timeframe.toUpperCase() + '·' + state.tradeCount + 'X)') +
            '</button>' +
            '<button id="tl-talk-open" style="flex-shrink:0;border:1px solid rgba(192,132,252,0.65);background:linear-gradient(180deg,#a855f7,#7e22ce);color:#fff;border-radius:7px;padding:4.5px 6px;font-size:8.5px;font-weight:900;cursor:pointer;box-shadow:0 2px 0 #581c87,0 4px 10px rgba(168,85,247,0.35);white-space:nowrap">🎙️ কথা বলুন</button>' +
          '</div>' +
        '</div>';
    }

    panel.innerHTML = hdrHtml + bodyHtml + '<div class="tl-ftr">↵ TRADE LENS</div>';
    bindImgFallbacks();

    document.getElementById('tl-min').onclick = function () {
      playFx(540, 820, 0.06);
      state.expanded = false;
      renderPanel();
    };
    document.getElementById('tl-snd').onclick = function () {
      state.soundEnabled = !state.soundEnabled;
      if (state.soundEnabled) playFx(660, 880, 0.06);
      renderPanel();
    };
    var talkHdrBtn = document.getElementById('tl-hdr-talk');
    if (talkHdrBtn) {
      talkHdrBtn.onclick = function () {
        playFx(600, 960, 0.08);
        state.settingsMode = false;
        if (state.talkMode && state.talkActive && !state.talkMuted) {
          muteTalkSession();
          state.talkMode = false;
          renderPanel();
        } else {
          state.talkMode = true;
          startTalkSession();
        }
      };
    }
    var settingsHdrBtn = document.getElementById('tl-settings-btn');
    if (settingsHdrBtn) {
      settingsHdrBtn.onclick = function () {
        playFx(540, 820, 0.06);
        if (state.talkMode) {
          muteTalkSession();
          state.talkMode = false;
          state.settingsMode = true;
        } else {
          state.settingsMode = !state.settingsMode;
        }
        state.apiKeyError = '';
        renderPanel();
      };
    }

    var tfBtns = panel.querySelectorAll('.tl-tf');
    for (var i = 0; i < tfBtns.length; i++) {
      tfBtns[i].onclick = function () {
        if (state.scanning || state.cooldown > 0) return;
        playFx(780, 1180, 0.06);
        state.timeframe = this.getAttribute('data-tf');
        renderPanel();
      };
    }

    if (!state.unlocked) {
      var keyIn = document.getElementById('tl-key-in');
      keyIn.oninput = function () {
        state.keyInput = this.value;
        state.errorMsg = '';
      };
      keyIn.onkeydown = function (e) {
        if (e.key === 'Enter') {
          e.preventDefault();
          tryUnlock(keyIn.value);
        }
      };
      document.getElementById('tl-clr').onclick = function () {
        playFx(480, 360, 0.05);
        state.keyInput = '';
        state.errorMsg = '';
        renderPanel();
      };
      document.getElementById('tl-paste-top').onclick = function () {
        playFx(600, 900, 0.06);
        if (navigator.clipboard && navigator.clipboard.readText) {
          navigator.clipboard.readText().then(function (txt) {
            if (txt) {
              state.keyInput = txt.trim();
              state.errorMsg = '';
              renderPanel();
            }
          }).catch(function () {});
        }
      };
      document.getElementById('tl-copy-in').onclick = function () {
        playFx(600, 900, 0.06);
        if (state.keyInput && navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(state.keyInput).catch(function () {});
        } else if (navigator.clipboard && navigator.clipboard.readText) {
          navigator.clipboard.readText().then(function (txt) {
            if (txt) {
              state.keyInput = txt.trim();
              renderPanel();
            }
          }).catch(function () {});
        }
      };
      document.getElementById('tl-unlock').onclick = function () {
        tryUnlock(keyIn.value);
      };
      return;
    }

    if (!state.apiKeyDone || state.settingsMode) {
      var settingsBackBtn = document.getElementById('tl-settings-back');
      if (settingsBackBtn) {
        settingsBackBtn.onclick = function () {
          playFx(520, 420, 0.06);
          state.settingsMode = false;
          state.apiKeyError = '';
          renderPanel();
        };
      }
      var apiEditBtn = document.getElementById('tl-api-edit');
      if (apiEditBtn) {
        apiEditBtn.onclick = function () {
          playFx(540, 820, 0.06);
          state.apiKeyInput = '';
          state.apiKeyEditing = true;
          state.apiKeyError = '';
          renderPanel();
        };
      }
      var apiClearBtn = document.getElementById('tl-api-clear');
      if (apiClearBtn) {
        apiClearBtn.onclick = function () {
          playFx(480, 360, 0.06);
          try {
            localStorage.removeItem(API_KEY_STORAGE);
            localStorage.removeItem(API_MODE_STORAGE);
          } catch (e) {}
          state.apiKey = '';
          state.apiEndpoint = 'gemini';
          state.apiKeyInput = '';
          state.apiKeyDone = false;
          state.apiKeyEditing = true;
          state.settingsMode = false;
          state.talkMode = false;
          state.apiKeyError = '';
          renderPanel();
        };
      }
      var apiCancelBtn = document.getElementById('tl-api-cancel');
      if (apiCancelBtn) {
        apiCancelBtn.onclick = function () {
          state.apiKeyInput = state.apiKey;
          state.apiKeyEditing = false;
          state.apiKeyError = '';
          renderPanel();
        };
      }
      var apiIn = document.getElementById('tl-api-in');
      if (apiIn) {
        apiIn.oninput = function () {
          state.apiKeyInput = this.value;
          state.apiKeyError = '';
        };
        apiIn.onkeydown = function (e) {
          if (e.key === 'Enter') {
            e.preventDefault();
            verifyAndSaveApiKey(apiIn.value);
          }
        };
      }
      var apiPasteBtn = document.getElementById('tl-api-paste');
      if (apiPasteBtn) {
        apiPasteBtn.onclick = function () {
          playFx(600, 900, 0.06);
          if (navigator.clipboard && navigator.clipboard.readText) {
            navigator.clipboard.readText().then(function (txt) {
              if (txt) {
                state.apiKeyInput = txt.trim();
                state.apiKeyError = '';
                renderPanel();
              }
            }).catch(function () {});
          }
        };
      }
      var apiConfirmBtn = document.getElementById('tl-api-confirm');
      if (apiConfirmBtn && apiIn) {
        apiConfirmBtn.onclick = function () {
          verifyAndSaveApiKey(apiIn.value);
        };
      }
      return;
    }

    if (state.talkMode) {
      var chatBox = document.getElementById('tl-chat-box');
      if (chatBox) chatBox.scrollTop = chatBox.scrollHeight;
      var talkSettingsErrBtn = document.getElementById('tl-talk-open-settings');
      if (talkSettingsErrBtn) {
        talkSettingsErrBtn.onclick = function () {
          playFx(540, 820, 0.06);
          muteTalkSession();
          state.talkMode = false;
          state.settingsMode = true;
          state.apiKeyInput = '';
          state.apiKeyEditing = true;
          state.talkError = '';
          state.apiKeyError = '';
          renderPanel();
        };
      }
      document.getElementById('tl-talk-back').onclick = function () {
        playFx(520, 420, 0.06);
        muteTalkSession();
        state.talkMode = false;
        renderPanel();
      };
      document.getElementById('tl-talk-toggle').onclick = function () {
        if (state.talkActive && !state.talkMuted) {
          playFx(480, 360, 0.06);
          muteTalkSession();
        } else {
          startTalkSession();
        }
      };
      var hearBtn = document.getElementById('tl-hear-reason');
      if (hearBtn && state.lastTrade) {
        hearBtn.onclick = function () {
          if (state.talkMuted) return;
          speakBn('আমরা এই ' + (state.lastTrade.direction === 'UP' ? 'আপ' : 'ডাউন') + ' ট্রেডটা ' + state.lastTrade.reason3Words + ' এর জন্য নিছি।');
        };
      }
      var qChips = panel.querySelectorAll('.tl-qchip');
      for (var qIdx = 0; qIdx < qChips.length; qIdx++) {
        qChips[qIdx].onclick = function () {
          askGeminiTrading(this.getAttribute('data-q'));
        };
      }
      var chatIn = document.getElementById('tl-chat-in');
      chatIn.oninput = function () { state.chatInput = this.value; };
      chatIn.onkeydown = function (e) {
        if (e.key === 'Enter') {
          e.preventDefault();
          askGeminiTrading(chatIn.value);
        }
      };
      document.getElementById('tl-chat-send').onclick = function () {
        askGeminiTrading(chatIn.value);
      };
      document.getElementById('tl-mic-btn').onclick = function () {
        if (!state.talkActive || state.talkMuted) {
          startTalkSession();
        } else if (state.micListening) {
          stopTalkMic();
          renderPanel();
        } else {
          startTalkMic();
          renderPanel();
        }
      };
      return;
    }

    var openSettingsErrBtn = document.getElementById('tl-open-settings-err');
    if (openSettingsErrBtn) {
      openSettingsErrBtn.onclick = function () {
        playFx(540, 820, 0.06);
        state.settingsMode = true;
        state.apiKeyInput = '';
        state.apiKeyEditing = true;
        state.apiKeyError = '';
        state.scanError = '';
        renderPanel();
      };
    }

    document.getElementById('tl-auto-on').onclick = function () { playFx(480, 760, 0.07); state.autoTrade = true; renderPanel(); };
    document.getElementById('tl-auto-off').onclick = function () { playFx(480, 760, 0.07); state.autoTrade = false; renderPanel(); };
    document.getElementById('tl-talk-open').onclick = function () { state.settingsMode = false; state.talkMode = true; startTalkSession(); };

    var cntBtns = panel.querySelectorAll('.tl-cnt');
    for (var j = 0; j < cntBtns.length; j++) {
      cntBtns[j].onclick = function () {
        if (state.scanning || state.cooldown > 0) return;
        playFx(520, 1120, 0.11);
        var count = parseInt(this.getAttribute('data-cnt'), 10);
        state.tradeCount = count;
        runScan(state.timeframe, count);
      };
    }

    document.getElementById('tl-exec').onclick = function () {
      if (state.scanning || state.cooldown > 0) return;
      playFx(520, 1120, 0.11);
      runScan(state.timeframe, state.tradeCount);
    };
  }

  var scanErrTimer = null;

  function runScan(tf, count, onDone, silentVoice) {
    if (!state.unlocked || !state.apiKeyDone) {
      state.expanded = true;
      state.settingsMode = false;
      renderPanel();
      if (typeof onDone === 'function') onDone(new Error('API key missing'));
      return;
    }
    if (scanErrTimer) {
      clearTimeout(scanErrTimer);
      scanErrTimer = null;
    }
    var wasExpandedBeforeScan = state.expanded;
    state.expanded = false;
    state.scanning = true;
    state.scanError = '';
    renderPanel();
    laser.classList.remove('run');
    void laser.offsetWidth;
    laser.classList.add('run');
    if (!silentVoice) {
      speakBn('ট্রেড লেন্স লেজার স্ক্যান শুরু হচ্ছে। টাইমফ্রেম ' + tf + ', ট্রেড সংখ্যা ' + count + '।');
    }

    var assetName = detectQuotexAssetName();
    var canvasBias = sampleQuotexCanvasBias();
    var priceText = detectQuotexPriceText();
    var payloadStr = JSON.stringify({
      mode: 'analyze',
      apiKey: state.apiKey || undefined,
      lang: 'bn',
      asset: assetName,
      timeframe: tf,
      tradeCount: count,
      canvasBias: canvasBias,
      priceText: priceText
    });

    function fetchServerAnalyze(attempt) {
      return fetch(ANALYZE_API_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: payloadStr
      })
        .then(function (res) {
          return res.json().catch(function () { return {}; }).then(function (data) {
            if (!res.ok || !data.signal) {
              if (res.status === 404 && IS_SAME_ORIGIN) {
                return directGeminiAnalyze(state.apiKey, state.apiEndpoint, assetName, tf, count, canvasBias, priceText);
              }
              var retryable = res.status === 502 || res.status === 503 || res.status === 504;
              if (retryable && attempt < 1) {
                return new Promise(function (resolve) { setTimeout(resolve, 350); }).then(function () {
                  return fetchServerAnalyze(attempt + 1);
                });
              }
              var errObj = new Error(normalizeWidgetError({ message: data.error, httpStatus: res.status }, 'অ্যানালাইসিস ব্যর্থ হয়েছে — আবার স্ক্যান দিন।'));
              errObj.httpStatus = res.status;
              throw errObj;
            }
            return data.signal;
          });
        });
    }

    function postAnalyze(attempt) {
      if (!IS_SAME_ORIGIN) {
        return directGeminiAnalyze(state.apiKey, state.apiEndpoint, assetName, tf, count, canvasBias, priceText)
          .catch(function (err) {
            var st = err && err.httpStatus;
            var em = (err && err.message) ? err.message : '';
            if (st === 403 || /failed to fetch|network|load failed|referrer/i.test(em)) {
              return fetchServerAnalyze(0).catch(function () { throw err; });
            }
            throw err;
          });
      }
      return fetchServerAnalyze(attempt).catch(function (err) {
        var em = (err && err.message) ? err.message : '';
        if (/failed to fetch|network|load failed/i.test(em)) {
          return directGeminiAnalyze(state.apiKey, state.apiEndpoint, assetName, tf, count, canvasBias, priceText);
        }
        if (attempt < 1 && /abort|timeout/i.test(em)) {
          return new Promise(function (resolve) { setTimeout(resolve, 250); }).then(function () {
            return postAnalyze(attempt + 1);
          });
        }
        throw err;
      });
    }

    postAnalyze(0)
      .then(function (sig) {
        state.scanning = false;
        laser.classList.remove('run');
        var dir = sig.direction === 'DOWN' ? 'DOWN' : 'UP';
        var isUp = dir === 'UP';
        var analysis = {
          direction: dir,
          timeframe: tf,
          tradeCount: count,
          asset: assetName,
          reason3Words: sig.reason3Words || (isUp ? 'বুলিশ ইএমএ ক্রস' : 'বেয়ারিশ ইএমএ ক্রস'),
          reason3WordsEn: sig.reason3WordsEn || (isUp ? 'Bullish EMA Cross' : 'Bearish EMA Cross'),
          rsi: sig.rsi || (isUp ? 42 : 62),
          emaTrend: sig.emaTrend || (isUp ? 'BULLISH' : 'BEARISH'),
          confidence: sig.confidence || 88,
          timestamp: Date.now()
        };
        state.lastTrade = analysis;
        state.chatMessages.push({
          sender: 'bot',
          text: 'আমরা এই ' + (isUp ? 'UP (BUY)' : 'DOWN (SELL)') + ' ট্রেডটা "' + analysis.reason3Words + '"-এর জন্য নিছি (' + analysis.asset + ', ' + tf + ', কনফিডেন্স ' + analysis.confidence + '%)।'
        });
        if (state.chatMessages.length > 26) state.chatMessages = state.chatMessages.slice(-26);

        if (state.autoTrade) {
          for (var t = 0; t < count; t++) {
            (function (idx) {
              setTimeout(function () {
                playFx(980, 1480, 0.06);
                var targetBtn = findSafeTradeButton(dir);
                if (targetBtn) triggerSafeClick(targetBtn);
              }, idx * 180);
            })(t);
          }
        }

        playFx(isUp ? 660 : 440, isUp ? 1180 : 280, 0.16);
        if (!silentVoice) {
          speakBn((isUp ? 'সিগন্যাল পাওয়া গেছে: আপ বা বাই। ' : 'সিগন্যাল পাওয়া গেছে: ডাউন বা সেল। ') + 'আমরা এই ট্রেডটা ' + analysis.reason3Words + ' এর জন্য নিছি।');
        }

        if (popupTimer) clearTimeout(popupTimer);
        popup.style.display = 'none';
        void popup.offsetWidth;
        popup.style.display = 'block';
        popup.style.borderColor = isUp ? '#10b981' : '#ef4444';
        popup.innerHTML =
          '<div style="font-size:12px;color:#94a3b8;margin-bottom:4px">' + tf + ' · ' + count + ' Trades</div>' +
          '<div style="font-size:26px;font-weight:800;color:' + (isUp ? '#10b981' : '#ef4444') + '">' +
            (isUp ? 'UP (BUY / CALL)' : 'DOWN (SELL / PUT)') +
          '</div>' +
          '<div style="margin:8px 0;padding:8px 12px;border-radius:11px;background:#081529;border:1px solid rgba(34,211,238,0.4)">' +
            '<div style="font-size:10px;color:#94a3b8">আমরা এই ট্রেডটা এইজন্য নিছি:</div>' +
            '<div style="font-size:15px;font-weight:800;color:#22d3ee;margin-top:2px">' + analysis.reason3Words + '</div>' +
          '</div>' +
          '<div style="font-size:12px;color:#cbd5e1;margin:6px 0 10px">' +
            (state.autoTrade ? 'অটো ট্রেড চালু আছে — এন্ট্রি হচ্ছে' : 'ম্যানুয়ালি এন্ট্রি নিন') +
          '</div>' +
          '<button id="tl-pop-close" class="tl-cta" style="padding:8px 18px;width:auto">ঠিক আছে</button>' +
          '<div style="margin-top:12px;height:3px;width:100%;background:rgba(255,255,255,0.1);border-radius:9999px;overflow:hidden">' +
            '<div style="height:100%;background:' + (isUp ? '#10b981' : '#ef4444') + ';animation:tlBarShrink 3s linear forwards"></div>' +
          '</div>';
        document.getElementById('tl-pop-close').onclick = function () {
          if (popupTimer) clearTimeout(popupTimer);
          popup.style.display = 'none';
        };
        popupTimer = setTimeout(function () {
          popup.style.display = 'none';
        }, 3000);

        state.cooldown = 2;
        renderPanel();
        var finishDelayMs = state.autoTrade ? ((Math.max(1, count) - 1) * 180 + 450) : 350;
        setTimeout(function () {
          if (wasExpandedBeforeScan) {
            state.expanded = true;
          }
          renderPanel();
          if (typeof onDone === 'function') onDone(null, analysis);
        }, finishDelayMs);
      })
      .catch(function (err) {
        state.scanning = false;
        laser.classList.remove('run');
        state.scanError = normalizeWidgetError(err, 'অ্যানালাইসিস ব্যর্থ হয়েছে।');
        state.expanded = wasExpandedBeforeScan ? true : state.expanded;
        playFx(240, 160, 0.12);
        if (!silentVoice) {
          speakBn(state.scanError);
        }
        renderPanel();
        scanErrTimer = setTimeout(function () {
          state.scanError = '';
          renderPanel();
        }, 5000);
        if (typeof onDone === 'function') onDone(new Error(state.scanError));
      });
  }

  var tickCount = 0;
  setInterval(function () {
    tickCount += 1;
    if (state.unlocked && Date.now() >= state.expiresAt) {
      state.unlocked = false;
      state.activeKey = null;
      state.expiresAt = 0;
      state.errorMsg = 'পাস কী-এর মেয়াদ শেষ হয়ে গেছে — অটো লক হয়েছে।';
      localStorage.removeItem(SESSION_KEY);
      speakBn('আপনার পাস কী-এর মেয়াদ শেষ হয়ে গেছে। সিস্টেম লক করা হয়েছে।');
      renderPanel();
      return;
    }
    if (state.unlocked && state.activeKey && tickCount % 15 === 0) {
      Promise.all([
        fetchFirestorePassKey(state.activeKey),
        fetchFirestoreClaim(state.activeKey)
      ]).then(function (resArr) {
        var cloudRes = resArr[0];
        var claimRes = resArr[1];
        if (claimRes && claimRes.status === 'CLAIMED' && claimRes.deviceId !== MY_DEVICE_ID) {
          state.unlocked = false;
          state.activeKey = null;
          state.expiresAt = 0;
          state.errorMsg = 'এই পাস কী-টি অন্য ডিভাইসে ব্যবহৃত হওয়ায় লক করা হয়েছে।';
          localStorage.removeItem(SESSION_KEY);
          speakBn('অন্য ডিভাইসে ব্যবহৃত হওয়ায় সিস্টেম লক করা হয়েছে।');
          renderPanel();
          return;
        }
        if (cloudRes && cloudRes.status === 'FOUND') {
          if (cloudRes.record.revoked || Date.now() >= cloudRes.record.expiresAt) {
            state.unlocked = false;
            state.activeKey = null;
            state.expiresAt = 0;
            state.errorMsg = cloudRes.record.revoked
              ? 'অ্যাডমিন কর্তৃক পাস কী বাতিল করা হয়েছে।'
              : 'পাস কী-এর মেয়াদ শেষ হয়ে গেছে।';
            localStorage.removeItem(SESSION_KEY);
            speakBn('আপনার পাস কী বাতিল বা মেয়াদোত্তীর্ণ হয়েছে। সিস্টেম লক করা হয়েছে।');
            renderPanel();
          } else if (cloudRes.record.expiresAt !== state.expiresAt) {
            state.expiresAt = cloudRes.record.expiresAt;
            localStorage.setItem(
              SESSION_KEY,
              JSON.stringify({ key: state.activeKey, expiresAt: state.expiresAt, deviceId: MY_DEVICE_ID })
            );
          }
        }
      });
    }
    if (state.talkActive && !state.talkMuted && !state.talkThinking && !state.scanning) {
      if (state.talkSeconds <= 1) {
        muteTalkSession();
      } else {
        state.talkSeconds -= 1;
        if (state.expanded && state.talkMode) {
          var stEl = document.getElementById('tl-talk-status');
          if (stEl) stEl.textContent = '🎙️ শুনছি · ' + state.talkSeconds + 's';
          var tgEl = document.getElementById('tl-talk-toggle');
          if (tgEl) tgEl.textContent = 'মিউট (' + state.talkSeconds + 's)';
          var barEl = document.getElementById('tl-talk-bar');
          if (barEl) barEl.style.width = ((state.talkSeconds / 10) * 100) + '%';
        }
      }
    }
    if (state.cooldown > 0) {
      state.cooldown -= 1;
      if (!state.talkMode) renderPanel();
    } else if (state.unlocked && state.expanded) {
      var timerEl = document.getElementById('tl-timer');
      if (timerEl) timerEl.textContent = formatLeft(state.expiresAt - Date.now());
    }
  }, 1000);

  var dragging = false, moved = false, startX = 0, startY = 0, origLeft = Math.max(12, window.innerWidth - 74), origTop = Math.max(12, window.innerHeight - 74);
  function applyPos(x, y) {
    var clampedX = Math.max(8, Math.min(window.innerWidth - 62, x));
    var clampedY = Math.max(8, Math.min(window.innerHeight - 62, y));
    orb.style.left = clampedX + 'px';
    orb.style.top = clampedY + 'px';
    orb.style.bottom = 'auto';
    var pw = Math.min(190, window.innerWidth - 14);
    panel.style.left = Math.max(8, Math.min(window.innerWidth - pw - 8, clampedX - pw + 54)) + 'px';
    panel.style.top = clampedY > window.innerHeight / 2 ? 'auto' : (clampedY + 62) + 'px';
    panel.style.bottom = clampedY > window.innerHeight / 2 ? (window.innerHeight - clampedY + 8) + 'px' : 'auto';
  }
  applyPos(origLeft, origTop);

  window.__TRADE_LENS_OPEN__ = function () {
    playStartupChime();
    state.expanded = !state.expanded;
    renderPanel();
  };

  orb.addEventListener('pointerdown', function (e) {
    dragging = true;
    moved = false;
    startX = e.clientX;
    startY = e.clientY;
    var r = orb.getBoundingClientRect();
    origLeft = r.left;
    origTop = r.top;
    orb.setPointerCapture(e.pointerId);
  });
  orb.addEventListener('pointermove', function (e) {
    if (!dragging) return;
    var dx = e.clientX - startX;
    var dy = e.clientY - startY;
    if (Math.abs(dx) > 5 || Math.abs(dy) > 5) moved = true;
    if (moved) applyPos(origLeft + dx, origTop + dy);
  });
  orb.addEventListener('pointerup', function () {
    if (!dragging) return;
    dragging = false;
    if (!moved) {
      playFx(540, 860, 0.07);
      state.expanded = !state.expanded;
      renderPanel();
    }
  });

  renderPanel();
})();`;
}

export function generateBookmarkletUrl(jsCode: string): string {
  const compact = jsCode
    .replace(/^\s*\/\/.*$/gm, '')
    .replace(/\r?\n/g, ' ')
    .replace(/\s{2,}/g, ' ')
    .trim();
  return `javascript:${encodeURIComponent(compact)}`;
}
