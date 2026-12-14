// Casino World: Texas Hold'em cash table. 6-max, you plus five AI regulars (Beginner to Expert),
// No-Limit and Fixed-Limit, side pots, showdown mucking, optional 5% rake capped at $5 (no flop, no drop).
// The engine and AI below are DOM-free (money in integer cents) so node can self-play them.
(function () {
  'use strict';

  // ================= fast 7-card evaluator (cards as ints: (rank-2)*4 + suit) =================
  const SUITS = 'shdc';
  const P15 = [1, 15, 225, 3375, 50625, 759375];
  const NAMES = ['High card', 'Pair', 'Two pair', 'Three of a kind', 'Straight', 'Flush', 'Full house', 'Four of a kind', 'Straight flush', 'Royal flush'];
  const cnt = new Int8Array(15), sm = new Int32Array(4), sc = new Int8Array(4);
  const toInt = (c) => (c.r - 2) * 4 + SUITS.indexOf(c.s);
  const fromInt = (n) => ({ r: (n >> 2) + 2, s: SUITS[n & 3] });
  function stHigh(m) { if (m & 16384) m |= 2; for (let hi = 14; hi >= 5; hi--) if (((m >> (hi - 4)) & 31) === 31) return hi; return 0; }
  // Score matches core Poker.eval5 / best: category*15^5 + kickers in base 15.
  function evalInts(cs, n) {
    cnt.fill(0); sm.fill(0); sc.fill(0); let rm = 0;
    for (let i = 0; i < n; i++) { const c = cs[i], r = (c >> 2) + 2, s = c & 3; cnt[r]++; sm[s] |= 1 << r; sc[s]++; rm |= 1 << r; }
    let flushV = 0, sfH = 0; // with 8+ cards (Red River) a full house or quads can coexist with a flush
    for (let s = 0; s < 4; s++) if (sc[s] >= 5) {
      const m = sm[s]; sfH = Math.max(sfH, stHigh(m));
      let v = 5 * P15[5], k = 4; for (let r = 14; r >= 2 && k >= 0; r--) if ((m >> r) & 1) { v += r * P15[k]; k--; }
      flushV = Math.max(flushV, v);
    }
    if (sfH) return 8 * P15[5] + sfH * P15[4];
    let q = 0, t1 = 0, t2 = 0, p1 = 0, p2 = 0;
    for (let r = 14; r >= 2; r--) { const c = cnt[r]; if (c === 4) { if (!q) q = r; else if (!t1) t1 = r; } else if (c === 3) { if (!t1) t1 = r; else if (!t2) t2 = r; } else if (c === 2) { if (!p1) p1 = r; else if (!p2) p2 = r; } }
    if (q) { let k = 0; for (let r = 14; r >= 2; r--) if (r !== q && cnt[r]) { k = r; break; } return 7 * P15[5] + q * P15[4] + k * P15[3]; }
    if (t1 && (t2 || p1)) return 6 * P15[5] + t1 * P15[4] + Math.max(t2, p1) * P15[3];
    if (flushV) return flushV;
    const st = stHigh(rm); if (st) return 4 * P15[5] + st * P15[4];
    if (t1) { let v = 3 * P15[5] + t1 * P15[4], k = 3; for (let r = 14; r >= 2 && k >= 2; r--) if (cnt[r] === 1) { v += r * P15[k]; k--; } return v; }
    if (p2) { let k = 0; for (let r = 14; r >= 2; r--) if (cnt[r] && r !== p1 && r !== p2) { k = r; break; } return 2 * P15[5] + p1 * P15[4] + p2 * P15[3] + k * P15[2]; }
    if (p1) { let v = P15[5] + p1 * P15[4], k = 3; for (let r = 14; r >= 2 && k >= 1; r--) if (cnt[r] === 1) { v += r * P15[k]; k--; } return v; }
    let v = 0, k = 4; for (let r = 14; r >= 2 && k >= 0; r--) if (cnt[r]) { v += r * P15[k]; k--; }
    return v;
  }
  const catOf = (score) => Math.floor(score / P15[5]);
  const nameOf = (score) => { const c = catOf(score); return c === 8 && Math.floor(score / P15[4]) % 15 === 14 ? NAMES[9] : NAMES[c]; };
  // Fallback best-5-of-7 (the UI passes core Poker.best instead).
  function bestOf(cards) {
    const ints = cards.map(toInt); const n = cards.length; let best = null; const idx = [0, 0, 0, 0, 0], tmp = [0, 0, 0, 0, 0];
    const rec = (st, d) => {
      if (d === 5) { for (let i = 0; i < 5; i++) tmp[i] = ints[idx[i]]; const s = evalInts(tmp, 5); if (!best || s > best.score) best = { score: s, name: nameOf(s), cards: idx.map((i) => cards[i]) }; return; }
      for (let i = st; i <= n - (5 - d); i++) { idx[d] = i; rec(i + 1, d + 1); }
    };
    rec(0, 0); return best;
  }

  // ================= preflop hand ranking (169 classes by equity vs 1 and 3 random hands) =================
  const ORDER = 'AA KK QQ JJ TT 99 AKs AQs 88 AKo AJs AQo ATs KQs KJs 77 AJo KTs A9s A8s ATo KQo 66 QJs A7s K9s KJo QTs A9o A5s A6s KTo QJo A4s JTs 55 K8s A7o QTo A8o K7s Q9s K6s JTo J9s A3s A2s A6o K5s A5o K9o Q9o T9s Q8s K8o T8s A4o K4s J8s 44 A3o J9o Q7s T9o K2s K6o 98s J7s K3s Q8o Q4s Q6s A2o K7o Q5s 33 K5o J8o T7s J5s 97s 87s J6s T8o Q3s Q6o T6s K4o Q2s Q7o 96s 86s J3s K3o 22 Q5o J4s J7o 98o 76s T5s 95s K2o T7o Q4o J6o 97o 75s 65s 87o 85s Q3o T4s J2s T3s J5o T2s Q2o 54s T6o 96o J4o 64s 94s 74s 84s 76o 93s 86o J3o T5o 92s J2o 95o 53s 85o 73s 65o 63s T4o 43s T3o 83s 82s 75o 52s T2o 84o 94o 62s 54o 72s 74o 64o 42s 92o 93o 32s 53o 63o 83o 73o 82o 52o 43o 62o 72o 42o 32o'.split(' ');
  const RCH = '23456789TJQKA';
  const classKey = (a, b) => { const h = Math.max(a >> 2, b >> 2), l = Math.min(a >> 2, b >> 2); return h === l ? RCH[h] + RCH[l] : RCH[h] + RCH[l] + ((a & 3) === (b & 3) ? 's' : 'o'); };
  const PCT = new Float32Array(52 * 52); // top-x percentile of a starting hand (AA = 0.0045 ... 32o = 1)
  (function () {
    const cum = {}; let tot = 0;
    for (const k of ORDER) { tot += k.length === 2 ? 6 : k[2] === 's' ? 4 : 12; cum[k] = tot / 1326; }
    for (let a = 0; a < 52; a++) for (let b = 0; b < 52; b++) if (a !== b) PCT[a * 52 + b] = cum[classKey(a, b)];
  })();
  const pctOf = (a, b) => PCT[a * 52 + b];

  // ================= variants =================
  // holdem; omaha (4 cards, play exactly 2 + 3 board, pot-limit); double (Double Flop Hold'em: two boards,
  // each wins half the pot); redriver (Red River Hold'em: a red river adds another card and betting round,
  // repeating until a black card lands).
  const VARIANTS = {
    holdem: { name: "Texas Hold'em", hole: 2 },
    omaha: { name: 'Omaha', hole: 4 },
    double: { name: "Double Flop Hold'em", hole: 2, two: true },
    redriver: { name: "Red River Hold'em", hole: 2, red: true }
  };
  const O5 = new Array(5);
  function evalOmahaInts(h, b) {
    if (b.length < 3) return evalInts(h.concat(b), h.length + b.length);
    let best = -1;
    for (let a = 0; a < h.length; a++) for (let c = a + 1; c < h.length; c++) {
      O5[0] = h[a]; O5[1] = h[c];
      for (let x = 0; x < b.length; x++) for (let y = x + 1; y < b.length; y++) for (let z = y + 1; z < b.length; z++) {
        O5[2] = b[x]; O5[3] = b[y]; O5[4] = b[z]; const s = evalInts(O5, 5); if (s > best) best = s;
      }
    }
    return best;
  }
  const scoreInts = (h, b) => (h.length === 4 ? evalOmahaInts(h, b) : evalInts(h.concat(b), h.length + b.length));
  // Omaha starting-hand points: pairs, suits (double-suited best), connectedness, high cards
  function omahaPoints(h) {
    const r = h.map((c) => c >> 2).sort((a, b) => b - a); const rv = (x) => x + 2; let pts = 0;
    const cnt = {}; for (const x of r) cnt[x] = (cnt[x] || 0) + 1;
    for (const k in cnt) { const v = rv(+k), n = cnt[k]; if (n === 2) pts += v >= 10 ? v * 1.4 : v * 0.8; else if (n === 3) pts += v * 0.3 - 4; else if (n === 4) pts -= 10; }
    const bySuit = [[], [], [], []]; for (const c of h) bySuit[c & 3].push(c >> 2);
    for (const s of bySuit) { if (s.length === 2) pts += 3 + rv(Math.max(...s)) * 0.45; else if (s.length === 3) pts += 1 + rv(Math.max(...s)) * 0.2; }
    const u = [...new Set(r)]; const uu = u.indexOf(12) >= 0 ? u.concat([-1]) : u;
    for (let i = 0; i < uu.length; i++) for (let j = i + 1; j < uu.length; j++) { const g = Math.abs(uu[i] - uu[j]); if (g === 1) pts += 3.5; else if (g === 2) pts += 2.4; else if (g === 3) pts += 1.2; }
    if (u.length === 4 && u[0] - u[3] <= 4) pts += 4;
    for (const x of r) if (rv(x) >= 10) pts += (rv(x) - 8) * 0.55;
    return pts;
  }
  let OQ = null;
  function omahaPct(h) {
    if (!OQ) { OQ = []; let s = 0x1234567; const r = () => { s = (s * 1103515245 + 12345) >>> 0; return s / 4294967296; }; for (let k = 0; k < 12000; k++) { const x = []; while (x.length < 4) { const c = Math.floor(r() * 52); if (x.indexOf(c) < 0) x.push(c); } OQ.push(omahaPoints(x)); } OQ.sort((a, b) => b - a); }
    const v = omahaPoints(h); let lo = 0, hi = OQ.length; while (lo < hi) { const m = (lo + hi) >> 1; if (OQ[m] >= v) lo = m + 1; else hi = m; }
    return Math.max(1, lo) / OQ.length;
  }
  const holePct = (hole) => (hole.length === 4 ? omahaPct(hole) : pctOf(hole[0], hole[1]));
  const isRedInt = (c) => (c & 3) === 1 || (c & 3) === 2;

  // ================= Monte Carlo equity vs estimated ranges =================
  // opps: [{ pct (0..1 top-x range), agg (postflop bets/raises this hand), bluffy (0..1.5) }]
  const stamp = new Int32Array(52); let stampId = 1;
  const SB = new Array(7);
  function drawClass(o1, o2, board, boardCat) {
    // rough strength class of a hand on the current board: 3 strong, 2 medium, 1 draw, 0 air
    const n = board.length; const a = SB; a[0] = o1; a[1] = o2; for (let i = 0; i < n; i++) a[i + 2] = board[i];
    const s = evalInts(a, n + 2); const c = catOf(s);
    if (c >= 2 && c > boardCat) return 3;
    if (c === 1 && boardCat === 0) return 2;
    if (n < 5) {
      const s1 = o1 & 3, s2 = o2 & 3; let f1 = 1, f2 = 1; let m = (1 << ((o1 >> 2) + 2)) | (1 << ((o2 >> 2) + 2));
      for (let i = 0; i < n; i++) { const c2 = board[i]; if ((c2 & 3) === s1) f1++; if ((c2 & 3) === s2) f2++; m |= 1 << ((c2 >> 2) + 2); }
      if (f1 >= 4 || (s1 === s2 && f1 >= 4) || f2 >= 4) return 1;
      if (m & 16384) m |= 2;
      for (let lo = 1; lo <= 10; lo++) { const w = (m >> lo) & 31; let bits = 0; for (let k = 0; k < 5; k++) bits += (w >> k) & 1; if (bits >= 4) return 1; }
    }
    return 0;
  }
  function equitySync(hole, board, opps, iters, R) {
    R = R || Math.random;
    const dead = hole.concat(board); const deck = [];
    for (let c = 0; c < 52; c++) if (dead.indexOf(c) < 0) deck.push(c);
    const D = deck.length; const need = 5 - board.length;
    let boardCat = 0; if (board.length >= 3) boardCat = catOf(evalInts(board, board.length));
    const me = new Array(7), op = new Array(7), oh = [];
    let won = 0;
    for (let it = 0; it < iters; it++) {
      const id = ++stampId;
      oh.length = 0;
      for (let k = 0; k < opps.length; k++) {
        const o = opps[k]; let c1, c2, tries = 0;
        for (;;) {
          c1 = deck[(R() * D) | 0]; c2 = deck[(R() * D) | 0];
          if (c1 === c2 || stamp[c1] === id || stamp[c2] === id) continue;
          tries++;
          if (tries > 60) break;
          if (pctOf(c1, c2) > o.pct) continue;
          if (o.agg > 0 && board.length >= 3) {
            const cl = drawClass(c1, c2, board, boardCat);
            const acc = cl === 3 ? 1 : cl === 2 ? (o.agg === 1 ? 0.75 : 0.4) : cl === 1 ? (o.agg === 1 ? 0.65 : 0.35) : (o.agg === 1 ? 0.3 : 0.12) * (o.bluffy || 1);
            if (R() > acc) continue;
          }
          break;
        }
        stamp[c1] = id; stamp[c2] = id; oh.push(c1, c2);
      }
      for (let i = 0; i < board.length; i++) { me[i + 2] = board[i]; op[i + 2] = board[i]; }
      for (let i = 0; i < need; i++) { let c; do c = deck[(R() * D) | 0]; while (stamp[c] === id); stamp[c] = id; me[2 + board.length + i] = c; op[2 + board.length + i] = c; }
      me[0] = hole[0]; me[1] = hole[1];
      const ms = evalInts(me, 7); let best = -1, ties = 0;
      for (let k = 0; k < opps.length; k++) {
        op[0] = oh[2 * k]; op[1] = oh[2 * k + 1]; const s = evalInts(op, 7);
        if (s > best) { best = s; ties = 0; } else if (s === best) ties++;
      }
      if (ms > best) won += 1; else if (ms === best) won += 1 / (ties + 2);
    }
    return won / iters;
  }
  // Omaha / Double Flop / Red River: expected pot share by simulation.
  function equityVar(hole, board, opps, iters, R, V) {
    R = R || Math.random;
    const b2 = V.board2 || null, om = hole.length === 4;
    const dead = hole.concat(board, b2 || []); const deck = [];
    for (let c = 0; c < 52; c++) if (dead.indexOf(c) < 0) deck.push(c);
    const D = deck.length; let boardCat = 0; if (!om && board.length >= 3) boardCat = catOf(evalInts(board, board.length));
    let won = 0;
    for (let it = 0; it < iters; it++) {
      const id = ++stampId; const draw = () => { let c; do c = deck[(R() * D) | 0]; while (stamp[c] === id); stamp[c] = id; return c; };
      const oh = [];
      for (const o of opps) {
        let h = null;
        for (let tries = 0; tries < 40 && !h; tries++) {
          const t = []; for (let k = 0; k < (om ? 4 : 2); k++) { let c; do c = deck[(R() * D) | 0]; while (stamp[c] === id || t.indexOf(c) >= 0); t.push(c); }
          let ok = tries >= 39 || holePct(t) <= o.pct + (om ? 0.02 : 0);
          if (ok && !om && o.agg > 0 && board.length >= 3 && tries < 39) {
            const cl = drawClass(t[0], t[1], board, boardCat);
            const acc = cl === 3 ? 1 : cl === 2 ? (o.agg === 1 ? 0.75 : 0.4) : cl === 1 ? (o.agg === 1 ? 0.65 : 0.35) : (o.agg === 1 ? 0.3 : 0.12) * (o.bluffy || 1);
            if (R() > acc) ok = false;
          }
          if (ok) h = t;
        }
        for (const c of h) stamp[c] = id; oh.push(h);
      }
      const run = board.slice(); while (run.length < 5) run.push(draw());
      if (V.red) { let g = 0; while (isRedInt(run[run.length - 1]) && g++ < 12) run.push(draw()); }
      const share = (b) => { const ms = scoreInts(hole, b); let ties = 0; for (const h of oh) { const s = scoreInts(h, b); if (s > ms) return 0; if (s === ms) ties++; } return 1 / (ties + 1); };
      if (b2) { const r2 = b2.slice(); while (r2.length < 5) r2.push(draw()); won += 0.5 * share(run) + 0.5 * share(r2); }
      else won += share(run);
    }
    return won / iters;
  }
  // Runs in small batches and yields between them so the page never freezes.
  async function equity(hole, board, opps, iters, yieldFn, R, V) {
    const one = (n) => (V && (V.board2 || V.red || hole.length === 4) ? equityVar(hole, board, opps, n, R, V) : equitySync(hole, board, opps, n, R));
    if (!yieldFn) return one(iters);
    let tot = 0, done = 0; const step = hole.length === 4 ? 30 : 80;
    while (done < iters) { const n = Math.min(step, iters - done); tot += one(n) * n; done += n; await yieldFn(); }
    return tot / iters;
  }
  function myDrawsAny(hole, board, board2) {
    const res = { flush: false, oesd: false, any: false };
    for (const b of board2 ? [board, board2] : [board]) for (let a = 0; a < hole.length; a++) for (let c = a + 1; c < hole.length; c++) {
      const d = myDraws([hole[a], hole[c]], b); if (d.flush) res.flush = true; if (d.oesd) res.oesd = true;
    }
    res.any = res.flush || res.oesd; return res;
  }
  function myDraws(hole, board) {
    if (board.length < 3 || board.length >= 5) return { flush: false, oesd: false, any: false };
    const all = hole.concat(board); const fs = [0, 0, 0, 0]; all.forEach((c) => fs[c & 3]++);
    const flush = fs[hole[0] & 3] === 4 || fs[hole[1] & 3] === 4;
    let m = 0; all.forEach((c) => { m |= 1 << ((c >> 2) + 2); }); if (m & 16384) m |= 2;
    let oesd = false;
    for (let lo = 2; lo <= 10; lo++) if (((m >> lo) & 15) === 15 && !((m >> (lo + 4)) & 1) && !((m >> (lo - 1)) & 1)) oesd = true;
    return { flush, oesd, any: flush || oesd };
  }

  // ================= table engine (integer cents) =================
  const fmt = (c) => { const d = c / 100; return '$' + (c % 100 ? d.toFixed(2) : d.toLocaleString('en-US')); };
  const STREETS = ['Preflop', 'Flop', 'Turn', 'River', 'Showdown'];
  const streetName = (s) => (s >= 90 ? 'Showdown' : STREETS[s] || 'Red river card ' + (s - 3));
  const isRedC = (c) => c.s === 'h' || c.s === 'd';

  class Table {
    // cfg: { game:'nl'|'pl'|'fl', variant:'holdem'|'omaha'|'double'|'redriver', sb, bb (cents), rake (bool), rng(), best(cards7)->{score,name,cards} }
    constructor(cfg) {
      this.cfg = cfg; this.variant = VARIANTS[cfg.variant] ? cfg.variant : 'holdem'; this.V = VARIANTS[this.variant]; this.seats = [null, null, null, null, null, null];
      this.button = -1; this.hand = null; this.handNo = 0; this.stats = {}; this.rakeTotal = 0; this.ev = [];
      this.rng = cfg.rng || Math.random; this.best = cfg.best || bestOf;
    }
    get betUnit() { const h = this.hand; return this.cfg.game === 'fl' && h && h.street >= 2 ? this.cfg.bb * 2 : this.cfg.bb; }
    stat(id) { return this.stats[id] || (this.stats[id] = { hands: 0, vpip: 0, pfr: 0, br: 0, calls: 0, folds: 0 }); }
    live() { const out = []; for (let i = 0; i < 6; i++) { const p = this.seats[i]; if (p && p.stack > 0 && !p.sitOut) out.push(i); } return out; }
    nextIn(list, from) { for (let k = 1; k <= 6; k++) { const j = (from + k + 6) % 6; if (list.indexOf(j) >= 0) return j; } return -1; }
    log(s) { this.hand.log.push(s); }
    emit(e) { this.ev.push(e); }
    drain() { const e = this.ev; this.ev = []; return e; }
    shuffled() { const d = []; for (const s of SUITS) for (let r = 2; r <= 14; r++) d.push({ r, s }); for (let i = d.length - 1; i > 0; i--) { const j = Math.floor(this.rng() * (i + 1)); [d[i], d[j]] = [d[j], d[i]]; } return d; }

    startHand() {
      const live = this.live(); if (live.length < 2) return null;
      this.button = this.nextIn(live, this.button < 0 ? Math.floor(this.rng() * 6) : this.button);
      const hu = live.length === 2;
      const sbI = hu ? this.button : this.nextIn(live, this.button);
      const bbI = this.nextIn(live, sbI);
      const h = this.hand = { no: ++this.handNo, deck: this.shuffled(), board: [], board2: this.V.two ? [] : null, street: 0, ps: [], live, sbI, bbI, button: this.button,
        currentBet: 0, lastRaise: this.cfg.bb, raises: 0, toAct: -1, over: false, log: [], lastAggr: -1, pfAggr: -1, pfRaisers: 0, sawFlop: false, runout: false, result: null, start: {} };
      for (const i of live) {
        const p = this.seats[i];
        h.ps[i] = { cards: [], bet: 0, contrib: 0, folded: false, allIn: false, acted: false, mayRaise: true, vp: false, pr: false, agg: 0, shown: false, threeBet: false };
        h.start[i] = p.stack; this.stat(p.id).hands++;
      }
      this.log(`Hand #${h.no} · ${{ nl: 'No-Limit', pl: 'Pot-Limit', fl: 'Limit' }[this.cfg.game]} ${this.V.name} ${fmt(this.cfg.sb)}/${fmt(this.cfg.bb)} · Button: ${this.seats[this.button].name}`);
      const posts = [this.post(sbI, this.cfg.sb, 'SB'), this.post(bbI, this.cfg.bb, 'BB')];
      h.currentBet = this.cfg.bb; h.lastRaise = this.cfg.bb; h.raises = 1;
      this.emit({ t: 'blinds', posts, button: this.button });
      const order = []; let j = this.button;
      for (let k = 0; k < live.length; k++) { j = this.nextIn(live, j); order.push(j); }
      for (let r = 0; r < this.V.hole; r++) for (const i of order) h.ps[i].cards.push(h.deck.pop());
      this.emit({ t: 'deal', order });
      h.toAct = this.nextActor(bbI);
      if (h.toAct < 0) this.roundDone();
      return this.drain();
    }
    post(i, amt, kind) {
      const p = this.seats[i], ps = this.hand.ps[i]; const a = Math.min(amt, p.stack);
      p.stack -= a; ps.bet += a; ps.contrib += a; if (p.stack === 0) ps.allIn = true;
      this.log(`${p.name} posts ${kind} ${fmt(a)}${ps.allIn ? ' (all-in)' : ''}`);
      return { i, amt: a, kind };
    }
    inHand() { return this.hand.live.filter((i) => !this.hand.ps[i].folded); }
    nextActor(from) {
      const h = this.hand;
      for (let k = 1; k <= 6; k++) { const j = (from + k) % 6; const ps = h.ps[j]; if (ps && !ps.folded && !ps.allIn && (!ps.acted || ps.bet < h.currentBet)) return j; }
      return -1;
    }
    potTotal() { const h = this.hand; let t = 0; for (const i of h.live) t += h.ps[i].contrib; return t; }
    collected() { const h = this.hand; let t = 0; for (const i of h.live) t += h.ps[i].contrib - h.ps[i].bet; return t; }
    legal(i) {
      const h = this.hand, ps = h.ps[i], p = this.seats[i], fl = this.cfg.game === 'fl';
      const toCall = Math.min(h.currentBet - ps.bet, p.stack);
      const maxAll = ps.bet + p.stack;
      const others = h.live.filter((j) => j !== i && !h.ps[j].folded && !h.ps[j].allIn).length;
      let minTo, maxTo;
      if (fl) { minTo = maxTo = Math.min(h.currentBet + this.betUnit, maxAll); }
      else {
        maxTo = maxAll;
        if (this.cfg.game === 'pl') maxTo = Math.min(maxAll, Math.max(h.currentBet + this.potTotal() + toCall, this.cfg.bb)); // pot-size raise
        minTo = Math.min(h.currentBet === 0 ? this.cfg.bb : h.currentBet + h.lastRaise, maxTo);
      }
      const canRaise = ps.mayRaise && p.stack > toCall && others > 0 && (!fl || h.raises < 4);
      return { toCall, canCheck: toCall === 0, canRaise, minTo, maxTo, isBet: h.currentBet === 0, stack: p.stack, bet: ps.bet, currentBet: h.currentBet, pot: this.potTotal(), fl };
    }
    act(i, a) {
      const h = this.hand; if (!h || h.over || i !== h.toAct) throw new Error('not your turn');
      const ps = h.ps[i], p = this.seats[i], L = this.legal(i), st = this.stat(p.id);
      let type = a.type;
      if (type === 'fold' && L.toCall === 0) type = 'check';
      if (type === 'check' && L.toCall > 0) type = 'call';
      if (type === 'raise' && !L.canRaise) type = L.toCall > 0 ? 'call' : 'check';
      let to = 0;
      if (type === 'raise') { to = L.fl ? L.minTo : Math.max(L.minTo, Math.min(L.maxTo, Math.round(a.to || 0))); if (to <= h.currentBet) type = 'call'; }
      let label = '', add = 0;
      if (type === 'fold') { ps.folded = true; label = 'Fold'; this.log(`${p.name} folds`); if (h.street === 0) st.folds++; }
      else if (type === 'check') { label = 'Check'; this.log(`${p.name} checks`); }
      else if (type === 'call') {
        add = L.toCall; p.stack -= add; ps.bet += add; ps.contrib += add; if (p.stack === 0) ps.allIn = true;
        label = (ps.allIn ? 'All-in ' : 'Call ') + fmt(ps.bet);
        this.log(`${p.name} calls ${fmt(add)}${ps.allIn ? ' and is all-in' : ''}`);
        if (h.street === 0) { if (!ps.vp) { ps.vp = true; st.vpip++; } } else st.calls++;
      } else {
        add = to - ps.bet; p.stack -= add; ps.bet = to; ps.contrib += add; if (p.stack === 0) ps.allIn = true;
        const size = to - h.currentBet; const wasBet = h.currentBet === 0;
        const full = L.fl ? size >= this.betUnit : size >= h.lastRaise;
        if (full) {
          if (!L.fl) h.lastRaise = size;
          h.raises++;
          for (const j of h.live) if (j !== i && !h.ps[j].folded && !h.ps[j].allIn) { h.ps[j].acted = false; h.ps[j].mayRaise = true; }
        } else {
          for (const j of h.live) if (j !== i && !h.ps[j].folded && !h.ps[j].allIn && h.ps[j].acted) { h.ps[j].acted = false; h.ps[j].mayRaise = false; }
        }
        h.currentBet = to; h.lastAggr = i; ps.agg += h.street > 0 ? 1 : 0;
        label = (ps.allIn ? 'All-in ' : wasBet ? 'Bet ' : 'Raise ') + fmt(to);
        this.log(`${p.name} ${wasBet ? 'bets' : 'raises to'} ${fmt(to)}${ps.allIn ? ' (all-in)' : ''}`);
        if (h.street === 0) { if (!ps.vp) { ps.vp = true; st.vpip++; } if (!ps.pr) { ps.pr = true; st.pfr++; } h.pfAggr = i; if (h.raises >= 3) ps.threeBet = true; h.pfRaisers++; } else st.br++;
      }
      ps.acted = true;
      this.emit({ t: 'act', i, type, to: ps.bet, add, allIn: ps.allIn, label });
      this.advance(i);
      return this.drain();
    }
    advance(from) {
      const h = this.hand; const ih = this.inHand();
      if (ih.length === 1) { this.returnUncalled(); this.collect(); this.awardSole(ih[0]); return; }
      const nx = this.nextActor(from);
      if (nx >= 0) { h.toAct = nx; return; }
      this.roundDone();
    }
    returnUncalled() {
      const h = this.hand; let mx = -1, mi = -1, second = 0;
      for (const i of h.live) { const c = h.ps[i].contrib; if (c > mx) { second = Math.max(second, mx); mx = c; mi = i; } else second = Math.max(second, c); }
      const ex = mx - second;
      if (ex > 0 && mi >= 0) {
        const ps = h.ps[mi]; const back = Math.min(ex, ps.bet);
        if (back > 0) { ps.bet -= back; ps.contrib -= back; this.seats[mi].stack += back; if (this.seats[mi].stack > 0) ps.allIn = false; this.log(`Uncalled ${fmt(back)} returned to ${this.seats[mi].name}`); this.emit({ t: 'return', i: mi, amt: back }); }
      }
    }
    collect() { const h = this.hand; let any = false; for (const i of h.live) { if (h.ps[i].bet) any = true; h.ps[i].bet = 0; } this.emit({ t: 'collect', any, pot: this.potTotal() }); }
    roundDone() {
      const h = this.hand;
      this.returnUncalled(); this.collect();
      const ih = this.inHand(); const canAct = ih.filter((i) => !h.ps[i].allIn).length;
      if (h.street >= 3 && !this.moreRiver()) return this.showdown();
      if (canAct <= 1) { h.runout = true; while (h.street < 3 || this.moreRiver()) this.dealStreet(); return this.showdown(); }
      this.dealStreet();
      h.currentBet = 0; h.lastRaise = this.cfg.bb; h.raises = 0; h.lastAggr = -1;
      for (const i of h.live) { h.ps[i].acted = false; h.ps[i].mayRaise = true; }
      h.toAct = this.nextActor(h.button);
      if (h.toAct < 0) this.roundDone();
    }
    // Red River: a red last card (after the river) brings one more card and betting round
    moreRiver() { const h = this.hand; return this.V.red && h.board.length >= 5 && isRedC(h.board[h.board.length - 1]) && h.deck.length >= 2; }
    dealStreet() {
      const h = this.hand; h.street++; h.deck.pop(); // burn
      const n = h.street === 1 ? 3 : 1; const cards = [], cards2 = [];
      for (let k = 0; k < n; k++) { const c = h.deck.pop(); h.board.push(c); cards.push(c); }
      if (h.board2) { h.deck.pop(); for (let k = 0; k < n; k++) { const c = h.deck.pop(); h.board2.push(c); cards2.push(c); } }
      h.sawFlop = true;
      const red = this.V.red && h.street >= 3 && isRedC(cards[0]);
      this.log(`${streetName(h.street)}: ${h.board.map(lbl).join(' ')}${h.board2 ? '  |  ' + h.board2.map(lbl).join(' ') : ''}${red ? ' (red: one more card)' : ''}  (pot ${fmt(this.potTotal())})`);
      this.emit({ t: 'board', street: h.street, cards, cards2, red });
    }
    // best hand of a player on a board, as {score, name, cards}
    bestOn(hole, board) {
      if (hole.length === 4) {
        let best = null;
        for (let a = 0; a < 4; a++) for (let b = a + 1; b < 4; b++) for (let x = 0; x < board.length; x++) for (let y = x + 1; y < board.length; y++) for (let z = y + 1; z < board.length; z++) {
          const e = this.best([hole[a], hole[b], board[x], board[y], board[z]]); if (!best || e.score > best.score) best = e;
        }
        return best;
      }
      return this.best(hole.concat(board));
    }
    pots() {
      const h = this.hand; const ih = this.inHand();
      const levels = [...new Set(ih.map((i) => h.ps[i].contrib).filter((c) => c > 0))].sort((a, b) => a - b);
      const pots = []; let prev = 0, sum = 0;
      for (const L of levels) {
        let amt = 0; for (const i of h.live) { const c = h.ps[i].contrib; amt += Math.min(c, L) - Math.min(c, prev); }
        pots.push({ amount: amt, elig: ih.filter((i) => h.ps[i].contrib >= L) }); sum += amt; prev = L;
      }
      const total = this.potTotal(); if (pots.length && total > sum) pots[pots.length - 1].amount += total - sum;
      if (!pots.length) pots.push({ amount: total, elig: ih });
      return pots;
    }
    takeRake(pots) {
      if (!this.cfg.rake || !this.hand.sawFlop) return 0;
      const total = pots.reduce((a, p) => a + p.amount, 0);
      let rake = Math.min(500, Math.floor(total * 0.05)); const r = rake;
      for (const p of pots) { const t = Math.min(p.amount, rake); p.amount -= t; rake -= t; if (!rake) break; }
      if (r) { this.rakeTotal += r; this.log(`Rake ${fmt(r)}`); }
      return r;
    }
    awardSole(w) {
      const h = this.hand; const pots = [{ amount: this.potTotal(), elig: [w] }];
      const rake = this.takeRake(pots);
      const amt = pots[0].amount; this.seats[w].stack += amt;
      this.log(`${this.seats[w].name} wins ${fmt(amt)} (no showdown)`);
      this.finish({ pots: [{ amount: amt, winners: [{ i: w, amt }], name: '', side: false }], rake, showdown: false, reveals: [] });
    }
    showdown() {
      const h = this.hand; h.street = 99; const ih = this.inHand();
      const pots = this.pots(); const rake = this.takeRake(pots);
      const two = !!h.board2;
      const ev = {}, ev2 = {}; for (const i of ih) { ev[i] = this.bestOn(h.ps[i].cards, h.board); if (two) ev2[i] = this.bestOn(h.ps[i].cards, h.board2); }
      // show order: last aggressor on the river, else first left of the button
      let first = h.lastAggr >= 0 && ih.indexOf(h.lastAggr) >= 0 ? h.lastAggr : this.nextIn(ih, h.button);
      const order = [first]; let j = first; for (let k = 1; k < ih.length; k++) { j = this.nextIn(ih, j); order.push(j); }
      const bestShown = pots.map(() => -1), bestShown2 = pots.map(() => -1); const reveals = [];
      for (const i of order) {
        let show = h.runout;
        pots.forEach((p, k) => { if (p.elig.indexOf(i) >= 0 && (ev[i].score >= bestShown[k] || (two && ev2[i].score >= bestShown2[k]))) show = true; });
        if (show) pots.forEach((p, k) => { if (p.elig.indexOf(i) >= 0) { bestShown[k] = Math.max(bestShown[k], ev[i].score); if (two) bestShown2[k] = Math.max(bestShown2[k], ev2[i].score); } });
        h.ps[i].shown = show;
        const name = two ? `${ev[i].name} / ${ev2[i].name}` : ev[i].name;
        reveals.push({ i, show, cards: h.ps[i].cards, name, best: ev[i].cards });
        this.log(show ? `${this.seats[i].name} shows ${h.ps[i].cards.map(lbl).join(' ')} (${name})` : `${this.seats[i].name} mucks`);
      }
      const out = [];
      const award = (amount, elig, E, label, side) => {
        if (!amount) return;
        let top = -1; for (const i of elig) top = Math.max(top, E[i].score);
        const ws = []; let jj = h.button; for (let n = 0; n < 6; n++) { jj = (jj + 1) % 6; if (elig.indexOf(jj) >= 0 && E[jj].score === top) ws.push(jj); }
        const share = Math.floor(amount / ws.length); let rem = amount - share * ws.length;
        const winners = ws.map((i) => { const a = share + (rem > 0 ? 1 : 0); if (rem > 0) rem--; this.seats[i].stack += a; return { i, amt: a }; });
        winners.forEach((w) => this.log(`${this.seats[w.i].name} ${ws.length > 1 ? 'splits' : 'wins'} ${label} ${fmt(w.amt)} with ${E[w.i].name}`));
        out.push({ amount, winners, name: E[ws[0]].name, best: E[ws[0]].cards, side, label });
      };
      pots.forEach((p, k) => {
        const label = pots.length > 1 ? (k === 0 ? 'main pot' : `side pot ${k}`) : 'the pot';
        if (two) {
          const a1 = Math.ceil(p.amount / 2 / 1) , a2 = p.amount - a1;
          award(a1, p.elig, ev, (pots.length > 1 ? label + ', ' : '') + 'board 1', k > 0);
          award(a2, p.elig, ev2, (pots.length > 1 ? label + ', ' : '') + 'board 2', k > 0);
        } else award(p.amount, p.elig, ev, label, k > 0);
      });
      this.finish({ pots: out, rake, showdown: true, reveals });
    }
    finish(res) {
      const h = this.hand; h.over = true; h.toAct = -1; h.result = res;
      res.net = {}; for (const i of h.live) res.net[i] = this.seats[i].stack - h.start[i];
      this.emit({ t: 'reveal', reveals: res.reveals, runout: h.runout });
      this.emit({ t: 'win', res });
    }
  }
  const lbl = (c) => (c.r === 10 ? 'T' : c.r > 10 ? 'JQKA'[c.r - 11] : String(c.r)) + { s: '♠', h: '♥', d: '♦', c: '♣' }[c.s];

  // ================= AI players =================
  const LEVELS = ['Beginner', 'Intermediate', 'Advanced', 'Expert'];
  const FIRST = ['Ava', 'Marco', 'Lena', 'Dex', 'Priya', 'Hank', 'Mei', 'Otis', 'Rosa', 'Jules', 'Nadia', 'Vic', 'Tomás', 'Ingrid', 'Kofi', 'Sully', 'Bea', 'Rafe', 'Yuki', 'Gus', 'Imani', 'Lou', 'Carmen', 'Eli', 'Fern', 'Boris', 'Talia', 'Wes', 'Odette', 'Ray', 'Zara', 'Nico', 'Delia', 'Moss', 'Kit', 'Sami', 'Petra', 'Arlo', 'Gwen', 'Duke'];
  const COLORS = ['#c0533a', '#3a7bc0', '#7a4bb3', '#2f8f6a', '#b8862b', '#b33f6e', '#4a8fa3', '#8a6a3c', '#5b6fd6', '#a24a2c', '#3d8c3d', '#9c3fa8'];
  let aiSeq = 0;
  function makeAI(level, R, taken) {
    R = R || Math.random; taken = taken || [];
    let name; do name = FIRST[Math.floor(R() * FIRST.length)]; while (taken.indexOf(name) >= 0 && taken.length < FIRST.length);
    const base = [[0.55, 0.45], [0.35, 0.35], [0.3, 0.35], [0.25, 0.4]][level];
    const loose = Math.min(1, base[0] + R() * base[1]);
    const aggr = level === 0 ? 0.1 + R() * 0.4 : Math.min(1, base[0] + 0.1 * level + R() * base[1]);
    const style = (loose > 0.55 ? 'Loose' : 'Tight') + '-' + (aggr > 0.55 ? 'aggressive' : 'passive');
    return { id: 'ai' + (++aiSeq), name, color: COLORS[Math.floor(R() * COLORS.length)], prof: { level, loose, aggr, style } };
  }
  const SKEW = [[0.4, 0.3, 0.2, 0.1], [0.2, 0.3, 0.3, 0.2], [0.1, 0.2, 0.35, 0.35]];
  function pickLevel(stakeTier, R) { const w = SKEW[Math.max(0, Math.min(2, stakeTier))]; let x = (R || Math.random)(); for (let i = 0; i < 4; i++) { x -= w[i]; if (x < 0) return i; } return 3; }
  function aiBuyIn(level, buy, R) {
    R = R || Math.random; const { min, max } = buy;
    const f = level >= 2 ? (R() < 0.7 ? 1 : 0.6 + R() * 0.4) : 0.3 + R() * 0.7;
    return Math.max(min, Math.round((min + (max - min) * f) / 100) * 100);
  }

  const POS6 = { 6: ['BTN', 'SB', 'BB', 'UTG', 'HJ', 'CO'], 5: ['BTN', 'SB', 'BB', 'HJ', 'CO'], 4: ['BTN', 'SB', 'BB', 'CO'], 3: ['BTN', 'SB', 'BB'], 2: ['BTN', 'BB'] };
  function posOf(T, i) { const h = T.hand; const n = h.live.length; let j = h.button, k = 0; while (j !== i && k < 7) { j = T.nextIn(h.live, j); k++; } return POS6[n][k] || 'CO'; }
  const OPEN = { UTG: 0.15, HJ: 0.19, CO: 0.27, BTN: 0.45, SB: 0.36, BB: 0.2 };

  function estPct(T, j, kind) {
    const st = T.stat(T.seats[j].id);
    if (kind === 'pfr') return Math.max(0.05, Math.min(0.4, (st.pfr + 0.16 * 6) / (st.hands + 6)));
    return Math.max(0.12, Math.min(0.85, (st.vpip + 0.3 * 6) / (st.hands + 6)));
  }
  function bluffiness(T, j) { const st = T.stat(T.seats[j].id); const af = (st.br + 2) / (st.calls + 2); return Math.max(0.6, Math.min(1.8, af / 1.2)); }

  // Returns { type, to } for seat i. env: { yieldFn, R, itersScale }
  async function decide(T, i, env = {}) {
    const R = env.R || Math.random; const h = T.hand; const p = T.seats[i], ps = h.ps[i], L = T.legal(i);
    const { level, loose, aggr } = p.prof; const bb = T.cfg.bb; const fl = L.fl;
    const hole = ps.cards.map(toInt); const board = h.board.map(toInt); const board2 = h.board2 ? h.board2.map(toInt) : null;
    const VV = { board2, red: !!T.V.red }; const om = hole.length === 4;
    const pot = L.pot; const toCall = L.toCall;
    const allIn = { type: 'raise', to: L.maxTo };
    const raiseTo = (to) => {
      if (!L.canRaise) return toCall ? { type: 'call' } : { type: 'check' };
      to = Math.max(L.minTo, Math.min(L.maxTo, Math.round(to / 100) * 100 || L.minTo));
      if (!fl && to >= 0.8 * L.maxTo) to = L.maxTo;
      return { type: 'raise', to };
    };
    const pass = () => (toCall ? { type: 'fold' } : { type: 'check' });
    const call = () => (toCall ? { type: 'call' } : { type: 'check' });
    const opps = T.inHand().filter((j) => j !== i);
    const effStack = Math.min(p.stack + ps.bet, Math.max(...opps.map((j) => T.seats[j].stack + h.ps[j].bet)));
    const noise = (R() - 0.5) * 0.06 * (4 - level);

    if (h.street === 0) {
      let q = om ? omahaPct(hole) * 0.8 : pctOf(hole[0], hole[1]);
      const pos = posOf(T, i);
      const hasAce = !om && ((hole[0] >> 2) === 12 || (hole[1] >> 2) === 12);
      if (level === 0 && hasAce) q = Math.min(q, 0.1 + R() * 0.08); // any ace looks gorgeous
      if (level === 0 && !om && (hole[0] & 3) === (hole[1] & 3)) q *= 0.75;
      q = Math.max(0, q + noise * 0.5);
      const lm = 0.65 + loose * 0.8, am = 0.55 + aggr;
      const sBB = effStack / bb;
      // short stack: push or fold
      if (level >= 1 && !fl && sBB <= 14) {
        const pushP = (0.12 + 0.2 * (1 - sBB / 14)) * lm * (h.raises >= 2 ? 0.45 : 1);
        if (q <= pushP) return allIn;
        return toCall === 0 ? { type: 'check' } : (toCall <= bb / 2 && q < 0.5 ? call() : pass());
      }
      const callers = h.live.filter((j) => j !== i && h.ps[j].vp && !h.ps[j].pr && !h.ps[j].folded).length;
      if (h.raises <= 1) { // unopened (maybe limped)
        if (level === 0) {
          if (q <= 0.06 * am) return raiseTo(bb * (3 + Math.floor(R() * 3)));
          if (q <= 0.5 * lm) return call();
          return pass();
        }
        const openP = (OPEN[pos] || 0.2) * lm * (callers ? 0.65 : 1);
        if (q <= openP) return raiseTo(bb * ((pos === 'BTN' || pos === 'CO') && level >= 2 ? 2.5 : 3) + callers * bb);
        if (pos === 'BB' || toCall === 0) return { type: 'check' };
        if (pos === 'SB' && callers > 0 && q <= 0.4 * lm) return call();
        if (level === 1 && callers > 0 && q <= 0.3 * lm) return call();
        return pass();
      }
      // facing a raise
      const raiser = h.pfAggr >= 0 ? h.pfAggr : h.lastAggr;
      const width = raiser >= 0 ? estPct(T, raiser, 'pfr') : 0.18;
      const wAdj = level >= 2 ? Math.max(0.6, Math.min(1.8, width / 0.18)) : 1;
      const sizeBB = h.currentBet / bb;
      const odds = toCall / (pot + toCall);
      const cheap = toCall <= 0.08 * (p.stack + ps.bet);
      if (h.raises === 2) {
        let threeP = (level === 0 ? 0.03 : 0.045 * am) * wAdj;
        let callP = level === 0 ? 0.45 * lm : (pos === 'BB' ? 0.3 : pos === 'BTN' || pos === 'CO' ? 0.16 : 0.11) * lm * wAdj;
        if (level >= 1 && sizeBB > 4.5) callP *= 0.7; if (level >= 1 && sizeBB > 8) { callP *= 0.6; threeP *= 0.7; }
        if (level === 0 && sizeBB > 10) callP *= 0.6;
        if (q <= threeP) return raiseTo(h.currentBet * (pos === 'SB' || pos === 'BB' ? 4 : 3) + callers * h.currentBet);
        if (level >= 2 && !om && q > 0.12 && q < 0.32 && R() < 0.22 * aggr && (hole[0] & 3) === (hole[1] & 3)) return raiseTo(h.currentBet * 3.2); // light 3-bet
        if (q <= callP || (cheap && q <= callP * 1.6 && odds < 0.25)) return call();
        return pass();
      }
      if (h.raises === 3) {
        const fourP = 0.022 * am * (level >= 2 ? wAdj : 1);
        const callP = level === 0 ? 0.18 : 0.07 * lm * (level >= 2 ? wAdj : 1);
        if (q <= fourP) return h.currentBet * 2.3 > 0.4 * (p.stack + ps.bet) ? allIn : raiseTo(h.currentBet * 2.3);
        if (q <= callP && (toCall < 0.35 * p.stack || q <= 0.04)) return call();
        return pass();
      }
      if (q <= 0.018) return fl ? raiseTo(0) : allIn;
      if (q <= (level === 0 ? 0.06 : 0.032)) return call();
      return pass();
    }

    // ----- postflop -----
    const iters = Math.round([90, 150, 250, 360][level] * (env.itersScale || 1) * (om ? 0.5 : T.V.two || T.V.red ? 0.8 : 1));
    const ranges = opps.map((j) => {
      const o = h.ps[j];
      if (level === 0) return { pct: 1, agg: 0 };
      if (level === 1) return { pct: o.pr ? 0.25 : 0.55, agg: 0 };
      let pct = o.threeBet ? 0.07 : o.pr ? estPct(T, j, 'pfr') : estPct(T, j, 'vpip');
      if (!o.vp) pct = 1; // big blind checked in
      return { pct, agg: Math.min(2, o.agg), bluffy: bluffiness(T, j) };
    });
    let eq = await equity(hole, board, ranges, Math.max(30, iters), env.yieldFn, R, VV);
    eq = Math.max(0, Math.min(1, eq + noise * 0.5));
    const dr = om || board2 ? myDrawsAny(hole, board, board2) : myDraws(hole, board);
    const n = opps.length; const river = h.street >= 3 && !(T.V.red && isRedC(h.board[h.board.length - 1]));
    const potNow = pot; // includes bets on table
    const sizeFrac = (f) => (L.isBet ? f * potNow : L.currentBet + f * (potNow + toCall));
    const ord = []; { const ih = T.inHand(); let j = h.button; for (let k = 0; k < ih.length; k++) { j = T.nextIn(ih, j); ord.push(j); } }
    const ip = ord[ord.length - 1] === i;
    const hero = opps.find((j) => T.seats[j].human);
    let station = 0, maniac = 0;
    if (hero !== undefined && level >= 2) {
      const st = T.stat(T.seats[hero].id);
      if (st.hands >= 8) { const vp = st.vpip / st.hands; const af = (st.br + 1) / (st.calls + 1); station = vp > 0.42 && af < 1.2 ? 1 : 0; maniac = af > 2.5 ? 1 : 0; }
    }

    if (level === 0) {
      if (toCall === 0) {
        if (eq > 0.68) return raiseTo(sizeFrac(0.4 + R() * 0.6));
        if (eq > 0.52 && R() < 0.4) return raiseTo(sizeFrac(0.35));
        if (R() < 0.04) return raiseTo(sizeFrac(0.5));
        return { type: 'check' };
      }
      if (eq > 0.82 && R() < 0.45 * (0.5 + aggr)) return raiseTo(L.currentBet * 2.2);
      const big = toCall > 0.6 * p.stack;
      if (big && eq < 0.45 && !dr.any) return R() < 0.25 ? call() : pass();
      if (eq > 0.22 || dr.any || catOf(scoreInts(hole, board)) >= 1) return call();
      return R() < 0.3 ? call() : pass();
    }

    const multi = Math.max(0, n - 1) * 0.06;
    const valueT = (level === 1 ? 0.64 : 0.6) + multi - station * 0.05 - (river ? 0.03 : 0);
    if (toCall === 0) {
      if (eq > valueT) {
        const f = level === 1 ? 0.6 : river ? (eq > 0.85 ? 0.8 + R() * 0.45 : 0.55 + R() * 0.2) : eq > 0.8 ? 0.6 + R() * 0.25 : 0.4 + R() * 0.25;
        return raiseTo(sizeFrac(f));
      }
      // continuation bet by the preflop raiser
      if (h.street === 1 && h.pfAggr === i && n <= 2 && R() < (level === 1 ? 0.65 : 0.55 + 0.2 * aggr) * (station ? 0.5 : 1)) return raiseTo(sizeFrac(level === 1 ? 0.55 : 0.33 + R() * 0.3));
      if (!river && dr.any && eq > 0.28 && R() < (level === 1 ? 0.3 : 0.55 * aggr)) return raiseTo(sizeFrac(0.55 + R() * 0.2));
      if (level >= 2 && n === 1 && eq < 0.25) {
        const bf = (river ? 0.3 : 0.16) * (0.5 + aggr) * (station ? 0.3 : 1) * (ip ? 1.2 : 0.8);
        if (R() < bf) return raiseTo(sizeFrac(river ? 0.66 + R() * 0.2 : 0.5));
      }
      return { type: 'check' };
    }
    // facing a bet
    const odds = toCall / (potNow + toCall);
    const before = potNow - L.currentBet + ps.bet; // pot before this street's betting roughly
    if (level === 1) {
      const pressure = toCall > 0.75 * Math.max(before, bb);
      if (eq > 0.8 && R() < 0.6) return raiseTo(sizeFrac(0.8));
      if (pressure && eq < 0.55) return pass();
      if (eq > odds + 0.05 || (dr.any && !river && odds < 0.3)) return call();
      return pass();
    }
    let need = odds + 0.02;
    if (dr.any && !river) need -= 0.06; // implied odds
    need -= maniac * 0.06; need += station * 0.02;
    const raiseT = (river ? 0.86 : 0.78) + multi;
    if (eq > raiseT && R() < 0.55 + 0.4 * aggr) return raiseTo(sizeFrac(0.7 + R() * 0.3));
    if (!river && dr.any && n === 1 && eq > 0.3 && R() < 0.18 * aggr && toCall < 0.25 * p.stack) return raiseTo(sizeFrac(0.75));
    if (eq >= need) return call();
    return pass();
  }

  // Seat churn: busted players leave or rebuy, regulars drift in and out.
  function churn(T, opt) {
    const R = opt.R || Math.random; const notes = []; let bought = 0;
    const names = T.seats.filter(Boolean).map((p) => p.name);
    for (let i = 0; i < 6; i++) {
      const p = T.seats[i]; if (!p || p.human) continue;
      if (p.stack === 0) {
        if (R() < 0.35) { const b = aiBuyIn(p.prof.level, opt.buy, R); p.stack = b; bought += b; notes.push(`${p.name} reloads for ${fmt(b)}`); }
        else { T.seats[i] = null; notes.push(`${p.name} busts out and leaves`); }
      } else if (R() < 0.025) { T.seats[i] = null; opt.cashOut && opt.cashOut(p.stack); notes.push(`${p.name} racks up ${fmt(p.stack)} and leaves`); }
      else if (p.stack < opt.buy.max * 0.45 && R() < (p.prof.level >= 2 ? 0.5 : 0.15)) { const add = Math.max(0, Math.min(opt.buy.max - p.stack, aiBuyIn(p.prof.level, opt.buy, R))); if (add) { p.stack += add; bought += add; notes.push(`${p.name} tops up ${fmt(add)}`); } }
    }
    const ai = () => T.seats.filter((p) => p && !p.human).length;
    for (let i = 0; i < 6; i++) {
      if (T.seats[i]) continue;
      if (ai() < 3 || R() < 0.4) {
        const p = makeAI(pickLevel(opt.tier, R), R, T.seats.filter(Boolean).map((x) => x.name).concat(names));
        p.stack = aiBuyIn(p.prof.level, opt.buy, R); bought += p.stack; T.seats[i] = p; notes.push(`${p.name} (${LEVELS[p.prof.level]}) sits down with ${fmt(p.stack)}`);
      }
    }
    return { notes, bought };
  }

  const ENGINE = { VARIANTS, evalOmahaInts, omahaPct, equityVar, Table, decide, churn, makeAI, aiBuyIn, pickLevel, evalInts, bestOf, equitySync, toInt, fromInt, nameOf, pctOf, LEVELS, fmt };
  if (typeof module === 'object' && module.exports) module.exports = ENGINE;
  if (typeof window === 'undefined' || !window.CW || typeof document === 'undefined') return;

  // ================= UI =================
  const CW = window.CW;
  const STAKES = [
    { id: 'nl1', game: 'nl', sb: 1, bb: 2, tier: 0 }, { id: 'nl2', game: 'nl', sb: 2, bb: 5, tier: 1 }, { id: 'nl5', game: 'nl', sb: 5, bb: 10, tier: 2 },
    { id: 'fl2', game: 'fl', sb: 1, bb: 2, tier: 0 }, { id: 'fl5', game: 'fl', sb: 2, bb: 5, tier: 1 }, { id: 'fl10', game: 'fl', sb: 5, bb: 10, tier: 2 }
  ].map((s) => {
    const nl = s.game === 'nl';
    const min = nl ? s.bb * 20 : s.bb * 2 * 10, max = nl ? s.bb * 100 : s.bb * 2 * 50;
    const blinds = nl ? `$${s.sb}/$${s.bb}` : `$${s.bb}/$${s.bb * 2}`;
    return Object.assign(s, { min, max, label: `${nl ? 'No-Limit' : 'Limit'} ${blinds} · buy-in $${min}–$${max.toLocaleString()}`, note: nl ? `Blinds $${s.sb}/$${s.bb}. Min-raise rules, side pots.` : `Blinds $${s.sb}/$${s.bb}. Fixed bets, 4-bet cap per street.` });
  });

  const mkStake = (s) => {
    const fl = s.game === 'fl';
    const min = fl ? s.bb * 2 * 10 : s.bb * 20, max = fl ? s.bb * 2 * 50 : s.bb * 100;
    const blinds = fl ? `$${s.bb}/$${s.bb * 2}` : `$${s.sb}/$${s.bb}`;
    const gname = { nl: 'No-Limit', pl: 'Pot-Limit', fl: 'Limit' }[s.game];
    return Object.assign(s, { min, max, label: `${gname} ${blinds} · buy-in $${min}–$${max.toLocaleString()}`, note: fl ? `Blinds $${s.sb}/$${s.bb}. Fixed bets, 4-bet cap per street.` : s.game === 'pl' ? `Blinds $${s.sb}/$${s.bb}. Bets and raises up to the size of the pot.` : `Blinds $${s.sb}/$${s.bb}. Min-raise rules, side pots.` });
  };
  const STAKES_PLO = [{ id: 'pl1', game: 'pl', sb: 1, bb: 2, tier: 0 }, { id: 'pl2', game: 'pl', sb: 2, bb: 5, tier: 1 }, { id: 'pl5', game: 'pl', sb: 5, bb: 10, tier: 2 }].map(mkStake);
  const STAKES_HE2 = () => [{ id: 'nl1', game: 'nl', sb: 1, bb: 2, tier: 0 }, { id: 'nl2', game: 'nl', sb: 2, bb: 5, tier: 1 }, { id: 'nl5', game: 'nl', sb: 5, bb: 10, tier: 2 }, { id: 'fl2', game: 'fl', sb: 1, bb: 2, tier: 0 }].map(mkStake);

  const CSS = `
.g-holdem { display: grid; gap: 12px; }
.g-holdem .hx-wrap { position: relative; }
.g-holdem .hx-table { position: relative; width: 100%; max-width: 980px; margin: 0 auto; aspect-ratio: 2 / 1.08; }
.g-holdem .hx-oval { position: absolute; inset: 9% 7% 10%; border-radius: 50%; background: radial-gradient(ellipse 75% 65% at 50% 40%, color-mix(in srgb, var(--felt) 78%, white 22%), var(--felt) 55%, color-mix(in srgb, var(--felt) 55%, black 45%)); border: 14px solid #3d2616; box-shadow: inset 0 0 0 2px #6d4a2a, inset 0 10px 50px rgba(0,0,0,.5), 0 0 0 3px #1c1009, 0 24px 60px rgba(0,0,0,.55); }
.g-holdem .hx-oval::after { content: ""; position: absolute; inset: 7%; border-radius: 50%; border: 1.5px solid rgba(255,240,200,.16); }
.g-holdem .hx-inscr { position: absolute; left: 50%; top: 62%; transform: translateX(-50%); text-align: center; font-family: var(--f-display); color: rgba(255,246,222,.32); letter-spacing: .14em; text-transform: uppercase; font-size: clamp(.6rem, 1.6vw, .9rem); white-space: nowrap; pointer-events: none; }
.g-holdem .hx-center { position: absolute; left: 50%; top: 50%; transform: translate(-50%, -50%); display: grid; justify-items: center; gap: 6px; z-index: 2; }
.g-holdem .hx-pot { font-family: var(--f-mono); color: var(--ivory); font-size: .9rem; background: rgba(0,0,0,.45); padding: 2px 10px; border-radius: 999px; min-height: 1.5em; white-space: nowrap; }
.g-holdem .hx-pot small { color: var(--muted); margin-left: 6px; }
.g-holdem .hx-board { display: flex; gap: 5px; --cw: clamp(36px, 6.4vw, 60px); min-height: calc(var(--cw) * 1.4); perspective: 800px; }
.g-holdem .hx-slot { width: var(--cw); height: calc(var(--cw) * 1.4); border-radius: 7px; border: 1.5px dashed rgba(255,246,222,.16); flex: none; position: relative; }
.g-holdem .hx-slot .card { position: absolute; inset: 0; }
.g-holdem .hx-board.two { flex-direction: column; align-items: center; gap: 4px; --cw: clamp(30px, 5vw, 48px); min-height: 0; }
.g-holdem .hx-board.many { --cw: clamp(28px, 4.4vw, 46px); flex-wrap: wrap; justify-content: center; max-width: min(92vw, 560px); }
.g-holdem .hx-table.two .hx-banner { top: 79%; }
.g-holdem .hx-brow { display: flex; gap: 5px; align-items: center; }
.g-holdem .hx-brow > b { font-family: var(--f-mono); font-size: .62rem; color: rgba(255,246,222,.5); width: 1.2em; text-align: center; }
.g-holdem .hx-slot .card.redriv { box-shadow: 0 0 0 2px #e0564a, 0 4px 10px rgba(0,0,0,.4); }
.g-holdem .hx-cards.four .card + .card { margin-left: calc(var(--cw) * -.45); }
.g-holdem .s0 .hx-cards.four .card + .card { margin-left: calc(var(--cw) * -.22); }
.g-holdem .s0 .hx-cards.four { --cw: clamp(40px, 6.6vw, 56px); }
.g-holdem .hx-potchips { height: 30px; display: grid; place-items: center; }
.g-holdem .hx-seat { position: absolute; left: var(--x); top: var(--y); transform: translate(-50%, -50%); width: clamp(84px, 15vw, 132px); display: grid; justify-items: center; gap: 2px; z-index: 3; transition: opacity .3s; }
.g-holdem .hx-seat.s0 { --x: 50%; --y: 90%; width: clamp(120px, 26vw, 200px); }
.g-holdem .hx-seat.s1 { --x: 10%; --y: 70%; } .g-holdem .hx-seat.s2 { --x: 13%; --y: 20%; } .g-holdem .hx-seat.s3 { --x: 50%; --y: 8%; }
.g-holdem .hx-seat.s4 { --x: 87%; --y: 20%; } .g-holdem .hx-seat.s5 { --x: 90%; --y: 70%; }
.g-holdem .hx-plate { position: relative; display: grid; grid-template-columns: auto 1fr; align-items: center; gap: 6px; width: 100%; background: linear-gradient(180deg, rgba(31,22,38,.96), rgba(18,10,22,.96)); border: 1px solid var(--line); border-radius: 12px; padding: 4px 8px 4px 4px; box-shadow: 0 6px 16px rgba(0,0,0,.45); }
.g-holdem .hx-av { width: 34px; height: 34px; border-radius: 50%; display: grid; place-items: center; font-family: var(--f-display); color: #fff; font-size: .95rem; background: radial-gradient(circle at 35% 30%, color-mix(in srgb, var(--ac) 60%, white 40%), var(--ac) 60%, color-mix(in srgb, var(--ac) 60%, black 40%)); box-shadow: inset 0 0 0 2px rgba(255,255,255,.2); position: relative; }
.g-holdem .hx-av i { position: absolute; right: -4px; bottom: -3px; font-style: normal; font-family: var(--f-mono); font-size: .56rem; background: var(--lv); color: #111; border-radius: 4px; padding: 0 3px; line-height: 1.3; font-weight: 600; }
.g-holdem .hx-who { min-width: 0; line-height: 1.15; }
.g-holdem .hx-nm { font-size: .8rem; color: var(--ivory); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; display: block; }
.g-holdem .hx-stk { font-family: var(--f-mono); font-size: .8rem; color: var(--gold); display: block; }
.g-holdem .hx-cards { display: flex; gap: 2px; justify-content: center; --cw: clamp(26px, 4vw, 40px); min-height: calc(var(--cw) * 1.4); margin-bottom: -10px; perspective: 600px; }
.g-holdem .s0 .hx-cards { --cw: clamp(46px, 8vw, 66px); gap: 5px; margin-bottom: -6px; }
.g-holdem .hx-seat.folded .hx-plate { opacity: .45; }
.g-holdem .hx-seat.empty .hx-plate { opacity: .35; border-style: dashed; }
.g-holdem .hx-seat.turn .hx-plate { border-color: var(--gold); animation: hxglow 1.1s ease-in-out infinite alternate; }
@keyframes hxglow { from { box-shadow: 0 0 0 1px var(--gold), 0 0 8px rgba(227,189,98,.35); } to { box-shadow: 0 0 0 2px var(--gold), 0 0 24px rgba(227,189,98,.85); } }
.g-holdem .hx-seat.turn .hx-plate::after { content: ""; position: absolute; left: 8px; right: 8px; bottom: -1px; height: 3px; border-radius: 2px; background: var(--gold); transform-origin: left; animation: hxtimer var(--tt, 1.2s) linear forwards; }
.g-holdem .hx-seat.s0.turn .hx-plate::after { animation: none; }
@keyframes hxtimer { from { transform: scaleX(1); } to { transform: scaleX(0); } }
.g-holdem .hx-seat.won .hx-plate { border-color: var(--good); box-shadow: 0 0 0 2px var(--good), 0 0 26px rgba(103,214,154,.6); }
.g-holdem .hx-lab { position: absolute; top: -10px; left: 50%; transform: translateX(-50%); z-index: 4; font-size: .7rem; font-weight: 700; letter-spacing: .04em; white-space: nowrap; padding: 1px 8px; border-radius: 999px; background: #efe6cf; color: #2a1a05; box-shadow: 0 2px 6px rgba(0,0,0,.5); pointer-events: none; }
.g-holdem .hx-lab.fold { background: #5a4a5e; color: #e7dcea; } .g-holdem .hx-lab.raise { background: var(--gold); } .g-holdem .hx-lab.allin { background: #d6453d; color: #fff; } .g-holdem .hx-lab.win { background: var(--good); color: #062; }
.g-holdem .hx-lab:empty { display: none; }
.g-holdem .hx-bet { position: absolute; left: var(--x); top: var(--y); transform: translate(-50%, -50%); z-index: 2; pointer-events: none; min-width: 30px; min-height: 30px; display: grid; place-items: center; }
.g-holdem .hx-bet.b0 { --x: 50%; --y: 71%; } .g-holdem .hx-bet.b1 { --x: 24%; --y: 62%; } .g-holdem .hx-bet.b2 { --x: 26%; --y: 36%; }
.g-holdem .hx-bet.b3 { --x: 50%; --y: 27%; } .g-holdem .hx-bet.b4 { --x: 74%; --y: 36%; } .g-holdem .hx-bet.b5 { --x: 76%; --y: 62%; }
.g-holdem .hx-bet .stack em { top: 20px; }
.g-holdem .hx-dbtn { position: absolute; z-index: 3; width: 22px; height: 22px; border-radius: 50%; background: radial-gradient(circle at 35% 30%, #fff, #ddd 60%, #aaa); color: #222; font: 700 .7rem var(--f-body); display: grid; place-items: center; box-shadow: 0 2px 4px rgba(0,0,0,.6); transform: translate(-50%, -50%); transition: left .6s cubic-bezier(.3,.7,.3,1), top .6s cubic-bezier(.3,.7,.3,1); }
.g-holdem .hx-banner { position: absolute; left: 50%; top: 66%; transform: translate(-50%, -50%); z-index: 6; background: rgba(12,6,14,.88); border: 1px solid var(--gold); color: var(--ivory); padding: 6px 14px; border-radius: 10px; text-align: center; font-family: var(--f-display); font-size: clamp(.85rem, 2vw, 1.1rem); max-width: 80%; box-shadow: 0 10px 30px rgba(0,0,0,.6); pointer-events: none; }
.g-holdem .hx-banner small { display: block; font-family: var(--f-body); color: var(--muted); font-size: .75rem; }
.g-holdem .hx-fly { position: absolute; z-index: 7; pointer-events: none; transform: translate(-50%, -50%); }
.g-holdem .hx-panel { display: grid; gap: 10px; background: var(--panel); border: 1px solid var(--line); border-radius: 14px; padding: 12px; max-width: 980px; width: 100%; margin: 0 auto; }
.g-holdem .hx-row { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; justify-content: center; }
.g-holdem .hx-acts .btn { min-width: 112px; font-size: 1rem; }
.g-holdem .btn.hx-fold { border-color: #7a3a33; }
.g-holdem .hx-size { display: grid; grid-template-columns: auto 1fr auto; gap: 10px; align-items: center; width: 100%; }
.g-holdem .hx-size input[type=range] { width: 100%; accent-color: var(--gold); }
.g-holdem .hx-amt { font-family: var(--f-mono); color: var(--gold); font-size: 1.05rem; min-width: 70px; text-align: right; }
.g-holdem .hx-info { text-align: center; color: var(--muted); font-size: .84rem; }
.g-holdem .hx-info b { color: var(--ivory); font-family: var(--f-mono); font-weight: 600; }
.g-holdem .hx-buy h3 { font-size: 1.3rem; text-align: center; }
.g-holdem .hx-toggles { display: flex; flex-wrap: wrap; gap: 14px; justify-content: center; color: var(--muted); font-size: .84rem; }
.g-holdem .hx-toggles label { display: inline-flex; gap: 6px; align-items: center; cursor: pointer; }
.g-holdem .hx-lower { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 12px; max-width: 980px; margin: 0 auto; width: 100%; }
.g-holdem .hx-hist { max-height: 300px; overflow: auto; font-size: .8rem; }
.g-holdem .hx-hist h4, .g-holdem .hx-sess h4 { margin: 0 0 6px; font-family: var(--f-display); font-weight: 400; color: var(--ivory); font-size: 1.05rem; }
.g-holdem .hx-hist details { border-bottom: 1px dashed var(--line); padding: 4px 0; }
.g-holdem .hx-hist summary { cursor: pointer; display: flex; justify-content: space-between; gap: 8px; color: var(--text); }
.g-holdem .hx-hist summary b { font-family: var(--f-mono); font-weight: 600; }
.g-holdem .hx-hist ol { margin: 4px 0 0; padding-left: 18px; color: var(--muted); font-family: var(--f-mono); font-size: .72rem; }
.g-holdem .hx-sess dl { display: grid; grid-template-columns: auto 1fr; gap: 3px 12px; margin: 0; font-size: .84rem; }
.g-holdem .hx-sess dt { color: var(--muted); } .g-holdem .hx-sess dd { margin: 0; font-family: var(--f-mono); color: var(--ivory); text-align: right; }
.g-holdem .hx-notes { margin-top: 8px; font-size: .76rem; color: var(--muted); display: grid; gap: 2px; }
.g-holdem .hx-msg { min-height: 1.5em; }
@media (max-width: 640px) {
  .g-holdem .hx-table { aspect-ratio: 1 / 1.12; }
  .g-holdem .hx-oval { inset: 10% 9% 12%; border-width: 9px; }
  .g-holdem .hx-inscr { top: 32%; font-size: .55rem; }
  .g-holdem .hx-bet.b3 { --y: 23%; }
  .g-holdem .hx-board { --cw: clamp(32px, 9.4vw, 40px); gap: 3px; }
  .g-holdem .hx-board.two { --cw: clamp(26px, 7.6vw, 34px); }
  .g-holdem .hx-board.many { --cw: clamp(24px, 7vw, 32px); }
  .g-holdem .s0 .hx-cards.four { --cw: 40px; }
  .g-holdem .hx-seat { width: 86px; }
  .g-holdem .hx-seat.s0 { --y: 89%; width: 150px; }
  .g-holdem .hx-seat.s1 { --x: 13%; --y: 69%; } .g-holdem .hx-seat.s2 { --x: 13%; --y: 27%; } .g-holdem .hx-seat.s3 { --x: 50%; --y: 8%; }
  .g-holdem .hx-seat.s4 { --x: 87%; --y: 27%; } .g-holdem .hx-seat.s5 { --x: 87%; --y: 69%; }
  .g-holdem .hx-bet.b0 { --y: 70%; } .g-holdem .hx-bet.b1 { --x: 27%; --y: 60%; } .g-holdem .hx-bet.b2 { --x: 27%; --y: 38%; }
  .g-holdem .hx-bet.b4 { --x: 73%; --y: 38%; } .g-holdem .hx-bet.b5 { --x: 73%; --y: 60%; }
  .g-holdem .hx-cards { --cw: 26px; }
  .g-holdem .s0 .hx-cards { --cw: 48px; }
  .g-holdem .hx-av { width: 28px; height: 28px; font-size: .8rem; }
  .g-holdem .hx-nm, .g-holdem .hx-stk { font-size: .72rem; }
  .g-holdem .hx-plate { padding: 3px 5px 3px 3px; gap: 4px; }
  .g-holdem .hx-lower { grid-template-columns: minmax(0, 1fr); }
  .g-holdem .hx-acts .btn { min-width: 0; flex: 1 1 30%; padding: 10px 6px; }
  .g-holdem .hx-presets .btn { flex: 1 1 20%; padding: 6px 4px; }
  .g-holdem .hx-pot { font-size: .78rem; }
}`;

  const LVCOL = ['#9bd88f', '#8fc3e8', '#e8c78f', '#ef8d84'];
  const rules = `<p>Texas Hold'em cash game at a six-handed table: you against five AI regulars. Buy in from your bank; your stack counts toward the goal and goes back to the bank when you stand up (between hands, or after you fold).</p>
<h4>How a hand plays</h4><ul><li>The two players left of the dealer button post the small and big blind. Heads-up, the button posts the small blind and acts first before the flop.</li><li>Everyone gets two cards. Betting rounds: preflop, flop (3 board cards), turn (1), river (1).</li><li>On your turn: fold, check or call, or bet / raise. Best five-card hand from your two cards and the five on the board wins. Ties split the pot to the cent; the odd cent goes to the first winner left of the button.</li></ul>
<h4>No-Limit</h4><ul><li>Bet any amount from one big blind up to your whole stack. A raise must be at least the size of the last bet or raise. An all-in for less than a full raise does not reopen betting for players who already acted.</li><li>Buy-in 20 to 100 big blinds. Presets: half pot, three-quarter pot, pot, all-in.</li></ul>
<h4>Limit</h4><ul><li>Bets and raises are fixed: the small bet before the flop and on the flop, double on the turn and river. Four bets per street at most (bet, raise, re-raise, cap).</li><li>Buy-in 10 to 50 big bets.</li></ul>
<h4>All-ins and showdown</h4><ul><li>A player all-in can only win what they matched from each opponent; the rest forms side pots.</li><li>At showdown the last aggressor shows first; others show only if they can win, otherwise they muck. When players are all-in, every hand is tabled.</li><li>Rake (optional, on by default): 5% of each pot that sees a flop, capped at $5. No flop, no drop.</li></ul>
<h4>The regulars</h4><p>Badges show skill: <b>B</b> beginner (calls too much, chases draws, loves any ace), <b>I</b> intermediate (sensible ranges, c-bets, folds to pressure), <b>A</b> advanced and <b>E</b> expert (position-aware ranges, pot odds and simulated equity against your likely range, balanced bluffs, and they watch how you play). Higher stakes draw tougher tables.</p>`;

  const VRULES = {
    omaha: `<p>Omaha cash game, six-handed, pot-limit. Same table, blinds and betting rounds as Hold'em, with these changes:</p><ul><li>Everyone gets <b>four</b> hole cards.</li><li>Your hand must use <b>exactly two</b> of your hole cards and <b>exactly three</b> board cards. Four hearts in your hand and one on board is not a flush; a board with four spades still needs two spades from you.</li><li>Pot-limit: the biggest bet is the pot; the biggest raise is to the size of the pot after your call. Presets: half pot, three-quarter pot, pot.</li><li>Good starts are pairs and connected cards that share suits, best double-suited, like A-A-K-Q or J-T-9-8.</li></ul>`,
    double: `<p>Double Flop Hold'em: Hold'em with two boards. Six-handed cash game, No-Limit or Limit.</p><ul><li>Two cards each, as in Hold'em. The dealer deals two flops, two turns and two rivers, one set on each board, with the usual betting round after each street.</li><li>You make a separate best hand on each board from your two cards and that board only; cards are never mixed between boards.</li><li>Each board wins half of every pot (the odd cent goes to board 1). Win both and you scoop; win one and you chop.</li></ul>`,
    redriver: `<p>Red River Hold'em, six-handed cash game, No-Limit or Limit. It plays exactly like Hold'em until the river.</p><ul><li>If the river is black (spade or club), it is the last card and you go to showdown after the betting.</li><li>If the river is red (heart or diamond), the dealer burns and deals one more board card after the river betting, followed by another betting round. This repeats until a black card lands.</li><li>Your best five comes from your two cards and any of the board cards. Draws get extra chances, so big pairs are worth a little less.</li><li>Limit: every card after the turn uses the big bet.</li></ul>`
  };
  const holdemRules = rules;
  const GAMES = [
    { id: 'holdem', variant: 'holdem', name: "Texas Hold'em", felt: '#1e4a3a', glyph: 'NL', blurb: 'Six-max cash game against AI regulars, beginners to sharks. No-Limit and Limit.', stakes: STAKES },
    { id: 'omaha', variant: 'omaha', name: 'Omaha', felt: '#3a2a5a', glyph: 'PLO', blurb: 'Pot-limit Omaha, six-max: four hole cards, play exactly two.', stakes: STAKES_PLO },
    { id: 'doubleflop', variant: 'double', name: "Double Flop Hold'em", felt: '#1d4660', glyph: 'DF', blurb: 'Two boards at once, each wins half the pot. No-Limit and Limit.', stakes: STAKES_HE2() },
    { id: 'redriver', variant: 'redriver', name: "Red River Hold'em", felt: '#5a1e24', glyph: 'RR', blurb: 'A red river brings another card and another round of betting.', stakes: STAKES_HE2() }
  ];
  GAMES.forEach((G) => CW.register({
    id: G.id, name: G.name, section: 'poker', felt: G.felt, glyph: G.glyph,
    blurb: G.blurb,
    stakes: G.stakes, rules: G.variant === 'holdem' ? holdemRules : VRULES[G.variant] + holdemRules.replace(/^<p>.*?<\/p>/, '').replace(/<h4>How a hand plays<\/h4><ul>.*?<\/ul>/, '').replace(G.variant === 'omaha' ? /<h4>(No-Limit|Limit)<\/h4><ul>.*?<\/ul>\n?/g : /^$/, ''),
    mount(root, ctx) {
      const VAR = G.variant, VN = VARIANTS[VAR];
      root.classList.add('g-holdem'); // shared table styles
      if (!document.getElementById('st-holdem')) { const st = document.createElement('style'); st.id = 'st-holdem'; st.textContent = CSS; document.head.appendChild(st); }
      const stake = ctx.stake; const C = (d) => Math.round(d * 100); const D = (c) => c / 100; const $m = (c) => ctx.money(D(c));
      const buy = { min: C(stake.min), max: C(stake.max) };
      const T = new Table({ game: stake.game, variant: VAR, sb: C(stake.sb), bb: C(stake.bb), rake: CW.store.get('hx-rake', true), rng: ctx.rng,
        best: (cards) => { const b = ctx.Poker.best(cards); return { score: b.score, name: b.name, cards: b.cards }; } });
      const me = 0; let dead = false, inHandLoop = false, autoTimer = null, humanResolve = null, notes = [];
      const hist = []; const sess = { hands: 0, won: 0, net: 0, buyins: 0, best: 0 };
      let auto = CW.store.get('hx-auto', true);
      const R = Math.random;
      const yieldFn = () => new Promise((r) => setTimeout(r, 0));
      // initial AI seats
      for (let i = 1; i < 6; i++) { if (i === 3 + Math.floor(R() * 3) && R() < 0.25) continue; const p = makeAI(pickLevel(stake.tier, R), R, T.seats.filter(Boolean).map((x) => x.name)); p.stack = aiBuyIn(p.prof.level, buy, R); T.seats[i] = p; }
      T.seats[me] = { id: 'you', name: 'You', human: true, stack: 0, sitOut: true, color: '#e3bd62' };

      const blindsTxt = stake.game !== 'fl' ? `$${stake.sb}/$${stake.bb}` : `$${stake.bb}/$${stake.bb * 2}`;
      const boardHTML = () => VN.two ? [1, 2].map((b) => `<div class="hx-brow"><b>${b}</b>${'<div class="hx-slot"></div>'.repeat(5)}</div>`).join('') : `<div class="hx-brow">${'<div class="hx-slot"></div>'.repeat(5)}</div>`;
      root.innerHTML = `
        <div class="hx-wrap"><div class="hx-table${VN.two ? ' two' : ''}">
          <div class="hx-oval"></div>
          <div class="hx-inscr">${{ nl: 'No-Limit', pl: 'Pot-Limit', fl: 'Fixed-Limit' }[stake.game]} ${VAR === 'holdem' ? "Hold'em" : VN.name} · ${blindsTxt}</div>
          <div class="hx-center"><div class="hx-potchips"></div><div class="hx-pot" aria-live="polite"></div><div class="hx-board${VN.two ? ' two' : ''}">${boardHTML()}</div></div>
          ${[0, 1, 2, 3, 4, 5].map((i) => `<div class="hx-bet b${i}"></div>`).join('')}
          ${[0, 1, 2, 3, 4, 5].map((i) => `<div class="hx-seat s${i}" data-i="${i}"><div class="hx-cards"></div><div class="hx-plate"><span class="hx-lab"></span><span class="hx-av"></span><span class="hx-who"><span class="hx-nm"></span><span class="hx-stk"></span></span></div></div>`).join('')}
          <div class="hx-dbtn" hidden>D</div>
          <div class="hx-banner" hidden></div>
        </div></div>
        <div class="dealer-msg hx-msg"></div>
        <div class="hx-panel hx-ctl"></div>
        <div class="hx-lower">
          <div class="panel hx-hist"><h4>Hand history</h4><div class="hx-hl"><p class="hx-info">No hands yet.</p></div></div>
          <div class="panel hx-sess"><h4>Your session</h4><dl></dl><div class="hx-notes"></div></div>
        </div>`;
      const $ = (s) => root.querySelector(s);
      const seatEl = (i) => root.querySelector(`.hx-seat.s${i}`); const betEl = (i) => root.querySelector(`.hx-bet.b${i}`);
      const tableEl = $('.hx-table'), ctl = $('.hx-ctl'), msg = $('.dealer-msg');
      const cardEls = [[], [], [], [], [], []];
      const W = (ms) => (dead ? Promise.resolve() : ctx.wait(ms));
      const human = () => T.seats[me];
      const syncAt = () => { if (!dead) ctx.setAtTable(D(human().stack)); };

      function paintSeat(i) {
        const el = seatEl(i), p = T.seats[i], h = T.hand;
        el.classList.toggle('empty', !p);
        const av = el.querySelector('.hx-av');
        if (!p) { av.style.setProperty('--ac', '#3a3040'); av.innerHTML = ''; el.querySelector('.hx-nm').textContent = 'Open seat'; el.querySelector('.hx-stk').textContent = ''; el.title = ''; return; }
        av.style.setProperty('--ac', p.color || '#666');
        if (p.human) { av.innerHTML = 'You'; av.style.fontSize = '.7rem'; }
        else { av.innerHTML = `${p.name[0]}<i style="--lv:${LVCOL[p.prof.level]}">${LEVELS[p.prof.level][0]}</i>`; el.title = `${p.name} · ${LEVELS[p.prof.level]} · ${p.prof.style}`; }
        el.querySelector('.hx-nm').textContent = p.human ? 'You' : p.name;
        el.querySelector('.hx-stk').textContent = p.human && p.sitOut && !p.stack ? 'Buy in' : $m(p.stack);
        const ps = h && h.ps[i];
        el.classList.toggle('folded', !!(ps && ps.folded));
      }
      const paintAll = () => { for (let i = 0; i < 6; i++) paintSeat(i); };
      function setLab(i, text, kind) { const l = seatEl(i).querySelector('.hx-lab'); l.textContent = text || ''; l.className = 'hx-lab ' + (kind || ''); }
      function setBet(i, c) { betEl(i).innerHTML = c ? ctx.Chips.stackHTML(D(c)) : ''; }
      function paintPot(collectedOnly) {
        const h = T.hand; if (!h) { $('.hx-pot').textContent = ''; $('.hx-potchips').innerHTML = ''; return; }
        const c = T.collected(); const tot = T.potTotal();
        $('.hx-pot').innerHTML = `Pot ${$m(collectedOnly ? c : tot)}${!collectedOnly && c && c !== tot ? `<small>in middle ${$m(c)}</small>` : ''}`;
        $('.hx-potchips').innerHTML = c ? ctx.Chips.stackHTML(D(c)).replace(/<em>.*<\/em>/, '') : '';
      }
      function placeButton() {
        const b = $('.hx-dbtn'); if (T.button < 0) { b.hidden = true; return; }
        b.hidden = false; const tr = tableEl.getBoundingClientRect(), r = betEl(T.button).getBoundingClientRect();
        const cx = r.left + r.width / 2 - tr.left, cy = r.top + r.height / 2 - tr.top; const left = cx < tr.width / 2 - 5;
        b.style.left = (cx + (left ? 30 : -30) + (Math.abs(cx - tr.width / 2) < 5 ? 62 : 0)) + 'px'; b.style.top = (cy + (Math.abs(cx - tr.width / 2) < 5 ? 0 : 22)) + 'px';
      }
      function fly(fromEl, toEl, cents, dur = 420) {
        if (ctx.reduced || dead || !cents) return Promise.resolve();
        const tr = tableEl.getBoundingClientRect(), a = fromEl.getBoundingClientRect(), b = toEl.getBoundingClientRect();
        const f = document.createElement('div'); f.className = 'hx-fly'; f.innerHTML = ctx.Chips.stackHTML(D(cents)).replace(/<em>.*<\/em>/, '');
        const x0 = a.left + a.width / 2 - tr.left, y0 = a.top + a.height / 2 - tr.top, x1 = b.left + b.width / 2 - tr.left, y1 = b.top + b.height / 2 - tr.top;
        f.style.left = x0 + 'px'; f.style.top = y0 + 'px'; tableEl.appendChild(f);
        return new Promise((res) => { const an = f.animate([{ transform: 'translate(-50%,-50%)' }, { transform: `translate(calc(-50% + ${x1 - x0}px), calc(-50% + ${y1 - y0}px))` }], { duration: CW.turbo ? dur * 0.4 : dur, easing: 'cubic-bezier(.3,.6,.3,1)', fill: 'forwards' }); an.onfinish = () => { f.remove(); res(); }; });
      }
      function clearTable() {
        for (let i = 0; i < 6; i++) { seatEl(i).querySelector('.hx-cards').innerHTML = ''; cardEls[i] = []; setBet(i, 0); setLab(i, ''); seatEl(i).classList.remove('won', 'turn', 'folded'); }
        const bd = $('.hx-board'); bd.innerHTML = boardHTML(); bd.classList.remove('many'); $('.hx-banner').hidden = true; paintPot();
      }

      // ---------- event animation ----------
      async function play(evs) {
        for (const e of evs) {
          if (dead) return;
          const h = T.hand;
          if (e.t === 'blinds') {
            placeButton();
            for (const p of e.posts) { setBet(p.i, p.amt); setLab(p.i, p.kind + ' ' + $m(p.amt)); paintSeat(p.i); ctx.sfx('chip'); }
            syncAt(); paintPot(); await W(250);
          } else if (e.t === 'deal') {
            for (let r = 0; r < VN.hole; r++) for (const i of e.order) {
              const c = h.ps[i].cards[r]; const box = seatEl(i).querySelector('.hx-cards'); box.classList.toggle('four', VN.hole === 4);
              const el = ctx.Cards.deal(box, c, { down: i !== me, small: false }); cardEls[i].push(el); await W(70);
            }
          } else if (e.t === 'act') {
            const kind = e.type === 'fold' ? 'fold' : e.allIn ? 'allin' : e.type === 'raise' ? 'raise' : '';
            setLab(e.i, e.label, kind); paintSeat(e.i);
            if (e.add) { await fly(seatEl(e.i).querySelector('.hx-av'), betEl(e.i), e.add, 300); setBet(e.i, h.ps[e.i].bet); ctx.sfx('chip'); }
            else if (e.type === 'check') ctx.sfx('tick');
            if (e.type === 'fold') {
              ctx.sfx('card');
              for (const c of cardEls[e.i]) { if (!ctx.reduced) c.animate([{ opacity: 1 }, { opacity: 0, transform: 'translateY(20px) scale(.8)' }], { duration: 300, fill: 'forwards' }); }
              const cs = cardEls[e.i]; setTimeout(() => cs.forEach((c) => { if (e.i === me) { c.getAnimations().forEach((a) => a.cancel()); c.classList.add('dim'); } else c.remove(); }), 320);
            }
            if (e.i === me) syncAt();
            paintPot();
          } else if (e.t === 'return') {
            setBet(e.i, h.ps[e.i].bet); paintSeat(e.i); if (e.i === me) syncAt(); paintPot();
          } else if (e.t === 'collect') {
            if (e.any) {
              const fl = []; for (const i of h.live) { const b = betEl(i); if (b.innerHTML) fl.push(fly(b, $('.hx-potchips'), 100, 380).then(() => setBet(i, 0))); }
              await Promise.all(fl); ctx.sfx('chip');
            }
            for (let i = 0; i < 6; i++) setBet(i, 0);
            paintPot(true);
          } else if (e.t === 'board') {
            await W(300);
            const rows = root.querySelectorAll('.hx-brow'); const start = h.board.length - (e.street === 1 ? 3 : 1);
            // labels from the previous street are cleared, except folds / all-ins
            for (const i of h.live) { const ps = h.ps[i]; if (!ps.folded && !ps.allIn) setLab(i, ''); }
            const lay = async (row, cards) => {
              for (let k = 0; k < cards.length; k++) {
                let slots = row.querySelectorAll('.hx-slot');
                while (slots.length <= start + k) { const s = document.createElement('div'); s.className = 'hx-slot'; row.appendChild(s); slots = row.querySelectorAll('.hx-slot'); $('.hx-board').classList.add('many'); }
                const el = ctx.Cards.deal(slots[start + k], cards[k], {}); el.dataset.b = '1';
                if (VN.red && start + k >= 4 && (cards[k].s === 'h' || cards[k].s === 'd')) el.classList.add('redriv');
                await W(130);
              }
            };
            await lay(rows[0], e.cards);
            if (e.cards2 && e.cards2.length && rows[1]) await lay(rows[1], e.cards2);
            if (VN.red && e.street >= 3) msg.textContent = e.red ? `${streetName(e.street)} is red: one more card comes after this betting round.` : `${streetName(e.street)} is black: last card.`;
            await W(h.runout ? 600 : 200);
          } else if (e.t === 'reveal') {
            for (const r of e.reveals) {
              if (r.i === me) { setLab(me, r.show ? r.name : 'Mucked'); continue; }
              if (r.show) { cardEls[r.i].forEach((el, k) => ctx.Cards.flip(el, r.cards[k])); setLab(r.i, r.name); await W(350); }
              else { setLab(r.i, 'Mucks', 'fold'); cardEls[r.i].forEach((el) => el.classList.add('dim')); }
            }
          } else if (e.t === 'win') await showWin(e.res);
        }
      }

      async function showWin(res) {
        const h = T.hand; const banner = $('.hx-banner');
        for (const pot of res.pots) {
          if (dead) return;
          const names = pot.winners.map((w) => (w.i === me ? 'You' : T.seats[w.i].name));
          const verb = pot.winners.length > 1 ? 'split' : names[0] === 'You' ? 'win' : 'wins';
          banner.innerHTML = `${names.join(' & ')} ${verb} ${$m(pot.amount)}${pot.name ? ' with ' + pot.name : ''}<small>${res.pots.length > 1 ? pot.label : ''}${res.rake ? (res.pots.length > 1 ? ' · ' : '') + 'rake ' + $m(res.rake) : ''}</small>`;
          banner.hidden = false; if (!ctx.reduced) banner.animate([{ transform: 'translate(-50%,-50%) scale(.6)', opacity: 0 }, { transform: 'translate(-50%,-50%) scale(1)', opacity: 1 }], { duration: 260, easing: 'cubic-bezier(.2,1.4,.4,1)' });
          root.querySelectorAll('.card.hl').forEach((c) => c.classList.remove('hl'));
          if (pot.best && res.showdown) {
            const all = [...root.querySelectorAll('.hx-slot .card')].concat(...pot.winners.map((w) => cardEls[w.i]));
            all.forEach((el) => { if (pot.best.indexOf(el.card) >= 0) el.classList.add('hl'); });
          }
          for (const w of pot.winners) { seatEl(w.i).classList.add('won'); setLab(w.i, (pot.winners.length > 1 ? 'Split ' : 'Wins ') + $m(w.amt), 'win'); }
          await Promise.all(pot.winners.map((w) => fly($('.hx-potchips'), seatEl(w.i).querySelector('.hx-av'), w.amt, 600)));
          $('.hx-potchips').innerHTML = '';
          pot.winners.forEach((w) => paintSeat(w.i));
          if (pot.winners.some((w) => w.i === me)) { ctx.sfx('win'); syncAt(); }
          await W(res.pots.length > 1 ? 1100 : 600);
        }
        syncAt();
        $('.hx-pot').textContent = res.rake ? `Rake ${$m(res.rake)}` : '';
      }

      // ---------- controls ----------
      const btn = (cls, text, attrs = '') => `<button type="button" class="btn ${cls}" ${attrs}>${text}</button>`;
      function showBuyIn(rebuy) {
        const p = human(); const bank = C(ctx.bank());
        const lo = p.stack > 0 ? Math.max(T.cfg.bb, 100) : buy.min; const hi = Math.min(buy.max - p.stack, bank);
        if (hi < lo) {
          ctl.innerHTML = `<div class="hx-buy"><h3>${p.stack > 0 ? 'Stack is at the table maximum' : 'Bank is short of the minimum buy-in'}</h3><p class="hx-info">${p.stack > 0 ? '' : `Minimum buy-in is ${$m(buy.min)}; your bank holds ${$m(bank)}. Head back to the floor.`}</p>${p.stack > 0 ? `<div class="hx-row">${btn('', 'Back', 'data-a="back"')}</div>` : ''}</div>`;
          ctl.onclick = (e) => { if (e.target.closest('[data-a="back"]')) showIdle(); };
          return;
        }
        const def = p.stack > 0 ? hi : Math.min(hi, stake.game === 'nl' ? Math.max(lo, Math.round(buy.max * 0.5 / 100) * 100) : Math.max(lo, Math.round(buy.max * 0.4 / 100) * 100));
        const step = Math.max(100, T.cfg.bb >= 500 ? 500 : 100);
        ctl.innerHTML = `<div class="hx-buy" style="display:grid;gap:10px">
          <h3>${p.stack > 0 ? 'Add chips' : rebuy ? 'Rebuy' : 'Take a seat'}</h3>
          <p class="hx-info">${p.stack > 0 ? `Top up to the ${$m(buy.max)} max. Stack now <b>${$m(p.stack)}</b>.` : `Buy in for <b>${$m(buy.min)}</b> to <b>${$m(buy.max)}</b>. Bank: <b>${$m(bank)}</b>.`}</p>
          <div class="hx-size"><span class="hx-info">${$m(lo)}</span><input type="range" min="${lo}" max="${hi}" step="${step}" value="${def}" aria-label="Buy-in amount"><span class="hx-info">${$m(hi)}</span></div>
          <div class="hx-row"><span class="hx-amt hx-buyamt">${$m(def)}</span>${p.stack > 0 ? btn('', 'Cancel', 'data-a="cancel"') : ''}${btn('primary hx-sit', p.stack > 0 ? 'Add chips' : 'Sit down', 'data-a="sit"')}</div></div>`;
        const rg = ctl.querySelector('input'); const am = ctl.querySelector('.hx-buyamt');
        let val = def; rg.oninput = () => { val = +rg.value; if (+rg.value === hi) val = hi; am.textContent = $m(val); };
        ctl.onclick = (e) => {
          const a = e.target.closest('[data-a]'); if (!a) return;
          if (a.dataset.a === 'cancel') return showIdle();
          if (a.dataset.a === 'sit') {
            val = Math.max(lo, Math.min(hi, val));
            if (!ctx.bet(D(val))) return;
            p.stack += val; p.sitOut = false; sess.buyins += val; syncAt(); paintSeat(me); ctx.sfx('chip');
            note(`You ${rebuy || p.stack > val ? 'add' : 'buy in for'} ${$m(val)}`);
            renderSess(); showIdle(true);
          }
        };
      }
      function showIdle(dealNow) {
        clearTimeout(autoTimer); if (dead) return;
        const p = human();
        if (p.stack <= 0) { p.sitOut = true; paintSeat(me); return showBuyIn(sess.hands > 0); }
        const canTop = p.stack < buy.max && C(ctx.bank()) >= 100;
        ctl.innerHTML = `<div class="hx-row">${btn('primary hx-deal', 'Deal next hand', 'data-a="deal"')}${canTop ? btn('', 'Add chips', 'data-a="top"') : ''}</div>
          <div class="hx-toggles"><label><input type="checkbox" data-t="auto" ${auto ? 'checked' : ''}> Auto-deal</label><label><input type="checkbox" data-t="rake" ${T.cfg.rake ? 'checked' : ''}> Rake (5%, max $5)</label></div>`;
        ctl.onclick = (e) => { const a = e.target.closest('[data-a]'); if (!a) return; if (a.dataset.a === 'deal') startHand(); if (a.dataset.a === 'top') { clearTimeout(autoTimer); showBuyIn(); } };
        ctl.onchange = (e) => { const t = e.target.dataset.t; if (t === 'auto') { auto = e.target.checked; CW.store.set('hx-auto', auto); if (!auto) clearTimeout(autoTimer); else autoTimer = setTimeout(startHand, 1800); } if (t === 'rake') { T.cfg.rake = e.target.checked; CW.store.set('hx-rake', T.cfg.rake); } };
        if (dealNow) autoTimer = setTimeout(startHand, 500);
        else if (auto && sess.hands > 0) autoTimer = setTimeout(startHand, 2600);
      }
      function humanTurn() {
        const L = T.legal(me); const h = T.hand; const fl = L.fl;
        return new Promise((resolve) => {
          humanResolve = resolve;
          const callTxt = L.toCall ? (L.toCall >= L.stack ? `All-in ${$m(L.toCall)}` : `Call ${$m(L.toCall)}`) : 'Check';
          let amount = L.minTo;
          const potOdds = L.toCall ? Math.round(L.toCall / (L.pot + L.toCall) * 100) : 0;
          const rlab = (to) => (to >= L.bet + L.stack && !fl ? `All-in ${$m(to)}` : (L.isBet ? 'Bet ' : 'Raise to ') + $m(to));
          const presets = T.cfg.game === 'pl' ? [['½ Pot', 0.5], ['¾ Pot', 0.75], ['Pot', 0]] : [['½ Pot', 0.5], ['¾ Pot', 0.75], ['Pot', 1], ['All-in', 0]];
          const frac = (f) => { if (!f) return L.maxTo; const t = L.isBet ? f * L.pot : L.currentBet + f * (L.pot + L.toCall); return Math.max(L.minTo, Math.min(L.maxTo, Math.round(t / 100) * 100)); };
          ctl.innerHTML = `
            ${!fl && L.canRaise ? `<div class="hx-row hx-presets">${presets.map(([n, f]) => btn('small', n, `data-p="${f}"`)).join('')}</div>
            <div class="hx-size"><span class="hx-info">${$m(L.minTo)}</span><input type="range" min="${L.minTo}" max="${L.maxTo}" step="${Math.min(100, T.cfg.bb)}" value="${L.minTo}" aria-label="Bet size"><span class="hx-amt">${$m(L.minTo)}</span></div>` : ''}
            <div class="hx-row hx-acts">${L.toCall ? btn('hx-fold', 'Fold', 'data-a="fold"') : ''}${btn('hx-call', callTxt, 'data-a="call"')}${L.canRaise ? btn('primary hx-raise', rlab(L.minTo), 'data-a="raise"') : ''}</div>
            <div class="hx-info">${streetName(h.street)} · pot <b>${$m(L.pot)}</b>${L.toCall ? ` · ${$m(L.toCall)} to call, pot odds <b>${potOdds}%</b>` : ''}${fl ? ` · bet size ${$m(T.betUnit)}` : ''} · keys F / C / R</div>`;
          const rg = ctl.querySelector('input[type=range]'); const am = ctl.querySelector('.hx-amt'); const rb = ctl.querySelector('.hx-raise');
          const setAmt = (v) => { amount = Math.max(L.minTo, Math.min(L.maxTo, v)); if (rg) rg.value = amount; if (am) am.textContent = $m(amount); if (rb) rb.textContent = rlab(amount); };
          if (rg) rg.oninput = () => setAmt(+rg.value >= L.maxTo - 1 ? L.maxTo : +rg.value);
          ctl.onchange = null;
          ctl.onclick = (e) => {
            const p = e.target.closest('[data-p]'); if (p) { setAmt(frac(+p.dataset.p)); ctx.sfx('click'); return; }
            const a = e.target.closest('[data-a]'); if (!a) return;
            const t = a.dataset.a; humanResolve = null; ctl.onclick = null; ctl.innerHTML = '<p class="hx-info">…</p>';
            resolve(t === 'raise' ? { type: 'raise', to: fl ? L.minTo : amount } : t === 'fold' ? { type: 'fold' } : { type: L.toCall ? 'call' : 'check' });
          };
        });
      }
      function onKey(e) {
        if (!humanResolve || e.target.closest && e.target.closest('input[type=number],textarea')) return;
        const k = e.key.toLowerCase(); const sel = k === 'f' ? '[data-a="fold"]' : k === 'c' ? '[data-a="call"]' : k === 'r' ? '[data-a="raise"]' : null;
        if (sel) { const b = ctl.querySelector(sel); if (b) { e.preventDefault(); b.click(); } }
      }
      document.addEventListener('keydown', onKey);

      function note(s) { notes.unshift(s); notes = notes.slice(0, 5); root.querySelector('.hx-notes').innerHTML = notes.map((n) => `<div>${n}</div>`).join(''); }
      function renderSess() {
        const st = T.stat('you'); const vp = st.hands ? Math.round(st.vpip / st.hands * 100) : 0; const pfr = st.hands ? Math.round(st.pfr / st.hands * 100) : 0;
        const net = human().stack - sess.buyins;
        root.querySelector('.hx-sess dl').innerHTML = [['Hands', sess.hands], ['Won', sess.won], ['Bought in', $m(sess.buyins)], ['Stack', $m(human().stack)], ['Net', `<span class="${net >= 0 ? 'up' : 'down'}">${ctx.money(D(net), { sign: net > 0 })}</span>`], ['VPIP / PFR', `${vp}% / ${pfr}%`], ['Biggest pot won', $m(sess.best)]].map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join('');
      }
      function renderHist() {
        root.querySelector('.hx-hl').innerHTML = hist.map((x, k) => `<details ${k === 0 ? '' : ''}><summary><span>#${x.no} · ${x.sum}</span><b class="${x.net > 0 ? 'up' : x.net < 0 ? 'down' : ''}">${x.net ? ctx.money(D(x.net), { sign: x.net > 0 }) : '—'}</b></summary><ol>${x.lines.map((l) => `<li>${l.replace(/</g, '&lt;')}</li>`).join('')}</ol></details>`).join('') || '<p class="hx-info">No hands yet.</p>';
      }

      // ---------- the hand loop ----------
      async function startHand() {
        clearTimeout(autoTimer); if (inHandLoop || dead) return;
        if (human().stack <= 0) return showIdle();
        if (T.live().length < 2) { const c = churn(T, { buy, tier: stake.tier, R }); c.notes.forEach(note); paintAll(); }
        inHandLoop = true; ctl.innerHTML = '<p class="hx-info">Dealing…</p>'; ctl.onclick = null; msg.textContent = ''; msg.className = 'dealer-msg hx-msg';
        clearTable();
        const evs = T.startHand(); paintAll();
        try {
          await play(evs);
          while (!dead && T.hand && !T.hand.over) {
            const i = T.hand.toAct; for (let k = 0; k < 6; k++) seatEl(k).classList.toggle('turn', k === i);
            let a;
            if (i === me) a = await humanTurn();
            else {
              const think = 450 + Math.random() * 700 * (1 + T.hand.street * 0.2);
              seatEl(i).style.setProperty('--tt', (CW.turbo ? think * 0.35 : think) + 'ms');
              ctl.innerHTML = h0() ? `<p class="hx-info">${T.seats[i].name} is thinking…</p>` : `<p class="hx-info">You folded. ${T.seats[i].name} to act. You can stand up now.</p>`;
              const t0 = performance.now();
              a = await decide(T, i, { yieldFn, R });
              const left = think - (performance.now() - t0); if (left > 0) await W(left * (h0() ? 1 : 0.6));
            }
            if (dead) return;
            seatEl(i).classList.remove('turn');
            await play(T.act(i, a));
          }
          if (dead) return;
          await endHand();
        } finally { inHandLoop = false; }
      }
      const h0 = () => T.hand && T.hand.ps[me] && !T.hand.ps[me].folded;
      async function endHand() {
        const h = T.hand, res = h.result; const net = res.net[me] || 0;
        sess.hands++; if (net > 0) sess.won++;
        res.pots.forEach((p) => p.winners.forEach((w) => { if (w.i === me) sess.best = Math.max(sess.best, w.amt); }));
        const wn = res.pots[0] && res.pots[0].winners.map((w) => (w.i === me ? 'You' : T.seats[w.i].name)).join(' & ');
        hist.unshift({ no: h.no, lines: h.log.slice(), net, sum: `${wn} ${res.pots[0] && res.pots[0].name ? '(' + res.pots[0].name + ')' : ''}` }); hist.length = Math.min(hist.length, 8);
        const total = res.pots.reduce((a, p) => a + p.amount, 0);
        msg.textContent = net > 0 ? `You won the hand: ${ctx.money(D(net), { sign: true })} net (pot ${$m(total)}).` : net < 0 ? `Hand over. You lost ${$m(-net)} this hand.` : h.ps[me] ? 'Hand over. You broke even.' : 'Hand over.';
        msg.className = 'dealer-msg hx-msg ' + (net > 0 ? 'win' : net < 0 ? 'lose' : '');
        if (net > 0) { ctx.fx.coins(Math.min(30, 6 + Math.round(net / T.cfg.bb)), seatEl(me)); if (net >= 100 * T.cfg.bb) ctx.fx.bigWin(D(net), 'Monster pot'); }
        else if (net < 0 && !h.ps[me].folded) ctx.sfx('lose');
        // the occasional table chatter
        const w = res.pots[0] && res.pots[0].winners[0];
        if (w && w.i !== me && res.showdown && Math.random() < 0.2) { const lines = ['Ship it.', 'Knew it.', 'Sorry, had to.', 'Running good tonight.', 'Nice try.']; setLab(w.i, lines[Math.floor(Math.random() * lines.length)], 'win'); }
        syncAt(); renderHist(); renderSess();
        if (!dead) ctx.settle();
        await W(1400);
        if (dead) return;
        const c = churn(T, { buy, tier: stake.tier, R }); c.notes.forEach(note);
        root.querySelectorAll('.hx-seat').forEach((s) => s.classList.remove('turn')); paintAll();
        showIdle();
      }

      paintAll(); renderSess(); showBuyIn(false);
      const onResize = () => placeButton(); addEventListener('resize', onResize);

      return {
        busy() { return !!(inHandLoop && T.hand && !T.hand.over && T.hand.ps[me] && !T.hand.ps[me].folded); },
        leave() {
          dead = true; clearTimeout(autoTimer);
          const st = human().stack; human().stack = 0;
          ctx.setAtTable(0);
          return D(st);
        },
        destroy() { dead = true; clearTimeout(autoTimer); document.removeEventListener('keydown', onKey); removeEventListener('resize', onResize); },
        _T: T
      };
    }
  }));
})();
