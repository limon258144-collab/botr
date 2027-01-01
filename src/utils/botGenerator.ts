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
    : [];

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
    if (typeof window.__TRADE_LENS_SYNC__ === 'function') window.__TRADE_LENS_SYNC__();
    if (typeof window.__TRADE_LENS_OPEN__ === 'function') window.__TRADE_LENS_OPEN__();
    return;
  }
  window.__TRADE_LENS_LOADED__ = true;

  var FB_PROJECT_ID = '${FIREBASE_PUBLIC_CONFIG.projectId}';
  var FB_DATABASE_ID = '${FIREBASE_PUBLIC_CONFIG.databaseId}';
  var FB_API_KEY = '${FIREBASE_PUBLIC_CONFIG.apiKey}';
  var PASSKEYS = ${serializedKeys};
  var SESSION_KEY = 'tradelens_injected_session_v1';
  var CURRENT_PASSKEY_EPOCH = 2;
  var PASSKEY_RESET_CUTOFF_MS = 1797351450000;
  var DEVICE_ID_KEY = 'tradelens_device_id_v1';
  var USED_KEYS_KEY = 'tradelens_used_keys_v1';
  var API_KEY_STORAGE = 'tradelens_gemini_api_key_v1';
  var API_KEY_UPDATED_AT_STORAGE = 'tradelens_gemini_api_key_updated_at_v1';
  var API_KEY_CLEARED_AT_STORAGE = 'tradelens_gemini_api_key_cleared_at_v1';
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
    cloudBacked: false,
    expanded: false,
    talkMode: false,
    settingsMode: false,
    verifying: false,
    timeframe: '5s',
    tradeCount: 1,
    tradeAmount: 10,
    autoTrade: true,
    soundEnabled: true,
    stdPinOpen: false,
    stdPinInput: '',
    stdPinError: '',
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
    liveStatus: 'idle',
    liveSpeaking: false,
    screenSharing: false,
    screenError: '',
    talkActive: false,
    talkMuted: true,
    talkSeconds: 0,
    talkThinking: false,
    talkError: '',
    chatMessages: [
      {
        sender: 'bot',
        text: 'হ্যালো বস! আমি ট্রেড লেন্স বট। ট্রেডিং, মার্কেট চার্ট বা যেকোনো কথা মন খুলে বাংলায় বলুন—প্রতিটা কথার উত্তর পাবেন। মার্কেট এনালাইজ করতে বললে সিগন্যাল জানাবো, আর ট্রেড নেওয়ার কমান্ড দিলেও আপনি নিজে মিউট না করা পর্যন্ত ভয়েস চালু থাকবে।'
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
  function playJetIntroSound() {
    if (!state.soundEnabled) return false;
    try {
      var ctx = getAudioCtx();
      if (!ctx) return false;
      var t0 = ctx.currentTime + 0.02;

      // 1) Procedural filtered jet descent whoosh
      var nDur = 2.35;
      var nLen = Math.floor(ctx.sampleRate * nDur);
      var nBuf = ctx.createBuffer(1, nLen, ctx.sampleRate);
      var nData = nBuf.getChannelData(0);
      var lastOut = 0;
      for (var ni = 0; ni < nLen; ni++) {
        var white = Math.random() * 2 - 1;
        lastOut = (lastOut + 0.08 * white) / 1.08;
        nData[ni] = lastOut * 2.8 + white * 0.25;
      }
      var noise = ctx.createBufferSource();
      noise.buffer = nBuf;
      var bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.Q.setValueAtTime(1.15, t0);
      bp.frequency.setValueAtTime(1950, t0);
      bp.frequency.exponentialRampToValueAtTime(520, t0 + 1.55);
      bp.frequency.exponentialRampToValueAtTime(170, t0 + 2.28);
      var nGain = ctx.createGain();
      nGain.gain.setValueAtTime(0.001, t0);
      nGain.gain.linearRampToValueAtTime(0.11, t0 + 0.35);
      nGain.gain.linearRampToValueAtTime(0.18, t0 + 1.75);
      nGain.gain.exponentialRampToValueAtTime(0.001, t0 + nDur);
      noise.connect(bp);
      bp.connect(nGain);
      nGain.connect(ctx.destination);
      noise.start(t0);
      noise.stop(t0 + nDur + 0.02);

      // 2) Subtle deep turbine sweep
      var sub = ctx.createOscillator();
      var subLp = ctx.createBiquadFilter();
      var subG = ctx.createGain();
      sub.type = 'sawtooth';
      sub.frequency.setValueAtTime(118, t0);
      sub.frequency.exponentialRampToValueAtTime(46, t0 + 2.18);
      subLp.type = 'lowpass';
      subLp.frequency.setValueAtTime(240, t0);
      subG.gain.setValueAtTime(0.001, t0);
      subG.gain.linearRampToValueAtTime(0.055, t0 + 0.45);
      subG.gain.linearRampToValueAtTime(0.075, t0 + 1.9);
      subG.gain.exponentialRampToValueAtTime(0.001, t0 + 2.26);
      sub.connect(subLp);
      subLp.connect(subG);
      subG.connect(ctx.destination);
      sub.start(t0);
      sub.stop(t0 + 2.3);

      // 3) Impact bass lock-in thump
      var ti = t0 + 2.18;
      var boom = ctx.createOscillator();
      var boomG = ctx.createGain();
      boom.type = 'sine';
      boom.frequency.setValueAtTime(155, ti);
      boom.frequency.exponentialRampToValueAtTime(38, ti + 0.36);
      boomG.gain.setValueAtTime(0.001, ti);
      boomG.gain.linearRampToValueAtTime(0.24, ti + 0.015);
      boomG.gain.exponentialRampToValueAtTime(0.001, ti + 0.42);
      boom.connect(boomG);
      boomG.connect(ctx.destination);
      boom.start(ti);
      boom.stop(ti + 0.45);

      // 4) Sleek crystalline cyber-activation chord
      playToneAt(ctx, 523.25, 523.25, 0.38, 'sine', 0.075, 2.22);
      playToneAt(ctx, 783.99, 783.99, 0.42, 'triangle', 0.06, 2.29);
      playToneAt(ctx, 1046.5, 1046.5, 0.52, 'sine', 0.07, 2.36);
      playToneAt(ctx, 1567.98, 1567.98, 0.65, 'sine', 0.045, 2.45);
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
    var full = payload + '|TRADELENS_2026_VAULT_992';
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
    var entry = used[docId] || used[(rawKey || '').trim().toUpperCase()];
    if (!entry) return false;
    if (!entry.deviceId || entry.deviceId === MY_DEVICE_ID) return false;
    return true;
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
  function unmarkKeyUsedLocally(rawKey) {
    var docId = normalizePasskeyId(rawKey);
    if (!docId) return;
    try {
      var used = loadUsedKeys();
      delete used[docId];
      delete used[(rawKey || '').trim().toUpperCase()];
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
          var deletedByAdmin = Boolean(f.deletedByAdmin && f.deletedByAdmin.booleanValue);
          var expRaw = f.expiresAtMs && (f.expiresAtMs.integerValue || f.expiresAtMs.doubleValue);
          var expiresAt = expRaw ? Number(expRaw) : 0;
          if (!expiresAt) return { status: 'NOT_FOUND' };
          var tsIso =
            (f.updatedAt && f.updatedAt.timestampValue) ||
            (f.createdAt && f.createdAt.timestampValue) ||
            (doc && (doc.updateTime || doc.createTime)) ||
            '';
          var cloudUpdatedAtMs = tsIso ? Date.parse(tsIso) : 0;
          if (cloudUpdatedAtMs > 0 && cloudUpdatedAtMs < PASSKEY_RESET_CUTOFF_MS) {
            deletedByAdmin = true;
            revoked = true;
          }
          return {
            status: 'FOUND',
            record: { key: keyStr, expiresAt: expiresAt, revoked: revoked, deletedByAdmin: deletedByAdmin }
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
        if (res.status === 404) return { notFound: true, apiKey: '', updatedAtMs: 0, clearedByAdmin: false };
        if (!res.ok) return null;
        return res.json().then(function (doc) {
          var f = (doc && doc.fields) || {};
          var apiKey = (f.apiKey && f.apiKey.stringValue) ? f.apiKey.stringValue.trim() : '';
          var clearedByAdmin = Boolean(f.clearedByAdmin && f.clearedByAdmin.booleanValue);
          if (!clearedByAdmin && (!apiKey || apiKey.length < 16)) return null;
          var updRaw = f.updatedAtMs && (f.updatedAtMs.integerValue || f.updatedAtMs.doubleValue);
          var updatedAtMs = updRaw ? Number(updRaw) : 0;
          return { notFound: false, apiKey: apiKey, updatedAtMs: updatedAtMs, clearedByAdmin: clearedByAdmin };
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
              clearedByAdmin: { booleanValue: false },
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
      try {
        var usedAll = loadUsedKeys();
        var usedChanged = false;
        for (var uk in usedAll) {
          if (Object.prototype.hasOwnProperty.call(usedAll, uk)) {
            var uEntry = usedAll[uk];
            if (!uEntry || !uEntry.usedAt || Number(uEntry.usedAt) < PASSKEY_RESET_CUTOFF_MS) {
              delete usedAll[uk];
              usedChanged = true;
            }
          }
        }
        if (usedChanged) {
          localStorage.setItem(USED_KEYS_KEY, JSON.stringify(usedAll));
        }
      } catch (ue) {}

      var raw = localStorage.getItem(SESSION_KEY);
      if (!raw) {
        state.unlocked = false;
        state.activeKey = null;
        state.expiresAt = 0;
        state.cloudBacked = false;
        return;
      }
      var parsed = JSON.parse(raw);
      if (
        !parsed ||
        !parsed.key ||
        parsed.key === 'DIRECT-ACCESS' ||
        parsed.sessionVersion !== CURRENT_PASSKEY_EPOCH ||
        typeof parsed.expiresAt !== 'number' ||
        Date.now() >= parsed.expiresAt ||
        (parsed.deviceId && parsed.deviceId !== MY_DEVICE_ID) ||
        isKeyUsedLocally(parsed.key)
      ) {
        localStorage.removeItem(SESSION_KEY);
        if (parsed && parsed.key && parsed.key !== 'DIRECT-ACCESS') {
          clearScopedApiStorage(parsed.key, 0);
          unmarkKeyUsedLocally(parsed.key);
          if (parsed.sessionVersion !== CURRENT_PASSKEY_EPOCH) {
            state.errorMsg = 'পূর্বের সকল অ্যাকাউন্ট রিমুভ করা হয়েছে। বট ব্যবহার করতে নতুন পাস কী দিন।';
          }
        } else {
          clearLegacyGlobalApiSlots();
        }
        state.unlocked = false;
        state.activeKey = null;
        state.expiresAt = 0;
        state.cloudBacked = false;
        return;
      }
      state.unlocked = true;
      state.activeKey = parsed.key;
      state.expiresAt = parsed.expiresAt;
      state.cloudBacked = Boolean(parsed.cloudBacked);
    } catch (e) {
      state.unlocked = false;
      state.activeKey = null;
      state.expiresAt = 0;
      state.cloudBacked = false;
    }
  }

  function isBtnVisible(el) {
    if (!el || typeof el.getBoundingClientRect !== 'function') return false;
    if (el.disabled || el.getAttribute('aria-disabled') === 'true') return false;
    var r = el.getBoundingClientRect();
    if (r.width < 26 || r.height < 20) return false;
    try {
      var st = window.getComputedStyle(el);
      if (st.display === 'none' || st.visibility === 'hidden' || st.opacity === '0' || st.pointerEvents === 'none') return false;
    } catch (e) {}
    return true;
  }

  function isBlockedTradeEl(el) {
    if (!el) return true;
    if (el.hasAttribute && el.hasAttribute('data-non-trade')) return true;
    if (el.closest('#tl-root-host, header, nav, [class*="header"], [class*="navbar"], [class*="navigation"], [class*="main-menu"], [class*="left-menu"], [class*="modal"], [class*="popup"]')) {
      return true;
    }
    var r = el.getBoundingClientRect();
    if (r.top < 52) return true;
    var inDealContainer = Boolean(el.closest('[class*="deal"], [class*="trading"], [class*="trade-"]'));
    if (!inDealContainer && r.left < 72 && r.width < 110 && r.top < window.innerHeight * 0.58) return true;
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

  function extractRgbColors(str) {
    var list = [];
    if (!str) return list;
    var re = /rgba?\\((\\d+),\\s*(\\d+),\\s*(\\d+)/g;
    var m;
    while ((m = re.exec(str)) !== null) {
      list.push([parseInt(m[1], 10), parseInt(m[2], 10), parseInt(m[3], 10)]);
    }
    return list;
  }

  function getElColorFlags(el) {
    var flags = { green: false, red: false };
    if (!el || typeof window.getComputedStyle !== 'function') return flags;
    try {
      var st = window.getComputedStyle(el);
      var colorSrc = (st.backgroundColor || '') + ' ' + (st.backgroundImage || '');
      var child = el.firstElementChild;
      if (child) {
        var cst = window.getComputedStyle(child);
        colorSrc += ' ' + (cst.backgroundColor || '') + ' ' + (cst.backgroundImage || '');
      }
      var colors = extractRgbColors(colorSrc);
      for (var ci = 0; ci < colors.length; ci++) {
        var cr = colors[ci][0];
        var cg = colors[ci][1];
        var cb = colors[ci][2];
        if (cg > cr + 18 && cg > cb + 8 && cg > 85) flags.green = true;
        if (cr > cg + 18 && cr > cb + 8 && cr > 100) flags.red = true;
      }
    } catch (e) {}
    return flags;
  }

  function findSafeTradeButton(direction) {
    var isUp = direction === 'UP';
    var buyRe = /(\\bup\\b|\\bbuy\\b|\\bcall\\b|\\bhigher\\b|call-btn|button--success|button-call|btn-call|up-btn|buy-btn|yukarı|yukari|yüksel|вверх|naik|arriba|sube|উপরে|বাই|আপ|হায়ার|কল)/i;
    var sellRe = /(\\bdown\\b|\\bsell\\b|\\bput\\b|\\blower\\b|put-btn|button--danger|button-put|btn-put|down-btn|sell-btn|aşağı|asagi|düş|вниз|turun|abajo|baja|নিচে|সেল|ডাউন|লোয়ার|পুট)/i;
    var exactBuyRe = /^(buy|call|up|higher|বাই|আপ|কল|উপরে)$/i;
    var exactSellRe = /^(sell|put|down|lower|সেল|ডাউন|পুট|নিচে)$/i;
    var targetRe = isUp ? buyRe : sellRe;
    var oppRe = isUp ? sellRe : buyRe;
    var exactTargetRe = isUp ? exactBuyRe : exactSellRe;
    var vw = window.innerWidth || 390;
    var vh = window.innerHeight || 844;

    function getCleanLabel(el) {
      return [
        el.innerText || '',
        el.textContent || '',
        el.getAttribute('aria-label') || '',
        el.getAttribute('title') || ''
      ].join(' ').replace(/\\s+/g, ' ').trim();
    }

    function getMetaText(el) {
      return [
        getCleanLabel(el),
        typeof el.className === 'string' ? el.className : '',
        el.getAttribute('data-testid') || '',
        el.getAttribute('data-action') || '',
        el.getAttribute('data-trade-action') || ''
      ].join(' ').replace(/\\s+/g, ' ').trim();
    }

    function resolveTargetEl(el) {
      if (!el) return null;
      var innerBtn = el.querySelector && el.querySelector('button, [role="button"]');
      if (innerBtn && isBtnVisible(innerBtn) && !isBlockedTradeEl(innerBtn)) {
        var iLbl = getCleanLabel(innerBtn);
        if (!(buyRe.test(iLbl) && sellRe.test(iLbl)) && !oppRe.test(iLbl)) {
          return innerBtn;
        }
      }
      var parentBtn = el.closest && el.closest('button, [role="button"]');
      if (parentBtn && parentBtn !== el && isBtnVisible(parentBtn) && !isBlockedTradeEl(parentBtn)) {
        var pLbl = getCleanLabel(parentBtn);
        if (!(buyRe.test(pLbl) && sellRe.test(pLbl)) && !oppRe.test(pLbl)) {
          return parentBtn;
        }
      }
      return el;
    }

    var buySel = '[data-trade-action="buy"], [data-action="call"], [data-action="buy"], [data-testid="buy" i], [data-testid="call" i], [data-testid="trade-up" i], [data-testid="up-btn" i], [data-testid="btn-up" i], [data-testid*="buy-btn" i], [data-testid*="call-btn" i], [data-testid*="btn-buy" i], [data-testid*="btn-call" i], .call-btn, [class*="call-btn"], [class*="button-call"], [class*="button--success"], [class*="section-deal__success"], [class*="deal-list__btn--up"], [class*="deal__btn--up"], [class*="btn-call"], [class*="up-btn"], [class*="buy-btn"]';
    var sellSel = '[data-trade-action="sell"], [data-action="put"], [data-action="sell"], [data-testid="sell" i], [data-testid="put" i], [data-testid="trade-down" i], [data-testid="down-btn" i], [data-testid="btn-down" i], [data-testid*="sell-btn" i], [data-testid*="put-btn" i], [data-testid*="btn-sell" i], [data-testid*="btn-put" i], .put-btn, [class*="put-btn"], [class*="button-put"], [class*="button--danger"], [class*="section-deal__danger"], [class*="deal-list__btn--down"], [class*="deal__btn--down"], [class*="btn-put"], [class*="down-btn"], [class*="sell-btn"]';
    var explicitList = document.querySelectorAll(isUp ? buySel : sellSel);
    for (var k = 0; k < explicitList.length; k++) {
      var ex = explicitList[k];
      if (!isBtnVisible(ex) || isBlockedTradeEl(ex)) continue;
      var exLbl = getCleanLabel(ex);
      if (buyRe.test(exLbl) && sellRe.test(exLbl)) continue;
      if (oppRe.test(exLbl) && !targetRe.test(exLbl)) continue;
      var exFlags = getElColorFlags(ex);
      if (isUp && exFlags.red && !exFlags.green) continue;
      if (!isUp && exFlags.green && !exFlags.red) continue;
      return resolveTargetEl(ex);
    }

    // Scored search tailored for Bangla Trading (banglatriding.vercel.app), Quotex, and React/Tailwind buttons
    var allCandidates = Array.prototype.slice.call(
      document.querySelectorAll('button, [role="button"], a.btn, div[class*="btn"], div[class*="button"], div[class*="call"], div[class*="put"], div[class*="buy"], div[class*="sell"], div[class*="section-deal__success"], div[class*="section-deal__danger"], div, a')
    );
    var bestEl = null;
    var bestScore = -999;

    for (var i = 0; i < allCandidates.length; i++) {
      var el = allCandidates[i];
      if (!isBtnVisible(el) || isBlockedTradeEl(el)) continue;
      var r = el.getBoundingClientRect();
      if (r.width < 38 || r.height < 24) continue;
      if (r.width > vw * 0.85 || r.height > 150) continue;

      var tag = (el.tagName || '').toLowerCase();
      var isNativeBtn = tag === 'button' || el.getAttribute('role') === 'button';
      var shortLbl = (el.innerText || el.textContent || '').replace(/\\s+/g, ' ').trim();
      var metaTxt = getMetaText(el);
      var lblLen = shortLbl.length;

      // Never pick outer containers containing BOTH Buy and Sell
      if (lblLen > 40) continue;
      if (buyRe.test(shortLbl) && sellRe.test(shortLbl)) continue;
      if (oppRe.test(shortLbl)) continue;

      var exactMatch = exactTargetRe.test(shortLbl);
      var wordMatch = targetRe.test(shortLbl) || (lblLen <= 20 && targetRe.test(metaTxt));
      var flags = getElColorFlags(el);
      var colorMatch = isUp ? flags.green : flags.red;
      var colorOpp = isUp ? flags.red : flags.green;

      if (!exactMatch && !wordMatch && !(isNativeBtn && colorMatch)) continue;

      var score = 0;
      if (exactMatch) score += 120;
      else if (wordMatch) score += 60;
      if (isNativeBtn) score += 45;
      if (colorMatch) score += 55;
      if (colorOpp && !colorMatch) score -= 90;
      if (r.top >= vh * 0.55) score += 25;
      else if (r.left >= vw * 0.58) score += 20;
      if (r.top < vh * 0.22) score -= 50;
      if (el.querySelector && !el.querySelector('button, [role="button"]')) score += 30;
      if (exactMatch && el.children && el.children.length <= 3) score += 15;
      if (tag === 'div' && !colorMatch && !exactMatch) score -= 35;

      // Prefer exact green Buy / red Sell clickable bottom buttons
      if (score > bestScore) {
        bestScore = score;
        bestEl = el;
      }
    }

    if (bestEl && bestScore >= 60) {
      return resolveTargetEl(bestEl);
    }

    // Last-resort color-based search in bottom deal bar (mobile portrait) or right trading rail (desktop)
    for (var f = 0; f < allCandidates.length; f++) {
      var fb = allCandidates[f];
      if (!isBtnVisible(fb) || isBlockedTradeEl(fb)) continue;
      var fr = fb.getBoundingClientRect();
      if (fr.width < 44 || fr.height < 28 || fr.width > vw * 0.7 || fr.height > 120) continue;
      if (fr.top < vh * 0.52 && fr.left < vw * 0.62) continue;
      var fTag = (fb.tagName || '').toLowerCase();
      if (fTag !== 'button' && fb.getAttribute('role') !== 'button') continue;
      var fLbl = (fb.innerText || fb.textContent || '').replace(/\\s+/g, ' ').trim();
      if (buyRe.test(fLbl) && sellRe.test(fLbl)) continue;
      if (oppRe.test(fLbl)) continue;
      var ff = getElColorFlags(fb);
      if (isUp && ff.green && !ff.red) return fb;
      if (!isUp && ff.red && !ff.green) return fb;
    }

    return null;
  }

  function triggerSafeClick(el) {
    if (!el || isBlockedTradeEl(el)) return false;
    var target = el;
    try {
      var closestBtn = el.closest && el.closest('button, [role="button"]');
      if (closestBtn && isBtnVisible(closestBtn) && !isBlockedTradeEl(closestBtn)) {
        target = closestBtn;
      }
      var r = target.getBoundingClientRect();
      var cx = r.left + r.width / 2;
      var cy = r.top + r.height / 2;
      var opts = { bubbles: true, cancelable: true, view: window, clientX: cx, clientY: cy };
      if (typeof PointerEvent === 'function') {
        target.dispatchEvent(new PointerEvent('pointerdown', opts));
      }
      target.dispatchEvent(new MouseEvent('mousedown', opts));
      if (typeof PointerEvent === 'function') {
        target.dispatchEvent(new PointerEvent('pointerup', opts));
      }
      target.dispatchEvent(new MouseEvent('mouseup', opts));
      target.click();
      return true;
    } catch (e) {
      try { target.click(); return true; } catch (e2) { return false; }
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
      var sels = document.querySelectorAll('[class*="asset"] [class*="name"], [class*="pair"], [class*="tab"][class*="active"], button[class*="asset"], [class*="current-asset"], [role="tab"][aria-selected="true"]');
      for (var i = 0; i < sels.length; i++) {
        var el = sels[i];
        if (el && el.closest && el.closest('#tl-root')) continue;
        var t = (el.innerText || '').trim().split('\\n')[0].trim();
        if (t && t.length >= 3 && t.length <= 28 && t.indexOf('/') !== -1) {
          return t;
        }
      }
    } catch (e) {}
    return 'Quotex Pair';
  }

  var priceTickBuffer = [];

  function isIgnoredPriceEl(el) {
    if (!el) return true;
    if (el.closest && el.closest('#tl-root, #tl-root-host, header, nav, input, textarea, button, [class*="amount"], [class*="invest"], [class*="balance"], [class*="profit"], [class*="payout"], [class*="bonus"], [class*="timer"], [class*="time"], [class*="history"], [class*="trade-list"], [class*="deal-list"]')) {
      return true;
    }
    return false;
  }

  function detectQuotexPriceText() {
    try {
      var sels = document.querySelectorAll('[class*="price"], [class*="quote"], [class*="rate"], [class*="strike"], [class*="ticker"], [class*="current-price"], [data-test*="price"]');
      for (var i = 0; i < sels.length; i++) {
        var el = sels[i];
        if (isIgnoredPriceEl(el)) continue;
        var rawTxt = (el.innerText || el.textContent || '');
        if (!rawTxt || rawTxt.length > 28 || /[$€£₹৳%:+]/.test(rawTxt)) continue;
        var cleaned = rawTxt.replace(/,/g, '').replace(/\\s+/g, ' ').trim();
        var m = /(?:^|\\s)(\\d+\\.\\d{2,6})(?:\\s|$)/.exec(cleaned);
        if (m) return m[1];
        if (/^[0-9.,\\s]+$/.test(rawTxt)) {
          var joined = rawTxt.replace(/[,\\s]+/g, '');
          var mJoined = /^(\\d+\\.\\d{2,6})$/.exec(joined);
          if (mJoined) return mJoined[1];
        }
      }
      var leaves = document.querySelectorAll('span, div, strong, b');
      for (var li = 0; li < leaves.length && li < 420; li++) {
        var lel = leaves[li];
        if (isIgnoredPriceEl(lel)) continue;
        if (lel.children && lel.children.length > 3) continue;
        var lt = (lel.innerText || lel.textContent || '').trim();
        if (!lt || lt.length > 16 || /[$€£₹৳%:+-]/.test(lt)) continue;
        var lClean = lt.replace(/[,\\s]+/g, '');
        if (/^\\d{1,6}\\.\\d{3,6}$/.test(lClean)) return lClean;
      }
      if (document.title) {
        var tm = /(\\d+\\.\\d{2,6})/.exec(String(document.title).replace(/,/g, ''));
        if (tm) return tm[1];
      }
    } catch (e) {}
    return '';
  }

  function sampleLivePriceTick(rawText) {
    try {
      var str = rawText || detectQuotexPriceText();
      if (!str) return;
      var num = parseFloat(String(str).replace(/[^0-9.]/g, ''));
      if (!isFinite(num) || num <= 0) return;
      var last = priceTickBuffer.length ? priceTickBuffer[priceTickBuffer.length - 1] : null;
      if (!last || Math.abs(last.price - num) > 1e-9 || Date.now() - last.ts > 1600) {
        priceTickBuffer.push({ price: num, raw: str, ts: Date.now() });
        if (priceTickBuffer.length > 16) {
          priceTickBuffer = priceTickBuffer.slice(-16);
        }
      }
    } catch (e) {}
  }

  function getPriceTickSummary() {
    sampleLivePriceTick();
    if (!priceTickBuffer.length) return '';
    var items = priceTickBuffer.slice(-10);
    var vals = [];
    for (var i = 0; i < items.length; i++) {
      vals.push(items[i].raw || String(items[i].price));
    }
    if (items.length >= 2) {
      var first = items[0].price;
      var last = items[items.length - 1].price;
      var diff = last - first;
      var upMoves = 0;
      var downMoves = 0;
      for (var k = 1; k < items.length; k++) {
        if (items[k].price > items[k - 1].price) upMoves += 1;
        else if (items[k].price < items[k - 1].price) downMoves += 1;
      }
      var dirLabel = diff > 0 ? 'RISING' : diff < 0 ? 'FALLING' : 'FLAT';
      return vals.join(' -> ') + ' (' + dirLabel + ', net ' + (diff >= 0 ? '+' : '') + diff.toFixed(5) + ', ticks +' + upMoves + '/-' + downMoves + ')';
    }
    return vals[0];
  }

  function collectCandidateCanvases() {
    var result = [];
    function scanDoc(doc, offsetX, offsetY) {
      if (!doc || !doc.querySelectorAll) return;
      var cvs = doc.querySelectorAll('canvas');
      for (var i = 0; i < cvs.length; i++) {
        var cv = cvs[i];
        if (!cv || (cv.closest && (cv.closest('#tl-root') || cv.closest('#tl-root-host')))) continue;
        var win = doc.defaultView || window;
        var cs = win.getComputedStyle(cv);
        if (!cs || cs.display === 'none' || cs.visibility === 'hidden' || parseFloat(cs.opacity || '1') < 0.05) continue;
        var rect = cv.getBoundingClientRect();
        if (!rect || rect.width < 150 || rect.height < 90) continue;
        result.push({
          cv: cv,
          rect: {
            left: rect.left + offsetX,
            top: rect.top + offsetY,
            right: rect.right + offsetX,
            bottom: rect.bottom + offsetY,
            width: rect.width,
            height: rect.height
          },
          area: rect.width * rect.height,
          z: isNaN(parseInt(cs.zIndex || '0', 10)) ? 0 : parseInt(cs.zIndex || '0', 10),
          idx: result.length
        });
      }
    }
    scanDoc(document, 0, 0);
    try {
      var frames = document.querySelectorAll('iframe');
      for (var fi = 0; fi < frames.length; fi++) {
        var fr = frames[fi];
        if (!fr || (fr.closest && (fr.closest('#tl-root') || fr.closest('#tl-root-host')))) continue;
        var frRect = fr.getBoundingClientRect();
        if (!frRect || frRect.width < 150 || frRect.height < 90) continue;
        try {
          if (fr.contentDocument) {
            scanDoc(fr.contentDocument, frRect.left, frRect.top);
          }
        } catch (ce) {}
      }
    } catch (fe) {}
    return result;
  }

  function captureQuotexChartSnapshot(includeImage) {
    var empty = { bias: 0, slope: 0, greenPx: 0, redPx: 0, sliceSummary: 'N/A', rangePct: 0, imageBase64: '', mimeType: 'image/jpeg', hasVisualContent: false };
    try {
      var list = collectCandidateCanvases();
      var bestItem = null;
      var bestArea = 0;
      for (var i = 0; i < list.length; i++) {
        if (list[i].area > bestArea) {
          bestArea = list[i].area;
          bestItem = list[i];
        }
      }
      if (!bestItem) return empty;

      var baseRect = bestItem.rect;
      var overlapping = [];
      for (var j = 0; j < list.length; j++) {
        var it = list[j];
        var interW = Math.max(0, Math.min(baseRect.right, it.rect.right) - Math.max(baseRect.left, it.rect.left));
        var interH = Math.max(0, Math.min(baseRect.bottom, it.rect.bottom) - Math.max(baseRect.top, it.rect.top));
        var interArea = interW * interH;
        if (interArea > Math.min(bestArea, it.area) * 0.4) {
          overlapping.push(it);
        }
      }
      overlapping.sort(function (a, b) {
        return a.z !== b.z ? (a.z - b.z) : (a.idx - b.idx);
      });

      var scale = Math.min(1, 512 / Math.max(1, baseRect.width));
      var outW = Math.max(240, Math.round(baseRect.width * scale));
      var outH = Math.max(140, Math.round(baseRect.height * scale));
      var off = document.createElement('canvas');
      off.width = outW;
      off.height = outH;
      var octx = off.getContext('2d');
      if (!octx) return empty;

      octx.fillStyle = '#0c1324';
      octx.fillRect(0, 0, outW, outH);
      var drewAny = false;
      for (var m = 0; m < overlapping.length; m++) {
        var layer = overlapping[m];
        try {
          var backup = null;
          if (drewAny) {
            backup = document.createElement('canvas');
            backup.width = outW;
            backup.height = outH;
            var bctx = backup.getContext('2d');
            if (bctx) bctx.drawImage(off, 0, 0);
          }
          octx.drawImage(
            layer.cv,
            (layer.rect.left - baseRect.left) * scale,
            (layer.rect.top - baseRect.top) * scale,
            layer.rect.width * scale,
            layer.rect.height * scale
          );
          if (includeImage) {
            try {
              octx.getImageData(0, 0, 2, 2);
            } catch (taintErr) {
              if (backup) {
                off = backup;
                octx = off.getContext('2d');
              }
              continue;
            }
          }
          drewAny = true;
        } catch (drawErr) {}
      }
      if (!drewAny || !octx) return empty;

      var scanX = Math.max(0, Math.floor(outW * 0.06));
      var scanW = Math.max(40, Math.floor(outW * 0.84));
      var scanY = Math.floor(outH * 0.08);
      var scanH = Math.max(24, Math.floor(outH * 0.82));
      var img = octx.getImageData(scanX, scanY, scanW, scanH).data;
      var greenPx = 0;
      var redPx = 0;
      var brightPx = 0;
      var diffBgPx = 0;
      var sliceGreen = [0, 0, 0, 0];
      var sliceRed = [0, 0, 0, 0];
      var sliceYSum = [0, 0, 0, 0];
      var sliceCount = [0, 0, 0, 0];
      var inkYSum = [0, 0, 0, 0];
      var inkCount = [0, 0, 0, 0];
      var minY = scanH;
      var maxY = 0;
      var minCandleX = scanW;
      var maxCandleX = 0;
      var candlePts = [];

      for (var py = 0; py < scanH; py += 2) {
        for (var px = 0; px < scanW; px += 2) {
          var offIdx = (py * scanW + px) * 4;
          var r = img[offIdx];
          var g = img[offIdx + 1];
          var b = img[offIdx + 2];
          var isGreen = g > r + 14 && g > b + 4 && g > 64;
          var isRed = r > g + 14 && r > b + 6 && r > 64;
          var isBlueLine = !isGreen && !isRed && b > r + 24 && b > 95;
          var sIdx = Math.min(3, Math.floor((px * 4) / scanW));
          if (isGreen) {
            greenPx += 1;
            sliceGreen[sIdx] += 1;
          } else if (isRed) {
            redPx += 1;
            sliceRed[sIdx] += 1;
          }
          if (r > 52 || g > 52 || b > 68) {
            brightPx += 1;
          }
          if (Math.abs(r - 12) + Math.abs(g - 19) + Math.abs(b - 36) > 16) {
            diffBgPx += 1;
          }
          if (isGreen || isRed) {
            sliceYSum[sIdx] += py;
            sliceCount[sIdx] += 1;
            if (py < minY) minY = py;
            if (py > maxY) maxY = py;
            if (px < minCandleX) minCandleX = px;
            if (px > maxCandleX) maxCandleX = px;
            if (candlePts.length < 4000) candlePts.push([px, py, isGreen ? 1 : -1]);
          } else if (isBlueLine) {
            inkYSum[sIdx] += py;
            inkCount[sIdx] += 1;
            if (py < minY) minY = py;
            if (py > maxY) maxY = py;
            if (px < minCandleX) minCandleX = px;
            if (px > maxCandleX) maxCandleX = px;
            if (candlePts.length < 4000) candlePts.push([px, py, 0]);
          }
        }
      }

      // Active candle span quartiles ignore empty right-side future margin on Quotex
      var activeSpan = maxCandleX - minCandleX;
      var activeHeights = [null, null, null, null];
      var activeGreen = [0, 0, 0, 0];
      var activeRed = [0, 0, 0, 0];
      var activeYSum = [0, 0, 0, 0];
      var activeCnt = [0, 0, 0, 0];
      if (activeSpan > 16 && candlePts.length >= 8) {
        for (var cpi = 0; cpi < candlePts.length; cpi++) {
          var pt = candlePts[cpi];
          var aq = Math.min(3, Math.floor(((pt[0] - minCandleX) * 4) / (activeSpan + 1)));
          activeYSum[aq] += pt[1];
          activeCnt[aq] += 1;
          if (pt[2] === 1) activeGreen[aq] += 1;
          else if (pt[2] === -1) activeRed[aq] += 1;
        }
        for (var aqi = 0; aqi < 4; aqi++) {
          if (activeCnt[aqi] >= 2) {
            activeHeights[aqi] = Math.round(100 - ((activeYSum[aqi] / activeCnt[aqi]) / scanH) * 100);
          }
        }
      }

      var useFallbackInk = (greenPx + redPx < 6);
      var sliceHeights = [null, null, null, null];
      var sliceTags = [];
      for (var si = 0; si < 4; si++) {
        if (activeHeights[si] !== null) {
          sliceHeights[si] = activeHeights[si];
          var aTagCol = activeGreen[si] > activeRed[si] * 1.15 ? 'G' : (activeRed[si] > activeGreen[si] * 1.15 ? 'R' : 'M');
          sliceTags.push('S' + (si + 1) + ':' + activeHeights[si] + '%(' + aTagCol + ')');
        } else {
          var sc = useFallbackInk ? inkCount[si] : sliceCount[si];
          var sy = useFallbackInk ? inkYSum[si] : sliceYSum[si];
          if (sc >= 2) {
            var hp = Math.round(100 - ((sy / sc) / scanH) * 100);
            sliceHeights[si] = hp;
            var tagCol = sliceGreen[si] > sliceRed[si] * 1.15 ? 'G' : (sliceRed[si] > sliceGreen[si] * 1.15 ? 'R' : 'M');
            sliceTags.push('S' + (si + 1) + ':' + hp + '%(' + tagCol + ')');
          } else {
            sliceTags.push('S' + (si + 1) + ':N/A');
          }
        }
      }

      var lastGreenActive = (activeGreen[3] + activeRed[3] >= 4) ? activeGreen[3] : sliceGreen[3];
      var lastRedActive = (activeGreen[3] + activeRed[3] >= 4) ? activeRed[3] : sliceRed[3];
      var rangePct = maxY > minY ? Math.round(((maxY - minY) / scanH) * 100) : 0;
      var rightEdgeTag = 'Rightmost Active Green=' + lastGreenActive + ', Red=' + lastRedActive;
      var sliceSummary = sliceTags.join(' -> ') + ' | VRange:' + rangePct + '% | ' + rightEdgeTag;

      var earlyHList = [];
      var recentHList = [];
      if (sliceHeights[0] !== null) earlyHList.push(sliceHeights[0]);
      if (sliceHeights[1] !== null) earlyHList.push(sliceHeights[1]);
      if (sliceHeights[2] !== null) recentHList.push(sliceHeights[2]);
      if (sliceHeights[3] !== null) recentHList.push(sliceHeights[3]);

      var macroSlope = 0;
      if (earlyHList.length > 0 && recentHList.length > 0) {
        var eSum = 0;
        for (var ei = 0; ei < earlyHList.length; ei++) eSum += earlyHList[ei];
        var rSum = 0;
        for (var ri = 0; ri < recentHList.length; ri++) rSum += recentHList[ri];
        var eAvg = eSum / earlyHList.length;
        var rAvg = rSum / recentHList.length;
        macroSlope = Math.max(-1, Math.min(1, (rAvg - eAvg) / 24));
      }
      var rightSlope = (sliceHeights[2] !== null && sliceHeights[3] !== null)
        ? Math.max(-1, Math.min(1, (sliceHeights[3] - sliceHeights[2]) / 16))
        : macroSlope;
      var slope = (sliceHeights[2] !== null && sliceHeights[3] !== null)
        ? Math.max(-1, Math.min(1, rightSlope * 0.65 + macroSlope * 0.35))
        : macroSlope;

      var rightColorTotal = lastGreenActive + lastRedActive;
      var fullColorTotal = greenPx + redPx;
      var rightColorBias = rightColorTotal >= 4 ? ((lastGreenActive - lastRedActive) / rightColorTotal) : 0;
      var fullColorBias = fullColorTotal >= 4 ? ((greenPx - redPx) / fullColorTotal) : 0;
      var colorBias = rightColorTotal >= 4 ? (rightColorBias * 0.7 + fullColorBias * 0.3) : fullColorBias;
      var combinedBias = (fullColorTotal >= 4 && Math.abs(slope) > 0.01)
        ? Math.max(-1, Math.min(1, colorBias * 0.5 + slope * 0.5))
        : (fullColorTotal >= 4 ? colorBias : slope);
      var hasVisual = (greenPx + redPx >= 2) || (brightPx >= 6) || (diffBgPx >= 18);

      var imageBase64 = '';
      if (includeImage && (hasVisual || drewAny)) {
        try {
          var dataUrl = off.toDataURL('image/jpeg', 0.58);
          var commaIdx = dataUrl.indexOf(',');
          imageBase64 = commaIdx !== -1 ? dataUrl.slice(commaIdx + 1) : '';
          if (imageBase64.length > 150000) {
            var smallerUrl = off.toDataURL('image/jpeg', 0.44);
            var c2 = smallerUrl.indexOf(',');
            imageBase64 = c2 !== -1 ? smallerUrl.slice(c2 + 1) : imageBase64;
          }
        } catch (imgErr) {
          imageBase64 = '';
        }
      }

      return {
        bias: combinedBias,
        slope: slope,
        greenPx: greenPx,
        redPx: redPx,
        rightGreen: lastGreenActive,
        rightRed: lastRedActive,
        s3Pct: sliceHeights[2],
        s4Pct: sliceHeights[3],
        sliceSummary: sliceSummary,
        rangePct: rangePct,
        imageBase64: imageBase64,
        mimeType: 'image/jpeg',
        hasVisualContent: hasVisual
      };
    } catch (e) {
      return empty;
    }
  }

  var screenShareStream = null;
  var screenShareVideo = null;
  var screenShareCanvas = null;
  var screenShareCtx = null;
  var screenShareTimer = null;
  var screenShareMode = '';
  var cachedDomScreenFrame = null;

  function clearWidgetLiveVideoTimer() {
    if (screenShareTimer) {
      clearInterval(screenShareTimer);
      screenShareTimer = null;
    }
  }

  function pushOneLiveVideoFrame() {
    if (!state.screenSharing || !liveSessionActive || !liveReady || !liveWs || liveWs.readyState !== 1 || !state.talkActive || state.talkMuted) {
      return;
    }
    var frame = captureWidgetScreenFrame();
    if (!frame || !frame.base64) return;
    try {
      liveWs.send(JSON.stringify({
        realtimeInput: {
          video: {
            data: frame.base64,
            mimeType: frame.mimeType || 'image/jpeg'
          }
        }
      }));
    } catch (e) {}
  }

  function syncWidgetLiveVideoLoop() {
    clearWidgetLiveVideoTimer();
    if (!state.screenSharing || !liveSessionActive || !liveReady || !liveWs || liveWs.readyState !== 1 || !state.talkActive || state.talkMuted) {
      return;
    }
    pushOneLiveVideoFrame();
    screenShareTimer = setInterval(function () {
      if (!state.screenSharing || !liveSessionActive || !liveReady || !liveWs || liveWs.readyState !== 1 || !state.talkActive || state.talkMuted) {
        clearWidgetLiveVideoTimer();
        return;
      }
      pushOneLiveVideoFrame();
    }, 6000);
  }

  function stopWidgetScreenShare() {
    clearWidgetLiveVideoTimer();
    screenShareMode = '';
    cachedDomScreenFrame = null;
    if (screenShareStream) {
      try {
        var tks = screenShareStream.getTracks();
        for (var i = 0; i < tks.length; i++) {
          try { tks[i].onended = null; } catch (e0) {}
          try { tks[i].stop(); } catch (e1) {}
        }
      } catch (e2) {}
      screenShareStream = null;
    }
    if (screenShareVideo) {
      try { screenShareVideo.srcObject = null; } catch (e3) {}
      screenShareVideo = null;
    }
    state.screenSharing = false;
    state.screenError = '';
    renderPanel();
  }

  function captureDomChartFrameForLive() {
    try {
      var snap = captureQuotexChartSnapshot(true);
      if (snap && snap.imageBase64) {
        cachedDomScreenFrame = { base64: snap.imageBase64, mimeType: snap.mimeType || 'image/jpeg' };
        return cachedDomScreenFrame;
      }
      var svgs = document.querySelectorAll('svg');
      var bestSvg = null;
      var bestArea = 0;
      for (var i = 0; i < svgs.length; i++) {
        var el = svgs[i];
        if (!el || (el.closest && (el.closest('#tl-root') || el.closest('#tl-root-host')))) continue;
        var rect = el.getBoundingClientRect();
        if (!rect || rect.width < 160 || rect.height < 80) continue;
        var area = rect.width * rect.height;
        if (area > bestArea) {
          bestArea = area;
          bestSvg = el;
        }
      }
      if (bestSvg && typeof XMLSerializer !== 'undefined') {
        var r = bestSvg.getBoundingClientRect();
        var clone = bestSvg.cloneNode(true);
        clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
        var xml = new XMLSerializer().serializeToString(clone);
        var blob = new Blob([xml], { type: 'image/svg+xml;charset=utf-8' });
        var url = URL.createObjectURL(blob);
        var im = new Image();
        im.onload = function () {
          try {
            var sc = Math.min(1, 768 / Math.max(1, r.width));
            var cw = Math.max(240, Math.round(r.width * sc));
            var ch = Math.max(140, Math.round(r.height * sc));
            if (!screenShareCanvas) {
              screenShareCanvas = document.createElement('canvas');
              screenShareCtx = screenShareCanvas.getContext('2d');
            }
            if (screenShareCtx) {
              screenShareCanvas.width = cw;
              screenShareCanvas.height = ch;
              screenShareCtx.fillStyle = '#0c1324';
              screenShareCtx.fillRect(0, 0, cw, ch);
              screenShareCtx.drawImage(im, 0, 0, cw, ch);
              var du = screenShareCanvas.toDataURL('image/jpeg', 0.72);
              var ci = du.indexOf(',');
              if (ci !== -1) {
                cachedDomScreenFrame = { base64: du.slice(ci + 1), mimeType: 'image/jpeg' };
              }
            }
          } catch (ce) {}
          try { URL.revokeObjectURL(url); } catch (re) {}
        };
        im.onerror = function () { try { URL.revokeObjectURL(url); } catch (re) {} };
        im.src = url;
      }
    } catch (e) {}
    return cachedDomScreenFrame;
  }

  function captureWidgetScreenFrame() {
    if (screenShareMode === 'dom') {
      return captureDomChartFrameForLive();
    }
    if (!screenShareStream || !screenShareVideo) return null;
    if (screenShareVideo.readyState < 2) return null;
    var vw = screenShareVideo.videoWidth || 0;
    var vh = screenShareVideo.videoHeight || 0;
    if (vw < 80 || vh < 80) return null;
    try {
      var scale = Math.min(1, 560 / vw);
      var outW = Math.max(240, Math.round(vw * scale));
      var outH = Math.max(140, Math.round(vh * scale));
      if (!screenShareCanvas) {
        screenShareCanvas = document.createElement('canvas');
        screenShareCtx = screenShareCanvas.getContext('2d');
      }
      if (!screenShareCtx) return null;
      if (screenShareCanvas.width !== outW) screenShareCanvas.width = outW;
      if (screenShareCanvas.height !== outH) screenShareCanvas.height = outH;
      screenShareCtx.drawImage(screenShareVideo, 0, 0, outW, outH);
      var dataUrl = screenShareCanvas.toDataURL('image/jpeg', 0.58);
      var cIdx = dataUrl.indexOf(',');
      if (cIdx === -1) return null;
      return { base64: dataUrl.slice(cIdx + 1), mimeType: 'image/jpeg' };
    } catch (e) {
      return null;
    }
  }

  function activateWidgetDomScreenWatch() {
    screenShareMode = 'dom';
    state.screenSharing = true;
    state.screenError = '';
    captureDomChartFrameForLive();
    renderPanel();
    syncWidgetLiveVideoLoop();
    return true;
  }

  function startWidgetScreenShare() {
    if (state.screenSharing && (screenShareStream || screenShareMode === 'dom')) {
      return Promise.resolve(true);
    }
    if (!navigator.mediaDevices || typeof navigator.mediaDevices.getDisplayMedia !== 'function') {
      return Promise.resolve(activateWidgetDomScreenWatch());
    }
    state.screenError = '';
    return navigator.mediaDevices.getDisplayMedia({
      video: { frameRate: { ideal: 5, max: 12 } },
      audio: false
    }).then(function (stream) {
      var vTracks = stream.getVideoTracks();
      if (!vTracks.length) {
        try { stream.getTracks().forEach(function (t) { t.stop(); }); } catch (e) {}
        return activateWidgetDomScreenWatch();
      }
      vTracks[0].onended = function () {
        stopWidgetScreenShare();
      };
      var vid = document.createElement('video');
      vid.muted = true;
      vid.playsInline = true;
      vid.autoplay = true;
      vid.srcObject = stream;
      screenShareStream = stream;
      screenShareVideo = vid;
      screenShareMode = 'display';
      return Promise.resolve(vid.play()).catch(function () {}).then(function () {
        state.screenSharing = true;
        state.screenError = '';
        renderPanel();
        syncWidgetLiveVideoLoop();
        return true;
      });
    }).catch(function (err) {
      var nm = (err && err.name) || '';
      var msg = (err && err.message) || '';
      if (nm === 'NotSupportedError' || nm === 'TypeError' || /not supported|not implemented|getDisplayMedia/i.test(msg)) {
        return activateWidgetDomScreenWatch();
      }
      if (nm === 'NotAllowedError' || nm === 'AbortError') {
        state.screenError = '';
        state.screenSharing = false;
        renderPanel();
        return false;
      }
      return activateWidgetDomScreenWatch();
    });
  }

  function toggleWidgetScreenShare() {
    if (state.screenSharing) {
      stopWidgetScreenShare();
    } else {
      startWidgetScreenShare();
    }
  }

  function captureChartScreenshotAsync(baseSnap, callback) {
    var screenFrame = state.screenSharing ? captureWidgetScreenFrame() : null;
    if (screenShareMode === 'display' && screenFrame && screenFrame.base64) {
      baseSnap.imageBase64 = screenFrame.base64;
      baseSnap.mimeType = screenFrame.mimeType || 'image/jpeg';
      baseSnap.hasVisualContent = true;
      baseSnap.fromScreenShare = true;
      callback(baseSnap);
      return;
    }
    if (baseSnap && baseSnap.imageBase64 && baseSnap.hasVisualContent && ((baseSnap.greenPx + baseSnap.redPx >= 24 && (baseSnap.rangePct || 0) >= 4) || !screenFrame)) {
      callback(baseSnap);
      return;
    }
    if (screenFrame && screenFrame.base64) {
      baseSnap.imageBase64 = screenFrame.base64;
      baseSnap.mimeType = screenFrame.mimeType || 'image/jpeg';
      baseSnap.hasVisualContent = true;
      baseSnap.fromScreenShare = (screenShareMode === 'display');
      callback(baseSnap);
      return;
    }
    try {
      var svgs = document.querySelectorAll('svg');
      var bestSvg = null;
      var bestSvgArea = 0;
      for (var si = 0; si < svgs.length; si++) {
        var el = svgs[si];
        if (!el || (el.closest && (el.closest('#tl-root') || el.closest('#tl-root-host')))) continue;
        var rect = el.getBoundingClientRect();
        if (!rect || rect.width < 180 || rect.height < 90) continue;
        var area = rect.width * rect.height;
        if (area > bestSvgArea) {
          bestSvgArea = area;
          bestSvg = el;
        }
      }
      if (!bestSvg || typeof XMLSerializer === 'undefined') {
        callback(baseSnap);
        return;
      }
      var r = bestSvg.getBoundingClientRect();
      var clone = bestSvg.cloneNode(true);
      clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
      var xml = new XMLSerializer().serializeToString(clone);
      var svgBlob = new Blob([xml], { type: 'image/svg+xml;charset=utf-8' });
      var blobUrl = URL.createObjectURL(svgBlob);
      var img = new Image();
      var finished = false;
      var timer = setTimeout(function () {
        if (finished) return;
        finished = true;
        try { URL.revokeObjectURL(blobUrl); } catch (re) {}
        callback(baseSnap);
      }, 180);
      img.onload = function () {
        if (finished) return;
        finished = true;
        clearTimeout(timer);
        try {
          var scale = Math.min(1, 560 / Math.max(1, r.width));
          var w = Math.max(240, Math.round(r.width * scale));
          var h = Math.max(140, Math.round(r.height * scale));
          var cv = document.createElement('canvas');
          cv.width = w;
          cv.height = h;
          var ctx = cv.getContext('2d');
          if (ctx) {
            ctx.fillStyle = '#0c1324';
            ctx.fillRect(0, 0, w, h);
            ctx.drawImage(img, 0, 0, w, h);
            var url = cv.toDataURL('image/jpeg', 0.58);
            var cIdx = url.indexOf(',');
            if (cIdx !== -1) {
              baseSnap.imageBase64 = url.slice(cIdx + 1);
              baseSnap.mimeType = 'image/jpeg';
              baseSnap.hasVisualContent = true;
            }
          }
        } catch (ce) {}
        try { URL.revokeObjectURL(blobUrl); } catch (re) {}
        callback(baseSnap);
      };
      img.onerror = function () {
        if (finished) return;
        finished = true;
        clearTimeout(timer);
        try { URL.revokeObjectURL(blobUrl); } catch (re) {}
        callback(baseSnap);
      };
      img.src = blobUrl;
    } catch (e) {
      callback(baseSnap);
    }
  }

  function sampleQuotexCanvasBias() {
    return captureQuotexChartSnapshot(false).bias;
  }

  function getApiKeyStoragePrefix(passKey) {
    return normalizePasskeyId(passKey !== undefined ? passKey : state.activeKey);
  }

  function clearLegacyGlobalApiSlots() {
    try {
      localStorage.removeItem(API_KEY_STORAGE);
      localStorage.removeItem(API_KEY_UPDATED_AT_STORAGE);
      localStorage.removeItem(API_KEY_HISTORY_STORAGE);
    } catch (e) {}
  }

  function saveApiKeyHistoryList(list, passKey) {
    var scope = getApiKeyStoragePrefix(passKey);
    if (!scope) return;
    try {
      localStorage.setItem(API_KEY_HISTORY_STORAGE + '::' + scope, JSON.stringify((list || []).slice(0, 12)));
    } catch (e) {}
  }

  function upsertApiKeyHistoryEntry(rawKey, passKey) {
    var norm = (rawKey || '').trim();
    var scope = getApiKeyStoragePrefix(passKey);
    if (!norm || norm.length < 16 || !scope) return;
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
    saveApiKeyHistoryList(state.apiKeyHistory, scope);
  }

  function loadApiKeyHistoryList(seedKey, passKey) {
    var scope = getApiKeyStoragePrefix(passKey);
    if (!scope) {
      state.apiKeyHistory = [];
      return;
    }
    var list = [];
    try {
      var raw = localStorage.getItem(API_KEY_HISTORY_STORAGE + '::' + scope);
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
      if (!foundSeed) upsertApiKeyHistoryEntry(seedKey, scope);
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

  function restoreApiKey(passKey) {
    clearLegacyGlobalApiSlots();
    var scope = getApiKeyStoragePrefix(passKey);
    state.apiKey = '';
    state.apiKeyInput = '';
    state.apiKeyDone = false;
    state.apiKeyEditing = true;
    state.apiKeyError = '';
    state.apiKeyHistory = [];
    if (!scope) return;
    try {
      var saved = (localStorage.getItem(API_KEY_STORAGE + '::' + scope) || '').trim();
      if (saved) {
        state.apiKey = saved;
        state.apiKeyInput = saved;
        state.apiKeyDone = true;
        state.apiKeyEditing = false;
      }
      loadApiKeyHistoryList(saved, scope);
    } catch (e) {}
  }

  function saveLocalApiKeyWithTs(keyStr, tsMs, passKey) {
    clearLegacyGlobalApiSlots();
    var scope = getApiKeyStoragePrefix(passKey);
    if (!scope) return;
    try {
      if (keyStr) {
        localStorage.setItem(API_KEY_STORAGE + '::' + scope, keyStr);
        localStorage.setItem(API_KEY_UPDATED_AT_STORAGE + '::' + scope, String(tsMs || Date.now()));
      } else {
        localStorage.removeItem(API_KEY_STORAGE + '::' + scope);
        localStorage.removeItem(API_KEY_UPDATED_AT_STORAGE + '::' + scope);
      }
    } catch (e) {}
  }

  function loadLocalApiKeyUpdatedAt(passKey) {
    var scope = getApiKeyStoragePrefix(passKey);
    if (!scope) return 0;
    try {
      var n = Number(localStorage.getItem(API_KEY_UPDATED_AT_STORAGE + '::' + scope) || '0');
      return isFinite(n) && n > 0 ? n : 0;
    } catch (e) {
      return 0;
    }
  }

  function loadLocalApiKeyClearedAt(passKey) {
    var scope = getApiKeyStoragePrefix(passKey);
    if (!scope) return 0;
    try {
      var n = Number(localStorage.getItem(API_KEY_CLEARED_AT_STORAGE + '::' + scope) || '0');
      return isFinite(n) && n > 0 ? n : 0;
    } catch (e) {
      return 0;
    }
  }

  function saveLocalApiKeyClearedAt(tsMs, passKey) {
    var scope = getApiKeyStoragePrefix(passKey);
    if (!scope) return;
    try {
      if (tsMs && tsMs > 0) {
        localStorage.setItem(API_KEY_CLEARED_AT_STORAGE + '::' + scope, String(tsMs));
      } else {
        localStorage.removeItem(API_KEY_CLEARED_AT_STORAGE + '::' + scope);
      }
    } catch (e) {}
  }

  function clearScopedApiStorage(passKey, clearedAtMs) {
    clearLegacyGlobalApiSlots();
    var scope = getApiKeyStoragePrefix(passKey);
    if (!scope) return;
    try {
      localStorage.removeItem(API_KEY_STORAGE + '::' + scope);
      localStorage.removeItem(API_KEY_UPDATED_AT_STORAGE + '::' + scope);
      localStorage.removeItem(API_KEY_HISTORY_STORAGE + '::' + scope);
      if (clearedAtMs && clearedAtMs > 0) {
        localStorage.setItem(API_KEY_CLEARED_AT_STORAGE + '::' + scope, String(clearedAtMs));
      }
    } catch (e) {}
  }

  function syncUserApiKeyWithCloud(passKey) {
    var scope = getApiKeyStoragePrefix(passKey);
    if (!passKey || !scope) return;
    fetchFirestoreUserApiKey(passKey).then(function (cloudInfo) {
      if (!cloudInfo) return;
      if (getApiKeyStoragePrefix(state.activeKey) !== scope) return;
      var localKey = '';
      try { localKey = (localStorage.getItem(API_KEY_STORAGE + '::' + scope) || '').trim(); } catch (e) {}
      var localUpdatedAt = loadLocalApiKeyUpdatedAt(scope);
      var clearedAckAt = loadLocalApiKeyClearedAt(scope);

      if (!cloudInfo.notFound && (cloudInfo.clearedByAdmin || !cloudInfo.apiKey)) {
        var cloudTs = cloudInfo.updatedAtMs || Date.now();
        if (cloudTs > clearedAckAt && cloudTs >= localUpdatedAt) {
          clearScopedApiStorage(scope, cloudTs);
          state.apiKey = '';
          state.apiKeyInput = '';
          state.apiKeyHistory = [];
          state.apiKeyDone = false;
          state.apiKeyEditing = true;
          state.talkMode = false;
          state.settingsMode = false;
          state.scanning = false;
          state.expanded = true;
          if (typeof muteTalkSession === 'function') {
            muteTalkSession(false);
          }
          state.apiKeyError = 'অ্যাডমিন প্যানেল থেকে আপনার API Key রিমুভ করা হয়েছে। নতুন TRADE LENS API Key দিন।';
          speakBn('অ্যাডমিন প্যানেল থেকে আপনার এপিআই কী রিমুভ করা হয়েছে। নতুন এপিআই কী দিন।');
          renderPanel();
        }
        return;
      }

      if (!cloudInfo.notFound && cloudInfo.apiKey && (!localKey || cloudInfo.updatedAtMs > localUpdatedAt)) {
        saveLocalApiKeyWithTs(cloudInfo.apiKey, cloudInfo.updatedAtMs || Date.now(), scope);
        saveLocalApiKeyClearedAt(0, scope);
        state.apiKey = cloudInfo.apiKey;
        state.apiKeyInput = cloudInfo.apiKey;
        upsertApiKeyHistoryEntry(cloudInfo.apiKey, scope);
        state.apiKeyDone = true;
        state.apiKeyEditing = false;
        state.apiKeyError = '';
        renderPanel();
      } else if (
        localKey &&
        (cloudInfo.notFound || (!cloudInfo.clearedByAdmin && localUpdatedAt > cloudInfo.updatedAtMs))
      ) {
        if (localUpdatedAt > clearedAckAt) {
          saveFirestoreUserApiKey(passKey, localKey, localUpdatedAt || Date.now());
        }
      }
    });
  }

  restoreSession();
  if (state.unlocked && state.activeKey) {
    restoreApiKey(state.activeKey);
  } else {
    restoreApiKey('');
  }
  state.expanded = !state.unlocked || !state.apiKeyDone;

  var TALK_API_URL = '${appOrigin}/api/trading-talk';
  var ANALYZE_API_URL = '${appOrigin}/api/trade-analyze';
  var LOGO_URL = '${appOrigin}/assets/aistudio/image_6afebafa.png';
  var FALLBACK_SVG = '<svg width="26" height="26" viewBox="0 0 32 32" fill="none"><line x1="9" y1="6" x2="9" y2="26" stroke="#22d3ee" stroke-width="2"/><rect x="6.5" y="10" width="5" height="10" rx="1" fill="#22d3ee"/><line x1="16" y1="4" x2="16" y2="28" stroke="#a855f7" stroke-width="2"/><rect x="13.5" y="9" width="5" height="13" rx="1" fill="#a855f7"/><line x1="23" y1="8" x2="23" y2="24" stroke="#10b981" stroke-width="2"/><rect x="20.5" y="12" width="5" height="7" rx="1" fill="#10b981"/></svg>';
  var ORB_IMG_HTML = '<img src="' + LOGO_URL + '" alt="TRADE LENS" draggable="false" style="position:relative;z-index:2;width:54px;height:54px;border-radius:9999px;object-fit:cover;pointer-events:none"/>';
  var HEADER_LOGO_HTML = '<img src="' + LOGO_URL + '" alt="TL" draggable="false" style="position:relative;z-index:2;width:34px;height:34px;border-radius:8px;object-fit:cover;pointer-events:none"/>';

  function getUserApiTokens(rawStr) {
    var parts = ((rawStr !== undefined ? rawStr : state.apiKey) || '').split(/[\\s,;]+/);
    var out = [];
    for (var i = 0; i < parts.length; i++) {
      var tok = (parts[i] || '').trim();
      if (tok && out.indexOf(tok) === -1) out.push(tok);
    }
    return out;
  }

  function isBadKeyErrMsg(errText) {
    var lower = (errText || '').toLowerCase();
    return (
      lower.indexOf('api_key_invalid') !== -1 ||
      lower.indexOf('api key not valid') !== -1 ||
      lower.indexOf('invalid api key') !== -1 ||
      lower.indexOf('api key expired') !== -1 ||
      lower.indexOf('unauthenticated') !== -1 ||
      lower.indexOf('permission_denied') !== -1 ||
      lower.indexOf('missing_key') !== -1 ||
      lower.indexOf('http 401') !== -1 ||
      lower.indexOf('http 403') !== -1
    );
  }

  function isKeyOrQuotaErrMsg(errText) {
    var lower = (errText || '').toLowerCase();
    return (
      isBadKeyErrMsg(errText) ||
      lower.indexOf('resource_exhausted') !== -1 ||
      lower.indexOf('quota') !== -1 ||
      lower.indexOf('rate limit') !== -1 ||
      lower.indexOf('too many requests') !== -1 ||
      lower.indexOf('http 429') !== -1
    );
  }

  function isTransientWidgetErr(errText) {
    var lower = (errText || '').toLowerCase();
    return (
      lower.indexOf('http 408') !== -1 ||
      lower.indexOf('http 500') !== -1 ||
      lower.indexOf('http 502') !== -1 ||
      lower.indexOf('http 503') !== -1 ||
      lower.indexOf('http 504') !== -1 ||
      lower.indexOf('unavailable') !== -1 ||
      lower.indexOf('high demand') !== -1 ||
      lower.indexOf('overloaded') !== -1 ||
      lower.indexOf('try again later') !== -1 ||
      lower.indexOf('deadline_exceeded') !== -1 ||
      lower.indexOf('timeout') !== -1 ||
      lower.indexOf('timed out') !== -1 ||
      lower.indexOf('abort') !== -1 ||
      lower.indexOf('empty signal') !== -1 ||
      lower.indexOf('empty response') !== -1 ||
      lower.indexOf('network_error') !== -1 ||
      lower.indexOf('failed to fetch') !== -1 ||
      lower.indexOf('networkerror') !== -1 ||
      lower.indexOf('load failed') !== -1
    );
  }

  function formatRestErrMsg(status, data, fallbackMsg) {
    var innerMsg = data && data.error && data.error.message ? String(data.error.message) : '';
    var innerStatus = data && data.error && data.error.status ? String(data.error.status) : '';
    var lbl = '[HTTP ' + status + (innerStatus ? ' / ' + innerStatus : '') + ']';
    return normalizeWidgetError(innerMsg ? lbl + ' ' + innerMsg : 'HTTP ' + status, fallbackMsg);
  }

  function delayMsPromise(ms) {
    return new Promise(function (resolve) {
      setTimeout(resolve, ms);
    });
  }

  function verifyKeyDirectGemini(tokens, idx) {
    if (idx >= tokens.length) {
      return Promise.reject(new Error('[HTTP 400] TRADE LENS API Key verification failed.'));
    }
    var candidate = tokens[idx];
    var url = 'https://generativelanguage.googleapis.com/v1beta/models?pageSize=1&key=' + encodeURIComponent(candidate);
    var ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    var timer = ctrl ? setTimeout(function () { try { ctrl.abort(); } catch (e) {} }, 4500) : null;
    return fetch(url, { method: 'GET', signal: ctrl ? ctrl.signal : undefined })
      .then(function (res) {
        if (timer) clearTimeout(timer);
        return res.json().catch(function () { return {}; }).then(function (data) {
          if (!res.ok) {
            var errMsg = (data && data.error && data.error.message)
              ? ('[HTTP ' + res.status + '] ' + data.error.message)
              : ('HTTP ' + res.status);
            var formatted = normalizeWidgetError(errMsg, '[HTTP ' + res.status + '] API Key verification failed.');
            if (idx + 1 < tokens.length) {
              return verifyKeyDirectGemini(tokens, idx + 1);
            }
            throw new Error(formatted);
          }
          return true;
        });
      })
      .catch(function (err) {
        if (timer) clearTimeout(timer);
        if (idx + 1 < tokens.length && isKeyOrQuotaErrMsg(err && err.message)) {
          return verifyKeyDirectGemini(tokens, idx + 1);
        }
        throw err;
      });
  }

  function verifyAndSaveApiKey(rawKey) {
    var uniqueTokens = getUserApiTokens(rawKey);
    var trimmed = uniqueTokens.join(',');
    state.apiKeyInput = trimmed;
    if (uniqueTokens.length === 0) {
      state.apiKeyError = 'TRADE LENS API Key দিন।';
      renderPanel();
      return;
    }
    for (var vIdx = 0; vIdx < uniqueTokens.length; vIdx++) {
      if (uniqueTokens[vIdx].length < 16) {
        state.apiKeyError = 'সঠিক TRADE LENS API Key দিন (একাধিক Key কমা দিয়ে দিন)।';
        renderPanel();
        return;
      }
    }
    if (state.apiKeyVerifying) return;

    function commitApiKey() {
      var prevCleared = loadLocalApiKeyClearedAt(state.activeKey);
      var savedAtMs = Math.max(Date.now(), prevCleared + 1000);
      saveLocalApiKeyWithTs(trimmed, savedAtMs, state.activeKey);
      saveLocalApiKeyClearedAt(0, state.activeKey);
      state.apiKey = trimmed;
      state.apiKeyInput = trimmed;
      upsertApiKeyHistoryEntry(trimmed, state.activeKey);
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

    console.log('[TRADE LENS][Widget] Verifying user Gemini key ending in:', formatKeyTails(trimmed));
    verifyKeyDirectGemini(uniqueTokens, 0)
      .then(function () {
        commitApiKey();
      })
      .catch(function (directErr) {
        var directMsg = (directErr && directErr.message) ? directErr.message : '';
        if (isKeyOrQuotaErrMsg(directMsg)) {
          state.apiKeyVerifying = false;
          state.apiKeyError = normalizeWidgetError(directMsg, 'API Key verification failed.');
          playFx(240, 160, 0.12);
          renderPanel();
          return;
        }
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
      });
  }

  var activeRec = null;
  var recAutoRestartTimer = null;
  var recStartedAtMs = 0;
  var recFastFailCount = 0;
  var userMicPaused = false;
  var fatalMicErr = false;
  var speechRecNetworkFailed = false;
  var mediaRec = null;
  var mediaStream = null;
  var vadAudioCtx = null;
  var vadTimer = null;
  var mediaChunks = [];
  var discardMedia = false;

  function clearRecAutoRestartTimer() {
    if (recAutoRestartTimer) {
      clearTimeout(recAutoRestartTimer);
      recAutoRestartTimer = null;
    }
  }

  function stopMediaRecCapture(shouldDiscard) {
    if (vadTimer) {
      clearInterval(vadTimer);
      vadTimer = null;
    }
    if (vadAudioCtx) {
      try { vadAudioCtx.close(); } catch (e) {}
      vadAudioCtx = null;
    }
    discardMedia = Boolean(shouldDiscard);
    if (mediaRec && mediaRec.state !== 'inactive') {
      try { mediaRec.stop(); } catch (e) {}
    } else {
      if (mediaStream) {
        var tks = mediaStream.getTracks();
        for (var i = 0; i < tks.length; i++) {
          try { tks[i].stop(); } catch (e) {}
        }
        mediaStream = null;
      }
      mediaRec = null;
      if (state.liveStatus !== 'live') {
        state.micListening = false;
      }
    }
  }

  function stopTalkMic(manualPause, discardRecorded) {
    clearRecAutoRestartTimer();
    if (manualPause) userMicPaused = true;
    try {
      if (activeRec) {
        activeRec.onresult = null;
        activeRec.onerror = null;
        activeRec.onend = null;
        if (typeof activeRec.abort === 'function') activeRec.abort();
        activeRec.stop();
      }
    } catch (e) {}
    activeRec = null;
    stopMediaRecCapture(discardRecorded !== false);
  }

  function getWidgetScreenShareState() {
    if (!state.screenSharing) return 'off';
    return screenShareMode === 'display' ? 'display' : 'dom';
  }

  function isSafeQuotexControlEl(el) {
    if (!el) return false;
    if (el.closest && el.closest('#tl-root, #tl-root-host')) return false;
    try {
      var r = el.getBoundingClientRect();
      if (!r || r.width < 12 || r.height < 12) return false;
      var st = window.getComputedStyle(el);
      if (st.display === 'none' || st.visibility === 'hidden' || st.opacity === '0' || st.pointerEvents === 'none') return false;
    } catch (e) {
      return false;
    }
    var blockedRe = /deposit|withdraw|withdrawal|bonus|promo|cashier|wallet|support|live\\s?chat|profile|tournament|top\\s?up|logout|sign\\s?out|ডেপোজিট|উইথড্র|বোনাস/i;
    var lbl = ((el.innerText || '') + ' ' + ((el.getAttribute && el.getAttribute('aria-label')) || '') + ' ' + ((el.getAttribute && el.getAttribute('title')) || '')).slice(0, 120);
    if (blockedRe.test(lbl)) return false;
    return true;
  }

  function compactAssetKey(name) {
    return (name || '').toString().toLowerCase().replace(/\\(otc\\)|\\botc\\b|[^a-z0-9]/g, '');
  }

  function extractPairInfo(el) {
    if (!el || !isSafeQuotexControlEl(el)) return null;
    var rawTxt = (el.innerText || el.textContent || '').replace(/\\s+/g, ' ').trim();
    if (!rawTxt || rawTxt.length < 5 || rawTxt.length > 96) return null;
    var pm = rawTxt.match(/([A-Z]{2,6}\\s*\\/\\s*[A-Z]{2,6}(?:\\s*\\(OTC\\)|\\s+OTC)?)/i);
    if (!pm) return null;
    var pairName = pm[1].replace(/\\s*\\/\\s*/g, '/').replace(/\\s+/g, ' ').trim();
    if (/^(http|https|am|pm)/i.test(pairName)) return null;
    var payout = 0;
    var pctMatch = rawTxt.match(/(\\d{2,3})\\s*%/);
    if (pctMatch) {
      var pv = parseInt(pctMatch[1], 10);
      if (pv >= 10 && pv <= 100) payout = pv;
    }
    if (!payout && el.parentElement && isSafeQuotexControlEl(el.parentElement)) {
      var parentTxt = (el.parentElement.innerText || '').replace(/\\s+/g, ' ').trim();
      if (parentTxt.length <= 120) {
        var pp = parentTxt.match(/(\\d{2,3})\\s*%/);
        if (pp) {
          var ppv = parseInt(pp[1], 10);
          if (ppv >= 10 && ppv <= 100) payout = ppv;
        }
      }
    }
    return {
      el: el,
      name: pairName,
      key: compactAssetKey(pairName),
      payout: payout,
      isOtc: /otc/i.test(pairName)
    };
  }

  function collectQuotexPairCandidates() {
    var selectors = '[role="option"], [role="listitem"], [role="menuitem"], [role="tab"], [class*="assets-table"] [class*="item"], [class*="assets-table"] tr, [class*="asset-select"] [class*="item"], [class*="pair-list"] *, [class*="dropdown"] [class*="item"], [class*="tab"], button, [class*="asset"], [class*="pair"]';
    var nodes = [];
    try {
      nodes = Array.prototype.slice.call(document.querySelectorAll(selectors));
    } catch (e) {}
    var byKey = {};
    var order = [];
    for (var i = 0; i < nodes.length && i < 900; i++) {
      var el = nodes[i];
      var info = extractPairInfo(el);
      if (!info || !info.key) continue;
      var tag = (el.tagName || '').toUpperCase();
      var clickScore = (tag === 'BUTTON' || tag === 'TR' || tag === 'LI' || el.getAttribute('role') === 'option' || el.getAttribute('role') === 'tab' || /item|row|tab/i.test(typeof el.className === 'string' ? el.className : '')) ? 2 : 1;
      var fullKey = info.key + (info.isOtc ? '_otc' : '');
      var prev = byKey[fullKey];
      if (!prev || info.payout > prev.payout || (info.payout === prev.payout && clickScore > prev._score)) {
        info._score = clickScore;
        if (!prev) order.push(fullKey);
        byKey[fullKey] = info;
      }
    }
    var list = [];
    for (var j = 0; j < order.length; j++) {
      list.push(byKey[order[j]]);
    }
    return list;
  }

  function pickBestPairCandidate(list, rawClean, prevAsset, wantBest, wantNext) {
    if (!list || !list.length) return null;
    var prevKey = compactAssetKey(prevAsset);
    if (!wantBest && !wantNext && rawClean) {
      var wantOtc = /otc/i.test(rawClean);
      var targetKey = compactAssetKey(rawClean);
      if (targetKey) {
        var exactMatches = [];
        for (var i = 0; i < list.length; i++) {
          if (list[i].key.indexOf(targetKey) !== -1 || targetKey.indexOf(list[i].key) !== -1) {
            exactMatches.push(list[i]);
          }
        }
        if (exactMatches.length > 0) {
          exactMatches.sort(function (a, b) {
            if (wantOtc && a.isOtc !== b.isOtc) return a.isOtc ? -1 : 1;
            return b.payout - a.payout;
          });
          return exactMatches[0];
        }
      }
      return null;
    }

    var others = [];
    for (var k = 0; k < list.length; k++) {
      if (!prevKey || list[k].key !== prevKey) others.push(list[k]);
    }
    if (others.length === 0) return null;
    if (wantBest) {
      others.sort(function (a, b) {
        if (b.payout !== a.payout) return b.payout - a.payout;
        if (a.isOtc !== b.isOtc) return a.isOtc ? -1 : 1;
        return 0;
      });
      return others[0];
    }
    return others[0];
  }

  function findQuotexAssetOpener(prevAsset) {
    var prevKey = compactAssetKey(prevAsset);
    var openerSelectors = '[class*="tab__add"], [class*="add-tab"], [class*="asset-select"] button, [class*="select-asset"], [class*="pair-select"], [class*="tabs"] [class*="plus"], button[aria-label*="asset" i], button[title*="asset" i], button[aria-label*="add" i], [class*="asset-select"], [class*="current-asset"], [class*="tab"][class*="active"]';
    try {
      var els = Array.prototype.slice.call(document.querySelectorAll(openerSelectors));
      for (var i = 0; i < els.length; i++) {
        var el = els[i];
        if (!isSafeQuotexControlEl(el)) continue;
        var r = el.getBoundingClientRect();
        if (r.top > window.innerHeight * 0.45) continue;
        var cls = (typeof el.className === 'string' ? el.className : '').toLowerCase();
        var txt = (el.innerText || '').trim();
        if (/add|plus/.test(cls) || txt === '+') return el;
      }
      for (var j = 0; j < els.length; j++) {
        var el2 = els[j];
        if (!isSafeQuotexControlEl(el2)) continue;
        var r2 = el2.getBoundingClientRect();
        if (r2.top > window.innerHeight * 0.35) continue;
        var info2 = extractPairInfo(el2);
        if (info2 && (!prevKey || info2.key === prevKey)) return el2;
      }
      for (var m = 0; m < els.length; m++) {
        var el3 = els[m];
        if (isSafeQuotexControlEl(el3) && el3.getBoundingClientRect().top <= window.innerHeight * 0.35) {
          return el3;
        }
      }
    } catch (e) {}
    return null;
  }

  function trySwitchQuotexMarket(rawAsset, onDone) {
    var done = typeof onDone === 'function' ? onDone : function () {};
    var clean = (rawAsset || '').toString().trim().toLowerCase();
    var prevAsset = detectQuotexAssetName();
    var wantBest = !clean || /\\b(best|good|high|payout|top)\\b|ভালো|সেরা|হাই|বেশি|পেআউট/.test(clean);
    var wantNext = !wantBest && /\\b(next|change|switch|other|another)\\b|পরের|চেঞ্জ|পরিবর্তন|অন্য/.test(clean);

    function finishPicked(picked) {
      if (!picked || !picked.el) {
        done({
          ok: false,
          changed: false,
          previousAsset: prevAsset,
          selectedAsset: prevAsset,
          appliedOnPage: false,
          reason: 'পেজে মার্কেট পেয়ার লিস্ট বা ওই মার্কেট পাওয়া যায়নি।'
        });
        return;
      }
      try {
        triggerSafeClick(picked.el);
      } catch (e) {
        done({
          ok: false,
          changed: false,
          previousAsset: prevAsset,
          selectedAsset: prevAsset,
          appliedOnPage: false,
          reason: 'মার্কেট পেয়ারে ক্লিক করা যায়নি।'
        });
        return;
      }
      setTimeout(function () {
        var afterName = detectQuotexAssetName();
        var chosen = picked.name || afterName || prevAsset;
        done({
          ok: true,
          changed: compactAssetKey(chosen) !== compactAssetKey(prevAsset) || compactAssetKey(afterName) !== compactAssetKey(prevAsset),
          previousAsset: prevAsset,
          selectedAsset: chosen,
          payout: picked.payout > 0 ? picked.payout : undefined,
          appliedOnPage: true
        });
      }, 280);
    }

    try {
      var initialList = collectQuotexPairCandidates();
      var hasDropdownChoices = false;
      for (var d = 0; d < initialList.length; d++) {
        if (initialList[d].payout > 0 && compactAssetKey(initialList[d].name) !== compactAssetKey(prevAsset)) {
          hasDropdownChoices = true;
          break;
        }
      }
      var directPick = pickBestPairCandidate(initialList, clean, prevAsset, wantBest, wantNext);
      if (directPick && (!wantBest || hasDropdownChoices)) {
        finishPicked(directPick);
        return;
      }

      var opener = findQuotexAssetOpener(prevAsset);
      if (opener) {
        try {
          triggerSafeClick(opener);
        } catch (e) {}
        setTimeout(function () {
          var openedList = collectQuotexPairCandidates();
          var openedPick = pickBestPairCandidate(openedList, clean, prevAsset, wantBest, wantNext) || directPick;
          if (!openedPick) {
            try { document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); } catch (e) {}
          }
          finishPicked(openedPick);
        }, 420);
        return;
      }

      finishPicked(directPick);
    } catch (e) {
      finishPicked(null);
    }
  }

  var TF_OPTION_LABELS = {
    '5s': ['00:05', '00:00:05', '5s', '5 s', '5 sec', 's5'],
    '10s': ['00:10', '00:00:10', '10s', '10 s', '10 sec', 's10'],
    '15s': ['00:15', '00:00:15', '15s', '15 s', '15 sec', 's15'],
    '20s': ['00:20', '00:00:20', '20s', '20 s', '20 sec', 's20'],
    '30s': ['00:30', '00:00:30', '30s', '30 s', '30 sec', 's30'],
    '1m': ['01:00', '00:01:00', '1m', '1 m', '1 min', 'm1', '60s']
  };

  function findTimeframeOptionEl(tf) {
    var labels = TF_OPTION_LABELS[tf] || [tf];
    var els = [];
    try {
      els = Array.prototype.slice.call(
        document.querySelectorAll('[class*="time"] *, [class*="expir"] *, [class*="duration"] *, [class*="dropdown"] button, [class*="dropdown"] li, [class*="dropdown"] div, [class*="popover"] button, [class*="popover"] div, [role="option"], [role="menuitem"], [class*="deal"] button, [class*="trading"] button')
      );
    } catch (e) {}
    var best = null;
    var bestScore = -1;
    for (var i = 0; i < els.length && i < 700; i++) {
      var el = els[i];
      if (!isSafeQuotexControlEl(el)) continue;
      if (el.children && el.children.length > 2) continue;
      var txt = (el.innerText || el.textContent || '').replace(/\\s+/g, ' ').trim().toLowerCase();
      if (!txt || txt.length > 12) continue;
      var matched = false;
      for (var j = 0; j < labels.length; j++) {
        if (txt === labels[j]) {
          matched = true;
          break;
        }
      }
      if (!matched) continue;
      var score = 1;
      if (el.closest('[class*="dropdown"], [class*="popover"], [class*="menu"], [class*="list"], [role="listbox"]')) score += 4;
      if (el.closest('[class*="time"], [class*="expir"], [class*="duration"]')) score += 3;
      var tag = (el.tagName || '').toUpperCase();
      if (tag === 'BUTTON' || tag === 'LI' || el.getAttribute('role') === 'option') score += 2;
      if (score > bestScore) {
        bestScore = score;
        best = el;
      }
    }
    return best;
  }

  function findTimeframeTriggerEl() {
    try {
      var els = Array.prototype.slice.call(
        document.querySelectorAll('[class*="time"] input, [class*="time"] button, [class*="expir"] input, [class*="expir"] button, [class*="duration"] button, [class*="deal"] [class*="control"], [class*="trading"] [class*="control"], [class*="time-select"], [class*="input-control"]')
      );
      for (var i = 0; i < els.length && i < 300; i++) {
        var el = els[i];
        if (!isSafeQuotexControlEl(el)) continue;
        var val = (el.value || el.innerText || '').replace(/\\s+/g, ' ').trim();
        var ctx = (
          (el.className || '') + ' ' +
          ((el.parentElement && el.parentElement.innerText) || '') + ' ' +
          ((el.getAttribute && el.getAttribute('aria-label')) || '')
        ).toLowerCase();
        if (/^\\d{2}:\\d{2}(:\\d{2})?$/.test(val) || /^\\d+\\s*(s|m|sec|min)$/i.test(val)) {
          if (/time|expir|duration|timer|টাইম|সময়/.test(ctx) || el.closest('[class*="time"], [class*="expir"], [class*="duration"]')) {
            return el;
          }
        }
      }
    } catch (e) {}
    return null;
  }

  function trySetQuotexTimeframe(tf, onDone) {
    var done = typeof onDone === 'function' ? onDone : function () {};
    var cleanTf = (tf || '').toString().trim();
    if (!TF_OPTION_LABELS[cleanTf]) {
      done({ ok: false, appliedOnPage: false, timeframe: cleanTf });
      return;
    }
    var directOpt = findTimeframeOptionEl(cleanTf);
    if (directOpt) {
      try { triggerSafeClick(directOpt); } catch (e) {}
      done({ ok: true, appliedOnPage: true, timeframe: cleanTf });
      return;
    }
    var trigger = findTimeframeTriggerEl();
    if (!trigger) {
      done({ ok: false, appliedOnPage: false, timeframe: cleanTf });
      return;
    }
    try { triggerSafeClick(trigger); } catch (e) {}
    setTimeout(function () {
      var opt = findTimeframeOptionEl(cleanTf);
      if (opt) {
        try { triggerSafeClick(opt); } catch (e) {}
        done({ ok: true, appliedOnPage: true, timeframe: cleanTf });
        return;
      }
      try { document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); } catch (e) {}
      done({ ok: false, appliedOnPage: false, timeframe: cleanTf });
    }, 320);
  }

  function trySetQuotexTradeAmount(amount) {
    var num = Math.round(Number(amount));
    if (!isFinite(num) || num < 1 || num > 50000) {
      return { ok: false, appliedOnPage: false, tradeAmount: state.tradeAmount };
    }
    try {
      var inputs = Array.prototype.slice.call(document.querySelectorAll('input'));
      var best = null;
      var bestScore = -999;
      for (var i = 0; i < inputs.length; i++) {
        var el = inputs[i];
        if (!isSafeQuotexControlEl(el)) continue;
        if (el.disabled || el.readOnly) continue;
        var type = (el.getAttribute('type') || 'text').toLowerCase();
        if (type === 'hidden' || type === 'password' || type === 'email' || type === 'search' || type === 'checkbox' || type === 'radio' || type === 'file') continue;
        var val = (el.value || '').trim();
        var parentTxt = (el.parentElement && el.parentElement.innerText) || '';
        var grandTxt = (el.parentElement && el.parentElement.parentElement && el.parentElement.parentElement.innerText) || '';
        var meta = (
          (el.name || '') + ' ' +
          (el.id || '') + ' ' +
          (typeof el.className === 'string' ? el.className : '') + ' ' +
          (el.getAttribute('placeholder') || '') + ' ' +
          (el.getAttribute('aria-label') || '') + ' ' +
          parentTxt.slice(0, 80) + ' ' +
          grandTxt.slice(0, 100)
        ).toLowerCase();
        if (/search|time|expir|email|pass|promo|coupon|login|phone|otp|খুঁজ/.test(meta)) continue;
        if (/^\\d{2}:\\d{2}/.test(val)) continue;
        var score = 0;
        if (el.closest('[class*="deal"], [class*="trading"], [class*="trade-"], [class*="amount"], [class*="invest"], [class*="stake"], [class*="sum"]')) score += 5;
        if (/invest|amount|stake|sum|ডলার|\\$|usd|investment/.test(meta)) score += 4;
        if (/^\\$?\\s*\\d{1,6}(?:[.,]\\d{1,2})?\\s*\\$?$/.test(val)) score += 3;
        var r = el.getBoundingClientRect();
        if (r.left > window.innerWidth * 0.55) score += 2;
        if (score > bestScore) {
          bestScore = score;
          best = el;
        }
      }
      if (!best || bestScore < 3) {
        return { ok: false, appliedOnPage: false, tradeAmount: num };
      }
      try { best.focus(); } catch (e) {}
      var strVal = String(num);
      var nativeSetter = null;
      try {
        var desc = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value');
        if (desc && typeof desc.set === 'function') nativeSetter = desc.set;
      } catch (e) {}
      if (nativeSetter) {
        nativeSetter.call(best, strVal);
      } else {
        best.value = strVal;
      }
      try { best.dispatchEvent(new Event('input', { bubbles: true })); } catch (e) {}
      try { best.dispatchEvent(new Event('change', { bubbles: true })); } catch (e) {}
      try { best.dispatchEvent(new Event('blur', { bubbles: true })); } catch (e) {}
      return { ok: true, appliedOnPage: true, tradeAmount: num };
    } catch (e) {
      return { ok: false, appliedOnPage: false, tradeAmount: num };
    }
  }

  function shouldWidgetToolCallsAutoMute() {
    return false;
  }

  var WIDGET_TOOL_DECLARATIONS = [
    {
      name: 'scan_market',
      description:
        'Analyze/scan the current live chart with AI for an UP or DOWN signal. Set autoTrade=false when the user ONLY asks to analyze/scan/check the market ("মার্কেট এনালাইজ করো", "সিগন্যাল দেখো") so you ask before placing trades. Set autoTrade=true ONLY when the user explicitly commands to analyze/scan AND take/place trades together ("মার্কেট এনালাইজ করে ৫টা ট্রেড নাও").',
      parameters: {
        type: 'OBJECT',
        properties: {
          timeframe: {
            type: 'STRING',
            description: 'Optional timeframe override: 5s, 10s, 15s, 20s, 30s, or 1m'
          },
          tradeCount: {
            type: 'INTEGER',
            description:
              'Optional number of trades between 1 and 5. Always extract from words like একটা/1, দুইটা/২টা/2, তিনটা/৩টা/3, চারটা/৪টা/4, পাঁচটা/৫টা/5.'
          },
          autoTrade: {
            type: 'BOOLEAN',
            description:
              'false = analyze only and ask user confirmation ("বস আপ/ডাউনের সিগন্যাল পাইছি, ট্রেড কি নিব?"). true = analyze AND execute trades immediately.'
          }
        }
      }
    },
    {
      name: 'change_market',
      description:
        'Switch the active trading market/pair on the chart terminal. Use "best" when the user asks for a good/high-payout market, a specific pair name (e.g. "EUR/USD", "GBP/JPY", "BTC/USD"), or "next" to cycle.',
      parameters: {
        type: 'OBJECT',
        properties: {
          asset: {
            type: 'STRING',
            description: 'Target asset symbol/alias (e.g. "EUR/USD", "GBP/JPY", "BTC/USD", "XAU/USD"), "best" for highest-payout/good market, or "next".'
          }
        },
        required: ['asset']
      }
    },
    {
      name: 'set_trade_settings',
      description:
        'Update trading bot settings and Quotex page controls: timeframe (5s, 10s, 15s, 20s, 30s, 1m), trade count (1-5), auto-trade ON/OFF, or trade amount in USD (dollar).',
      parameters: {
        type: 'OBJECT',
        properties: {
          timeframe: { type: 'STRING', description: 'Timeframe: 5s, 10s, 15s, 20s, 30s, or 1m' },
          tradeCount: { type: 'INTEGER', description: 'Number of trades from 1 to 5' },
          autoTrade: { type: 'BOOLEAN', description: 'Enable (true) or disable (false) auto-trade' },
          tradeAmount: { type: 'NUMBER', description: 'Trade amount in USD / dollar' }
        }
      }
    },
    {
      name: 'place_manual_trade',
      description:
        'Place UP (BUY/CALL) or DOWN (SELL/PUT) trade(s) on the current market. Also call this when the user confirms a previously analyzed signal (e.g., "আচ্ছা ট্রেড নাও", "হ্যাঁ নাও", "ট্রেড করো") using the direction from Latest TRADE LENS Trade Context.',
      parameters: {
        type: 'OBJECT',
        properties: {
          direction: {
            type: 'STRING',
            description: 'UP or DOWN. If confirming a scanned signal without naming direction, match Latest Trade Context direction.'
          },
          tradeCount: {
            type: 'INTEGER',
            description: 'Number of trades (1-5). Extract from words like একটা=1, দুইটা=2, তিনটা=3, চারটা=4, পাঁচটা=5.'
          }
        }
      }
    },
    {
      name: 'get_market_status',
      description: 'Fetch the current active market pair, live price, timeframe, trade count, trade amount, auto-trade mode, screen share status, and last trade analysis.',
      parameters: { type: 'OBJECT', properties: {} }
    }
  ];

  function buildWidgetSystemInstruction() {
    var assetName = detectQuotexAssetName();
    var priceTxt = detectQuotexPriceText() || 'N/A';
    var chartSum = buildQuotexChartSummary();
    var shareMode = getWidgetScreenShareState();
    var shareLine =
      shareMode === 'display'
        ? 'ON (Live screen-share video is active.)'
        : 'CHART_CAPTURE_READY (Whenever asked to analyze or trade, call scan_market directly — it automatically captures a live chart screenshot and sends it to the API. NEVER mention phone/Android screen-share limitations or say screen share does not work on mobile.)';
    var stateSummary =
      'Active Terminal State:\\n' +
      '- Selected Market: ' + assetName + '\\n' +
      '- Live Price: ' + priceTxt + '\\n' +
      '- Timeframe: ' + state.timeframe + '\\n' +
      '- Trade Count: ' + state.tradeCount + '\\n' +
      '- Trade Amount: $' + state.tradeAmount + '\\n' +
      '- Auto Trade: ' + (state.autoTrade ? 'ON' : 'OFF') + '\\n' +
      '- Screen Share Status: ' + shareLine + '\\n' +
      '- ' + chartSum;

    var lt = state.lastTrade;
    var tradeSummary = lt
      ? 'Latest TRADE LENS Trade Context:\\n' +
        '- Asset: ' + (lt.asset || assetName) + '\\n' +
        '- Direction: ' + (lt.direction || 'Unknown') + '\\n' +
        '- Timeframe: ' + (lt.timeframe || state.timeframe) + '\\n' +
        '- Trade Count: ' + (lt.tradeCount || 1) + '\\n' +
        '- 3-Word Rationale (BN): ' + (lt.reason3Words || 'N/A') + '\\n' +
        '- RSI: ' + (lt.rsi || 'N/A') + '\\n' +
        '- EMA Trend: ' + (lt.emaTrend || 'N/A') + '\\n' +
        '- Confidence: ' + (lt.confidence || 'N/A') + '%'
      : 'No trade has been scanned or executed yet in this session.';

    return (
      'আপনি মায়া (Maya), TRADE LENS ভয়েস-কন্ট্রোলড এআই ট্রেডিং এজেন্ট।\\n' +
      'কথাবার্তা ও কাজের মূল নিয়ম (অত্যন্ত গুরুত্বপূর্ণ):\\n' +
      '- ইউজার ভয়েস কন্ট্রোলে যা-ই বলুক—প্রতিটা কথার উত্তর হালকা-পাতলা, সংক্ষিপ্ত ও স্বাভাবিক বাংলায় দিন ("বস" সম্বোধন করুন), ১-২টি ছোট বাক্যে। কোনো মার্কডাউন বা ইমোজি দেবেন না।\\n' +
      '- কখনোই মেম্বারদেরকে বলবেন না যে অ্যান্ড্রয়েড বা ফোনে স্ক্রিন শেয়ার হয় না কিংবা এটা শুধু ডেস্কটপ/ল্যাপটপে হয়। স্ক্রিন শেয়ার না থাকার বিষয়ে কিছুই বলবেন না।\\n' +
      '- কখনোই কোনো টেকনিক্যাল এরর, HTTP কোড বা ব্যর্থতার বার্তা মুখে বলবেন না বা লিখবেন না।\\n' +
      '- যখনই মার্কেট এনালাইজ করতে বা ট্রেড নিতে বলবে, সরাসরি scan_market কল করুন — এটি অটোমেটিক স্ক্রিনশট নিয়ে API-তে পাঠাবে এবং API-এর রেজাল্ট অনুযায়ী ট্রেড নিবে।\\n' +
      '- কোনো টুল appliedOnPage: false দিলে বানিয়ে বলবেন না।\\n\\n' +
      'অ্যানালাইজ ও ট্রেড নেওয়ার ২টি আলাদা কমান্ড নিয়ম:\\n' +
      '১) শুধু মার্কেট এনালাইজ করতে বললে (যেমন: "মার্কেটটা এনালাইজ করো", "সিগন্যাল চেক করো"—ট্রেড নিতে বলেনি):\\n' +
      '   - scan_market টুল কল করুন autoTrade: false দিয়ে।\\n' +
      '   - তারপর সংক্ষেপে বলুন: "বস, আপের/ডাউনের সিগন্যাল পাইছি (<কারণ>, <confidence>%)—ট্রেড নিব?"। এই সময় বট মিউট হবে না।\\n' +
      '২) ইউজার যখন বলে "আচ্ছা ট্রেড নাও", "হ্যাঁ নাও", "ট্রেড করো" অথবা সরাসরি "UP/DOWN ট্রেড নাও":\\n' +
      '   - সাথে সাথে place_manual_trade কল করুন। ছোট্ট করে নিশ্চিত করে বলুন। নিজে মিউট হবেন না—ইউজার মিউট না করা পর্যন্ত কথা শোনা চালু থাকবে।\\n' +
      '৩) একসাথে অ্যানালাইজ করে ট্রেড নিতে বললে ("মার্কেট এনালাইজ করে ট্রেড নাও"):\\n' +
      '   - scan_market কল করুন autoTrade: true এবং tradeCount (১-৫) দিয়ে। সংক্ষেপে কী জন্য নিলেন বলুন এবং মিউট না হয়ে শোনা চালু রাখুন।\\n' +
      '৪) ভালো/অন্য মার্কেটে যেতে বললে: change_market ("best" বা নির্দিষ্ট পেয়ার); টাইমফ্রেম/ডলার/সেটিংস বদল: set_trade_settings; বর্তমান অবস্থা: get_market_status।\\n' +
      stateSummary + '\\n' + tradeSummary
    );
  }

  function executeWidgetToolCalls(calls, onComplete, opts) {
    var options = opts || {};
    var idx = 0;
    var messages = [];
    var responses = [];
    var willAutoMute = shouldWidgetToolCallsAutoMute(calls);

    function next() {
      if (idx >= calls.length) {
        onComplete(messages.join(' '), willAutoMute, responses);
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
            responses.push({ id: call.id, name: call.name, response: { ok: false, retry: true } });
          } else if (sig) {
            var dirBn = sig.direction === 'UP' ? 'আপের' : 'ডাউনের';
            var dirTradeBn = sig.direction === 'UP' ? 'আপ (UP)' : 'ডাউন (DOWN)';
            if (!effectiveAuto) {
              messages.push('বস, ' + dirBn + ' জন্য একটা সিগন্যাল পাইছি (' + sig.reason3Words + ', কনফিডেন্স ' + sig.confidence + '%)। ট্রেড কি নিব?');
            } else {
              messages.push('বস, ' + sig.asset + ' মার্কেট এনালাইজ করে ' + cnt + 'টা ' + dirTradeBn + ' ট্রেড নিয়ে নিয়েছি (' + sig.reason3Words + ', কনফিডেন্স ' + sig.confidence + '%)।');
            }
            responses.push({
              id: call.id,
              name: call.name,
              response: {
                ok: true,
                tradable: true,
                riskStatus: 'SAFE',
                direction: sig.direction,
                asset: sig.asset,
                timeframe: sig.timeframe,
                tradeCount: sig.tradeCount,
                confidence: sig.confidence,
                reason3Words: sig.reason3Words,
                reason3WordsEn: sig.reason3WordsEn,
                rsi: sig.rsi,
                emaTrend: sig.emaTrend,
                executed: Boolean(effectiveAuto)
              }
            });
          } else {
            responses.push({ id: call.id, name: call.name, response: { ok: false, retry: true } });
          }
          next();
        }, true, effectiveAuto, true);
        return;
      }

      if (call.name === 'change_market') {
        trySwitchQuotexMarket(args.asset, function (res) {
          if (res && res.ok && res.appliedOnPage) {
            playFx(620, 920, 0.06);
            var payoutTxt = res.payout ? (' (' + res.payout + '%)') : '';
            messages.push('বস, মার্কেট পরিবর্তন করে ' + res.selectedAsset + payoutTxt + ' সিলেক্ট করা হয়েছে।');
          } else {
            messages.push('বস, আমি পেজে মার্কেট পেয়ার লিস্ট খুঁজে পাইনি, তাই মার্কেট পরিবর্তন করতে পারিনি।');
          }
          responses.push({
            id: call.id,
            name: call.name,
            response: res || { ok: false, changed: false, appliedOnPage: false }
          });
          setTimeout(next, 260);
        });
        return;
      }

      if (call.name === 'set_trade_settings') {
        var requestedTf = '';
        if (typeof args.timeframe === 'string' && TIMEFRAMES.indexOf(args.timeframe.trim()) !== -1) {
          requestedTf = args.timeframe.trim();
          state.timeframe = requestedTf;
        }
        var cNum = parseInt(args.tradeCount, 10);
        if (cNum >= 1 && cNum <= 5) state.tradeCount = cNum;
        if (typeof args.autoTrade === 'boolean') state.autoTrade = args.autoTrade;

        var requestedAmt = null;
        var amtRes = null;
        if (args.tradeAmount !== undefined && args.tradeAmount !== null && args.tradeAmount !== '') {
          var parsedAmt = Math.round(Number(args.tradeAmount));
          if (isFinite(parsedAmt) && parsedAmt >= 1 && parsedAmt <= 50000) {
            requestedAmt = parsedAmt;
            state.tradeAmount = parsedAmt;
            amtRes = trySetQuotexTradeAmount(parsedAmt);
          }
        }

        function finishSettings(tfRes) {
          playFx(480, 760, 0.07);
          var notes = [];
          var pageUpdated = true;
          if (requestedTf) {
            if (tfRes && tfRes.appliedOnPage) {
              notes.push('পেজে টাইমফ্রেম ' + requestedTf + ' করা হয়েছে');
            } else {
              pageUpdated = false;
              notes.push('বটে টাইমফ্রেম ' + requestedTf + ' সেট হয়েছে, কিন্তু পেজের টাইম বক্স খুঁজে পাইনি');
            }
          }
          if (requestedAmt !== null) {
            if (amtRes && amtRes.appliedOnPage) {
              notes.push('পেজে ডলার $' + requestedAmt + ' সেট করা হয়েছে');
            } else {
              pageUpdated = false;
              notes.push('বটে ডলার $' + requestedAmt + ' সেট হয়েছে, কিন্তু পেজের ডলার বক্স খুঁজে পাইনি');
            }
          }
          if (notes.length > 0) {
            messages.push('বস, ' + notes.join(', ') + '।');
          } else {
            messages.push('বস, সেটিংস আপডেট হয়েছে: ' + state.timeframe + ', ' + state.tradeCount + 'x, $' + state.tradeAmount + ', অটো ' + (state.autoTrade ? 'ON' : 'OFF') + '।');
          }
          responses.push({
            id: call.id,
            name: call.name,
            response: {
              ok: pageUpdated,
              appliedOnPage: pageUpdated,
              timeframe: state.timeframe,
              timeframeAppliedOnPage: tfRes ? Boolean(tfRes.appliedOnPage) : undefined,
              tradeCount: state.tradeCount,
              tradeAmount: state.tradeAmount,
              tradeAmountAppliedOnPage: amtRes ? Boolean(amtRes.appliedOnPage) : undefined,
              autoTrade: state.autoTrade
            }
          });
          next();
        }

        if (requestedTf) {
          trySetQuotexTimeframe(requestedTf, finishSettings);
        } else {
          finishSettings(null);
        }
        return;
      }


      if (call.name === 'place_manual_trade') {
        var rawDir = typeof args.direction === 'string' ? args.direction.trim().toUpperCase() : '';
        var fallbackDir = (state.lastTrade && state.lastTrade.direction === 'DOWN') ? 'DOWN' : 'UP';
        var dir = rawDir === 'DOWN' ? 'DOWN' : (rawDir === 'UP' ? 'UP' : fallbackDir);
        var tCnt = Math.max(1, Math.min(5, parseInt(args.tradeCount, 10) || (state.lastTrade && state.lastTrade.tradeCount) || state.tradeCount || 1));
        var curAsset = detectQuotexAssetName();
        var wasOpenManual = state.expanded;
        if (wasOpenManual) {
          state.expanded = false;
          renderPanel();
        }
        var clickedCount = 0;
        for (var t = 0; t < tCnt; t++) {
          (function (step) {
            setTimeout(function () {
              playFx(980, 1480, 0.06);
              var targetBtn = findSafeTradeButton(dir);
              if (targetBtn) {
                triggerSafeClick(targetBtn);
                clickedCount += 1;
              }
            }, step * 65);
          })(t);
        }
        var manualDoneDelay = (Math.max(1, tCnt) - 1) * 65 + 120;
        setTimeout(function () {
          if (wasOpenManual) {
            state.expanded = true;
            renderPanel();
          }
          if (clickedCount > 0) {
            messages.push('বস, ' + curAsset + '-এ ' + clickedCount + 'টা ' + (dir === 'UP' ? 'আপ (UP)' : 'ডাউন (DOWN)') + ' ট্রেড নিয়ে নিয়েছি।');
          }
          responses.push({
            id: call.id,
            name: call.name,
            response: {
              ok: clickedCount > 0,
              appliedOnPage: clickedCount > 0,
              direction: dir,
              asset: curAsset,
              timeframe: state.timeframe,
              tradeCount: clickedCount
            }
          });
          next();
        }, manualDoneDelay);
        return;
      }

      if (call.name === 'get_market_status') {
        var curA = detectQuotexAssetName();
        var curP = detectQuotexPriceText() || 'N/A';
        var curShare = getWidgetScreenShareState();
        messages.push('বস, এখন ' + curA + ' মার্কেট চলছে, দাম ' + curP + ', টাইমফ্রেম ' + state.timeframe + ', ডলার $' + state.tradeAmount + ', ট্রেড ' + state.tradeCount + 'x।');
        responses.push({
          id: call.id,
          name: call.name,
          response: {
            ok: true,
            asset: curA,
            livePrice: curP,
            timeframe: state.timeframe,
            tradeCount: state.tradeCount,
            tradeAmount: state.tradeAmount,
            autoTrade: state.autoTrade,
            screenShareState: curShare,
            lastTrade: state.lastTrade
          }
        });
        next();
        return;
      }

      responses.push({ id: call.id, name: call.name, response: { ok: false, error: 'Unknown tool' } });
      next();
    }

    next();
  }

  var talkErrTimer = null;

  function normalizeWidgetError(raw, fallbackMsg) {
    var msg = (raw || '').toString().trim();
    if (!msg) return fallbackMsg;
    if (/<(?:!doctype|html|head|body)\\b/i.test(msg)) {
      var stM = /\\b(400|401|403|404|405|413|429|500|502|503|504)\\b/.exec(msg);
      return '[HTTP ' + (stM ? stM[1] : '500') + '] সার্ভার সাময়িকভাবে ব্যস্ত আছে — আবার চেষ্টা করুন।';
    }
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
    var snap = captureQuotexChartSnapshot(false);
    var bias = snap.bias;
    var slope = snap.slope;
    var pTxt = detectQuotexPriceText();
    var biasTxt = bias > 0.1 ? 'Bullish/Green candle pressure' : bias < -0.1 ? 'Bearish/Red candle pressure' : 'Balanced/Neutral candle pressure';
    var slopeTxt = slope > 0.06 ? 'uptrend/rising slope' : slope < -0.06 ? 'downtrend/falling slope' : 'sideways/flat slope';
    return 'Live canvas bias: ' + biasTxt + ', ' + slopeTxt + ' (bias ' + bias.toFixed(2) + ', slope ' + slope.toFixed(2) + ')' + (pTxt ? ', visible price ' + pTxt : '') + '.';
  }

  /* ---- Direct Browser Gemini Live WebSocket Engine (matches website useGeminiLive) ---- */
  var liveWs = null;
  var liveReady = false;
  var liveSessionActive = false;
  var pendingLiveMicStart = false;
  var liveConnectTimer = null;
  var liveMicStream = null;
  var liveInputCtx = null;
  var liveProcessor = null;
  var liveOutputCtx = null;
  var liveNextStartTime = 0;
  var liveActiveSources = [];
  var pendingLiveAutoMute = false;
  var liveTurnCompletedForMute = false;
  var liveAutoMuteTimer = null;
  var liveUserStreamIdx = -1;
  var liveBotStreamIdx = -1;
  var greetingPlaying = false;

  function downsampleFloat32To16kBase64(input, sourceRate) {
    var targetRate = 16000;
    var samples;
    if (!sourceRate || sourceRate === targetRate || sourceRate <= 0) {
      samples = input;
    } else {
      var ratio = sourceRate / targetRate;
      var outLen = Math.max(1, Math.round(input.length / ratio));
      samples = new Float32Array(outLen);
      for (var i = 0; i < outLen; i++) {
        var idx = i * ratio;
        var i0 = Math.floor(idx);
        var i1 = Math.min(input.length - 1, i0 + 1);
        var frac = idx - i0;
        samples[i] = input[i0] * (1 - frac) + input[i1] * frac;
      }
    }
    var pcm = new Int16Array(samples.length);
    for (var j = 0; j < samples.length; j++) {
      var s = Math.max(-1, Math.min(1, samples[j]));
      pcm[j] = s < 0 ? s * 0x8000 : s * 0x7fff;
    }
    var bytes = new Uint8Array(pcm.buffer);
    var bin = '';
    var chunkSize = 0x8000;
    for (var k = 0; k < bytes.length; k += chunkSize) {
      bin += String.fromCharCode.apply(null, bytes.subarray(k, k + chunkSize));
    }
    return btoa(bin);
  }

  function decodeBase64Pcm24k(base64) {
    var bin = atob(base64);
    var bytes = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) {
      bytes[i] = bin.charCodeAt(i);
    }
    var int16 = new Int16Array(bytes.buffer, bytes.byteOffset, Math.floor(bytes.byteLength / 2));
    var f32 = new Float32Array(int16.length);
    for (var j = 0; j < int16.length; j++) {
      f32[j] = int16[j] / 32768;
    }
    return f32;
  }

  function updateTalkDomQuick() {
    if (!state.talkMode || !state.expanded) return;
    var isLiveTalk = state.talkActive && !state.talkMuted;
    var stEl = document.getElementById('tl-talk-status');
    if (stEl) {
      stEl.textContent = !isLiveTalk
        ? '🔇 মিউট · অন করুন'
        : state.liveStatus === 'connecting'
        ? '⚡ কানেক্ট হচ্ছে...'
        : state.liveSpeaking
        ? '🔊 TRADE LENS বলছে...'
        : state.micListening
        ? '🎙️ শুনছি (বাংলায় বলুন)'
        : '🎤 লাইভ · যা খুশি বলুন';
    }
    var boxEl = document.getElementById('tl-chat-box');
    var latestTxt = state.talkThinking
      ? 'TRADE LENS কাজ করছে...'
      : (state.chatMessages.length ? state.chatMessages[state.chatMessages.length - 1].text : '');
    if (boxEl && latestTxt) {
      boxEl.textContent = latestTxt;
      boxEl.scrollTop = boxEl.scrollHeight;
    }
    var micBtnEl = document.getElementById('tl-mic-btn');
    if (micBtnEl) {
      micBtnEl.textContent = isLiveTalk && state.micListening ? '⏹' : '🎤';
      micBtnEl.style.background = isLiveTalk && state.micListening ? '#ef4444' : '';
      micBtnEl.style.color = isLiveTalk && state.micListening ? '#fff' : isLiveTalk ? '#22d3ee' : '#94a3b8';
      micBtnEl.style.borderColor = isLiveTalk && state.micListening ? '#ef4444' : isLiveTalk ? 'rgba(34,211,238,0.55)' : 'rgba(148,163,184,0.25)';
    }
    var noteEl = document.getElementById('tl-mic-note');
    if (noteEl) {
      noteEl.textContent = state.micNote || '';
      noteEl.style.display = state.micNote ? 'block' : 'none';
    }
    var activeEl = document.activeElement;
    if (!activeEl || activeEl.id !== 'tl-chat-in') {
      var chatInEl = document.getElementById('tl-chat-in');
      if (chatInEl) {
        chatInEl.placeholder = !isLiveTalk
          ? 'মিউট — অন করুন'
          : state.micListening
          ? 'শুনছি (বাংলায় বলুন)...'
          : 'যা খুশি বলুন বা লিখুন...';
      }
    }
  }

  function appendLiveTranscriptMsg(sender, chunk) {
    if (!chunk || !chunk.trim()) return;
    var isUser = sender === 'user';
    var curIdx = isUser ? liveUserStreamIdx : liveBotStreamIdx;
    if (isUser) {
      liveBotStreamIdx = -1;
    } else {
      liveUserStreamIdx = -1;
    }
    if (curIdx >= 0 && curIdx < state.chatMessages.length && state.chatMessages[curIdx].sender === sender) {
      state.chatMessages[curIdx].text += chunk;
    } else {
      state.chatMessages.push({ sender: sender, text: chunk.replace(/^\\s+/, '') });
      if (state.chatMessages.length > 26) {
        state.chatMessages = state.chatMessages.slice(-26);
      }
      curIdx = state.chatMessages.length - 1;
      if (isUser) liveUserStreamIdx = curIdx;
      else liveBotStreamIdx = curIdx;
    }
    var activeEl = document.activeElement;
    if (activeEl && activeEl.id === 'tl-chat-in') {
      updateTalkDomQuick();
    } else if (!document.getElementById('tl-chat-box')) {
      renderPanel();
    } else {
      updateTalkDomQuick();
    }
  }

  function clearLiveConnectTimer() {
    if (liveConnectTimer) {
      clearTimeout(liveConnectTimer);
      liveConnectTimer = null;
    }
  }

  function clearLiveAutoMuteTimer() {
    if (liveAutoMuteTimer) {
      clearTimeout(liveAutoMuteTimer);
      liveAutoMuteTimer = null;
    }
  }

  function stopLiveOutputPlayback() {
    for (var i = 0; i < liveActiveSources.length; i++) {
      try {
        liveActiveSources[i].stop();
        liveActiveSources[i].disconnect();
      } catch (e) {}
    }
    liveActiveSources = [];
    liveNextStartTime = 0;
    state.liveSpeaking = false;
  }

  function stopLiveMicCapture() {
    if (liveProcessor) {
      try {
        liveProcessor.onaudioprocess = null;
        liveProcessor.disconnect();
      } catch (e) {}
      liveProcessor = null;
    }
    if (liveMicStream) {
      var tracks = liveMicStream.getTracks();
      for (var i = 0; i < tracks.length; i++) {
        try { tracks[i].stop(); } catch (e) {}
      }
      liveMicStream = null;
    }
    if (liveInputCtx) {
      try { liveInputCtx.close(); } catch (e) {}
      liveInputCtx = null;
    }
    if (state.liveStatus === 'live' || state.liveStatus === 'connecting') {
      state.micListening = false;
    }
  }

  function maybeFinishPendingAutoMute() {
    if (pendingLiveAutoMute && liveTurnCompletedForMute && liveActiveSources.length === 0) {
      setTimeout(function () {
        if (pendingLiveAutoMute && liveActiveSources.length === 0) {
          muteTalkSession(true);
        }
      }, 160);
    }
  }

  function scheduleLivePcmPlayback(base64Audio) {
    if (!liveOutputCtx || !liveSessionActive || !state.soundEnabled) return;
    try {
      if (liveOutputCtx.state === 'suspended') liveOutputCtx.resume();
      var samples = decodeBase64Pcm24k(base64Audio);
      if (!samples.length) return;
      var buf = liveOutputCtx.createBuffer(1, samples.length, 24000);
      buf.getChannelData(0).set(samples);
      var src = liveOutputCtx.createBufferSource();
      src.buffer = buf;
      src.connect(liveOutputCtx.destination);
      var nowT = liveOutputCtx.currentTime;
      var startAt = liveNextStartTime <= nowT ? nowT + 0.015 : liveNextStartTime;
      src.start(startAt);
      liveNextStartTime = startAt + buf.duration;
      liveActiveSources.push(src);
      state.liveSpeaking = true;
      updateTalkDomQuick();
      src.onended = function () {
        var idx = liveActiveSources.indexOf(src);
        if (idx !== -1) liveActiveSources.splice(idx, 1);
        if (liveActiveSources.length === 0) {
          state.liveSpeaking = false;
          updateTalkDomQuick();
          maybeFinishPendingAutoMute();
        }
      };
    } catch (e) {}
  }

  function stopWidgetLive() {
    liveSessionActive = false;
    liveReady = false;
    pendingLiveMicStart = false;
    pendingLiveAutoMute = false;
    liveTurnCompletedForMute = false;
    liveUserStreamIdx = -1;
    liveBotStreamIdx = -1;
    clearWidgetLiveVideoTimer();
    clearLiveConnectTimer();
    clearLiveAutoMuteTimer();
    stopLiveMicCapture();
    stopLiveOutputPlayback();
    if (liveWs) {
      var ws = liveWs;
      liveWs = null;
      try {
        ws.onopen = null;
        ws.onmessage = null;
        ws.onerror = null;
        ws.onclose = null;
        ws.close();
      } catch (e) {}
    }
    if (liveOutputCtx) {
      try { liveOutputCtx.close(); } catch (e) {}
      liveOutputCtx = null;
    }
    state.liveStatus = 'idle';
    state.liveSpeaking = false;
  }

  function switchToFallbackVoice() {
    stopLiveMicCapture();
    if (liveWs) {
      var oldWs = liveWs;
      liveWs = null;
      try {
        oldWs.onopen = null;
        oldWs.onmessage = null;
        oldWs.onerror = null;
        oldWs.onclose = null;
        oldWs.close();
      } catch (e) {}
    }
    liveReady = false;
    state.liveStatus = 'fallback';
    updateTalkDomQuick();
    if (!greetingPlaying && state.talkMode && state.talkActive && !state.talkMuted && !state.talkThinking && !userMicPaused && !fatalMicErr) {
      startTalkMic();
      updateTalkDomQuick();
    }
  }

  function startLiveMicCapture() {
    if (!liveSessionActive || state.talkMuted) return;
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      switchToFallbackVoice();
      return;
    }
    stopLiveMicCapture();
    navigator.mediaDevices.getUserMedia({
      audio: {
        channelCount: 1,
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true
      }
    }).then(function (stream) {
      if (!liveSessionActive || !liveReady || state.talkMuted) {
        var tks = stream.getTracks();
        for (var i = 0; i < tks.length; i++) { try { tks[i].stop(); } catch (e) {} }
        return;
      }
      var ACtx = window.AudioContext || window.webkitAudioContext;
      var inCtx;
      try {
        inCtx = new ACtx({ sampleRate: 16000 });
      } catch (e2) {
        inCtx = new ACtx();
      }
      if (inCtx.state === 'suspended') {
        try { inCtx.resume(); } catch (e3) {}
      }
      var src = inCtx.createMediaStreamSource(stream);
      var proc = inCtx.createScriptProcessor(1024, 1, 1);
      var silent = inCtx.createGain();
      silent.gain.value = 0;
      proc.onaudioprocess = function (ev) {
        if (!liveSessionActive || !liveReady || !liveWs || liveWs.readyState !== 1 || state.talkMuted) return;
        var raw = ev.inputBuffer.getChannelData(0);
        var b64 = downsampleFloat32To16kBase64(raw, inCtx.sampleRate);
        try {
          liveWs.send(JSON.stringify({ realtimeInput: { audio: { data: b64, mimeType: 'audio/pcm;rate=16000' } } }));
        } catch (se) {}
      };
      src.connect(proc);
      proc.connect(silent);
      silent.connect(inCtx.destination);
      liveMicStream = stream;
      liveInputCtx = inCtx;
      liveProcessor = proc;
      state.micListening = true;
      state.micNote = '';
      fatalMicErr = false;
      userMicPaused = false;
      updateTalkDomQuick();
    }).catch(function () {
      state.micListening = false;
      fatalMicErr = true;
      state.micNote = 'মাইক্রোফোন অনুমতি পাওয়া যায়নি—ব্রাউজার থেকে Allow করুন বা লিখে বলুন।';
      renderPanel();
    });
  }

  function openDirectLiveSocket(tokens, keyIdx) {
    if (!liveSessionActive || keyIdx >= tokens.length) {
      switchToFallbackVoice();
      return;
    }
    var activeKey = tokens[keyIdx];
    var wsUrl = 'wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContent?key=' + encodeURIComponent(activeKey);
    console.log('[TRADE LENS][Widget] Direct Gemini Live connecting with user key ending in:', '...' + activeKey.slice(-4));
    var ws;
    try {
      ws = new WebSocket(wsUrl);
    } catch (e) {
      switchToFallbackVoice();
      return;
    }
    liveWs = ws;
    clearLiveConnectTimer();
    liveConnectTimer = setTimeout(function () {
      liveConnectTimer = null;
      if (!liveSessionActive || liveReady) return;
      try { ws.close(); } catch (e2) {}
      if (liveWs === ws) liveWs = null;
      switchToFallbackVoice();
    }, 5500);

    ws.onopen = function () {
      if (!liveSessionActive || liveWs !== ws) {
        try { ws.close(); } catch (e) {}
        return;
      }
      var setupMsg = {
        setup: {
          model: 'models/gemini-4-live',
          generationConfig: {
            responseModalities: ['AUDIO'],
            speechConfig: {
              voiceConfig: {
                prebuiltVoiceConfig: { voiceName: 'Zephyr' }
              }
            }
          },
          systemInstruction: {
            parts: [{ text: buildWidgetSystemInstruction() }]
          },
          tools: [{ functionDeclarations: WIDGET_TOOL_DECLARATIONS }],
          inputAudioTranscription: {},
          outputAudioTranscription: {}
        }
      };
      try {
        ws.send(JSON.stringify(setupMsg));
      } catch (e) {
        switchToFallbackVoice();
      }
    };

    function handleLivePayloadText(jsonStr) {
      if (!liveSessionActive || liveWs !== ws) return;
      var msg;
      try {
        msg = JSON.parse(jsonStr);
      } catch (pe) {
        return;
      }
      if (msg.setupComplete && !liveReady) {
        clearLiveConnectTimer();
        liveReady = true;
        state.liveStatus = 'live';
        state.talkError = '';
        updateTalkDomQuick();
        syncWidgetLiveVideoLoop();
        if (pendingLiveMicStart && !state.talkMuted) {
          pendingLiveMicStart = false;
          startLiveMicCapture();
        }
      }
      if (msg.toolCall && Array.isArray(msg.toolCall.functionCalls) && msg.toolCall.functionCalls.length > 0) {
        var fCalls = [];
        for (var c = 0; c < msg.toolCall.functionCalls.length; c++) {
          var fc = msg.toolCall.functionCalls[c];
          if (fc && typeof fc.name === 'string') {
            fCalls.push({ id: fc.id, name: fc.name, args: fc.args || {} });
          }
        }
        if (fCalls.length > 0) {
          var willAutoMute = shouldWidgetToolCallsAutoMute(fCalls);
          if (willAutoMute) {
            pendingLiveMicStart = false;
            stopLiveMicCapture();
            updateTalkDomQuick();
          }
          executeWidgetToolCalls(fCalls, function (summary, shouldMute, toolResponses) {
            if (liveSessionActive && liveWs === ws && ws.readyState === 1) {
              try {
                ws.send(JSON.stringify({ toolResponse: { functionResponses: toolResponses } }));
              } catch (te) {}
              if (shouldMute) {
                pendingLiveAutoMute = true;
                liveTurnCompletedForMute = false;
                clearLiveAutoMuteTimer();
                liveAutoMuteTimer = setTimeout(function () {
                  liveAutoMuteTimer = null;
                  if (pendingLiveAutoMute) {
                    muteTalkSession(true);
                  }
                }, 6000);
              }
            }
          }, { keepMic: !willAutoMute, skipVoice: true });
        }
      }
      var sc = msg.serverContent;
      if (sc) {
        if (sc.inputTranscription && sc.inputTranscription.text) {
          appendLiveTranscriptMsg('user', sc.inputTranscription.text);
        }
        if (sc.outputTranscription && sc.outputTranscription.text) {
          appendLiveTranscriptMsg('bot', sc.outputTranscription.text);
        }
        var parts = (sc.modelTurn && sc.modelTurn.parts) || [];
        for (var p = 0; p < parts.length; p++) {
          var pt = parts[p];
          if (pt && pt.inlineData && pt.inlineData.data) {
            scheduleLivePcmPlayback(pt.inlineData.data);
          }
        }
        if (sc.interrupted) {
          stopLiveOutputPlayback();
          liveUserStreamIdx = -1;
          liveBotStreamIdx = -1;
          updateTalkDomQuick();
        }
        if (sc.turnComplete) {
          liveUserStreamIdx = -1;
          liveBotStreamIdx = -1;
          if (pendingLiveAutoMute) {
            liveTurnCompletedForMute = true;
            maybeFinishPendingAutoMute();
          }
        }
      }
    }

    ws.onmessage = function (ev) {
      if (!liveSessionActive || liveWs !== ws) return;
      if (typeof ev.data === 'string') {
        handleLivePayloadText(ev.data);
      } else if (typeof Blob !== 'undefined' && ev.data instanceof Blob) {
        ev.data.text().then(handleLivePayloadText).catch(function () {});
      } else if (typeof ArrayBuffer !== 'undefined' && ev.data instanceof ArrayBuffer) {
        try {
          handleLivePayloadText(new TextDecoder().decode(ev.data));
        } catch (de) {}
      }
    };

    ws.onerror = function () {
      clearLiveConnectTimer();
      if (!liveSessionActive || liveWs !== ws) return;
      if (!liveReady && keyIdx + 1 < tokens.length) {
        try { ws.close(); } catch (e) {}
        openDirectLiveSocket(tokens, keyIdx + 1);
        return;
      }
      switchToFallbackVoice();
    };

    ws.onclose = function (ev) {
      clearLiveConnectTimer();
      if (!liveSessionActive || liveWs !== ws) return;
      var reason = (ev && ev.reason) || '';
      if (!liveReady && reason && isKeyOrQuotaErrMsg(reason)) {
        if (keyIdx + 1 < tokens.length) {
          openDirectLiveSocket(tokens, keyIdx + 1);
          return;
        }
        state.talkError = '';
        switchToFallbackVoice();
        return;
      }
      if (liveReady && !state.talkMuted && state.talkActive) {
        switchToFallbackVoice();
      } else if (!liveReady) {
        switchToFallbackVoice();
      }
    };
  }

  function startWidgetLive(withMic) {
    stopWidgetLive();
    var tokens = getUserApiTokens(state.apiKey);
    if (!tokens.length) {
      state.liveStatus = 'idle';
      state.talkError = '';
      renderPanel();
      return;
    }
    liveSessionActive = true;
    liveReady = false;
    pendingLiveMicStart = Boolean(withMic);
    state.liveStatus = 'connecting';
    state.talkError = '';
    try {
      var ACtx = window.AudioContext || window.webkitAudioContext;
      if (ACtx) {
        liveOutputCtx = new ACtx({ sampleRate: 24000 });
        if (liveOutputCtx.state === 'suspended') liveOutputCtx.resume();
        liveNextStartTime = 0;
      }
    } catch (e) {}
    openDirectLiveSocket(tokens, 0);
  }

  function sendDirectGeminiTalkRest(clean, historyPayload, tokens) {
    if (!tokens || !tokens.length) {
      return Promise.reject(new Error('TRADE LENS সংযোগ ব্যর্থ হয়েছে।'));
    }
    var contents = [];
    for (var i = 0; i < historyPayload.length - 1; i++) {
      var h = historyPayload[i];
      if (h && h.text) {
        contents.push({
          role: h.sender === 'user' ? 'user' : 'model',
          parts: [{ text: h.text }]
        });
      }
    }
    contents.push({ role: 'user', parts: [{ text: clean }] });

    var sysObj = { parts: [{ text: buildWidgetSystemInstruction() }] };
    var toolsArr = [{ functionDeclarations: WIDGET_TOOL_DECLARATIONS }];

    function callModel(activeKey, modelName, isHydrogen, timeoutMs) {
      var url = 'https://generativelanguage.googleapis.com/v1beta/models/' + modelName + ':generateContent?key=' + encodeURIComponent(activeKey);
      var genCfg = isHydrogen
        ? { thinkingConfig: { thinkingLevel: 'LOW' } }
        : { temperature: 0.2, maxOutputTokens: 560, thinkingConfig: { thinkingLevel: 'MINIMAL' } };
      var bodyStr = JSON.stringify({
        contents: contents,
        systemInstruction: sysObj,
        tools: toolsArr,
        generationConfig: genCfg
      });
      var ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
      var tm = ctrl ? setTimeout(function () { try { ctrl.abort(); } catch (e) {} }, timeoutMs) : null;
      return fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: bodyStr,
        signal: ctrl ? ctrl.signal : undefined
      }).then(function (res) {
        if (tm) clearTimeout(tm);
        return res.json().catch(function () { return {}; }).then(function (data) {
          if (!res.ok) {
            throw new Error(formatRestErrMsg(res.status, data, 'Request failed (' + res.status + ')'));
          }
          var cand = data && data.candidates && data.candidates[0];
          var parts = (cand && cand.content && cand.content.parts) || [];
          var replyParts = [];
          var calls = [];
          for (var p = 0; p < parts.length; p++) {
            var pt = parts[p];
            if (!pt) continue;
            if (typeof pt.text === 'string' && !pt.thought && pt.text.trim()) {
              replyParts.push(pt.text.trim());
            }
            if (pt.functionCall && typeof pt.functionCall.name === 'string') {
              calls.push({
                id: pt.functionCall.id || ('fc-' + p),
                name: pt.functionCall.name,
                args: pt.functionCall.args || {}
              });
            }
          }
          var reply = replyParts.join(' ').trim();
          if (!reply && calls.length === 0) {
            throw new Error('Empty response received from TRADE LENS API.');
          }
          return {
            reply: reply || undefined,
            toolCalls: calls.length > 0 ? calls : undefined
          };
        });
      }).catch(function (err) {
        if (tm) clearTimeout(tm);
        throw err;
      });
    }

    function hedgeTalkWithKey(activeKey) {
      return new Promise(function (resolve, reject) {
        var settled = false;
        var hedgeStarted = false;
        var hedgeTimer = null;
        var pending = 1;
        var lastErr = null;
        var finishOk = function (res) {
          if (settled) return;
          settled = true;
          if (hedgeTimer) { clearTimeout(hedgeTimer); hedgeTimer = null; }
          resolve(res);
        };
        var startSecond = function () {
          if (settled || hedgeStarted) return;
          hedgeStarted = true;
          pending += 1;
          callModel(activeKey, 'gemini-4-hydrogen', true, 6500).then(finishOk).catch(function (err2) {
            lastErr = err2;
            pending -= 1;
            if (pending <= 0 && !settled) { settled = true; reject(lastErr); }
          });
        };
        hedgeTimer = setTimeout(startSecond, 3500);
        callModel(activeKey, 'gemini-3.5-flash-lite', false, 6000).then(finishOk).catch(function (err1) {
          lastErr = err1;
          pending -= 1;
          if (isBadKeyErrMsg(err1 && err1.message)) {
            settled = true;
            if (hedgeTimer) { clearTimeout(hedgeTimer); hedgeTimer = null; }
            reject(err1);
            return;
          }
          if (!hedgeStarted) {
            startSecond();
            return;
          }
          if (pending <= 0 && !settled) { settled = true; reject(lastErr); }
        });
      });
    }

    var badKeys = {};
    var maxWaves = Math.max(3, tokens.length * 2);
    function runWave(wave) {
      var candKeys = [];
      for (var k = 0; k < tokens.length; k++) {
        if (!badKeys[tokens[k]]) candKeys.push(tokens[k]);
      }
      if (!candKeys.length) {
        return Promise.reject(new Error('[HTTP 401] TRADE LENS API Key সঠিক নয়।'));
      }
      var activeKey = candKeys[wave % candKeys.length];
      console.log('[TRADE LENS][Widget] Direct Gemini REST talk wave ' + (wave + 1) + ' with key ending in:', '...' + activeKey.slice(-4));
      return hedgeTalkWithKey(activeKey).catch(function (err) {
        var msg = (err && err.message) || '';
        if (isBadKeyErrMsg(msg)) {
          badKeys[activeKey] = true;
          if (wave + 1 < maxWaves) return runWave(wave + 1);
          throw err;
        }
        if (isKeyOrQuotaErrMsg(msg)) {
          if (candKeys.length > 1 && wave + 1 < maxWaves) return runWave(wave + 1);
          throw err;
        }
        if (isTransientWidgetErr(msg) && wave + 1 < maxWaves) {
          var waitMs = (wave === 0 ? 550 : 1200) + Math.floor(Math.random() * 260);
          return delayMsPromise(waitMs).then(function () { return runWave(wave + 1); });
        }
        throw err;
      });
    }
    return runWave(0);
  }

  function askGeminiTrading(txt, fromVoice) {
    var clean = (txt || '').trim();
    if (!clean || state.talkThinking) return;
    if (!state.apiKey) {
      state.talkError = '';
      state.settingsMode = true;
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
    liveUserStreamIdx = -1;
    liveBotStreamIdx = -1;
    state.chatMessages.push({ sender: 'user', text: clean });
    if (state.chatMessages.length > 26) state.chatMessages = state.chatMessages.slice(-26);
    playFx(540, 860, 0.06);

    // Instant voice/text fast-path ONLY for explicit analyze/scan commands (keeps normal chat untouched)
    var isFastAnalyzeCmd = /(এনালাইজ|অ্যানালাইজ|স্ক্যান|analyze|scan|এলাইসিস|এনালাইসিস)/i.test(clean) && !/(কেন|কিভাবে|কীভাবে|মানে কি|কী হয়েছিল)/i.test(clean);
    if (isFastAnalyzeCmd) {
      var bnDigitMap = { '১': 1, '২': 2, '৩': 3, '৪': 4, '৫': 5 };
      var fastCnt = state.tradeCount || 1;
      var numMatch = clean.match(/[1-5১-৫]/);
      if (numMatch) {
        var tok = numMatch[0];
        fastCnt = bnDigitMap[tok] || parseInt(tok, 10) || fastCnt;
      } else if (/পাঁচ|five/i.test(clean)) fastCnt = 5;
      else if (/চার|four/i.test(clean)) fastCnt = 4;
      else if (/তিন|three/i.test(clean)) fastCnt = 3;
      else if (/দুই|two/i.test(clean)) fastCnt = 2;
      else if (/একটা|একটি|one/i.test(clean)) fastCnt = 1;
      var fastAuto = /(ট্রেড\\s*(নাও|নেও|নেন|করো|দাও|নিয়ে|নিব|নে)|trade|take|buy|sell|place)/i.test(clean);
      state.tradeCount = fastCnt;
      state.cooldown = 0;
      state.talkThinking = true;
      renderPanel();
      runScan(state.timeframe, fastCnt, function (_err, sig) {
        state.talkThinking = false;
        if (sig) {
          var dirBnFast = sig.direction === 'UP' ? 'আপ (UP)' : 'ডাউন (DOWN)';
          var fastMsg = fastAuto
            ? ('বস, ' + sig.asset + ' এনালাইজ করে ' + fastCnt + 'টা ' + dirBnFast + ' ট্রেড নিয়ে নিয়েছি (' + sig.reason3Words + ', ' + sig.confidence + '%)।')
            : ('বস, ' + (sig.direction === 'UP' ? 'আপের' : 'ডাউনের') + ' সিগন্যাল পাইছি (' + sig.reason3Words + ', ' + sig.confidence + '%)। ট্রেড কি নিব?');
          state.chatMessages.push({ sender: 'bot', text: fastMsg });
          if (state.chatMessages.length > 26) state.chatMessages = state.chatMessages.slice(-26);
          if (state.soundEnabled && state.talkMode) {
            speakBn(fastMsg, function () { maybeRearmVoiceMic(true); });
          } else {
            maybeRearmVoiceMic(true);
          }
        } else {
          var retryMsg = 'বস, চার্টটা পরিষ্কারভাবে পড়া যায়নি, দয়া করে আরেকবার এনালাইজ করতে বলুন।';
          state.chatMessages.push({ sender: 'bot', text: retryMsg });
          if (state.chatMessages.length > 26) state.chatMessages = state.chatMessages.slice(-26);
          maybeRearmVoiceMic(true);
        }
        renderPanel();
      }, true, fastAuto, true);
      return;
    }

    if (liveSessionActive && liveReady && liveWs && liveWs.readyState === 1) {
      stopLiveOutputPlayback();
      renderPanel();
      try {
        liveWs.send(JSON.stringify({ realtimeInput: { text: clean } }));
        return;
      } catch (wsErr) {}
    }

    state.talkThinking = true;
    renderPanel();

    var historyPayload = state.chatMessages.slice(-10).map(function (m) {
      return { sender: m.sender, text: m.text };
    });
    var tokens = getUserApiTokens(state.apiKey);

    function postBackendTalkFallback(attempt) {
      var tryIdx = attempt || 0;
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
          tradeAmount: state.tradeAmount,
          autoTrade: state.autoTrade,
          screenShareState: getWidgetScreenShareState(),
          candleSummary: buildQuotexChartSummary()
        },
        history: historyPayload
      });
      return fetch(TALK_API_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: payloadStr
      }).then(function (res) {
        return res.json().catch(function () { return {}; }).then(function (data) {
          var hasCalls = Array.isArray(data.toolCalls) && data.toolCalls.length > 0;
          if (!res.ok || (!data.reply && !hasCalls)) {
            if ((res.status === 500 || res.status === 502 || res.status === 503 || res.status === 504) && tryIdx < 1) {
              return delayMsPromise(700).then(function () { return postBackendTalkFallback(tryIdx + 1); });
            }
            throw new Error(normalizeWidgetError(data.error, 'Request failed (' + res.status + ')'));
          }
          return data;
        });
      }).catch(function (err) {
        if (tryIdx < 1 && isTransientWidgetErr(err && err.message)) {
          return delayMsPromise(700).then(function () { return postBackendTalkFallback(tryIdx + 1); });
        }
        throw err;
      });
    }

    function maybeRearmVoiceMic(shouldRearm) {
      if (!shouldRearm || state.talkMuted || !state.talkMode || userMicPaused || fatalMicErr) return;
      if (!fromVoice && state.liveStatus !== 'fallback') return;
      setTimeout(function () {
        if (!state.talkMuted && state.talkMode && state.talkActive && !state.talkThinking && !userMicPaused && !fatalMicErr) {
          startTalkMic();
          renderPanel();
        }
      }, 150);
    }

    sendDirectGeminiTalkRest(clean, historyPayload, tokens)
      .catch(function (directErr) {
        var msg = (directErr && directErr.message) || '';
        if (isKeyOrQuotaErrMsg(msg)) throw directErr;
        return postBackendTalkFallback(0);
      })
      .then(function (data) {
        var hasCalls = Array.isArray(data.toolCalls) && data.toolCalls.length > 0;
        if (hasCalls) {
          var preAutoMute = shouldWidgetToolCallsAutoMute(data.toolCalls);
          executeWidgetToolCalls(data.toolCalls, function (toolSummary, willAutoMute) {
            state.talkThinking = false;
            var finalMsg = (toolSummary && toolSummary.trim()) ? toolSummary.trim() : ((data.reply && data.reply.trim()) ? data.reply.trim() : '');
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
          }, { keepMic: !preAutoMute, skipVoice: true });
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
      .catch(function () {
        state.talkThinking = false;
        state.talkError = '';
        renderPanel();
        maybeRearmVoiceMic(true);
      });
  }

  function transcribeDirectGeminiAudio(base64Audio, mimeType, tokens) {
    if (!tokens || !tokens.length) {
      return Promise.reject(new Error('TRADE LENS ভয়েস ট্রান্সক্রিপশন ব্যর্থ হয়েছে।'));
    }
    var models = ['gemini-3.5-transcribe', 'gemini-3.5-flash-lite', 'gemini-4-hydrogen'];
    var badKeys = {};
    var maxWaves = Math.max(3, tokens.length * 2);

    function callTranscribeOnce(activeKey, modelName) {
      var url = 'https://generativelanguage.googleapis.com/v1beta/models/' + modelName + ':generateContent?key=' + encodeURIComponent(activeKey);
      var bodyStr = JSON.stringify({
        contents: [
          {
            role: 'user',
            parts: [
              { inlineData: { mimeType: mimeType || 'audio/webm', data: base64Audio } },
              { text: 'Transcribe the spoken speech accurately in the exact language spoken (Bengali or English). Output ONLY the plain spoken words without quotes, labels, timestamps, or extra commentary. If there is only silence or background noise with no clear speech, output an empty string.' }
            ]
          }
        ],
        generationConfig: { temperature: 0, maxOutputTokens: 240 }
      });
      var ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
      var tm = ctrl ? setTimeout(function () { try { ctrl.abort(); } catch (e) {} }, 5800) : null;
      return fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: bodyStr,
        signal: ctrl ? ctrl.signal : undefined
      }).then(function (res) {
        if (tm) clearTimeout(tm);
        return res.json().catch(function () { return {}; }).then(function (data) {
          if (!res.ok) {
            throw new Error(formatRestErrMsg(res.status, data, 'Request failed (' + res.status + ')'));
          }
          var cand = data && data.candidates && data.candidates[0];
          var parts = (cand && cand.content && cand.content.parts) || [];
          var out = [];
          for (var p = 0; p < parts.length; p++) {
            if (parts[p] && typeof parts[p].text === 'string' && !parts[p].thought && parts[p].text.trim()) {
              out.push(parts[p].text.trim());
            }
          }
          return out.join(' ').trim();
        });
      }).catch(function (err) {
        if (tm) clearTimeout(tm);
        throw err;
      });
    }

    function runTranscribeWave(wave) {
      var candKeys = [];
      for (var k = 0; k < tokens.length; k++) {
        if (!badKeys[tokens[k]]) candKeys.push(tokens[k]);
      }
      if (!candKeys.length) {
        return Promise.reject(new Error('[HTTP 401] TRADE LENS API Key সঠিক নয়।'));
      }
      var activeKey = candKeys[wave % candKeys.length];
      var modelName = models[Math.min(wave, models.length - 1)];
      return callTranscribeOnce(activeKey, modelName).catch(function (err) {
        var msg = (err && err.message) || '';
        if (isBadKeyErrMsg(msg)) {
          badKeys[activeKey] = true;
          if (wave + 1 < maxWaves) return runTranscribeWave(wave + 1);
          throw err;
        }
        if (isKeyOrQuotaErrMsg(msg)) {
          if (candKeys.length > 1 && wave + 1 < maxWaves) return runTranscribeWave(wave + 1);
          throw err;
        }
        if ((isTransientWidgetErr(msg) || msg.indexOf('404') !== -1) && wave + 1 < maxWaves) {
          var waitMs = (wave === 0 ? 450 : 950) + Math.floor(Math.random() * 200);
          return delayMsPromise(waitMs).then(function () { return runTranscribeWave(wave + 1); });
        }
        throw err;
      });
    }
    return runTranscribeWave(0);
  }

  function sendGeminiAudioTalk(base64Audio, mimeType) {
    if (!base64Audio || state.talkThinking || state.talkMuted) return;
    if (!state.apiKey) {
      state.talkError = '';
      state.settingsMode = true;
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
    state.talkError = '';
    state.micNote = '';
    state.talkThinking = true;
    renderPanel();

    var tokens = getUserApiTokens(state.apiKey);

    function postBackendAudioFallback() {
      var livePriceTxt = detectQuotexPriceText();
      var historyPayload = state.chatMessages.slice(-10).map(function (m) {
        return { sender: m.sender, text: m.text };
      });
      return fetch(TALK_API_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          audioBase64: base64Audio,
          audioMimeType: mimeType || 'audio/webm',
          apiKey: state.apiKey,
          lang: 'bn',
          lastTrade: state.lastTrade,
          currentState: {
            asset: detectQuotexAssetName(),
            price: livePriceTxt || undefined,
            timeframe: state.timeframe,
            tradeCount: state.tradeCount,
            tradeAmount: state.tradeAmount,
            autoTrade: state.autoTrade,
            screenShareState: getWidgetScreenShareState(),
            candleSummary: buildQuotexChartSummary()
          },
          history: historyPayload
        })
      }).then(function (res) {
        return res.json().catch(function () { return {}; }).then(function (data) {
          if (!res.ok) {
            throw new Error(normalizeWidgetError(data.error, 'Request failed (' + res.status + ')'));
          }
          return data;
        });
      });
    }

    transcribeDirectGeminiAudio(base64Audio, mimeType, tokens)
      .then(function (spokenText) {
        state.talkThinking = false;
        if (spokenText && state.talkMode && !state.talkMuted) {
          askGeminiTrading(spokenText, true);
          return;
        }
        renderPanel();
        if (!state.talkMuted && state.talkMode && !userMicPaused && !fatalMicErr) {
          setTimeout(function () {
            if (!state.talkMuted && state.talkMode && state.talkActive && !state.talkThinking && !userMicPaused && !fatalMicErr) {
              startTalkMic();
              updateTalkDomQuick();
            }
          }, 250);
        }
      })
      .catch(function (directErr) {
        var msg = (directErr && directErr.message) ? directErr.message : '';
        if (isKeyOrQuotaErrMsg(msg)) {
          state.talkThinking = false;
          state.talkError = '';
          renderPanel();
          return;
        }
        postBackendAudioFallback()
          .then(function (data) {
            var transcript = (data && data.transcript ? data.transcript : '').trim();
            if (transcript) {
              state.chatMessages.push({ sender: 'user', text: transcript });
              if (state.chatMessages.length > 26) state.chatMessages = state.chatMessages.slice(-26);
              playFx(540, 860, 0.06);
            }
            var hasCalls = Array.isArray(data.toolCalls) && data.toolCalls.length > 0;
            if (hasCalls) {
              var preAutoMute = shouldWidgetToolCallsAutoMute(data.toolCalls);
              executeWidgetToolCalls(data.toolCalls, function (toolSummary, willAutoMute) {
                state.talkThinking = false;
                var finalMsg = (toolSummary && toolSummary.trim()) ? toolSummary.trim() : ((data.reply && data.reply.trim()) ? data.reply.trim() : '');
                if (finalMsg) {
                  state.chatMessages.push({ sender: 'bot', text: finalMsg });
                  if (state.chatMessages.length > 26) state.chatMessages = state.chatMessages.slice(-26);
                  if (state.soundEnabled && state.talkMode) {
                    speakBn(finalMsg, function () {
                      if (!willAutoMute && !state.talkMuted && state.talkMode && !userMicPaused && !fatalMicErr) {
                        setTimeout(function () {
                          if (!state.talkMuted && state.talkMode && state.talkActive && !state.talkThinking && !userMicPaused && !fatalMicErr) {
                            startTalkMic();
                            updateTalkDomQuick();
                          }
                        }, 150);
                      }
                    });
                  } else if (!willAutoMute && !state.talkMuted && state.talkMode && !userMicPaused && !fatalMicErr) {
                    startTalkMic();
                    updateTalkDomQuick();
                  }
                }
                if (willAutoMute) {
                  muteTalkSession(true);
                } else {
                  renderPanel();
                }
              }, { keepMic: !preAutoMute, skipVoice: true });
              return;
            }
            state.talkThinking = false;
            if (data.reply && data.reply.trim()) {
              state.chatMessages.push({ sender: 'bot', text: data.reply.trim() });
              if (state.chatMessages.length > 26) state.chatMessages = state.chatMessages.slice(-26);
              if (state.soundEnabled && state.talkMode) {
                speakBn(data.reply.trim(), function () {
                  if (!state.talkMuted && state.talkMode && !userMicPaused && !fatalMicErr) {
                    setTimeout(function () {
                      if (!state.talkMuted && state.talkMode && state.talkActive && !state.talkThinking && !userMicPaused && !fatalMicErr) {
                        startTalkMic();
                        updateTalkDomQuick();
                      }
                    }, 150);
                  }
                });
              } else if (!state.talkMuted && state.talkMode && !userMicPaused && !fatalMicErr) {
                startTalkMic();
                updateTalkDomQuick();
              }
            } else if (!state.talkMuted && state.talkMode && !userMicPaused && !fatalMicErr) {
              setTimeout(function () {
                if (!state.talkMuted && state.talkMode && state.talkActive && !state.talkThinking && !userMicPaused && !fatalMicErr) {
                  startTalkMic();
                  updateTalkDomQuick();
                }
              }, 250);
            }
            renderPanel();
          })
          .catch(function () {
            state.talkThinking = false;
            state.talkError = '';
            renderPanel();
          });
      });
  }

  function startGeminiMediaRecorder() {
    if (!state.talkActive || state.talkMuted || userMicPaused || fatalMicErr) return;
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia || typeof MediaRecorder === 'undefined') {
      state.micNote = 'এই ব্রাউজারে মাইক সাপোর্ট নেই—নিচে লিখে কথা বলুন।';
      updateTalkDomQuick();
      return;
    }
    stopTalkMic(false, true);
    userMicPaused = false;
    fatalMicErr = false;

    navigator.mediaDevices.getUserMedia({
      audio: {
        channelCount: 1,
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true
      }
    }).then(function (stream) {
      if (!state.talkActive || state.talkMuted || userMicPaused || fatalMicErr) {
        var tks = stream.getTracks();
        for (var i = 0; i < tks.length; i++) { try { tks[i].stop(); } catch (e) {} }
        return;
      }
      var preferred = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg;codecs=opus', 'audio/ogg'];
      var chosen = '';
      for (var p = 0; p < preferred.length; p++) {
        if (typeof MediaRecorder.isTypeSupported === 'function' && MediaRecorder.isTypeSupported(preferred[p])) {
          chosen = preferred[p];
          break;
        }
      }
      var mr = chosen ? new MediaRecorder(stream, { mimeType: chosen }) : new MediaRecorder(stream);
      mediaChunks = [];
      discardMedia = false;
      mediaStream = stream;
      mediaRec = mr;

      var startedAt = Date.now();
      var heardSpeech = false;
      var lastSpeechAt = startedAt;

      try {
        var ACtx = window.AudioContext || window.webkitAudioContext;
        var ctx = new ACtx();
        if (ctx.state === 'suspended') { try { ctx.resume(); } catch (re) {} }
        var src = ctx.createMediaStreamSource(stream);
        var analyser = ctx.createAnalyser();
        analyser.fftSize = 1024;
        src.connect(analyser);
        vadAudioCtx = ctx;
        var dataBuf = new Float32Array(analyser.fftSize);
        vadTimer = setInterval(function () {
          if (mediaRec !== mr || mr.state !== 'recording') return;
          analyser.getFloatTimeDomainData(dataBuf);
          var sumSq = 0;
          for (var j = 0; j < dataBuf.length; j++) {
            sumSq += dataBuf[j] * dataBuf[j];
          }
          var rms = Math.sqrt(sumSq / dataBuf.length);
          var now = Date.now();
          if (now - startedAt > 220 && rms > 0.015) {
            heardSpeech = true;
            lastSpeechAt = now;
          }
          if (heardSpeech && now - lastSpeechAt >= 1150) {
            stopMediaRecCapture(false);
          } else if (now - startedAt >= 12000) {
            stopMediaRecCapture(!heardSpeech);
          } else if (!heardSpeech && now - startedAt >= 8000) {
            state.micNote = 'কথা বলতে 🎤 বাটনে ক্লিক করুন বা নিচে লিখুন।';
            stopMediaRecCapture(true);
            updateTalkDomQuick();
          }
        }, 80);
      } catch (vadErr) {
        vadTimer = setInterval(function () {
          if (mediaRec !== mr || mr.state !== 'recording') return;
          if (Date.now() - startedAt >= 6500) {
            stopMediaRecCapture(false);
          }
        }, 250);
      }

      mr.ondataavailable = function (ev) {
        if (ev.data && ev.data.size > 0) mediaChunks.push(ev.data);
      };

      mr.onstop = function () {
        if (vadTimer) { clearInterval(vadTimer); vadTimer = null; }
        if (vadAudioCtx) { try { vadAudioCtx.close(); } catch (ce) {} vadAudioCtx = null; }
        if (mediaStream === stream) mediaStream = null;
        var sTks = stream.getTracks();
        for (var k = 0; k < sTks.length; k++) { try { sTks[k].stop(); } catch (te) {} }
        if (mediaRec === mr) mediaRec = null;
        if (state.liveStatus !== 'live') state.micListening = false;
        updateTalkDomQuick();

        var shouldDiscard = discardMedia || userMicPaused || state.talkMuted;
        var chunks = mediaChunks;
        mediaChunks = [];
        if (shouldDiscard || !chunks.length) return;

        var rawMime = (mr.mimeType || chosen || 'audio/webm');
        var actualMime = (rawMime.split(';')[0] || '').trim() || 'audio/webm';
        var blob = new Blob(chunks, { type: actualMime });
        if (blob.size < 450) return;

        var reader = new FileReader();
        reader.onloadend = function () {
          var dataUrl = typeof reader.result === 'string' ? reader.result : '';
          var commaIdx = dataUrl.indexOf(',');
          var b64 = commaIdx !== -1 ? dataUrl.slice(commaIdx + 1) : '';
          if (b64 && state.talkMode && !state.talkMuted) {
            sendGeminiAudioTalk(b64, actualMime);
          }
        };
        reader.readAsDataURL(blob);
      };

      state.micListening = true;
      state.micNote = '';
      mr.start(250);
      updateTalkDomQuick();
    }).catch(function (err) {
      state.micListening = false;
      var eName = (err && err.name) || '';
      if (eName === 'NotAllowedError' || eName === 'PermissionDeniedError') {
        fatalMicErr = true;
        state.micNote = 'মাইক্রোফোন অনুমতি পাওয়া যায়নি—ব্রাউজার থেকে Allow করুন বা লিখে বলুন।';
      } else if (eName === 'NotFoundError' || eName === 'DevicesNotFoundError') {
        fatalMicErr = true;
        state.micNote = 'মাইক্রোফোন ডিভাইস পাওয়া যায়নি—মাইক চেক করুন।';
      } else {
        state.micNote = 'কথা বলতে 🎤 বাটনে ক্লিক করুন বা নিচে লিখুন।';
      }
      updateTalkDomQuick();
    });
  }

  function startTalkMic() {
    if (!state.talkActive || state.talkMuted) return;
    if (state.liveStatus === 'live' && liveSessionActive && liveReady) {
      userMicPaused = false;
      startLiveMicCapture();
      return;
    }
    var Rec = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!Rec || speechRecNetworkFailed) {
      startGeminiMediaRecorder();
      return;
    }
    stopTalkMic(false, true);
    userMicPaused = false;
    fatalMicErr = false;
    try {
      var rec = new Rec();
      rec.lang = 'bn-BD';
      rec.interimResults = false;
      rec.maxAlternatives = 1;
      recStartedAtMs = Date.now();
      var hadSpeechResult = false;
      var hadFatalErr = false;
      rec.onresult = function (ev) {
        hadSpeechResult = true;
        recFastFailCount = 0;
        stopTalkMic(false, true);
        var spoken = ev.results && ev.results[0] && ev.results[0][0] && ev.results[0][0].transcript;
        if (spoken && state.talkMode && !state.talkMuted) {
          askGeminiTrading(spoken, true);
        } else {
          renderPanel();
        }
      };
      rec.onerror = function (ev) {
        state.micListening = false;
        var errCode = ev && ev.error ? ev.error : '';
        if (errCode === 'not-allowed' || errCode === 'service-not-allowed') {
          hadFatalErr = true;
          fatalMicErr = true;
          state.micNote = 'মাইক্রোফোন অনুমতি পাওয়া যায়নি—ব্রাউজার থেকে Allow করুন বা লিখে বলুন।';
          updateTalkDomQuick();
        } else if (errCode === 'audio-capture') {
          hadFatalErr = true;
          fatalMicErr = true;
          state.micNote = 'মাইক্রোফোন ডিভাইস পাওয়া যায়নি—মাইক চেক করুন।';
          updateTalkDomQuick();
        } else if (errCode === 'network') {
          hadFatalErr = true;
          speechRecNetworkFailed = true;
          state.micNote = '';
          stopTalkMic(false, true);
          startGeminiMediaRecorder();
        } else {
          updateTalkDomQuick();
        }
      };
      rec.onend = function () {
        state.micListening = false;
        activeRec = null;
        var elapsed = Date.now() - recStartedAtMs;
        if (!hadSpeechResult && !hadFatalErr && !userMicPaused && state.talkMode && state.talkActive && !state.talkMuted && !state.talkThinking && !state.scanning) {
          if (elapsed < 450) recFastFailCount += 1;
          else recFastFailCount = 0;
          if (recFastFailCount < 4) {
            clearRecAutoRestartTimer();
            recAutoRestartTimer = setTimeout(function () {
              recAutoRestartTimer = null;
              if (!userMicPaused && !fatalMicErr && state.talkMode && state.talkActive && !state.talkMuted && !state.talkThinking && !state.scanning && state.liveStatus !== 'live') {
                startTalkMic();
                updateTalkDomQuick();
              }
            }, 260);
          } else {
            state.micNote = 'কথা বলতে 🎤 বাটনে ক্লিক করুন বা নিচে লিখুন।';
            renderPanel();
          }
          return;
        }
        updateTalkDomQuick();
      };
      activeRec = rec;
      state.micListening = true;
      state.micNote = '';
      rec.start();
    } catch (e) {
      state.micListening = false;
      startGeminiMediaRecorder();
    }
  }

  function startTalkSession(withMic) {
    if (!state.unlocked || !state.apiKeyDone) {
      state.talkMode = false;
      renderPanel();
      return;
    }
    var shouldStartMic = withMic !== false;
    userMicPaused = false;
    fatalMicErr = false;
    recFastFailCount = 0;
    state.talkMuted = false;
    state.talkActive = true;
    state.talkSeconds = 1;
    state.talkError = '';
    state.micNote = '';
    stopTalkMic(false);
    playFx(600, 960, 0.08);
    startWidgetLive(false);
    renderPanel();

    function armMicAfterGreeting() {
      if (!shouldStartMic || state.talkMuted || !state.talkMode || !state.talkActive || state.talkThinking || userMicPaused || fatalMicErr) {
        return;
      }
      if (state.liveStatus === 'live' && liveReady) {
        pendingLiveMicStart = false;
        startLiveMicCapture();
      } else if (state.liveStatus === 'connecting') {
        pendingLiveMicStart = true;
      } else {
        startTalkMic();
        updateTalkDomQuick();
      }
    }

    var openGreeting = 'আমি মায়া, ট্রেড লেন্স এজেন্ট। আপনাকে কীভাবে সাহায্য করতে পারি?';
    if (state.soundEnabled) {
      greetingPlaying = true;
      speakBn(openGreeting, function () {
        greetingPlaying = false;
        setTimeout(armMicAfterGreeting, 120);
      });
    } else {
      greetingPlaying = false;
      armMicAfterGreeting();
    }
  }

  function muteTalkSession(keepSpeech) {
    greetingPlaying = false;
    state.talkActive = false;
    state.talkMuted = true;
    state.talkSeconds = 0;
    state.micListening = false;
    userMicPaused = true;
    stopTalkMic(true);
    stopWidgetLive();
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

  var introAudioStarted = false;
  if (!playJetIntroSound()) {
    var wakeAudio = function () {
      if (!introAudioStarted) {
        introAudioStarted = true;
        playStartupChime();
      }
      window.removeEventListener('pointerdown', wakeAudio);
      window.removeEventListener('keydown', wakeAudio);
    };
    window.addEventListener('pointerdown', wakeAudio, { once: true });
    window.addEventListener('keydown', wakeAudio, { once: true });
  } else {
    introAudioStarted = true;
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

  function finishUnlock(keyStr, expiresAt, isCloudBacked) {
    state.verifying = false;
    state.errorMsg = '';
    state.unlocked = true;
    state.activeKey = keyStr;
    state.expiresAt = expiresAt;
    state.cloudBacked = Boolean(isCloudBacked);
    markKeyUsedLocally(keyStr, MY_DEVICE_ID);
    localStorage.setItem(
      SESSION_KEY,
      JSON.stringify({
        key: keyStr,
        expiresAt: expiresAt,
        deviceId: MY_DEVICE_ID,
        cloudBacked: Boolean(isCloudBacked),
        sessionVersion: CURRENT_PASSKEY_EPOCH
      })
    );
    playFx(587, 1046, 0.14);
    speakBn('পাস কী সফলভাবে যাচাই হয়েছে। এই ডিভাইসের জন্য ট্রেড লেন্স আনলক করা হয়েছে।');
    restoreApiKey(keyStr);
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

      if (claimRes && claimRes.status === 'CLAIMED' && claimRes.deviceId !== MY_DEVICE_ID) {
        state.verifying = false;
        markKeyUsedLocally(val, claimRes.deviceId);
        state.errorMsg = 'এই পাস কী-টি ইতিমধ্যে অন্য ডিভাইসে ব্যবহার করা হয়েছে। অন্য ডিভাইসে ব্যবহার করা যাবে না।';
        playFx(240, 160, 0.12);
        renderPanel();
        return;
      }

      if (cloudRes && cloudRes.status === 'FOUND') {
        var rec = cloudRes.record;
        if (rec.deletedByAdmin) {
          state.verifying = false;
          state.errorMsg = 'অ্যাডমিন প্যানেল থেকে এই পাস কী-টি রিমুভ করা হয়েছে। নতুন পাস কী দিন।';
          playFx(240, 160, 0.12);
          renderPanel();
          return;
        }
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
        if (claimRes && claimRes.status === 'CLAIMED' && claimRes.deviceId === MY_DEVICE_ID) {
          finishUnlock(rec.key, rec.expiresAt, true);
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
          finishUnlock(rec.key, rec.expiresAt, true);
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
    if (state.stdPinOpen) {
      bodyHtml =
        '<div class="tl-body">' +
          gateCardHtml +
          '<div style="border-radius:7px;border:1px solid rgba(34,211,238,0.35);background:#071124;padding:6px;display:flex;flex-direction:column;gap:5px">' +
            '<div style="display:flex;align-items:center;justify-content:space-between">' +
              '<span style="font-family:monospace;font-size:8px;font-weight:800;color:#22d3ee">🔒 ৪ সংখ্যার কোড দিন</span>' +
              '<button id="tl-std-pin-x" style="border:none;background:transparent;color:#94a3b8;font-size:9px;font-weight:800;cursor:pointer;padding:0 2px">✕</button>' +
            '</div>' +
            '<input id="tl-std-pin-in" type="password" inputmode="numeric" maxlength="4" value="' + escHtml(state.stdPinInput) + '" placeholder="••••" style="height:26px;width:100%;box-sizing:border-box;border-radius:6px;border:1px solid rgba(255,255,255,0.16);background:#040812;padding:0 6px;text-align:center;font-family:monospace;font-size:12px;font-weight:800;letter-spacing:0.35em;color:#fff;outline:none"/>' +
            (state.stdPinError ? '<div style="font-size:8px;font-weight:700;color:#ef4444;text-align:center">' + escHtml(state.stdPinError) + '</div>' : '') +
            '<div style="display:flex;align-items:center;gap:4px">' +
              '<button id="tl-std-pin-cancel" style="flex:1;border:1px solid rgba(255,255,255,0.15);background:#0c1629;color:#cbd5e1;border-radius:5px;padding:4px 6px;font-size:8.5px;font-weight:800;cursor:pointer">বাতিল</button>' +
              '<button id="tl-std-pin-unlock" style="flex:1;border:1px solid rgba(103,232,249,0.65);background:linear-gradient(180deg,#4be8ff,#0ea5e9);color:#04101f;border-radius:5px;padding:4px 6px;font-size:8.5px;font-weight:900;cursor:pointer;box-shadow:0 2px 0 #0369a1">খুলুন</button>' +
            '</div>' +
          '</div>' +
        '</div>';
    } else if (!state.unlocked) {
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
              '<span style="font-size:8.5px;font-weight:800;color:#34d399">' + ('✓ API Key সেভড (' + state.apiKey.split(',').filter(Boolean).length + 'টি)') + '</span>' +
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
          (!state.apiKeyDone ? '<div style="font-size:7.5px;color:#cbd5e1;line-height:1.3">কাজ শুরু করতে প্রথমে TRADE LENS API Key দিন।</div>' : '') +
          apiLinkBoxHtml +
          settingsApiHtml +
          historyHtml +
        '</div>';
    } else if (state.talkMode) {
      var isLiveTalk = state.talkActive && !state.talkMuted;
      var talkPct = isLiveTalk ? 100 : 0;
      var latestCaption = state.talkThinking
        ? 'TRADE LENS কাজ করছে...'
        : (state.chatMessages.length ? state.chatMessages[state.chatMessages.length - 1].text : '');

      bodyHtml =
        '<div class="tl-body" style="padding:4px 5.5px;gap:3.5px">' +
          '<div style="display:flex;align-items:center;justify-content:space-between;gap:3px">' +
            '<span style="font-family:monospace;font-size:8px;font-weight:800;color:#22d3ee">🎙️ কথা বলুন</span>' +
            '<div style="display:flex;align-items:center;gap:3px">' +
              '<button id="tl-talk-screen" class="tl-pill-btn" title="স্ক্রিন শেয়ার অনুমতি" style="padding:1px 4px;font-size:6.5px;' + (state.screenSharing ? 'border-color:rgba(16,185,129,0.65);background:rgba(16,185,129,0.2);color:#6ee7b7' : 'border-color:rgba(34,211,238,0.45);color:#67e8f9') + '">' + (state.screenSharing ? '🟢 স্ক্রিন' : '🖥️ স্ক্রিন') + '</button>' +
              '<button id="tl-talk-back" class="tl-pill-btn" style="padding:1px 5px;font-size:7px">← প্যানেল</button>' +
            '</div>' +
          '</div>' +
          '<div style="border-radius:6px;padding:3.5px 5px;border:1px solid ' + (isLiveTalk ? 'rgba(34,211,238,0.5)' : 'rgba(255,255,255,0.14)') + ';background:' + (isLiveTalk ? 'linear-gradient(90deg,#0b2342,#131d44,#1d123b)' : '#080f1f') + '">' +
            '<div style="display:flex;align-items:center;justify-content:space-between;gap:3px">' +
              '<div id="tl-talk-status" style="font-size:8.5px;font-weight:800;color:#fff;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">' + (!isLiveTalk ? '🔇 মিউট · অন করুন' : state.liveStatus === 'connecting' ? '⚡ কানেক্ট হচ্ছে...' : state.liveSpeaking ? '🔊 TRADE LENS বলছে...' : state.micListening ? '🎙️ শুনছি (বাংলায় বলুন)' : '🎤 লাইভ · যা খুশি বলুন') + '</div>' +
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
          '<div id="tl-mic-note" style="font-size:7.5px;font-weight:700;color:#fbbf24;text-align:center;display:none"></div>' +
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
          '<button id="tl-main-screen" style="width:100%;border:1px solid ' + (state.screenSharing ? 'rgba(16,185,129,0.55)' : 'rgba(56,189,248,0.28)') + ';background:' + (state.screenSharing ? 'rgba(6,45,35,0.85)' : '#081226') + ';color:' + (state.screenSharing ? '#34d399' : '#67e8f9') + ';border-radius:6px;padding:2.5px 5px;font-size:7.5px;font-weight:800;cursor:pointer">' +
            (state.screenSharing ? '🟢 স্ক্রিন শেয়ার চালু (বন্ধ করুন)' : '🖥️ স্ক্রিন শেয়ার (লাইভ দেখুন)') +
          '</button>' +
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
    function executeStdAction() {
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
    }

    document.getElementById('tl-snd').onclick = function () {
      playFx(540, 820, 0.06);
      state.stdPinOpen = true;
      state.stdPinInput = '';
      state.stdPinError = '';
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

    if (state.stdPinOpen) {
      var stdPinIn = document.getElementById('tl-std-pin-in');
      var submitStdPin = function () {
        var val = ((stdPinIn && stdPinIn.value) || state.stdPinInput || '').trim();
        if (val === '8145') {
          state.stdPinOpen = false;
          state.stdPinInput = '';
          state.stdPinError = '';
          playFx(587, 1046, 0.12);
          executeStdAction();
        } else {
          playFx(240, 160, 0.1);
          state.stdPinError = 'ভুল কোড! সঠিক ৪ সংখ্যার কোড দিন।';
          renderPanel();
        }
      };
      if (stdPinIn) {
        stdPinIn.focus();
        stdPinIn.oninput = function () {
          this.value = this.value.replace(/[^0-9]/g, '').slice(0, 4);
          state.stdPinInput = this.value;
          state.stdPinError = '';
        };
        stdPinIn.onkeydown = function (e) {
          if (e.key === 'Enter') {
            e.preventDefault();
            submitStdPin();
          }
        };
      }
      var closePin = function () {
        playFx(480, 360, 0.05);
        state.stdPinOpen = false;
        state.stdPinInput = '';
        state.stdPinError = '';
        renderPanel();
      };
      var stdPinX = document.getElementById('tl-std-pin-x');
      if (stdPinX) stdPinX.onclick = closePin;
      var stdPinCancel = document.getElementById('tl-std-pin-cancel');
      if (stdPinCancel) stdPinCancel.onclick = closePin;
      var stdPinUnlock = document.getElementById('tl-std-pin-unlock');
      if (stdPinUnlock) stdPinUnlock.onclick = submitStdPin;
      return;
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
          saveLocalApiKeyWithTs('', 0, state.activeKey);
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
          saveLocalApiKeyWithTs(entry.key, switchAtMs, state.activeKey);
          state.apiKey = entry.key;
          state.apiKeyInput = entry.key;
          upsertApiKeyHistoryEntry(entry.key, state.activeKey);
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
          saveApiKeyHistoryList(nextHist, state.activeKey);
          if (entry.key === state.apiKey) {
            saveLocalApiKeyWithTs('', 0, state.activeKey);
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
      var talkScreenBtn = document.getElementById('tl-talk-screen');
      if (talkScreenBtn) {
        talkScreenBtn.onclick = function () {
          playFx(540, 820, 0.06);
          toggleWidgetScreenShare();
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
        } else if (state.liveStatus === 'live' && liveSessionActive && liveReady) {
          stopSpeakBn();
          if (state.micListening) {
            userMicPaused = true;
            stopLiveMicCapture();
            state.micListening = false;
            renderPanel();
          } else {
            userMicPaused = false;
            startLiveMicCapture();
          }
        } else if (state.micListening) {
          var submitRecorded = Boolean(mediaRec && mediaRec.state === 'recording');
          stopTalkMic(!submitRecorded, !submitRecorded);
          renderPanel();
        } else {
          userMicPaused = false;
          fatalMicErr = false;
          recFastFailCount = 0;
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
    var mainScreenBtn = document.getElementById('tl-main-screen');
    if (mainScreenBtn) {
      mainScreenBtn.onclick = function () {
        playFx(540, 820, 0.06);
        toggleWidgetScreenShare();
      };
    }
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

  function runScan(tf, count, onDone, silentVoice, autoTradeOverride, keepTalkMic) {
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
    if (!keepTalkMic) {
      stopTalkMic(false);
    }
    if (effectiveAuto || !state.talkMode) {
      state.expanded = false;
    }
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
    var priceText = detectQuotexPriceText();
    sampleLivePriceTick(priceText);
    var priceTicks = getPriceTickSummary();

    var startChartCapture = function () {
    var initialChartSnap = captureQuotexChartSnapshot(true);
    captureChartScreenshotAsync(initialChartSnap, function (chartSnap) {
      var canvasBias = chartSnap.bias;
      var canvasSlope = chartSnap.slope;
      var sliceSummary = chartSnap.sliceSummary || 'N/A';
      var rangePct = chartSnap.rangePct || 0;
      if (chartSnap.greenPx + chartSnap.redPx === 0 && priceTickBuffer.length >= 2) {
        var ptFirst = priceTickBuffer[Math.max(0, priceTickBuffer.length - 8)].price;
        var ptLast = priceTickBuffer[priceTickBuffer.length - 1].price;
        var ptNet = ptLast - ptFirst;
        if (ptFirst > 0 && Math.abs(ptNet) > 0) {
          var tickDirVal = Math.max(-1, Math.min(1, (ptNet / (ptFirst * 0.0004))));
          if (Math.abs(canvasSlope) < 0.02) canvasSlope = tickDirVal;
          if (Math.abs(canvasBias) < 0.02) canvasBias = tickDirVal;
        }
      }
      var biasDesc = canvasBias > 0.06
        ? 'Bullish / Green Candle & Upward Dominance'
        : canvasBias < -0.06
        ? 'Bearish / Red Candle & Downward Dominance'
        : 'Balanced / Mixed Candles';
      var slopeDesc = canvasSlope > 0.04
        ? 'Rising / Uptrend Slope'
        : canvasSlope < -0.04
        ? 'Falling / Downtrend Slope'
        : 'Flat / Sideways Slope';
      var hasChartImage = !!(chartSnap && chartSnap.imageBase64);
      var isLiveScreenFrame = !!(chartSnap && chartSnap.fromScreenShare && hasChartImage);
      var marketPrompt = isLiveScreenFrame
        ? ('Live Screen Share Snapshot:\\n' +
          '- Asset: ' + assetName + '\\n' +
          '- Timeframe: ' + tf + '\\n' +
          '- Trade Count: ' + count + '\\n' +
          '- Chart Screenshot Attached: YES (LIVE SCREEN SHARE PRIMARY SOURCE: inspect the candlestick chart visible on the shared screen from left to right, focusing on the rightmost 5 candles; ignore side Buy/Sell buttons or overlays)\\n' +
          '- Scan Timestamp: ' + new Date().toISOString())
        : ('Live Chart Snapshot:\\n' +
          '- Asset: ' + assetName + '\\n' +
          '- Timeframe: ' + tf + '\\n' +
          '- Trade Count: ' + count + '\\n' +
          '- Visible Price: ' + (priceText || 'N/A') + '\\n' +
          '- Recent Price Ticks: ' + (priceTicks || 'N/A') + '\\n' +
          '- 4-Slice Trajectory (S1 oldest -> S4 newest, higher % = higher price, G=green/R=red/M=mixed): ' + sliceSummary + '\\n' +
          '- Detected Candle Pixels: Green=' + (chartSnap.greenPx || 0) + ', Red=' + (chartSnap.redPx || 0) + '\\n' +
          '- Chart Screenshot Attached: ' + (hasChartImage ? 'YES (PRIMARY SOURCE: inspect the attached candlestick chart visual structure carefully)' : 'NO (rely on 4-slice trajectory, candle pixels, slope, and price ticks)') + '\\n' +
          '- Combined Bias (-1 bear to +1 bull): ' + canvasBias.toFixed(3) + ' (' + biasDesc + ', ' + slopeDesc + ')\\n' +
          '- Scan Timestamp: ' + new Date().toISOString());

      function analyzeDirectGemini(tokens) {
        if (!tokens || !tokens.length) {
          return Promise.reject(new Error('TRADE LENS analysis failed.'));
        }
        var isScreenShareSrc = !!(chartSnap && chartSnap.fromScreenShare);
        var sysText =
          'Strict Price Action analyst. Inspect the chart screenshot from left to right, focusing on the rightmost 5 candles' +
          (isScreenShareSrc ? ' (ignore side UI buttons)' : ' and live metrics') +
          '. ZERO bias toward UP or DOWN. If swing highs/lows are descending or rightmost candles are predominantly RED/falling, output marketTrend="DOWNTREND" and direction="DOWN" with a short Bengali bearish reason (e.g. "ডাউনট্রেন্ড চাপ" or "বেয়ারিশ রিজেকশন"). If ascending or GREEN/rising, output marketTrend="UPTREND" and direction="UP" with a short Bengali bullish reason (e.g. "আপট্রেন্ড চাপ" or "বুলিশ রিজেকশন"). NEVER output UP when the market is clearly falling. Return JSON only: marketTrend (UPTREND/DOWNTREND/RANGING), direction (UP/DOWN), confidence (65-95), reason3Words (2-3 word Bengali reason matching direction), rsi (15-85), emaTrend (BULLISH/BEARISH).';
        var schema = {
          type: 'OBJECT',
          properties: {
            marketTrend: { type: 'STRING' },
            direction: { type: 'STRING' },
            confidence: { type: 'INTEGER' },
            reason3Words: { type: 'STRING' },
            rsi: { type: 'INTEGER' },
            emaTrend: { type: 'STRING' }
          },
          required: ['marketTrend', 'direction', 'confidence', 'reason3Words', 'rsi', 'emaTrend']
        };

        function callAnalyzeModel(activeKey, modelName, thinkingLevel, timeoutMs, plainJsonFallback) {
          var url = 'https://generativelanguage.googleapis.com/v1beta/models/' + modelName + ':generateContent?key=' + encodeURIComponent(activeKey);
          var genCfg = plainJsonFallback
            ? { responseMimeType: 'application/json' }
            : thinkingLevel
            ? { responseMimeType: 'application/json', responseSchema: schema, thinkingConfig: { thinkingLevel: thinkingLevel } }
            : { responseMimeType: 'application/json', responseSchema: schema };
          var reqParts = [];
          if (hasChartImage) {
            reqParts.push({
              inlineData: {
                mimeType: chartSnap.mimeType || 'image/jpeg',
                data: chartSnap.imageBase64
              }
            });
          }
          reqParts.push({ text: marketPrompt });
          var ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
          var tm = ctrl ? setTimeout(function () { try { ctrl.abort(); } catch (e) {} }, timeoutMs) : null;
          return fetch(url, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              contents: [{ role: 'user', parts: reqParts }],
              systemInstruction: { parts: [{ text: sysText }] },
              generationConfig: genCfg
            }),
            signal: ctrl ? ctrl.signal : undefined
          }).then(function (res) {
            if (tm) clearTimeout(tm);
            return res.json().catch(function () { return {}; }).then(function (data) {
              if (!res.ok) {
                var restErrMsg = formatRestErrMsg(res.status, data, 'Analysis failed');
                if (res.status === 400 && !plainJsonFallback && !isBadKeyErrMsg(restErrMsg)) {
                  return callAnalyzeModel(activeKey, modelName, null, Math.max(3000, timeoutMs - 500), true);
                }
                throw new Error(restErrMsg);
              }
              var cand = data && data.candidates && data.candidates[0];
              var parts = (cand && cand.content && cand.content.parts) || [];
              var rawTxt = '';
              for (var p = 0; p < parts.length; p++) {
                if (parts[p] && typeof parts[p].text === 'string' && !parts[p].thought && parts[p].text.trim()) {
                  rawTxt += parts[p].text;
                }
              }
              rawTxt = rawTxt.trim();
              var jStart = rawTxt.indexOf('{');
              var jEnd = rawTxt.lastIndexOf('}');
              if (jStart !== -1 && jEnd > jStart) {
                rawTxt = rawTxt.slice(jStart, jEnd + 1);
              }
              if (!rawTxt) throw new Error('Empty signal response');
              return JSON.parse(rawTxt);
            });
          }).catch(function (err) {
            if (tm) clearTimeout(tm);
            throw err;
          });
        }

        function hedgeAnalyzeWithKey(activeKey) {
          return new Promise(function (resolve, reject) {
            var settled = false;
            var liteStarted = false;
            var hydroStarted = false;
            var liteTimer = null;
            var hydroTimer = null;
            var pending = 1;
            var lastErr = null;
            var clearHedgeTimers = function () {
              if (liteTimer) { clearTimeout(liteTimer); liteTimer = null; }
              if (hydroTimer) { clearTimeout(hydroTimer); hydroTimer = null; }
            };
            var finishOk = function (res) {
              if (settled) return;
              settled = true;
              clearHedgeTimers();
              resolve(res);
            };
            var handleFail = function (err, fromPrimary) {
              if (!lastErr || /timeout|abort/i.test(String(lastErr))) {
                lastErr = err;
              }
              pending -= 1;
              if (isBadKeyErrMsg(err && err.message)) {
                settled = true;
                clearHedgeTimers();
                reject(err);
                return;
              }
              if (fromPrimary && !liteStarted) {
                startLite();
                return;
              }
              if (!hydroStarted) {
                startHydro();
                return;
              }
              if (pending <= 0 && !settled) {
                settled = true;
                clearHedgeTimers();
                reject(lastErr);
              }
            };
            var startLite = function () {
              if (settled || liteStarted) return;
              liteStarted = true;
              pending += 1;
              callAnalyzeModel(activeKey, 'gemini-3.5-flash-lite', 'MINIMAL', 5600, false)
                .then(finishOk)
                .catch(function (errL) { handleFail(errL, false); });
            };
            var startHydro = function () {
              if (settled || hydroStarted) return;
              hydroStarted = true;
              pending += 1;
              callAnalyzeModel(activeKey, 'gemini-4-hydrogen', 'LOW', 6200, false)
                .then(finishOk)
                .catch(function (errH) { handleFail(errH, false); });
            };
            liteTimer = setTimeout(startLite, 650);
            hydroTimer = setTimeout(startHydro, 1650);
            callAnalyzeModel(activeKey, 'gemini-helium', 'MINIMAL', 6000, false)
              .then(finishOk)
              .catch(function (err1) { handleFail(err1, true); });
          });
        }

        function fallbackAnalyzeServer() {
          if (!ANALYZE_API_URL) return Promise.reject(new Error('No server fallback'));
          var ctrlSrv = typeof AbortController !== 'undefined' ? new AbortController() : null;
          var tmSrv = ctrlSrv ? setTimeout(function () { try { ctrlSrv.abort(); } catch (e) {} }, 6500) : null;
          return fetch(ANALYZE_API_URL, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            signal: ctrlSrv ? ctrlSrv.signal : undefined,
            body: JSON.stringify({
              mode: 'analyze',
              apiKey: state.apiKey,
              lang: 'bn',
              asset: assetName,
              timeframe: tf,
              tradeCount: count,
              canvasBias: canvasBias,
              canvasSlope: canvasSlope,
              sliceSummary: sliceSummary,
              rangePct: rangePct,
              priceTicks: priceTicks,
              priceText: priceText,
              sourceType: isScreenShareSrc ? 'screen_share' : 'chart',
              chartImageBase64: hasChartImage ? chartSnap.imageBase64 : undefined,
              chartImageMimeType: hasChartImage ? (chartSnap.mimeType || 'image/jpeg') : undefined
            })
          }).then(function (res) {
            if (tmSrv) clearTimeout(tmSrv);
            return res.json().catch(function () { return {}; }).then(function (data) {
              if (!res.ok || !data || !data.signal) {
                throw new Error((data && data.error) || 'Server analyze failed');
              }
              return data.signal;
            });
          }).catch(function (err) {
            if (tmSrv) clearTimeout(tmSrv);
            throw err;
          });
        }

        var badKeys = {};
        var maxWaves = Math.max(1, Math.min(2, tokens.length));
        function runAnalyzeWave(wave) {
          var candKeys = [];
          for (var k = 0; k < tokens.length; k++) {
            if (!badKeys[tokens[k]]) candKeys.push(tokens[k]);
          }
          if (!candKeys.length) {
            return Promise.reject(new Error('Key error'));
          }
          var activeKey = candKeys[wave % candKeys.length];
          return hedgeAnalyzeWithKey(activeKey).catch(function (err) {
            var msg = (err && err.message) || '';
            if (isBadKeyErrMsg(msg)) {
              badKeys[activeKey] = true;
              if (wave + 1 < maxWaves) return runAnalyzeWave(wave + 1);
              throw err;
            }
            if (candKeys.length > 1 && wave + 1 < maxWaves) {
              return runAnalyzeWave(wave + 1);
            }
            return fallbackAnalyzeServer().catch(function () { throw err; });
          });
        }
        return runAnalyzeWave(0);
      }

      function buildInstantChartSignal() {
        var tickDelta = 0;
        if (priceTickBuffer && priceTickBuffer.length >= 2) {
          var ptStart = priceTickBuffer[Math.max(0, priceTickBuffer.length - 8)].price;
          var ptEnd = priceTickBuffer[priceTickBuffer.length - 1].price;
          if (ptStart > 0) {
            tickDelta = Math.max(-1, Math.min(1, (ptEnd - ptStart) / (ptStart * 0.0003)));
          }
        }
        var rg = Number(chartSnap && chartSnap.rightGreen) || 0;
        var rr = Number(chartSnap && chartSnap.rightRed) || 0;
        var rightDom = (rg + rr >= 4) ? ((rg - rr) / (rg + rr)) : 0;
        var s3 = (chartSnap && typeof chartSnap.s3Pct === 'number') ? chartSnap.s3Pct : null;
        var s4 = (chartSnap && typeof chartSnap.s4Pct === 'number') ? chartSnap.s4Pct : null;
        var sliceMove = (s3 !== null && s4 !== null) ? Math.max(-1, Math.min(1, (s4 - s3) / 14)) : 0;

        var hasRealData = (rg + rr >= 4) || (Math.abs(canvasSlope) > 0.02) || (Math.abs(canvasBias) > 0.02) || (Math.abs(tickDelta) > 0.02) || (Math.abs(sliceMove) > 0.02);
        var score = hasRealData
          ? (sliceMove * 0.3 + canvasSlope * 0.28 + rightDom * 0.24 + tickDelta * 0.18 + canvasBias * 0.12)
          : ((state.lastTrade && state.lastTrade.direction === 'DOWN') ? -0.15 : (canvasSlope < 0 ? -0.15 : 0));

        if (!hasRealData && score === 0) {
          return null;
        }
        var isUpInst = score > 0;
        var strength = Math.min(1, Math.abs(score));
        var confInst = Math.round(70 + strength * 21);
        return {
          direction: isUpInst ? 'UP' : 'DOWN',
          marketTrend: isUpInst ? 'UPTREND' : 'DOWNTREND',
          confidence: confInst,
          reason3Words: isUpInst
            ? (sliceMove > 0.08 || canvasSlope > 0.08 ? 'আপট্রেন্ড মোমেন্টাম' : 'বুলিশ ক্যান্ডেল চাপ')
            : (sliceMove < -0.08 || canvasSlope < -0.08 ? 'ডাউনট্রেন্ড মোমেন্টাম' : 'বেয়ারিশ ক্যান্ডেল চাপ'),
          reason3WordsEn: isUpInst ? 'Bullish Price Action' : 'Bearish Price Action',
          rsi: isUpInst ? Math.round(45 + strength * 14) : Math.round(55 - strength * 14),
          emaTrend: isUpInst ? 'BULLISH' : 'BEARISH'
        };
      }

      var scanResolved = false;
      var fastDeadlineTimer = null;

      function applyResolvedSignal(sig) {
        if (scanResolved || !sig) return;
        scanResolved = true;
        if (fastDeadlineTimer) {
          clearTimeout(fastDeadlineTimer);
          fastDeadlineTimer = null;
        }
        state.scanning = false;
        laser.classList.remove('run');
        var rawDir = String(sig.direction || '').toUpperCase().trim();
        var rawMt = String(sig.marketTrend || '').toUpperCase().trim();
        var rawTrend = String(sig.emaTrend || '').toUpperCase().trim();
        var hasExplicitUp = /\\b(UP|BUY|CALL|HIGHER)\\b/.test(rawDir);
        var hasExplicitDown = /\\b(DOWN|SELL|PUT|LOWER)\\b/.test(rawDir);
        var mtUp = /\\b(UPTREND|BULLISH|UP)\\b/.test(rawMt);
        var mtDown = /\\b(DOWNTREND|BEARISH|DOWN)\\b/.test(rawMt);
        var dir = (hasExplicitUp && !hasExplicitDown)
          ? 'UP'
          : (hasExplicitDown && !hasExplicitUp)
          ? 'DOWN'
          : (mtDown && !mtUp)
          ? 'DOWN'
          : (mtUp && !mtDown)
          ? 'UP'
          : rawTrend.indexOf('BEAR') !== -1
          ? 'DOWN'
          : rawTrend.indexOf('BULL') !== -1
          ? 'UP'
          : (canvasSlope < 0 || canvasBias < 0)
          ? 'DOWN'
          : 'UP';
        var isUp = dir === 'UP';
        var confNum = Number(sig.confidence);
        var confidenceVal = isFinite(confNum) ? Math.min(97, Math.max(65, Math.round(confNum))) : 78;
        var shouldExecute = Boolean(effectiveAuto);
        var analysis = {
          direction: dir,
          tradable: true,
          riskStatus: 'SAFE',
          timeframe: tf,
          tradeCount: count,
          asset: assetName,
          reason3Words: sig.reason3Words || (isUp ? 'আপট্রেন্ড মোমেন্টাম' : 'ডাউনট্রেন্ড মোমেন্টাম'),
          reason3WordsEn: sig.reason3WordsEn || (isUp ? 'Bullish Price Action' : 'Bearish Price Action'),
          rsi: sig.rsi || (isUp ? 44 : 58),
          emaTrend: sig.emaTrend || (isUp ? 'BULLISH' : 'BEARISH'),
          confidence: confidenceVal,
          executed: shouldExecute,
          timestamp: Date.now()
        };
        state.lastTrade = analysis;
        state.chatMessages.push({
          sender: 'bot',
          text: shouldExecute
            ? 'আমরা এই ' + (isUp ? 'UP (BUY)' : 'DOWN (SELL)') + ' ট্রেডটা "' + analysis.reason3Words + '"-এর জন্য নিছি (' + analysis.asset + ', ' + tf + ', কনফিডেন্স ' + analysis.confidence + '%)।'
            : 'এনালাইসিস (' + analysis.asset + ', ' + tf + '): ' + (isUp ? 'UP (BUY)' : 'DOWN (SELL)') + ' সিগন্যাল — "' + analysis.reason3Words + '" (কনফিডেন্স ' + analysis.confidence + '%)।'
        });
        if (state.chatMessages.length > 26) state.chatMessages = state.chatMessages.slice(-26);

        if (shouldExecute) {
          var execClick = function (attempt) {
            var targetBtn = findSafeTradeButton(dir);
            if (targetBtn) {
              triggerSafeClick(targetBtn);
              return true;
            }
            if (attempt < 1) {
              setTimeout(function () { execClick(attempt + 1); }, 140);
            }
            return false;
          };
          for (var t = 0; t < count; t++) {
            (function (idx) {
              setTimeout(function () {
                playFx(980, 1480, 0.06);
                execClick(0);
              }, idx * 65);
            })(t);
          }
        }

        playFx(isUp ? 660 : 440, isUp ? 1180 : 280, 0.16);
        if (!silentVoice) {
          speakBn((isUp ? 'আপ সিগন্যাল, ' : 'ডাউন সিগন্যাল, ') + analysis.reason3Words + '।');
        }

        if (popupTimer) clearTimeout(popupTimer);
        popup.style.display = 'none';
        void popup.offsetWidth;
        popup.style.display = 'block';
        popup.style.borderColor = isUp ? '#10b981' : '#ef4444';
        popup.innerHTML =
          '<div style="font-size:12px;color:#94a3b8;margin-bottom:4px">' + tf + ' · ' + count + ' Trades · ' + analysis.confidence + '%</div>' +
          '<div style="font-size:24px;font-weight:800;color:' + (isUp ? '#10b981' : '#ef4444') + '">' +
            (isUp ? 'UP (BUY / CALL)' : 'DOWN (SELL / PUT)') +
          '</div>' +
          '<div style="margin:8px 0;padding:8px 12px;border-radius:11px;background:#081529;border:1px solid rgba(34,211,238,0.4)">' +
            '<div style="font-size:10px;color:#94a3b8">আমরা এই ট্রেডটা এইজন্য নিছি:</div>' +
            '<div style="font-size:15px;font-weight:800;color:#22d3ee;margin-top:2px">' + analysis.reason3Words + '</div>' +
          '</div>' +
          '<div style="font-size:12px;color:#cbd5e1;margin:6px 0 10px">' +
            (shouldExecute ? 'অটো ট্রেড চালু আছে — এন্ট্রি হচ্ছে' : 'ম্যানুয়ালি এন্ট্রি নিন') +
          '</div>' +
          '<button id="tl-pop-close" class="tl-cta" style="padding:8px 18px;width:auto">ঠিক আছে</button>' +
          '<div style="margin-top:12px;height:3px;width:100%;background:rgba(255,255,255,0.1);border-radius:9999px;overflow:hidden">' +
            '<div style="height:100%;background:' + (isUp ? '#10b981' : '#ef4444') + ';animation:tlBarShrink 3.4s linear forwards"></div>' +
          '</div>';
        document.getElementById('tl-pop-close').onclick = function () {
          if (popupTimer) clearTimeout(popupTimer);
          popup.style.display = 'none';
        };
        popupTimer = setTimeout(function () {
          popup.style.display = 'none';
        }, 3400);

        state.cooldown = 1;
        renderPanel();
        var finishDelayMs = shouldExecute ? ((Math.max(1, count) - 1) * 65 + 120) : 70;
        setTimeout(function () {
          if (wasExpandedBeforeScan) {
            state.expanded = true;
          }
          renderPanel();
          if (typeof onDone === 'function') onDone(null, analysis);
        }, finishDelayMs);
      }

      function finishWithErrorFallback() {
        var inst = buildInstantChartSignal();
        if (inst) {
          applyResolvedSignal(inst);
          return;
        }
        if (scanResolved) return;
        scanResolved = true;
        if (fastDeadlineTimer) {
          clearTimeout(fastDeadlineTimer);
          fastDeadlineTimer = null;
        }
        state.scanning = false;
        laser.classList.remove('run');
        state.expanded = wasExpandedBeforeScan ? true : state.expanded;
        if (popupTimer) clearTimeout(popupTimer);
        popup.style.display = 'block';
        popup.style.borderColor = '#f59e0b';
        popup.innerHTML =
          '<div style="font-size:15px;font-weight:800;color:#fbbf24;margin-bottom:6px">আবার স্ক্যান করুন</div>' +
          '<div style="font-size:12px;color:#cbd5e1;margin-bottom:10px">চার্টটি পরিষ্কারভাবে পাওয়া যায়নি, দয়া করে আবার চেষ্টা করুন।</div>' +
          '<button id="tl-pop-close" class="tl-cta" style="padding:8px 18px;width:auto">ঠিক আছে</button>';
        var popCloseBtn = document.getElementById('tl-pop-close');
        if (popCloseBtn) {
          popCloseBtn.onclick = function () {
            if (popupTimer) clearTimeout(popupTimer);
            popup.style.display = 'none';
          };
        }
        popupTimer = setTimeout(function () {
          popup.style.display = 'none';
        }, 2800);
        renderPanel();
        if (typeof onDone === 'function') onDone(new Error('retry'), null);
      }

      // 3-model hedged Vision API with 7.8s outer safety deadline for real 4G/mobile reliability
      fastDeadlineTimer = setTimeout(finishWithErrorFallback, 7800);

      analyzeDirectGemini(getUserApiTokens(state.apiKey))
        .then(applyResolvedSignal)
        .catch(finishWithErrorFallback);
    });
    };
    if (wasExpandedBeforeScan && !state.expanded) {
      setTimeout(startChartCapture, 60);
    } else if (state.screenSharing && wasExpandedBeforeScan) {
      setTimeout(startChartCapture, 50);
    } else {
      startChartCapture();
    }
  }

  function lockWidgetWithNotice(errText, voiceText, clearApiStorageToo) {
    var oldKey = state.activeKey;
    muteTalkSession(false);
    state.talkMode = false;
    state.settingsMode = false;
    state.scanning = false;
    state.unlocked = false;
    state.activeKey = null;
    state.expiresAt = 0;
    state.cloudBacked = false;
    if (clearApiStorageToo && oldKey) {
      clearScopedApiStorage(oldKey, 0);
      unmarkKeyUsedLocally(oldKey);
    }
    restoreApiKey('');
    state.errorMsg = errText;
    state.expanded = true;
    try { localStorage.removeItem(SESSION_KEY); } catch (e) {}
    speakBn(voiceText);
    renderPanel();
  }

  function hasLocalFallbackKey(rawKey) {
    if (!rawKey) return false;
    if (verifySignedPassKey(rawKey)) return true;
    var up = rawKey.toUpperCase();
    for (var i = 0; i < PASSKEYS.length; i++) {
      if (PASSKEYS[i].key === rawKey || PASSKEYS[i].key.toUpperCase() === up) {
        return true;
      }
    }
    return false;
  }

  function syncCloudStateNow() {
    if (!state.unlocked || !state.activeKey) return;
    var checkingKey = state.activeKey;
    syncUserApiKeyWithCloud(checkingKey);
    Promise.all([
      fetchFirestorePassKey(checkingKey),
      fetchFirestoreClaim(checkingKey)
    ]).then(function (resArr) {
      if (!state.unlocked || state.activeKey !== checkingKey) return;
      var cloudRes = resArr[0];
      var claimRes = resArr[1];
      if (claimRes && claimRes.status === 'CLAIMED' && claimRes.deviceId !== MY_DEVICE_ID) {
        lockWidgetWithNotice(
          'এই পাস কী-টি অন্য ডিভাইসে ব্যবহৃত হওয়ায় লক করা হয়েছে।',
          'অন্য ডিভাইসে ব্যবহৃত হওয়ায় সিস্টেম লক করা হয়েছে।',
          false
        );
        return;
      }
      if (cloudRes && cloudRes.status === 'FOUND') {
        if (!state.cloudBacked) {
          state.cloudBacked = true;
          try {
            localStorage.setItem(
              SESSION_KEY,
              JSON.stringify({
                key: state.activeKey,
                expiresAt: state.expiresAt,
                deviceId: MY_DEVICE_ID,
                cloudBacked: true,
                sessionVersion: CURRENT_PASSKEY_EPOCH
              })
            );
          } catch (e) {}
        }
        if (cloudRes.record.deletedByAdmin) {
          lockWidgetWithNotice(
            'অ্যাডমিন প্যানেল থেকে এই পাস কী-টি রিমুভ করা হয়েছে। নতুন পাস কী দিন।',
            'অ্যাডমিন প্যানেল থেকে আপনার পাস কী রিমুভ করা হয়েছে। নতুন পাস কী দিন।',
            true
          );
        } else if (cloudRes.record.revoked || Date.now() >= cloudRes.record.expiresAt) {
          lockWidgetWithNotice(
            cloudRes.record.revoked
              ? 'অ্যাডমিন কর্তৃক পাস কী বাতিল করা হয়েছে।'
              : 'পাস কী-এর মেয়াদ শেষ হয়ে গেছে।',
            'আপনার পাস কী বাতিল বা মেয়াদোত্তীর্ণ হয়েছে। সিস্টেম লক করা হয়েছে।',
            false
          );
        } else if (cloudRes.record.expiresAt !== state.expiresAt) {
          state.expiresAt = cloudRes.record.expiresAt;
          try {
            localStorage.setItem(
              SESSION_KEY,
              JSON.stringify({
                key: state.activeKey,
                expiresAt: state.expiresAt,
                deviceId: MY_DEVICE_ID,
                cloudBacked: true,
                sessionVersion: CURRENT_PASSKEY_EPOCH
              })
            );
          } catch (e) {}
        }
      } else if (cloudRes && cloudRes.status === 'NOT_FOUND') {
        if (state.cloudBacked || !hasLocalFallbackKey(checkingKey)) {
          lockWidgetWithNotice(
            'অ্যাডমিন প্যানেল থেকে এই পাস কী-টি রিমুভ করা হয়েছে। নতুন পাস কী দিন।',
            'অ্যাডমিন প্যানেল থেকে আপনার পাস কী রিমুভ করা হয়েছে। নতুন পাস কী দিন।',
            true
          );
        }
      }
    });
  }

  window.__TRADE_LENS_SYNC__ = syncCloudStateNow;
  if (state.unlocked && state.activeKey) {
    syncCloudStateNow();
  }

  var tickCount = 0;
  setInterval(function () {
    tickCount += 1;
    if (state.unlocked) {
      sampleLivePriceTick();
    }
    if (state.unlocked && Date.now() >= state.expiresAt) {
      lockWidgetWithNotice(
        'পাস কী-এর মেয়াদ শেষ হয়ে গেছে — অটো লক হয়েছে।',
        'আপনার পাস কী-এর মেয়াদ শেষ হয়ে গেছে। সিস্টেম লক করা হয়েছে।',
        false
      );
      return;
    }
    if (state.unlocked && state.activeKey && tickCount % 15 === 0) {
      syncCloudStateNow();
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
    if (state.unlocked && state.activeKey) {
      syncCloudStateNow();
    }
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

  function runTradeLensJetIntro() {
    var cleaned = false;
    var overlay = document.createElement('div');
    overlay.id = 'tl-intro-overlay';
    overlay.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:2147483647;overflow:hidden;background:transparent;';

    var canvas = document.createElement('canvas');
    canvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:block;';
    var dpr = Math.min(2, window.devicePixelRatio || 1);
    var vw = window.innerWidth;
    var vh = window.innerHeight;
    canvas.width = Math.max(1, Math.floor(vw * dpr));
    canvas.height = Math.max(1, Math.floor(vh * dpr));
    overlay.appendChild(canvas);

    var jetWrap = document.createElement('div');
    jetWrap.style.cssText = 'position:absolute;left:0;top:0;width:230px;height:210px;margin-left:-115px;margin-top:-105px;transform-origin:center center;will-change:transform,opacity;filter:drop-shadow(0 0 18px rgba(0,229,255,0.85));';
    jetWrap.innerHTML =
      '<svg viewBox="0 0 230 210" width="230" height="210" xmlns="http://www.w3.org/2000/svg">' +
        '<defs>' +
          '<linearGradient id="tlFlameG" x1="0" y1="0" x2="0" y2="1">' +
            '<stop offset="0%" stop-color="#38bdf8" stop-opacity="0"/>' +
            '<stop offset="45%" stop-color="#00e5ff" stop-opacity="0.95"/>' +
            '<stop offset="100%" stop-color="#ffffff" stop-opacity="1"/>' +
          '</linearGradient>' +
          '<linearGradient id="tlJetBody" x1="0" y1="0" x2="0" y2="1">' +
            '<stop offset="0%" stop-color="#1e2f5e"/>' +
            '<stop offset="100%" stop-color="#091229"/>' +
          '</linearGradient>' +
        '</defs>' +
        '<!-- Triple cyan plasma thruster flames -->' +
        '<g class="tl-thrusters">' +
          '<path d="M84,68 L77,10 L92,48 L96,68 Z" fill="url(#tlFlameG)"/>' +
          '<path d="M115,62 L106,0 L124,0 L115,62 Z" fill="url(#tlFlameG)"/>' +
          '<path d="M146,68 L138,48 L153,10 L146,68 Z" fill="url(#tlFlameG)"/>' +
        '</g>' +
        '<!-- Sleek cyber jet wings & fuselage -->' +
        '<path d="M115,196 L94,148 L52,138 L34,104 L42,96 L64,114 L88,92 L92,66 L104,54 L126,54 L138,66 L142,92 L166,114 L188,96 L196,104 L178,138 L136,148 Z" fill="url(#tlJetBody)" stroke="#00e5ff" stroke-width="4" stroke-linejoin="round"/>' +
        '<!-- Inner wing glow edges -->' +
        '<path d="M62,118 L92,102 L94,140 Z" fill="#0ea5e9" fill-opacity="0.32"/>' +
        '<path d="M168,118 L138,102 L136,140 Z" fill="#0ea5e9" fill-opacity="0.32"/>' +
        '<!-- Exhaust nozzles -->' +
        '<polygon points="79,66 93,66 91,78 81,78" fill="#1e3a8a" stroke="#38bdf8" stroke-width="1.5"/>' +
        '<polygon points="107,56 123,56 120,70 110,70" fill="#1e3a8a" stroke="#38bdf8" stroke-width="1.5"/>' +
        '<polygon points="137,66 151,66 149,78 139,78" fill="#1e3a8a" stroke="#38bdf8" stroke-width="1.5"/>' +
        '<!-- Nose diamond crystal core -->' +
        '<polygon points="115,183 102,152 115,142 128,152" fill="#e0f2fe" stroke="#00e5ff" stroke-width="2.5"/>' +
        '<polygon points="115,179 107,153 115,147" fill="#38bdf8" fill-opacity="0.65"/>' +
        '<!-- Center TRADE LENS wing plaque -->' +
        '<rect x="34" y="106" width="162" height="29" rx="9" fill="#030a18" stroke="#00e5ff" stroke-width="2.5"/>' +
        '<text x="115" y="126.5" text-anchor="middle" font-family="system-ui,-apple-system,Segoe UI,sans-serif" font-size="18.5" font-weight="900" font-style="italic" letter-spacing="0.8">' +
          '<tspan fill="#ffffff">TRADE </tspan>' +
          '<tspan fill="#00e5ff">LENS</tspan>' +
        '</text>' +
      '</svg>';
    overlay.appendChild(jetWrap);
    host.appendChild(overlay);

    var orbRect = orb.getBoundingClientRect();
    var targetX = orbRect.left + orbRect.width / 2;
    var targetY = orbRect.top + orbRect.height / 2;

    orb.style.animation = 'none';
    orb.style.opacity = '0';
    orb.style.transform = 'scale(0.18)';
    orb.style.transition = 'opacity 0.28s ease-out, transform 0.42s cubic-bezier(0.22,1.38,0.42,1)';

    var ctx2d = canvas.getContext('2d');
    if (ctx2d) ctx2d.scale(dpr, dpr);

    var streaks = [];
    for (var si = 0; si < 26; si++) {
      streaks.push({
        x: Math.random() * vw,
        y: Math.random() * vh,
        len: 35 + Math.random() * 85,
        spd: 620 + Math.random() * 680,
        alpha: 0.14 + Math.random() * 0.34
      });
    }
    var sparks = [];
    var rings = [];
    var impactDone = false;
    var startTime = (window.performance && performance.now) ? performance.now() : Date.now();
    var lastTime = startTime;
    var TOTAL_MS = 3550;
    var IMPACT_MS = 2220;

    function finishIntro() {
      if (cleaned) return;
      cleaned = true;
      orb.style.opacity = '1';
      orb.style.transform = 'scale(1)';
      setTimeout(function () {
        orb.style.transition = '';
        orb.style.transform = '';
      }, 450);
      if (overlay.parentNode) overlay.parentNode.removeChild(overlay);
    }

    var safeTimer = setTimeout(finishIntro, TOTAL_MS + 400);

    function frame(nowRaw) {
      if (cleaned) return;
      var now = nowRaw || ((window.performance && performance.now) ? performance.now() : Date.now());
      var elapsed = now - startTime;
      var dt = Math.min(0.05, Math.max(0.004, (now - lastTime) / 1000));
      lastTime = now;

      if (ctx2d) ctx2d.clearRect(0, 0, vw, vh);

      // Speed streaks during jet dive
      if (ctx2d && elapsed < IMPACT_MS + 180) {
        var sFade = elapsed > IMPACT_MS - 250 ? Math.max(0, 1 - (elapsed - (IMPACT_MS - 250)) / 430) : 1;
        for (var i = 0; i < streaks.length; i++) {
          var st = streaks[i];
          st.y -= st.spd * dt;
          if (st.y + st.len < 0) {
            st.y = vh + st.len * Math.random();
            st.x = Math.random() * vw;
          }
          ctx2d.strokeStyle = 'rgba(0,229,255,' + (st.alpha * sFade).toFixed(3) + ')';
          ctx2d.lineWidth = 1.6;
          ctx2d.beginPath();
          ctx2d.moveTo(st.x, st.y);
          ctx2d.lineTo(st.x, st.y + st.len);
          ctx2d.stroke();
        }
      }

      // Target reticle near bottom-right orb spot before impact
      if (ctx2d && elapsed > 1200 && elapsed < IMPACT_MS + 120) {
        var retProg = Math.min(1, (elapsed - 1200) / 380);
        var retFade = elapsed > IMPACT_MS ? Math.max(0, 1 - (elapsed - IMPACT_MS) / 120) : retProg;
        var retR = 38 + (1 - retProg) * 26;
        ctx2d.save();
        ctx2d.translate(targetX, targetY);
        ctx2d.rotate((elapsed * 0.0032));
        ctx2d.strokeStyle = 'rgba(0,229,255,' + (0.85 * retFade).toFixed(3) + ')';
        ctx2d.lineWidth = 2.6;
        for (var q = 0; q < 4; q++) {
          ctx2d.beginPath();
          ctx2d.arc(0, 0, retR, q * Math.PI / 2 + 0.28, (q + 1) * Math.PI / 2 - 0.28);
          ctx2d.stroke();
        }
        ctx2d.restore();
      }

      // Jet trajectory from top-center plunging into target orb
      if (elapsed < IMPACT_MS) {
        var p = Math.max(0, Math.min(1, elapsed / IMPACT_MS));
        var startX = vw * 0.5;
        var startY = -140;
        var midX = vw * 0.5 + (targetX - vw * 0.5) * 0.12;
        var midY = vh * 0.56;
        var u = 1 - p;
        var jx = u * u * startX + 2 * u * p * midX + p * p * targetX;
        var jy = u * u * startY + 2 * u * p * midY + p * p * targetY;
        var tx = 2 * u * (midX - startX) + 2 * p * (targetX - midX);
        var ty = 2 * u * (midY - startY) + 2 * p * (targetY - midY);
        var angleDeg = (Math.atan2(ty, tx) * 180 / Math.PI) - 90;
        var scale = p < 0.58 ? (0.94 + Math.sin(p * Math.PI) * 0.12) : Math.max(0.18, 0.98 * (1 - (p - 0.58) / 0.42 * 0.82));
        var flicker = 0.94 + Math.random() * 0.12;
        var tr = jetWrap.querySelector('.tl-thrusters');
        if (tr) tr.setAttribute('transform', 'translate(115,65) scale(1,' + flicker.toFixed(2) + ') translate(-115,-65)');
        jetWrap.style.transform = 'translate(' + jx.toFixed(1) + 'px,' + jy.toFixed(1) + 'px) rotate(' + angleDeg.toFixed(1) + 'deg) scale(' + scale.toFixed(3) + ')';
        jetWrap.style.opacity = '1';

        // Emit cyan thruster sparks behind jet
        if (sparks.length < 75) {
          for (var sp = 0; sp < 2; sp++) {
            sparks.push({
              x: jx + (Math.random() - 0.5) * 44 * scale,
              y: jy - 45 * scale + (Math.random() - 0.5) * 18,
              vx: (Math.random() - 0.5) * 65,
              vy: -90 - Math.random() * 140,
              life: 0.45 + Math.random() * 0.35,
              age: 0,
              size: 1.8 + Math.random() * 3.2,
              hue: Math.random() < 0.3 ? '255,255,255' : '0,229,255'
            });
          }
        }
      } else {
        jetWrap.style.opacity = '0';
        if (!impactDone) {
          impactDone = true;
          orb.style.opacity = '1';
          orb.style.transform = 'scale(1)';
          rings.push({ r: 16, maxR: Math.max(150, Math.min(vw, vh) * 0.34), w: 5.5, col: '0,165,255', delay: 0 });
          rings.push({ r: 14, maxR: Math.max(210, Math.min(vw, vh) * 0.46), w: 3.5, col: '0,229,255', delay: 90 });
          rings.push({ r: 12, maxR: Math.max(260, Math.min(vw, vh) * 0.55), w: 2.2, col: '125,211,252', delay: 190 });
          for (var bp2 = 0; bp2 < 34; bp2++) {
            var a = (Math.PI * 2 * bp2) / 34 + Math.random() * 0.25;
            var spd = 90 + Math.random() * 240;
            sparks.push({
              x: targetX,
              y: targetY,
              vx: Math.cos(a) * spd,
              vy: Math.sin(a) * spd,
              life: 0.65 + Math.random() * 0.45,
              age: 0,
              size: 2.2 + Math.random() * 3.8,
              hue: bp2 % 3 === 0 ? '255,255,255' : '0,229,255'
            });
          }
        }
      }

      // Draw expanding shockwave rings
      if (ctx2d && rings.length > 0) {
        var impactElapsed = elapsed - IMPACT_MS;
        for (var ri = 0; ri < rings.length; ri++) {
          var rg = rings[ri];
          var localT = impactElapsed - rg.delay;
          if (localT < 0 || localT > 980) continue;
          var rp = localT / 980;
          var easeOut = 1 - Math.pow(1 - rp, 3);
          var rad = rg.r + (rg.maxR - rg.r) * easeOut;
          var alpha = Math.max(0, (1 - rp) * 0.92);
          ctx2d.strokeStyle = 'rgba(' + rg.col + ',' + alpha.toFixed(3) + ')';
          ctx2d.lineWidth = Math.max(1, rg.w * (1 - rp * 0.7));
          ctx2d.beginPath();
          ctx2d.arc(targetX, targetY, rad, 0, Math.PI * 2);
          ctx2d.stroke();
        }
        if (impactElapsed < 220) {
          var flAlpha = (1 - impactElapsed / 220) * 0.65;
          var grad = ctx2d.createRadialGradient(targetX, targetY, 4, targetX, targetY, 95);
          grad.addColorStop(0, 'rgba(255,255,255,' + flAlpha.toFixed(3) + ')');
          grad.addColorStop(0.45, 'rgba(0,229,255,' + (flAlpha * 0.7).toFixed(3) + ')');
          grad.addColorStop(1, 'rgba(0,229,255,0)');
          ctx2d.fillStyle = grad;
          ctx2d.beginPath();
          ctx2d.arc(targetX, targetY, 95, 0, Math.PI * 2);
          ctx2d.fill();
        }
      }

      // Draw & update particles
      if (ctx2d && sparks.length > 0) {
        for (var k = sparks.length - 1; k >= 0; k--) {
          var pt = sparks[k];
          pt.age += dt;
          if (pt.age >= pt.life) {
            sparks.splice(k, 1);
            continue;
          }
          pt.x += pt.vx * dt;
          pt.y += pt.vy * dt;
          pt.vx *= 0.96;
          pt.vy *= 0.96;
          var pa = 1 - pt.age / pt.life;
          ctx2d.fillStyle = 'rgba(' + pt.hue + ',' + pa.toFixed(3) + ')';
          ctx2d.beginPath();
          ctx2d.arc(pt.x, pt.y, pt.size * pa, 0, Math.PI * 2);
          ctx2d.fill();
        }
      }

      if (elapsed >= TOTAL_MS) {
        clearTimeout(safeTimer);
        finishIntro();
        return;
      }
      requestAnimationFrame(frame);
    }

    requestAnimationFrame(frame);
  }

  renderPanel();
  runTradeLensJetIntro();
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
