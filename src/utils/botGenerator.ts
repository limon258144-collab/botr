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
  const appOrigin = (() => {
    if (
      typeof window !== 'undefined' &&
      window.location &&
      window.location.origin &&
      window.location.origin.indexOf('http') === 0
    ) {
      const host = (window.location.hostname || '').toLowerCase();
      if (host !== 'localhost' && host !== '127.0.0.1' && host.slice(-8) !== '.run.app') {
        return window.location.origin;
      }
    }
    return 'https://botr-wrys.vercel.app';
  })();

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
  var API_KEY_STORAGE = 'tradelens_gemini_api_key_v1';
  var API_KEY_UPDATED_AT_STORAGE = 'tradelens_gemini_api_key_updated_at_v1';
  var API_KEY_HISTORY_STORAGE = 'tradelens_gemini_api_key_history_v1';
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
    apiKeyInput: '',
    apiKeyHistory: [],
    apiKeyDone: false,
    serverConfigured: false,
    serverKeyCount: 0,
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
        text: 'হ্যালো বস! আমি ট্রেড লেন্স বট। ট্রেডিং, মার্কেট চার্ট বা যেকোনো কথা মন খুলে বাংলায় বলুন—প্রতিটা কথার উত্তর পাবেন। মার্কেট এনালাইজ করতে বললে সিগন্যাল জানাবো, আর ট্রেড নেওয়ার কমান্ড দিলে ট্রেড নিয়ে অটো মিউট হয়ে যাবো।'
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

  function speakBn(text, onEnd) {
    var doneCalled = false;
    var safetyTimer = null;
    function finishOnce() {
      if (doneCalled) return;
      doneCalled = true;
      if (safetyTimer) {
        clearTimeout(safetyTimer);
        safetyTimer = null;
      }
      if (typeof onEnd === 'function') {
        try { onEnd(); } catch (e) {}
      }
    }
    try {
      if (!('speechSynthesis' in window)) {
        finishOnce();
        return;
      }
      var synth = window.speechSynthesis;
      var wasBusy = synth.speaking || synth.pending;
      if (wasBusy) {
        synth.cancel();
      }
      if (synth.paused) {
        synth.resume();
      }
      var u = new SpeechSynthesisUtterance(text);
      u.lang = 'bn-BD';
      u.rate = 1.02;
      try {
        var vs = synth.getVoices();
        for (var vi = 0; vi < vs.length; vi++) {
          if (vs[vi] && vs[vi].lang && vs[vi].lang.toLowerCase().indexOf('bn') === 0) {
            u.voice = vs[vi];
            break;
          }
        }
      } catch (ve) {}
      if (typeof onEnd === 'function') {
        u.onend = finishOnce;
        u.onerror = finishOnce;
        var estMs = Math.min(14000, Math.max(2400, String(text || '').length * 95));
        safetyTimer = setTimeout(finishOnce, estMs);
      }
      if (wasBusy) {
        setTimeout(function () {
          try {
            if (synth.paused) synth.resume();
            synth.speak(u);
          } catch (e2) {
            finishOnce();
          }
        }, 45);
      } else {
        synth.speak(u);
      }
    } catch (e) {
      finishOnce();
    }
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

  function fetchFirestoreUserApiKey(rawPassKey) {
    var docId = normalizePasskeyId(rawPassKey);
    if (!/^[A-Z0-9_-]{4,64}$/.test(docId) || typeof fetch !== 'function') {
      return Promise.resolve(null);
    }
    var url =
      'https://firestore.googleapis.com/v1/projects/' +
      FB_PROJECT_ID +
      '/databases/' +
      FB_DATABASE_ID +
      '/documents/passkey_api_keys/' +
      encodeURIComponent(docId) +
      '?key=' +
      FB_API_KEY;
    return fetch(url, { method: 'GET', cache: 'no-store' })
      .then(function (res) {
        if (!res.ok) return null;
        return res.json().then(function (doc) {
          var f = (doc && doc.fields) || {};
          var apiKey = (f.apiKey && f.apiKey.stringValue) ? f.apiKey.stringValue.trim() : '';
          if (!apiKey || apiKey.length < 16) return null;
          var updRaw = f.updatedAtMs && (f.updatedAtMs.integerValue || f.updatedAtMs.doubleValue);
          var updatedAtMs = updRaw ? Number(updRaw) : 0;
          return { apiKey: apiKey, updatedAtMs: updatedAtMs };
        });
      })
      .catch(function () {
        return null;
      });
  }

  function saveFirestoreUserApiKey(rawPassKey, apiKeyStr, updatedAtMs) {
    var docId = normalizePasskeyId(rawPassKey);
    var cleanKey = (apiKeyStr || '').trim().slice(0, 512);
    if (!/^[A-Z0-9_-]{4,64}$/.test(docId) || cleanKey.length < 16 || typeof fetch !== 'function') {
      return Promise.resolve(false);
    }
    var nowMs = Math.max(1700000000001, Math.min(4102444800000, updatedAtMs || Date.now()));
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
              '/documents/passkey_api_keys/' +
              docId,
            fields: {
              passkeyId: { stringValue: docId },
              apiKey: { stringValue: cleanKey },
              updatedAtMs: { integerValue: String(nowMs) }
            }
          },
          updateTransforms: [
            {
              fieldPath: 'updatedAt',
              setToServerValue: 'REQUEST_TIME'
            }
          ]
        }
      ]
    };
    return fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    })
      .then(function (res) {
        return res.ok;
      })
      .catch(function () {
        return false;
      });
  }

  function deleteFirestoreUserApiKey(rawPassKey) {
    var docId = normalizePasskeyId(rawPassKey);
    if (!/^[A-Z0-9_-]{4,64}$/.test(docId) || typeof fetch !== 'function') {
      return Promise.resolve(false);
    }
    var url =
      'https://firestore.googleapis.com/v1/projects/' +
      FB_PROJECT_ID +
      '/databases/' +
      FB_DATABASE_ID +
      '/documents/passkey_api_keys/' +
      encodeURIComponent(docId) +
      '?key=' +
      FB_API_KEY;
    return fetch(url, { method: 'DELETE' })
      .then(function (res) {
        return res.ok;
      })
      .catch(function () {
        return false;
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

  function saveApiKeyHistoryList(list) {
    try {
      localStorage.setItem(API_KEY_HISTORY_STORAGE, JSON.stringify((list || []).slice(0, 12)));
    } catch (e) {}
  }

  function upsertApiKeyHistoryEntry(rawKey) {
    var norm = (rawKey || '').trim();
    if (!norm || norm.length < 16) return;
    var now = Date.now();
    var existing = null;
    var rest = [];
    for (var i = 0; i < state.apiKeyHistory.length; i++) {
      var item = state.apiKeyHistory[i];
      if (item && item.key === norm) {
        existing = {
          id: item.id || ('gk-' + now),
          key: norm,
          addedAt: item.addedAt || now,
          lastUsedAt: now
        };
      } else if (item && item.key) {
        rest.push(item);
      }
    }
    var entry = existing || {
      id: 'gk-' + now + '-' + Math.random().toString(36).slice(2, 7),
      key: norm,
      addedAt: now,
      lastUsedAt: now
    };
    state.apiKeyHistory = [entry].concat(rest).slice(0, 12);
    saveApiKeyHistoryList(state.apiKeyHistory);
  }

  function loadApiKeyHistoryList(seedKey) {
    var list = [];
    try {
      var raw = localStorage.getItem(API_KEY_HISTORY_STORAGE);
      if (raw) {
        var parsed = JSON.parse(raw);
        if (parsed && parsed.length) {
          var seen = {};
          for (var i = 0; i < parsed.length; i++) {
            var it = parsed[i];
            if (!it || typeof it.key !== 'string') continue;
            var k = it.key.trim();
            if (k.length < 16 || seen[k]) continue;
            seen[k] = true;
            list.push({
              id: it.id || ('gk-' + i),
              key: k,
              addedAt: typeof it.addedAt === 'number' ? it.addedAt : Date.now(),
              lastUsedAt: typeof it.lastUsedAt === 'number' ? it.lastUsedAt : Date.now()
            });
          }
          list.sort(function (a, b) { return b.lastUsedAt - a.lastUsedAt; });
          list = list.slice(0, 12);
        }
      }
    } catch (e) {
      list = [];
    }
    state.apiKeyHistory = list;
    if (seedKey && seedKey.length >= 16) {
      var foundSeed = false;
      for (var j = 0; j < state.apiKeyHistory.length; j++) {
        if (state.apiKeyHistory[j].key === seedKey) {
          foundSeed = true;
          break;
        }
      }
      if (!foundSeed) upsertApiKeyHistoryEntry(seedKey);
    }
  }

  function maskHistoryKeyDisplay(rawKey) {
    var parts = (rawKey || '').split(/[\\s,;]+/);
    var valid = [];
    for (var i = 0; i < parts.length; i++) {
      var p = (parts[i] || '').trim();
      if (p) valid.push(p);
    }
    var first = valid[0] || (rawKey || '').trim();
    if (!first) return { masked: '•••', count: 0 };
    var masked = first.length > 12 ? first.slice(0, 6) + '•••' + first.slice(-4) : '•••' + first.slice(-4);
    return { masked: masked, count: valid.length };
  }

  function formatKeyTails(rawKey) {
    var parts = (rawKey || '').split(/[\\s,;]+/);
    var out = [];
    for (var i = 0; i < parts.length; i++) {
      var p = (parts[i] || '').trim();
      if (p) out.push('...' + p.slice(-4));
    }
    return out.length ? out.join(', ') : 'NONE';
  }

  function escHtml(val) {
    return (val || '').toString()
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function restoreApiKey() {
    try {
      var saved = (localStorage.getItem(API_KEY_STORAGE) || '').trim();
      if (saved) {
        state.apiKey = saved;
        state.apiKeyInput = saved;
        state.apiKeyDone = true;
        state.apiKeyEditing = false;
      }
      loadApiKeyHistoryList(saved);
    } catch (e) {}
  }

  function saveLocalApiKeyWithTs(keyStr, tsMs) {
    try {
      if (keyStr) {
        localStorage.setItem(API_KEY_STORAGE, keyStr);
        localStorage.setItem(API_KEY_UPDATED_AT_STORAGE, String(tsMs || Date.now()));
      } else {
        localStorage.removeItem(API_KEY_STORAGE);
        localStorage.removeItem(API_KEY_UPDATED_AT_STORAGE);
      }
    } catch (e) {}
  }

  function loadLocalApiKeyUpdatedAt() {
    try {
      var n = Number(localStorage.getItem(API_KEY_UPDATED_AT_STORAGE) || '0');
      return isFinite(n) && n > 0 ? n : 0;
    } catch (e) {
      return 0;
    }
  }

  function syncUserApiKeyWithCloud(passKey) {
    if (!passKey) return;
    fetchFirestoreUserApiKey(passKey).then(function (cloudInfo) {
      var localKey = '';
      try { localKey = (localStorage.getItem(API_KEY_STORAGE) || '').trim(); } catch (e) {}
      var localUpdatedAt = loadLocalApiKeyUpdatedAt();
      if (cloudInfo && cloudInfo.apiKey && (!localKey || cloudInfo.updatedAtMs > localUpdatedAt)) {
        saveLocalApiKeyWithTs(cloudInfo.apiKey, cloudInfo.updatedAtMs || Date.now());
        state.apiKey = cloudInfo.apiKey;
        state.apiKeyInput = cloudInfo.apiKey;
        upsertApiKeyHistoryEntry(cloudInfo.apiKey);
        state.apiKeyDone = true;
        state.apiKeyEditing = false;
        state.apiKeyError = '';
        renderPanel();
      } else if (localKey && (!cloudInfo || localUpdatedAt > cloudInfo.updatedAtMs)) {
        saveFirestoreUserApiKey(passKey, localKey, localUpdatedAt || Date.now());
      }
    });
  }

  restoreSession();
  restoreApiKey();
  if (state.unlocked && state.activeKey) {
    syncUserApiKeyWithCloud(state.activeKey);
  }
  state.expanded = !state.unlocked;

  var TALK_API_URL = '${appOrigin}/api/trading-talk';
  var ANALYZE_API_URL = '${appOrigin}/api/trade-analyze';
  var LOGO_URL = '${appOrigin}/assets/aistudio/image_6afebafa.png';
  var FALLBACK_SVG = '<svg width="26" height="26" viewBox="0 0 32 32" fill="none"><line x1="9" y1="6" x2="9" y2="26" stroke="#22d3ee" stroke-width="2"/><rect x="6.5" y="10" width="5" height="10" rx="1" fill="#22d3ee"/><line x1="16" y1="4" x2="16" y2="28" stroke="#a855f7" stroke-width="2"/><rect x="13.5" y="9" width="5" height="13" rx="1" fill="#a855f7"/><line x1="23" y1="8" x2="23" y2="24" stroke="#10b981" stroke-width="2"/><rect x="20.5" y="12" width="5" height="7" rx="1" fill="#10b981"/></svg>';
  var ORB_IMG_HTML = '<img src="' + LOGO_URL + '" alt="TRADE LENS" draggable="false" style="position:relative;z-index:2;width:54px;height:54px;border-radius:9999px;object-fit:cover;pointer-events:none"/>';
  var HEADER_LOGO_HTML = '<img src="' + LOGO_URL + '" alt="TL" draggable="false" style="position:relative;z-index:2;width:34px;height:34px;border-radius:8px;object-fit:cover;pointer-events:none"/>';

  function verifyAndSaveApiKey(rawKey) {
    var rawParts = (rawKey || '').split(/[\\s,;]+/);
    var uniqueTokens = [];
    for (var kIdx = 0; kIdx < rawParts.length; kIdx++) {
      var tok = (rawParts[kIdx] || '').trim();
      if (tok && uniqueTokens.indexOf(tok) === -1) uniqueTokens.push(tok);
    }
    var trimmed = uniqueTokens.join(',');
    state.apiKeyInput = trimmed;
    if (uniqueTokens.length === 0) {
      state.apiKeyError = 'Gemini API Key দিন।';
      renderPanel();
      return;
    }
    for (var vIdx = 0; vIdx < uniqueTokens.length; vIdx++) {
      if (uniqueTokens[vIdx].length < 16) {
        state.apiKeyError = 'সঠিক Gemini API Key দিন (একাধিক Key কমা দিয়ে দিন)।';
        renderPanel();
        return;
      }
    }
    if (state.apiKeyVerifying) return;

    function commitApiKey() {
      var savedAtMs = Date.now();
      saveLocalApiKeyWithTs(trimmed, savedAtMs);
      state.apiKey = trimmed;
      state.apiKeyInput = trimmed;
      upsertApiKeyHistoryEntry(trimmed);
      if (state.activeKey) {
        saveFirestoreUserApiKey(state.activeKey, trimmed, savedAtMs);
      }
      state.apiKeyDone = true;
      state.apiKeyEditing = false;
      state.settingsMode = false;
      state.apiKeyVerifying = false;
      state.apiKeyError = '';
      playFx(587, 1046, 0.14);
      speakBn(uniqueTokens.length > 1 ? uniqueTokens.length + 'টি API Key সফলভাবে যুক্ত হয়েছে।' : 'API Key সফলভাবে যুক্ত হয়েছে।');
      renderPanel();
    }

    state.apiKeyVerifying = true;
    state.apiKeyError = '';
    state.scanError = '';
    renderPanel();

    console.log('[TRADE LENS][Widget] /api/trade-analyze (verify) calling Gemini with user key ending in:', formatKeyTails(trimmed));
    fetch(ANALYZE_API_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ mode: 'verify', apiKey: trimmed, apiKeys: uniqueTokens })
    })
      .then(function (res) {
        return res.json().catch(function () { return {}; }).then(function (data) {
          if (!res.ok || !data.ok) {
            throw new Error(normalizeWidgetError(data.error, '[HTTP ' + res.status + '] API Key verification failed.'));
          }
          commitApiKey();
        });
      })
      .catch(function (err) {
        var msg = normalizeWidgetError(err && err.message, '[NETWORK_ERROR] API Key verification failed.');
        state.apiKeyVerifying = false;
        state.apiKeyError = msg;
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

  function shouldWidgetToolCallsAutoMute(calls) {
    if (!Array.isArray(calls)) return false;
    for (var i = 0; i < calls.length; i++) {
      var c = calls[i];
      if (!c) continue;
      if (c.name === 'place_manual_trade' || c.name === 'change_market' || c.name === 'set_trade_settings') {
        return true;
      }
      if (c.name === 'scan_market') {
        var args = c.args || {};
        if (typeof args.autoTrade === 'boolean') {
          if (args.autoTrade) return true;
        } else {
          var cnt = parseInt(args.tradeCount, 10);
          if (cnt >= 1 && cnt <= 5) return true;
        }
      }
    }
    return false;
  }

  function executeWidgetToolCalls(calls, onComplete) {
    var idx = 0;
    var messages = [];
    var willAutoMute = shouldWidgetToolCallsAutoMute(calls);

    function next() {
      if (idx >= calls.length) {
        onComplete(messages.join(' '), willAutoMute);
        return;
      }
      var call = calls[idx++];
      var args = (call && call.args) || {};

      if (call.name === 'scan_market') {
        var tf = (typeof args.timeframe === 'string' && TIMEFRAMES.indexOf(args.timeframe.trim()) !== -1)
          ? args.timeframe.trim()
          : state.timeframe;
        var cntNum = parseInt(args.tradeCount, 10);
        var hasExplicitCount = cntNum >= 1 && cntNum <= 5;
        var cnt = hasExplicitCount ? cntNum : state.tradeCount;
        var effectiveAuto = typeof args.autoTrade === 'boolean' ? args.autoTrade : hasExplicitCount;
        state.timeframe = tf;
        state.tradeCount = cnt;
        state.cooldown = 0;
        runScan(tf, cnt, function (err, sig) {
          if (err) {
            messages.push(err.message || 'স্ক্যান ব্যর্থ হয়েছে।');
          } else if (sig) {
            var dirBn = sig.direction === 'UP' ? 'আপের' : 'ডাউনের';
            var dirTradeBn = sig.direction === 'UP' ? 'আপ (UP)' : 'ডাউন (DOWN)';
            if (!effectiveAuto) {
              messages.push('বস, ' + dirBn + ' জন্য একটা সিগন্যাল পাইছি (' + sig.reason3Words + ', কনফিডেন্স ' + sig.confidence + '%)। ট্রেড কি নিব?');
            } else {
              messages.push('বস, ' + sig.asset + ' মার্কেট এনালাইজ করে ' + cnt + 'টা ' + dirTradeBn + ' ট্রেড নিয়ে নিয়েছি (' + sig.reason3Words + ', কনফিডেন্স ' + sig.confidence + '%)।');
            }
          }
          next();
        }, true, effectiveAuto);
        return;
      }

      if (call.name === 'change_market') {
        var switched = trySwitchQuotexMarket(args.asset);
        playFx(620, 920, 0.06);
        messages.push('মার্কেট পরিবর্তন করে ' + switched + ' সিলেক্ট করা হয়েছে।');
        setTimeout(next, 350);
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
        var fallbackDir = (state.lastTrade && state.lastTrade.direction === 'DOWN') ? 'DOWN' : 'UP';
        var rawDir = typeof args.direction === 'string' ? args.direction.trim().toUpperCase() : '';
        var dir = rawDir === 'DOWN' ? 'DOWN' : (rawDir === 'UP' ? 'UP' : fallbackDir);
        var tCnt = Math.max(1, Math.min(5, parseInt(args.tradeCount, 10) || (state.lastTrade && state.lastTrade.tradeCount) || state.tradeCount || 1));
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
          messages.push('বস, ' + tCnt + 'টা ' + (dir === 'UP' ? 'আপ (UP)' : 'ডাউন (DOWN)') + ' ট্রেড নিয়ে নিয়েছি।');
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
    var msg = (raw || '').toString().trim();
    if (!msg) return fallbackMsg;
    if (/^\\[(?:HTTP|NETWORK_ERROR|CLIENT_ERROR|TIMEOUT)/i.test(msg)) {
      return msg.length > 240 ? msg.slice(0, 237) + '...' : msg;
    }
    var fb = msg.indexOf('{');
    var lb = msg.lastIndexOf('}');
    if (fb !== -1 && lb > fb) {
      try {
        var parsed = JSON.parse(msg.slice(fb, lb + 1));
        var innerCode = (parsed && parsed.error && parsed.error.code) || (parsed && parsed.code);
        var innerStatus = (parsed && parsed.error && parsed.error.status) || (parsed && parsed.status);
        var innerMsg = (parsed && parsed.error && parsed.error.message) || (parsed && parsed.message) || '';
        if (innerMsg) {
          var lbl = (innerCode ? 'HTTP ' + innerCode : '') + (innerCode && innerStatus ? ' / ' : '') + (innerStatus || '');
          var out = lbl ? '[' + lbl + '] ' + innerMsg : innerMsg;
          return out.length > 240 ? out.slice(0, 237) + '...' : out;
        }
      } catch (e) {}
    }
    if (/failed to fetch|networkerror|load failed/i.test(msg)) {
      return '[NETWORK_ERROR] ' + msg;
    }
    return msg.length > 240 ? msg.slice(0, 237) + '...' : msg;
  }

  function buildQuotexChartSummary() {
    var bias = sampleQuotexCanvasBias();
    var pTxt = detectQuotexPriceText();
    var biasTxt = bias > 0.12 ? 'Bullish/Green candle pressure' : bias < -0.12 ? 'Bearish/Red candle pressure' : 'Balanced/Neutral candle pressure';
    return 'Live canvas bias: ' + biasTxt + ' (score ' + bias.toFixed(2) + ')' + (pTxt ? ', visible price ' + pTxt : '') + '.';
  }

  function askGeminiTrading(txt, fromVoice) {
    var clean = (txt || '').trim();
    if (!clean || state.talkThinking) return;
    if (!state.apiKey) {
      state.talkError = '[HTTP 400 / MISSING_KEY] প্রথমে সেটিংস (⚙) থেকে আপনার নিজের Gemini API Key দিন।';
      renderPanel();
      return;
    }
    if (talkErrTimer) {
      clearTimeout(talkErrTimer);
      talkErrTimer = null;
    }
    stopSpeakBn();
    state.talkActive = true;
    state.talkMuted = false;
    state.talkSeconds = 1;
    state.chatInput = '';
    state.talkError = '';
    state.talkThinking = true;
    state.chatMessages.push({ sender: 'user', text: clean });
    if (state.chatMessages.length > 26) state.chatMessages = state.chatMessages.slice(-26);
    playFx(540, 860, 0.06);
    renderPanel();

    var historyPayload = state.chatMessages.slice(-10).map(function (m) {
      return { sender: m.sender, text: m.text };
    });
    var livePriceTxt = detectQuotexPriceText();
    var payloadStr = JSON.stringify({
      message: clean,
      apiKey: state.apiKey,
      lang: 'bn',
      lastTrade: state.lastTrade,
      currentState: {
        asset: detectQuotexAssetName(),
        price: livePriceTxt || undefined,
        timeframe: state.timeframe,
        tradeCount: state.tradeCount,
        autoTrade: state.autoTrade,
        candleSummary: buildQuotexChartSummary()
      },
      history: historyPayload
    });

    function postTalk(attempt) {
      console.log('[TRADE LENS][Widget] /api/trading-talk calling Gemini with user key ending in:', formatKeyTails(state.apiKey));
      return fetch(TALK_API_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: payloadStr
      })
        .then(function (res) {
          return res.json().catch(function () { return {}; }).then(function (data) {
            var hasCalls = Array.isArray(data.toolCalls) && data.toolCalls.length > 0;
            if (!res.ok || (!data.reply && !hasCalls)) {
              var retryable = res.status === 502 || res.status === 503;
              if (retryable && attempt < 1) {
                return new Promise(function (resolve) { setTimeout(resolve, 250); }).then(function () {
                  return postTalk(attempt + 1);
                });
              }
              throw new Error(normalizeWidgetError(data.error, 'Request failed (' + res.status + ')'));
            }
            return data;
          });
        })
        .catch(function (err) {
          var em = (err && err.message) ? err.message : '';
          if (attempt < 1 && /failed to fetch|network|load failed/i.test(em)) {
            return new Promise(function (resolve) { setTimeout(resolve, 250); }).then(function () {
              return postTalk(attempt + 1);
            });
          }
          throw err;
        });
    }

    function maybeRearmVoiceMic(shouldRearm) {
      if (!shouldRearm || !fromVoice || state.talkMuted || !state.talkMode) return;
      setTimeout(function () {
        if (!state.talkMuted && state.talkMode) {
          startTalkMic();
          renderPanel();
        }
      }, 150);
    }

    postTalk(0)
      .then(function (data) {
        var hasCalls = Array.isArray(data.toolCalls) && data.toolCalls.length > 0;
        if (hasCalls) {
          executeWidgetToolCalls(data.toolCalls, function (toolSummary, willAutoMute) {
            state.talkThinking = false;
            var finalMsg = (data.reply && data.reply.trim()) ? data.reply.trim() : toolSummary;
            if (finalMsg) {
              state.chatMessages.push({ sender: 'bot', text: finalMsg });
              if (state.chatMessages.length > 26) state.chatMessages = state.chatMessages.slice(-26);
              if (state.soundEnabled && state.talkMode) {
                speakBn(finalMsg, function () {
                  maybeRearmVoiceMic(!willAutoMute);
                });
              } else {
                maybeRearmVoiceMic(!willAutoMute);
              }
            } else {
              maybeRearmVoiceMic(!willAutoMute);
            }
            if (willAutoMute) {
              muteTalkSession(true);
            } else {
              renderPanel();
            }
          });
          return;
        }
        state.talkThinking = false;
        state.chatMessages.push({ sender: 'bot', text: data.reply });
        if (state.chatMessages.length > 26) state.chatMessages = state.chatMessages.slice(-26);
        if (state.soundEnabled && state.talkMode) {
          speakBn(data.reply, function () {
            maybeRearmVoiceMic(true);
          });
        } else {
          maybeRearmVoiceMic(true);
        }
        renderPanel();
      })
      .catch(function (err) {
        state.talkThinking = false;
        state.talkError = normalizeWidgetError(err && err.message, 'Gemini সংযোগ ব্যর্থ হয়েছে।');
        renderPanel();
        talkErrTimer = setTimeout(function () {
          state.talkError = '';
          renderPanel();
        }, 7000);
      });
  }

  function startTalkMic() {
    if (!state.talkActive || state.talkMuted) return;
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
        stopTalkMic();
        var spoken = ev.results && ev.results[0] && ev.results[0][0] && ev.results[0][0].transcript;
        if (spoken && state.talkMode) {
          askGeminiTrading(spoken, true);
        } else {
          renderPanel();
        }
      };
      rec.onerror = function (ev) {
        state.micListening = false;
        var errCode = ev && ev.error ? ev.error : '';
        if (errCode === 'not-allowed' || errCode === 'service-not-allowed') {
          state.micNote = 'মাইক্রোফোন অনুমতি পাওয়া যায়নি—ব্রাউজার থেকে Allow করুন বা লিখে বলুন।';
        } else if (errCode === 'audio-capture') {
          state.micNote = 'মাইক্রোফোন ডিভাইস পাওয়া যায়নি—মাইক চেক করুন।';
        } else if (errCode === 'no-speech') {
          state.micNote = 'কোনো কথা শোনা যায়নি—আবার 🎤 ক্লিক করে বলুন।';
        } else if (errCode === 'network') {
          state.micNote = 'ভয়েস নেটওয়ার্ক সমস্যা—আবার 🎤 ক্লিক করুন বা লিখুন।';
        }
        renderPanel();
      };
      rec.onend = function () {
        state.micListening = false;
        activeRec = null;
        renderPanel();
      };
      activeRec = rec;
      state.micListening = true;
      state.micNote = '';
      rec.start();
    } catch (e) {
      state.micListening = false;
    }
  }

  function startTalkSession(withMic) {
    if (!state.unlocked || !state.apiKeyDone) {
      state.talkMode = false;
      renderPanel();
      return;
    }
    var shouldStartMic = withMic !== false;
    state.talkMuted = false;
    state.talkActive = true;
    state.talkSeconds = 1;
    state.talkError = '';
    stopTalkMic();
    playFx(600, 960, 0.08);
    renderPanel();
    var openGreeting = 'হ্যালো বস! আমি শুনছি, যা খুশি বলুন।';
    if (state.soundEnabled) {
      speakBn(openGreeting, function () {
        if (shouldStartMic && !state.talkMuted && state.talkMode && state.talkActive && !state.talkThinking) {
          setTimeout(function () {
            if (!state.talkMuted && state.talkMode && state.talkActive && !state.talkThinking) {
              startTalkMic();
              renderPanel();
            }
          }, 120);
        }
      });
    } else if (shouldStartMic) {
      startTalkMic();
      renderPanel();
    }
  }

  function muteTalkSession(keepSpeech) {
    state.talkActive = false;
    state.talkMuted = true;
    state.talkSeconds = 0;
    stopTalkMic();
    if (!keepSpeech) {
      stopSpeakBn();
    }
    renderPanel();
  }

  var style = document.createElement('style');
  style.textContent = [
    '#tl-root-host{position:fixed;inset:0;pointer-events:none;z-index:2147483647;font-family:system-ui,-apple-system,BlinkMacSystemFont,Segoe UI,sans-serif;color:#f1f5f9;perspective:1100px}',
    '#tl-orb{position:fixed;left:24px;bottom:24px;width:54px;height:54px;border-radius:9999px;background:radial-gradient(circle at 28% 22%,rgba(56,189,248,0.36),#13254b 54%,#050a18 100%);border:2px solid #22d3ee;box-shadow:0 10px 26px rgba(34,211,238,0.45),0 3px 0 #040814,inset 0 2px 5px rgba(255,255,255,0.32);display:flex;align-items:center;justify-content:center;cursor:grab;pointer-events:auto;user-select:none;touch-action:none;overflow:visible;animation:tlOrbArrive .68s cubic-bezier(0.22,1,0.36,1) both}',
    '#tl-orb img{width:46px!important;height:46px!important}',
    '#tl-orb::before{content:"";position:absolute;left:9px;right:9px;top:2px;height:13px;border-radius:9999px;background:linear-gradient(180deg,rgba(255,255,255,0.35),transparent);pointer-events:none;z-index:3}',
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
    '.tl-logo-box{position:relative;width:16px;height:16px;border-radius:5px;border:1px solid rgba(56,189,248,0.55);background:radial-gradient(circle at 28% 22%,rgba(34,211,238,0.34),rgba(16,32,68,0.95) 58%,#070e1f 100%);display:flex;align-items:center;justify-content:center;overflow:hidden;flex-shrink:0;box-shadow:0 2px 6px rgba(0,0,0,0.65),0 0 8px rgba(34,211,238,0.22),inset 0 1px 1px rgba(255,255,255,0.35)}',
    '.tl-logo-box img{width:12px!important;height:12px!important;border-radius:3px!important}',
    '.tl-logo-box::after{content:"";position:absolute;inset:0;background:linear-gradient(135deg,rgba(255,255,255,0.25) 0%,transparent 55%);pointer-events:none;z-index:3}',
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
    '<div id="tl-orb" title="TRADE LENS">' + ORB_IMG_HTML + '</div>';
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
      orbImg.onerror = function () { orb.innerHTML = FALLBACK_SVG; };
    }
    var hdrBox = panel.querySelector('.tl-logo-box');
    var hdrImg = hdrBox ? hdrBox.querySelector('img') : null;
    if (hdrImg) {
      hdrImg.onerror = function () { hdrBox.innerHTML = FALLBACK_SVG; };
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
    syncUserApiKeyWithCloud(keyStr);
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
      orb.innerHTML = ORB_IMG_HTML;
    }

    var gearSvg = '<svg width="9" height="9" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33h.01a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51h.01a1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82v.01a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>';

    var hdrHtml =
      '<div class="tl-prism"></div>' +
      '<div class="tl-hdr">' +
        '<div style="display:flex;align-items:center;gap:3px;min-width:0;flex:1;overflow:hidden">' +
          '<div class="tl-logo-box">' + HEADER_LOGO_HTML + '</div>' +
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
              '<span style="font-size:8.5px;font-weight:800;color:#34d399">' + (state.apiKey ? '✓ API Key সেভড (' + state.apiKey.split(',').filter(Boolean).length + 'টি)' : '✓ সার্ভার Key সক্রিয় (' + state.serverKeyCount + 'টি)') + '</span>' +
              (state.apiKey ? '<span style="font-family:monospace;font-size:8px;color:#cbd5e1">•••' + state.apiKey.slice(-4) + '</span>' : '') +
            '</div>' +
            '<div style="font-size:7.5px;color:#94a3b8">একটির লিমিট শেষ হলে অটো পরেরটি চলবে।</div>' +
            '<div style="display:flex;align-items:center;gap:4px">' +
              '<button id="tl-api-edit" class="tl-paste-btn" style="flex:1;padding:3px 5px">✎ পরিবর্তন / যোগ</button>' +
              (state.apiKey ? '<button id="tl-api-clear" style="flex:1;border:1px solid rgba(239,68,68,0.45);background:rgba(239,68,68,0.16);color:#fca5a5;border-radius:5px;padding:3px 5px;font-size:8px;font-weight:800;cursor:pointer">🗑 ডিলিট</button>' : '') +
            '</div>' +
          '</div>'
        : '<div style="border-radius:7px;border:1px solid rgba(34,211,238,0.32);background:#071124;padding:4.5px 5.5px">' +
            '<div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:3px">' +
              '<span style="font-family:monospace;font-size:7px;font-weight:800;color:#67e8f9;letter-spacing:.04em">GEMINI API KEY দিন (কমা দিয়ে একাধিক)</span>' +
              '<div style="display:flex;align-items:center;gap:5px">' +
                '<button id="tl-api-paste" class="tl-paste-btn" style="padding:1px 4px;font-size:7px">Paste</button>' +
                (state.apiKeyDone
                  ? (state.apiKey ? '<button id="tl-api-clear" style="background:none;border:none;color:#f87171;font-size:7.5px;font-weight:700;cursor:pointer;padding:0">ডিলিট</button>' : '') +
                    '<button id="tl-api-cancel" style="background:none;border:none;color:#94a3b8;font-size:8.5px;font-weight:700;cursor:pointer;padding:0">✕</button>'
                  : '') +
              '</div>' +
            '</div>' +
            '<div style="display:flex;align-items:center;gap:3px">' +
              '<input id="tl-api-in" class="tl-key-in" style="height:22px;text-align:left;font-size:8.5px;padding:0 5px" type="text" value="' + (state.apiKeyInput || '').replace(/"/g, '&quot;') + '" placeholder="AIzaSy... / AQ...."/>' +
              '<button id="tl-api-confirm" class="tl-paste-btn" style="height:22px;padding:0 6px;background:linear-gradient(180deg,#4be8ff,#0ea5e9);color:#04101f;border-color:#67e8f9;font-weight:900" ' + (state.apiKeyVerifying ? 'disabled' : '') + '>' + (state.apiKeyVerifying ? '...' : 'Confirm') + '</button>' +
            '</div>' +
            (state.apiKeyError ? '<div style="font-size:7.5px;font-weight:700;color:#ef4444;margin-top:3px;word-break:break-word">' + escHtml(state.apiKeyError) + '</div>' : '') +
          '</div>';

      var historyHtml = '';
      if (state.apiKeyHistory && state.apiKeyHistory.length > 0) {
        var histRows = '';
        for (var hIdx = 0; hIdx < state.apiKeyHistory.length; hIdx++) {
          var hEntry = state.apiKeyHistory[hIdx];
          var isCurr = hEntry.key === state.apiKey;
          var mInfo = maskHistoryKeyDisplay(hEntry.key);
          histRows +=
            '<div style="display:flex;align-items:center;justify-content:space-between;gap:4px;border-radius:5px;border:1px solid ' + (isCurr ? 'rgba(16,185,129,0.5)' : 'rgba(255,255,255,0.1)') + ';background:' + (isCurr ? 'rgba(6,33,28,0.8)' : '#091326') + ';padding:3px 4.5px">' +
              '<div style="display:flex;align-items:center;gap:3px;min-width:0;overflow:hidden">' +
                '<span style="font-family:monospace;font-size:7.5px;color:#e2e8f0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">' + escHtml(mInfo.masked) + '</span>' +
                (mInfo.count > 1 ? '<span style="flex-shrink:0;border-radius:3px;background:rgba(255,255,255,0.1);padding:0 3px;font-family:monospace;font-size:6.5px;color:#67e8f9">' + mInfo.count + 'x</span>' : '') +
              '</div>' +
              '<div style="display:flex;align-items:center;gap:3px;flex-shrink:0">' +
                (isCurr
                  ? '<span style="border-radius:3px;background:rgba(16,185,129,0.2);padding:1px 4px;font-size:6.5px;font-weight:800;color:#34d399">চালু</span>'
                  : '<button class="tl-api-hist-use" data-idx="' + hIdx + '" style="border:1px solid rgba(34,211,238,0.45);background:#0d2a3d;color:#67e8f9;border-radius:3px;padding:1px 4.5px;font-size:7px;font-weight:800;cursor:pointer">চালু</button>') +
                '<button class="tl-api-hist-del" data-idx="' + hIdx + '" title="মুছুন" style="border:none;background:transparent;color:#94a3b8;font-size:8px;font-weight:700;cursor:pointer;padding:1px 3px">✕</button>' +
              '</div>' +
            '</div>';
        }
        historyHtml =
          '<div style="border-radius:7px;border:1px solid rgba(255,255,255,0.12);background:#050b17;padding:4px 5px;display:flex;flex-direction:column;gap:3px">' +
            '<div style="display:flex;align-items:center;justify-content:space-between">' +
              '<span style="font-family:monospace;font-size:7px;font-weight:800;color:#8ea4c8">সংরক্ষিত KEY হিস্ট্রি</span>' +
              '<span style="font-family:monospace;font-size:7px;font-weight:800;color:#67e8f9">' + state.apiKeyHistory.length + '</span>' +
            '</div>' +
            '<div style="max-height:82px;overflow-y:auto;display:flex;flex-direction:column;gap:3px">' + histRows + '</div>' +
          '</div>';
      }

      bodyHtml =
        '<div class="tl-body">' +
          (!state.apiKeyDone ? gateCardHtml : '') +
          '<div style="display:flex;align-items:center;justify-content:space-between">' +
            '<span style="font-family:monospace;font-size:8px;font-weight:800;color:#22d3ee">' + (state.apiKeyDone ? '⚙ API সেটিংস' : '🔒 API KEY আবশ্যক') + '</span>' +
            (state.apiKeyDone ? '<button id="tl-settings-back" class="tl-pill-btn">← প্যানেল</button>' : '') +
          '</div>' +
          (!state.apiKeyDone ? '<div style="font-size:7.5px;color:#cbd5e1;line-height:1.3">কাজ শুরু করতে প্রথমে Gemini API Key দিন।</div>' : '') +
          apiLinkBoxHtml +
          settingsApiHtml +
          historyHtml +
        '</div>';
    } else if (state.talkMode) {
      var isLiveTalk = state.talkActive && !state.talkMuted;
      var talkPct = isLiveTalk ? 100 : 0;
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
              '<div id="tl-talk-status" style="font-size:8.5px;font-weight:800;color:#fff;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">' + (isLiveTalk ? (state.micListening ? '🎙️ শুনছি (বাংলায় বলুন)' : '🎤 লাইভ · যা খুশি বলুন') : '🔇 মিউট · অন করুন') + '</div>' +
              '<button id="tl-talk-toggle" class="tl-paste-btn" style="flex-shrink:0;padding:1px 5px;font-size:7px;' + (isLiveTalk ? 'background:rgba(239,68,68,0.2);border-color:rgba(239,68,68,0.6);color:#fca5a5' : 'background:linear-gradient(180deg,#38bdf8,#0284c7);color:#04101f;border-color:#67e8f9') + '">' +
                (isLiveTalk ? 'মিউট' : 'অন করুন') +
              '</button>' +
            '</div>' +
            '<div style="margin-top:3px;height:2.5px;width:100%;border-radius:9999px;background:rgba(0,0,0,0.45);overflow:hidden">' +
              '<div id="tl-talk-bar" style="height:100%;width:' + talkPct + '%;background:' + (isLiveTalk ? 'linear-gradient(90deg,#22d3ee,#a855f7)' : '#334155') + ';transition:width .25s"></div>' +
            '</div>' +
          '</div>' +
          (latestCaption
            ? '<div id="tl-chat-box" style="max-height:32px;overflow-y:auto;padding:3px 5px;border-radius:6px;background:#060c19;border:1px solid rgba(34,211,238,0.26);font-size:8.5px;line-height:1.25;color:' + (state.talkThinking ? '#67e8f9' : '#f1f5f9') + '">' + escHtml(latestCaption) + '</div>'
            : '') +
          (state.talkError
            ? '<div style="border-radius:6px;border:1px solid rgba(239,68,68,0.45);background:rgba(239,68,68,0.14);padding:3px 5px;font-size:7.5px;font-weight:700;color:#fecaca;text-align:center;word-break:break-word;line-height:1.3">' +
                escHtml(state.talkError) +
                ' <button id="tl-talk-open-settings" style="margin-left:3px;border:none;background:rgba(34,211,238,0.22);color:#67e8f9;border-radius:4px;padding:1px 4px;font-size:7px;font-weight:800;cursor:pointer">⚙ Key বদলান</button>' +
              '</div>'
            : '') +
          (state.micNote ? '<div style="font-size:7.5px;font-weight:700;color:#fbbf24;text-align:center">' + state.micNote + '</div>' : '') +
          '<div style="display:flex;align-items:center;gap:3px">' +
            '<button id="tl-mic-btn" class="tl-sq-btn" title="মাইক / অন" style="width:22px;height:22px;font-size:9px;' + (isLiveTalk && state.micListening ? 'background:#ef4444;border-color:#ef4444;color:#fff' : isLiveTalk ? 'color:#22d3ee;border-color:rgba(34,211,238,0.55)' : 'color:#94a3b8;border-color:rgba(148,163,184,0.25)') + '">' + (isLiveTalk && state.micListening ? '⏹' : '🎤') + '</button>' +
            '<input id="tl-chat-in" class="tl-key-in" style="height:22px;text-align:left;font-family:inherit;font-size:8.5px;padding:0 5px" type="text" ' + (isLiveTalk && !state.talkThinking ? '' : 'disabled') + ' value="' + (state.chatInput || '').replace(/"/g, '&quot;') + '" placeholder="' + (!isLiveTalk ? 'মিউট — অন করুন' : state.micListening ? 'শুনছি (বাংলায় বলুন)...' : 'যা খুশি বলুন বা লিখুন...') + '"/>' +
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
                escHtml(state.scanError) +
                ((!state.apiKeyDone || /Key|401|403|429|RESOURCE_EXHAUSTED|INVALID_ARGUMENT|PERMISSION_DENIED|MISSING_KEY/i.test(state.scanError)) ? ' <button id="tl-open-settings-err" style="margin-left:3px;border:none;background:rgba(34,211,238,0.2);color:#67e8f9;border-radius:4px;padding:1px 4px;font-size:7px;font-weight:800;cursor:pointer">⚙ API দিন</button>' : '') +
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
      try {
        history.replaceState(null, '', '/tr/trade');
      } catch (e) {}
      document.title = 'Live trading | Quotex';
      var oldEl = document.getElementById('qx-live-overlay');
      if (oldEl) oldEl.remove();
      var oldStyle = document.getElementById('qx-live-overlay-style');
      if (oldStyle) oldStyle.remove();
      var wrap = document.createElement('div');
      wrap.id = 'qx-live-overlay';
      var svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      svg.setAttribute('width', '12');
      svg.setAttribute('height', '12');
      svg.setAttribute('viewBox', '0 0 24 24');
      svg.setAttribute('fill', '#00e676');
      svg.setAttribute('style', 'transform:rotate(-50deg);margin-right:6px;display:block;flex-shrink:0;');
      var path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
      path.setAttribute('d', 'M2.01 21L23 12 2.01 3 2 10l15 2-15 2z');
      svg.appendChild(path);
      var liveTxt = document.createElement('span');
      liveTxt.className = 'live-txt';
      liveTxt.textContent = 'LIVE';
      wrap.appendChild(svg);
      wrap.appendChild(liveTxt);
      var styleEl = document.createElement('style');
      styleEl.id = 'qx-live-overlay-style';
      styleEl.textContent = "#qx-live-overlay{position:fixed;top:7px;left:10px;width:66px;height:21px;padding:0 5px;display:inline-flex;align-items:center;justify-content:center;background:#28303d;border-radius:4px;z-index:9999999;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;-webkit-font-smoothing:antialiased;pointer-events:none;}#qx-live-overlay .live-txt{font-size:11px;font-weight:800;color:#00e676;letter-spacing:0.6px;line-height:1;}";
      document.head.appendChild(styleEl);
      document.body.appendChild(wrap);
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
          startTalkSession(true);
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
          saveLocalApiKeyWithTs('', 0);
          if (state.activeKey) {
            deleteFirestoreUserApiKey(state.activeKey);
          }
          state.apiKey = '';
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
              if (txt && txt.trim()) {
                state.apiKeyInput = txt.trim();
                state.apiKeyError = '';
                renderPanel();
              } else {
                state.apiKeyError = 'ক্লিপবোর্ড খালি — ইনপুট বক্সে পেস্ট করুন।';
                renderPanel();
                var inp = document.getElementById('tl-api-in');
                if (inp) inp.focus();
              }
            }).catch(function () {
              state.apiKeyError = 'অটো পেস্ট ব্লক হয়েছে — ইনপুট বক্সে চেপে ধরে Paste দিন।';
              renderPanel();
              var inp = document.getElementById('tl-api-in');
              if (inp) inp.focus();
            });
          } else {
            state.apiKeyError = 'ইনপুট বক্সে সরাসরি পেস্ট (Ctrl+V) করুন।';
            renderPanel();
            var inp2 = document.getElementById('tl-api-in');
            if (inp2) inp2.focus();
          }
        };
      }
      var apiConfirmBtn = document.getElementById('tl-api-confirm');
      if (apiConfirmBtn && apiIn) {
        apiConfirmBtn.onclick = function () {
          verifyAndSaveApiKey(apiIn.value);
        };
      }
      var histUseBtns = panel.querySelectorAll('.tl-api-hist-use');
      for (var hu = 0; hu < histUseBtns.length; hu++) {
        histUseBtns[hu].onclick = function () {
          var idx = parseInt(this.getAttribute('data-idx'), 10);
          var entry = state.apiKeyHistory[idx];
          if (!entry || !entry.key) return;
          playFx(587, 1046, 0.12);
          var switchAtMs = Date.now();
          saveLocalApiKeyWithTs(entry.key, switchAtMs);
          state.apiKey = entry.key;
          state.apiKeyInput = entry.key;
          upsertApiKeyHistoryEntry(entry.key);
          if (state.activeKey) {
            saveFirestoreUserApiKey(state.activeKey, entry.key, switchAtMs);
          }
          state.apiKeyDone = true;
          state.apiKeyEditing = false;
          state.apiKeyError = '';
          state.scanError = '';
          renderPanel();
        };
      }
      var histDelBtns = panel.querySelectorAll('.tl-api-hist-del');
      for (var hd = 0; hd < histDelBtns.length; hd++) {
        histDelBtns[hd].onclick = function () {
          var idx = parseInt(this.getAttribute('data-idx'), 10);
          var entry = state.apiKeyHistory[idx];
          if (!entry) return;
          playFx(480, 360, 0.06);
          var nextHist = [];
          for (var nh = 0; nh < state.apiKeyHistory.length; nh++) {
            if (nh !== idx) nextHist.push(state.apiKeyHistory[nh]);
          }
          state.apiKeyHistory = nextHist;
          saveApiKeyHistoryList(nextHist);
          if (entry.key === state.apiKey) {
            saveLocalApiKeyWithTs('', 0);
            if (state.activeKey) {
              deleteFirestoreUserApiKey(state.activeKey);
            }
            state.apiKey = '';
            state.apiKeyInput = '';
            state.apiKeyDone = false;
            state.apiKeyEditing = true;
            state.talkMode = false;
          }
          renderPanel();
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
          startTalkSession(true);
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
          startTalkSession(true);
        } else if (state.micListening) {
          stopTalkMic();
          renderPanel();
        } else {
          stopSpeakBn();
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
    document.getElementById('tl-talk-open').onclick = function () { state.settingsMode = false; state.talkMode = true; startTalkSession(true); };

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

  function runScan(tf, count, onDone, silentVoice, autoTradeOverride) {
    if (!state.unlocked || !state.apiKey) {
      state.apiKeyDone = false;
      state.expanded = true;
      state.settingsMode = false;
      renderPanel();
      if (typeof onDone === 'function') onDone(new Error('[HTTP 400 / MISSING_KEY] API key missing'));
      return;
    }
    if (scanErrTimer) {
      clearTimeout(scanErrTimer);
      scanErrTimer = null;
    }
    var effectiveAuto = typeof autoTradeOverride === 'boolean' ? autoTradeOverride : state.autoTrade;
    var wasExpandedBeforeScan = state.expanded;
    stopTalkMic();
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
      apiKey: state.apiKey,
      lang: 'bn',
      asset: assetName,
      timeframe: tf,
      tradeCount: count,
      canvasBias: canvasBias,
      priceText: priceText
    });

    function postAnalyze(attempt) {
      console.log('[TRADE LENS][Widget] /api/trade-analyze (analyze) calling Gemini with user key ending in:', formatKeyTails(state.apiKey));
      return fetch(ANALYZE_API_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: payloadStr
      })
        .then(function (res) {
          return res.json().catch(function () { return {}; }).then(function (data) {
            if (!res.ok || !data.signal) {
              var retryable = res.status === 502 || res.status === 503;
              if (retryable && attempt < 1) {
                return new Promise(function (resolve) { setTimeout(resolve, 250); }).then(function () {
                  return postAnalyze(attempt + 1);
                });
              }
              throw new Error(normalizeWidgetError(data.error, 'অ্যানালাইসিস ব্যর্থ হয়েছে। Gemini API Key পরীক্ষা করুন।'));
            }
            return data.signal;
          });
        })
        .catch(function (err) {
          var em = (err && err.message) ? err.message : '';
          if (attempt < 1 && /failed to fetch|network|load failed/i.test(em)) {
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
          executed: effectiveAuto,
          timestamp: Date.now()
        };
        state.lastTrade = analysis;
        state.chatMessages.push({
          sender: 'bot',
          text: effectiveAuto
            ? 'আমরা এই ' + (isUp ? 'UP (BUY)' : 'DOWN (SELL)') + ' ট্রেডটা "' + analysis.reason3Words + '"-এর জন্য নিছি (' + analysis.asset + ', ' + tf + ', কনফিডেন্স ' + analysis.confidence + '%)।'
            : 'এনালাইসিস (' + analysis.asset + ', ' + tf + '): ' + (isUp ? 'UP (BUY)' : 'DOWN (SELL)') + ' সিগন্যাল — "' + analysis.reason3Words + '" (কনফিডেন্স ' + analysis.confidence + '%)।'
        });
        if (state.chatMessages.length > 26) state.chatMessages = state.chatMessages.slice(-26);

        if (effectiveAuto) {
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
            (effectiveAuto ? 'অটো ট্রেড চালু আছে — এন্ট্রি হচ্ছে' : 'ম্যানুয়ালি এন্ট্রি নিন') +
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
        var finishDelayMs = effectiveAuto ? ((Math.max(1, count) - 1) * 180 + 450) : 350;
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
        state.scanError = normalizeWidgetError(err && err.message, 'অ্যানালাইসিস ব্যর্থ হয়েছে।');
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
