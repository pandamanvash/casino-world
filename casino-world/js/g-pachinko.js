// Casino World pachinko parlor: six original machines on the shared physics engine (js/lib/pachi-engine.js).
//   pachi-coral   Coral Carnival     sweet spec, bright reef, odd numbers start the Tide Rush
//   pachi-tower   Clockwork Tower    hanemono: no screen, wings + tower + V pocket, all physical
//   pachi-heist   Silver Fox Heist   trigger grip on lock-ons and the vault, steer the getaway with the handle
//   pachi-hollow  Hollow Channel     horror: hands drop over the glass, shake, a wind that moves the balls
//   pachi-seraph  Seraph Protocol    mecha: a cabinet head that rises on big reaches, episode jackpots
//   pachi-fist    Wasteland Fist     high volatility, battle mode rush
// Screen sequences are drawn in code. A machine can also play video clips if VIDEO[id][event] is set to a URL
// (for example clips rendered later in ComfyUI): events are reach2, reach3, jackpot, rush.
(function () {
  'use strict';
  const PE = window.PachiEngine; const CWm = window.CW;
  if (!PE || !CWm) return;
  const { W, H, CX } = PE;
  const VIDEO = { 'pachi-coral': {}, 'pachi-tower': {}, 'pachi-heist': {}, 'pachi-hollow': {}, 'pachi-seraph': {}, 'pachi-fist': {} };
  const TAU = Math.PI * 2;
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const ease = (k) => 1 - Math.pow(1 - clamp(k, 0, 1), 3);

  // ------------------------------------------------------------------ sound (own voices, honours the core mute)
  let ac = null;
  const muted = () => { try { return CWm.store.get('muted', false); } catch (e) { return false; } };
  function A() { if (!ac) { try { ac = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { ac = null; } } if (ac && ac.state === 'suspended') ac.resume(); return ac; }
  function tone(f, d, type = 'sine', v = 0.08, when = 0, slide = 0) {
    const a = A(); if (!a || muted()) return; const t = a.currentTime + when;
    const o = a.createOscillator(), g = a.createGain(); o.type = type; o.frequency.setValueAtTime(f, t);
    if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, f + slide), t + d);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(v, t + 0.008); g.gain.exponentialRampToValueAtTime(0.0001, t + d);
    o.connect(g); g.connect(a.destination); o.start(t); o.stop(t + d + 0.02);
  }
  function noise(d, v = 0.06, when = 0, hp = 2000, lp = 0) {
    const a = A(); if (!a || muted()) return; const n = Math.floor(a.sampleRate * d);
    const buf = a.createBuffer(1, n, a.sampleRate); const ch = buf.getChannelData(0); for (let i = 0; i < n; i++) ch[i] = (Math.random() * 2 - 1) * (1 - i / n);
    const s = a.createBufferSource(); s.buffer = buf; const f = a.createBiquadFilter(); f.type = lp ? 'lowpass' : 'highpass'; f.frequency.value = lp || hp;
    const g = a.createGain(); g.gain.value = v; s.connect(f); f.connect(g); g.connect(a.destination); s.start(a.currentTime + when);
  }
  const SND = {
    launch() { noise(0.03, 0.03, 0, 3000); },
    pin() { tone(3200 + Math.random() * 900, 0.018, 'square', 0.012); },
    pocket() { tone(1320, 0.05, 'square', 0.04); tone(1760, 0.07, 'square', 0.035, 0.05); },
    heso() { tone(988, 0.06, 'triangle', 0.07); tone(1480, 0.1, 'triangle', 0.06, 0.06); },
    reel() { tone(700 + Math.random() * 200, 0.02, 'square', 0.015); },
    stop() { tone(220, 0.07, 'triangle', 0.09); noise(0.03, 0.04, 0, 900); },
    reach() { [523, 659, 784, 1046].forEach((f, i) => tone(f, 0.12, 'sawtooth', 0.04, i * 0.06)); },
    hit() { [784, 988, 1175, 1568, 1976].forEach((f, i) => tone(f, 0.2, 'square', 0.05, i * 0.09)); },
    miss() { tone(300, 0.18, 'triangle', 0.05); tone(220, 0.25, 'triangle', 0.05, 0.12); },
    chaos() { for (let i = 0; i < 8; i++) tone(500 + i * 180, 0.06, 'square', 0.035, i * 0.035); noise(0.2, 0.05, 0, 1200); },
    gold() { tone(2093, 0.1, 'sine', 0.05); tone(2637, 0.15, 'sine', 0.05, 0.08); },
    hot() { for (let i = 0; i < 6; i++) tone(600 + i * 120, 0.08, 'sawtooth', 0.04, i * 0.05); },
    pay(n) { const k = Math.min(6, 1 + Math.floor(n / 4)); for (let i = 0; i < k; i++) tone(2400 + (i % 2) * 300, 0.03, 'square', 0.02, i * 0.03); },
    startle() { noise(0.6, 0.32, 0, 0, 1800); tone(70, 0.7, 'sawtooth', 0.22, 0, -30); tone(1250, 0.5, 'square', 0.06, 0.02, -900); },
    whisper() { noise(1.4, 0.06, 0, 0, 900); },
    wind() { noise(1.6, 0.08, 0, 0, 500); },
    servo() { tone(140, 0.5, 'sawtooth', 0.04, 0, 120); noise(0.4, 0.03, 0, 3000); },
    punch() { noise(0.08, 0.16, 0, 0, 900); tone(90, 0.12, 'sine', 0.18); },
    shot() { noise(0.12, 0.22, 0, 600); tone(160, 0.1, 'square', 0.08, 0, -100); },
    bell() { [1046, 1318].forEach((f, i) => tone(f, 0.6, 'sine', 0.07, i * 0.02)); },
    wing() { tone(900, 0.03, 'square', 0.03); },
    vwin() { [659, 784, 1046, 1318, 1568, 2093].forEach((f, i) => tone(f, 0.15, 'triangle', 0.07, i * 0.07)); }
  };
  const snd = (n, a) => { try { SND[n] && SND[n](a); } catch (e) { /* audio off */ } };

  // ------------------------------------------------------------------ drawing helpers
  function txt(c, s, x, y, size, col, o = {}) {
    c.save(); c.font = `${o.w || 700} ${size}px ${o.f || '"Instrument Sans", system-ui, sans-serif'}`; c.textAlign = o.a || 'center'; c.textBaseline = 'middle';
    if (o.glow) { c.shadowColor = o.glow; c.shadowBlur = o.blur || 10; }
    if (o.stroke) { c.lineWidth = o.sw || 3; c.strokeStyle = o.stroke; c.lineJoin = 'round'; c.strokeText(s, x, y); }
    c.fillStyle = col; c.fillText(s, x, y); c.restore();
  }
  function rr(c, x, y, w, h, r) { c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r); c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath(); }
  const hash = (n) => { const x = Math.sin(n * 127.1) * 43758.5453; return x - Math.floor(x); };

  // ------------------------------------------------------------------ themes
  // Each theme paints the screen (lcd) in code. lcd.bg(c,w,h,t,S) every frame; reach(c,w,h,t,k,S) over it;
  // fanfare(c,w,h,k,S) during the jackpot fanfare; rush(c,w,h,t,S) in rush mode.
  const THEMES = {};

  // ---- Coral Carnival -------------------------------------------------
  THEMES['pachi-coral'] = {
    name: 'Coral Carnival', glyph: 'CORAL', marquee: ['#0a4a78', '#5fe0ff'], vol: 'Sweet spec · low volatility',
    blurb: 'A bright reef machine with 1 in 39 odds and frequent small wins. Odd numbers start the Tide Rush.',
    board: ['#0f74a8', '#0a3558', '#063052'], accent: '#ffd84a', accent2: '#ff7aa8', pin: '#f2d48a',
    rushName: 'TIDE RUSH', roundName: 'REEF BONUS', reachNames: ['', 'BUBBLE REACH', 'SCHOOL REACH', 'WHALE REACH'],
    digitCol: (d) => ['#ff6b8b', '#ffd84a', '#7ef0a8', '#5fd0ff', '#ff9f43', '#c58bff', '#ff6b8b', '#ffe066', '#6be4ff'][d - 1],
    lcd: {
      bg(c, w, h, t, S) {
        const g = c.createLinearGradient(0, 0, 0, h); g.addColorStop(0, '#36c6f0'); g.addColorStop(0.55, '#0d77b5'); g.addColorStop(1, '#073d6b');
        c.fillStyle = g; c.fillRect(0, 0, w, h);
        c.globalAlpha = 0.18; for (let i = 0; i < 5; i++) { const x = ((i * 47 + t * 8) % (w + 60)) - 30; c.fillStyle = '#e8fbff'; c.beginPath(); c.moveTo(x, 0); c.lineTo(x + 18, 0); c.lineTo(x - 22, h); c.lineTo(x - 36, h); c.fill(); } c.globalAlpha = 1;
        for (let i = 0; i < 14; i++) { const x = hash(i) * w, y = h - ((t * (14 + hash(i + 9) * 22) + hash(i + 3) * h) % (h + 10)); c.strokeStyle = 'rgba(230,250,255,.55)'; c.lineWidth = 1; c.beginPath(); c.arc(x + Math.sin(t * 2 + i) * 3, y, 1.5 + hash(i + 5) * 2.5, 0, TAU); c.stroke(); }
        for (let i = 0; i < 4; i++) {
          const dir = i % 2 ? -1 : 1; const sp = 18 + i * 7; const x = dir > 0 ? ((t * sp + i * 60) % (w + 50)) - 25 : w - (((t * sp + i * 60) % (w + 50)) - 25); const y = 30 + i * 30 + Math.sin(t + i) * 6;
          fish(c, x, y, 8 + (i % 2) * 3, dir, ['#ffb03b', '#ff6b8b', '#ffe066', '#7ef0a8'][i]);
        }
        c.fillStyle = '#0a2c4d'; c.beginPath(); c.moveTo(0, h); for (let x = 0; x <= w; x += 10) c.lineTo(x, h - 10 - Math.sin(x * 0.09) * 5 - hash(x) * 4); c.lineTo(w, h); c.fill();
        for (let i = 0; i < 6; i++) { const x = 10 + i * 28; c.strokeStyle = ['#ff6b8b', '#ff9f43', '#c58bff'][i % 3]; c.lineWidth = 3; c.beginPath(); c.moveTo(x, h); c.quadraticCurveTo(x + Math.sin(t * 1.5 + i) * 6, h - 18, x + 3, h - 26 - (i % 2) * 6); c.stroke(); }
      },
      reach(c, w, h, t, lvl, S) {
        if (lvl >= 2) for (let i = 0; i < (lvl === 3 ? 16 : 8); i++) { const k = (t * 0.5 + i / 12) % 1; fish(c, -20 + k * (w + 40), 20 + (i * 37) % (h - 40), 7, 1, i % 2 ? '#ffe066' : '#ff9f43'); }
        if (lvl === 3) { const k = (t % 4) / 4; c.fillStyle = 'rgba(20,40,80,.75)'; c.beginPath(); c.ellipse(w * 1.4 - k * w * 1.9, h * 0.45, 70, 26, 0, 0, TAU); c.fill(); c.beginPath(); c.moveTo(w * 1.4 - k * w * 1.9 + 66, h * 0.45); c.lineTo(w * 1.4 - k * w * 1.9 + 96, h * 0.3); c.lineTo(w * 1.4 - k * w * 1.9 + 96, h * 0.6); c.fill(); }
      },
      fanfare(c, w, h, k, S) {
        c.fillStyle = `rgba(255,255,255,${0.6 * (1 - k)})`; c.fillRect(0, 0, w, h);
        for (let i = 0; i < 24; i++) { const a = i / 24 * TAU + k * 2; c.strokeStyle = i % 2 ? '#ffd84a' : '#ff7aa8'; c.lineWidth = 3; c.beginPath(); c.moveTo(w / 2, h / 2); c.lineTo(w / 2 + Math.cos(a) * w, h / 2 + Math.sin(a) * w); c.stroke(); }
        txt(c, S.rushNext ? 'TIDE RUSH!' : 'REEF BONUS', w / 2, h * 0.4, 22 + 6 * Math.sin(k * 20), '#fff', { stroke: '#0a3558', sw: 5 });
        txt(c, `${S.rounds} ROUNDS`, w / 2, h * 0.62, 15, '#ffd84a', { stroke: '#0a3558', sw: 4 });
      },
      rush(c, w, h, t, S) { c.fillStyle = 'rgba(255,216,74,.18)'; c.fillRect(0, 0, w, 20); txt(c, `TIDE RUSH · ${S.st} left`, w / 2, 10, 11, '#fff', { stroke: '#7a4b00', sw: 3 }); }
    }
  };
  function fish(c, x, y, s, dir, col) {
    c.save(); c.translate(x, y); c.scale(dir, 1); c.fillStyle = col; c.beginPath(); c.ellipse(0, 0, s, s * 0.55, 0, 0, TAU); c.fill();
    c.beginPath(); c.moveTo(-s * 0.8, 0); c.lineTo(-s * 1.5, -s * 0.5); c.lineTo(-s * 1.5, s * 0.5); c.fill();
    c.fillStyle = '#123'; c.beginPath(); c.arc(s * 0.5, -s * 0.12, s * 0.12, 0, TAU); c.fill(); c.restore();
  }

  // ---- Seraph Protocol -------------------------------------------------
  const EPISODES = ['FIRST SORTIE', 'THE SILENT ORBIT', 'GLASS CATHEDRAL', 'SYNC BEYOND LIMIT', 'NINE ANGEL WALL', 'THE LAST HANGAR', 'SKY WITHOUT ANSWERS', 'PROTOCOL ZERO'];
  THEMES['pachi-seraph'] = {
    name: 'Seraph Protocol', glyph: 'SERAPH', marquee: ['#1a1f2b', '#ff9f1a'], vol: 'Medium-high volatility',
    blurb: 'Mecha sorties. A cabinet head rises on big reaches, and every jackpot plays the next episode.',
    board: ['#262d3b', '#11151d', '#07090d'], accent: '#ff9f1a', accent2: '#ff3b30', pin: '#c9d1dc',
    rushName: 'SYNC RUSH', roundName: 'SORTIE', reachNames: ['', 'ALERT REACH', 'SORTIE REACH', 'BERSERK REACH'],
    gimmick: 'mecha',
    digitCol: () => '#ffb347',
    lcd: {
      bg(c, w, h, t) {
        c.fillStyle = '#0a0d14'; c.fillRect(0, 0, w, h);
        c.strokeStyle = 'rgba(255,159,26,.12)'; c.lineWidth = 1;
        for (let y = (t * 12) % 14; y < h; y += 14) { c.beginPath(); c.moveTo(0, y); c.lineTo(w, y); c.stroke(); }
        for (let x = 0; x < w; x += 14) { c.beginPath(); c.moveTo(x, 0); c.lineTo(x, h); c.stroke(); }
        c.fillStyle = 'rgba(255,159,26,.75)'; c.font = '600 7px "IBM Plex Mono", monospace'; c.textAlign = 'left';
        for (let i = 0; i < 6; i++) c.fillText(`SYNC ${(40 + hash(i + Math.floor(t)) * 50).toFixed(1)}%  CORE ${(hash(i * 3 + Math.floor(t * 2)) * 999).toFixed(0)}`, 4, 10 + i * 9);
        mechaSil(c, w * 0.72, h * 0.95, 0.9, 'rgba(60,70,90,.8)', 0);
        stripes(c, 0, h - 8, w, 8, t);
      },
      reach(c, w, h, t, lvl) {
        c.fillStyle = lvl === 3 ? 'rgba(255,40,30,.25)' : 'rgba(255,159,26,.12)'; c.fillRect(0, 0, w, h);
        if (Math.floor(t * 4) % 2) txt(c, lvl === 3 ? '⚠ BERSERK ⚠' : '⚠ ALERT ⚠', w / 2, 16, 11, lvl === 3 ? '#ff3b30' : '#ffb000', { f: '"IBM Plex Mono", monospace' });
        if (lvl >= 2) mechaSil(c, w / 2, h + 40 - ease((t % 9) / 2) * 50, 1.6, lvl === 3 ? '#3a0a0a' : '#202838', lvl === 3 ? '#ff3b30' : '#ffb000');
      },
      fanfare(c, w, h, k, S) {
        c.fillStyle = '#000'; c.fillRect(0, 0, w, h);
        const ep = S.episode || 1;
        if (k < 0.45) { txt(c, `EPISODE ${ep}`, w / 2, h * 0.36, 12, '#ff9f1a', { f: '"IBM Plex Mono", monospace' }); txt(c, EPISODES[(ep - 1) % EPISODES.length], w / 2, h * 0.52, 15, '#fff', { f: '"Gloock", serif', w: 400 }); }
        else {
          const s = ease((k - 0.45) / 0.4); txt(c, 'SYNC RATE', w / 2, h * 0.3, 11, '#ffb000', { f: '"IBM Plex Mono", monospace' });
          c.strokeStyle = '#ff9f1a'; c.strokeRect(14, h * 0.42, w - 28, 12); c.fillStyle = s > 0.99 ? '#ff3b30' : '#ff9f1a'; c.fillRect(16, h * 0.42 + 2, (w - 32) * s, 8);
          txt(c, `${Math.round(s * 400)}%`, w / 2, h * 0.62, 22, '#fff', { glow: '#ff9f1a' });
          if (k > 0.85) txt(c, S.rushNext ? 'SYNC RUSH' : 'SORTIE', w / 2, h * 0.82, 14, '#ff3b30', { glow: '#ff3b30' });
        }
      },
      rush(c, w, h, t, S) { stripes(c, 0, 0, w, 7, t); txt(c, `SYNC RUSH · ${S.st}`, w / 2, 15, 10, '#ffb000', { f: '"IBM Plex Mono", monospace', stroke: '#000', sw: 3 }); }
    }
  };
  function stripes(c, x, y, w, h, t) { c.save(); c.beginPath(); c.rect(x, y, w, h); c.clip(); for (let i = -2; i < w / 10 + 2; i++) { c.fillStyle = i % 2 ? '#111' : '#ffb000'; c.beginPath(); const o = x + i * 10 + (t * 20) % 20; c.moveTo(o, y + h); c.lineTo(o + 10, y); c.lineTo(o + 20, y); c.lineTo(o + 10, y + h); c.fill(); } c.restore(); }
  function mechaSil(c, x, y, s, col, eye) {
    c.save(); c.translate(x, y); c.scale(s, s); c.fillStyle = col;
    c.beginPath(); c.moveTo(-10, -70); c.lineTo(0, -88); c.lineTo(10, -70); c.lineTo(8, -60); c.lineTo(-8, -60); c.fill(); // head + crest
    c.beginPath(); c.moveTo(-26, -58); c.lineTo(26, -58); c.lineTo(20, -20); c.lineTo(-20, -20); c.fill(); // torso
    c.fillRect(-36, -58, 10, 34); c.fillRect(26, -58, 10, 34); c.fillRect(-16, -20, 12, 22); c.fillRect(4, -20, 12, 22);
    if (eye) { c.fillStyle = eye; c.shadowColor = eye; c.shadowBlur = 8; c.fillRect(-7, -70, 14, 3); }
    c.restore();
  }

  // ---- Wasteland Fist -------------------------------------------------
  THEMES['pachi-fist'] = {
    name: 'Wasteland Fist', glyph: 'FIST', marquee: ['#2a0d05', '#ff7a1a'], vol: 'High volatility',
    blurb: 'High volatility. 1 in 159 to awaken, then battle mode: win each duel to keep the chain alive.',
    board: ['#5a2a12', '#2a1008', '#120604'], accent: '#ff7a1a', accent2: '#ffd27a', pin: '#e0b07a',
    rushName: 'BATTLE MODE', roundName: 'AWAKENING', reachNames: ['', 'STARE DOWN', 'DUEL REACH', 'LAST STAND'],
    digitCol: () => '#ffd27a',
    lcd: {
      bg(c, w, h, t) {
        const g = c.createLinearGradient(0, 0, 0, h); g.addColorStop(0, '#2a0b05'); g.addColorStop(0.5, '#a33c10'); g.addColorStop(0.62, '#f08a30'); g.addColorStop(0.63, '#3a1608'); g.addColorStop(1, '#1a0904');
        c.fillStyle = g; c.fillRect(0, 0, w, h);
        c.fillStyle = 'rgba(255,200,120,.9)'; c.beginPath(); c.arc(w * 0.7, h * 0.6, 18, Math.PI, TAU); c.fill();
        c.fillStyle = '#1a0904'; for (let i = 0; i < 6; i++) { c.beginPath(); c.moveTo(i * 30, h * 0.63); c.lineTo(i * 30 + 12, h * 0.52 - hash(i) * 10); c.lineTo(i * 30 + 26, h * 0.63); c.fill(); }
        c.strokeStyle = 'rgba(0,0,0,.5)'; c.lineWidth = 1; for (let i = 0; i < 7; i++) { c.beginPath(); c.moveTo(hash(i) * w, h * 0.66); c.lineTo(hash(i + 1) * w, h); c.stroke(); }
        c.fillStyle = 'rgba(255,190,120,.35)'; for (let i = 0; i < 18; i++) { const x = ((hash(i) * w + t * (20 + hash(i + 4) * 30)) % w), y = h * 0.4 + hash(i + 2) * h * 0.6; c.fillRect(x, y, 2, 1); }
      },
      reach(c, w, h, t, lvl) {
        fighter(c, w * 0.26, h * 0.98, 1, '#100402', 1, t); fighter(c, w * 0.74, h * 0.98, 1.08, lvl === 3 ? '#4a0000' : '#100402', -1, t + 1);
        if (lvl >= 2) { c.strokeStyle = `rgba(255,${lvl === 3 ? 40 : 160},40,.8)`; c.lineWidth = 2; for (let i = 0; i < 10; i++) { const a = hash(i + Math.floor(t * 8)) * TAU; c.beginPath(); c.moveTo(w / 2, h * 0.55); c.lineTo(w / 2 + Math.cos(a) * 60, h * 0.55 + Math.sin(a) * 60); c.stroke(); } }
        txt(c, lvl === 3 ? 'LAST STAND' : 'VS', w / 2, h * 0.45, lvl === 3 ? 18 : 22, '#fff', { stroke: '#7a1500', sw: 5 });
      },
      fanfare(c, w, h, k, S) {
        c.fillStyle = '#000'; c.fillRect(0, 0, w, h);
        const r = ease(k / 0.5) * 90; const g = c.createRadialGradient(w / 2, h / 2, 2, w / 2, h / 2, r); g.addColorStop(0, '#fff3c0'); g.addColorStop(0.4, '#ff7a1a'); g.addColorStop(1, 'rgba(120,20,0,0)');
        c.fillStyle = g; c.fillRect(0, 0, w, h); fighter(c, w / 2, h * 0.98, 1.4, '#000', 1, k * 10);
        txt(c, 'AWAKENING', w / 2, h * 0.22, 19, '#fff', { stroke: '#7a1500', sw: 5 });
        if (k > 0.5) txt(c, S.rushNext ? 'BATTLE MODE' : `${S.rounds} ROUNDS`, w / 2, h * 0.38, 14, '#ffd27a', { stroke: '#000', sw: 4 });
      },
      rush(c, w, h, t, S) {
        const hp = clamp(S.st / (S.stMax || 1), 0, 1);
        c.fillStyle = '#000'; c.fillRect(6, 6, w - 12, 9); c.fillStyle = '#ff3b30'; c.fillRect(7, 7, (w - 14) * hp, 7);
        txt(c, `BATTLE · ${S.st} left`, w / 2, 24, 9, '#ffd27a', { stroke: '#000', sw: 3 });
      }
    }
  };
  function fighter(c, x, y, s, col, dir, t) {
    c.save(); c.translate(x, y); c.scale(s * dir, s); c.fillStyle = col;
    const b = Math.sin(t * 3) * 1.5;
    c.beginPath(); c.arc(0, -62 + b, 7, 0, TAU); c.fill();
    c.beginPath(); c.moveTo(-12, -54 + b); c.lineTo(12, -54 + b); c.lineTo(9, -24); c.lineTo(-9, -24); c.fill();
    c.lineWidth = 6; c.strokeStyle = col; c.lineCap = 'round';
    c.beginPath(); c.moveTo(10, -50 + b); c.lineTo(24, -44 + b); c.lineTo(30, -54 + b); c.stroke();
    c.beginPath(); c.moveTo(-10, -50 + b); c.lineTo(-18, -38 + b); c.stroke();
    c.beginPath(); c.moveTo(-6, -26); c.lineTo(-14, 0); c.moveTo(6, -26); c.lineTo(14, 0); c.stroke();
    c.restore();
  }

  // ---- Hollow Channel -------------------------------------------------
  THEMES['pachi-hollow'] = {
    name: 'Hollow Channel', glyph: 'HOLLOW', marquee: ['#0a0f0e', '#9ff5d8'], vol: 'Medium volatility',
    blurb: 'Horror cabinet. Hands drop over the glass, the cabinet shakes, and a cold wind pushes the balls around.',
    board: ['#1f2a27', '#0b100f', '#030505'], accent: '#9ff5d8', accent2: '#c8102e', pin: '#a7b3ad',
    rushName: 'DEAD AIR', roundName: 'BROADCAST', reachNames: ['', 'STATIC REACH', 'SIGNAL REACH', 'NO SIGNAL'],
    gimmick: 'hands',
    digitCol: () => '#d8fff2',
    lcd: {
      bg(c, w, h, t, S) {
        c.fillStyle = '#060908'; c.fillRect(0, 0, w, h);
        const g = c.createRadialGradient(w / 2, h * 0.45, 4, w / 2, h * 0.45, w * 0.8); g.addColorStop(0, 'rgba(120,170,150,.35)'); g.addColorStop(1, 'rgba(0,0,0,0)'); c.fillStyle = g; c.fillRect(0, 0, w, h);
        // empty room: floor line + door
        c.strokeStyle = 'rgba(160,200,185,.25)'; c.beginPath(); c.moveTo(0, h * 0.78); c.lineTo(w, h * 0.74); c.stroke();
        c.strokeRect(w * 0.08, h * 0.3, w * 0.16, h * 0.46);
        const ghost = (Math.sin(t * 0.7) + 1) / 2; c.fillStyle = `rgba(10,14,13,${0.35 + ghost * 0.4})`;
        c.beginPath(); c.ellipse(w * 0.16, h * 0.4, 6, 8, 0, 0, TAU); c.fill(); c.fillRect(w * 0.16 - 7, h * 0.44, 14, h * 0.3);
        // scanlines + flicker
        c.fillStyle = 'rgba(0,0,0,.25)'; for (let y = 0; y < h; y += 3) c.fillRect(0, y, w, 1);
        if (S.static > 0 || hash(Math.floor(t * 15)) > 0.96) staticNoise(c, w, h, Math.max(S.static || 0, 0.4));
      },
      reach(c, w, h, t, lvl, S) {
        if (lvl >= 2) { staticNoise(c, w, h, 0.25 + 0.2 * Math.sin(t * 9)); }
        c.fillStyle = `rgba(200,16,46,${lvl === 3 ? 0.25 : 0.1})`; c.fillRect(0, 0, w, h);
        txt(c, lvl === 3 ? 'NO SIGNAL' : 'SIGNAL LOST', w / 2, 14, 10, '#c8102e', { f: '"IBM Plex Mono", monospace' });
        if (lvl === 3) { const k = (t % 3) / 3; c.fillStyle = '#000'; c.beginPath(); c.ellipse(w / 2, h * 0.5, 14 + k * 30, 20 + k * 40, 0, 0, TAU); c.fill(); c.fillStyle = '#d8fff2'; c.fillRect(w / 2 - 8, h * 0.47, 4, 2); c.fillRect(w / 2 + 4, h * 0.47, 4, 2); }
      },
      fanfare(c, w, h, k, S) {
        staticNoise(c, w, h, 1 - k * 0.7);
        if (k > 0.3) { c.fillStyle = `rgba(0,0,0,${0.6})`; c.fillRect(0, h * 0.3, w, h * 0.4); txt(c, 'THE BROADCAST', w / 2, h * 0.42, 15, '#d8fff2', { f: '"Gloock", serif', w: 400, glow: '#9ff5d8' }); txt(c, S.rushNext ? 'DEAD AIR · rush' : `${S.rounds} ROUNDS`, w / 2, h * 0.58, 11, '#c8102e', { f: '"IBM Plex Mono", monospace' }); }
      },
      rush(c, w, h, t, S) { c.fillStyle = 'rgba(200,16,46,.2)'; c.fillRect(0, 0, w, 18); txt(c, `DEAD AIR · ${S.st}`, w / 2, 9, 10, '#ffd0d6', { f: '"IBM Plex Mono", monospace' }); }
    }
  };
  function staticNoise(c, w, h, a) { c.save(); c.globalAlpha = clamp(a, 0, 1); for (let i = 0; i < 260; i++) { const v = Math.random() * 255 | 0; c.fillStyle = `rgb(${v},${v},${v})`; c.fillRect(Math.random() * w, Math.random() * h, 2 + Math.random() * 6, 1 + Math.random() * 2); } c.restore(); }

  // ---- Silver Fox Heist -------------------------------------------------
  THEMES['pachi-heist'] = {
    name: 'Silver Fox Heist', glyph: 'HEIST', marquee: ['#10132a', '#c9d3ff'], vol: 'Medium volatility',
    blurb: 'High-energy heist with a trigger grip: squeeze on the lock-on for bonus balls and steer the getaway.',
    board: ['#1b2250', '#0b0f28', '#05060f'], accent: '#c9d3ff', accent2: '#ff2d55', pin: '#d8dde8',
    rushName: 'GETAWAY', roundName: 'THE SCORE', reachNames: ['', 'STAKEOUT', 'LOCK-ON REACH', 'VAULT REACH'],
    trigger: true,
    digitCol: () => '#e8ecff',
    lcd: {
      bg(c, w, h, t) {
        const g = c.createLinearGradient(0, 0, 0, h); g.addColorStop(0, '#05061a'); g.addColorStop(1, '#1c2560'); c.fillStyle = g; c.fillRect(0, 0, w, h);
        for (let i = 0; i < 2; i++) { const a = Math.sin(t * 0.6 + i * 2) * 0.5; c.fillStyle = 'rgba(200,215,255,.08)'; c.beginPath(); c.moveTo(w * (0.3 + i * 0.4), h); c.lineTo(w * (0.3 + i * 0.4) + Math.sin(a) * h - 14, 0); c.lineTo(w * (0.3 + i * 0.4) + Math.sin(a) * h + 14, 0); c.fill(); }
        c.fillStyle = '#060818'; for (let i = 0; i < 12; i++) { const bw = 10 + hash(i) * 12, bh = 30 + hash(i + 7) * 60; c.fillRect(i * 14, h - bh, bw, bh); }
        c.fillStyle = 'rgba(255,220,120,.7)'; for (let i = 0; i < 40; i++) if (hash(i + Math.floor(t / 3)) > 0.4) c.fillRect(hash(i) * w, h - hash(i + 3) * 70, 1.5, 1.5);
      },
      reach(c, w, h, t, lvl, S) {
        c.strokeStyle = 'rgba(255,45,85,.65)'; c.lineWidth = 1; for (let i = 0; i < 6; i++) { const y = (i * 23 + t * 30) % h; c.beginPath(); c.moveTo(0, y); c.lineTo(w, y + 20 * Math.sin(i)); c.stroke(); }
        if (lvl === 3) { c.save(); c.translate(w / 2, h * 0.5); c.rotate(t * 1.6); c.strokeStyle = '#c9d3ff'; c.lineWidth = 4; c.beginPath(); c.arc(0, 0, 34, 0, TAU); c.stroke(); for (let i = 0; i < 12; i++) { c.rotate(TAU / 12); c.fillStyle = '#c9d3ff'; c.fillRect(30, -1, 6, 2); } c.restore(); }
        if (S.lock) { const k = S.lock; c.strokeStyle = k.ok ? '#7ef0a8' : '#ff2d55'; c.lineWidth = 2; const r = 8 + Math.abs(k.u) * 60; c.beginPath(); c.arc(w / 2, h * 0.5, r, 0, TAU); c.stroke(); c.beginPath(); c.moveTo(w / 2 - 14, h * 0.5); c.lineTo(w / 2 + 14, h * 0.5); c.moveTo(w / 2, h * 0.5 - 14); c.lineTo(w / 2, h * 0.5 + 14); c.stroke(); txt(c, k.msg || 'SQUEEZE!', w / 2, h * 0.84, 12, k.ok ? '#7ef0a8' : '#fff', { stroke: '#000', sw: 3 }); }
      },
      fanfare(c, w, h, k, S) {
        c.fillStyle = '#05061a'; c.fillRect(0, 0, w, h);
        const open = S.squeezed ? ease((k - S.squeezedK) * 4) : 0;
        c.save(); c.translate(w / 2, h * 0.48); c.fillStyle = '#3a4270'; c.beginPath(); c.arc(0, 0, 44, 0, TAU); c.fill(); c.rotate(open * 4 + k * 0.4); c.strokeStyle = '#c9d3ff'; c.lineWidth = 5; c.beginPath(); c.arc(0, 0, 30, 0, TAU); c.stroke(); for (let i = 0; i < 4; i++) { c.rotate(TAU / 4); c.fillStyle = '#c9d3ff'; c.fillRect(0, -3, 34, 6); } c.restore();
        if (open > 0) { c.fillStyle = `rgba(255,215,90,${open})`; for (let i = 0; i < 8; i++) c.fillRect(w / 2 - 36 + (i % 4) * 18, h * 0.38 + Math.floor(i / 4) * 12, 16, 9); }
        txt(c, S.squeezed ? 'THE SCORE!' : 'SQUEEZE TO CRACK', w / 2, h * 0.14, 13, '#fff', { stroke: '#000', sw: 4 });
        if (S.squeezed) txt(c, S.rushNext ? 'GETAWAY RUSH' : `${S.rounds} ROUNDS`, w / 2, h * 0.86, 12, '#ff2d55', { stroke: '#000', sw: 3 });
      },
      rush(c, w, h, t, S) {
        // the getaway: the car follows your launch handle
        c.fillStyle = '#20263f'; c.fillRect(0, h - 34, w, 34); c.strokeStyle = '#ffd84a'; c.setLineDash([8, 8]); c.lineDashOffset = -t * 120; c.beginPath(); c.moveTo(0, h - 17); c.lineTo(w, h - 17); c.stroke(); c.setLineDash([]);
        const x = 14 + S.power * (w - 40); c.fillStyle = '#c9d3ff'; rr(c, x, h - 28, 26, 11, 3); c.fill(); c.fillStyle = '#ff2d55'; c.fillRect(x + 24, h - 26, 2, 3);
        txt(c, `GETAWAY · ${S.st}`, w / 2, 10, 10, '#c9d3ff', { stroke: '#000', sw: 3 });
      }
    }
  };

  // ---- Clockwork Tower (hanemono) -------------------------------------------------
  THEMES['pachi-tower'] = {
    name: 'Clockwork Tower', glyph: 'TOWER', marquee: ['#2a1d10', '#f2c14e'], vol: 'Low volatility · all physical',
    blurb: 'No screen and no chip deciding it. Flip the wings, catch a ball in the tower, and hope it rolls into the V.',
    board: ['#3b2a18', '#1d140b', '#0e0a06'], accent: '#f2c14e', accent2: '#e2584a', pin: '#e8c98a',
    roundName: 'V ROUND', hane: true
  };

  // ------------------------------------------------------------------ CSS
  const CSS = `
.pk { display: grid; grid-template-columns: minmax(0, 470px) minmax(0, 1fr); gap: 18px; align-items: start; justify-content: center; }
@media (max-width: 820px) { .pk { grid-template-columns: minmax(0, 1fr); } }
.pk-cab { position: relative; border-radius: 22px 22px 14px 14px; padding: 10px 10px 12px; background: linear-gradient(180deg, color-mix(in srgb, var(--pa) 70%, #fff 8%), var(--pa) 30%, color-mix(in srgb, var(--pa) 60%, #000 40%)); box-shadow: 0 0 0 2px color-mix(in srgb, var(--pb) 60%, transparent), 0 18px 50px rgba(0,0,0,.55), inset 0 2px 0 rgba(255,255,255,.12); min-width: 0; max-width: 470px; justify-self: center; width: 100%; }
.pk-cab.hot { box-shadow: 0 0 0 2px #ff9f1a, 0 0 34px rgba(255,140,30,.65), 0 18px 50px rgba(0,0,0,.55); }
.pk-top { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 2px 6px 8px; }
.pk-title { font-family: var(--f-display); font-size: 1.3rem; color: var(--pb); text-shadow: 0 0 12px var(--pb); letter-spacing: .03em; line-height: 1.1; }
.pk-bulbs { display: flex; gap: 5px; } .pk-bulbs i { width: 7px; height: 7px; border-radius: 50%; background: var(--pb); box-shadow: 0 0 8px var(--pb); animation: bulb 1s infinite; } .pk-bulbs i:nth-child(2n) { animation-delay: .5s; }
.pk-glass { position: relative; border-radius: 50% 50% 10px 10px / 32% 32% 10px 10px; overflow: hidden; background: #000; box-shadow: inset 0 0 0 3px rgba(255,255,255,.15), inset 0 0 30px rgba(0,0,0,.6); touch-action: manipulation; }
.pk-glass canvas { display: block; width: 100%; height: auto; }
.pk-glass::after { content: ""; position: absolute; inset: 0; pointer-events: none; background: linear-gradient(115deg, rgba(255,255,255,.10), rgba(255,255,255,0) 30%, rgba(255,255,255,0) 70%, rgba(255,255,255,.05)); }
.pk-tray { margin-top: 8px; display: flex; align-items: center; gap: 10px; padding: 8px 12px; border-radius: 12px; background: linear-gradient(180deg, #1a1a1f, #0b0b0e); box-shadow: inset 0 2px 8px rgba(0,0,0,.7); }
.pk-balls { flex: 1; height: 18px; position: relative; overflow: hidden; border-radius: 9px; background: #050506; }
.pk-balls i { position: absolute; top: 2px; width: 14px; height: 14px; border-radius: 50%; background: radial-gradient(circle at 35% 30%, #fff, #c9ccd4 40%, #6b6f78 80%); }
.pk-count { font-family: var(--f-mono); font-size: 1.05rem; color: var(--ivory); white-space: nowrap; }
.pk-count small { color: var(--muted); font-size: .72rem; margin-left: 4px; }
.pk-panel { display: grid; gap: 12px; min-width: 0; }
.pk-card { background: var(--panel); border: 1px solid var(--line); border-radius: 12px; padding: 12px 14px; display: grid; gap: 8px; min-width: 0; }
.pk-card h3 { font-family: var(--f-body); font-size: .7rem; letter-spacing: .16em; text-transform: uppercase; color: var(--gold); font-weight: 600; }
.pk-buy { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 6px; }
.pk-buy button { display: grid; gap: 0; padding: 7px 4px; border-radius: 9px; border: 1px solid var(--line); background: var(--panel-2); line-height: 1.2; }
.pk-buy button b { font-family: var(--f-mono); font-size: .92rem; color: var(--ivory); } .pk-buy button small { color: var(--muted); font-size: .72rem; }
.pk-buy button:hover:not(:disabled) { border-color: var(--gold-dim); } .pk-buy button:disabled { opacity: .4; cursor: not-allowed; }
.pk-launch { display: grid; grid-template-columns: auto minmax(0, 1fr); gap: 14px; align-items: center; }
.pk-dial { width: 136px; height: 136px; position: relative; touch-action: none; cursor: grab; user-select: none; -webkit-user-select: none; }
.pk-dial svg { width: 100%; height: 100%; display: block; overflow: visible; }
.pk-dial:focus-visible { outline: 2px solid var(--gold); outline-offset: 4px; border-radius: 50%; }
.pk-ctl { display: grid; gap: 8px; min-width: 0; }
.pk-fire { padding: 14px 10px; border-radius: 12px; font-weight: 700; font-size: 1rem; letter-spacing: .06em; border: 1px solid #f3d58c; color: #2a1a05; background: linear-gradient(180deg, #f0cd77, #c99a3a); user-select: none; -webkit-user-select: none; touch-action: none; }
.pk-fire.on { background: linear-gradient(180deg, #ffe39a, #e0a93a); box-shadow: 0 0 18px rgba(240,190,90,.6); transform: translateY(1px); }
.pk-row { display: flex; gap: 8px; align-items: center; flex-wrap: wrap; }
.pk-row label { display: flex; gap: 6px; align-items: center; font-size: .84rem; color: var(--muted); cursor: pointer; }
.pk-row input[type=range] { flex: 1; min-width: 0; accent-color: var(--gold); }
.pk-meter { display: grid; gap: 3px; } .pk-meter small { display: flex; justify-content: space-between; color: var(--muted); font-size: .7rem; letter-spacing: .08em; text-transform: uppercase; }
.pk-bar { height: 10px; border-radius: 6px; background: #0c070f; border: 1px solid var(--line); position: relative; overflow: hidden; }
.pk-bar i { position: absolute; inset: 0 auto 0 0; width: 0; border-radius: 6px; }
.pk-tension i { background: linear-gradient(90deg, #4fc38a, #f2bd57 55%, #f2786a); }
.pk-streak { display: flex; gap: 6px; align-items: center; } .pk-streak i { width: 14px; height: 14px; border-radius: 50%; background: #2a2030; border: 1px solid var(--line); } .pk-streak i.on { background: #ff9f1a; box-shadow: 0 0 10px #ff9f1a; border-color: #ffc56a; }
.pk-streak span { font-size: .8rem; color: var(--muted); margin-left: 4px; } .pk-streak span.hot { color: #ffb347; font-weight: 700; }
.pk-status { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 6px; }
.pk-status div { background: var(--panel-2); border-radius: 8px; padding: 6px 9px; display: grid; min-width: 0; }
.pk-status small { color: var(--muted); font-size: .66rem; letter-spacing: .1em; text-transform: uppercase; }
.pk-status b { font-family: var(--f-mono); color: var(--ivory); font-size: .92rem; font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.pk-holds { display: flex; gap: 5px; align-items: center; } .pk-holds i { width: 12px; height: 12px; border-radius: 50%; background: #2a2030; border: 1px solid var(--line); }
.pk-msg { min-height: 1.4em; color: var(--ivory); font-weight: 600; font-size: .92rem; }
.pk-trigger { padding: 12px; border-radius: 40px 12px 12px 40px; font-weight: 800; letter-spacing: .14em; color: #fff; border: 1px solid #ff6b85; background: linear-gradient(180deg, #ff4a6b, #a0152f); }
.pk-trigger:disabled { opacity: .35; filter: saturate(.3); }
.pk-trigger.live { animation: pkpulse .5s infinite alternate; }
@keyframes pkpulse { to { box-shadow: 0 0 22px rgba(255,45,85,.8); } }
.pk-cash { background: transparent; border: 1px solid var(--line); border-radius: 9px; padding: 8px 12px; color: var(--text); }
.pk-cash:hover:not(:disabled) { border-color: var(--good); color: var(--good); }
.pk-mech { position: absolute; right: 6%; top: -4px; width: 92px; height: 70px; z-index: 3; pointer-events: none; transition: transform .7s cubic-bezier(.3,1.5,.5,1); transform: translateY(-34px) scale(.9); }
.pk-mech.up { transform: translateY(-62px) scale(1.05); }
.pk-mech.go { transform: translateY(-74px) scale(1.15); }
.pk-mech .eye { transition: fill .3s; }
.pk-hands { position: absolute; inset: 0; pointer-events: none; z-index: 4; overflow: hidden; }
.pk-hand { position: absolute; top: 0; width: 34%; transform: translateY(-110%); transition: transform .28s cubic-bezier(.5,1.6,.6,1); filter: drop-shadow(0 8px 12px rgba(0,0,0,.8)); }
.pk-hand.l { left: 18%; } .pk-hand.r { right: 18%; }
.pk-hands.drop .pk-hand { transform: translateY(18%); }
.pk-hands.drop .pk-hand.r { transition-delay: .12s; }
.pk-video { position: absolute; z-index: 5; object-fit: cover; pointer-events: none; }
.pk-help { color: var(--muted); font-size: .82rem; margin: 0; }
.pk-mob { display: none; align-items: center; gap: 6px; }
.pk-mob .pk-pm { width: 30px; height: 30px; border-radius: 50%; border: 1px solid var(--line); background: var(--panel-2); font-weight: 700; }
.pk-mob b { font-family: var(--f-mono); color: var(--ivory); min-width: 2ch; text-align: center; }
.pk-tfire { padding: 8px 14px; border-radius: 10px; font-weight: 800; border: 1px solid #f3d58c; color: #2a1a05; background: linear-gradient(180deg, #f0cd77, #c99a3a); touch-action: none; user-select: none; -webkit-user-select: none; }
.pk-tfire.on { background: linear-gradient(180deg, #ffe39a, #e0a93a); box-shadow: 0 0 14px rgba(240,190,90,.6); }
@media (max-width: 820px) { .pk-mob { display: flex; } .pk-tray { flex-wrap: wrap; } .pk-balls { min-width: 60px; } }
`;
  function injectCSS() { if (document.getElementById('st-pachi')) return; const st = document.createElement('style'); st.id = 'st-pachi'; st.textContent = CSS; document.head.appendChild(st); }

  // ------------------------------------------------------------------ stakes / rules
  const STAKES = [
    { id: '1c', label: '1¢ balls', min: 1, price: 0.01, note: '100 balls for $1. Long sessions on a small bank.' },
    { id: '4c', label: '4¢ balls · parlor rate', min: 4, price: 0.04, note: '250 balls for $10. The classic parlor price.' },
    { id: '25c', label: '25¢ balls · high limit', min: 25, price: 0.25, note: '100 balls for $25. Jackpot chains pay hundreds of dollars.' }
  ];
  function rulesFor(id) {
    const T = THEMES[id], S = PE.SPECS[id];
    const common = `<h4>Buying balls</h4><p>Buy a tray of balls from your bank. The tray counts toward your goal while you play, and <b>Cash out tray</b> (or leaving the machine) turns the balls back into dollars at the price you paid.</p>
<h4>The launch handle</h4><ul><li><b>Power</b> sets how hard each ball is shot: drag the dial, use the slider, or the ← → keys. Weak shots roll back to the tray for free. Medium shots fall down the left side. Hard shots go over the top to the right side.</li>
<li><b>Hold Fire</b> (or hold Space) to shoot about 1.6 balls a second. <b>Lock</b> keeps firing for you.</li>
<li><b>Spring tension</b> builds the longer you fire without a break, and a tense spring scatters your shots. Let go for a moment to settle it.</li>
<li>The dial remembers where your scoring shots came from: the brighter the glow, the more balls found the pocket at that power. Find the sweet spot and hold it.</li></ul>
<h4>Luck and chaos</h4><ul><li><b>Golden balls</b> show up now and then. They pay double, and a golden ball in the start pocket gets a guaranteed reach with four times the jackpot odds.</li>
<li><b>Hot streak</b>: three start-pocket balls within seven seconds light the streak lamps. For 20 seconds the start pocket pays double and golden balls come three times as often.</li>
<li><b>${S.chaos.label}</b>: ${chaosText(id)}</li></ul>`;
    if (T.hane) return `<p>${T.blurb}</p><h4>How it pays</h4><ul><li>The two side chuckers flip the wings once and the centre chucker flips them twice. Each chucker pays ${S.c1Pay}–${S.c2Pay} balls.</li><li>A ball the wings catch drops into the tower. A spinning crosswheel throws it toward three holes. The middle one is the <b>V</b>.</li><li>V starts a <b>V round</b>: the wings flap up to ${S.roundCycles} times, and each ball they catch pays ${S.attPay}. Another ball in the V during the round earns the next round, up to ${S.maxRounds} rounds.</li><li>Nothing here is decided by a chip. Where the ball goes is where it goes.</li></ul>${common}<p class="pk-help">Payback measured in simulation: about 95–100% when you hold the sweet spot, 70–85% when you don&rsquo;t.</p>`;
    const cont = Math.round((1 - Math.pow(1 - 1 / S.rushOdds, S.st)) * 100);
    return `<p>${T.blurb}</p><h4>How it pays</h4><ul><li>Every ball in the <b>start pocket</b> under the screen pays ${S.hesoPay} balls and banks a spin (up to 4 held). The <b>warp</b> on the screen's left edge rolls balls onto the stage above the start pocket.</li><li>A spin is a <b>1 in ${S.odds}</b> shot at a jackpot. Two matching numbers is a <b>reach</b>; the colour of the hold lamp hints at how hot it is (blue, green, red, gold).</li><li>A jackpot opens the <b>attacker</b> on the lower right. Shoot hard (right side) to fill it: each ball pays ${S.attPay}, up to ${S.attCap} per round.</li><li><b>Odd-number jackpots</b> go into <b>${T.rushName}</b>: ${S.st} quick spins at 1 in ${S.rushOdds} (about ${cont}% to chain another jackpot). The electric chucker on the right opens, so keep shooting right.</li><li>Side pockets pay ${S.sidePay}.</li></ul>${T.trigger ? '<h4>Trigger grip</h4><p>On lock-on reaches a crosshair closes in: squeeze <b>Trigger</b> (or press T) as it locks for 5 bonus balls, 15 for a bullseye. Squeeze it again to crack the vault on a jackpot. In the getaway rush your car follows the launch handle.</p>' : ''}${common}<p class="pk-help">Payback measured in simulation: about 90–100% when you hold the sweet spot, 50–75% when you shoot from the wrong spot. ${T.vol}.</p>`;
  }
  function chaosText(id) {
    return {
      'pachi-coral': 'the clam pocket on the left pays 2, releases three pearl balls from the top for free, and banks a spin.',
      'pachi-seraph': 'the core pocket right of the stage pays 3, launches two free balls and banks a spin. One time in eight it goes berserk and releases seven.',
      'pachi-fist': 'the glowing pressure-point pin high on the left. Hit it hard and now and then it shatters the ball into five free balls.',
      'pachi-hollow': 'the cold spot below the screen. A ball that passes through it summons three spectral balls, banks a spin, and calls a wind that shoves every ball in play.',
      'pachi-heist': 'the safe pocket on the lower left pays 2, spills four free balls from the top and banks a spin.',
      'pachi-tower': 'the bell pocket on the left pays 2 and drops two free balls right over the tower.'
    }[id];
  }

  // ------------------------------------------------------------------ mount
  function mount(id, root, ctx) {
    injectCSS(); A();
    const T = THEMES[id]; const spec = PE.SPECS[id]; const price = ctx.stake.price;
    const g = new PE.Game(spec, { rng: ctx.rng });
    const L = g.L; const money = ctx.money;
    const store = CWm.store;
    const mem = store.get('pachi:' + id, { power: T.hane ? 0.6 : 0.3, heat: [], episode: 0 });
    let power = mem.power; const heat = new Array(50).fill(0); (mem.heat || []).forEach((v, i) => { if (i < 50) heat[i] = v * 0.6; });
    let tension = 0, firing = false, lock = false, spaceHeld = false, acc = 0, dead = false, wasBusy = false, lastTray = -1, lastSettle = 0;
    let fx = []; let shakeT = 0, flashT = 0, flashCol = '#fff', staticT = 0, msgT = 0;
    let fan = null; let lockOn = null; let triggerUsed = false; let hint = '';
    const reduced = ctx.reduced;

    root.innerHTML = `<div class="pk" style="--pa:${T.marquee[0]};--pb:${T.marquee[1]}">
      <div class="pk-cab">
        <div class="pk-top"><div class="pk-title">${T.name}</div><div class="pk-bulbs"><i></i><i></i><i></i><i></i><i></i></div></div>
        ${T.gimmick === 'mecha' ? mechSVG() : ''}
        <div class="pk-glass"><canvas aria-label="${T.name} pachinko board"></canvas>${T.gimmick === 'hands' ? handsHTML() : ''}</div>
        <div class="pk-tray"><div class="pk-balls"></div><div class="pk-count"><span class="pk-n">0</span><small>balls</small> <small class="pk-v"></small></div>
          <div class="pk-mob"><button type="button" class="pk-pm" data-d="-1" aria-label="Less power">−</button><b class="pk-pwv">0</b><button type="button" class="pk-pm" data-d="1" aria-label="More power">+</button><button type="button" class="pk-tfire">FIRE</button></div></div>
      </div>
      <div class="pk-panel">
        <div class="pk-card"><h3>Buy balls · ${money(price, { cents: price < 1 })} each</h3>
          <div class="pk-buy">${[100, 250, 500, 1000].map((n) => `<button type="button" data-n="${n}"><b>${n}</b><small>${money(n * price)}</small></button>`).join('')}</div>
          <div class="pk-row"><button type="button" class="pk-cash">Cash out tray</button><span class="pk-help pk-trayv"></span></div>
        </div>
        <div class="pk-card"><h3>Launch handle</h3>
          <div class="pk-launch">
            <div class="pk-dial" tabindex="0" role="slider" aria-label="Launch power" aria-valuemin="0" aria-valuemax="100"></div>
            <div class="pk-ctl">
              <button type="button" class="pk-fire">HOLD TO FIRE</button>
              <div class="pk-row"><input type="range" class="pk-pow" min="0" max="1000" step="1" aria-label="Launch power"><label><input type="checkbox" class="pk-lock"> Lock</label></div>
              <div class="pk-meter pk-tension"><small><span>Spring tension</span><span class="pk-tv">calm</span></small><div class="pk-bar"><i></i></div></div>
              <div class="pk-streak"><i></i><i></i><i></i><span>Streak</span></div>
              ${T.trigger ? '<button type="button" class="pk-trigger" disabled>TRIGGER</button>' : ''}
            </div>
          </div>
          <div class="pk-msg" aria-live="polite"></div>
        </div>
        <div class="pk-card"><h3>Machine</h3>
          <div class="pk-status">
            <div><small>Mode</small><b class="s-mode">Normal</b></div>
            <div><small>${T.hane ? 'Wing flips queued' : 'Held spins'}</small><b class="s-holds"><span class="pk-holds"><i></i><i></i><i></i><i></i></span></b></div>
            <div><small>${T.hane ? 'Tower catches' : 'Odds now'}</small><b class="s-odds"></b></div>
            <div><small>${T.hane ? 'Round' : 'Rush spins left'}</small><b class="s-st">—</b></div>
            <div><small>This chain</small><b class="s-chain">—</b></div>
            <div><small>Balls fired / paid</small><b class="s-fp">0 / 0</b></div>
          </div>
          <p class="pk-help">${T.vol}. ${T.hane ? 'Hold the dial where balls drop over the tower.' : 'Normal play: shoot medium-soft down the left. Jackpot and rush: shoot hard, right.'}</p>
        </div>
      </div></div>`;
    const $ = (s) => root.querySelector(s);
    const cab = $('.pk-cab'), glass = $('.pk-glass'), cv = $('canvas'), c = cv.getContext('2d');
    const dialEl = $('.pk-dial'), powEl = $('.pk-pow'), fireEl = $('.pk-fire'), lockEl = $('.pk-lock'), trigEl = $('.pk-trigger');
    const mechEl = $('.pk-mech'), handsEl = $('.pk-hands');

    // ---- canvas sizing
    let scale = 1, dpr = 1;
    function size() {
      const wpx = glass.clientWidth || 400; dpr = Math.min(2, window.devicePixelRatio || 1);
      scale = wpx / W; cv.width = Math.round(wpx * dpr); cv.height = Math.round(wpx * H / W * dpr); cv.style.height = (wpx * H / W) + 'px';
      buildStatic();
    }
    const ro = new ResizeObserver(() => size());

    // ---- static board layer (art, pins, rails)
    let stat = null;
    function buildStatic() {
      stat = document.createElement('canvas'); stat.width = cv.width; stat.height = cv.height; const s = stat.getContext('2d');
      s.setTransform(scale * dpr, 0, 0, scale * dpr, 0, 0);
      const bg = s.createRadialGradient(CX, 260, 30, CX, 300, 420); bg.addColorStop(0, T.board[0]); bg.addColorStop(0.6, T.board[1]); bg.addColorStop(1, T.board[2]);
      s.fillStyle = bg; s.fillRect(0, 0, W, H);
      boardArt(s);
      // outer rail
      s.strokeStyle = '#d8d2c4'; s.lineWidth = 3; s.beginPath(); s.moveTo(10, H); s.lineTo(10, PE.CY); s.arc(CX, PE.CY, PE.R, Math.PI, 0); s.lineTo(W - 10, H); s.stroke();
      s.strokeStyle = 'rgba(0,0,0,.4)'; s.lineWidth = 1; s.beginPath(); s.arc(CX, PE.CY, PE.R - 3, Math.PI, 0); s.stroke();
      // lane
      s.fillStyle = 'rgba(0,0,0,.35)'; s.fillRect(11, PE.CY + 18, PE.GUIDE_X - 11, H - PE.CY);
      for (const sg of L.segs) { s.strokeStyle = sg.cup ? '#e8e2d0' : 'rgba(240,232,214,.85)'; s.lineWidth = sg.th * 2; s.lineCap = 'round'; s.beginPath(); s.moveTo(sg.x1, sg.y1); s.lineTo(sg.x2, sg.y2); s.stroke(); }
      for (const p of L.pins) { if (p.chaos) continue; s.fillStyle = 'rgba(0,0,0,.45)'; s.beginPath(); s.arc(p.x + 0.8, p.y + 1, p.r + 0.4, 0, TAU); s.fill(); const pg = s.createRadialGradient(p.x - 0.6, p.y - 0.6, 0.2, p.x, p.y, p.r + 0.3); pg.addColorStop(0, '#fff8e0'); pg.addColorStop(1, T.pin); s.fillStyle = pg; s.beginPath(); s.arc(p.x, p.y, p.r + 0.2, 0, TAU); s.fill(); }
      // out hole
      s.fillStyle = '#000'; rr(s, 180, 584, 60, 14, 5); s.fill();
      // pocket labels
      for (const pk of L.pockets) {
        const lbl = { side: '5', heso: '', chucker: '', attacker: '', chaos: '', c1: '1', c2: '2', tower: '' }[pk.kind];
        if (lbl) txt(s, lbl, pk.cx, pk.y + 13, 7, 'rgba(255,255,255,.7)', { f: '"IBM Plex Mono", monospace' });
      }
    }
    function boardArt(s) {
      s.save(); s.globalAlpha = 0.5;
      if (id === 'pachi-coral') { for (let i = 0; i < 9; i++) { s.fillStyle = ['#ff7aa8', '#ffb03b', '#7ef0a8'][i % 3]; s.globalAlpha = 0.08; s.beginPath(); s.arc(hash(i) * W, 300 + hash(i + 3) * 280, 20 + hash(i + 6) * 30, 0, TAU); s.fill(); } s.globalAlpha = 0.25; for (let i = 0; i < 6; i++) fish(s, 60 + i * 60, 560 - (i % 2) * 20, 9, i % 2 ? 1 : -1, '#ffe066'); }
      if (id === 'pachi-seraph') { s.globalAlpha = 0.12; s.strokeStyle = '#ff9f1a'; for (let y = 0; y < H; y += 26) for (let x = (y / 26 % 2) * 15; x < W; x += 30) { s.beginPath(); for (let k = 0; k < 6; k++) { const a = k / 6 * TAU; s.lineTo(x + Math.cos(a) * 13, y + Math.sin(a) * 13); } s.closePath(); s.stroke(); } s.globalAlpha = 0.6; stripes(s, 30, 572, 150, 10, 0); stripes(s, 240, 572, 170, 10, 0); }
      if (id === 'pachi-fist') { s.globalAlpha = 0.18; s.strokeStyle = '#000'; s.lineWidth = 2; for (let i = 0; i < 14; i++) { s.beginPath(); let x = hash(i) * W, y = 300 + hash(i + 1) * 300; s.moveTo(x, y); for (let k = 0; k < 4; k++) { x += (hash(i * 7 + k) - 0.5) * 60; y += hash(i * 3 + k) * 40; s.lineTo(x, y); } s.stroke(); } s.globalAlpha = 0.25; for (let k = 0; k < 7; k++) { s.fillStyle = '#ffb347'; s.beginPath(); s.arc(330 + (k % 4) * 14, 548 + Math.floor(k / 4) * 14, 4, 0, TAU); s.fill(); } }
      if (id === 'pachi-hollow') { s.globalAlpha = 0.16; s.strokeStyle = '#9ff5d8'; for (let i = 0; i < 40; i++) { s.beginPath(); s.moveTo(hash(i) * W, hash(i + 2) * H); s.lineTo(hash(i) * W + 30, hash(i + 2) * H); s.stroke(); } s.globalAlpha = 0.35; s.fillStyle = '#000'; s.beginPath(); s.arc(176, 470, 16, 0, TAU); s.fill(); }
      if (id === 'pachi-heist') { s.globalAlpha = 0.12; s.strokeStyle = '#ff2d55'; for (let i = 0; i < 9; i++) { s.beginPath(); s.moveTo(0, 300 + i * 32); s.lineTo(W, 280 + i * 34); s.stroke(); } s.globalAlpha = 0.25; s.fillStyle = '#c9d3ff'; rr(s, 130, 506, 40, 30, 4); s.fill(); }
      if (id === 'pachi-tower') { s.globalAlpha = 0.18; s.strokeStyle = '#f2c14e'; s.lineWidth = 3; for (const [x, y, r] of [[80, 470, 40], [340, 480, 50], [210, 540, 30]]) { s.beginPath(); for (let k = 0; k < 24; k++) { const a = k / 24 * TAU; const rr2 = r + (k % 2 ? 6 : 0); s.lineTo(x + Math.cos(a) * rr2, y + Math.sin(a) * rr2); } s.closePath(); s.stroke(); } }
      s.restore();
    }

    // ---- launch dial
    function dialSVG() {
      const segs = []; const mx = Math.max(1, ...heat);
      for (let i = 0; i < 50; i++) {
        const a0 = (-220 + i * 260 / 50) * Math.PI / 180, a1 = (-220 + (i + 1) * 260 / 50 - 0.8) * Math.PI / 180; const r = 60;
        const hv = heat[i] / mx; const col = hv > 0.02 ? `rgba(255,${Math.round(220 - hv * 140)},${Math.round(90 - hv * 60)},${0.25 + hv * 0.75})` : 'rgba(255,255,255,.08)';
        segs.push(`<path d="M${68 + Math.cos(a0) * r} ${68 + Math.sin(a0) * r} A${r} ${r} 0 0 1 ${68 + Math.cos(a1) * r} ${68 + Math.sin(a1) * r}" stroke="${col}" stroke-width="8" fill="none"/>`);
      }
      const right = !T.hane && (g.mode === 'round' || g.mode === 'rush' || g.mode === 'fanfare');
      const ra0 = (-220 + 0.5 * 260) * Math.PI / 180, ra1 = 40 * Math.PI / 180;
      const zone = right ? `<path d="M${68 + Math.cos(ra0) * 49} ${68 + Math.sin(ra0) * 49} A49 49 0 0 1 ${68 + Math.cos(ra1) * 49} ${68 + Math.sin(ra1) * 49}" stroke="#7ef0a8" stroke-width="4" fill="none" opacity=".8"/>` : '';
      const a = (-220 + power * 260) * Math.PI / 180;
      return `<svg viewBox="0 0 136 136" aria-hidden="true">
        <circle cx="68" cy="68" r="66" fill="#141016" stroke="#3f3048"/>${segs.join('')}${zone}
        <circle cx="68" cy="68" r="40" fill="url(#pkg${id})" stroke="#000" stroke-opacity=".4"/>
        <defs><radialGradient id="pkg${id}" cx=".35" cy=".3"><stop offset="0" stop-color="#f4f0e6"/><stop offset=".6" stop-color="#9a958c"/><stop offset="1" stop-color="#3c3933"/></radialGradient></defs>
        <line x1="${68 + Math.cos(a) * 14}" y1="${68 + Math.sin(a) * 14}" x2="${68 + Math.cos(a) * 52}" y2="${68 + Math.sin(a) * 52}" stroke="${T.marquee[1]}" stroke-width="5" stroke-linecap="round"/>
        <circle cx="${68 + Math.cos(a) * 52}" cy="${68 + Math.sin(a) * 52}" r="6" fill="${T.marquee[1]}"/>
        <text x="68" y="72" text-anchor="middle" font-family="IBM Plex Mono, monospace" font-size="15" font-weight="600" fill="#1a1410">${Math.round(power * 100)}</text>
        <text x="20" y="128" font-size="9" fill="#a998b4" font-family="Instrument Sans, sans-serif">soft</text><text x="98" y="128" font-size="9" fill="#a998b4" font-family="Instrument Sans, sans-serif">hard</text>
      </svg>`;
    }
    let dialDirty = true, dialT = 0;
    function paintDial() { $('.pk-pwv').textContent = String(Math.round(power * 100)); dialEl.innerHTML = dialSVG(); dialEl.setAttribute('aria-valuenow', String(Math.round(power * 100))); powEl.value = String(Math.round(power * 1000)); dialDirty = false; }
    function setPower(p) { power = clamp(Math.round(p * 1000) / 1000, 0, 1); dialDirty = true; }
    let dragging = false;
    const angPow = (e) => { const r = dialEl.getBoundingClientRect(); let a = Math.atan2(e.clientY - (r.top + r.height / 2), e.clientX - (r.left + r.width / 2)) * 180 / Math.PI; let d = a + 220; while (d < -50) d += 360; while (d > 310) d -= 360; return clamp(d / 260, 0, 1); };
    dialEl.addEventListener('pointerdown', (e) => { dragging = true; dialEl.setPointerCapture(e.pointerId); setPower(angPow(e)); A(); });
    dialEl.addEventListener('pointermove', (e) => { if (dragging) setPower(angPow(e)); });
    dialEl.addEventListener('pointerup', () => { dragging = false; });
    dialEl.addEventListener('wheel', (e) => { e.preventDefault(); setPower(power - Math.sign(e.deltaY) * 0.01); }, { passive: false });
    powEl.addEventListener('input', () => setPower(+powEl.value / 1000));

    // ---- firing controls
    const fireOn = (e) => { if (e) e.preventDefault(); firing = true; fireEl.classList.add('on'); A(); };
    const fireOff = () => { firing = false; fireEl.classList.remove('on'); };
    fireEl.addEventListener('pointerdown', (e) => { fireEl.setPointerCapture(e.pointerId); fireOn(e); });
    fireEl.addEventListener('pointerup', fireOff); fireEl.addEventListener('pointercancel', fireOff);
    fireEl.addEventListener('keydown', (e) => { if (e.key === 'Enter') fireOn(e); }); fireEl.addEventListener('keyup', (e) => { if (e.key === 'Enter') fireOff(); });
    lockEl.addEventListener('change', () => { lock = lockEl.checked; });
    const tf = $('.pk-tfire');
    tf.addEventListener('pointerdown', (e) => { tf.setPointerCapture(e.pointerId); fireOn(e); tf.classList.add('on'); });
    const tfOff = () => { fireOff(); tf.classList.remove('on'); }; tf.addEventListener('pointerup', tfOff); tf.addEventListener('pointercancel', tfOff);
    root.querySelectorAll('.pk-pm').forEach((b) => b.addEventListener('click', () => setPower(power + +b.dataset.d * 0.01)));
    const blocked = (e) => !root.isConnected || (e.target && e.target.closest && e.target.closest('input[type=text],textarea,select')) || document.querySelector('.overlay:not([hidden])');
    const onKey = (e) => {
      if (blocked(e)) return;
      if (e.code === 'Space' || e.key === ' ') { e.preventDefault(); if (!e.repeat) { spaceHeld = true; A(); } return; }
      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { if (e.target === powEl) return; e.preventDefault(); setPower(power + (e.key === 'ArrowRight' ? 1 : -1) * (e.shiftKey ? 0.05 : 0.01)); return; }
      if ((e.key === 't' || e.key === 'T') && T.trigger) { e.preventDefault(); squeeze(); }
    };
    const onKeyUp = (e) => { if (e.code === 'Space' || e.key === ' ') { spaceHeld = false; if (!blocked(e)) e.preventDefault(); } };
    document.addEventListener('keydown', onKey); document.addEventListener('keyup', onKeyUp);
    const onBlur = () => { spaceHeld = false; fireOff(); };
    window.addEventListener('blur', onBlur);

    // ---- buy / cash
    $('.pk-buy').addEventListener('click', (e) => {
      const b = e.target.closest('button'); if (!b) return; const n = +b.dataset.n;
      if (!ctx.bet(n * price)) return; g.tray += n; ctx.sfx('coin'); syncTray(true); say(`Bought ${n} balls.`);
    });
    $('.pk-cash').addEventListener('click', () => {
      if (g.tray <= 0) return; const v = CWm.r2(g.tray * price); const n = g.tray; g.tray = 0; ctx.setAtTable(0); ctx.pay(v); lastTray = 0;
      ctx.fx.coins(Math.min(30, 6 + Math.floor(n / 40)), $('.pk-tray')); ctx.sfx('coin'); say(`Cashed ${n} balls for ${money(v)}.`); syncTray(true);
    });
    function syncTray(force) {
      if (g.tray === lastTray && !force) return; lastTray = g.tray;
      ctx.setAtTable(CWm.r2(g.tray * price));
      $('.pk-n').textContent = g.tray.toLocaleString(); $('.pk-v').textContent = money(g.tray * price);
      $('.pk-trayv').textContent = g.tray ? `Tray worth ${money(g.tray * price)}` : 'Tray is empty';
      const shown = Math.min(24, Math.ceil(g.tray / 40)); const holder = $('.pk-balls');
      if (holder.childElementCount !== shown) holder.innerHTML = Array.from({ length: shown }, (_, i) => `<i style="left:${4 + i * 11}px"></i>`).join('');
      const bank = ctx.bank(); root.querySelectorAll('.pk-buy button').forEach((b) => { b.disabled = +b.dataset.n * price > bank + 1e-9; });
      $('.pk-cash').disabled = g.tray <= 0;
    }
    function say(m) { $('.pk-msg').textContent = m; msgT = performance.now(); }

    // ---- heist trigger
    function squeeze() {
      if (!T.trigger) return; snd('shot');
      if (g.mode === 'fanfare' && fan && !fan.squeezed) { fan.squeezed = true; fan.squeezedK = fanK(); g.squeeze(); flash('#ffd84a'); return; }
      if (lockOn && !lockOn.done) {
        const d = Math.abs(lockOn.u); lockOn.done = true;
        if (d < 0.12) { lockOn.ok = true; lockOn.msg = 'BULLSEYE +15'; g.bonus(15, 'trigger'); flash('#7ef0a8'); }
        else if (d < 0.45) { lockOn.ok = true; lockOn.msg = 'HIT +5'; g.bonus(5, 'trigger'); }
        else lockOn.msg = 'MISSED';
      }
    }
    if (trigEl) trigEl.addEventListener('click', squeeze);

    // ---- gimmicks
    function mechState(s) { if (!mechEl) return; mechEl.classList.toggle('up', s === 'up' || s === 'go'); mechEl.classList.toggle('go', s === 'go'); const eye = mechEl.querySelectorAll('.eye'); eye.forEach((e) => e.setAttribute('fill', s === 'go' ? '#ff3b30' : s === 'up' ? '#ffb000' : '#3a4250')); if (s !== 'idle') snd('servo'); }
    let handsT = 0;
    function dropHands(strength) {
      if (!handsEl) return; handsEl.classList.add('drop'); handsT = performance.now() + 1300; snd('startle'); shake(strength); staticT = performance.now() + 700;
      g.w.wind = (Math.random() < 0.5 ? -1 : 1) * 420; g.windT = g.t + 1.4; snd('wind');
    }
    function shake(k = 1) { if (reduced) return; shakeT = performance.now() + 450 * k; }
    function flash(col) { flashT = performance.now(); flashCol = col; }
    function pop(x, y, s, col) { fx.push({ x, y, s, col, t0: performance.now() }); if (fx.length > 40) fx.shift(); }
    // optional video clips (e.g. rendered in ComfyUI later): plays over the screen region
    let vidEl = null;
    function playClip(ev) {
      const url = VIDEO[id] && VIDEO[id][ev]; if (!url || !L.frame) return;
      if (vidEl) vidEl.remove(); vidEl = document.createElement('video'); vidEl.className = 'pk-video'; vidEl.src = url; vidEl.muted = true; vidEl.playsInline = true; vidEl.autoplay = true;
      const F = L.frame; Object.assign(vidEl.style, { left: (F.x0 / W * 100) + '%', top: (F.y0 / H * 100) + '%', width: ((F.x1 - F.x0) / W * 100) + '%', height: ((F.y1 - F.y0) / H * 100) + '%' });
      glass.appendChild(vidEl); vidEl.onended = () => { vidEl && vidEl.remove(); vidEl = null; }; vidEl.onerror = vidEl.onended;
    }

    // ---- events from the engine
    let pinSnd = 0;
    function events() {
      for (const e of g.take()) {
        switch (e.t) {
          case 'pk': if (e.pw != null && (e.kind === 'heso' || e.kind === 'tower' || (T.hane && (e.kind === 'c1' || e.kind === 'c2')))) { const k = clamp(Math.floor(e.pw * 50), 0, 49); heat[k] += 1; dialDirty = true; } break;
          case 'pay': pop(e.x, e.y - 8, '+' + e.n, e.why === 'attacker' || e.why === 'tower' ? '#ffd84a' : '#fff'); snd(e.n >= 5 ? 'pay' : 'pocket', e.n); break;
          case 'heso': snd('heso'); break;
          case 'gold': snd('gold'); say('A golden ball is in play.'); break;
          case 'hot': snd('hot'); say('Hot streak! Start pocket pays double for 20 seconds.'); flash('#ff9f1a'); break;
          case 'warp': pop(L.frame.x0 - 4, 214, 'WARP', T.accent); break;
          case 'chaos': snd('chaos'); flash(T.accent2); shake(0.6); pop(e.x, e.y - 14, e.big ? 'BERSERK ×' + e.n : spec.chaos.label.toUpperCase() + ' ×' + e.n, T.accent); say(`${spec.chaos.label}! ${e.n} free balls.`); if (id === 'pachi-hollow') { staticT = performance.now() + 900; snd('wind'); } if (id === 'pachi-tower') snd('bell'); break;
          case 'hold': if (T.hane) break; if (e.lamp === 'red' || e.lamp === 'gold') snd('reach'); break;
          case 'spin': onSpin(e.spin); break;
          case 'spinEnd': onSpinEnd(e.spin); break;
          case 'jackpot': onJackpot(e); break;
          case 'round': if (!T.hane) say(`Round ${e.i} of ${e.total}. Shoot right into the attacker!`); else { say(`V round ${e.i}! The wings are flapping.`); snd('vwin'); } break;
          case 'rush': say(`${T.rushName}! ${e.st} spins. Keep shooting right.`); snd('bonus'); ctx.sfx('bonus'); playClip('rush'); break;
          case 'rushEnd': case 'roundsDone': endChain(e); break;
          case 'foul': break;
          case 'V': flash('#7ef0a8'); pop(CX, 330, 'V!', '#7ef0a8'); if (g.mode !== 'round') snd('vwin'); break;
          case 'c1': case 'c2': snd('wing'); break;
          case 'tower': snd('pocket'); break;
          case 'open': if (e.id === 'attacker') snd('stop'); break;
        }
      }
      if (g.w.ticks) { if (performance.now() - pinSnd > 45) { snd('pin'); pinSnd = performance.now(); } g.w.ticks = 0; }
    }
    let spinShown = null;
    function onSpin(sp) {
      spinShown = sp; lockOn = null; triggerUsed = false;
      if (T.gimmick === 'hands') { if (sp.reach >= 2 || Math.random() < 0.04) sp.handsAt = sp.reach >= 2 ? 0.55 : 0.25 + Math.random() * 0.3; }
      if (T.trigger && sp.reach >= 2) sp.lockAt = Math.min(sp.dur * 0.62, sp.dur - 1.2);
    }
    function onSpinEnd(sp) {
      lastDigits = [sp.digits[0], sp.digits[2], sp.digits[1]];
      if (sp.hit) { snd('hit'); flash('#fff'); shake(1); }
      else if (sp.reach) snd('miss');
      if (T.gimmick === 'mecha') mechState('idle');
      if (id === 'pachi-fist' && sp.rush) { if (sp.hit) { say('VICTORY! The chain goes on.'); shake(1.4); snd('punch'); } else if (g.stLeft <= 0) say('Defeated. Battle mode is over.'); }
    }
    function onJackpot(e) {
      ctx.sfx('bonus'); playClip('jackpot');
      if (T.gimmick === 'mecha') { mechState('go'); mem.episode = (mem.episode || 0) + 1; }
      fan = { t0: g.t, dur: g.fanT - g.t, rushNext: e.rushNext, rounds: e.rounds, squeezed: false, episode: mem.episode, hane: e.hane };
      if (e.hane) { say(`V! Round 1 of up to ${e.rounds}.`); fan = null; return; }
      say(e.fromRush ? `Jackpot ${e.chain} in the chain! ${e.rounds} round${e.rounds === 1 ? "" : "s"}.` : `JACKPOT! ${e.rounds} round${e.rounds === 1 ? "" : "s"}${e.rushNext ? ' and ' + T.rushName : ''}.`);
      if (T.trigger) say('JACKPOT! Squeeze the trigger to crack the vault.');
    }
    function fanK() { return fan ? clamp((g.t - fan.t0) / Math.max(0.1, fan.dur), 0, 1) : 1; }
    function endChain(e) {
      const v = (e.paid || 0) * price; fan = null;
      if (T.gimmick === 'mecha') mechState('idle');
      if (e.paid >= 300) ctx.fx.bigWin(v, e.paid >= 1200 ? 'Monster chain' : 'Big chain');
      else if (e.paid > 0) ctx.toast(`Chain paid ${e.paid} balls (${money(v)})`, 'win');
      say(e.t === 'rushEnd' ? `${T.rushName} is over. The chain paid ${e.paid} balls.` : `Bonus over: ${e.paid} balls.`);
    }

    // ---- LCD
    function drawLCD(t) {
      const F = L.frame; const x0 = F.x0 + 4, y0 = F.y0 + 4, w = F.x1 - F.x0 - 8, h = F.y1 - F.y0 - 8;
      c.save(); c.translate(x0, y0); rr(c, 0, 0, w, h, 6); c.clip();
      const S = { g, st: g.stLeft, stMax: spec.st, static: staticT > performance.now() ? 0.8 : 0, power, rushNext: fan && fan.rushNext, rounds: fan && fan.rounds, episode: fan && fan.episode, squeezed: fan && fan.squeezed, squeezedK: fan && fan.squeezedK, lock: lockOn };
      T.lcd.bg(c, w, h, t, S);
      const sp = g.spin;
      if (g.mode === 'fanfare' && fan) { T.lcd.fanfare(c, w, h, fanK(), S); }
      else if (g.mode === 'round' && g.round) {
        const r = g.round; c.fillStyle = 'rgba(0,0,0,.55)'; c.fillRect(0, h * 0.18, w, h * 0.64);
        txt(c, `${T.roundName}`, w / 2, h * 0.28, 12, T.accent, { f: '"IBM Plex Mono", monospace' });
        txt(c, `ROUND ${r.i}/${r.total}`, w / 2, h * 0.44, 20, '#fff', { glow: T.accent });
        txt(c, r.open ? `${r.n} / ${spec.attCap}` : 'NEXT ROUND…', w / 2, h * 0.6, 14, '#ffd84a', { f: '"IBM Plex Mono", monospace' });
        if (Math.floor(t * 3) % 2) txt(c, 'SHOOT RIGHT ▶▶', w / 2, h * 0.74, 11, '#7ef0a8', { w: 800 });
      } else {
        if (g.mode === 'rush') T.lcd.rush(c, w, h, t, S);
        drawReels(c, w, h, t, sp, S);
      }
      c.restore();
      // hold lamps under the screen
      const hs = g.mode === 'rush' && g.cholds.length ? g.cholds : g.holds;
      for (let i = 0; i < 4; i++) { const hd = hs[i]; c.fillStyle = hd ? lampCol(hd.lamp) : 'rgba(255,255,255,.12)'; c.beginPath(); c.arc(CX - 18 + i * 12, F.y1 + 6, 3, 0, TAU); c.fill(); }
    }
    const lampCol = (l) => ({ blue: '#4aa8ff', green: '#4fdc8a', red: '#ff3b30', gold: '#ffd84a' }[l] || '#4aa8ff');
    let lastDigits = [7, 3, 5];
    function drawReels(c, w, h, t, sp, S) {
      const P = g.pace; const cols = [w * 0.2, w * 0.5, w * 0.8]; const cy = h * 0.55; const fs = Math.min(46, w * 0.27);
      let shown = lastDigits.slice(), spinning = [false, false, false], reachOn = false, u = 0;
      if (sp) {
        u = g.t - sp.t0; const reach = sp.reach;
        const tL = reach ? 1.0 * P : sp.dur * 0.42, tR = reach ? 1.7 * P : sp.dur * 0.7, tC = sp.dur;
        const stops = [tL, tC, tR]; const fin = [sp.digits[0], sp.digits[2], sp.digits[1]]; // left, centre, right (centre stops last)
        for (let k = 0; k < 3; k++) {
          if (u >= stops[k]) { shown[k] = fin[k]; if (!sp['s' + k]) { sp['s' + k] = 1; snd('stop'); } }
          else {
            spinning[k] = true;
            if (k === 1 && reach && u > tR) { const rem = tC - u; const steps = Math.floor(rem * rem * 2.2 + rem * 2.5); shown[k] = ((fin[1] - 1 - steps) % 9 + 90) % 9 + 1; if (steps !== sp.lastStep) { sp.lastStep = steps; snd('reel'); } }
            else shown[k] = 1 + Math.floor((u * 18 + k * 3)) % 9;
          }
        }
        reachOn = reach && u >= tR && u < tC;
        if (reachOn) {
          if (!sp.reachSnd) { sp.reachSnd = 1; snd('reach'); if (T.gimmick === 'mecha' && reach >= 2) mechState('up'); if (reach >= 2) playClip('reach' + reach); }
          T.lcd.reach(c, w, h, t, reach, S);
          txt(c, T.reachNames[reach], w / 2, h * 0.25, 12, '#fff', { stroke: '#000', sw: 4, w: 800 });
        }
        if (sp.handsAt != null && !sp.handsDone && u > sp.dur * sp.handsAt) { sp.handsDone = true; dropHands(sp.reach >= 2 ? 1.4 : 0.8); }
        if (sp.lockAt != null) {
          const du = u - sp.lockAt;
          if (du > -0.9 && du < 0.6 && !lockOn) { lockOn = { u: du, done: false }; }
          if (lockOn) { if (!lockOn.done) lockOn.u = du; if (du > 0.6 && !lockOn.done) { lockOn.done = true; lockOn.msg = 'MISSED'; } if (du > 1.4) lockOn = null; }
        }
      }
      const done = sp && u >= sp.dur - 0.01;
      for (let k = 0; k < 3; k++) {
        const d = shown[k]; const col = T.digitCol(d);
        const y = cy + (spinning[k] ? Math.sin(u * 40 + k) * 2 : 0);
        c.save(); if (spinning[k] && !(reachOn && k === 1)) { c.globalAlpha = 0.75; }
        if (id === 'pachi-coral') { c.fillStyle = 'rgba(255,255,255,.85)'; c.beginPath(); c.arc(cols[k], y, fs * 0.5, 0, TAU); c.fill(); }
        if (id === 'pachi-fist') { c.fillStyle = 'rgba(30,10,4,.8)'; rr(c, cols[k] - fs * 0.42, y - fs * 0.55, fs * 0.84, fs * 1.1, 6); c.fill(); }
        if (id === 'pachi-hollow') { c.translate((Math.random() - 0.5) * (spinning[k] ? 2 : 0.6), 0); }
        txt(c, String(d), cols[k], y + 1, fs, col, { stroke: id === 'pachi-coral' ? '#073d6b' : '#000', sw: id === 'pachi-coral' ? 4 : 5, f: id === 'pachi-seraph' || id === 'pachi-hollow' ? '"IBM Plex Mono", monospace' : '"Gloock", serif', w: id === 'pachi-seraph' ? 600 : 400, glow: sp && sp.hit && done ? '#fff' : null, blur: 18 });
        c.restore();
      }
      if (!sp && g.mode === 'normal' && !g.holds.length) txt(c, g.tray > 0 ? 'Shoot for the start pocket' : 'Buy balls to play', w / 2, h * 0.9, 9, 'rgba(255,255,255,.75)', { stroke: '#000', sw: 3 });
      if (sp && sp.gold && u < 1.2) txt(c, 'GOLDEN SPIN', w / 2, h * 0.9, 11, '#ffd84a', { stroke: '#000', sw: 3 });
    }

    // ---- tower interior (hanemono)
    function drawTower(t) {
      const TW = L.tower; const I = L.inner; const s = (TW.x1 - TW.x0 - 4) / 100; const ox = TW.x0 + 2, oy = TW.y0 + 6;
      c.save(); c.fillStyle = '#1a120a'; rr(c, TW.x0, TW.y0, TW.x1 - TW.x0, TW.y1 - TW.y0, 6); c.fill();
      c.strokeStyle = T.accent; c.lineWidth = 2; c.stroke();
      c.translate(ox, oy); c.scale(s, (TW.y1 - TW.y0 - 10) / 170);
      // gear backdrop
      c.globalAlpha = 0.25; c.strokeStyle = T.accent; c.lineWidth = 2; c.save(); c.translate(50, 82); c.rotate(-t * 0.4); for (let k = 0; k < 12; k++) { c.rotate(TAU / 12); c.fillStyle = T.accent; c.fillRect(30, -3, 8, 6); } c.beginPath(); c.arc(0, 0, 32, 0, TAU); c.stroke(); c.restore(); c.globalAlpha = 1;
      for (const sg of I.segs) { c.strokeStyle = '#d9c39a'; c.lineWidth = sg.th * 2; c.lineCap = 'round'; c.beginPath(); c.moveTo(sg.x1, sg.y1); c.lineTo(sg.x2, sg.y2); c.stroke(); }
      for (const p of I.pins) { c.fillStyle = T.pin; c.beginPath(); c.arc(p.x, p.y, p.r + 0.3, 0, TAU); c.fill(); }
      for (const sp of I.spinners) { c.strokeStyle = '#f2c14e'; c.lineWidth = 4; c.lineCap = 'round'; for (let a = 0; a < sp.arms; a++) { const an = sp.a + a * TAU / sp.arms; c.beginPath(); c.moveTo(sp.x, sp.y); c.lineTo(sp.x + Math.cos(an) * sp.len, sp.y + Math.sin(an) * sp.len); c.stroke(); } c.fillStyle = '#e2584a'; c.beginPath(); c.arc(sp.x, sp.y, 5, 0, TAU); c.fill(); }
      for (const pk of I.pockets) { const v = pk.kind === 'V'; c.fillStyle = v ? (Math.floor(t * 4) % 2 ? '#7ef0a8' : '#2c8a55') : 'rgba(0,0,0,.6)'; c.fillRect(pk.x0, pk.y - 2, pk.x1 - pk.x0, 8); if (v) txt(c, 'V', pk.cx, pk.y - 9, 10, '#7ef0a8', { glow: '#7ef0a8' }); }
      for (const b of g.iw.balls) drawBall(b);
      c.restore();
      // round lamps on the tower face
      const r = g.round; for (let i = 0; i < spec.maxRounds; i++) { c.fillStyle = r && i < r.i ? '#ffd84a' : 'rgba(255,255,255,.15)'; c.beginPath(); c.arc(TW.x0 + 14 + i * ((TW.x1 - TW.x0 - 28) / (spec.maxRounds - 1)), TW.y1 + 8, 3, 0, TAU); c.fill(); }
      if (r) txt(c, `V ROUND ${r.i} · ${r.n}/${spec.roundCap}`, CX, TW.y1 + 20, 9, '#ffd84a', { f: '"IBM Plex Mono", monospace', stroke: '#000', sw: 3 });
      // wings
      for (const wg of L.wings) { const ex = wg.px + Math.cos(wg.a) * wg.len, ey = wg.py + Math.sin(wg.a) * wg.len; c.strokeStyle = g.wingOpen ? '#ffd84a' : T.accent2; c.lineWidth = 5; c.lineCap = 'round'; c.beginPath(); c.moveTo(wg.px, wg.py); c.lineTo(ex, ey); c.stroke(); }
    }
    function drawBall(b) {
      const gr = c.createRadialGradient(b.x - 1.4, b.y - 1.6, 0.4, b.x, b.y, PE.BR);
      if (b.gold) { gr.addColorStop(0, '#fffbe0'); gr.addColorStop(0.5, '#ffd24a'); gr.addColorStop(1, '#a8740e'); } else if (b.free) { gr.addColorStop(0, '#ffffff'); gr.addColorStop(0.5, '#cfe8ff'); gr.addColorStop(1, '#5d7ea8'); } else { gr.addColorStop(0, '#ffffff'); gr.addColorStop(0.45, '#c9ccd4'); gr.addColorStop(1, '#5a5e66'); }
      c.fillStyle = gr; c.beginPath(); c.arc(b.x, b.y, PE.BR, 0, TAU); c.fill();
      if (b.gold) { c.strokeStyle = 'rgba(255,210,80,.5)'; c.lineWidth = 2; c.beginPath(); c.moveTo(b.x, b.y); c.lineTo(b.x - b.vx * 0.02, b.y - b.vy * 0.02); c.stroke(); }
    }

    // ---- main draw
    function draw(t) {
      c.setTransform(dpr, 0, 0, dpr, 0, 0); c.clearRect(0, 0, cv.width, cv.height);
      const now = performance.now();
      if (shakeT > now) { const k = (shakeT - now) / 450; c.translate((Math.random() - 0.5) * 8 * k, (Math.random() - 0.5) * 6 * k); }
      c.drawImage(stat, 0, 0, cv.width / dpr, cv.height / dpr);
      c.scale(scale, scale);
      // lit pins
      for (const p of L.pins) { if (p.chaos) { const pulse = 0.6 + 0.4 * Math.sin(t * 6); c.fillStyle = `rgba(255,${Math.round(80 + 100 * pulse)},40,1)`; c.shadowColor = '#ff6a00'; c.shadowBlur = 10 * pulse; c.beginPath(); c.arc(p.x, p.y, p.r + 0.8, 0, TAU); c.fill(); c.shadowBlur = 0; continue; } if (p.lit && g.w.t - p.lit < 0.08) { c.fillStyle = 'rgba(255,255,240,.9)'; c.beginPath(); c.arc(p.x, p.y, p.r + 1, 0, TAU); c.fill(); } }
      // windmills
      for (const m of L.wind) { c.save(); c.translate(m.x, m.y); c.rotate(m.a); c.fillStyle = T.accent; for (let k = 0; k < 4; k++) { c.rotate(TAU / 4); c.beginPath(); c.moveTo(0, -1.5); c.lineTo(m.r + 1, -3); c.lineTo(m.r + 1, 3); c.lineTo(0, 1.5); c.fill(); } c.fillStyle = '#fff'; c.beginPath(); c.arc(0, 0, 2, 0, TAU); c.fill(); c.restore(); }
      // pockets
      for (const pk of L.pockets) {
        const glow = pk.kind === 'heso' ? T.accent : pk.kind === 'attacker' ? '#ff3b30' : pk.kind === 'chucker' ? '#7ef0a8' : pk.kind === 'chaos' ? T.accent2 : pk.kind === 'side' ? '#fff' : T.accent;
        if (pk.kind === 'attacker') { c.fillStyle = pk.open ? (Math.floor(t * 6) % 2 ? '#ff3b30' : '#ffb000') : '#3a2a2a'; rr(c, pk.x0 - 3, pk.y - 5, pk.x1 - pk.x0 + 6, 10, 3); c.fill(); if (!pk.open && pk.lidRef) { c.strokeStyle = '#b8b0a0'; c.lineWidth = 3; c.beginPath(); c.moveTo(pk.lidRef.x1, pk.lidRef.y1); c.lineTo(pk.lidRef.x2, pk.lidRef.y2); c.stroke(); } txt(c, pk.open ? 'OPEN' : 'ATTACKER', pk.cx, pk.y + 12, 6.5, pk.open ? '#fff' : 'rgba(255,255,255,.55)', { f: '"IBM Plex Mono", monospace' }); continue; }
        if (pk.kind === 'chucker') { c.strokeStyle = pk.open ? '#7ef0a8' : '#b8b0a0'; c.lineWidth = 3; c.lineCap = 'round'; const sp = pk.open ? 9 : 2; c.beginPath(); c.moveTo(pk.x0, pk.y); c.lineTo(pk.x0 - sp, pk.y - 10); c.moveTo(pk.x1, pk.y); c.lineTo(pk.x1 + sp, pk.y - 10); c.stroke(); if (pk.lidRef && pk.lidRef.on) { c.beginPath(); c.moveTo(pk.lidRef.x1, pk.lidRef.y1); c.lineTo(pk.lidRef.x2, pk.lidRef.y2); c.stroke(); } continue; }
        c.fillStyle = glow; c.globalAlpha = pk.kind === 'heso' ? 0.9 : 0.7; rr(c, pk.x0, pk.y - 1, pk.x1 - pk.x0, 6, 2); c.fill(); c.globalAlpha = 1;
        if (pk.kind === 'heso') { c.fillStyle = 'rgba(0,0,0,.6)'; c.fillRect(pk.x0 + 1, pk.y, pk.x1 - pk.x0 - 2, 3); }
      }
      for (const sn of L.sensors) { if (sn.id === 'warp') { c.fillStyle = `rgba(255,255,255,${0.25 + 0.2 * Math.sin(t * 5)})`; c.beginPath(); c.arc(sn.x, sn.y, sn.r, 0, TAU); c.fill(); } else { const k = 0.5 + 0.5 * Math.sin(t * 3); c.fillStyle = `rgba(160,255,220,${0.15 + 0.25 * k})`; c.beginPath(); c.arc(sn.x, sn.y, sn.r + 2 * k, 0, TAU); c.fill(); } }
      // frame + lcd
      if (L.frame) {
        const F = L.frame; c.fillStyle = '#0a0a0c'; rr(c, F.x0 - 2, F.y0 - 2, F.x1 - F.x0 + 4, F.y1 - F.y0 + 4, 8); c.fill();
        c.strokeStyle = T.accent; c.lineWidth = 2; c.stroke();
        drawLCD(t);
        // stage
        c.fillStyle = 'rgba(255,255,255,.08)'; c.fillRect(F.x0 + 6, L.stage.y - 8, F.x1 - F.x0 - 12, 14);
      }
      if (L.tower) drawTower(t);
      // shoot-right arrows
      if (!T.hane && (g.mode === 'round' || g.mode === 'rush') && Math.floor(t * 3) % 2) { txt(c, '▶', 380, 120, 16, '#7ef0a8', { glow: '#7ef0a8' }); txt(c, '▶', 392, 150, 16, '#7ef0a8', { glow: '#7ef0a8' }); }
      // balls
      for (const b of g.w.balls) drawBall(b);
      // popups
      const nowp = performance.now();
      fx = fx.filter((f) => nowp - f.t0 < 900);
      for (const f of fx) { const k = (nowp - f.t0) / 900; c.globalAlpha = 1 - k; txt(c, f.s, f.x, f.y - k * 18, f.s.length > 4 ? 9 : 10, f.col, { stroke: '#000', sw: 3, f: '"IBM Plex Mono", monospace' }); c.globalAlpha = 1; }
      // flash
      if (now - flashT < 300) { c.fillStyle = flashCol; c.globalAlpha = 0.35 * (1 - (now - flashT) / 300); c.fillRect(0, 0, W, H); c.globalAlpha = 1; }
      // hollow wind streaks
      if (g.w.wind) { c.strokeStyle = 'rgba(200,255,235,.25)'; c.lineWidth = 1; for (let i = 0; i < 18; i++) { const y = hash(i) * H; const x = ((t * Math.sign(g.w.wind) * 600 + hash(i + 1) * W) % W + W) % W; c.beginPath(); c.moveTo(x, y); c.lineTo(x - Math.sign(g.w.wind) * 30, y); c.stroke(); } }
    }

    // ---- status panel
    let stT = 0;
    function status() {
      const now = performance.now(); if (now - stT < 150) return; stT = now;
      const modeName = { normal: 'Normal', fanfare: 'Jackpot!', round: T.hane ? 'V round' : 'Bonus round', rush: T.rushName || 'Rush' }[g.mode];
      $('.s-mode').textContent = g.hot > g.t ? modeName + ' · HOT' : modeName;
      const hs = T.hane ? [] : (g.mode === 'rush' ? g.cholds.concat(g.holds) : g.holds);
      root.querySelectorAll('.pk-holds i').forEach((el, i) => { el.style.background = T.hane ? (i < g.wingQ ? '#ffd84a' : '') : hs[i] ? lampCol(hs[i].lamp) : ''; });
      $('.s-odds').textContent = T.hane ? `${g.stats.hits} V hits` : g.mode === 'rush' ? `1 in ${spec.rushOdds}` : `1 in ${spec.odds}`;
      $('.s-st').textContent = T.hane ? (g.round ? `${g.round.i} of ${spec.maxRounds}` : '—') : g.mode === 'rush' ? String(g.stLeft) : '—';
      $('.s-chain').textContent = g.chainPaid ? `${g.chainPaid} balls` : '—';
      $('.s-fp').textContent = `${g.stats.fired} / ${g.stats.paid}`;
      root.querySelectorAll('.pk-streak i').forEach((el, i) => el.classList.toggle('on', g.hot > g.t || i < g.hesoT.filter((x) => x > g.t - 7).length));
      const hs2 = $('.pk-streak span'); const hot = g.hot > g.t; hs2.textContent = hot ? `HOT ${Math.ceil(g.hot - g.t)}s` : 'Streak'; hs2.classList.toggle('hot', hot); cab.classList.toggle('hot', hot);
      $('.pk-tension i').style.width = (tension * 100).toFixed(0) + '%';
      $('.pk-tv').textContent = tension < 0.3 ? 'calm' : tension < 0.65 ? 'tight' : 'shaky';
      if (trigEl) { const live = (lockOn && !lockOn.done) || (g.mode === 'fanfare' && fan && !fan.squeezed); trigEl.disabled = !live; trigEl.classList.toggle('live', live); }
      if (now - msgT > 6000) { const m = g.tray <= 0 && !g.inPlay() ? 'Your tray is empty. Buy balls to keep playing.' : (g.mode === 'round' && !T.hane) ? 'Shoot hard and right into the attacker.' : ''; if (m) say(m); }
      if (dialDirty || now - dialT > 1000) { paintDial(); dialT = now; }
    }

    // ---- loop
    let last = performance.now(), raf = 0;
    function frame(now) {
      if (dead) return;
      let dt = (now - last) / 1000; last = now; if (dt > 0.05) dt = 0.05;
      g.pace = CWm.turbo ? 0.6 : 1;
      const want = firing || spaceHeld || lock;
      if (want && g.tray > 0) {
        tension = Math.min(1, tension + dt / 16);
        acc += dt * (CWm.turbo ? 2.4 : 1.6);
        while (acc >= 1) { acc -= 1; if (g.fire(power, tension)) snd('launch'); }
      } else { acc = Math.min(acc, 0.9); tension = Math.max(0, tension - dt * 1.2); if (want && g.tray <= 0 && lock) { lock = false; lockEl.checked = false; } }
      g.update(dt);
      events();
      if (handsEl && handsT && now > handsT) { handsEl.classList.remove('drop'); handsT = 0; }
      draw(now / 1000);
      syncTray(false);
      status();
      const busy = g.busy() || want;
      if (wasBusy && !busy) { ctx.settle(); lastSettle = now; }
      wasBusy = busy;
      raf = requestAnimationFrame(frame);
    }

    root.__pachi = g; // handle for automated tests
    size(); ro.observe(glass); paintDial(); syncTray(true);
    say(T.hane ? 'Buy balls, set the handle and hold Fire. Watch for the wings.' : 'Buy balls, set the handle and hold Fire (or Space).');
    raf = requestAnimationFrame(frame);

    // decay the remembered sweet spot slowly between sessions
    function persist() { mem.power = power; mem.heat = heat.map((v) => Math.round(v * 10) / 10); store.set('pachi:' + id, mem); }

    return {
      busy: () => g.inPlay() > 0 || !!g.spin || g.holds.length > 0 || g.cholds.length > 0 || g.mode !== 'normal',
      leave() { lock = false; fireOff(); return 0; },
      destroy() {
        dead = true; cancelAnimationFrame(raf); ro.disconnect(); persist();
        document.removeEventListener('keydown', onKey); document.removeEventListener('keyup', onKeyUp); window.removeEventListener('blur', onBlur);
      }
    };
  }

  function mechSVG() {
    return `<svg class="pk-mech" viewBox="0 0 92 70" aria-hidden="true">
      <path d="M30 70 L34 38 L58 38 L62 70 Z" fill="#2a3242" stroke="#ff9f1a" stroke-width="1.2"/>
      <path d="M46 4 L56 26 L64 30 L60 44 L32 44 L28 30 L36 26 Z" fill="#323b4e" stroke="#ff9f1a" stroke-width="1.5"/>
      <path d="M46 0 L49 14 L43 14 Z" fill="#ff9f1a"/>
      <rect class="eye" x="36" y="30" width="20" height="4" rx="2" fill="#3a4250"/>
      <path d="M8 46 L28 40 L30 50 L12 58 Z" fill="#2a3242" stroke="#ff9f1a" stroke-width="1"/><path d="M84 46 L64 40 L62 50 L80 58 Z" fill="#2a3242" stroke="#ff9f1a" stroke-width="1"/>
    </svg>`;
  }
  function handsHTML() {
    const hand = (flip) => `<svg class="pk-hand ${flip ? 'r' : 'l'}" viewBox="0 0 100 160" style="${flip ? 'transform-origin:center;' : ''}"><g transform="${flip ? 'translate(100 0) scale(-1 1)' : ''}">
      <path d="M40 0 L62 0 L64 70 C70 76 72 90 70 104 L74 150 C74 156 66 156 66 150 L62 112 L58 156 C58 162 50 162 50 156 L50 114 L44 152 C43 158 35 157 36 150 L40 110 L32 140 C30 146 23 144 24 138 L32 100 C30 90 34 78 38 70 Z" fill="#cfd8d3" stroke="#56615c" stroke-width="2"/>
      <path d="M46 20 L46 64 M56 24 L56 66" stroke="#8e9a94" stroke-width="1"/></g></svg>`;
    return `<div class="pk-hands">${hand(false)}${hand(true)}</div>`;
  }

  const ORDER = ['pachi-coral', 'pachi-tower', 'pachi-heist', 'pachi-hollow', 'pachi-seraph', 'pachi-fist'];
  for (const id of ORDER) {
    const T = THEMES[id];
    CWm.register({ id, name: T.name, section: 'pachinko', blurb: T.blurb, marquee: T.marquee, glyph: T.glyph, vol: T.vol, stakes: STAKES, rules: rulesFor(id), mount: (root, ctx) => mount(id, root, ctx) });
  }
})();
