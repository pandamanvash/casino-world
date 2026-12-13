// Casino World core: bankroll run, floor, shared helpers (cards, poker eval, chips, sound, effects).
// Every game file calls CW.register({...}) and is mounted by the core. See GAME CONTRACT below.
/*
GAME CONTRACT
CW.register({
  id: 'blackjack',                // unique
  name: 'Blackjack',
  section: 'tables' | 'poker' | 'slots' | 'pachinko',
  tier: 'penny' | 'mid' | 'high', // slots only
  blurb: 'One line for the floor tile',
  felt: '#0f5b4f',                // tile + table colour (tables). Slots: marquee: ['#c0392b','#f1c40f'] two colours
  glyph: 'BJ',                    // 1-3 chars shown on the floor tile
  stakes: [{ id: '5', label: '$5 min · $500 max', min: 5, max: 500 }, ...],  // floor asks which one
  rules: '<p>html</p>',           // shown by the Rules button
  mount(root, ctx) { ...; return { busy(){return bool}, leave(){return refundDollars}, destroy(){} } }
})
ctx = {
  stake,                 // the chosen stakes object
  bank(),                // current dollars off the table
  bet(amount) -> bool,   // takes money from the bank for a wager (false + toast if short)
  pay(amount),           // returns money to the bank (stake back + winnings, i.e. gross)
  settle(),              // call when a round/spin/hand is fully over: core checks goal / bust
  setAtTable(amount),    // chips you hold at the table that are not in the bank (poker stack); counts toward goal
  toast(msg, tone),      // tone: 'win' | 'lose' | 'info'
  sfx(name),             // chip card flip win bigwin lose tick stop dice wheel coin click bonus whoosh
  fx: { coins(n, el), confetti(), bigWin(amount, label), countUp(el, from, to, ms, fmt), shake(el), flash(el, color) },
  money(n), Cards, Poker, Chips, rng(), rint(n), wait(ms), reduced
}
*/
(function () {
  'use strict';
  const $ = (s, el = document) => el.querySelector(s);
  const r2 = (n) => Math.round(n * 100) / 100;
  const money = (n, opts = {}) => {
    n = r2(n);
    const neg = n < 0; n = Math.abs(n);
    const cents = Math.round(n * 100) % 100 !== 0 || opts.cents;
    const s = n.toLocaleString('en-US', { minimumFractionDigits: cents ? 2 : 0, maximumFractionDigits: 2 });
    return (neg ? '-$' : (opts.sign ? '+$' : '$')) + s;
  };
  const wait = (ms) => new Promise((r) => setTimeout(r, CW.turbo ? ms * 0.35 : ms));
  const rng = () => {
    const a = new Uint32Array(1); crypto.getRandomValues(a); return a[0] / 4294967296;
  };
  const rint = (n) => Math.floor(rng() * n);
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const store = {
    get(k, d) { try { const v = localStorage.getItem('cw:' + k); return v ? JSON.parse(v) : d; } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem('cw:' + k, JSON.stringify(v)); } catch (e) { /* storage off */ } }
  };

  // ---------------- sound (WebAudio blips, no assets) ----------------
  let ac = null;
  let muted = store.get('muted', false);
  function audio() {
    if (!ac) { try { ac = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { ac = null; } }
    if (ac && ac.state === 'suspended') ac.resume();
    return ac;
  }
  function tone(freq, dur, type = 'sine', vol = 0.12, when = 0, slide = 0) {
    const a = audio(); if (!a || muted) return;
    const t = a.currentTime + when;
    const o = a.createOscillator(); const g = a.createGain();
    o.type = type; o.frequency.setValueAtTime(freq, t);
    if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, freq + slide), t + dur);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(a.destination); o.start(t); o.stop(t + dur + 0.02);
  }
  function noise(dur, vol = 0.08, when = 0, hp = 1500) {
    const a = audio(); if (!a || muted) return;
    const len = Math.floor(a.sampleRate * dur);
    const buf = a.createBuffer(1, len, a.sampleRate); const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const s = a.createBufferSource(); s.buffer = buf;
    const f = a.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = hp;
    const g = a.createGain(); g.gain.value = vol;
    s.connect(f); f.connect(g); g.connect(a.destination); s.start(a.currentTime + when);
  }
  const SFX = {
    chip() { tone(2400, 0.05, 'triangle', 0.08); tone(3100, 0.04, 'triangle', 0.05, 0.03); },
    card() { noise(0.07, 0.07, 0, 2500); },
    flip() { noise(0.05, 0.06, 0, 3500); tone(900, 0.04, 'triangle', 0.03); },
    click() { tone(1200, 0.03, 'square', 0.03); },
    tick() { tone(1800, 0.02, 'square', 0.025); },
    stop() { tone(180, 0.09, 'triangle', 0.12); noise(0.04, 0.05, 0, 800); },
    dice() { for (let i = 0; i < 5; i++) noise(0.04, 0.07, i * 0.07, 1200); },
    wheel() { for (let i = 0; i < 12; i++) tone(2000 - i * 60, 0.02, 'square', 0.02, i * 0.09); },
    whoosh() { noise(0.35, 0.05, 0, 600); },
    coin() { tone(1568, 0.08, 'square', 0.04); tone(2093, 0.18, 'square', 0.04, 0.07); },
    win() { [523, 659, 784, 1046].forEach((f, i) => tone(f, 0.18, 'triangle', 0.09, i * 0.08)); },
    bigwin() { [523, 659, 784, 1046, 784, 1046, 1318].forEach((f, i) => tone(f, 0.25, 'square', 0.06, i * 0.11)); for (let i = 0; i < 10; i++) SFX.coin && tone(1800 + rint(800), 0.06, 'square', 0.025, 0.8 + i * 0.07); },
    bonus() { [392, 523, 659, 784, 1046, 1318].forEach((f, i) => tone(f, 0.16, 'sawtooth', 0.05, i * 0.07)); },
    lose() { tone(330, 0.2, 'triangle', 0.07); tone(247, 0.3, 'triangle', 0.07, 0.15); }
  };
  const sfx = (n) => { try { SFX[n] && SFX[n](); } catch (e) { /* no audio */ } };

  // ---------------- effects ----------------
  let fxLayer;
  function layer() {
    if (!fxLayer) { fxLayer = document.createElement('div'); fxLayer.className = 'fx-layer'; document.body.appendChild(fxLayer); }
    return fxLayer;
  }
  function toast(msg, tone = 'info') {
    const box = $('#toasts'); if (!box) return;
    const t = document.createElement('div');
    t.className = 'toast ' + tone; t.textContent = msg; box.appendChild(t);
    setTimeout(() => t.classList.add('out'), 2600); setTimeout(() => t.remove(), 3100);
  }
  function coins(n = 14, fromEl) {
    if (reduced) return;
    const L = layer();
    const r = fromEl ? fromEl.getBoundingClientRect() : { left: innerWidth / 2, top: innerHeight / 2, width: 0, height: 0 };
    const target = $('#hud-bank')?.getBoundingClientRect() || { left: 20, top: 10, width: 0, height: 0 };
    for (let i = 0; i < Math.min(n, 40); i++) {
      const c = document.createElement('div'); c.className = 'fx-coin';
      const x0 = r.left + r.width / 2 + (rng() - 0.5) * 80, y0 = r.top + r.height / 2 + (rng() - 0.5) * 40;
      c.style.left = x0 + 'px'; c.style.top = y0 + 'px'; L.appendChild(c);
      const dx = target.left + target.width / 2 - x0, dy = target.top + target.height / 2 - y0;
      c.animate([
        { transform: 'translate(0,0) scale(.6)', opacity: 0 },
        { transform: `translate(${(rng() - 0.5) * 120}px, ${-60 - rng() * 80}px) scale(1)`, opacity: 1, offset: 0.35 },
        { transform: `translate(${dx}px, ${dy}px) scale(.5)`, opacity: 0.2 }
      ], { duration: 900 + rng() * 500, delay: i * 35, easing: 'cubic-bezier(.3,.6,.4,1)', fill: 'forwards' }).onfinish = () => c.remove();
    }
  }
  function confetti(n = 90) {
    if (reduced) return;
    const L = layer(); const cols = ['#e8c463', '#f6efe0', '#d6453d', '#4fc38a', '#5aa6e8', '#c86bd8'];
    for (let i = 0; i < n; i++) {
      const c = document.createElement('div'); c.className = 'fx-conf';
      c.style.background = cols[i % cols.length]; c.style.left = rng() * 100 + 'vw'; L.appendChild(c);
      c.animate([{ transform: `translateY(-20px) rotate(0)` }, { transform: `translate(${(rng() - 0.5) * 200}px, ${innerHeight + 40}px) rotate(${rng() * 900}deg)` }],
        { duration: 1800 + rng() * 1600, delay: rng() * 400, easing: 'cubic-bezier(.2,.5,.4,1)', fill: 'forwards' }).onfinish = () => c.remove();
    }
  }
  function countUp(el, from, to, ms = 900, fmt = money) {
    if (!el) return Promise.resolve();
    return new Promise((res) => {
      const t0 = performance.now();
      const step = (t) => {
        const k = Math.min(1, (t - t0) / ms); const e = 1 - Math.pow(1 - k, 3);
        el.textContent = fmt(from + (to - from) * e);
        if (k < 1) requestAnimationFrame(step); else res();
      };
      requestAnimationFrame(step);
    });
  }
  function bigWin(amount, label = 'Big win') {
    return new Promise((res) => {
      const o = document.createElement('div'); o.className = 'bigwin';
      o.innerHTML = `<div class="bw-inner"><div class="bw-label">${label}</div><div class="bw-amt">$0</div><div class="bw-hint">tap to continue</div></div>`;
      document.body.appendChild(o); sfx('bigwin'); confetti(120); coins(30);
      countUp($('.bw-amt', o), 0, amount, 1600);
      const done = () => { o.classList.add('out'); setTimeout(() => { o.remove(); res(); }, 300); };
      o.addEventListener('click', done); setTimeout(done, 3800);
    });
  }
  function shake(el) { el && el.animate([{ transform: 'translateX(0)' }, { transform: 'translateX(-6px)' }, { transform: 'translateX(6px)' }, { transform: 'translateX(-3px)' }, { transform: 'translateX(0)' }], { duration: 320 }); }
  function flash(el, color = 'rgba(255,220,120,.55)') { el && el.animate([{ boxShadow: `0 0 0 0 ${color}` }, { boxShadow: `0 0 0 14px rgba(0,0,0,0)` }], { duration: 700 }); }
  const fx = { coins, confetti, bigWin, countUp, shake, flash };

  // ---------------- cards ----------------
  const SUIT = { s: '♠', h: '♥', d: '♦', c: '♣' };
  const RANK = { 11: 'J', 12: 'Q', 13: 'K', 14: 'A', 10: '10' };
  const Cards = {
    SUIT,
    rankChar: (r) => RANK[r] || String(r),
    deck(n = 1) { const d = []; for (let k = 0; k < n; k++) for (const s of 'shdc') for (let r = 2; r <= 14; r++) d.push({ r, s }); return Cards.shuffle(d); },
    shuffle(a) { for (let i = a.length - 1; i > 0; i--) { const j = rint(i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; },
    label: (c) => (c.joker ? 'Joker' : Cards.rankChar(c.r) + SUIT[c.s]),
    // Returns a .card element. opts: { down, small, delay }
    el(c, opts = {}) {
      const e = document.createElement('div');
      e.className = 'card' + (opts.small ? ' sm' : '') + (opts.down ? ' down' : '');
      Cards.paint(e, c);
      if (!reduced) e.animate([{ transform: 'translate(40px,-60px) rotate(-14deg)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 320, delay: opts.delay || 0, easing: 'cubic-bezier(.2,.8,.3,1)', fill: 'backwards' });
      return e;
    },
    paint(e, c) {
      e.card = c;
      if (!c) { e.innerHTML = '<div class="back"></div>'; return e; }
      const red = c.s === 'h' || c.s === 'd';
      const rc = c.joker ? '★' : Cards.rankChar(c.r), sc = c.joker ? 'JOKER' : SUIT[c.s];
      e.innerHTML = `<div class="face ${red ? 'red' : ''}${c.joker ? ' joker' : ''}"><span class="ix">${rc}<i>${c.joker ? '' : sc}</i></span><span class="pip">${c.joker ? '★' : sc}</span><span class="ix bot">${rc}<i>${c.joker ? '' : sc}</i></span></div><div class="back"></div>`;
      e.setAttribute('aria-label', Cards.label(c));
      return e;
    },
    // Deal a card into a container with a slide-in. Returns the element.
    deal(container, c, opts = {}) { const e = Cards.el(c, opts); container.appendChild(e); sfx('card'); return e; },
    flip(e, c) { if (c) Cards.paint(e, c); e.classList.remove('down'); sfx('flip'); if (!reduced) e.animate([{ transform: 'rotateY(90deg)' }, { transform: 'rotateY(0)' }], { duration: 260 }); }
  };

  // ---------------- poker evaluation ----------------
  const HAND_NAMES = ['High card', 'Pair', 'Two pair', 'Three of a kind', 'Straight', 'Flush', 'Full house', 'Four of a kind', 'Straight flush', 'Royal flush', 'Five aces'];
  const Poker = {
    NAMES: HAND_NAMES,
    // 5 cards -> { rank 0..8 (8 straight flush, 9 royal), score (comparable number), name, ranks }
    eval5(cards) {
      const rs = cards.map((c) => c.r).sort((a, b) => b - a);
      const cnt = {}; rs.forEach((r) => (cnt[r] = (cnt[r] || 0) + 1));
      const groups = Object.entries(cnt).map(([r, n]) => [n, +r]).sort((a, b) => b[0] - a[0] || b[1] - a[1]);
      const flush = cards.every((c) => c.s === cards[0].s);
      let straight = 0;
      if (groups.length === 5) {
        if (rs[0] - rs[4] === 4) straight = rs[0];
        else if (rs[0] === 14 && rs[1] === 5) straight = 5;
      }
      let rank, kick;
      if (straight && flush) { rank = straight === 14 ? 9 : 8; kick = [straight]; }
      else if (groups[0][0] === 4) { rank = 7; kick = groups.map((g) => g[1]); }
      else if (groups[0][0] === 3 && groups[1][0] === 2) { rank = 6; kick = groups.map((g) => g[1]); }
      else if (flush) { rank = 5; kick = rs; }
      else if (straight) { rank = 4; kick = [straight]; }
      else if (groups[0][0] === 3) { rank = 3; kick = groups.map((g) => g[1]); }
      else if (groups[0][0] === 2 && groups[1][0] === 2) { rank = 2; kick = groups.map((g) => g[1]); }
      else if (groups[0][0] === 2) { rank = 1; kick = groups.map((g) => g[1]); }
      else { rank = 0; kick = rs; }
      const r8 = Math.min(rank, 8); // royal compares as straight flush to an ace
      let score = r8;
      for (let i = 0; i < 5; i++) score = score * 15 + (kick[i] || 0);
      return { rank, score, name: HAND_NAMES[rank], kick };
    },
    // Best k-card hand from n cards (default 5 of 7). Returns eval plus .cards
    best(cards, k = 5) {
      let best = null;
      const n = cards.length, idx = [];
      const rec = (start) => {
        if (idx.length === k) {
          const h = idx.map((i) => cards[i]); const e = Poker.eval5(h);
          if (!best || e.score > best.score) { best = e; best.cards = h; }
          return;
        }
        for (let i = start; i <= n - (k - idx.length); i++) { idx.push(i); rec(i + 1); idx.pop(); }
      };
      rec(0); return best;
    },
    // 3-card hand (Three Card Poker style): rank 0 high,1 pair,2 flush,3 straight,4 trips,5 straight flush
    eval3(cards) {
      const rs = cards.map((c) => c.r).sort((a, b) => b - a);
      const flush = cards.every((c) => c.s === cards[0].s);
      let st = 0;
      if (rs[0] !== rs[1] && rs[1] !== rs[2]) { if (rs[0] - rs[2] === 2) st = rs[0]; else if (rs[0] === 14 && rs[1] === 3 && rs[2] === 2) st = 3; }
      let rank, kick;
      if (rs[0] === rs[2]) { rank = 4; kick = [rs[0]]; }
      else if (st && flush) { rank = 5; kick = [st]; }
      else if (st) { rank = 3; kick = [st]; }
      else if (flush) { rank = 2; kick = rs; }
      else if (rs[0] === rs[1] || rs[1] === rs[2]) { const p = rs[1]; rank = 1; kick = [p, rs[0] === p ? rs[2] : rs[0]]; }
      else { rank = 0; kick = rs; }
      let score = rank; for (let i = 0; i < 3; i++) score = score * 15 + (kick[i] || 0);
      return { rank, score, name: ['High card', 'Pair', 'Flush', 'Straight', 'Three of a kind', 'Straight flush'][rank], kick };
    }
  };

  // ---------------- chips ----------------
  const CHIP_COL = { 0.25: '#8a8f99', 0.5: '#c7b6e8', 1: '#eeeae0', 2.5: '#e48fb4', 5: '#c8332b', 10: '#2f6fd1', 25: '#2d8a4e', 100: '#1c1c1f', 500: '#7b3fb0', 1000: '#e0b23c', 5000: '#c96a1e' };
  const chipLabel = (v) => (v >= 1000 ? v / 1000 + 'K' : v < 1 ? (v * 100) + '¢' : String(v));
  const Chips = {
    COLORS: CHIP_COL,
    // Picks denominations sensible for a table minimum.
    denomsFor(min) {
      if (min <= 1) return [1, 5, 25, 100];
      if (min <= 5) return [1, 5, 25, 100, 500];
      if (min <= 25) return [5, 25, 100, 500, 1000];
      return [25, 100, 500, 1000, 5000];
    },
    chipHTML(v, extra = '') { return `<span class="chip ${extra}" style="--cc:${CHIP_COL[v] || '#999'}"><b>${chipLabel(v)}</b></span>`; },
    // Breaks an amount into chips, largest first (max 8 drawn).
    breakdown(amount) {
      const ds = Object.keys(CHIP_COL).map(Number).sort((a, b) => b - a); const out = []; let a = r2(amount);
      for (const d of ds) while (a + 1e-9 >= d && out.length < 40) { out.push(d); a = r2(a - d); }
      return out;
    },
    stackHTML(amount) {
      if (!amount) return '';
      const cs = Chips.breakdown(amount).reverse().slice(-8);
      return `<span class="stack">${cs.map((v, i) => `<span class="chip" style="--cc:${CHIP_COL[v]};--i:${i}"><b>${chipLabel(v)}</b></span>`).join('')}<em>${money(amount)}</em></span>`;
    },
    // A chip rack. Returns { get value(), set(v) }
    rack(el, denoms, onChange) {
      let val = denoms[0];
      el.classList.add('rack');
      el.innerHTML = denoms.map((d) => `<button type="button" class="chip big" data-v="${d}" style="--cc:${CHIP_COL[d]}" aria-label="${money(d)} chip"><b>${chipLabel(d)}</b></button>`).join('');
      const paint = () => el.querySelectorAll('.chip').forEach((b) => b.classList.toggle('sel', +b.dataset.v === val));
      el.addEventListener('click', (e) => { const b = e.target.closest('.chip'); if (!b) return; val = +b.dataset.v; paint(); sfx('chip'); onChange && onChange(val); });
      paint();
      return { get value() { return val; }, set(v) { val = v; paint(); } };
    },
    // Turns an element into a bet spot. Click adds the rack's chip (bank permitting), right-click / long-press removes.
    // opts: { ctx, rack, max, canBet(), onChange(amount) } Returns { amount, set(a), clear(refund), el, lock(bool) }
    spot(el, opts) {
      const s = { amount: 0, locked: false, el };
      el.classList.add('spot');
      const holder = document.createElement('div'); holder.className = 'spot-chips'; el.appendChild(holder);
      const draw = () => { holder.innerHTML = Chips.stackHTML(s.amount); el.classList.toggle('has', s.amount > 0); };
      s.set = (a) => { s.amount = r2(a); draw(); opts.onChange && opts.onChange(s.amount); };
      s.clear = (refund) => { if (refund && s.amount) opts.ctx.pay(s.amount); s.set(0); };
      s.lock = (b) => { s.locked = b; el.classList.toggle('locked', b); };
      const add = () => {
        if (s.locked || (opts.canBet && !opts.canBet())) return;
        let v = opts.rack.value;
        if (opts.max && s.amount + v > opts.max) v = r2(opts.max - s.amount);
        if (v <= 0) { toast('Table max is ' + money(opts.max)); return; }
        if (!opts.ctx.bet(v)) return;
        sfx('chip'); s.set(s.amount + v);
        if (!reduced) holder.lastElementChild?.animate([{ transform: 'translateY(-14px)', opacity: 0.4 }, { transform: 'none', opacity: 1 }], { duration: 180 });
      };
      const remove = () => {
        if (s.locked || !s.amount || (opts.canBet && !opts.canBet())) return;
        const v = Math.min(opts.rack.value, s.amount); opts.ctx.pay(v); sfx('chip'); s.set(s.amount - v);
      };
      el.addEventListener('click', add);
      el.addEventListener('contextmenu', (e) => { e.preventDefault(); remove(); });
      let lp; el.addEventListener('touchstart', () => { lp = setTimeout(() => { lp = 'done'; remove(); }, 550); }, { passive: true });
      el.addEventListener('touchend', (e) => { if (lp === 'done') e.preventDefault(); clearTimeout(lp); lp = null; });
      draw();
      return s;
    }
  };

  // ---------------- run state ----------------
  const CHALLENGES = [
    { id: 'c50', start: 50, goal: 1000, name: 'Shoestring', note: 'Turn fifty into a thousand. Penny slots and $5 tables will be home.' },
    { id: 'c100', start: 100, goal: 2500, name: 'Weekend', note: 'Twenty-five times your money. Pick spots and press when hot.' },
    { id: 'c1000', start: 1000, goal: 10000, name: 'High roller', note: 'Ten times a real bankroll. The $25 tables and the high-limit room open up.' }
  ];
  const games = []; const byId = {};
  let run = store.get('run', null);
  let current = null; // { game, stake, inst, enteredWith }
  let ended = false;

  function save() { store.set('run', run); }
  function minBetAnywhere() {
    let m = Infinity;
    for (const g of games) for (const s of g.stakes) m = Math.min(m, s.min);
    return m;
  }
  function total() { return r2(run.bank + (run.atTable || 0)); }
  function renderHud() {
    if (!run) return;
    $('#hud-bank').textContent = money(run.bank);
    $('#hud-goal').textContent = money(run.goal);
    const t = total();
    const p = Math.max(0, Math.min(1, (t - 0) / run.goal));
    $('#hud-bar').style.width = (p * 100).toFixed(1) + '%';
    $('#hud-start').style.left = (run.start / run.goal * 100).toFixed(1) + '%';
    $('#hud-table').hidden = !run.atTable;
    $('#hud-table b').textContent = money(run.atTable || 0);
    const d = t - run.start;
    const ch = $('#hud-change'); ch.textContent = money(d, { sign: d > 0 }); ch.className = d > 0 ? 'up' : d < 0 ? 'down' : '';
  }
  function bankPulse(up) {
    const el = $('#hud-bank'); if (!el || reduced) return;
    el.animate([{ color: up ? '#7fe3a4' : '#ff8d7a', transform: 'scale(1.08)' }, { color: '', transform: 'none' }], { duration: 500 });
  }

  function ctxFor(game, stake) {
    return {
      stake, money, Cards, Poker, Chips, fx, sfx, toast, rng, rint, wait, reduced,
      bank: () => run.bank,
      bet(a) {
        a = r2(a);
        if (a <= 0) return true;
        if (a > run.bank + 1e-9) { toast('Not enough in your bank (' + money(run.bank) + ')', 'lose'); return false; }
        run.bank = r2(run.bank - a); run.wagered = r2((run.wagered || 0) + a); save(); renderHud(); return true;
      },
      pay(a) { a = r2(a); if (a <= 0) return; run.bank = r2(run.bank + a); run.peak = Math.max(run.peak || 0, total()); save(); renderHud(); bankPulse(true); },
      setAtTable(a) { run.atTable = r2(a); run.peak = Math.max(run.peak || 0, total()); save(); renderHud(); },
      settle() { run.rounds = (run.rounds || 0) + 1; save(); setTimeout(checkEnd, 450); }
    };
  }

  function checkEnd() {
    if (!run || ended) return;
    if (current && current.inst.busy && current.inst.busy()) return;
    const t = total();
    if (t >= run.goal) return finish(true);
    if (t < minBetAnywhere() - 1e-9 || t <= 0.004) return finish(false);
  }

  function finish(won, quit) {
    ended = true;
    if (current) { closeGame(true); }
    const t = total();
    run.done = { won, quit: !!quit, final: t, at: Date.now() };
    const hist = store.get('history', []); hist.unshift({ ch: run.name, start: run.start, goal: run.goal, final: t, won, at: Date.now(), rounds: run.rounds || 0 }); store.set('history', hist.slice(0, 20));
    save();
    showEnd();
  }

  function showEnd() {
    const o = $('#end'); const d = run.done;
    o.hidden = false;
    o.className = 'overlay end ' + (d.won ? 'won' : 'lost');
    $('#end-kicker').textContent = d.won ? 'Goal reached' : d.quit ? 'Cashed out' : 'Busted';
    $('#end-title').textContent = d.won ? `${money(run.start)} became ${money(d.final)}` : d.quit ? `You walked with ${money(d.final)}` : `The bank is empty`;
    const best = (run.sessions || []).slice().sort((a, b) => b.net - a.net)[0];
    $('#end-stats').innerHTML = [
      ['Started', money(run.start)], ['Goal', money(run.goal)], ['Finished', money(d.final)], ['Peak', money(run.peak || run.start)],
      ['Total wagered', money(run.wagered || 0)], ['Rounds played', (run.rounds || 0).toLocaleString()],
      ['Best stop', best ? `${best.name} ${money(best.net, { sign: best.net > 0 })}` : '—'], ['Games visited', String((run.sessions || []).length)]
    ].map(([k, v]) => `<div><small>${k}</small><b>${v}</b></div>`).join('');
    if (d.won) { confetti(160); sfx('bigwin'); } else if (!d.quit) sfx('lose');
  }

  // ---------------- screens ----------------
  function show(id) {
    for (const s of ['setup', 'floor', 'table']) $('#' + s).hidden = s !== id;
    document.body.dataset.screen = id;
    $('#hud').hidden = id === 'setup';
    window.scrollTo(0, 0);
  }

  function renderSetup() {
    $('#challenges').innerHTML = CHALLENGES.map((c) => `
      <button class="challenge" data-id="${c.id}" type="button">
        <span class="ch-name">${c.name}</span>
        <span class="ch-amt"><b>${money(c.start)}</b><i>to</i><b>${money(c.goal)}</b></span>
        <span class="ch-x">${c.goal / c.start}× the bank</span>
        <span class="ch-note">${c.note}</span>
      </button>`).join('');
    const hist = store.get('history', []);
    $('#past').innerHTML = hist.length ? '<h3>Past runs</h3>' + hist.slice(0, 6).map((h) => `<div class="past-row ${h.won ? 'w' : 'l'}"><span>${h.ch}</span><span>${money(h.start)} → ${money(h.final)}</span><span>${h.won ? 'Goal' : 'Bust'}</span></div>`).join('') : '';
  }

  function startRun(id) {
    const c = CHALLENGES.find((x) => x.id === id);
    run = { id: c.id, name: c.name, start: c.start, goal: c.goal, bank: c.start, peak: c.start, wagered: 0, rounds: 0, sessions: [], atTable: 0, began: Date.now() };
    ended = false; save(); audio(); sfx('bonus');
    $('#end').hidden = true;
    renderHud(); renderFloor(); show('floor');
  }

  const SECTIONS = [
    { id: 'tables', title: 'Table games', sub: 'Pick a table limit you can cover. Your whole bank walks with you.' },
    { id: 'poker', title: 'Poker room', sub: 'Cash games against the regulars. Buy in from your bank, cash out when you stand up.' },
    { id: 'slots', title: 'Slot floor', sub: 'Penny machines by the door, the high-limit room in the back.' },
    { id: 'pachinko', title: 'Pachinko parlor', sub: 'Buy a tray of balls from your bank, work the launch handle, and cash the tray back out when you leave.' },
    { id: 'mahjong', title: 'Mahjong parlor', sub: 'Four-handed tables against the regulars. Buy in for a stack; every hand settles in cash at the table rate.' }
  ];
  const TIER = { penny: 'Penny', mid: 'Mid-limit', high: 'High limit' };

  function tileHTML(g) {
    const minS = Math.min(...g.stakes.map((s) => s.min));
    const afford = total() >= minS;
    const visit = (run.sessions || []).filter((s) => s.id === g.id);
    const net = visit.reduce((a, s) => a + s.net, 0);
    const style = g.section === 'slots' || g.section === 'pachinko' ? `--m1:${g.marquee[0]};--m2:${g.marquee[1]}` : `--felt:${g.felt}`;
    return `<button type="button" class="tile ${g.section === 'slots' ? 'cab' : g.section === 'pachinko' ? 'pach' : g.section === 'poker' ? 'poker' : 'tbl'} ${afford ? '' : 'poor'}" data-id="${g.id}" style="${style}">
      <span class="tile-art"><span class="glyph">${g.glyph}</span>${g.section === 'slots' ? '<span class="reels"><i></i><i></i><i></i></span>' : g.section === 'pachinko' ? '<span class="pins"></span><span class="pball"></span>' : ''}</span>
      <span class="tile-body">
        <span class="tile-name">${g.name}</span>
        <span class="tile-blurb">${g.blurb}</span>
        <span class="tile-meta"><span>${g.tier ? TIER[g.tier] + ' · ' : g.vol ? g.vol.split(' · ')[0] + ' · ' : ''}from ${money(minS)}</span>${visit.length ? `<span class="${net >= 0 ? 'up' : 'down'}">${money(net, { sign: net > 0 })}</span>` : ''}</span>
      </span></button>`;
  }

  function renderFloor() {
    const host = $('#sections');
    host.innerHTML = SECTIONS.map((sec) => {
      let gs = games.filter((g) => g.section === sec.id);
      if (!gs.length) return '';
      if (sec.id === 'slots') {
        return `<section class="sec"><header><h2>${sec.title}</h2><p>${sec.sub}</p></header>` +
          ['penny', 'mid', 'high'].map((t) => {
            const tg = gs.filter((g) => g.tier === t); if (!tg.length) return '';
            return `<div class="bank-row"><h3>${TIER[t]}</h3><div class="grid">${tg.map(tileHTML).join('')}</div></div>`;
          }).join('') + '</section>';
      }
      return `<section class="sec"><header><h2>${sec.title}</h2><p>${sec.sub}</p></header><div class="grid">${gs.map(tileHTML).join('')}</div></section>`;
    }).join('');
    const ss = run.sessions || [];
    $('#log').innerHTML = ss.length ? ss.slice().reverse().slice(0, 12).map((s) => `<li><span>${s.name}<small>${s.stake}</small></span><b class="${s.net >= 0 ? 'up' : 'down'}">${money(s.net, { sign: s.net > 0 })}</b></li>`).join('') : '<li class="empty">No stops yet. Pick a game on the floor.</li>';
    renderHud();
  }

  function pickStake(g) {
    const o = $('#stakes'); o.hidden = false;
    $('#stakes-title').textContent = g.name;
    $('#stakes-blurb').textContent = g.blurb;
    const t = total();
    $('#stakes-list').innerHTML = g.stakes.map((s) => `<button type="button" class="stake" data-s="${s.id}" ${t < s.min ? 'disabled' : ''}><b>${s.label}</b>${s.note ? `<small>${s.note}</small>` : ''}${t < s.min ? '<small class="down">Bank too short</small>' : ''}</button>`).join('');
    $('#stakes-list').onclick = (e) => {
      const b = e.target.closest('.stake'); if (!b || b.disabled) return;
      o.hidden = true; openGame(g, g.stakes.find((s) => s.id === b.dataset.s));
    };
  }

  function openGame(g, stake) {
    show('table');
    $('#tbl-name').textContent = g.name;
    $('#tbl-stake').textContent = stake.label;
    $('#table').style.setProperty('--felt', g.felt || '#123');
    const root = $('#game-root'); root.innerHTML = ''; root.className = 'game-root g-' + g.id;
    const startTotal = total();
    const inst = g.mount(root, ctxFor(g, stake)) || {};
    current = { game: g, stake, inst, startTotal };
    sfx('whoosh');
  }

  function closeGame(force) {
    if (!current) return true;
    const { inst, game, stake, startTotal } = current;
    if (!force && inst.busy && inst.busy()) { toast('Finish the round in play before you leave.', 'info'); return false; }
    const refund = (inst.leave && inst.leave()) || 0;
    if (refund > 0) run.bank = r2(run.bank + refund);
    if (run.atTable) { run.bank = r2(run.bank + run.atTable); run.atTable = 0; }
    inst.destroy && inst.destroy();
    const net = r2(run.bank - startTotal);
    run.sessions = run.sessions || [];
    run.sessions.push({ id: game.id, name: game.name, stake: stake.label, net, at: Date.now() });
    current = null; save();
    return true;
  }

  function leaveTable() {
    if (!closeGame(false)) return;
    renderFloor(); show('floor'); sfx('whoosh');
    setTimeout(checkEnd, 200);
  }

  // ---------------- boot ----------------
  function boot() {
    renderSetup();
    $('#challenges').addEventListener('click', (e) => { const b = e.target.closest('.challenge'); if (b) startRun(b.dataset.id); });
    $('#sections').addEventListener('click', (e) => { const t = e.target.closest('.tile'); if (!t) return; const g = byId[t.dataset.id]; audio(); sfx('click'); pickStake(g); });
    $('#stakes-close').addEventListener('click', () => ($('#stakes').hidden = true));
    $('#stakes').addEventListener('click', (e) => { if (e.target.id === 'stakes') e.target.hidden = true; });
    $('#leave').addEventListener('click', leaveTable);
    $('#rules-btn').addEventListener('click', () => { if (!current) return; $('#rules-body').innerHTML = current.game.rules || ''; $('#rules-title').textContent = current.game.name; $('#rules').hidden = false; });
    $('#rules-close').addEventListener('click', () => ($('#rules').hidden = true));
    $('#rules').addEventListener('click', (e) => { if (e.target.id === 'rules') e.target.hidden = true; });
    $('#cashout').addEventListener('click', () => { $('#confirm').hidden = false; });
    $('#confirm-no').addEventListener('click', () => ($('#confirm').hidden = true));
    $('#confirm-yes').addEventListener('click', () => { $('#confirm').hidden = true; finish(false, true); });
    $('#end-new').addEventListener('click', () => { run = null; store.set('run', null); $('#end').hidden = true; renderSetup(); show('setup'); });
    const mb = $('#mute'); const paintMute = () => { mb.textContent = muted ? 'Sound off' : 'Sound on'; mb.setAttribute('aria-pressed', String(!muted)); };
    mb.addEventListener('click', () => { muted = !muted; store.set('muted', muted); paintMute(); audio(); sfx('click'); }); paintMute();
    const tb = $('#turbo'); const paintT = () => { tb.textContent = CW.turbo ? 'Fast deal' : 'Normal pace'; };
    tb.addEventListener('click', () => { CW.turbo = !CW.turbo; store.set('turbo', CW.turbo); paintT(); }); paintT();

    if (run && !run.done) {
      // Chips left at a poker table on reload go back to the bank.
      if (run.atTable) { run.bank = r2(run.bank + run.atTable); run.atTable = 0; save(); }
      renderFloor(); show('floor');
    } else if (run && run.done) { renderFloor(); show('floor'); showEnd(); }
    else show('setup');
  }

  const CW = window.CW = {
    turbo: store.get('turbo', false),
    register(g) { games.push(g); byId[g.id] = g; },
    boot, money, r2, wait, rng, rint, sfx, toast, fx, Cards, Poker, Chips, store, reduced
  };
})();
