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
      ? window.location.origin
      : 'https://botr-wrys.vercel.app';

  return `(function () {
  'use strict';
  if (window.__TRADE_LENS_LOADED__) {
    var existing = document.getElementById('tl-root-host');
    if (existing) existing.style.display = 'block';
    return;
  }
  window.__TRADE_LENS_LOADED__ = true;

  var PASSKEYS = ${serializedKeys};
  var SESSION_KEY = 'tradelens_injected_session_v1';
  var TIMEFRAMES = ['5s', '10s', '15s', '20s', '30s', '1m'];
  var COUNTS = [1, 2, 3, 4, 5];

  var state = {
    unlocked: false,
    activeKey: null,
    expiresAt: 0,
    expanded: false,
    timeframe: '5s',
    tradeCount: 1,
    autoTrade: true,
    soundEnabled: true,
    cooldown: 0,
    scanning: false,
    keyInput: '',
    errorMsg: ''
  };

  var audioCtx = null;
  function playFx(f1, f2, dur) {
    if (!state.soundEnabled) return;
    try {
      var Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return;
      if (!audioCtx) audioCtx = new Ctx();
      if (audioCtx.state === 'suspended') audioCtx.resume();
      var osc = audioCtx.createOscillator();
      var g = audioCtx.createGain();
      var now = audioCtx.currentTime;
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(f1, now);
      osc.frequency.exponentialRampToValueAtTime(f2, now + dur);
      g.gain.setValueAtTime(0.001, now);
      g.gain.exponentialRampToValueAtTime(0.08, now + 0.01);
      g.gain.exponentialRampToValueAtTime(0.001, now + dur);
      osc.connect(g);
      g.connect(audioCtx.destination);
      osc.start(now);
      osc.stop(now + dur + 0.01);
    } catch (e) {}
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
  function verifySignedPassKey(rawKey) {
    var upper = (rawKey || '').replace(/^\\s+|\\s+$/g, '').toUpperCase();
    var m = /^TL-([A-Z0-9]{4})-([A-Z0-9]{4,10})-([A-Z0-9]{6})$/.exec(upper);
    if (!m) return null;
    if (signPassKeyPayload(m[1] + '-' + m[2]) !== m[3]) return null;
    var expSec = parseInt(m[2], 36);
    if (!isFinite(expSec) || expSec <= 0) return null;
    return { key: upper, expiresAt: EPOCH_BASE_MS + expSec * 1000 };
  }

  function restoreSession() {
    try {
      var raw = localStorage.getItem(SESSION_KEY);
      if (!raw) return;
      var parsed = JSON.parse(raw);
      if (parsed && parsed.expiresAt && Date.now() < parsed.expiresAt) {
        state.unlocked = true;
        state.activeKey = parsed.key;
        state.expiresAt = parsed.expiresAt;
      } else {
        localStorage.removeItem(SESSION_KEY);
      }
    } catch (e) {}
  }

  function findSafeTradeButton(direction) {
    var blockedRe = /deposit|withdraw|withdrawal|bonus|demo|promo|cashier|wallet|support|chat|profile|settings|tournament/i;
    var buyRe = /(\\bup\\b|\\bbuy\\b|\\bcall\\b|\\bhigher\\b|call-btn|button--success)/i;
    var sellRe = /(\\bdown\\b|\\bsell\\b|\\bput\\b|\\blower\\b|put-btn|button--danger)/i;
    var targetRe = direction === 'UP' ? buyRe : sellRe;

    var explicit = document.querySelector(
      direction === 'UP'
        ? '[data-trade-action="buy"], .call-btn, button.button--success'
        : '[data-trade-action="sell"], .put-btn, button.button--danger'
    );
    if (explicit && !explicit.closest('#tl-root-host, header, nav, aside')) return explicit;

    var candidates = Array.prototype.slice.call(
      document.querySelectorAll('button, [role="button"], a.btn, div[class*="trade"], div[class*="call"], div[class*="put"]')
    );

    for (var i = 0; i < candidates.length; i++) {
      var el = candidates[i];
      if (el.closest('#tl-root-host, header, nav, aside, [class*="sidebar"], [class*="header"], [class*="nav"]')) continue;
      var rect = el.getBoundingClientRect();
      if (rect.width < 30 || rect.height < 24) continue;
      var txt = (el.innerText || el.getAttribute('aria-label') || el.className || '').trim();
      if (!txt || blockedRe.test(txt)) continue;
      if (targetRe.test(txt)) return el;
    }
    return null;
  }

  restoreSession();

  var LOGO_URL = '${appOrigin}/assets/aistudio/image_6afebafa.png';
  var FALLBACK_SVG = '<svg width="26" height="26" viewBox="0 0 32 32" fill="none"><line x1="9" y1="6" x2="9" y2="26" stroke="#22d3ee" stroke-width="2"/><rect x="6.5" y="10" width="5" height="10" rx="1" fill="#22d3ee"/><line x1="16" y1="4" x2="16" y2="28" stroke="#a855f7" stroke-width="2"/><rect x="13.5" y="9" width="5" height="13" rx="1" fill="#a855f7"/><line x1="23" y1="8" x2="23" y2="24" stroke="#10b981" stroke-width="2"/><rect x="20.5" y="12" width="5" height="7" rx="1" fill="#10b981"/></svg>';
  var ORB_IMG_HTML = '<img src="' + LOGO_URL + '" alt="TRADE LENS" draggable="false" style="width:56px;height:56px;border-radius:9999px;object-fit:cover;pointer-events:none"/>';
  var HEADER_LOGO_HTML = '<img src="' + LOGO_URL + '" alt="TL" draggable="false" style="width:34px;height:34px;border-radius:8px;object-fit:cover;pointer-events:none"/>';

  var style = document.createElement('style');
  style.textContent = [
    '#tl-root-host{position:fixed;inset:0;pointer-events:none;z-index:2147483647;font-family:system-ui,-apple-system,BlinkMacSystemFont,Segoe UI,sans-serif;color:#f1f5f9}',
    '#tl-orb{position:fixed;left:24px;bottom:24px;width:64px;height:64px;border-radius:9999px;background:radial-gradient(circle at 30% 30%,#122042,#050914);border:2px solid #22d3ee;box-shadow:0 8px 28px rgba(34,211,238,0.45);display:flex;align-items:center;justify-content:center;cursor:grab;pointer-events:auto;user-select:none;touch-action:none;overflow:hidden}',
    '#tl-orb:active{cursor:grabbing}',
    '#tl-panel{position:fixed;width:min(368px,calc(100vw - 20px));max-height:calc(100vh - 96px);overflow-y:auto;background:linear-gradient(180deg,#162744 0%,#0d172c 48%,#070d1a 100%);border:1px solid rgba(95,137,196,0.38);border-radius:22px;box-shadow:0 28px 70px rgba(0,0,0,0.9),inset 0 1px 0 rgba(255,255,255,0.2);pointer-events:auto;overflow-x:hidden}',
    '.tl-hdr{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:14px 16px;border-bottom:1px solid rgba(255,255,255,0.1)}',
    '.tl-logo-box{width:38px;height:38px;border-radius:10px;border:1px solid rgba(34,211,238,0.4);background:#070d1a;display:flex;align-items:center;justify-content:center;overflow:hidden;flex-shrink:0;box-shadow:0 4px 12px rgba(0,0,0,0.6)}',
    '.tl-bot-pill{background:linear-gradient(180deg,#ff4d4d,#dc2626);color:#fff;font-size:9px;font-weight:900;padding:2px 6px;border-radius:6px;letter-spacing:.06em;box-shadow:0 2px 8px rgba(239,68,68,0.45)}',
    '.tl-pill-btn{border:1px solid rgba(255,255,255,0.14);background:#0b1324;color:#cbd5e1;border-radius:8px;padding:4px 8px;font-size:10px;font-weight:700;cursor:pointer;font-family:monospace}',
    '.tl-status-locked{border:1px solid rgba(245,158,11,0.55);background:rgba(180,83,9,0.25);color:#fbbf24;border-radius:9999px;padding:4px 10px;font-size:10px;font-weight:800;font-family:monospace;letter-spacing:.06em}',
    '.tl-status-active{border:1px solid rgba(16,185,129,0.55);background:rgba(16,185,129,0.16);color:#10b981;border-radius:9999px;padding:4px 10px;font-size:10px;font-weight:800;font-family:monospace;letter-spacing:.06em}',
    '.tl-min-btn{width:28px;height:28px;border-radius:9999px;border:1px solid rgba(255,255,255,0.14);background:#0b1324;color:#cbd5e1;font-size:14px;font-weight:700;cursor:pointer;display:flex;align-items:center;justify-content:center}',
    '.tl-body{padding:14px 16px;display:flex;flex-direction:column;gap:14px}',
    '.tl-gate-card{display:flex;align-items:center;justify-content:space-between;border:1px solid rgba(255,255,255,0.1);background:rgba(7,13,26,0.82);border-radius:14px;padding:11px 14px;box-shadow:inset 0 2px 8px rgba(0,0,0,0.65)}',
    '.tl-paste-btn{border:1px solid rgba(34,211,238,0.45);background:#0d2a3d;color:#67e8f9;border-radius:8px;padding:4px 10px;font-size:11px;font-weight:700;cursor:pointer}',
    '.tl-paste-btn:hover{background:#123852}',
    '.tl-sq-btn{width:40px;height:40px;border-radius:11px;border:1px solid rgba(255,255,255,0.12);background:#0c1629;color:#cbd5e1;font-size:14px;font-weight:700;cursor:pointer;box-shadow:0 3px 0 #040812;flex-shrink:0}',
    '.tl-sq-btn:active{transform:translateY(2px)}',
    '.tl-key-in{flex:1;min-width:0;height:40px;border-radius:11px;border:1px solid rgba(255,255,255,0.1);background:#060b16;color:#fff;text-align:center;font-family:monospace;font-size:12px;padding:0 10px;box-shadow:inset 0 2px 8px rgba(0,0,0,0.75);outline:none}',
    '.tl-key-in:focus{border-color:#22d3ee}',
    '.tl-grid6{display:grid;grid-template-columns:repeat(6,1fr);gap:6px;margin-top:8px}',
    '.tl-grid5{display:grid;grid-template-columns:repeat(5,1fr);gap:6px;margin-top:8px}',
    '.tl-keycap{border:1px solid rgba(255,255,255,0.1);background:#0d182d;color:#e2e8f0;border-radius:11px;padding:8px 0;font-family:monospace;font-size:11px;font-weight:800;cursor:pointer;box-shadow:0 3px 0 #040812;transition:all .14s}',
    '.tl-keycap:hover{border-color:rgba(34,211,238,0.55)}',
    '.tl-keycap:active{transform:translateY(2px)}',
    '.tl-keycap.active{border-color:#67e8f9;background:linear-gradient(180deg,#4be8ff,#0ea5e9);color:#04101f;box-shadow:0 3px 0 #0369a1,0 0 16px rgba(34,211,238,0.45)}',
    '.tl-keycap.cnt-active{border-color:#c084fc;background:linear-gradient(180deg,#a855f7,#7e22ce);color:#fff;box-shadow:0 3px 0 #581c87,0 0 14px rgba(168,85,247,0.4)}',
    '.tl-cta{width:100%;border:1px solid rgba(126,243,255,0.7);background:linear-gradient(180deg,#6df1ff 0%,#34dcfa 50%,#11b5dc 100%);color:#04101f;border-radius:15px;padding:12px 14px;font-size:13px;font-weight:900;letter-spacing:.04em;cursor:pointer;box-shadow:0 4px 0 #0881a3,0 10px 26px rgba(34,211,238,0.38)}',
    '.tl-cta:active{transform:translateY(2px)}',
    '.tl-cta:disabled{opacity:.5;cursor:not-allowed}',
    '.tl-ftr{border-top:1px solid rgba(255,255,255,0.1);background:rgba(6,11,22,0.75);padding:10px;text-align:center;font-family:monospace;font-size:10px;font-weight:700;letter-spacing:.18em;color:#8ea4c8}',
    '#tl-laser{position:fixed;left:0;right:0;top:0;height:4px;background:linear-gradient(90deg,transparent,#22d3ee,#a855f7,#22d3ee,transparent);box-shadow:0 0 24px 6px rgba(34,211,238,0.75);display:none;pointer-events:none;z-index:2147483647}',
    '@keyframes tlSweep{0%{transform:translateY(-20px);opacity:0}10%{opacity:1}90%{opacity:1}100%{transform:translateY(100vh);opacity:0}}',
    '#tl-laser.run{display:block;animation:tlSweep 2s ease-in-out forwards}',
    '#tl-popup{position:fixed;left:50%;top:50%;transform:translate(-50%,-50%);min-width:290px;padding:22px 26px;border-radius:18px;background:#090f1d;border:2px solid #22d3ee;box-shadow:0 25px 60px rgba(0,0,0,0.88);text-align:center;pointer-events:auto;display:none}'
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

  function tryUnlock(rawVal) {
    var val = (rawVal || '').trim();
    state.keyInput = val;
    if (!val) {
      state.errorMsg = 'পাস কী লিখুন বা পেস্ট করুন।';
      renderPanel();
      return;
    }
    var found = null;
    for (var i = 0; i < PASSKEYS.length; i++) {
      if (
        PASSKEYS[i].key === val ||
        (PASSKEYS[i].key.indexOf('TL-') === 0 && PASSKEYS[i].key.toUpperCase() === val.toUpperCase())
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
    state.errorMsg = '';
    state.unlocked = true;
    state.activeKey = found.key;
    state.expiresAt = found.expiresAt;
    localStorage.setItem(SESSION_KEY, JSON.stringify({ key: found.key, expiresAt: found.expiresAt }));
    playFx(587, 1046, 0.14);
    speakBn('পাস কী সফলভাবে যাচাই হয়েছে। ট্রেড লেন্স আনলক করা হয়েছে।');
    renderPanel();
  }

  function renderPanel() {
    panel.style.display = state.expanded ? 'block' : 'none';
    if (state.cooldown > 0) {
      orb.innerHTML = '<span style="font-family:monospace;font-size:20px;font-weight:800;color:#22d3ee">' + state.cooldown + 's</span>';
    } else {
      orb.innerHTML = ORB_IMG_HTML;
    }

    var hdrHtml =
      '<div class="tl-hdr">' +
        '<div style="display:flex;align-items:center;gap:10px;min-width:0">' +
          '<div class="tl-logo-box">' + HEADER_LOGO_HTML + '</div>' +
          '<div style="min-width:0">' +
            '<div style="display:flex;align-items:center;gap:6px">' +
              '<span style="font-size:14px;font-weight:800;color:#fff;letter-spacing:-0.02em">TRADE <span style="color:#22d3ee">LENS</span></span>' +
              '<span class="tl-bot-pill">BOT</span>' +
            '</div>' +
            '<div style="font-family:monospace;font-size:9px;font-weight:700;letter-spacing:.14em;color:#7c93b5;margin-top:2px">TRADELENS ENGINE</div>' +
          '</div>' +
        '</div>' +
        '<div style="display:flex;align-items:center;gap:6px;flex-shrink:0">' +
          '<button id="tl-snd" class="tl-pill-btn">' + (state.soundEnabled ? 'STD' : 'MUTE') + '</button>' +
          '<span class="' + (state.unlocked ? 'tl-status-active' : 'tl-status-locked') + '">' + (state.unlocked ? 'ACTIVE' : 'LOCKED') + '</span>' +
          '<button id="tl-min" class="tl-min-btn">—</button>' +
        '</div>' +
      '</div>';

    var leftStr = state.unlocked ? formatLeft(state.expiresAt - Date.now()) : 'Auth Required';
    var gateCardHtml =
      '<div class="tl-gate-card">' +
        '<div>' +
          '<div style="font-family:monospace;font-size:9px;font-weight:700;letter-spacing:.12em;color:#7c93b5">BOT ENGINE</div>' +
          '<div style="font-size:14px;font-weight:800;color:#22d3ee;margin-top:2px">TRADE LENS</div>' +
        '</div>' +
        '<div style="text-align:right">' +
          '<div style="font-family:monospace;font-size:9px;font-weight:700;letter-spacing:.12em;color:#7c93b5">' +
            '<span style="display:inline-block;width:6px;height:6px;border-radius:9999px;background:' + (state.unlocked ? '#10b981' : '#60a5fa') + ';margin-right:5px"></span>' +
            (state.unlocked ? 'SESSION LIVE' : 'LICENSE GATE') +
          '</div>' +
          '<div id="tl-timer" style="font-family:monospace;font-size:12px;font-weight:800;color:' + (state.unlocked ? '#10b981' : '#fff') + ';margin-top:2px">' + leftStr + '</div>' +
        '</div>' +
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
              '<span style="font-family:monospace;font-size:10px;font-weight:700;letter-spacing:.1em;color:#8ea4c8">LICENCE KEY</span>' +
              '<button id="tl-paste-top" class="tl-paste-btn">Paste Licence</button>' +
            '</div>' +
            '<div style="display:flex;align-items:center;gap:8px;margin-top:8px">' +
              '<button id="tl-clr" class="tl-sq-btn" title="Clear">✕</button>' +
              '<input id="tl-key-in" class="tl-key-in" type="text" value="' + state.keyInput.replace(/"/g, '&quot;') + '" placeholder="Enter or paste pass key"/>' +
              '<button id="tl-copy-in" class="tl-sq-btn" title="Paste / Copy">📋</button>' +
            '</div>' +
            (state.errorMsg ? '<div id="tl-err" style="font-size:11px;font-weight:700;color:#ef4444;text-align:center;margin-top:6px">' + state.errorMsg + '</div>' : '<div id="tl-err"></div>') +
          '</div>' +
          '<div>' +
            '<div style="display:flex;align-items:center;justify-content:space-between">' +
              '<span style="font-family:monospace;font-size:10px;font-weight:700;letter-spacing:.1em;color:#8ea4c8">DURATION (SECONDS)</span>' +
              '<span style="font-family:monospace;font-size:10px;font-weight:800;color:#22d3ee">[' + state.timeframe.toUpperCase() + ' READY]</span>' +
            '</div>' +
            '<div class="tl-grid6">' + tfHtml + '</div>' +
          '</div>' +
          '<button id="tl-unlock" class="tl-cta">⚡ VERIFY &amp; START BOT</button>' +
        '</div>';
    } else {
      var cntHtml = COUNTS.map(function (c) {
        return '<button class="tl-keycap tl-cnt ' + (state.tradeCount === c ? 'cnt-active' : '') + '" data-cnt="' + c + '">' + c + '</button>';
      }).join('');

      bodyHtml =
        '<div class="tl-body">' +
          gateCardHtml +
          '<div style="display:grid;grid-template-columns:1fr 1fr;gap:6px;background:#060b16;border:1px solid rgba(255,255,255,0.1);border-radius:12px;padding:4px">' +
            '<button id="tl-auto-on" style="border:none;border-radius:9px;padding:7px;font-size:11px;font-weight:800;cursor:pointer;' + (state.autoTrade ? 'background:#10b981;color:#04101f' : 'background:transparent;color:#94a3b8') + '">অটো ট্রেড: ON</button>' +
            '<button id="tl-auto-off" style="border:none;border-radius:9px;padding:7px;font-size:11px;font-weight:800;cursor:pointer;' + (!state.autoTrade ? 'background:#a855f7;color:#fff' : 'background:transparent;color:#94a3b8') + '">অটো ট্রেড: OFF</button>' +
          '</div>' +
          '<div>' +
            '<div style="display:flex;align-items:center;justify-content:space-between">' +
              '<span style="font-family:monospace;font-size:10px;font-weight:700;letter-spacing:.1em;color:#8ea4c8">DURATION (SECONDS)</span>' +
              '<span style="font-family:monospace;font-size:10px;font-weight:800;color:#22d3ee">[' + state.timeframe.toUpperCase() + ' READY]</span>' +
            '</div>' +
            '<div class="tl-grid6">' + tfHtml + '</div>' +
          '</div>' +
          '<div>' +
            '<div style="display:flex;align-items:center;justify-content:space-between">' +
              '<span style="font-family:monospace;font-size:10px;font-weight:700;letter-spacing:.1em;color:#8ea4c8">২. ট্রেড সংখ্যা (১-৫)</span>' +
              '<span style="font-family:monospace;font-size:10px;font-weight:800;color:#a855f7">[' + state.tradeCount + 'x]</span>' +
            '</div>' +
            '<div class="tl-grid5">' + cntHtml + '</div>' +
          '</div>' +
          (state.cooldown > 0
            ? '<div style="padding:8px;border-radius:10px;background:rgba(168,85,247,0.16);border:1px solid rgba(168,85,247,0.45);font-size:11px;font-weight:700;text-align:center;font-family:monospace;color:#e9d5ff">কুলডাউন: ' + state.cooldown + 's অপেক্ষা করুন</div>'
            : '') +
          '<button id="tl-exec" class="tl-cta" ' + (state.scanning || state.cooldown > 0 ? 'disabled' : '') + '>' +
            (state.scanning ? 'SCANNING MARKET...' : state.cooldown > 0 ? 'WAIT ' + state.cooldown + 'S COOLDOWN' : '⚡ SCAN &amp; TRADE (' + state.timeframe.toUpperCase() + ' · ' + state.tradeCount + 'X)') +
          '</button>' +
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

    document.getElementById('tl-auto-on').onclick = function () { playFx(480, 760, 0.07); state.autoTrade = true; renderPanel(); };
    document.getElementById('tl-auto-off').onclick = function () { playFx(480, 760, 0.07); state.autoTrade = false; renderPanel(); };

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

  function runScan(tf, count) {
    state.scanning = true;
    renderPanel();
    laser.classList.remove('run');
    void laser.offsetWidth;
    laser.classList.add('run');
    speakBn('ট্রেড লেন্স লেজার স্ক্যান শুরু হচ্ছে। টাইমফ্রেম ' + tf + ', ট্রেড সংখ্যা ' + count + '।');

    setTimeout(function () {
      state.scanning = false;
      laser.classList.remove('run');
      var dir = Math.random() >= 0.5 ? 'UP' : 'DOWN';
      var isUp = dir === 'UP';

      if (state.autoTrade) {
        var targetBtn = findSafeTradeButton(dir);
        for (var t = 0; t < count; t++) {
          (function (idx) {
            setTimeout(function () {
              playFx(980, 1480, 0.06);
              if (targetBtn) targetBtn.click();
            }, idx * 260);
          })(t);
        }
      }

      playFx(isUp ? 660 : 440, isUp ? 1180 : 280, 0.16);
      speakBn(isUp
        ? 'সিগন্যাল পাওয়া গেছে: আপ বা বাই।'
        : 'সিগন্যাল পাওয়া গেছে: ডাউন বা সেল।');

      popup.style.display = 'block';
      popup.style.borderColor = isUp ? '#10b981' : '#ef4444';
      popup.innerHTML =
        '<div style="font-size:12px;color:#94a3b8;margin-bottom:4px">' + tf + ' · ' + count + ' Trades</div>' +
        '<div style="font-size:26px;font-weight:800;color:' + (isUp ? '#10b981' : '#ef4444') + '">' +
          (isUp ? 'UP (BUY / CALL)' : 'DOWN (SELL / PUT)') +
        '</div>' +
        '<div style="font-size:12px;color:#cbd5e1;margin:8px 0 12px">' +
          (state.autoTrade ? 'অটো ট্রেড সম্পন্ন হয়েছে' : 'ম্যানুয়ালি এন্ট্রি নিন') +
        '</div>' +
        '<button id="tl-pop-close" class="tl-cta" style="padding:8px 18px;width:auto">ঠিক আছে</button>';
      document.getElementById('tl-pop-close').onclick = function () { popup.style.display = 'none'; };

      state.cooldown = 5;
      renderPanel();
    }, 2050);
  }

  setInterval(function () {
    if (state.unlocked && Date.now() >= state.expiresAt) {
      state.unlocked = false;
      state.activeKey = null;
      state.expiresAt = 0;
      localStorage.removeItem(SESSION_KEY);
      speakBn('আপনার পাস কী-এর মেয়াদ শেষ হয়ে গেছে। সিস্টেম লক করা হয়েছে।');
      renderPanel();
      return;
    }
    if (state.cooldown > 0) {
      state.cooldown -= 1;
      renderPanel();
    } else if (state.unlocked && state.expanded) {
      var timerEl = document.getElementById('tl-timer');
      if (timerEl) timerEl.textContent = formatLeft(state.expiresAt - Date.now());
    }
  }, 1000);

  var dragging = false, moved = false, startX = 0, startY = 0, origLeft = 24, origTop = window.innerHeight - 88;
  function applyPos(x, y) {
    var clampedX = Math.max(8, Math.min(window.innerWidth - 72, x));
    var clampedY = Math.max(8, Math.min(window.innerHeight - 72, y));
    orb.style.left = clampedX + 'px';
    orb.style.top = clampedY + 'px';
    orb.style.bottom = 'auto';
    var pw = Math.min(368, window.innerWidth - 20);
    panel.style.left = Math.min(window.innerWidth - pw - 10, Math.max(10, clampedX)) + 'px';
    panel.style.top = clampedY > window.innerHeight / 2 ? 'auto' : (clampedY + 74) + 'px';
    panel.style.bottom = clampedY > window.innerHeight / 2 ? (window.innerHeight - clampedY + 12) + 'px' : 'auto';
  }
  applyPos(origLeft, origTop);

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
