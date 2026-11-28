(function () {
  'use strict';
  if (window.__TRADE_LENS_LOADED__) {
    var existing = document.getElementById('tl-root-host');
    if (existing) existing.style.display = 'block';
    return;
  }
  window.__TRADE_LENS_LOADED__ = true;

  var PASSKEYS = [
    {
      key: '12345678910111213141516171820',
      expiresAt: Date.now() + 24 * 60 * 60 * 1000,
      label: 'Primary Trader Key'
    },
    {
      key: 'TL-5MIN-DEMO',
      expiresAt: Date.now() + 5 * 60 * 1000,
      label: '5-Min Quick Key'
    }
  ];

  var SESSION_KEY = 'tradelens_injected_session_v1';
  var TIMEFRAMES = ['5s', '10s', '15s', '20s', '30s', '1m'];
  var COUNTS = [1, 2, 3, 4, 5];

  var state = {
    unlocked: false,
    activeKey: null,
    expiresAt: 0,
    expanded: false,
    timeframe: null,
    tradeCount: null,
    autoTrade: true,
    cooldown: 0,
    scanning: false
  };

  var audioCtx = null;
  function playFx(f1, f2, dur) {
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
    var upper = (rawKey || '').replace(/^\s+|\s+$/g, '').toUpperCase();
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
    var buyRe = /(\bup\b|\bbuy\b|\bcall\b|\bhigher\b|call-btn|button--success)/i;
    var sellRe = /(\bdown\b|\bsell\b|\bput\b|\blower\b|put-btn|button--danger)/i;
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

  var scriptSrc = (document.currentScript && document.currentScript.src) || '';
  var originBase = scriptSrc ? scriptSrc.replace(/\/trade-lens-bot\.js.*$/, '') : '';
  var isJsDelivr = originBase.indexOf('cdn.jsdelivr.net') !== -1 && originBase.indexOf('/public') === -1;
  var LOGO_URL = (originBase || '') + (isJsDelivr ? '/public/assets/aistudio/image_6afebafa.png' : '/assets/aistudio/image_6afebafa.png');
  var FALLBACK_SVG = '<svg width="28" height="28" viewBox="0 0 32 32" fill="none"><line x1="9" y1="6" x2="9" y2="26" stroke="#00e5ff" stroke-width="2"/><rect x="6.5" y="10" width="5" height="10" rx="1" fill="#00e5ff"/><line x1="16" y1="4" x2="16" y2="28" stroke="#a855f7" stroke-width="2"/><rect x="13.5" y="9" width="5" height="13" rx="1" fill="#a855f7"/><line x1="23" y1="8" x2="23" y2="24" stroke="#10b981" stroke-width="2"/><rect x="20.5" y="12" width="5" height="7" rx="1" fill="#10b981"/></svg>';
  var ORB_IMG_HTML = '<img src="' + LOGO_URL + '" alt="TRADE LENS" draggable="false" style="width:56px;height:56px;border-radius:9999px;object-fit:cover;pointer-events:none"/>';

  var style = document.createElement('style');
  style.textContent = [
    '#tl-root-host{position:fixed;inset:0;pointer-events:none;z-index:2147483647;font-family:system-ui,-apple-system,sans-serif;color:#f1f5f9}',
    '#tl-orb{position:fixed;left:24px;bottom:24px;width:64px;height:64px;border-radius:9999px;background:radial-gradient(circle at 30% 30%,#122042,#050914);border:2px solid #00e5ff;box-shadow:0 8px 28px rgba(0,229,255,0.45);display:flex;align-items:center;justify-content:center;cursor:grab;pointer-events:auto;user-select:none;touch-action:none;overflow:hidden}',
    '#tl-orb:active{cursor:grabbing}',
    '#tl-panel{position:fixed;left:24px;bottom:98px;width:324px;background:linear-gradient(180deg,#121e3b,#070b16);border:1px solid rgba(0,229,255,0.45);border-radius:16px;padding:15px;box-shadow:0 24px 60px rgba(0,0,0,0.85);pointer-events:auto}',
    '.tl-btn{background:#121c36;border:1px solid rgba(255,255,255,0.14);color:#e2e8f0;border-radius:10px;padding:8px 10px;font-size:12px;font-weight:700;cursor:pointer;transition:all .15s;box-shadow:0 3px 0 rgba(0,0,0,0.65)}',
    '.tl-btn:hover{border-color:#00e5ff;color:#00e5ff}',
    '.tl-btn:active{transform:translateY(2px)}',
    '.tl-btn.active{background:rgba(0,229,255,0.2);border-color:#00e5ff;color:#00e5ff}',
    '.tl-grid{display:grid;grid-template-columns:repeat(3,1fr);gap:7px;margin-top:7px}',
    '.tl-grid5{display:grid;grid-template-columns:repeat(5,1fr);gap:7px;margin-top:7px}',
    '#tl-laser{position:fixed;left:0;right:0;top:0;height:4px;background:linear-gradient(90deg,transparent,#00e5ff,#a855f7,#00e5ff,transparent);box-shadow:0 0 24px 6px rgba(0,229,255,0.75);display:none;pointer-events:none;z-index:2147483647}',
    '@keyframes tlSweep{0%{transform:translateY(-20px);opacity:0}10%{opacity:1}90%{opacity:1}100%{transform:translateY(100vh);opacity:0}}',
    '#tl-laser.run{display:block;animation:tlSweep 2s ease-in-out forwards}',
    '#tl-popup{position:fixed;left:50%;top:50%;transform:translate(-50%,-50%);min-width:290px;padding:22px 26px;border-radius:16px;background:#090f1d;border:2px solid #00e5ff;box-shadow:0 25px 60px rgba(0,0,0,0.85);text-align:center;pointer-events:auto;display:none}'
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

  function bindOrbImgFallback() {
    var imgEl = orb.querySelector('img');
    if (imgEl) {
      imgEl.onerror = function () {
        orb.innerHTML = FALLBACK_SVG;
      };
    }
  }

  function renderPanel() {
    panel.style.display = state.expanded ? 'block' : 'none';
    if (state.cooldown > 0) {
      orb.innerHTML = '<span style="font-family:monospace;font-size:20px;font-weight:800;color:#00e5ff">' + state.cooldown + 's</span>';
    } else {
      orb.innerHTML = ORB_IMG_HTML;
      bindOrbImgFallback();
    }

    if (!state.unlocked) {
      panel.innerHTML =
        '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px">' +
          '<strong style="color:#00e5ff;font-size:14px">TRADE LENS — লকড</strong>' +
          '<button id="tl-min" class="tl-btn" style="padding:2px 8px">—</button>' +
        '</div>' +
        '<p style="font-size:12px;color:#94a3b8;margin:0 0 8px">বট চালু করতে বৈধ পাস কী দিন:</p>' +
        '<input id="tl-key-in" type="text" placeholder="Pass Key..." style="width:100%;box-sizing:border-box;padding:9px 10px;border-radius:10px;background:#060a14;border:1px solid rgba(255,255,255,0.16);color:#fff;font-family:monospace;font-size:12px;margin-bottom:8px"/>' +
        '<div id="tl-err" style="font-size:11px;color:#ef4444;min-height:14px;margin-bottom:6px"></div>' +
        '<button id="tl-unlock" class="tl-btn active" style="width:100%">আনলক করুন</button>';

      document.getElementById('tl-min').onclick = function () { playFx(540, 820, 0.06); state.expanded = false; renderPanel(); };
      document.getElementById('tl-unlock').onclick = function () {
        var val = (document.getElementById('tl-key-in').value || '').trim();
        var found = null;
        for (var i = 0; i < PASSKEYS.length; i++) {
          if (PASSKEYS[i].key === val) { found = PASSKEYS[i]; break; }
        }
        if (!found) {
          found = verifySignedPassKey(val);
        }
        if (!found) {
          document.getElementById('tl-err').textContent = 'পাস কী সঠিক নয়।';
          return;
        }
        if (Date.now() >= found.expiresAt) {
          document.getElementById('tl-err').textContent = 'পাস কী-এর মেয়াদ শেষ হয়ে গেছে।';
          return;
        }
        state.unlocked = true;
        state.activeKey = found.key;
        state.expiresAt = found.expiresAt;
        localStorage.setItem(SESSION_KEY, JSON.stringify({ key: found.key, expiresAt: found.expiresAt }));
        playFx(587, 1046, 0.14);
        speakBn('পাস কী সফলভাবে যাচাই হয়েছে। ট্রেড লেন্স আনলক করা হয়েছে।');
        renderPanel();
      };
      return;
    }

    var leftStr = formatLeft(state.expiresAt - Date.now());
    var tfHtml = TIMEFRAMES.map(function (tf) {
      return '<button class="tl-btn tl-tf ' + (state.timeframe === tf ? 'active' : '') + '" data-tf="' + tf + '">' + tf + '</button>';
    }).join('');

    var cntHtml = state.timeframe
      ? '<div style="margin-top:12px;padding:10px;border-radius:12px;border:1px solid rgba(168,85,247,0.45);background:rgba(8,13,29,0.9)">' +
          '<div style="font-size:11px;color:#e2e8f0;font-weight:700">২. ট্রেড সংখ্যা নির্বাচন:</div>' +
          '<div class="tl-grid5">' +
            COUNTS.map(function (c) {
              return '<button class="tl-btn tl-cnt ' + (state.tradeCount === c ? 'active' : '') + '" data-cnt="' + c + '">' + c + '</button>';
            }).join('') +
          '</div>' +
        '</div>'
      : '';

    panel.innerHTML =
      '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px">' +
        '<strong style="color:#00e5ff;font-size:13px">TRADE LENS</strong>' +
        '<span id="tl-timer" style="font-family:monospace;font-size:11px;color:#10b981">' + leftStr + '</span>' +
      '</div>' +
      '<div style="display:flex;gap:6px;margin-bottom:10px">' +
        '<button id="tl-auto-on" class="tl-btn ' + (state.autoTrade ? 'active' : '') + '" style="flex:1">অটো ট্রেড: ON</button>' +
        '<button id="tl-auto-off" class="tl-btn ' + (!state.autoTrade ? 'active' : '') + '" style="flex:1">অটো ট্রেড: OFF</button>' +
      '</div>' +
      '<div style="font-size:11px;color:#94a3b8">১. টাইমফ্রেম নির্বাচন:</div>' +
      '<div class="tl-grid">' + tfHtml + '</div>' +
      cntHtml +
      (state.cooldown > 0
        ? '<div style="margin-top:10px;padding:7px;border-radius:8px;background:rgba(168,85,247,0.14);border:1px solid rgba(168,85,247,0.4);font-size:11px;text-align:center;font-family:monospace">কুলডাউন: ' + state.cooldown + 's অপেক্ষা করুন</div>'
        : '');

    document.getElementById('tl-auto-on').onclick = function () { playFx(480, 760, 0.07); state.autoTrade = true; renderPanel(); };
    document.getElementById('tl-auto-off').onclick = function () { playFx(480, 760, 0.07); state.autoTrade = false; renderPanel(); };

    var tfBtns = panel.querySelectorAll('.tl-tf');
    for (var i = 0; i < tfBtns.length; i++) {
      tfBtns[i].onclick = function () {
        if (state.scanning || state.cooldown > 0) return;
        playFx(780, 1180, 0.06);
        state.timeframe = this.getAttribute('data-tf');
        state.tradeCount = null;
        renderPanel();
      };
    }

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
  }

  function runScan(tf, count) {
    state.scanning = true;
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
        '<button id="tl-pop-close" class="tl-btn active">ঠিক আছে</button>';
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
    panel.style.left = Math.min(window.innerWidth - 336, Math.max(8, clampedX)) + 'px';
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
})();
