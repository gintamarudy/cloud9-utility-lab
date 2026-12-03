// Utility Lab — tactical throw trainer (original mini-game, no third-party assets)
// Session: 8 rounds, mouse-only, under 3 minutes. Scores live in localStorage.
(function () {
  'use strict';

  // ---------- Config ----------
  var W = 800, H = 520;
  var ROUNDS = 8;
  var ROUND_TIME = 8;            // seconds to throw each round
  var FLIGHT_MS = 450;           // projectile travel time
  var FEEDBACK_MS = 950;         // pause showing the result before next round
  var SPAWN = { x: 400, y: 492 }; // thrower position (bottom center)

  // Target spawn anchors (doorways / chokepoints of the original map).
  // Kept clear of walls/crates: every anchor is >= 50px (pulsing zone radius)
  // from any obstacle at zero jitter, so the glowing zone never hides behind cover.
  var ANCHORS = [
    { x: 150, y: 160 }, { x: 640, y: 150 }, { x: 500, y: 250 },
    { x: 180, y: 380 }, { x: 640, y: 380 }, { x: 330, y: 130 },
    { x: 260, y: 300 }, { x: 560, y: 300 }, { x: 160, y: 230 },
    { x: 620, y: 240 }, { x: 300, y: 180 }, { x: 430, y: 400 }
  ];

  // Map walls (visual cover) — original layout "YARD-01"
  var WALLS = [
    { x: 0, y: 0, w: 800, h: 14 }, { x: 0, y: 506, w: 800, h: 14 },
    { x: 0, y: 0, w: 14, h: 520 }, { x: 786, y: 0, w: 14, h: 520 },
    { x: 300, y: 60, w: 200, h: 18 }, { x: 90, y: 200, w: 18, h: 140 },
    { x: 692, y: 200, w: 18, h: 140 }, { x: 330, y: 330, w: 140, h: 18 },
    { x: 200, y: 430, w: 120, h: 18 }, { x: 480, y: 430, w: 120, h: 18 }
  ];
  var CRATES = [
    { x: 230, y: 90, s: 34 }, { x: 540, y: 90, s: 34 },
    { x: 120, y: 300, s: 30 }, { x: 660, y: 300, s: 30 },
    { x: 380, y: 180, s: 30 }
  ];

  var UTIL = {
    smoke: { label: 'SMOKE', radius: 70, max: 100, falloff: 110, perfect: 20, perfectBonus: 25, accK: 0.9 },
    flash: { label: 'FLASH', radius: 26, max: 200, falloff: 60, perfect: 12, perfectBonus: 50, accK: 1.6 }
  };

  var BOARD_KEY = 'utilityLabBoardV1';

  // ---------- DOM ----------
  var $ = function (id) { return document.getElementById(id); };
  var canvas = $('game'), ctx = canvas.getContext('2d');
  var screens = { start: $('screen-start'), play: $('screen-play'), score: $('screen-score') };

  // ---------- State ----------
  var state = {
    screen: 'start',
    round: 0,            // 1-based during play
    score: 0,
    streak: 0, bestStreak: 0,
    accSum: 0,           // sum of per-round accuracy
    utility: 'smoke',
    target: null,        // {x, y}
    phase: 'idle',       // idle | aiming | flying | feedback
    roundDeadline: 0,    // performance.now() ms
    projectile: null,    // {x0,y0,x1,y1,t0,kind} — utility locked at launch
    effect: null,        // {kind, x, y, t0}
    popup: null,         // {text, x, y, t0, good}
    sessionStart: 0, sessionTime: 0,
    lastScore: null,     // last round points
    savedThisSession: false,
    muted: false
  };

  // ---------- Audio (synthesized, WebAudio only) ----------
  var audioCtx = null;
  function ensureAudio() {
    if (state.muted) return null;
    try {
      if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
      if (audioCtx.state === 'suspended') audioCtx.resume();
      return audioCtx;
    } catch (e) { return null; }
  }
  function beep(freq, dur, type, gain) {
    var ac = ensureAudio(); if (!ac) return;
    try {
      var o = ac.createOscillator(), g = ac.createGain();
      o.type = type || 'sine'; o.frequency.value = freq;
      g.gain.setValueAtTime(gain || 0.08, ac.currentTime);
      g.gain.exponentialRampToValueAtTime(0.001, ac.currentTime + dur);
      o.connect(g); g.connect(ac.destination);
      o.start(); o.stop(ac.currentTime + dur);
    } catch (e) { /* audio is best-effort */ }
  }
  function sndThrow() { beep(300, 0.18, 'triangle', 0.06); }
  function sndHit(good) { beep(good ? 880 : 520, 0.15, 'sine', 0.09); if (good) setTimeout(function () { beep(1174, 0.2, 'sine', 0.09); }, 90); }
  function sndPerfect() { [660, 880, 1320].forEach(function (f, i) { setTimeout(function () { beep(f, 0.18, 'sine', 0.09); }, i * 90); }); }

  // ---------- Leaderboard ----------
  function loadBoard() {
    try {
      var raw = localStorage.getItem(BOARD_KEY);
      var arr = raw ? JSON.parse(raw) : [];
      return Array.isArray(arr) ? arr : [];
    } catch (e) { return state._memBoard || (state._memBoard = []); }
  }
  function saveBoard(arr) {
    try { localStorage.setItem(BOARD_KEY, JSON.stringify(arr)); }
    catch (e) { state._memBoard = arr; }
  }
  function addScore(name, score, acc) {
    var board = loadBoard();
    board.push({ name: (name || 'ACE').toUpperCase().slice(0, 3), score: score, acc: Math.round(acc), date: Date.now() });
    board.sort(function (a, b) { return b.score - a.score; });
    board = board.slice(0, 5);
    saveBoard(board);
    return board;
  }
  function renderBoard(el, highlightIdx) {
    var board = loadBoard();
    if (!board.length) { el.innerHTML = '<li><span class="empty">No scores yet — be the first.</span></li>'; return; }
    el.innerHTML = board.map(function (e, i) {
      return '<li' + (i === highlightIdx ? ' class="me"' : '') + '><span>#' + (i + 1) + ' &nbsp;' + e.name + '</span><span>' + e.score + ' pts · ' + e.acc + '% acc</span></li>';
    }).join('');
  }

  // ---------- Screens ----------
  function show(name) {
    state.screen = name;
    Object.keys(screens).forEach(function (k) { screens[k].classList.toggle('hidden', k !== name); });
    if (name === 'start') renderBoard($('board-start'), -1);
  }

  // ---------- Game flow ----------
  function startSession() {
    state.round = 0; state.score = 0; state.streak = 0; state.bestStreak = 0;
    state.accSum = 0; state.savedThisSession = false; state.lastScore = null;
    state.sessionStart = performance.now();
    $('btn-save').disabled = false; $('save-msg').textContent = '';
    show('play');
    nextRound();
  }

  function pickTarget() {
    var a = ANCHORS[Math.floor(Math.random() * ANCHORS.length)];
    return { x: a.x + (Math.random() * 30 - 15), y: a.y + (Math.random() * 30 - 15) };
  }

  function nextRound() {
    state.round++;
    if (state.round > ROUNDS) { endSession(); return; }
    state.target = pickTarget();
    state.phase = 'aiming';
    state.roundDeadline = performance.now() + ROUND_TIME * 1000;
    state.projectile = null; state.effect = null; state.popup = null;
    $('hud-round').textContent = state.round + '/' + ROUNDS;
    $('hud-score').textContent = state.score;
    $('hud-streak').textContent = state.streak;
    updateUtilityButtons();
  }

  function throwAt(x, y) {
    if (state.phase !== 'aiming') return;
    var now = performance.now();
    // Input can arrive before the next timer callback, even after time is up.
    if (now >= state.roundDeadline) { tick(); return; }
    state.phase = 'flying';
    state.projectile = { x0: SPAWN.x, y0: SPAWN.y, x1: x, y1: y, t0: now, kind: state.utility };
    sndThrow();
  }

  function resolveThrow(x, y, kind) {
    var u = UTIL[kind];
    var d = Math.hypot(x - state.target.x, y - state.target.y);
    var pts = Math.max(0, Math.round(u.max * (1 - d / u.falloff)));
    var perfect = d <= u.perfect;
    if (perfect) pts += u.perfectBonus;
    var acc = Math.max(0, Math.round(100 - d * u.accK));

    state.lastScore = pts;
    state.score += pts;
    state.accSum += acc;
    if (pts > 0) { state.streak++; state.bestStreak = Math.max(state.bestStreak, state.streak); }
    else state.streak = 0;

    state.effect = { kind: kind, x: x, y: y, t0: performance.now() };
    state.popup = {
      text: pts > 0 ? (perfect ? 'PERFECT +' + pts : '+' + pts) : 'MISS',
      x: x, y: y - 18, t0: performance.now(), good: pts > 0
    };
    if (perfect) sndPerfect(); else sndHit(pts > 0);
    $('hud-score').textContent = state.score;
    $('hud-streak').textContent = state.streak;

    state.phase = 'feedback';
    state._feedbackUntil = performance.now() + FEEDBACK_MS;
  }

  function endSession() {
    state.phase = 'idle';
    state.sessionTime = (performance.now() - state.sessionStart) / 1000;
    var avgAcc = Math.round(state.accSum / ROUNDS);
    $('score-big').textContent = state.score;
    $('score-title').textContent = state.score >= 600 ? 'SHARP SHOOTER!' : state.score >= 350 ? 'SOLID RUN!' : 'SESSION COMPLETE';
    $('score-stats').innerHTML =
      'Avg accuracy <b>' + avgAcc + '%</b> &nbsp;·&nbsp; Best streak <b>' + state.bestStreak + '</b><br>' +
      'Time <b>' + fmtTime(state.sessionTime) + '</b> &nbsp;·&nbsp; Rounds <b>' + ROUNDS + '</b>';
    renderBoard($('board-score'), -1);
    show('score');
    state._avgAcc = avgAcc;
  }

  function fmtTime(sec) {
    var m = Math.floor(sec / 60), s = Math.floor(sec % 60);
    return m + ':' + (s < 10 ? '0' : '') + s;
  }

  function updateUtilityButtons() {
    $('btn-smoke').classList.toggle('selected', state.utility === 'smoke');
    $('btn-flash').classList.toggle('selected', state.utility === 'flash');
    if (state.phase === 'aiming') {
      $('round-hint').textContent = 'Round ' + state.round + ' — cover the zone with ' + UTIL[state.utility].label + '!';
    }
  }

  // ---------- Rendering ----------
  function draw(now) {
    ctx.clearRect(0, 0, W, H);
    // floor + grid
    ctx.fillStyle = '#0e1420'; ctx.fillRect(0, 0, W, H);
    ctx.strokeStyle = 'rgba(255,255,255,0.04)'; ctx.lineWidth = 1;
    for (var gx = 40; gx < W; gx += 40) { ctx.beginPath(); ctx.moveTo(gx, 0); ctx.lineTo(gx, H); ctx.stroke(); }
    for (var gy = 40; gy < H; gy += 40) { ctx.beginPath(); ctx.moveTo(0, gy); ctx.lineTo(W, gy); ctx.stroke(); }

    // site labels
    ctx.fillStyle = 'rgba(255,255,255,0.10)';
    ctx.font = 'bold 44px Segoe UI, Arial, sans-serif';
    ctx.fillText('SITE A', 60, 120);
    ctx.fillText('SITE B', 610, 470);

    // crates
    CRATES.forEach(function (c) {
      ctx.fillStyle = '#3d4c63'; ctx.fillRect(c.x, c.y, c.s, c.s);
      ctx.strokeStyle = '#55688a'; ctx.strokeRect(c.x + 3, c.y + 3, c.s - 6, c.s - 6);
    });
    // walls
    ctx.fillStyle = '#2a3648';
    WALLS.forEach(function (w) { ctx.fillRect(w.x, w.y, w.w, w.h); });

    if (state.screen !== 'play') return;

    // target zone (pulsing)
    if (state.target && (state.phase === 'aiming' || state.phase === 'flying')) {
      var pulse = 1 + 0.08 * Math.sin(now / 180);
      var r = 46 * pulse;
      ctx.beginPath(); ctx.arc(state.target.x, state.target.y, r, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(255,176,32,0.18)'; ctx.fill();
      ctx.setLineDash([8, 6]);
      ctx.strokeStyle = '#ffb020'; ctx.lineWidth = 2.5; ctx.stroke();
      ctx.setLineDash([]);
      ctx.beginPath(); ctx.arc(state.target.x, state.target.y, 5, 0, Math.PI * 2);
      ctx.fillStyle = '#ffb020'; ctx.fill();
    }

    // spawn marker
    ctx.beginPath(); ctx.arc(SPAWN.x, SPAWN.y, 12, 0, Math.PI * 2);
    ctx.fillStyle = '#4dd0a6'; ctx.fill();
    ctx.fillStyle = '#0b0f16'; ctx.font = 'bold 11px Arial'; ctx.textAlign = 'center';
    ctx.fillText('YOU', SPAWN.x, SPAWN.y + 4); ctx.textAlign = 'left';

    // projectile (position only — completion is handled by tick(), not rAF,
    // so game logic never depends on frame rate)
    if (state.projectile) {
      var p = state.projectile;
      var t = Math.min(1, (now - p.t0) / FLIGHT_MS);
      var px = p.x0 + (p.x1 - p.x0) * t;
      var py = p.y0 + (p.y1 - p.y0) * t - Math.sin(t * Math.PI) * 70; // arc
      ctx.beginPath(); ctx.arc(px, py, 7, 0, Math.PI * 2);
      ctx.fillStyle = p.kind === 'smoke' ? '#c8ccd4' : '#fff7ae'; ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.5)'; ctx.lineWidth = 1.5; ctx.stroke();
    }

    // effect (smoke puff / flash burst)
    if (state.effect) {
      var e = state.effect;
      var et = (now - e.t0) / 1000; // seconds
      if (et > 1.1) { state.effect = null; }
      else if (e.kind === 'smoke') {
        var sr = 70 * Math.min(1, et * 2.2);
        ctx.beginPath(); ctx.arc(e.x, e.y, sr, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(200,204,212,' + (0.55 * (1 - et / 1.1)) + ')'; ctx.fill();
        ctx.beginPath(); ctx.arc(e.x, e.y, 46, 0, Math.PI * 2);
        ctx.strokeStyle = 'rgba(255,176,32,0.8)'; ctx.lineWidth = 2; ctx.stroke();
      } else {
        var fr = 26 + et * 90;
        ctx.beginPath(); ctx.arc(e.x, e.y, fr, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(255,247,174,' + (0.85 * (1 - et / 1.1)) + ')'; ctx.fill();
        ctx.beginPath(); ctx.arc(e.x, e.y, 26, 0, Math.PI * 2);
        ctx.strokeStyle = 'rgba(255,255,255,0.9)'; ctx.lineWidth = 2; ctx.stroke();
      }
    }

    // popup
    if (state.popup) {
      var pop = state.popup;
      var pt = (now - pop.t0) / 1000;
      if (pt > 1.0) state.popup = null;
      else {
        ctx.font = 'bold 26px Segoe UI, Arial, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillStyle = pop.good ? '#7ee2a0' : '#ff7a7a';
        ctx.globalAlpha = 1 - pt;
        ctx.fillText(pop.text, pop.x, pop.y - pt * 26);
        ctx.globalAlpha = 1; ctx.textAlign = 'left';
      }
    }

    // (round timer + phase transitions live in tick(), not here — see below)
  }

  function loop(now) {
    draw(now || performance.now());
    requestAnimationFrame(loop);
  }

  // Timer-driven state machine (setInterval, not rAF): projectile landing,
  // round timeout and feedback -> next round. Keeps logic correct even when
  // frames are throttled, and makes the game headless-testable.
  function tick() {
    if (state.screen !== 'play') return;
    var now = performance.now();
    if (state.phase === 'flying' && state.projectile) {
      if (now - state.projectile.t0 >= FLIGHT_MS) {
        var p = state.projectile; state.projectile = null;
        resolveThrow(p.x1, p.y1, p.kind);
      }
    }
    if (state.phase === 'aiming') {
      var remain = Math.max(0, (state.roundDeadline - now) / 1000);
      $('hud-time').textContent = remain.toFixed(1);
      $('round-bar-fill').style.width = (remain / ROUND_TIME * 100) + '%';
      if (remain <= 0) {
        state.streak = 0; // timeout: 0 points, 0 accuracy
        state.popup = { text: 'TOO SLOW', x: state.target.x, y: state.target.y - 18, t0: now, good: false };
        $('hud-streak').textContent = state.streak;
        state.phase = 'feedback';
        state._feedbackUntil = now + FEEDBACK_MS;
      }
    } else if (state.phase === 'feedback') {
      // Timer is spent: show 0.0 instead of freezing on the last aiming value.
      $('hud-time').textContent = '0.0';
      $('round-bar-fill').style.width = '0%';
      if (now >= state._feedbackUntil) nextRound();
    }
  }
  setInterval(tick, 50);

  // ---------- Input ----------
  function canvasPos(ev) {
    var rect = canvas.getBoundingClientRect();
    // clientLeft/clientTop = border width; clientWidth/Height = content box
    return {
      x: (ev.clientX - rect.left - canvas.clientLeft) * (W / canvas.clientWidth),
      y: (ev.clientY - rect.top - canvas.clientTop) * (H / canvas.clientHeight)
    };
  }
  canvas.addEventListener('click', function (ev) {
    if (state.screen !== 'play') return;
    var p = canvasPos(ev);
    throwAt(p.x, p.y);
  });
  canvas.addEventListener('pointerdown', ensureAudio);

  $('btn-play').addEventListener('click', function () { ensureAudio(); startSession(); });
  $('btn-again').addEventListener('click', function () { startSession(); });
  $('btn-smoke').addEventListener('click', function () { state.utility = 'smoke'; updateUtilityButtons(); });
  $('btn-flash').addEventListener('click', function () { state.utility = 'flash'; updateUtilityButtons(); });
  $('btn-mute').addEventListener('click', function () {
    state.muted = !state.muted;
    $('btn-mute').textContent = state.muted ? '🔇' : '🔊';
  });
  $('btn-save').addEventListener('click', function () {
    if (state.savedThisSession) return;
    var name = $('input-name').value.trim() || 'ACE';
    var board = addScore(name, state.score, state._avgAcc || 0);
    var idx = board.findIndex(function (e) { return e.score === state.score && e.name === name.toUpperCase().slice(0, 3); });
    renderBoard($('board-score'), idx);
    renderBoard($('board-start'), -1);
    state.savedThisSession = true;
    $('btn-save').disabled = true;
    $('save-msg').textContent = 'Saved to the local board.';
  });

  // ---------- Boot ----------
  show('start');
  requestAnimationFrame(loop);

  // ---------- Built-in self-test (?autotest=1) ----------
  // Simulates two full sessions with real DOM clicks and reports into
  // #autotest-result + document.title. Headless-verifiable, no fake data.
  function autotestClickCanvas(cx, cy) {
    var rect = canvas.getBoundingClientRect();
    var ev = new MouseEvent('click', {
      bubbles: true, cancelable: true,
      clientX: rect.left + canvas.clientLeft + cx * (canvas.clientWidth / W),
      clientY: rect.top + canvas.clientTop + cy * (canvas.clientHeight / H)
    });
    canvas.dispatchEvent(ev);
  }
  function sleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
  async function waitFor(cond, timeoutMs) {
    var t0 = Date.now();
    while (Date.now() - t0 < timeoutMs) { if (cond()) return true; await sleep(60); }
    return cond();
  }
  async function playSession(clickFn) {
    for (var r = 0; r < ROUNDS; r++) {
      var ok = await waitFor(function () { return state.screen === 'play' && state.phase === 'aiming'; }, 5000);
      if (!ok) return 'round ' + (r + 1) + ': never reached aiming phase (screen=' + state.screen + ', phase=' + state.phase + ')';
      var t = state.target;
      clickFn(t);
      await sleep(FLIGHT_MS + FEEDBACK_MS + 300);
    }
    var done = await waitFor(function () { return state.screen === 'score'; }, 5000);
    return done ? null : 'score screen never appeared';
  }
  async function runAutotest() {
    var out = [];
    try {
      // Session 1: perfect throws (click dead-center on the target, smoke)
      $('btn-play').click();
      var err = await playSession(function (t) { autotestClickCanvas(t.x, t.y); });
      if (err) throw new Error('session1: ' + err);
      var s1 = state.score;
      if (s1 <= 0) throw new Error('session1 score is ' + s1 + ', expected > 0 for perfect throws');
      if (state.sessionTime >= 180) throw new Error('session1 took ' + state.sessionTime.toFixed(1) + 's, must be < 180s');
      $('input-name').value = 'TST';
      $('btn-save').click();
      var board = loadBoard();
      if (!board.length || board[0].score !== s1) throw new Error('leaderboard did not store session1 score ' + s1);
      out.push('session1 score=' + s1 + ' time=' + state.sessionTime.toFixed(1) + 's board_saved=ok');

      // Session 2: instant reset + deliberate misses (far corner)
      $('btn-again').click();
      if (state.screen !== 'play' || state.round !== 1 || state.score !== 0)
        throw new Error('reset failed: screen=' + state.screen + ' round=' + state.round + ' score=' + state.score);
      out.push('reset=ok');
      err = await playSession(function () { autotestClickCanvas(30, 30); });
      if (err) throw new Error('session2: ' + err);
      var s2 = state.score;
      if (s2 >= s1) throw new Error('session2 score ' + s2 + ' should be far below session1 ' + s1);
      out.push('session2 score=' + s2 + ' (misses)');

      var msg = 'AUTOTEST PASS — ' + out.join(' | ');
      $('autotest-result').textContent = msg;
      document.title = msg;
      window.__autotestDone = true;
    } catch (e) {
      var msg2 = 'AUTOTEST FAIL — ' + e.message + ' | ' + out.join(' | ');
      $('autotest-result').textContent = msg2;
      document.title = msg2;
      window.__autotestDone = true;
    }
  }
  if (/[?&]autotest=1/.test(location.search)) {
    window.addEventListener('load', function () { setTimeout(runAutotest, 400); });
  }
  // Dev hook: ?autostart=1 jumps straight into round 1 (visual checks).
  if (/[?&]autostart=1/.test(location.search)) {
    window.addEventListener('load', function () { setTimeout(function () { $('btn-play').click(); }, 400); });
  }
})();
