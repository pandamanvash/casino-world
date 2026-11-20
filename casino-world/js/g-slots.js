// Casino World slot floor: one shared slot engine + seven original machines.
// Machines (original themes; mechanics inspired by classic casino slot formats):
//   penny: Howling Ridge (slot-ridge), Barnyard Jamboree (slot-barn)
//   mid:   Moneybags Molly (slot-molly), Vault Cracker (slot-vault), Jade General (slot-jade)
//   high:  The Multiplex (slot-multiplex), Armored Heist (slot-heist)
// The engine section is DOM-free and exported for node: `node -e "require('./js/g-slots.js')"`.
(function () {
  'use strict';
  // =====================================================================
  // PURE ENGINE (no DOM). Runs headless in node for RTP simulation:
  //   const E = require('./js/g-slots.js'); E.MACHINES['slot-ridge'].play(rng, {lines, cpl})
  // Every outcome is fully decided at spin time (including bonus rounds), so the
  // UI only animates it. All amounts are in CREDITS (credits x denom = dollars).
  // =====================================================================
  function mulberry(seed) {
    let a = seed >>> 0;
    return function () {
      a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function wpick(rng, tbl) {
    let t = 0; for (let i = 0; i < tbl.length; i++) t += tbl[i][1];
    let x = rng() * t;
    for (let i = 0; i < tbl.length; i++) { x -= tbl[i][1]; if (x < 0) return tbl[i][0]; }
    return tbl[tbl.length - 1][0];
  }
  const ri = (rng, n) => Math.floor(rng() * n);
  function shuffle(rng, a) { for (let i = a.length - 1; i > 0; i--) { const j = ri(rng, i + 1); const t = a[i]; a[i] = a[j]; a[j] = t; } return a; }
  // spec: [[sym, count, stack=1], ...] -> fixed strip (deterministic block shuffle)
  function strip(spec, seed) {
    const r = mulberry(seed); const blocks = [];
    for (const [s, c, st = 1] of spec) for (let i = 0; i < c; i++) blocks.push(new Array(st).fill(s));
    shuffle(r, blocks);
    return [].concat(...blocks);
  }
  // Paylines: seeded classics first, then every |step|<=1 path, fewest direction changes first.
  function genLines(rows, n, seed) {
    const out = seed.map((a) => a.slice()); const seen = new Set(out.map((a) => a.join('')));
    const all = [];
    const rec = (a) => {
      if (a.length === 5) { all.push(a.slice()); return; }
      const last = a[a.length - 1];
      for (const d of [0, -1, 1]) { const v = last + d; if (v >= 0 && v < rows) { a.push(v); rec(a); a.pop(); } }
    };
    for (let r = 0; r < rows; r++) rec([r]);
    const ch = (a) => a.reduce((c, v, i) => c + (i > 1 && (v - a[i - 1]) !== (a[i - 1] - a[i - 2]) ? 1 : 0), 0) + a.reduce((c, v, i) => c + (i && v !== a[i - 1] ? 1 : 0), 0);
    all.sort((x, y) => ch(x) - ch(y));
    for (const a of all) { if (out.length >= n) break; const k = a.join(''); if (!seen.has(k)) { seen.add(k); out.push(a); } }
    return out;
  }
  const L3 = [[1, 1, 1, 1, 1], [0, 0, 0, 0, 0], [2, 2, 2, 2, 2], [0, 1, 2, 1, 0], [2, 1, 0, 1, 2], [0, 0, 1, 2, 2], [2, 2, 1, 0, 0], [1, 0, 0, 0, 1], [1, 2, 2, 2, 1], [1, 0, 1, 0, 1], [1, 2, 1, 2, 1], [0, 1, 0, 1, 0], [2, 1, 2, 1, 2], [1, 1, 0, 1, 1], [1, 1, 2, 1, 1], [0, 1, 1, 1, 0], [2, 1, 1, 1, 2]];
  const L4 = [[1, 1, 1, 1, 1], [2, 2, 2, 2, 2], [0, 0, 0, 0, 0], [3, 3, 3, 3, 3], [0, 1, 2, 1, 0], [3, 2, 1, 2, 3], [1, 2, 3, 2, 1], [2, 1, 0, 1, 2]];
  const LINES3 = genLines(3, 30, L3);
  const LINES4 = genLines(4, 40, L4);

  function spinGrid(strips, rows, rng) {
    const grid = [], stops = [];
    for (let r = 0; r < strips.length; r++) {
      const s = strips[r]; const st = ri(rng, s.length); stops.push(st);
      const col = []; for (let i = 0; i < rows; i++) col.push(s[(st + i) % s.length]);
      grid.push(col);
    }
    return { grid, stops };
  }
  const cloneGrid = (g) => g.map((c) => c.slice());
  // Left-to-right line wins. pays[sym][count]. Symbols not in pays (scatters etc.) break a line.
  function lineWins(grid, lines, n, pays, wild) {
    const wins = []; const R = grid.length;
    for (let l = 0; l < n; l++) {
      const L = lines[l];
      let wr = 0; while (wr < R && grid[wr][L[wr]] === wild) wr++;
      let t = wr < R ? grid[wr][L[wr]] : null; let run = wr;
      if (t && pays[t]) { run = wr + 1; while (run < R && (grid[run][L[run]] === t || grid[run][L[run]] === wild)) run++; } else t = null;
      const pT = t ? pays[t][run] || 0 : 0; const pW = pays[wild] ? pays[wild][wr] || 0 : 0;
      if (!pT && !pW) continue;
      const useW = pW > pT; const k = useW ? wr : run;
      const cells = []; for (let r = 0; r < k; r++) cells.push([r, L[r]]);
      wins.push({ l, sym: useW ? wild : t, n: k, pay: useW ? pW : pT, cells });
    }
    return wins;
  }
  // 243-ways: count matching (or wild) symbols per reel from the left; pay x ways.
  function waysWins(grid, pays, wild) {
    const wins = [];
    for (const sym in pays) {
      if (sym === wild) continue;
      let ways = 1, n = 0; const cells = [];
      for (let r = 0; r < grid.length; r++) {
        let c = 0; for (let i = 0; i < grid[r].length; i++) if (grid[r][i] === sym || grid[r][i] === wild) { c++; cells.push([r, i]); }
        if (!c) break; ways *= c; n++;
      }
      const p = pays[sym][n] || 0;
      if (p) wins.push({ sym, n, ways, pay: p * ways, cells: cells.filter((c) => c[0] < n) });
    }
    return wins;
  }
  const reelsWith = (grid, sym) => grid.reduce((n, c) => n + (c.includes(sym) ? 1 : 0), 0);
  function cellsOf(grid, sym) { const out = []; grid.forEach((col, r) => col.forEach((s, i) => { if (s === sym) out.push([r, i]); })); return out; }
  const sum = (a, f) => a.reduce((t, x) => t + f(x), 0);

  const MACHINES = {};
  function def(m) { MACHINES[m.id] = m; return m; }

  // ---------------------------------------------------------------------
  // 1. HOWLING RIDGE (penny) — 5x4, 40 fixed lines, stacked moons + stacked wolves,
  //    3 totems on reels 2-4 = 5 free spins on wild-heavy strips (retriggers),
  //    random Howl turns a middle reel fully wild.
  // ---------------------------------------------------------------------
  {
    const P = { WO: [0, 0, 0, 50, 150, 600], EL: [0, 0, 0, 30, 100, 300], HK: [0, 0, 0, 25, 80, 250], PN: [0, 0, 0, 20, 60, 200], A: [0, 0, 0, 9, 30, 120], K: [0, 0, 0, 9, 30, 120], Q: [0, 0, 0, 7, 25, 100], J: [0, 0, 0, 7, 25, 100], T: [0, 0, 0, 6, 20, 80] };
    const low = [['A', 7], ['K', 7], ['Q', 8], ['J', 8], ['T', 9]];
    const mk = (wolf, wild, sc, extra, seed) => strip([['WO', wolf, 4], ['W', wild, 4], ['S', sc], ['EL', 5 + extra], ['HK', 5 + extra], ['PN', 6 + extra], ...low], seed);
    const BASE = [mk(2, 0, 0, 0, 11), mk(2, 1, 3, 0, 12), mk(2, 1, 3, 0, 13), mk(2, 1, 3, 0, 14), mk(2, 1, 0, 0, 15)];
    const FREE = [mk(3, 0, 0, 0, 21), mk(3, 5, 3, 0, 22), mk(3, 5, 3, 0, 23), mk(3, 5, 3, 0, 24), mk(3, 5, 0, 0, 25)];
    const SCP = [0, 0, 0, 2, 0, 0];
    const HOWL = 1 / 50;
    function one(rng, strips, nl, cpl, tb, allowHowl) {
      const { grid, stops } = spinGrid(strips, 4, rng);
      const sc = cellsOf(grid, 'S');
      let rnd = null; let g = grid;
      if (allowHowl && rng() < HOWL) {
        const cand = [1, 2, 3].filter((r) => !grid[r].includes('S'));
        if (cand.length) { const r = cand[ri(rng, cand.length)]; g = cloneGrid(grid); g[r] = ['W', 'W', 'W', 'W']; rnd = { type: 'howl', reel: r, label: 'Howl! Reel ' + (r + 1) + ' runs wild' }; }
      }
      const wins = lineWins(g, LINES4, nl, P, 'W'); wins.forEach((w) => (w.pay *= cpl));
      const scat = reelsWith(grid, 'S') >= 3 ? { sym: 'S', n: sc.length, pay: SCP[3] * tb, cells: sc } : null;
      return { grid, stops, gridF: g, rnd, wins, scat, win: sum(wins, (w) => w.pay) + (scat ? scat.pay : 0), trig: reelsWith(grid, 'S') >= 3 };
    }
    def({
      id: 'slot-ridge', rows: 4, reels: 5, lines: LINES4, lineOpts: [40], cplOpts: [1, 2, 3, 5, 10], wild: 'W', pays: P, scatterPays: { S: SCP },
      credits: (o) => 40 * o.cpl,
      play(rng, o) {
        const tb = 40 * o.cpl; const b = one(rng, BASE, 40, o.cpl, tb, true);
        const out = Object.assign(b, { feats: [] });
        if (b.trig) {
          const spins = []; let left = 5, tot = 0, guard = 0;
          while (left > 0 && guard++ < 200) {
            left--; const s = one(rng, FREE, 40, o.cpl, tb, false);
            if (s.trig) { left += 5; s.retrig = 5; }
            tot += s.win; spins.push(s);
          }
          out.feats.push({ type: 'free', label: 'Moonrise Free Spins', spins, total: tot });
        }
        out.total = out.win + sum(out.feats, (f) => f.total);
        return out;
      }
    });
  }

  // ---------------------------------------------------------------------
  // 2. BARNYARD JAMBOREE (penny) — 5x3, 5-30 lines. Cow, hen and pig are scatters;
  //    3+ of one animal triggers its feature, several can trigger on one spin:
  //    Cow = Prize Pail multiplier on the spin, Hen = Egg Hunt pick, Pig = Mud Bath free spins (x2).
  //    Random: the farm truck drives by and doubles/triples a line win.
  // ---------------------------------------------------------------------
  {
    const P = { W: [0, 0, 0, 60, 250, 1250], TR: [0, 0, 0, 40, 120, 600], CN: [0, 0, 0, 25, 80, 250], PL: [0, 0, 0, 20, 50, 200], A: [0, 0, 0, 8, 25, 100], K: [0, 0, 0, 8, 25, 100], Q: [0, 0, 0, 6, 20, 80], J: [0, 0, 0, 6, 20, 80], T: [0, 0, 0, 5, 15, 60] };
    const mk = (w, co, he, pg, seed) => strip([['W', w], ['CO', co], ['HE', he], ['PG', pg], ['TR', 3], ['CN', 4], ['PL', 5], ['A', 5], ['K', 5], ['Q', 5], ['J', 6], ['T', 6]], seed);
    const BASE = [mk(0, 1, 2, 1, 31), mk(2, 2, 2, 2, 32), mk(2, 2, 2, 2, 33), mk(2, 2, 2, 2, 34), mk(0, 1, 2, 1, 35)];
    const AP = [0, 0, 0, 2, 10, 50, 100, 200, 500];
    const COW = [[2, 50], [3, 30], [5, 15], [10, 5]];
    const EGG = [[1, 30], [2, 30], [3, 20], [5, 12], [10, 6], [25, 2]];
    const TRUCK = 1 / 11;
    function one(rng, nl, cpl, tb, base, fm) {
      const { grid, stops } = spinGrid(BASE, 3, rng);
      let wins = lineWins(grid, LINES3, nl, P, 'W'); wins.forEach((w) => (w.pay *= cpl * fm));
      let lw = sum(wins, (w) => w.pay); let rnd = null;
      if (base && lw > 0 && rng() < TRUCK) { const m = rng() < 0.7 ? 2 : 3; rnd = { type: 'truck', mult: m, label: 'Farm truck drops a ' + m + 'x!' }; lw *= m; }
      const an = {}; const scats = [];
      for (const a of ['CO', 'HE', 'PG']) { const c = cellsOf(grid, a); an[a] = c; if (c.length >= 3) scats.push({ sym: a, n: c.length, pay: AP[c.length] * tb * fm, cells: c }); }
      return { grid, stops, gridF: grid, rnd, wins, scats, lineWin: lw, an, win: lw + sum(scats, (s) => s.pay) };
    }
    def({
      id: 'slot-barn', rows: 3, reels: 5, lines: LINES3, lineOpts: [5, 10, 20, 30], cplOpts: [1, 2, 3, 5, 10], wild: 'W', pays: P, scatterPays: { CO: AP, HE: AP, PG: AP },
      credits: (o) => o.lines * o.cpl,
      play(rng, o) {
        const tb = o.lines * o.cpl; const b = one(rng, o.lines, o.cpl, tb, true, 1);
        const out = Object.assign(b, { feats: [] });
        if (b.an.CO.length >= 3) { const m = wpick(rng, COW); const before = out.win; out.win = before * m; out.feats.push({ type: 'mult', label: 'Prize Pail', mult: m, base: before, total: 0 }); }
        if (b.an.HE.length >= 3) {
          const vals = []; for (let i = 0; i < 9; i++) vals.push(wpick(rng, EGG));
          out.feats.push({ type: 'pick', label: 'Egg Hunt', picks: 3, vals, unit: tb, total: (vals[0] + vals[1] + vals[2]) * tb });
        }
        if (b.an.PG.length >= 3) {
          const spins = []; let tot = 0;
          for (let i = 0; i < 10; i++) { const s = one(rng, o.lines, o.cpl, tb, false, 2); tot += s.win; spins.push(s); }
          out.feats.push({ type: 'free', label: 'Mud Bath Free Spins', mult: 2, spins, total: tot });
        }
        out.total = out.win + sum(out.feats, (f) => f.total);
        return out;
      }
    });
  }

  // ---------------------------------------------------------------------
  // 3. MONEYBAGS MOLLY (mid) — 5x3, 20 lines, bet levels. Coins carry cash values.
  //    6+ coins = Hold & Spin (3 respins, reset on every new coin). Mini/Minor/Major/Grand.
  //    Random: Molly's purse drops extra coins when 4-5 are showing.
  // ---------------------------------------------------------------------
  {
    const P = { W: [0, 0, 0, 50, 200, 1000], RG: [0, 0, 0, 40, 150, 600], PR: [0, 0, 0, 30, 100, 400], PU: [0, 0, 0, 20, 80, 300], A: [0, 0, 0, 10, 30, 120], K: [0, 0, 0, 10, 30, 120], Q: [0, 0, 0, 8, 25, 100], J: [0, 0, 0, 8, 25, 100], T: [0, 0, 0, 6, 20, 80] };
    const mk = (w, c, seed) => strip([['W', w], ['C', c, 1], ['RG', 3], ['PR', 4], ['PU', 5], ['A', 6], ['K', 6], ['Q', 7], ['J', 7], ['T', 8]], seed);
    const BASE = [mk(0, 5, 41), mk(2, 5, 42), mk(2, 5, 43), mk(2, 5, 44), mk(2, 5, 45)];
    const JP = { MINI: 10, MINOR: 25, MAJOR: 100, GRAND: 1000 };
    const VBASE = [[0.5, 30], [1, 30], [2, 18], [3, 10], [5, 7], [10, 3], ['MINI', 1.5], ['MINOR', 0.5]];
    const VFEAT = [[0.5, 28], [1, 30], [2, 18], [3, 10], [5, 7], [10, 3], ['MINI', 2], ['MINOR', 0.8], ['MAJOR', 0.12]];
    const Q = 0.104; const PURSE = 0.2;
    const val = (v) => (typeof v === 'number' ? v : JP[v]);
    def({
      id: 'slot-molly', rows: 3, reels: 5, lines: LINES3, lineOpts: [20], cplOpts: [1, 2, 3, 5], wild: 'W', pays: P, jackpots: JP,
      credits: (o) => 20 * o.cpl,
      play(rng, o) {
        const tb = 20 * o.cpl;
        const { grid, stops } = spinGrid(BASE, 3, rng);
        const vals = grid.map((c) => c.map((s) => (s === 'C' ? wpick(rng, VBASE) : null)));
        let gF = grid, vF = vals, rnd = null;
        let coins = cellsOf(grid, 'C');
        if ((coins.length === 4 || coins.length === 5) && rng() < PURSE) {
          gF = cloneGrid(grid); vF = vals.map((c) => c.slice());
          const empty = []; gF.forEach((c, r) => c.forEach((s, i) => { if (s !== 'C') empty.push([r, i]); })); shuffle(rng, empty);
          const k = 1 + ri(rng, 3); const drops = empty.slice(0, k);
          drops.forEach(([r, i]) => { gF[r][i] = 'C'; vF[r][i] = wpick(rng, VBASE); });
          rnd = { type: 'purse', cells: drops, label: 'Molly drops ' + k + ' coin' + (k > 1 ? 's' : '') + '!' };
          coins = cellsOf(gF, 'C');
        }
        const wins = lineWins(gF, LINES3, 20, P, 'W'); wins.forEach((w) => (w.pay *= o.cpl));
        const out = { grid, stops, vals, gridF: gF, valsF: vF, rnd, wins, win: sum(wins, (w) => w.pay), feats: [] };
        if (coins.length >= 6) {
          const lock = vF.map((c) => c.slice()); const steps = []; let left = 3, n = coins.length;
          while (left > 0 && n < 15) {
            left--; const add = [];
            for (let r = 0; r < 5; r++) for (let i = 0; i < 3; i++) if (lock[r][i] === null && rng() < Q) { const v = wpick(rng, VFEAT); lock[r][i] = v; add.push([r, i, v]); }
            if (add.length) left = 3; n += add.length; steps.push({ add, left });
          }
          let t = 0; const jps = [];
          lock.forEach((c) => c.forEach((v) => { if (v !== null) { t += val(v) * tb; if (typeof v === 'string') jps.push(v); } }));
          if (n >= 15) { t += JP.GRAND * tb; jps.push('GRAND'); }
          out.feats.push({ type: 'hold', label: 'Hold & Spin', start: vF, steps, full: n >= 15, jps, unit: tb, total: t });
        }
        out.total = out.win + sum(out.feats, (f) => f.total);
        return out;
      },
      val
    });
  }

  // ---------------------------------------------------------------------
  // 4. VAULT CRACKER (mid) — 5x3, 25 lines, bet levels. Stacked mystery lockboxes all
  //    open to the same symbol. 3 safes on reels 1,3,5 = Safe Bonus: crack safes until
  //    three prizes match; a hidden 2x safe doubles it.
  // ---------------------------------------------------------------------
  {
    const P = { W: [0, 0, 0, 60, 250, 1250], DM: [0, 0, 0, 50, 200, 750], CS: [0, 0, 0, 40, 125, 500], GW: [0, 0, 0, 25, 100, 400], A: [0, 0, 0, 12, 40, 150], K: [0, 0, 0, 12, 40, 150], Q: [0, 0, 0, 10, 30, 120], J: [0, 0, 0, 10, 30, 120], T: [0, 0, 0, 8, 25, 100] };
    const mk = (w, sf, my, seed) => strip([['W', w], ['SF', sf], ['MY', my, 3], ['DM', 3], ['CS', 4], ['GW', 5], ['A', 6], ['K', 6], ['Q', 7], ['J', 7], ['T', 8]], seed);
    const BASE = [mk(0, 3, 1, 51), mk(2, 0, 1, 52), mk(2, 3, 1, 53), mk(2, 0, 1, 54), mk(2, 3, 1, 55)];
    const MYS = [['W', 4], ['DM', 8], ['CS', 12], ['GW', 14], ['A', 12], ['K', 12], ['Q', 14], ['J', 14], ['T', 16]];
    const TIERS = [10, 20, 50, 100, 500];
    const TW = [[10, 45], [20, 30], [50, 16], [100, 5], [500, 1]];
    def({
      id: 'slot-vault', rows: 3, reels: 5, lines: LINES3, lineOpts: [25], cplOpts: [1, 2, 3, 4], wild: 'W', pays: P, tiers: TIERS,
      credits: (o) => 25 * o.cpl,
      play(rng, o) {
        const tb = 25 * o.cpl;
        const { grid, stops } = spinGrid(BASE, 3, rng);
        let gF = grid, rnd = null;
        const my = cellsOf(grid, 'MY');
        if (my.length) { const s = wpick(rng, MYS); gF = grid.map((c) => c.map((x) => (x === 'MY' ? s : x))); rnd = { type: 'mystery', sym: s, cells: my, label: 'Lockboxes open: ' + s }; }
        const wins = lineWins(gF, LINES3, 25, P, 'W'); wins.forEach((w) => (w.pay *= o.cpl));
        const sf = cellsOf(gF, 'SF');
        const out = { grid, stops, gridF: gF, rnd, wins, win: sum(wins, (w) => w.pay), feats: [] };
        if (reelsWith(gF, 'SF') >= 3) {
          out.scat = { sym: 'SF', n: 3, pay: 2 * tb, cells: sf }; out.win += 2 * tb;
          const prize = wpick(rng, TW);
          const pool = [prize, prize, prize, 'X2']; TIERS.forEach((t) => { if (t !== prize) pool.push(t, t); });
          // 12 safes: shuffle until the winning tier's third copy decides the order
          shuffle(rng, pool);
          let seen = 0, end = 0, x2 = false;
          for (let i = 0; i < pool.length; i++) { if (pool[i] === 'X2') x2 = true; if (pool[i] === prize && ++seen === 3) { end = i + 1; break; } }
          out.feats.push({ type: 'safes', label: 'Safe Bonus', order: pool, picks: end, prize, x2, unit: tb, total: prize * tb * (x2 ? 2 : 1) });
        }
        out.total = out.win + sum(out.feats, (f) => f.total);
        return out;
      }
    });
  }

  // ---------------------------------------------------------------------
  // 5. JADE GENERAL (mid) — 5x3, 243 ways, bet levels (20 credits per level).
  //    Gold ingots on reels 1-4 carry values; the General's helmet on reel 5 collects them all.
  //    A "wheel" ingot collected spins the Jade Wheel (incl. Mini/Minor/Major/Grand).
  //    Random: General's Charge turns every copy of one card symbol into Generals.
  // ---------------------------------------------------------------------
  {
    const P = { GN: [0, 0, 0, 50, 150, 500], HS: [0, 0, 0, 30, 80, 300], LN: [0, 0, 0, 20, 50, 200], FN: [0, 0, 0, 15, 40, 150], A: [0, 0, 0, 5, 10, 40], K: [0, 0, 0, 5, 10, 40], Q: [0, 0, 0, 4, 8, 30], J: [0, 0, 0, 4, 8, 30], T: [0, 0, 0, 3, 6, 25] };
    const mk = (w, ig, cl, seed) => strip([['W', w], ['IG', ig], ['CL', cl], ['GN', 3], ['HS', 4], ['LN', 5], ['FN', 5], ['A', 7], ['K', 7], ['Q', 8], ['J', 8], ['T', 9]], seed);
    const BASE = [mk(0, 4, 0, 61), mk(2, 4, 0, 62), mk(2, 4, 0, 63), mk(2, 4, 0, 64), mk(0, 0, 3, 65)];
    const JP = { MINI: 10, MINOR: 30, MAJOR: 150, GRAND: 1000 };
    const IV = [[0.5, 26], [1, 30], [2, 18], [3, 11], [5, 6], [8, 3], ['WHEEL', 3.5], ['MINI', 1]];
    const WHEEL = [5, 'MINI', 8, 10, 'MINOR', 15, 5, 20, 8, 'MAJOR', 10, 25, 5, 'GRAND', 15, 50];
    const WW = [12, 6, 10, 9, 2.5, 7, 12, 5, 10, 0.5, 9, 3, 12, 0.08, 7, 2];
    const CHARGE = 1 / 25;
    const val = (v) => (typeof v === 'number' ? v : JP[v]);
    def({
      id: 'slot-jade', rows: 3, reels: 5, ways: true, lineOpts: null, cplOpts: [1, 2, 3, 5], wild: 'W', pays: P, jackpots: JP, wheel: WHEEL,
      credits: (o) => 20 * o.cpl,
      play(rng, o) {
        const tb = 20 * o.cpl;
        const { grid, stops } = spinGrid(BASE, 3, rng);
        const vals = grid.map((c) => c.map((s) => (s === 'IG' ? wpick(rng, IV) : null)));
        let gF = grid, rnd = null;
        if (rng() < CHARGE) {
          const roy = ['A', 'K', 'Q', 'J', 'T'].filter((s) => cellsOf(grid, s).length >= 2);
          if (roy.length) { const s = roy[ri(rng, roy.length)]; gF = grid.map((c) => c.map((x) => (x === s ? 'GN' : x))); rnd = { type: 'charge', from: s, cells: cellsOf(grid, s), label: "General's Charge! Every " + s + ' becomes a General' }; }
        }
        const wins = waysWins(gF, P, 'W'); wins.forEach((w) => (w.pay *= o.cpl));
        const out = { grid, stops, vals, gridF: gF, valsF: vals, rnd, wins, win: sum(wins, (w) => w.pay), feats: [] };
        const cl = cellsOf(gF, 'CL'); const ig = cellsOf(gF, 'IG');
        if (cl.length && ig.length) {
          let t = 0; const wheels = [];
          ig.forEach(([r, i]) => { const v = vals[r][i]; if (v === 'WHEEL') { const k = wpick(rng, WHEEL.map((x, j) => [j, WW[j]])); wheels.push({ seg: k, v: WHEEL[k] }); t += val(WHEEL[k]); } else t += val(v); });
          out.feats.push({ type: 'collect', label: 'Ingot Collect', cells: ig, collector: cl[0], wheels, mult: cl.length, unit: tb, total: t * tb * cl.length });
        }
        out.total = out.win + sum(out.feats, (f) => f.total);
        return out;
      },
      val
    });
  }

  // ---------------------------------------------------------------------
  // 6. THE MULTIPLEX (high) — 3 reels + a multiplier reel, 1 line, 1-3 credits.
  //    Multiplier reel: 2x/3x/5x/10x on any win, or SPIN = two-tier bonus wheel (to 2,500x).
  //    Random: a 7 or wild sitting just off the line can nudge onto it.
  // ---------------------------------------------------------------------
  {
    const R = [
      strip([['X', 1], ['R7', 1], ['B7', 2], ['W7', 2], ['B3', 3], ['B2', 4], ['B1', 5], ['CH', 2], ['-', 38]], 71),
      strip([['X', 1], ['R7', 1], ['B7', 2], ['W7', 2], ['B3', 3], ['B2', 4], ['B1', 5], ['CH', 2], ['-', 38]], 72),
      strip([['X', 1], ['R7', 1], ['B7', 2], ['W7', 2], ['B3', 3], ['B2', 4], ['B1', 5], ['CH', 2], ['-', 37]], 73)
    ];
    const MR = strip([['2X', 10], ['3X', 4], ['5X', 2], ['10X', 1], ['SP', 1], ['-', 172]], 74);
    const SEVENS = ['R7', 'B7', 'W7'], BARS = ['B3', 'B2', 'B1'];
    const PAY = { X: 1000, R7: 200, B7: 100, W7: 60, any7: 25, B3: 50, B2: 30, B1: 15, anybar: 5, CH3: 20, CH2: 6, CH1: 2 };
    const OUTER = [25, 50, 'UP', 75, 30, 100, 40, 150, 25, 'UP', 60, 200, 35, 250, 50, 500];
    const OW = [12, 10, 2.5, 7, 12, 6, 10, 3.5, 12, 2.5, 8, 2.5, 10, 1.5, 10, 0.6];
    const INNER = [300, 500, 400, 1000, 300, 750, 500, 2500];
    const IW = [26, 16, 22, 6, 26, 9, 16, 1];
    const NUDGE = 0.35;
    function evalLine(a) {
      const nx = a.filter((s) => s === 'X').length; const rest = a.filter((s) => s !== 'X');
      if (nx === 3) return { p: PAY.X, name: '3 Multiplex' };
      const all = (f) => rest.every(f);
      if (rest.length && all((s) => s === rest[0]) && PAY[rest[0]]) return { p: PAY[rest[0]], name: '3 ' + rest[0] };
      if (all((s) => SEVENS.includes(s))) return { p: PAY.any7, name: 'Any 7s' };
      if (all((s) => BARS.includes(s))) return { p: PAY.anybar, name: 'Any bars' };
      const ch = a.filter((s) => s === 'CH' || s === 'X').length;
      if (ch && a.includes('CH')) return { p: ch === 3 ? PAY.CH3 : ch === 2 ? PAY.CH2 : PAY.CH1, name: ch + ' cherr' + (ch > 1 ? 'ies' : 'y') };
      return { p: 0 };
    }
    def({
      id: 'slot-multiplex', rows: 3, reels: 4, classic: true, lineOpts: [1], cplOpts: [1, 2, 3], pay: PAY, outer: OUTER, inner: INNER,
      credits: (o) => o.cpl,
      play(rng, o) {
        const st = R.map((s) => ri(rng, s.length)); const ms = ri(rng, MR.length);
        const col = (s, i) => [s[(i - 1 + s.length) % s.length], s[i], s[(i + 1) % s.length]];
        const grid = R.map((s, r) => col(s, st[r])); grid.push(col(MR, ms));
        let g = grid, rnd = null;
        let line = [0, 1, 2].map((r) => grid[r][1]); let ev = evalLine(line);
        if (!ev.p && rng() < NUDGE) {
          const hot = (s) => s === 'X' || SEVENS.includes(s);
          const cand = []; for (let r = 0; r < 3; r++) for (const i of [0, 2]) if (hot(grid[r][i])) cand.push([r, i]);
          if (cand.length) {
            const [r, i] = cand[ri(rng, cand.length)]; const ns = (st[r] + (i === 0 ? -1 : 1) + R[r].length) % R[r].length;
            g = cloneGrid(grid); g[r] = col(R[r], ns); line = [0, 1, 2].map((k) => g[k][1]); const ev2 = evalLine(line);
            rnd = { type: 'nudge', reel: r, dir: i === 0 ? 1 : -1, label: 'Nudge!' }; ev = ev2;
          }
        }
        const m = g[3][1]; const mult = /X$/.test(m) ? parseInt(m, 10) : 1;
        const win = ev.p * o.cpl * (ev.p ? mult : 1);
        const out = { grid, stops: st.concat(ms), gridF: g, rnd, wins: ev.p ? [{ l: 0, sym: line.join(','), name: ev.name, n: 3, pay: win, mult, cells: [[0, 1], [1, 1], [2, 1]].concat(mult > 1 ? [[3, 1]] : []) }] : [], win, feats: [] };
        if (m === 'SP') {
          const k = wpick(rng, OUTER.map((x, j) => [j, OW[j]])); const f = { type: 'wheel', label: 'Multiplex Wheel', outer: k, unit: o.cpl };
          if (OUTER[k] === 'UP') { const j = wpick(rng, INNER.map((x, i) => [i, IW[i]])); f.inner = j; f.total = INNER[j] * o.cpl; } else f.total = OUTER[k] * o.cpl;
          out.feats.push(f);
        }
        out.total = out.win + sum(out.feats, (f) => f.total);
        return out;
      }
    });
  }

  // ---------------------------------------------------------------------
  // 7. ARMORED HEIST (high) — 5x3, 10 lines, 1-3 credits per line.
  //    3 vaults on reels 2-4 = Vault Run: drill door after door up a prize ladder until the alarm.
  //    3+ alarms = Getaway Spins: 8 free spins with a multiplier that climbs every spin.
  //    Random: the Inside Man drops 2-4 money-bag wilds.
  // ---------------------------------------------------------------------
  {
    const P = { W: [0, 0, 0, 65, 300, 1750], GB: [0, 0, 0, 35, 140, 700], DI: [0, 0, 0, 26, 95, 350], MB: [0, 0, 0, 17, 60, 260], KY: [0, 0, 0, 13, 35, 140], A: [0, 0, 0, 6, 17, 70], K: [0, 0, 0, 6, 17, 70], Q: [0, 0, 0, 5, 13, 60], J: [0, 0, 0, 5, 13, 60] };
    const mk = (w, al, vt, seed) => strip([['W', w], ['AL', al], ['VT', vt], ['GB', 3], ['DI', 4], ['MB', 4], ['KY', 5], ['A', 6], ['K', 6], ['Q', 7], ['J', 7]], seed);
    const BASE = [mk(0, 2, 0, 81), mk(3, 1, 3, 82), mk(3, 2, 3, 83), mk(3, 1, 3, 84), mk(3, 2, 0, 85)];
    const LADDER = [10, 20, 40, 80, 200, 500, 2000];
    const ADV = [0.6, 0.5, 0.45, 0.35, 0.25, 0.15];
    const ALP = [0, 0, 0, 3, 10, 50];
    const INSIDE = 1 / 25;
    function one(rng, cpl, tb, base, mult) {
      const { grid, stops } = spinGrid(BASE, 3, rng);
      let gF = grid, rnd = null;
      if (base && rng() < INSIDE) {
        gF = cloneGrid(grid); const cand = [];
        for (let r = 1; r < 5; r++) for (let i = 0; i < 3; i++) if (!['AL', 'VT', 'W'].includes(grid[r][i])) cand.push([r, i]);
        shuffle(rng, cand); const k = 2 + ri(rng, 3); const cells = cand.slice(0, k); cells.forEach(([r, i]) => (gF[r][i] = 'W'));
        rnd = { type: 'inside', cells, label: 'Inside Man drops ' + k + ' wilds' };
      }
      const wins = lineWins(gF, LINES3, 10, P, 'W'); wins.forEach((w) => (w.pay *= cpl * mult));
      const al = cellsOf(gF, 'AL'); const vt = cellsOf(gF, 'VT');
      const scat = al.length >= 3 ? { sym: 'AL', n: al.length, pay: ALP[Math.min(5, al.length)] * tb * mult, cells: al } : null;
      return { grid, stops, gridF: gF, rnd, wins, scat, mult, win: sum(wins, (w) => w.pay) + (scat ? scat.pay : 0), al, vt };
    }
    def({
      id: 'slot-heist', rows: 3, reels: 5, lines: LINES3, lineOpts: [10], cplOpts: [1, 2, 3], wild: 'W', pays: P, scatterPays: { AL: ALP }, ladder: LADDER,
      credits: (o) => 10 * o.cpl,
      play(rng, o) {
        const tb = 10 * o.cpl; const b = one(rng, o.cpl, tb, true, 1);
        const out = Object.assign(b, { feats: [] });
        if (reelsWith(b.gridF, 'VT') >= 3) {
          let lv = 0; const path = [];
          while (lv < ADV.length) { const ok = rng() < ADV[lv]; path.push(ok); if (!ok) break; lv++; }
          out.feats.push({ type: 'vault', label: 'Vault Run', path, level: lv, unit: tb, total: LADDER[lv] * tb });
        }
        if (b.al.length >= 3) {
          const spins = []; let tot = 0, left = 8, m = 1, guard = 0;
          while (left > 0 && guard++ < 100) { left--; const s = one(rng, o.cpl, tb, false, m); if (s.al.length >= 3) { left += 4; s.retrig = 4; } tot += s.win; spins.push(s); m++; }
          out.feats.push({ type: 'free', label: 'Getaway Spins', progressive: true, spins, total: tot });
        }
        out.total = out.win + sum(out.feats, (f) => f.total);
        return out;
      }
    });
  }

  const ENGINE = { MACHINES, mulberry, wpick, LINES3, LINES4 };

  if (typeof module === 'object' && module.exports) module.exports = ENGINE;
  if (typeof window === 'undefined' || !window.CW) return;

  // =====================================================================
  // SYMBOL ART — inline SVG, viewBox 0 0 100 100. Gradients live in one shared
  // <svg> defs block mounted with the cabinet (ids prefixed smg-).
  // =====================================================================
  const GRAD = {
    gold: ['#fff3b8', '#f0c85a', '#a8741e'], silver: ['#ffffff', '#c9d3e0', '#6f7f96'], moon: ['#fffbe8', '#e6edf7', '#9fb4cf'],
    red: ['#ff8a7a', '#d8392b', '#7c130c'], jade: ['#b9f5d2', '#2fa86a', '#0d4f32'], steel: ['#eef2f6', '#9aa6b4', '#4a5563'],
    blue: ['#cfe8ff', '#4b8fe0', '#173f86'], green: ['#d8ffb0', '#4fae3c', '#1f5a17'], purple: ['#f1d4ff', '#a65ad6', '#4b1a72'],
    pink: ['#ffe0ea', '#f59bb4', '#c45a7a'], wood: ['#e9b47a', '#a8642e', '#5a3013'], ivory: ['#ffffff', '#f3ead2', '#c9b98e'],
    teal: ['#c9fff7', '#26b5a5', '#0b5048'], orange: ['#ffe2a8', '#f59a2b', '#9a4a07'], ink: ['#5a5f6e', '#262a35', '#0d0f14'],
    rose: ['#ffd6e2', '#e0477a', '#7d1438'], bronze: ['#ffe0b0', '#c4823c', '#5e3510']
  };
  const DEFS = Object.entries(GRAD).map(([k, [a, b, c]]) => `<linearGradient id="smg-${k}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${a}"/><stop offset=".5" stop-color="${b}"/><stop offset="1" stop-color="${c}"/></linearGradient>`).join('') +
    '<radialGradient id="smg-glow"><stop offset="0" stop-color="#fff" stop-opacity=".9"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient>';
  const svg = (inner, cls = '') => `<svg viewBox="0 0 100 100" class="sm-svg ${cls}" aria-hidden="true">${inner}</svg>`;
  const F = (g) => `url(#smg-${g})`;
  const badge = (t, bg, fg, y = 74) => `<rect x="11" y="${y}" width="78" height="19" rx="5" fill="${bg}" stroke="${fg}" stroke-width="1.6"/><text x="50" y="${y + 14.5}" text-anchor="middle" font-family="Instrument Sans,Arial,sans-serif" font-weight="700" font-size="${t.length > 5 ? 12 : 14}" letter-spacing="${t.length > 5 ? 1 : 2}" fill="${fg}">${t}</text>`;
  const royal = (ch, g, ink = '#10131c') => svg(`<text x="50" y="${ch === '10' ? 70 : 72}" text-anchor="middle" font-family="Gloock,Georgia,serif" font-size="${ch === '10' ? 54 : 66}" fill="${F(g)}" stroke="${ink}" stroke-width="3.5" paint-order="stroke" ${ch === '10' ? 'letter-spacing="-4"' : ''}>${ch}</text>`);
  const valText = (t, y = 60, col = '#5a3a06', sz) => `<text x="50" y="${y}" text-anchor="middle" font-family="IBM Plex Mono,monospace" font-weight="600" font-size="${sz || (t.length > 5 ? 15 : t.length > 3 ? 19 : 24)}" fill="${col}" stroke="#fff6d0" stroke-width="2.5" paint-order="stroke">${t}</text>`;
  const diamond = `<path d="M50 88 L12 40 L27 18 L73 18 L88 40Z" fill="${F('blue')}" stroke="#e8f6ff" stroke-width="2"/><path d="M12 40 H88 M27 18 L38 40 L50 88 L62 40 L73 18 M38 40 L50 18 L62 40" stroke="#e8f6ff" stroke-width="1.6" fill="none" opacity=".8"/>`;

  const ART = {
    'slot-ridge': {
      W: () => svg(`<circle cx="50" cy="40" r="30" fill="url(#smg-glow)" opacity=".5"/><circle cx="50" cy="40" r="26" fill="${F('moon')}" stroke="#dff0ff" stroke-width="2"/><circle cx="41" cy="33" r="5" fill="#a9bad3" opacity=".7"/><circle cx="60" cy="47" r="7" fill="#a9bad3" opacity=".55"/><circle cx="57" cy="27" r="3" fill="#a9bad3" opacity=".7"/>` + badge('WILD', '#0d1838', '#cfe6ff')),
      S: () => svg(`<rect x="30" y="8" width="40" height="22" rx="3" fill="${F('red')}" stroke="#ffd9a0" stroke-width="2"/><rect x="26" y="30" width="48" height="20" rx="3" fill="${F('teal')}" stroke="#ffd9a0" stroke-width="2"/><rect x="30" y="50" width="40" height="22" rx="3" fill="${F('orange')}" stroke="#ffd9a0" stroke-width="2"/><path d="M14 36 L26 32 L26 46 Z M86 36 L74 32 L74 46Z" fill="${F('orange')}"/><g fill="#1a1010"><circle cx="42" cy="18" r="3"/><circle cx="58" cy="18" r="3"/><rect x="38" y="37" width="8" height="5"/><rect x="54" y="37" width="8" height="5"/><circle cx="42" cy="59" r="3"/><circle cx="58" cy="59" r="3"/><rect x="44" y="65" width="12" height="3"/></g>` + badge('BONUS', '#5a1208', '#ffd9a0', 76)),
      WO: () => svg(`<path d="M50 90 L33 70 L23 46 L19 10 L38 30 L50 26 L62 30 L81 10 L77 46 L67 70Z" fill="${F('silver')}" stroke="#2a3346" stroke-width="2.5"/><path d="M24 16 L34 30 L27 36Z M76 16 L66 30 L73 36Z" fill="#6a7487"/><path d="M50 50 L40 74 L50 90 L60 74Z" fill="#eef3fa"/><path d="M35 48 L45 46 L43 51Z M65 48 L55 46 L57 51Z" fill="#ffc531" stroke="#1d2433" stroke-width="1"/><ellipse cx="50" cy="76" rx="6" ry="4.5" fill="#1d2433"/>`),
      EL: () => svg(`<path d="M44 44 C34 30 28 26 20 10 M30 25 L16 24 M36 33 L24 40 M56 44 C66 30 72 26 80 10 M70 25 L84 24 M64 33 L76 40" stroke="#efe0bd" stroke-width="5" stroke-linecap="round" fill="none"/><ellipse cx="31" cy="50" rx="9" ry="5" fill="#8a5a33" transform="rotate(-25 31 50)"/><ellipse cx="69" cy="50" rx="9" ry="5" fill="#8a5a33" transform="rotate(25 69 50)"/><path d="M50 90 C38 82 37 64 39 52 L45 42 L55 42 L61 52 C63 64 62 82 50 90Z" fill="${F('wood')}" stroke="#3a2010" stroke-width="2"/><circle cx="44" cy="56" r="2.6" fill="#140b05"/><circle cx="56" cy="56" r="2.6" fill="#140b05"/><ellipse cx="50" cy="83" rx="6" ry="4" fill="#2a1608"/>`),
      HK: () => svg(`<path d="M50 34 L6 22 L20 42 L8 50 L32 54 L42 70 L50 90 L58 70 L68 54 L92 50 L80 42 L94 22Z" fill="${F('bronze')}" stroke="#3a1e08" stroke-width="2"/><path d="M20 42 L44 50 M80 42 L56 50" stroke="#3a1e08" stroke-width="1.5"/><circle cx="50" cy="36" r="10" fill="#fbf6ea" stroke="#3a1e08" stroke-width="2"/><path d="M50 40 L57 44 L50 48Z" fill="#f4b81c"/><circle cx="47" cy="34" r="1.8" fill="#000"/>`),
      PN: () => svg(`<rect x="45" y="74" width="10" height="16" fill="#5a3013"/><path d="M50 8 L70 34 L60 34 L76 54 L64 54 L82 76 L18 76 L36 54 L24 54 L40 34 L30 34Z" fill="${F('green')}" stroke="#10350d" stroke-width="2"/><path d="M50 8 L58 19 L42 19Z M40 34 L60 34 L56 38 L44 38Z" fill="#fff" opacity=".85"/>`),
      A: () => royal('A', 'blue'), K: () => royal('K', 'teal'), Q: () => royal('Q', 'purple'), J: () => royal('J', 'orange'), T: () => royal('10', 'silver')
    },
    'slot-barn': {
      W: () => svg(`<path d="M12 46 L50 14 L88 46 L88 70 L12 70Z" fill="${F('red')}" stroke="#fff" stroke-width="3"/><path d="M50 14 L50 26" stroke="#fff" stroke-width="2"/><rect x="38" y="44" width="24" height="26" fill="#7c130c" stroke="#fff" stroke-width="2"/><path d="M38 44 L62 70 M62 44 L38 70" stroke="#fff" stroke-width="2"/><circle cx="50" cy="32" r="5" fill="#fff4c2" stroke="#fff" stroke-width="1.5"/>` + badge('WILD', '#7c130c', '#fff2c8')),
      CO: () => svg(`<path d="M24 26 C14 18 14 8 22 6 M76 26 C86 18 86 8 78 6" stroke="#efe0bd" stroke-width="5" stroke-linecap="round" fill="none"/><ellipse cx="22" cy="38" rx="10" ry="6" fill="#d6d0c8" transform="rotate(-20 22 38)"/><ellipse cx="78" cy="38" rx="10" ry="6" fill="#d6d0c8" transform="rotate(20 78 38)"/><ellipse cx="50" cy="46" rx="26" ry="30" fill="#fbfaf7" stroke="#2a2a2a" stroke-width="2"/><path d="M30 30 C38 26 42 36 36 42 C30 44 26 36 30 30Z M62 50 C70 46 76 52 72 60 C66 62 60 56 62 50Z" fill="#1e1e1e"/><ellipse cx="50" cy="68" rx="20" ry="13" fill="${F('pink')}" stroke="#7a3a4a" stroke-width="1.5"/><ellipse cx="43" cy="68" rx="3" ry="4" fill="#7a3a4a"/><ellipse cx="57" cy="68" rx="3" ry="4" fill="#7a3a4a"/><circle cx="40" cy="44" r="3.4" fill="#111"/><circle cx="60" cy="44" r="3.4" fill="#111"/>` + `<text x="50" y="96" text-anchor="middle" font-family="Instrument Sans,Arial" font-weight="700" font-size="11" fill="#fff2c8" letter-spacing="1">MOO</text>`),
      HE: () => svg(`<path d="M48 18 C48 8 56 8 56 14 C58 6 66 8 64 16 C70 14 70 22 64 24Z" fill="#e0261b"/><path d="M26 80 C10 60 24 34 44 34 C42 24 50 18 58 20 C70 22 72 36 66 42 C84 46 90 66 76 80Z" fill="#fffdf6" stroke="#3a2a1a" stroke-width="2"/><path d="M68 30 L80 34 L68 38Z" fill="#f4b81c" stroke="#7a5000" stroke-width="1"/><path d="M64 40 C66 48 60 50 60 44Z" fill="#e0261b"/><circle cx="60" cy="29" r="2.8" fill="#111"/><path d="M34 54 C44 60 56 60 62 52" stroke="#c8bba6" stroke-width="3" fill="none"/><path d="M40 80 L38 90 M56 80 L58 90" stroke="#f4b81c" stroke-width="3"/>`),
      PG: () => svg(`<path d="M22 30 L26 8 L42 22Z M78 30 L74 8 L58 22Z" fill="#e88aa2" stroke="#9a3a56" stroke-width="2"/><circle cx="50" cy="48" r="32" fill="${F('pink')}" stroke="#9a3a56" stroke-width="2"/><ellipse cx="50" cy="58" rx="15" ry="11" fill="#e27d96" stroke="#9a3a56" stroke-width="2"/><ellipse cx="45" cy="58" rx="2.8" ry="4.2" fill="#7a2440"/><ellipse cx="55" cy="58" rx="2.8" ry="4.2" fill="#7a2440"/><circle cx="38" cy="40" r="3.6" fill="#111"/><circle cx="62" cy="40" r="3.6" fill="#111"/><circle cx="30" cy="54" r="4" fill="#f27a9a" opacity=".6"/><circle cx="70" cy="54" r="4" fill="#f27a9a" opacity=".6"/>`),
      TR: () => svg(`<rect x="14" y="44" width="50" height="22" rx="3" fill="${F('green')}" stroke="#10350d" stroke-width="2"/><path d="M40 44 L44 20 L66 20 L70 44Z" fill="#cfeaff" stroke="#10350d" stroke-width="2"/><rect x="64" y="38" width="22" height="28" rx="3" fill="${F('green')}" stroke="#10350d" stroke-width="2"/><rect x="22" y="28" width="5" height="16" fill="#333"/><circle cx="68" cy="70" r="17" fill="#1b1b1b" stroke="#444" stroke-width="3"/><circle cx="68" cy="70" r="7" fill="#f4c21c"/><circle cx="26" cy="74" r="11" fill="#1b1b1b" stroke="#444" stroke-width="3"/><circle cx="26" cy="74" r="4" fill="#f4c21c"/>`),
      CN: () => svg(`<path d="M50 90 C30 80 22 56 30 40 C40 64 46 80 50 90Z M50 90 C70 80 78 56 70 40 C60 64 54 80 50 90Z" fill="${F('green')}" stroke="#10350d" stroke-width="1.5"/><ellipse cx="50" cy="44" rx="15" ry="36" fill="${F('gold')}" stroke="#8a5a10" stroke-width="2"/><path d="M38 24 H62 M36 34 H64 M36 44 H64 M36 54 H64 M38 64 H62 M44 10 V78 M56 10 V78" stroke="#b07a18" stroke-width="1.4" opacity=".75"/>`),
      PL: () => svg(`<path d="M24 22 C24 0 76 0 76 22" stroke="#6b7685" stroke-width="4" fill="none"/><path d="M20 28 L80 28 L72 88 L28 88Z" fill="${F('steel')}" stroke="#39424e" stroke-width="2.5"/><ellipse cx="50" cy="28" rx="30" ry="7" fill="#fdfdf8" stroke="#39424e" stroke-width="2"/><path d="M24 50 H76 M26 70 H74" stroke="#5a6472" stroke-width="2"/>`),
      A: () => royal('A', 'red'), K: () => royal('K', 'blue'), Q: () => royal('Q', 'green'), J: () => royal('J', 'orange'), T: () => royal('10', 'purple')
    },
    'slot-molly': {
      W: () => svg(`<path d="M60 22 C74 4 92 10 86 24 C80 18 70 18 62 28Z" fill="${F('pink')}" stroke="#7d1438" stroke-width="1.5"/><ellipse cx="50" cy="56" rx="40" ry="10" fill="#3d1660" stroke="#e8c463" stroke-width="2"/><path d="M26 56 C26 24 74 24 74 56Z" fill="${F('purple')}" stroke="#2a0f44" stroke-width="2"/><rect x="26" y="44" width="48" height="8" fill="${F('gold')}"/><circle cx="62" cy="48" r="5" fill="#fff" stroke="#e8c463" stroke-width="2"/>` + badge('WILD', '#3d1660', '#ffd76a')),
      C: (v) => svg(`<circle cx="50" cy="50" r="42" fill="${F('gold')}" stroke="#8a5a10" stroke-width="3"/><circle cx="50" cy="50" r="34" fill="none" stroke="#fff3c0" stroke-width="2" stroke-dasharray="3 4" opacity=".8"/>` + (v == null ? '<text x="50" y="66" text-anchor="middle" font-family="Gloock,serif" font-size="46" fill="#8a5a10">$</text>' : valText(v, 58))),
      E: () => svg(`<circle cx="50" cy="50" r="30" fill="none" stroke="#ffd76a" stroke-opacity=".15" stroke-width="2"/>`),
      RG: () => svg(`<circle cx="50" cy="62" r="24" fill="none" stroke="${F('gold')}" stroke-width="8"/><circle cx="50" cy="62" r="24" fill="none" stroke="#8a5a10" stroke-width="1.2"/><path d="M50 46 L34 28 L42 16 L58 16 L66 28Z" fill="${F('blue')}" stroke="#e8f6ff" stroke-width="2"/><path d="M34 28 H66 M42 16 L50 28 L58 16 M50 28 L50 46" stroke="#e8f6ff" stroke-width="1.2"/>`),
      PR: () => svg(`<path d="M16 22 C20 70 80 70 84 22" fill="none" stroke="#b9a9c9" stroke-width="1"/>` + [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((i) => { const t = i / 10; const x = 16 + 68 * t; const y = 22 + 140 * t * (1 - t) * 0.95; return `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${i === 5 ? 9 : 6.5}" fill="${F('ivory')}" stroke="#a89cb8" stroke-width="1"/>`; }).join('') + `<path d="M50 66 L44 80 L50 90 L56 80Z" fill="${F('rose')}" stroke="#fff" stroke-width="1.5"/>`),
      PU: () => svg(`<path d="M34 36 C34 14 66 14 66 36" fill="none" stroke="#e8c463" stroke-width="4"/><path d="M18 40 L82 40 L74 86 L26 86Z" fill="${F('rose')}" stroke="#4a0b22" stroke-width="2"/><path d="M18 40 C30 54 70 54 82 40" fill="none" stroke="#e8c463" stroke-width="3"/><circle cx="50" cy="50" r="5" fill="${F('gold')}" stroke="#8a5a10" stroke-width="1"/>`),
      A: () => royal('A', 'gold', '#3a1450'), K: () => royal('K', 'rose', '#3a1450'), Q: () => royal('Q', 'purple', '#1a0830'), J: () => royal('J', 'teal', '#0b2a28'), T: () => royal('10', 'pink', '#3a1450')
    },
    'slot-vault': {
      W: () => svg(`<circle cx="30" cy="38" r="17" fill="none" stroke="${F('gold')}" stroke-width="8"/><rect x="44" y="34" width="44" height="8" fill="${F('gold')}"/><rect x="72" y="42" width="6" height="12" fill="${F('gold')}"/><rect x="82" y="42" width="6" height="16" fill="${F('gold')}"/><circle cx="30" cy="38" r="5" fill="#2b3a2f"/>` + badge('WILD', '#1a2a1f', '#ffd76a')),
      SF: () => svg(`<rect x="12" y="8" width="76" height="64" rx="5" fill="${F('steel')}" stroke="#262d36" stroke-width="2.5"/><rect x="20" y="15" width="60" height="50" rx="3" fill="#7d8896" stroke="#3d4652" stroke-width="2"/><circle cx="45" cy="40" r="14" fill="${F('ink')}" stroke="#d9dee5" stroke-width="2"/><path d="M45 28 V32 M45 48 V52 M33 40 H37 M53 40 H57" stroke="#d9dee5" stroke-width="2"/><circle cx="45" cy="40" r="4" fill="#d9dee5"/><rect x="66" y="30" width="6" height="20" rx="2" fill="#d9dee5"/>` + badge('BONUS', '#5a1208', '#ffd76a', 76)),
      MY: () => svg(`<rect x="12" y="14" width="76" height="72" rx="8" fill="${F('bronze')}" stroke="#3a1e08" stroke-width="2.5"/><rect x="12" y="38" width="76" height="8" fill="#5e3510"/><text x="50" y="76" text-anchor="middle" font-family="Gloock,serif" font-size="48" fill="#fff2c8" stroke="#3a1e08" stroke-width="2" paint-order="stroke">?</text>`),
      DM: () => svg(diamond),
      CS: () => svg(`<rect x="14" y="54" width="72" height="28" rx="3" fill="#2f7a3c" stroke="#123a18" stroke-width="2"/><rect x="18" y="38" width="72" height="28" rx="3" fill="#3a9148" stroke="#123a18" stroke-width="2" transform="rotate(-6 54 52)"/><rect x="12" y="22" width="72" height="28" rx="3" fill="${F('green')}" stroke="#123a18" stroke-width="2" transform="rotate(4 48 36)"/><rect x="40" y="18" width="12" height="38" fill="#f3ead2" transform="rotate(4 48 36)"/><circle cx="26" cy="38" r="6" fill="none" stroke="#d8ffb0" stroke-width="2" transform="rotate(4 48 36)"/>`),
      GW: () => svg(`<path d="M50 6 C40 6 38 16 50 16 C62 16 60 6 50 6" fill="none" stroke="${F('gold')}" stroke-width="4"/><rect x="45" y="14" width="10" height="8" fill="${F('gold')}"/><circle cx="50" cy="56" r="32" fill="${F('gold')}" stroke="#7a4d10" stroke-width="2"/><circle cx="50" cy="56" r="25" fill="#fffaf0"/><path d="M50 56 V38 M50 56 L62 62" stroke="#222" stroke-width="3" stroke-linecap="round"/><circle cx="50" cy="56" r="2.5" fill="#222"/>`),
      A: () => royal('A', 'green'), K: () => royal('K', 'steel'), Q: () => royal('Q', 'gold'), J: () => royal('J', 'teal'), T: () => royal('10', 'bronze')
    },
    'slot-jade': {
      W: () => svg(`<rect x="16" y="6" width="68" height="64" rx="10" fill="${F('jade')}" stroke="#e8c463" stroke-width="3"/><rect x="26" y="16" width="48" height="44" rx="4" fill="none" stroke="#c0201a" stroke-width="3"/><path d="M36 26 H64 V50 H40 V34 H56 V44 H48" fill="none" stroke="#c0201a" stroke-width="4"/>` + badge('WILD', '#7c130c', '#ffd76a')),
      GN: () => svg(`<path d="M50 4 C58 12 60 22 52 30" stroke="#d8392b" stroke-width="7" fill="none" stroke-linecap="round"/><path d="M18 56 C18 26 82 26 82 56 L74 58 C72 40 28 40 26 58Z" fill="${F('gold')}" stroke="#5e3510" stroke-width="2"/><path d="M26 58 C28 40 72 40 74 58 L70 84 L30 84Z" fill="${F('bronze')}" stroke="#3a1e08" stroke-width="2"/><path d="M34 60 H66 M50 46 V84" stroke="#3a1e08" stroke-width="3"/><path d="M30 64 L44 64 M56 64 L70 64" stroke="#111" stroke-width="5"/><circle cx="50" cy="38" r="6" fill="#d8392b" stroke="#ffd76a" stroke-width="2"/>`),
      HS: () => svg(`<path d="M58 8 L66 26 C80 34 88 52 84 66 L74 70 L66 58 L58 62 L56 90 L28 90 C26 70 30 54 38 40 C36 26 46 14 58 8Z" fill="${F('ink')}" stroke="#e8c463" stroke-width="2"/><path d="M58 8 C50 20 40 30 30 46 C26 56 26 72 28 90" stroke="#d8392b" stroke-width="6" fill="none"/><circle cx="66" cy="38" r="3" fill="#ffd76a"/><path d="M78 62 L84 66" stroke="#ffd76a" stroke-width="2"/>`),
      LN: () => svg(`<path d="M50 2 V12" stroke="#e8c463" stroke-width="3"/><rect x="34" y="12" width="32" height="8" rx="2" fill="${F('gold')}"/><ellipse cx="50" cy="48" rx="32" ry="28" fill="${F('red')}" stroke="#5e0a06" stroke-width="2"/><path d="M50 20 V76 M34 24 C26 40 26 56 34 72 M66 24 C74 40 74 56 66 72" stroke="#ffb35a" stroke-width="1.6" fill="none"/><rect x="34" y="74" width="32" height="8" rx="2" fill="${F('gold')}"/><path d="M50 82 V96 M46 84 V94 M54 84 V94" stroke="#d8392b" stroke-width="2.5"/>`),
      FN: () => svg(`<path d="M50 84 L8 44 A58 58 0 0 1 92 44Z" fill="${F('rose')}" stroke="#5e0a06" stroke-width="2"/>` + [0, 1, 2, 3, 4, 5, 6].map((i) => { const a = Math.PI * (1.25 + i * 0.5 / 6); const x = 50 + 58 * Math.cos(a), y = 84 + 58 * Math.sin(a); return `<path d="M50 84 L${x.toFixed(1)} ${y.toFixed(1)}" stroke="#ffd76a" stroke-width="1.6"/>`; }).join('') + `<circle cx="50" cy="84" r="4" fill="${F('gold')}"/><path d="M28 40 C40 30 60 30 72 40" stroke="#fff" stroke-width="2" fill="none" opacity=".7"/>`),
      IG: (v) => svg(`<ellipse cx="50" cy="40" rx="20" ry="13" fill="${F('gold')}" stroke="#7a4d10" stroke-width="2"/><path d="M8 40 C14 60 86 60 92 40 L80 70 L20 70Z" fill="${F('gold')}" stroke="#7a4d10" stroke-width="2.5"/>` + (v == null ? '' : v === 'WHEEL' ? `<circle cx="50" cy="82" r="11" fill="#c0201a" stroke="#ffd76a" stroke-width="2"/><path d="M50 71 V93 M39 82 H61 M42 74 L58 90 M58 74 L42 90" stroke="#ffd76a" stroke-width="1.5"/>` : valText(v, 92, '#7c130c'))),
      CL: () => svg(`<circle cx="50" cy="42" r="36" fill="${F('red')}" stroke="#ffd76a" stroke-width="3"/><path d="M26 50 C26 24 74 24 74 50 L66 52 C64 38 36 38 34 52Z" fill="${F('gold')}" stroke="#5e3510" stroke-width="1.5"/><path d="M50 12 C56 16 56 22 52 26" stroke="#fff" stroke-width="4" fill="none"/><path d="M34 52 C36 40 64 40 66 52 L62 66 L38 66Z" fill="${F('gold')}" stroke="#5e3510" stroke-width="1.5"/>` + badge('COLLECT', '#7c130c', '#ffd76a', 76)),
      A: () => royal('A', 'jade'), K: () => royal('K', 'red'), Q: () => royal('Q', 'gold'), J: () => royal('J', 'blue'), T: () => royal('10', 'purple')
    },
    'slot-multiplex': {
      X: () => svg(`<path d="${(() => { let d = ''; for (let i = 0; i < 16; i++) { const a = i * Math.PI / 8 - Math.PI / 2; const r = i % 2 ? 26 : 44; d += (i ? 'L' : 'M') + (50 + r * Math.cos(a)).toFixed(1) + ' ' + (46 + r * Math.sin(a)).toFixed(1); } return d + 'Z'; })()}" fill="${F('gold')}" stroke="#5e3510" stroke-width="2"/><text x="50" y="62" text-anchor="middle" font-family="Gloock,serif" font-size="44" fill="#c0201a" stroke="#fff6d0" stroke-width="2.5" paint-order="stroke">X</text>` + badge('WILD', '#1a0b0b', '#ffd76a', 78)),
      R7: () => svg(`<text x="50" y="84" text-anchor="middle" font-family="Gloock,Georgia,serif" font-size="96" fill="${F('red')}" stroke="#2a0503" stroke-width="4" paint-order="stroke">7</text>`),
      B7: () => svg(`<text x="50" y="84" text-anchor="middle" font-family="Gloock,Georgia,serif" font-size="96" fill="${F('blue')}" stroke="#0a1530" stroke-width="4" paint-order="stroke">7</text>`),
      W7: () => svg(`<text x="50" y="84" text-anchor="middle" font-family="Gloock,Georgia,serif" font-size="96" fill="${F('ivory')}" stroke="#8a1b12" stroke-width="4" paint-order="stroke">7</text>`),
      B3: () => svg([16, 40, 64].map((y) => `<rect x="12" y="${y}" width="76" height="20" rx="4" fill="${F('ink')}" stroke="#d9dee5" stroke-width="1.5"/><text x="50" y="${y + 15.5}" text-anchor="middle" font-family="Instrument Sans,Arial" font-weight="700" font-size="15" letter-spacing="3" fill="#fff">BAR</text>`).join('')),
      B2: () => svg([28, 52].map((y) => `<rect x="12" y="${y}" width="76" height="20" rx="4" fill="${F('red')}" stroke="#ffd9d0" stroke-width="1.5"/><text x="50" y="${y + 15.5}" text-anchor="middle" font-family="Instrument Sans,Arial" font-weight="700" font-size="15" letter-spacing="3" fill="#fff">BAR</text>`).join('')),
      B1: () => svg(`<rect x="12" y="38" width="76" height="24" rx="4" fill="${F('blue')}" stroke="#e0efff" stroke-width="1.5"/><text x="50" y="56" text-anchor="middle" font-family="Instrument Sans,Arial" font-weight="700" font-size="17" letter-spacing="3" fill="#fff">BAR</text>`),
      CH: () => svg(`<path d="M34 64 C38 40 48 24 66 12 M66 64 C64 40 64 24 66 12" stroke="#2d7a24" stroke-width="4" fill="none"/><path d="M66 12 C76 8 86 14 84 22 C76 22 70 18 66 12Z" fill="#4fae3c"/><circle cx="32" cy="70" r="16" fill="${F('red')}" stroke="#4a0805" stroke-width="2"/><circle cx="66" cy="70" r="16" fill="${F('red')}" stroke="#4a0805" stroke-width="2"/><circle cx="27" cy="64" r="4" fill="#fff" opacity=".6"/><circle cx="61" cy="64" r="4" fill="#fff" opacity=".6"/>`),
      '-': () => svg(''),
      '2X': () => svg(`<circle cx="50" cy="50" r="38" fill="${F('blue')}" stroke="#e0efff" stroke-width="3"/>` + valText('2X', 62, '#0a1530', 34)),
      '3X': () => svg(`<circle cx="50" cy="50" r="38" fill="${F('green')}" stroke="#eaffd8" stroke-width="3"/>` + valText('3X', 62, '#123a18', 34)),
      '5X': () => svg(`<circle cx="50" cy="50" r="38" fill="${F('purple')}" stroke="#f1d4ff" stroke-width="3"/>` + valText('5X', 62, '#2a0f44', 34)),
      '10X': () => svg(`<circle cx="50" cy="50" r="40" fill="${F('red')}" stroke="#ffd76a" stroke-width="3"/>` + valText('10X', 61, '#4a0805', 28)),
      SP: () => svg(`<circle cx="50" cy="44" r="34" fill="${F('gold')}" stroke="#5e3510" stroke-width="2"/>` + [0, 1, 2, 3, 4, 5, 6, 7].map((i) => `<path d="M50 44 L${(50 + 32 * Math.cos(i * Math.PI / 4)).toFixed(1)} ${(44 + 32 * Math.sin(i * Math.PI / 4)).toFixed(1)}" stroke="#7c130c" stroke-width="2"/>`).join('') + `<circle cx="50" cy="44" r="8" fill="#c0201a" stroke="#fff" stroke-width="2"/>` + badge('SPIN', '#7c130c', '#ffd76a', 76))
    },
    'slot-heist': {
      W: () => svg(`<rect x="8" y="22" width="60" height="40" rx="4" fill="${F('steel')}" stroke="#20262e" stroke-width="2.5"/><path d="M68 32 L82 32 L92 46 L92 62 L68 62Z" fill="${F('steel')}" stroke="#20262e" stroke-width="2.5"/><path d="M72 36 L80 36 L86 46 L72 46Z" fill="#9fd3ff"/><rect x="18" y="32" width="40" height="18" rx="2" fill="none" stroke="#20262e" stroke-width="2"/><text x="38" y="46" text-anchor="middle" font-family="Instrument Sans,Arial" font-weight="700" font-size="11" fill="#20262e">$$$</text><circle cx="24" cy="64" r="8" fill="#111" stroke="#666" stroke-width="2"/><circle cx="78" cy="64" r="8" fill="#111" stroke="#666" stroke-width="2"/>` + badge('WILD', '#0b2a28', '#7ff2e0', 76)),
      AL: () => svg(`<path d="M18 30 L8 22 M82 30 L92 22 M14 48 H4 M86 48 H96" stroke="#ffd76a" stroke-width="3" stroke-linecap="round"/><path d="M50 10 C30 10 26 30 26 46 L20 60 L80 60 L74 46 C74 30 70 10 50 10Z" fill="${F('red')}" stroke="#4a0805" stroke-width="2.5"/><circle cx="50" cy="64" r="7" fill="${F('gold')}" stroke="#5e3510" stroke-width="1.5"/>` + badge('ALARM', '#4a0805', '#ffd76a', 76)),
      VT: () => svg(`<circle cx="50" cy="42" r="36" fill="${F('steel')}" stroke="#20262e" stroke-width="3"/><circle cx="50" cy="42" r="27" fill="#6d7886" stroke="#20262e" stroke-width="2"/>` + [0, 1, 2, 3, 4, 5].map((i) => { const a = i * Math.PI / 3; return `<path d="M50 42 L${(50 + 22 * Math.cos(a)).toFixed(1)} ${(42 + 22 * Math.sin(a)).toFixed(1)}" stroke="#e7ecf2" stroke-width="4" stroke-linecap="round"/>`; }).join('') + `<circle cx="50" cy="42" r="7" fill="${F('gold')}" stroke="#20262e" stroke-width="1.5"/>` + badge('VAULT', '#20262e', '#ffd76a', 78)),
      GB: () => svg(`<path d="M10 82 L18 64 L48 64 L56 82Z M44 82 L52 64 L82 64 L90 82Z" fill="${F('gold')}" stroke="#6b4206" stroke-width="2"/><path d="M27 62 L35 44 L65 44 L73 62Z" fill="${F('gold')}" stroke="#6b4206" stroke-width="2"/><path d="M38 26 L44 34 M60 22 L58 32 M74 30 L68 36" stroke="#fff6c0" stroke-width="2.5" stroke-linecap="round"/>`),
      DI: () => svg(diamond),
      MB: () => svg(`<path d="M38 20 L44 8 L56 8 L62 20Z" fill="#b08a55" stroke="#4a3416" stroke-width="2"/><path d="M38 22 C10 40 14 90 50 90 C86 90 90 40 62 22Z" fill="${F('wood')}" stroke="#4a3416" stroke-width="2.5"/><rect x="36" y="18" width="28" height="6" rx="2" fill="${F('gold')}"/><text x="50" y="74" text-anchor="middle" font-family="Gloock,serif" font-size="36" fill="#fff2c8" stroke="#4a3416" stroke-width="1.5" paint-order="stroke">$</text>`),
      KY: () => svg(`<rect x="10" y="22" width="80" height="54" rx="6" fill="${F('teal')}" stroke="#0b2a28" stroke-width="2.5"/><rect x="18" y="34" width="18" height="14" rx="2" fill="${F('gold')}" stroke="#6b4206" stroke-width="1"/><path d="M10 60 H90" stroke="#0b2a28" stroke-width="6"/><circle cx="72" cy="40" r="7" fill="#fff" opacity=".85"/>`),
      A: () => royal('A', 'gold'), K: () => royal('K', 'teal'), Q: () => royal('Q', 'red'), J: () => royal('J', 'steel')
    }
  };

  // =====================================================================
  // FLOOR CONFIG — names, themes, denominations, rules text
  // =====================================================================
  const CWm = window.CW; const r2 = CWm.r2;
  const NAMES = {
    W: 'Wild', S: 'Totem', WO: 'Wolf', EL: 'Elk', HK: 'Hawk', PN: 'Pine', A: 'Ace', K: 'King', Q: 'Queen', J: 'Jack', T: 'Ten',
    CO: 'Cow', HE: 'Hen', PG: 'Pig', TR: 'Tractor', CN: 'Corn', PL: 'Milk pail', C: 'Coin', RG: 'Ring', PR: 'Pearls', PU: 'Purse',
    SF: 'Safe', MY: 'Lockbox', DM: 'Diamond', CS: 'Cash stack', GW: 'Gold watch', GN: 'General', HS: 'War horse', LN: 'Lantern', FN: 'Fan',
    IG: 'Ingot', CL: 'Collector', AL: 'Alarm', VT: 'Vault', GB: 'Gold bars', DI: 'Diamond', MB: 'Money bag', KY: 'Keycard',
    X: 'Multiplex wild', R7: 'Red 7', B7: 'Blue 7', W7: 'White 7', B3: 'Triple bar', B2: 'Double bar', B1: 'Single bar', CH: 'Cherry'
  };
  const nm = (id, s) => (id === 'slot-ridge' && s === 'W' ? 'Moon wild' : id === 'slot-barn' && s === 'W' ? 'Barn wild' : id === 'slot-molly' && s === 'W' ? 'Hat wild' : id === 'slot-vault' && s === 'W' ? 'Key wild' : id === 'slot-jade' && s === 'W' ? 'Jade seal wild' : id === 'slot-heist' && s === 'W' ? 'Truck wild' : NAMES[s] || s);
  // Simulated with the engine above, 2M-10M spins each (see report). Shown in How to play.
  const SIM = {
    'slot-ridge': { rtp: '88.4%', hit: '26%', vol: 'Medium', spins: '2,000,000' },
    'slot-barn': { rtp: '90.0%', hit: '28%', vol: 'Low-medium', spins: '4,000,000' },
    'slot-molly': { rtp: '92.6%', hit: '27%', vol: 'High', spins: '20,000,000' },
    'slot-vault': { rtp: '91.8%', hit: '30%', vol: 'Medium-high', spins: '12,000,000' },
    'slot-jade': { rtp: '91.8%', hit: '39%', vol: 'Medium', spins: '12,000,000' },
    'slot-multiplex': { rtp: '95.2%', hit: '12%', vol: 'Very high', spins: '12,000,000' },
    'slot-heist': { rtp: '95.7%', hit: '25%', vol: 'High', spins: '20,000,000' }
  };
  const UI = {
    'slot-ridge': {
      name: 'Howling Ridge', tier: 'penny', marquee: ['#13204a', '#9fd3ff'], glyph: 'RIDGE', denoms: [0.01, 0.02, 0.05], ratio: 0.8,
      blurb: '40 lines of stacked wolves under a wild moon. Three totems call the free spins; a howl can turn a reel wild.',
      tag: 'Stacked wolves · Moonrise free spins · Random howl', theme: { c1: '#13204a', c2: '#9fd3ff', c3: '#0a1230', rb: 'linear-gradient(180deg,#1b2b5c,#0c1736)', tile: 'rgba(160,200,255,.06)' },
      fill: ['WO', 'WO', 'EL', 'HK', 'PN', 'A', 'K', 'Q', 'J', 'T', 'W', 'S'], antic: { sym: 'S', reels: [1, 2, 3], need: 2 },
      how: '<p><b>Moon wilds</b> land stacked on reels 2–5 and substitute for every symbol except the Totem. <b>Wolves</b> land stacked on all reels.</p><p><b>Moonrise Free Spins:</b> a Totem on each of reels 2, 3 and 4 pays 2× the bet and awards 5 free spins on reels loaded with extra stacked moons. Three Totems during free spins add 5 more.</p><p><b>The Howl</b> (random): on any base spin the pack can howl and turn reel 2, 3 or 4 completely wild.</p>'
    },
    'slot-barn': {
      name: 'Barnyard Jamboree', tier: 'penny', marquee: ['#7c1a12', '#ffd23f'], glyph: 'BARN', denoms: [0.01, 0.02, 0.05], ratio: 0.9,
      blurb: 'Three animals, three features, and they can all go off on the same spin. Watch for the farm truck.',
      tag: 'Cow multiplier · Hen egg hunt · Pig free spins · Farm truck', theme: { c1: '#7c1a12', c2: '#ffd23f', c3: '#3a0b07', rb: 'linear-gradient(180deg,#fff6dc,#f2dfae)', tile: 'rgba(120,60,10,.06)' },
      fill: ['TR', 'CN', 'PL', 'A', 'K', 'Q', 'J', 'T', 'CO', 'HE', 'PG', 'W'], antic: { any: ['CO', 'HE', 'PG'], need: 2 }, lightReels: true,
      how: '<p><b>Barn wilds</b> on reels 2–4 substitute for every symbol except the animals.</p><p><b>Cow, Hen and Pig</b> are scatters: 3, 4 or 5 of the same animal anywhere pay 2×, 10× or 50× the bet and set off that animal\'s feature. More than one feature can trigger on a single spin.</p><ul><li><b>Cow · Prize Pail:</b> the whole spin win is multiplied by 2×, 3×, 5× or 10×.</li><li><b>Hen · Egg Hunt:</b> pick 3 of 9 eggs; each holds 1× to 25× the bet.</li><li><b>Pig · Mud Bath:</b> 10 free spins with every win doubled.</li></ul><p><b>Farm truck</b> (random): after a line win the truck can drive by and drop a 2× or 3× on it.</p>'
    },
    'slot-molly': {
      name: 'Moneybags Molly', tier: 'mid', marquee: ['#3d1660', '#ffd76a'], glyph: 'MOLLY', denoms: [0.05, 0.25, 1], ratio: 0.9,
      blurb: 'Gold coins carry cash. Six or more lock in for Hold & Spin with four jackpots, and Molly drops spare coins.',
      tag: 'Hold & Spin · Mini · Minor · Major · Grand', theme: { c1: '#3d1660', c2: '#ffd76a', c3: '#1c0830', rb: 'linear-gradient(180deg,#2c1046,#170626)', tile: 'rgba(255,215,106,.05)' },
      fill: ['C', 'C', 'RG', 'PR', 'PU', 'A', 'K', 'Q', 'J', 'T', 'W'], antic: { coins: 4 }, jackpots: true,
      how: '<p><b>Hat wilds</b> on reels 2–5 substitute for line symbols.</p><p><b>Coins</b> land on any reel showing a cash value (or MINI/MINOR). <b>Six or more coins</b> start <b>Hold & Spin</b>: the coins lock, everything else respins with 3 spins left. Every new coin locks and resets the count to 3. When spins run out, every coin pays. Fill all 15 spots to add the <b>Grand</b>.</p><p>Jackpots (fixed, × total bet): Mini 10×, Minor 25×, Major 100×, Grand 1,000×.</p><p><b>Molly\'s purse</b> (random): when 4 or 5 coins land she can toss in 1–3 more.</p>'
    },
    'slot-vault': {
      name: 'Vault Cracker', tier: 'mid', marquee: ['#123524', '#7ff2a0'], glyph: 'VAULT', denoms: [0.05, 0.25, 1], ratio: 0.9,
      blurb: 'Stacked lockboxes open to the same symbol. Three safes start the pick-a-safe bonus: match three to win.',
      tag: 'Mystery lockboxes · Pick-a-safe bonus · Hidden 2×', theme: { c1: '#123524', c2: '#7ff2a0', c3: '#07160e', rb: 'linear-gradient(180deg,#1d3a2b,#0c1f15)', tile: 'rgba(127,242,160,.05)' },
      fill: ['MY', 'DM', 'CS', 'GW', 'A', 'K', 'Q', 'J', 'T', 'W', 'SF'], antic: { sym: 'SF', reels: [0, 2, 4], need: 2 },
      how: '<p><b>Key wilds</b> on reels 2–5 substitute for line symbols.</p><p><b>Lockboxes</b> land in stacks. After the reels stop, every lockbox opens to the <b>same</b> random symbol, which can be a wild.</p><p><b>Safe Bonus:</b> a Safe on reels 1, 3 and 5 pays 2× the bet, then 12 safes appear. Crack them one at a time; the first prize to show three times is won: 10×, 20×, 50×, 100× or 500× the bet. One safe hides a <b>2×</b> that doubles the prize if found before the match.</p>'
    },
    'slot-jade': {
      name: 'Jade General', tier: 'mid', marquee: ['#6b0f0a', '#ffd76a'], glyph: 'JADE', denoms: [0.05, 0.25, 1], ratio: 0.9,
      blurb: '243 ways. Gold ingots carry prizes; the General on reel 5 collects them all and can spin the Jade Wheel.',
      tag: '243 ways · Ingot collect · Jade Wheel jackpots', theme: { c1: '#6b0f0a', c2: '#ffd76a', c3: '#2a0503', rb: 'linear-gradient(180deg,#2b0d0a,#170504)', tile: 'rgba(255,215,106,.05)' },
      fill: ['GN', 'HS', 'LN', 'FN', 'A', 'K', 'Q', 'J', 'T', 'W', 'IG'], antic: null, jackpots: true, ways: true,
      how: '<p><b>243 ways:</b> any matching symbols on adjacent reels from the left pay, in any row. Pays shown are for a 20-credit bet and are multiplied by the number of ways.</p><p><b>Jade seal wilds</b> on reels 2–4 substitute for line symbols.</p><p><b>Ingot Collect:</b> gold ingots on reels 1–4 carry prizes (× total bet) or a wheel. When the <b>General helmet</b> lands on reel 5, it collects every ingot on screen. Each wheel ingot spins the <b>Jade Wheel</b> for 5× to 50× or a Mini (10×), Minor (30×), Major (150×) or Grand (1,000×).</p><p><b>General\'s Charge</b> (random): every copy of one card symbol on screen becomes a General.</p>'
    },
    'slot-multiplex': {
      name: 'The Multiplex', tier: 'high', marquee: ['#1a0b0b', '#ff4a3a'], glyph: 'MULTI', denoms: [1, 5, 10, 25], ratio: 0.72, classic: true,
      blurb: 'Classic three-reel stepper with a multiplier reel and a two-tier bonus wheel. Multipliers up to 10× and a 2,500× top prize.',
      tag: '3 reels · 10× multiplier reel · Two-tier wheel', theme: { c1: '#1a0b0b', c2: '#ff4a3a', c3: '#0b0404', rb: 'linear-gradient(180deg,#f7f1e4,#fff 45%,#e8dfcc)', tile: 'transparent' },
      fill: ['-', '-', 'B1', 'B2', 'B3', 'CH', 'R7', 'B7', 'W7', 'X'], mfill: ['-', '-', '-', '2X', '3X', '5X', '10X', 'SP'], antic: null, lightReels: true,
      how: '<p>Three reels and one center pay line, plus a <b>multiplier reel</b> on the right. Bet 1, 2 or 3 credits; all pays are per credit.</p><p><b>Multiplier reel:</b> 2×, 3×, 5× or 10× on the line multiplies any win. <b>SPIN</b> on the line spins the <b>Multiplex Wheel</b> (25 to 500 credits per credit). Two UP segments lift you to the inner wheel worth 300 to 2,500 per credit.</p><p>The <b>Multiplex wild</b> substitutes for everything; three of them pay 1,000.</p><p><b>Nudge</b> (random): a 7 or wild resting just above or below the line can nudge onto it.</p>'
    },
    'slot-heist': {
      name: 'Armored Heist', tier: 'high', marquee: ['#0b1f22', '#7ff2e0'], glyph: 'HEIST', denoms: [1, 5, 10, 25], ratio: 0.9,
      blurb: 'Drill up the vault ladder to 2,000× the bet, or run Getaway Spins with a multiplier that climbs every spin.',
      tag: 'Vault Run ladder · Getaway spins to 8×+ · Inside Man', theme: { c1: '#0b1f22', c2: '#7ff2e0', c3: '#040d0e', rb: 'linear-gradient(180deg,#1b2a30,#0b1416)', tile: 'rgba(127,242,224,.05)' },
      fill: ['GB', 'DI', 'MB', 'KY', 'A', 'K', 'Q', 'J', 'W', 'AL', 'VT'], antic: { sym: 'VT', reels: [1, 2, 3], need: 2 },
      how: '<p><b>Truck wilds</b> on reels 2–5 substitute for line symbols.</p><p><b>Vault Run:</b> a Vault on each of reels 2, 3 and 4 starts the run at 10× the bet. The crew drills door after door: each one opened moves up the ladder 10× → 20× → 40× → 80× → 200× → 500× → 2,000×. When the alarm trips, you collect the level you reached.</p><p><b>Getaway Spins:</b> 3 or more Alarms anywhere pay 3×/10×/50× and award 8 free spins. The multiplier starts at 1× and goes up by 1 every spin. 3 Alarms during the spins add 4 more.</p><p><b>Inside Man</b> (random): on a base spin he can drop 2–4 wilds onto reels 2–5.</p>'
    }
  };
  const fmtD = (d) => (d < 1 ? Math.round(d * 100) + '¢' : CWm.money(d));
  const fmtC = (c) => Math.round(c).toLocaleString('en-US');
  function stakesFor(id) {
    const M = MACHINES[id], U = UI[id];
    const lo = M.credits({ lines: M.lineOpts ? M.lineOpts[0] : 1, cpl: M.cplOpts[0] });
    const hi = M.credits({ lines: M.lineOpts ? M.lineOpts[M.lineOpts.length - 1] : 1, cpl: M.cplOpts[M.cplOpts.length - 1] });
    return U.denoms.map((d) => ({ id: String(d), denom: d, label: `${fmtD(d)} denom · bets ${fmtD(r2(lo * d))}–${fmtD(r2(hi * d))}`, min: r2(lo * d), max: r2(hi * d), note: `${lo === hi ? lo : lo + '–' + hi} credits a spin` }));
  }
  function rulesFor(id) {
    const M = MACHINES[id], U = UI[id], A = ART[id], s = SIM[id];
    const ic = (k, v) => A[k] ? `<span style="display:inline-block;width:28px;height:28px;vertical-align:middle;margin-right:6px">${A[k](v).replace('<svg ', '<svg width="28" height="28" ')}</span>` : '';
    let pt = '';
    if (M.classic) {
      const p = M.pay;
      const rows = [['3 Multiplex wilds', p.X, 'X'], ['3 Red 7s', p.R7, 'R7'], ['3 Blue 7s', p.B7, 'B7'], ['3 White 7s', p.W7, 'W7'], ['Any three 7s', p.any7], ['3 Triple bars', p.B3, 'B3'], ['3 Double bars', p.B2, 'B2'], ['3 Single bars', p.B1, 'B1'], ['Any three bars', p.anybar], ['3 Cherries', p.CH3, 'CH'], ['2 Cherries', p.CH2], ['1 Cherry', p.CH1]];
      pt = `<table class="paytable"><tr><th>Line (wild substitutes)</th><th>Pays per credit</th></tr>${rows.map((r) => `<tr><td>${r[2] ? ic(r[2]) : ''}${r[0]}</td><td>${r[1]}</td></tr>`).join('')}</table>`;
    } else {
      const keys = Object.keys(M.pays);
      pt = `<table class="paytable"><tr><th>${M.ways ? 'Symbol (per way, 20-credit bet)' : 'Symbol (per credit per line)'}</th><th style="text-align:right">3</th><th style="text-align:right">4</th><th>5</th></tr>${keys.map((k) => `<tr><td>${ic(k)}${nm(id, k)}</td><td style="text-align:right;font-family:var(--f-mono)">${M.pays[k][3]}</td><td style="text-align:right;font-family:var(--f-mono)">${M.pays[k][4]}</td><td>${M.pays[k][5]}</td></tr>`).join('')}</table>`;
    }
    const bet = M.classic ? 'Bet 1–3 credits on the single line.' : M.ways ? `Bet ${M.cplOpts.map((c) => 20 * c).join(' / ')} credits (243 ways).` : M.lineOpts.length > 1 ? `Play ${M.lineOpts.join(' / ')} lines at ${M.cplOpts.join(' / ')} credits per line.` : `${M.lineOpts[0]} fixed lines at ${M.cplOpts.join(' / ')} credits per line.`;
    return `<h4>How it plays</h4>${U.how}<h4>Betting</h4><p>${bet} The denomination you picked on the floor sets what one credit is worth; the meters show credits and dollars. <b>Max Bet</b> sets the largest bet and spins. Press <b>Space</b> to spin, press Spin again to stop the reels early. <b>Auto</b> plays 10, 25 or 50 spins and can stop on a feature or a big win.</p><h4>Pays</h4>${pt}<p style="color:var(--muted);font-size:.85rem">Wins pay left to right on adjacent reels from reel 1; only the highest win per line is paid. Line wins and scatter wins add.</p><h4>Math</h4><p>Simulated return ${s.rtp} over ${s.spins} spins, hit frequency about ${s.hit}, volatility ${s.vol.toLowerCase()}. Feature and random-feature wins are included.</p>`;
  }

  // =====================================================================
  // CSS (scoped to the seven slot game roots)
  // =====================================================================
  const IDS = Object.keys(UI);
  const PFX = ':is(' + IDS.map((i) => '.g-' + i).join(',') + ')';
  const CSS = `
& .sm { --c1:#222; --c2:#fc6; --c3:#111; --ch: 70px; position: relative; max-width: 780px; margin: 0 auto; display: grid; gap: 10px; padding: 10px; border-radius: 22px;
  background: linear-gradient(180deg, color-mix(in srgb, var(--c1) 85%, white 15%), var(--c1) 30%, var(--c3)); border: 2px solid color-mix(in srgb, var(--c2) 50%, black 50%);
  box-shadow: 0 0 0 4px #0a060c, 0 0 40px color-mix(in srgb, var(--c2) 25%, transparent), 0 30px 60px rgba(0,0,0,.55); user-select: none; -webkit-user-select: none; min-width: 0; }
& .sm-defs { position: absolute; width: 0; height: 0; overflow: hidden; }
& .sm-stage { position: relative; display: grid; gap: 8px; min-width: 0; }
& .sm-top { position: relative; text-align: center; padding: 10px 10px 8px; border-radius: 14px; overflow: hidden;
  background: radial-gradient(ellipse 80% 120% at 50% 0%, color-mix(in srgb, var(--c2) 30%, var(--c1)), var(--c3)); border: 1px solid color-mix(in srgb, var(--c2) 40%, transparent); }
& .sm-bulbs { position: absolute; inset: 4px; border-radius: 10px; pointer-events: none;
  background: radial-gradient(circle, var(--c2) 1.6px, transparent 2.4px) 0 0 / 14px 14px; mask: linear-gradient(#000 0 0) top/100% 6px no-repeat, linear-gradient(#000 0 0) bottom/100% 6px no-repeat;
  -webkit-mask: linear-gradient(#000 0 0) top/100% 6px no-repeat, linear-gradient(#000 0 0) bottom/100% 6px no-repeat; animation: smbulb 1.1s steps(2) infinite; opacity: .9; }
@keyframes smbulb { 50% { background-position: 7px 0; } }
& .sm-title { font-family: var(--f-display); font-size: clamp(1.5rem, 6vw, 2.4rem); line-height: 1.05; color: var(--c2); text-shadow: 0 0 18px color-mix(in srgb, var(--c2) 70%, transparent), 0 2px 0 #000; letter-spacing: .02em; }
& .sm-tag { font-size: .7rem; letter-spacing: .14em; text-transform: uppercase; color: color-mix(in srgb, var(--c2) 60%, white 40%); opacity: .85; margin-top: 2px; }
& .sm-meter { display: flex; flex-wrap: wrap; justify-content: center; gap: 6px; margin-top: 8px; min-height: 26px; }
& .sm-jp { display: grid; padding: 2px 10px; border-radius: 8px; background: rgba(0,0,0,.45); border: 1px solid color-mix(in srgb, var(--c2) 45%, transparent); min-width: 74px; }
& .sm-jp small { font-size: .58rem; letter-spacing: .16em; color: var(--c2); }
& .sm-jp b { font-family: var(--f-mono); font-size: .82rem; color: #fff; }
& .sm-jp.hit { animation: smjp .5s 6 alternate; }
@keyframes smjp { to { background: var(--c2); } }
& .sm-free { display: flex; gap: 10px; align-items: center; justify-content: center; font-family: var(--f-mono); color: #fff; background: rgba(0,0,0,.5); border: 1px solid var(--c2); border-radius: 999px; padding: 3px 14px; font-size: .85rem; }
& .sm-free b { color: var(--c2); }
& .sm-free .mx { font-size: 1.05rem; color: #fff; background: var(--c2); color: #000; border-radius: 6px; padding: 0 6px; }
& .sm-window { position: relative; padding: 8px; border-radius: 14px; background: #050307; box-shadow: inset 0 0 0 2px color-mix(in srgb, var(--c2) 45%, black), inset 0 6px 20px rgba(0,0,0,.8); min-width: 0; }
& .sm-reels { position: relative; display: grid; grid-template-columns: repeat(var(--nr), minmax(0, 1fr)); gap: 4px; }
& .sm-reels.classic { grid-template-columns: 1fr 1fr 1fr .78fr; gap: 6px; }
& .sm-reel { position: relative; height: calc(var(--ch) * var(--rows)); overflow: hidden; border-radius: 8px; background: var(--rb); box-shadow: inset 0 10px 14px -8px rgba(0,0,0,.7), inset 0 -10px 14px -8px rgba(0,0,0,.7); transition: box-shadow .3s; }
& .sm-reel.mreel { background: linear-gradient(180deg,#2a1414,#120707); }
& .sm-reel.antic { box-shadow: inset 0 0 0 3px var(--c2), 0 0 22px var(--c2); animation: smantic .35s infinite alternate; }
@keyframes smantic { to { box-shadow: inset 0 0 0 3px #fff, 0 0 32px var(--c2); } }
& .sm-strip { position: absolute; left: 0; right: 0; top: 0; will-change: transform; }
& .sm-cell { height: var(--ch); display: grid; place-items: center; padding: 6%; position: relative; background: var(--tile); border-bottom: 1px solid rgba(0,0,0,.08); }
& .sm-cell .sm-svg { width: 100%; height: 100%; display: block; overflow: visible; filter: drop-shadow(0 2px 2px rgba(0,0,0,.45)); }
& .light .sm-cell .sm-svg { filter: drop-shadow(0 2px 1px rgba(0,0,0,.25)); }
& .sm-cell.hit { z-index: 2; }
& .sm-cell.hit .sm-svg { animation: smpulse .55s ease-in-out infinite alternate; }
& .sm-cell.hit::after { content: ""; position: absolute; inset: 3px; border-radius: 8px; box-shadow: inset 0 0 0 2px var(--lc, var(--c2)), 0 0 14px var(--lc, var(--c2)); pointer-events: none; }
@keyframes smpulse { from { transform: scale(1); } to { transform: scale(1.12); filter: drop-shadow(0 0 8px #fff) brightness(1.15); } }
& .sm-dim .sm-cell:not(.hit) { filter: brightness(.45) saturate(.6); transition: filter .2s; }
& .sm-cell.locked { background: radial-gradient(circle, color-mix(in srgb, var(--c2) 35%, transparent), transparent 70%); }
& .sm-cell.locked::before { content: ""; position: absolute; inset: 2px; border-radius: 8px; border: 2px solid var(--c2); box-shadow: 0 0 12px var(--c2); }
& .sm-cell.emptyc { background: rgba(0,0,0,.35); }
& .sm-lines { position: absolute; inset: 8px; width: calc(100% - 16px); height: calc(100% - 16px); pointer-events: none; overflow: visible; z-index: 3; }
& .sm-lines polyline { fill: none; stroke-width: 4; stroke-linejoin: round; stroke-linecap: round; filter: drop-shadow(0 0 4px rgba(0,0,0,.9)); stroke-dasharray: 2000; animation: smdraw .5s ease-out both; }
@keyframes smdraw { from { stroke-dashoffset: 2000; } to { stroke-dashoffset: 0; } }
& .sm-payline { position: absolute; left: 4px; right: 4px; top: 50%; height: 0; border-top: 3px solid rgba(220,40,30,.75); z-index: 2; pointer-events: none; box-shadow: 0 0 8px rgba(255,60,40,.6); }
& .sm-over { position: absolute; inset: 0; pointer-events: none; z-index: 5; overflow: hidden; border-radius: 14px; }
& .sm-banner { position: absolute; left: 50%; top: 50%; transform: translate(-50%,-50%); min-width: min(88%, 420px); text-align: center; padding: 14px 18px; border-radius: 16px; z-index: 8; pointer-events: auto; cursor: pointer;
  background: radial-gradient(ellipse at 50% 0%, color-mix(in srgb, var(--c2) 40%, var(--c1)), var(--c3)); border: 2px solid var(--c2); box-shadow: 0 0 40px color-mix(in srgb, var(--c2) 60%, transparent), 0 20px 50px rgba(0,0,0,.7); animation: smban .45s cubic-bezier(.2,1.5,.4,1); }
& .sm-banner h3 { font-family: var(--f-display); font-size: clamp(1.4rem, 6vw, 2.2rem); color: var(--c2); line-height: 1.1; text-shadow: 0 0 16px var(--c2); }
& .sm-banner p { margin: 4px 0 0; color: #fff; font-family: var(--f-mono); font-size: .95rem; }
@keyframes smban { from { transform: translate(-50%,-50%) scale(.3); opacity: 0; } }
& .sm-msg { min-height: 1.6em; text-align: center; font-weight: 600; color: var(--ivory); font-size: .98rem; padding: 2px 6px; }
& .sm-msg.win { color: #ffe9a0; text-shadow: 0 0 10px rgba(255,200,80,.6); }
& .sm-meters { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 6px; }
& .sm-meters > div { display: grid; text-align: center; background: #0a0610; border: 1px solid color-mix(in srgb, var(--c2) 35%, #222); border-radius: 10px; padding: 4px 4px 5px; min-width: 0; }
& .sm-meters small { font-size: .6rem; letter-spacing: .16em; text-transform: uppercase; color: var(--muted); }
& .sm-meters b { font-family: var(--f-mono); font-size: clamp(.95rem, 4vw, 1.3rem); color: #ff5a4a; text-shadow: 0 0 8px rgba(255,80,60,.6); line-height: 1.2; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
& .sm-meters .mw b { color: #7dff9a; text-shadow: 0 0 8px rgba(120,255,150,.6); }
& .sm-meters i { font-style: normal; font-family: var(--f-mono); font-size: .74rem; color: var(--ivory); opacity: .8; }
& .sm-ctrls { display: flex; flex-wrap: wrap; gap: 8px; align-items: stretch; justify-content: center; }
& .sm-step { display: grid; grid-template-columns: auto auto auto; align-items: center; background: #0a0610; border: 1px solid var(--line); border-radius: 10px; overflow: hidden; }
& .sm-step button { background: #241a2c; border: none; width: 34px; height: 100%; min-height: 42px; font-size: 1.1rem; color: var(--ivory); }
& .sm-step button:disabled { opacity: .3; }
& .sm-step span { display: grid; text-align: center; padding: 0 8px; min-width: 64px; line-height: 1.1; }
& .sm-step small { font-size: .56rem; letter-spacing: .14em; text-transform: uppercase; color: var(--muted); }
& .sm-step b { font-family: var(--f-mono); color: #fff; font-size: 1rem; }
& .sm-ctrls .btn { min-height: 42px; }
& .sm-spin { min-width: 112px; font-size: 1.05rem; letter-spacing: .08em; text-transform: uppercase; border-radius: 999px !important; box-shadow: 0 0 18px color-mix(in srgb, var(--c2) 50%, transparent); }
& .sm-spin.stop { background: linear-gradient(180deg,#ff7a6a,#c0392b) !important; color: #fff !important; border-color: #ff9a8a !important; }
& .sm-auto { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; justify-content: center; background: #0a0610; border: 1px solid var(--line); border-radius: 10px; padding: 8px; font-size: .85rem; }
& .sm-auto label { display: flex; gap: 6px; align-items: center; color: var(--muted); }
& .sm-feat { position: absolute; inset: 0; z-index: 9; border-radius: 14px; display: grid; align-content: center; justify-items: center; gap: 10px; padding: 12px; text-align: center;
  background: radial-gradient(ellipse at 50% 30%, color-mix(in srgb, var(--c1) 80%, black), rgba(5,3,8,.96)); border: 2px solid var(--c2); overflow: auto; }
& .sm-picks.eggs { grid-template-columns: repeat(9, minmax(0, 1fr)); width: min(100%, 560px); }
& .sm-picks.safes { grid-template-columns: repeat(6, minmax(0, 1fr)); width: min(100%, 480px); }
& .sm-vrow { display: flex; gap: 14px; align-items: center; justify-content: center; width: 100%; }
& .sm-feat h3 { font-family: var(--f-display); color: var(--c2); font-size: clamp(1.3rem, 5vw, 1.9rem); text-shadow: 0 0 14px var(--c2); }
& .sm-feat .sub { color: var(--ivory); font-size: .9rem; }
& .sm-feat .tot { font-family: var(--f-mono); font-size: 1.2rem; color: #7dff9a; }
& .sm-picks { display: grid; gap: 8px; width: min(100%, 460px); }
& .sm-pick { position: relative; aspect-ratio: 1; border-radius: 12px; border: 2px solid color-mix(in srgb, var(--c2) 60%, black); background: #120c16; padding: 4px; display: grid; place-items: center; perspective: 400px; }
& .sm-pick:hover:not(:disabled) { border-color: #fff; }
& .sm-pick .sm-svg { width: 100%; height: 100%; }
& .sm-pick .pv { position: absolute; inset: 0; display: grid; place-items: center; font-family: var(--f-mono); font-weight: 600; color: #fff; font-size: clamp(.8rem, 3.5vw, 1.1rem); text-shadow: 0 1px 3px #000, 0 0 8px #000; pointer-events: none; }
& .sm-pick.dimp { opacity: .45; }
& .sm-pick.win { box-shadow: 0 0 0 3px #7dff9a, 0 0 18px #7dff9a; }
& .sm-pick .door { transform-origin: left center; transition: transform .5s cubic-bezier(.3,.7,.3,1); }
& .sm-pick.open .door { transform: rotateY(-100deg); }
& .sm-pick .dial { transform-origin: 45px 40px; }
& .sm-ladder { display: grid; gap: 4px; width: min(100%, 360px); }
& .sm-ladder div { display: flex; justify-content: space-between; gap: 8px; padding: 3px 10px; border-radius: 6px; background: rgba(255,255,255,.05); font-family: var(--f-mono); font-size: .85rem; color: var(--muted); }
& .sm-ladder div.on { background: color-mix(in srgb, var(--c2) 30%, transparent); color: #fff; }
& .sm-ladder div.cur { background: var(--c2); color: #000; font-weight: 600; }
& .sm-ladder .pips i { display: inline-block; width: 10px; height: 10px; border-radius: 50%; border: 1px solid var(--c2); margin-left: 3px; }
& .sm-ladder .pips i.f { background: var(--c2); }
& .sm-wheelbox { position: relative; width: min(64vw, 300px); aspect-ratio: 1; }
& .sm-wheelbox svg { width: 100%; height: 100%; }
& .sm-wheelbox .wh { transform-origin: 50% 50%; }
& .sm-wheelbox .ptr { position: absolute; left: 50%; top: -6px; transform: translateX(-50%); width: 0; height: 0; border-left: 14px solid transparent; border-right: 14px solid transparent; border-top: 26px solid #fff; filter: drop-shadow(0 2px 3px #000); z-index: 2; }
& .sm-door { position: relative; width: min(34vw, 190px); flex: none; aspect-ratio: 1; }
& .sm-door svg { width: 100%; height: 100%; }
& .sm-door .spark { position: absolute; width: 6px; height: 6px; border-radius: 50%; background: #ffe27a; box-shadow: 0 0 8px #ffb02a; left: 50%; top: 50%; }
& .sm-feat.alarm { animation: smalarm .25s 6 alternate; }
@keyframes smalarm { to { background: rgba(160,10,10,.9); } }
& .sm-fly { position: absolute; z-index: 7; pointer-events: none; }
& .sm-truck { position: absolute; bottom: 6px; left: 0; width: 34%; max-width: 180px; z-index: 6; }
& .sm-drop { position: absolute; z-index: 7; font-family: var(--f-display); font-size: 2.2rem; color: #fff; background: #c0392b; border: 3px solid #ffd23f; border-radius: 12px; padding: 0 12px; box-shadow: 0 0 20px #ffd23f; }
& .sm-howl { position: absolute; top: 0; bottom: 0; z-index: 6; background: linear-gradient(180deg, rgba(200,230,255,.0), rgba(200,230,255,.55), rgba(200,230,255,0)); border-radius: 8px; }
& .sm-slash { position: absolute; left: -10%; right: -10%; top: 50%; height: 6px; background: linear-gradient(90deg, transparent, #fff, #ff4a3a, transparent); box-shadow: 0 0 20px #ff4a3a; z-index: 7; }
& .sm-fly .sm-svg, & .sm-pick .door .sm-svg { width: 100%; height: 100%; display: block; }
& .sm.in-free .sm-window { box-shadow: inset 0 0 0 2px var(--c2), 0 0 26px color-mix(in srgb, var(--c2) 60%, transparent); }
& .sm-hint { font-size: .75rem; color: var(--muted); text-align: center; }
@media (max-width: 520px) {
  & .sm { padding: 6px; border-radius: 16px; gap: 7px; }
  & .sm-window { padding: 5px; }
  & .sm-lines { inset: 5px; width: calc(100% - 10px); height: calc(100% - 10px); }
  & .sm-reels { gap: 3px; }
  & .sm-step span { min-width: 50px; padding: 0 4px; }
  & .sm-step button { width: 30px; }
  & .sm-ctrls { gap: 6px; }
  & .sm-ctrls .btn { padding: 8px 10px; }
  & .sm-spin { min-width: 96px; flex: 1 1 100%; }
  & .sm-picks.eggs { grid-template-columns: repeat(5, minmax(0, 1fr)); width: min(100%, 300px); }
  & .sm-vrow .sm-ladder div { font-size: .72rem; padding: 2px 6px; }
  & .sm-vrow { gap: 8px; }
  & .sm-feat { padding: 10px 8px; gap: 8px; }
}
`.replace(/&/g, PFX);
  function injectCSS() { if (document.getElementById('st-slots')) return; const st = document.createElement('style'); st.id = 'st-slots'; st.textContent = CSS; document.head.appendChild(st); }

  // =====================================================================
  // CABINET — one shared slot UI that animates engine outcomes
  // =====================================================================
  // Debug hook for tests: window.CW_SLOT_FORCE = 'bonus' | 'random' | 'bigwin' | 'win' | a feature type
  // ('free','hold','safes','collect','wheel','vault','pick','mult') | a random type ('howl','truck','purse',...).
  // Consumed by the next spin.
  function playOrForce(M, rng, o) {
    const f = window.CW_SLOT_FORCE;
    if (!f) return M.play(rng, o);
    window.CW_SLOT_FORCE = null;
    const tb = M.credits(o);
    const ok = (x) => f === 'bonus' ? x.feats.length > 0 : f === 'random' ? !!x.rnd : f === 'bigwin' ? x.total >= 20 * tb : f === 'win' ? x.total > 0 : f === 'lose' ? x.total === 0 :
      x.feats.some((q) => q.type === f) || (x.rnd && x.rnd.type === f) || (f === 'up' && x.feats.some((q) => q.inner != null)) || (f === 'wheels' && x.feats.some((q) => q.wheels && q.wheels.length));
    for (let i = 0; i < 2000000; i++) { const x = M.play(rng, o); if (ok(x)) return x; }
    return M.play(rng, o);
  }
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const TRUCK_SVG = `<svg viewBox="0 0 160 80" style="width:100%;height:auto;display:block" aria-hidden="true"><rect x="70" y="28" width="80" height="30" rx="4" fill="#3a7a2e" stroke="#123" stroke-width="2"/><rect x="74" y="20" width="70" height="10" fill="#c49a5a" stroke="#5a3a10" stroke-width="2"/><path d="M16 58 L16 30 L36 16 L66 16 L70 30 L70 58Z" fill="#c0392b" stroke="#300" stroke-width="2"/><path d="M24 30 L38 20 L58 20 L60 30Z" fill="#cfeaff"/><rect x="8" y="46" width="12" height="8" fill="#ffd23f"/><circle cx="40" cy="62" r="12" fill="#1b1b1b" stroke="#555" stroke-width="3"/><circle cx="120" cy="62" r="12" fill="#1b1b1b" stroke="#555" stroke-width="3"/><circle cx="40" cy="62" r="4" fill="#ccc"/><circle cx="120" cy="62" r="4" fill="#ccc"/></svg>`;
  const EGG = (cracked) => `<svg viewBox="0 0 100 100" class="sm-svg" aria-hidden="true"><ellipse cx="50" cy="88" rx="34" ry="8" fill="#8a5a20" opacity=".6"/>${cracked
    ? `<path d="M22 58 C22 84 78 84 78 58 L70 50 L62 58 L54 48 L46 58 L38 48 L30 58Z" fill="#fffaf0" stroke="#b8a888" stroke-width="2"/><circle cx="50" cy="66" r="10" fill="#ffc531"/>`
    : `<path d="M50 10 C26 10 18 50 22 64 C26 84 74 84 78 64 C82 50 74 10 50 10Z" fill="url(#smg-ivory)" stroke="#b8a888" stroke-width="2"/><ellipse cx="40" cy="34" rx="6" ry="10" fill="#fff" opacity=".8"/>`}</svg>`;
  const SAFE_DOOR = `<svg viewBox="0 0 100 100" class="sm-svg" aria-hidden="true"><rect x="6" y="6" width="88" height="88" rx="8" fill="url(#smg-steel)" stroke="#20262e" stroke-width="3"/><rect x="14" y="14" width="72" height="72" rx="5" fill="#7d8896" stroke="#3d4652" stroke-width="2"/><g class="dial" style="transform-box:fill-box;transform-origin:center"><circle cx="46" cy="50" r="20" fill="url(#smg-ink)" stroke="#d9dee5" stroke-width="2.5"/><path d="M46 32 V37 M46 63 V68 M28 50 H33 M59 50 H64 M34 38 L37 41 M58 38 L55 41" stroke="#d9dee5" stroke-width="2.5"/><circle cx="46" cy="50" r="5" fill="#d9dee5"/></g><rect x="74" y="38" width="7" height="24" rx="2" fill="#d9dee5"/></svg>`;
  const VAULT_DOOR = `<svg viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="50" r="46" fill="url(#smg-steel)" stroke="#20262e" stroke-width="3"/><circle cx="50" cy="50" r="36" fill="#5d6876" stroke="#20262e" stroke-width="2"/>${[0, 1, 2, 3, 4, 5, 6, 7].map((i) => `<circle cx="${(50 + 41 * Math.cos(i * Math.PI / 4)).toFixed(1)}" cy="${(50 + 41 * Math.sin(i * Math.PI / 4)).toFixed(1)}" r="2.5" fill="#20262e"/>`).join('')}<g class="vw" style="transform-box:fill-box;transform-origin:center">${[0, 1, 2, 3, 4, 5].map((i) => `<path d="M50 50 L${(50 + 28 * Math.cos(i * Math.PI / 3)).toFixed(1)} ${(50 + 28 * Math.sin(i * Math.PI / 3)).toFixed(1)}" stroke="#e7ecf2" stroke-width="6" stroke-linecap="round"/>`).join('')}<circle cx="50" cy="50" r="9" fill="url(#smg-gold)" stroke="#20262e" stroke-width="2"/></g></svg>`;

  function wheelSVG(segs, colors, labelFn) {
    const n = segs.length; let s = '';
    for (let k = 0; k < n; k++) {
      const a0 = (k / n) * 2 * Math.PI - Math.PI / 2, a1 = ((k + 1) / n) * 2 * Math.PI - Math.PI / 2;
      const p = (a, r) => (50 + r * Math.cos(a)).toFixed(2) + ' ' + (50 + r * Math.sin(a)).toFixed(2);
      s += `<path d="M50 50 L${p(a0, 48)} A48 48 0 0 1 ${p(a1, 48)}Z" fill="${colors(segs[k], k)}" stroke="#1a0b0b" stroke-width=".6"/>`;
      const am = (a0 + a1) / 2; const deg = (am * 180) / Math.PI + 90;
      s += `<text x="${p(am, 33).split(' ')[0]}" y="${p(am, 33).split(' ')[1]}" transform="rotate(${deg.toFixed(1)} ${p(am, 33)})" text-anchor="middle" dominant-baseline="middle" font-family="IBM Plex Mono,monospace" font-weight="600" font-size="${n > 12 ? (String(labelFn(segs[k])).length > 4 ? 4.3 : 5.2) : 6.5}" fill="#fff" stroke="#000" stroke-width=".8" paint-order="stroke">${labelFn(segs[k])}</text>`;
    }
    return `<svg viewBox="0 0 100 100" class="whsvg" aria-hidden="true"><circle cx="50" cy="50" r="49.5" fill="#1a0b0b" stroke="#ffd76a" stroke-width="1"/>${s}${Array.from({ length: n }, (_, k) => { const a = (k / n) * 2 * Math.PI - Math.PI / 2; return `<circle cx="${(50 + 46 * Math.cos(a)).toFixed(2)}" cy="${(50 + 46 * Math.sin(a)).toFixed(2)}" r="1.3" fill="#fff6c0"/>`; }).join('')}<circle cx="50" cy="50" r="9" fill="url(#smg-gold)" stroke="#5e3510"/></svg>`;
  }

  function mount(id, root, ctx) {
    injectCSS();
    const M = MACHINES[id], U = UI[id], A = ART[id], th = U.theme;
    const denom = ctx.stake.denom || +ctx.stake.id;
    const R = M.reels, ROWS = M.rows;
    const pace = () => (CWm.turbo ? 0.45 : 1);
    const T = (ms) => sleep(ms * pace());
    let lines = M.lineOpts ? M.lineOpts[M.lineOpts.length - 1] : 1, cpl = M.cplOpts[0];
    let spinning = false, inFeat = false, dead = false, auto = 0, cycleT = null, anims = [], tbNow = M.credits({ lines, cpl }), winC = 0;
    let stopF = true, stopB = true;
    const shown = [], shownV = [];
    const cache = {};
    const art = (s, v) => { const k = s + '|' + (v == null ? '' : v); return cache[k] || (cache[k] = A[s] ? A[s](v) : ''); };
    const cellHTML = (s, v) => `<div class="sm-cell" data-s="${s}">${art(s, v)}</div>`;
    const lab = (v) => (v == null ? null : typeof v === 'number' ? fmtC(v * tbNow) : v);
    const fillVal = (s) => (s === 'C' || s === 'IG' ? lab([0.5, 1, 2, 5][Math.floor(Math.random() * 4)]) : null);
    const cplLabel = M.classic ? 'Credits' : M.ways ? 'Bet' : 'Bet / line';
    const step = (k, l) => `<div class="sm-step" data-k="${k}"><button type="button" data-d="-1" aria-label="Lower ${l}">−</button><span><small>${l}</small><b></b></span><button type="button" data-d="1" aria-label="Raise ${l}">+</button></div>`;

    root.innerHTML = `<div class="sm ${U.lightReels ? 'light' : ''}" style="--c1:${th.c1};--c2:${th.c2};--c3:${th.c3};--rb:${th.rb};--tile:${th.tile};--nr:${R};--rows:${ROWS}">
      <svg class="sm-defs" aria-hidden="true" focusable="false"><defs>${DEFS}</defs></svg>
      <div class="sm-stage">
        <div class="sm-top"><div class="sm-bulbs"></div><div class="sm-title">${U.name}</div><div class="sm-tag">${U.tag}</div><div class="sm-meter"></div></div>
        <div class="sm-window"><div class="sm-reels ${M.classic ? 'classic' : ''}">${Array.from({ length: R }, (_, r) => `<div class="sm-reel ${M.classic && r === 3 ? 'mreel' : ''}"><div class="sm-strip"></div></div>`).join('')}${M.classic ? '<div class="sm-payline"></div>' : ''}</div><svg class="sm-lines" aria-hidden="true"></svg><div class="sm-over"></div></div>
        <div class="sm-feat" hidden></div>
      </div>
      <div class="sm-msg" aria-live="polite"></div>
      <div class="sm-meters"><div><small>Credits</small><b class="m-c">0</b><i class="m-cd"></i></div><div><small>Bet</small><b class="m-b">0</b><i class="m-bd"></i></div><div class="mw"><small>Win</small><b class="m-w">0</b><i class="m-wd">$0</i></div></div>
      <div class="sm-ctrls">${M.lineOpts && M.lineOpts.length > 1 ? step('lines', 'Lines') : ''}${step('cpl', cplLabel)}<button class="btn sm-max" type="button">Max bet</button><button class="btn sm-autob" type="button" aria-expanded="false">Auto</button><button class="btn primary sm-spin" type="button">Spin</button></div>
      <div class="sm-auto" hidden><span>Auto spins</span><button class="btn small" type="button" data-n="10">10</button><button class="btn small" type="button" data-n="25">25</button><button class="btn small" type="button" data-n="50">50</button><label><input type="checkbox" class="a-f" checked> Stop on feature</label><label><input type="checkbox" class="a-b" checked> Stop on big win</label></div>
      <div class="sm-hint">${fmtD(denom)} denomination · 1 credit = ${fmtD(denom)} · Space spins · ${M.ways ? '243 ways' : M.classic ? '1 line' : (M.lineOpts.length > 1 ? 'up to ' : '') + M.lineOpts[M.lineOpts.length - 1] + ' lines'}</div>
    </div>`;
    const $ = (s) => root.querySelector(s);
    const smEl = $('.sm'), reelsEl = $('.sm-reels'), winEl = $('.sm-window'), linesSvg = $('.sm-lines'), over = $('.sm-over'), feat = $('.sm-feat'), meterEl = $('.sm-meter');
    const reels = [...root.querySelectorAll('.sm-reel')], strips = reels.map((r) => r.querySelector('.sm-strip'));
    const spinBtn = $('.sm-spin'), autoBtn = $('.sm-autob'), autoBox = $('.sm-auto'), maxBtn = $('.sm-max');
    const mC = $('.m-c'), mCd = $('.m-cd'), mB = $('.m-b'), mBd = $('.m-bd'), mW = $('.m-w'), mWd = $('.m-wd'), msgEl = $('.sm-msg');
    const msg = (t, win) => { msgEl.textContent = t; msgEl.classList.toggle('win', !!win); };
    const cellAt = (r, i) => strips[r] && strips[r].children[i];
    const cellH = () => parseFloat(getComputedStyle(smEl).getPropertyValue('--ch')) || 70;

    function layout() {
      const w = reelsEl.clientWidth; if (!w) return;
      const gap = parseFloat(getComputedStyle(reelsEl).columnGap) || 4;
      const colW = M.classic ? (w - gap * 3) / 3.78 : (w - gap * (R - 1)) / R;
      let ch = Math.floor(colW * U.ratio);
      const maxH = Math.max(210, Math.min(innerHeight * 0.52, 430));
      if (ch * ROWS > maxH) ch = Math.floor(maxH / ROWS);
      smEl.style.setProperty('--ch', ch + 'px');
    }
    const ro = new ResizeObserver(() => layout()); ro.observe(reelsEl); layout();

    function setReel(r, col, vcol) {
      shown[r] = col.slice(); shownV[r] = col.map((s, i) => (vcol ? lab(vcol[i]) : null));
      strips[r].innerHTML = col.map((s, i) => cellHTML(s, shownV[r][i])).join('');
    }
    function swapCell(r, i, s, v, anim) {
      const c = cellAt(r, i); if (!c) return null;
      c.dataset.s = s; c.innerHTML = art(s, v); c.className = 'sm-cell'; shown[r][i] = s; shownV[r][i] = v;
      if (anim && !ctx.reduced) {
        const kf = anim === 'pop' ? [{ transform: 'scale(.2)', opacity: 0 }, { transform: 'scale(1.25)', opacity: 1, offset: 0.6 }, { transform: 'scale(1)' }]
          : anim === 'flip' ? [{ transform: 'rotateY(90deg)' }, { transform: 'rotateY(0deg)' }]
            : [{ transform: 'translateY(-60px) scale(1.4)', opacity: 0 }, { transform: 'translateY(4px) scale(.95)', opacity: 1, offset: 0.7 }, { transform: 'none' }];
        c.animate(kf, { duration: 380 * pace(), easing: 'cubic-bezier(.2,.9,.3,1.2)' });
      }
      return c;
    }
    // grow the stage when a bonus screen needs more room than the reels (phones)
    function fitFeat() {
      const st = feat.parentElement; st.style.minHeight = '';
      if (feat.hidden) return;
      const need = feat.scrollHeight; if (need > st.clientHeight + 1) st.style.minHeight = need + 'px';
    }
    new MutationObserver(fitFeat).observe(feat, { childList: true, attributes: true, attributeFilter: ['hidden'] });
    function relRect(el) { const w = winEl.getBoundingClientRect(), b = el.getBoundingClientRect(); return { left: b.left - w.left, top: b.top - w.top, width: b.width, height: b.height }; }
    function flyEl(html, from, to, ms, cls = '') {
      const d = document.createElement('div'); d.className = 'sm-fly ' + cls; d.innerHTML = html;
      Object.assign(d.style, { left: from.left + 'px', top: from.top + 'px', width: from.width + 'px', height: from.height + 'px' });
      winEl.appendChild(d);
      if (ctx.reduced) { d.remove(); return Promise.resolve(); }
      const dx = to.left - from.left, dy = to.top - from.top;
      const a = d.animate([{ transform: 'translate(0,0) scale(1)' }, { transform: `translate(${dx * 0.5}px, ${dy * 0.5 - 50}px) scale(1.25)`, offset: 0.5 }, { transform: `translate(${dx}px, ${dy}px) scale(.85)` }], { duration: ms * pace(), easing: 'cubic-bezier(.4,0,.3,1)' });
      return a.finished.then(() => d.remove(), () => d.remove());
    }

    // ---------- meters ----------
    const tb = () => M.credits({ lines, cpl });
    function meters() {
      const bank = ctx.bank();
      mC.textContent = fmtC(Math.floor(bank / denom + 1e-6)); mCd.textContent = ctx.money(bank);
      mB.textContent = fmtC(tb()); mBd.textContent = ctx.money(r2(tb() * denom));
      root.querySelectorAll('.sm-step').forEach((s) => {
        const k = s.dataset.k, opts = k === 'lines' ? M.lineOpts : M.cplOpts, v = k === 'lines' ? lines : cpl, j = opts.indexOf(v);
        s.querySelector('b').textContent = k === 'cpl' && M.ways ? 20 * v : v;
        const lock = spinning || auto > 0;
        s.querySelector('[data-d="-1"]').disabled = lock || j <= 0; s.querySelector('[data-d="1"]').disabled = lock || j >= opts.length - 1;
      });
      if (!inFeat) jpMeter();
    }
    function jpMeter() {
      if (!U.jackpots) { meterEl.innerHTML = ''; return; }
      const JP = M.jackpots; const t = tb();
      meterEl.innerHTML = ['GRAND', 'MAJOR', 'MINOR', 'MINI'].map((k) => `<div class="sm-jp" data-jp="${k}"><small>${k}</small><b>${ctx.money(r2(JP[k] * t * denom))}</b></div>`).join('');
    }
    function setWin(c) { winC = c; mW.textContent = fmtC(c); mWd.textContent = ctx.money(r2(c * denom)); }
    async function countWin(to, ms = 600) {
      const from = winC; winC = to;
      if (ctx.reduced || to <= from) { setWin(to); return; }
      await ctx.fx.countUp(mW, from, to, ms * pace(), fmtC); mWd.textContent = ctx.money(r2(to * denom));
    }
    function paintBtns() {
      spinBtn.textContent = spinning && !inFeat ? 'Stop' : auto > 0 ? 'Auto ' + auto : 'Spin';
      spinBtn.classList.toggle('stop', spinning && !inFeat);
      spinBtn.disabled = inFeat; maxBtn.disabled = spinning || auto > 0;
      autoBtn.textContent = auto > 0 ? 'Stop auto' : 'Auto';
      meters();
    }

    // ---------- wins presentation ----------
    const lineColor = (l) => `hsl(${(l * 67) % 360} 95% 62%)`;
    function clearWins() {
      clearInterval(cycleT); cycleT = null; linesSvg.innerHTML = ''; winEl.classList.remove('sm-dim');
      root.querySelectorAll('.sm-cell.hit').forEach((c) => { c.classList.remove('hit'); c.style.removeProperty('--lc'); });
    }
    function drawLines(ws) {
      if (!M.lines) return;
      const b = reelsEl.getBoundingClientRect(); linesSvg.setAttribute('viewBox', `0 0 ${b.width.toFixed(1)} ${b.height.toFixed(1)}`);
      linesSvg.innerHTML = ws.filter((w) => w.l != null).map((w) => {
        const pts = M.lines[w.l].map((row, r) => { const c = cellAt(r, row); if (!c) return [0, 0]; const q = c.getBoundingClientRect(); return [q.left + q.width / 2 - b.left, q.top + q.height / 2 - b.top]; });
        pts.unshift([2, pts[0][1]]); pts.push([b.width - 2, pts[pts.length - 1][1]]);
        return `<polyline points="${pts.map((p) => p[0].toFixed(1) + ',' + p[1].toFixed(1)).join(' ')}" stroke="${lineColor(w.l)}"/>`;
      }).join('');
    }
    function highlight(ws) {
      winEl.classList.add('sm-dim');
      for (const w of ws) for (const [r, i] of w.cells) { const c = cellAt(r, i); if (c) { c.classList.add('hit'); if (w.l != null && M.lines) c.style.setProperty('--lc', lineColor(w.l)); } }
    }
    const winText = (w) => w.ways ? `${w.n} × ${nm(id, w.sym)} · ${w.ways} way${w.ways > 1 ? 's' : ''} pays ${fmtC(w.pay)}` : w.scatter ? `${w.n} ${nm(id, w.sym)} scatter pays ${fmtC(w.pay)}` : M.classic ? `${w.name}${w.mult > 1 ? ' × ' + w.mult + 'X' : ''} pays ${fmtC(w.pay)}` : `Line ${w.l + 1} · ${w.n} × ${nm(id, w.sym)} pays ${fmtC(w.pay)}`;
    function allWins(o) {
      const ws = o.wins.slice();
      if (o.scat) ws.push(Object.assign({ scatter: true }, o.scat));
      if (o.scats) o.scats.forEach((s) => ws.push(Object.assign({ scatter: true }, s)));
      return ws;
    }
    function startCycle(ws) {
      if (ws.length < 2 || ctx.reduced) return;
      let k = 0;
      cycleT = setInterval(() => {
        if (spinning && !inFeat) return;
        const w = ws[k++ % ws.length];
        linesSvg.innerHTML = ''; root.querySelectorAll('.sm-cell.hit').forEach((c) => c.classList.remove('hit'));
        highlight([w]); drawLines([w]); msg(winText(w), true);
      }, 1700);
    }
    function banner(title, sub, ms = 1600) {
      return new Promise((res) => {
        const b = document.createElement('div'); b.className = 'sm-banner'; b.setAttribute('role', 'status');
        b.innerHTML = `<h3>${title}</h3>${sub ? `<p>${sub}</p>` : ''}`; over.appendChild(b);
        let done = false; const end = () => { if (done) return; done = true; b.remove(); res(); };
        b.addEventListener('click', end); setTimeout(end, ms * pace());
      });
    }

    // ---------- reels ----------
    function anticFlags(grid) {
      const a = U.antic, fl = grid.map(() => false); if (!a || ctx.reduced) return fl;
      const cnt = (s, upto) => { let c = 0; for (let k = 0; k < upto; k++) c += grid[k].filter((x) => x === s).length; return c; };
      for (let r = 1; r < R; r++) {
        if (a.coins) fl[r] = r >= 2 && cnt('C', r) >= a.coins && cnt('C', R) < 15;
        else if (a.any) fl[r] = r >= 2 && a.any.some((s) => cnt(s, r) >= a.need);
        else if (a.reels.includes(r)) { let c = 0; for (const k of a.reels) if (k < r && grid[k].includes(a.sym)) c++; fl[r] = c >= a.need; }
      }
      return fl;
    }
    function spinReel(r, col, vcol, dur, antic) {
      const strip = strips[r], reel = reels[r], ch = cellH();
      const k = Math.max(6, Math.round(dur / 48));
      const pool = M.classic && r === 3 ? U.mfill : U.fill;
      let html = col.map((s, i) => cellHTML(s, vcol ? lab(vcol[i]) : null)).join('');
      for (let i = 0; i < k; i++) { const s = pool[Math.floor(Math.random() * pool.length)]; html += cellHTML(s, fillVal(s)); }
      html += shown[r].map((s, i) => cellHTML(s, shownV[r][i])).join('');
      strip.innerHTML = html;
      const from = -(ROWS + k) * ch;
      return new Promise((res) => {
        let at = 0; if (antic) at = setTimeout(() => { reel.classList.add('antic'); ctx.sfx('bonus'); }, Math.max(0, dur - antic));
        const a = strip.animate([{ transform: `translateY(${from}px)`, easing: 'cubic-bezier(.3,.02,.55,1)' }, { transform: `translateY(${(ch * 0.15).toFixed(1)}px)`, offset: 0.9, easing: 'cubic-bezier(.3,0,.5,1)' }, { transform: 'translateY(0px)' }], { duration: dur });
        const b = strip.animate([{ filter: 'blur(0px)' }, { filter: 'blur(2.4px)', offset: 0.12 }, { filter: 'blur(2.4px)', offset: 0.72 }, { filter: 'blur(0px)', offset: 0.86 }, { filter: 'blur(0px)' }], { duration: dur });
        anims.push(a, b);
        const fin = () => { clearTimeout(at); reel.classList.remove('antic'); try { b.cancel(); } catch (e) { /* gone */ } setReel(r, col, vcol); if (!dead) ctx.sfx('stop'); res(); };
        a.onfinish = fin; a.oncancel = fin;
      });
    }
    async function spinTo(grid, vals) {
      clearWins();
      if (ctx.reduced) { grid.forEach((c, r) => setReel(r, c, vals && vals[r])); await sleep(120); return; }
      const fl = anticFlags(grid), p = pace(); let extra = 0; const ps = [];
      const tick = setInterval(() => ctx.sfx('tick'), 120);
      for (let r = 0; r < R; r++) {
        if (fl[r]) extra += 1300;
        const dur = (600 + r * 190 + extra) * p;
        ps.push(spinReel(r, grid[r], vals ? vals[r] : null, dur, fl[r] ? 1300 * p : 0));
      }
      await Promise.all(ps); clearInterval(tick); anims = [];
      // scatter / feature symbols pop when they land
      grid.forEach((col, r) => col.forEach((s, i) => { if (['S', 'SF', 'VT', 'AL', 'CO', 'HE', 'PG', 'CL', 'SP'].includes(s)) { const c = cellAt(r, i); c && !ctx.reduced && c.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.18)' }, { transform: 'scale(1)' }], { duration: 420 }); } }));
    }
    function slamStop() { anims.forEach((a) => { try { a.finish(); } catch (e) { /* done */ } }); anims = []; }

    // ---------- random features ----------
    async function randomFx(o) {
      const rd = o.rnd; msg(rd.label, true); ctx.sfx('whoosh');
      if (rd.type === 'howl') {
        const rr = relRect(reels[rd.reel]); const g = document.createElement('div'); g.className = 'sm-howl';
        Object.assign(g.style, { left: rr.left + 'px', width: rr.width + 'px', top: rr.top + 'px', height: rr.height + 'px' }); winEl.appendChild(g);
        await banner('A-WOOOO!', 'The pack howls · reel ' + (rd.reel + 1) + ' runs wild', 1100);
        if (!ctx.reduced) g.animate([{ opacity: 0 }, { opacity: 1 }, { opacity: 0.6 }], { duration: 600 * pace(), fill: 'forwards' });
        for (let i = 0; i < ROWS; i++) { swapCell(rd.reel, i, 'W', null, 'pop'); ctx.sfx('coin'); await T(140); }
        await T(250); g.remove();
      } else if (rd.type === 'mystery') {
        rd.cells.forEach(([r, i]) => { const c = cellAt(r, i); c && !ctx.reduced && c.animate([{ transform: 'translateX(0)' }, { transform: 'translateX(-4px) rotate(-3deg)' }, { transform: 'translateX(4px) rotate(3deg)' }, { transform: 'translateX(0)' }], { duration: 160, iterations: 3 }); });
        await T(520); ctx.sfx('flip');
        for (const [r, i] of rd.cells) swapCell(r, i, rd.sym, null, 'flip');
        msg('Lockboxes open: ' + nm(id, rd.sym), true); await T(500);
      } else if (rd.type === 'charge') {
        const s = document.createElement('div'); s.className = 'sm-slash'; winEl.appendChild(s);
        if (!ctx.reduced) await s.animate([{ transform: 'translateX(-110%) rotate(-8deg)' }, { transform: 'translateX(110%) rotate(-8deg)' }], { duration: 520 * pace(), easing: 'ease-in' }).finished.catch(() => { });
        s.remove(); ctx.fx.shake(winEl);
        for (const [r, i] of rd.cells) { swapCell(r, i, 'GN', null, 'pop'); }
        ctx.sfx('stop'); await T(450);
      } else if (rd.type === 'purse') {
        await banner('Molly\'s purse!', 'Extra coins tumble in', 900);
        const from = { left: winEl.clientWidth / 2 - 30, top: -50, width: 60, height: 60 };
        for (const [r, i] of rd.cells) {
          const c = cellAt(r, i); const to = relRect(c);
          await flyEl(art('C', null), from, { left: to.left, top: to.top, width: 60, height: 60 }, 520);
          swapCell(r, i, 'C', lab(o.valsF[r][i]), 'drop'); ctx.sfx('coin');
        }
        await T(300);
      } else if (rd.type === 'nudge') {
        const r = rd.reel, strip = strips[r], ch = cellH(), old = shown[r].map((s, i) => cellHTML(s, shownV[r][i])).join('');
        const nc = o.gridF[r];
        if (!ctx.reduced) {
          if (rd.dir === 1) { strip.innerHTML = cellHTML(nc[0]) + old; await strip.animate([{ transform: `translateY(${-ch}px)` }, { transform: 'translateY(0px)' }], { duration: 420 * pace(), easing: 'cubic-bezier(.3,1.6,.5,1)' }).finished.catch(() => { }); }
          else { strip.innerHTML = old + cellHTML(nc[2]); await strip.animate([{ transform: 'translateY(0px)' }, { transform: `translateY(${-ch}px)` }], { duration: 420 * pace(), easing: 'cubic-bezier(.3,1.6,.5,1)' }).finished.catch(() => { }); }
        }
        setReel(r, nc, null); ctx.sfx('stop'); await T(200);
      } else if (rd.type === 'inside') {
        await banner('Inside Man', 'He drops ' + rd.cells.length + ' wilds', 1000);
        const from = { left: winEl.clientWidth / 2 - 30, top: -60, width: 60, height: 60 };
        for (const [r, i] of rd.cells) { const to = relRect(cellAt(r, i)); await flyEl(art('MB'), from, { left: to.left, top: to.top, width: to.width, height: to.height }, 420); swapCell(r, i, 'W', null, 'pop'); ctx.sfx('chip'); }
        await T(250);
      }
    }
    async function truckFx(m) {
      msg('Farm truck drops a ' + m + 'x!', true); ctx.sfx('whoosh');
      const t = document.createElement('div'); t.className = 'sm-truck'; t.innerHTML = TRUCK_SVG; winEl.appendChild(t);
      const W = winEl.clientWidth;
      const d = document.createElement('div'); d.className = 'sm-drop'; d.textContent = m + 'X';
      if (!ctx.reduced) {
        const a = t.animate([{ transform: `translateX(${-W * 0.4}px)` }, { transform: `translateX(${W * 1.05}px)` }], { duration: 1700 * pace(), easing: 'linear' });
        await T(780);
        d.style.left = (W / 2 - 30) + 'px'; d.style.top = '30%'; winEl.appendChild(d); ctx.sfx('coin');
        await d.animate([{ transform: 'translateY(-60px) scale(.4)', opacity: 0 }, { transform: 'translateY(0) scale(1.3)', opacity: 1, offset: 0.6 }, { transform: 'scale(1)' }], { duration: 500 * pace(), easing: 'cubic-bezier(.2,1.5,.4,1)' }).finished.catch(() => { });
        await a.finished.catch(() => { });
      }
      t.remove(); await T(300); d.remove();
    }

    // ---------- features ----------
    function freeMeter(done, total, won, mult) { meterEl.innerHTML = `<div class="sm-free">FREE SPIN <b>${done}</b> of <b>${total}</b> · WON <b>${fmtC(won)}</b>${mult ? ` <span class="mx">${mult}×</span>` : ''}</div>`; }
    async function featFree(f, acc) {
      const init = f.spins.length - f.spins.reduce((a, s) => a + (s.retrig || 0), 0);
      ctx.sfx('bonus'); await banner(f.label, `${init} free spins${f.mult ? ' · every win ×' + f.mult : ''}${f.progressive ? ' · the multiplier climbs every spin' : ''}`, 2000);
      smEl.classList.add('in-free');
      let total = init, done = 0, won = 0;
      for (const s of f.spins) {
        if (dead) break;
        done++; freeMeter(done, total, won, s.mult > 1 || f.progressive ? s.mult : f.mult);
        await spinTo(s.grid, null);
        const ws = allWins(s);
        if (ws.length) { highlight(ws); drawLines(ws); ctx.sfx('win'); msg(ws.length === 1 ? winText(ws[0]) : `${ws.length} wins pay ${fmtC(s.win)}`, true); }
        else msg('Free spin ' + done + ' of ' + total);
        if (s.win) { won += s.win; acc += s.win; freeMeter(done, total, won, s.mult > 1 || f.progressive ? s.mult : f.mult); await countWin(acc, 500); }
        await T(ws.length ? 950 : 380);
        if (s.retrig) { total += s.retrig; ctx.sfx('bonus'); await banner('+' + s.retrig + ' free spins', 'Retriggered!', 1300); }
      }
      clearWins(); smEl.classList.remove('in-free'); jpMeter();
      await banner(f.label + ' pays', `${fmtC(won)} credits · ${ctx.money(r2(won * denom))}`, 2000);
      return acc;
    }
    async function featHold(f, acc) {
      ctx.sfx('bonus'); await banner('Hold & Spin', 'Coins lock · 3 respins · every new coin resets to 3', 2000);
      const lock = f.start.map((c) => c.slice());
      const paintHold = (left) => { meterEl.innerHTML = `<div class="sm-free">RESPINS <b>${left}</b> · COINS <b>${lock.flat().filter((v) => v !== null).length}</b> / 15</div>`; };
      for (let r = 0; r < R; r++) for (let i = 0; i < ROWS; i++) {
        if (lock[r][i] !== null) { swapCell(r, i, 'C', lab(lock[r][i])); cellAt(r, i).classList.add('locked'); }
        else { swapCell(r, i, 'E', null); cellAt(r, i).classList.add('emptyc'); }
      }
      let left = 3; paintHold(left); await T(500);
      for (const st of f.steps) {
        if (dead) break;
        left = Math.max(0, left - 1); paintHold(left);
        const empties = []; for (let r = 0; r < R; r++) for (let i = 0; i < ROWS; i++) if (lock[r][i] === null) empties.push([r, i]);
        // flicker the open spots
        const t0 = performance.now(), dur = 700 * pace();
        while (!ctx.reduced && performance.now() - t0 < dur) {
          for (const [r, i] of empties) { const c = cellAt(r, i); if (c) c.innerHTML = Math.random() < 0.3 ? art('C', fillVal('C')) : art('E'); }
          ctx.sfx('tick'); await sleep(70);
        }
        for (const [r, i] of empties) { swapCell(r, i, 'E', null); cellAt(r, i).classList.add('emptyc'); }
        for (const [r, i, v] of st.add) {
          lock[r][i] = v; const c = swapCell(r, i, 'C', lab(v), 'pop'); c.classList.add('locked'); ctx.sfx('coin');
          if (!ctx.reduced) ctx.fx.flash(c, 'rgba(255,215,106,.8)');
          await T(200);
        }
        left = st.left; paintHold(left); await T(st.add.length ? 450 : 300);
      }
      msg('Collecting coins…', true);
      let shownTot = 0;
      for (let r = 0; r < R; r++) for (let i = 0; i < ROWS; i++) {
        const v = lock[r][i]; if (v === null) continue;
        const c = cellAt(r, i); c.classList.add('hit'); ctx.sfx('coin');
        const amt = M.val(v) * f.unit; shownTot += amt; acc += amt;
        if (typeof v === 'string') { const j = meterEl.querySelector(`[data-jp="${v}"]`); j && j.classList.add('hit'); await banner(v + ' jackpot', fmtC(amt) + ' credits', 1300); }
        await countWin(acc, 220); await T(110);
      }
      if (f.full) { acc += M.jackpots.GRAND * f.unit; ctx.sfx('bigwin'); await banner('GRAND JACKPOT', 'All 15 spots filled · ' + fmtC(M.jackpots.GRAND * f.unit) + ' credits', 2600); await countWin(acc, 900); }
      root.querySelectorAll('.sm-cell.locked,.sm-cell.emptyc').forEach((c) => c.classList.remove('locked', 'emptyc'));
      for (let r = 0; r < R; r++) for (let i = 0; i < ROWS; i++) if (shown[r][i] === 'E') swapCell(r, i, ['A', 'K', 'Q', 'J', 'T'][Math.floor(Math.random() * 5)], null);
      jpMeter(); clearWins();
      await banner('Hold & Spin pays', `${fmtC(f.total)} credits · ${ctx.money(r2(f.total * denom))}`, 1800);
      return acc;
    }
    function pickGame(f, acc, kind) {
      return new Promise((res) => {
        const safes = kind === 'safes';
        const n = safes ? 12 : 9; const unit = f.unit;
        const tiers = safes ? M.tiers.slice().reverse() : null;
        feat.hidden = false; feat.classList.remove('alarm'); ctx.sfx('bonus');
        feat.innerHTML = `<h3>${f.label}</h3><div class="sub">${safes ? 'Crack safes until three prizes match. Find the 2× to double it.' : 'Pick 3 eggs from the nest.'}</div>
          ${safes ? `<div class="sm-ladder" style="display:flex;flex-wrap:wrap;justify-content:center;width:min(100%,520px)">${tiers.map((t) => `<div data-t="${t}"><span>${t}× · ${fmtC(t * unit)}</span><span class="pips"><i></i><i></i><i></i></span></div>`).join('')}<div data-t="X2"><span>2× multiplier</span><span class="pips"><i></i></span></div></div>` : '<div class="tot">0</div>'}
          <div class="sm-picks ${safes ? 'safes' : 'eggs'}">${Array.from({ length: n }, (_, k) => `<button type="button" class="sm-pick" data-k="${k}" aria-label="${safes ? 'Safe' : 'Egg'} ${k + 1}"><span class="pv"></span><span class="door" style="position:absolute;inset:4px;display:grid">${safes ? SAFE_DOOR : EGG(false)}</span></button>`).join('')}</div>
          <button type="button" class="btn small sm-autopick">Pick for me</button>`;
        const picks = [...feat.querySelectorAll('.sm-pick')];
        let k = 0, busyPick = false; const counts = {}; let total = 0;
        const need = safes ? f.picks : 3;
        const reveal = async (b, v, dim) => {
          const pv = b.querySelector('.pv'), door = b.querySelector('.door');
          if (safes) {
            const dial = door.querySelector('.dial');
            if (!dim && !ctx.reduced && dial) { ctx.sfx('tick'); await dial.animate([{ transform: 'rotate(0deg)' }, { transform: 'rotate(260deg)' }, { transform: 'rotate(-120deg)' }, { transform: 'rotate(80deg)' }], { duration: 650 * pace(), easing: 'ease-in-out' }).finished.catch(() => { }); }
            pv.textContent = v === 'X2' ? '2×' : v + '×'; b.classList.add('open'); if (!dim) ctx.sfx('flip');
          } else {
            if (!dim && !ctx.reduced) await door.animate([{ transform: 'rotate(0)' }, { transform: 'rotate(-12deg)' }, { transform: 'rotate(12deg)' }, { transform: 'rotate(0)' }], { duration: 380 * pace(), iterations: 2 }).finished.catch(() => { });
            door.innerHTML = EGG(true); pv.textContent = fmtC(v * unit); pv.style.alignItems = 'start'; pv.style.zIndex = 2; if (!dim) ctx.sfx('coin');
          }
          b.disabled = true; if (dim) b.classList.add('dimp');
        };
        const finish = async () => {
          await T(500);
          const rest = picks.filter((b) => !b.disabled);
          const restVals = safes ? f.order.slice(k) : f.vals.slice(3);
          rest.forEach((b, j) => reveal(b, restVals[j], true));
          if (safes) { const row = feat.querySelector(`[data-t="${f.prize}"]`); row && row.classList.add('cur'); }
          await T(1600);
          feat.hidden = true; feat.innerHTML = '';
          acc += f.total; await countWin(acc, 700);
          await banner(f.label + ' pays', safes ? `${f.prize}×${f.x2 ? ' doubled' : ''} · ${fmtC(f.total)} credits` : `${fmtC(f.total)} credits · ${ctx.money(r2(f.total * denom))}`, 1800);
          res(acc);
        };
        const pick = async (b) => {
          if (busyPick || b.disabled || k >= need || dead) return; busyPick = true;
          const v = safes ? f.order[k] : f.vals[k]; k++;
          await reveal(b, v, false);
          if (safes) {
            counts[v] = (counts[v] || 0) + 1;
            const row = feat.querySelector(`[data-t="${v}"]`);
            if (row) { row.classList.add('on'); row.querySelectorAll('.pips i').forEach((p, j) => p.classList.toggle('f', j < counts[v])); }
            if (v === f.prize && counts[v] === 3) b.classList.add('win');
          } else { total += v * unit; feat.querySelector('.tot').textContent = fmtC(total) + ' credits'; b.classList.add('win'); }
          busyPick = false;
          if (k >= need) finish();
        };
        feat.addEventListener('click', (e) => {
          const b = e.target.closest('.sm-pick'); if (b) { pick(b); return; }
          if (e.target.closest('.sm-autopick')) {
            e.target.disabled = true;
            (async () => { while (k < need && !dead) { const left = picks.filter((x) => !x.disabled); await pick(left[Math.floor(Math.random() * left.length)]); await T(250); } })();
          }
        });
        const first = feat.querySelector('.sm-pick'); first && first.focus({ preventScroll: true });
      });
    }
    async function featMult(f, acc) {
      ctx.sfx('bonus'); await banner('Prize Pail', 'The cow kicks the pail…', 1100);
      const b = document.createElement('div'); b.className = 'sm-banner'; b.innerHTML = '<h3>×2</h3><p>multiplier</p>'; over.appendChild(b);
      const opts = [2, 3, 5, 10];
      if (!ctx.reduced) for (let i = 0; i < 14; i++) { b.querySelector('h3').textContent = '×' + opts[i % 4]; ctx.sfx('tick'); await sleep((60 + i * 12) * pace()); }
      b.querySelector('h3').textContent = '×' + f.mult; ctx.sfx('win'); ctx.fx.flash(b);
      await T(900); b.remove();
      acc += f.base * (f.mult - 1); await countWin(acc, 700);
      msg(`Prize Pail ×${f.mult}: spin win becomes ${fmtC(f.base * f.mult)}`, true);
      return acc;
    }
    async function spinWheel(svgEl, n, k) {
      const center = (k + 0.5) * 360 / n; const jitter = (Math.random() - 0.5) * (300 / n) * 0.6;
      const rot = 360 * 6 - center + jitter; const ms = 4200 * pace();
      if (ctx.reduced) { svgEl.style.transform = `rotate(${rot}deg)`; await sleep(200); return; }
      svgEl.style.transition = `transform ${ms}ms cubic-bezier(.1,.6,.08,1)`;
      requestAnimationFrame(() => { svgEl.style.transform = `rotate(${rot}deg)`; });
      const t0 = performance.now(); let gap = 50;
      while (performance.now() - t0 < ms) { ctx.sfx('tick'); await sleep(gap); gap = Math.min(400, gap * 1.07); }
      ctx.sfx('stop');
    }
    async function featWheel(f, acc) {
      ctx.sfx('bonus'); await banner('Multiplex Wheel', 'SPIN on the line!', 1300);
      const colors = (v, k) => v === 'UP' ? '#ffd23f' : ['#c0201a', '#1a1a1a', '#173f86', '#7a1a8a'][k % 4];
      feat.hidden = false; feat.classList.remove('alarm');
      feat.innerHTML = `<h3>Multiplex Wheel</h3><div class="sm-wheelbox"><div class="ptr"></div>${wheelSVG(M.outer, colors, (v) => (v === 'UP' ? 'UP' : v))}</div><div class="sub">Values are credits per credit bet (×${f.unit})</div>`;
      await spinWheel(feat.querySelector('.whsvg'), M.outer.length, f.outer);
      await T(500);
      if (f.inner != null) {
        ctx.sfx('bonus'); await banner('UP!', 'To the inner wheel', 1300);
        feat.innerHTML = `<h3>Inner Wheel</h3><div class="sm-wheelbox"><div class="ptr"></div>${wheelSVG(M.inner, (v, k) => ['#ffd23f', '#e07a10', '#c0201a', '#7a1a8a'][k % 4], (v) => v)}</div><div class="sub">300 to 2,500 per credit</div>`;
        await spinWheel(feat.querySelector('.whsvg'), M.inner.length, f.inner); await T(500);
      }
      feat.hidden = true; feat.innerHTML = '';
      acc += f.total; await countWin(acc, 900);
      await banner('Wheel pays', `${fmtC(f.total / f.unit)} × ${f.unit} = ${fmtC(f.total)} credits`, 1900);
      return acc;
    }
    async function featCollect(f, acc, o) {
      ctx.sfx('bonus'); msg('The General collects the ingots!', true);
      const [cr, ci] = f.collector; const tgt = cellAt(cr, ci); const to = relRect(tgt);
      tgt.classList.add('hit'); ctx.fx.flash(tgt);
      let wi = 0; let sub = 0;
      for (const [r, i] of f.cells) {
        if (dead) break;
        const c = cellAt(r, i); const v = o.vals[r][i];
        await flyEl(c.innerHTML, relRect(c), to, 480);
        ctx.sfx('coin'); if (!ctx.reduced) tgt.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.2)' }, { transform: 'scale(1)' }], { duration: 260 });
        let add;
        if (v === 'WHEEL') {
          const w = f.wheels[wi++];
          ctx.sfx('bonus'); await banner('Jade Wheel', 'A wheel ingot!', 1100);
          feat.hidden = false; feat.classList.remove('alarm');
          feat.innerHTML = `<h3>Jade Wheel</h3><div class="sm-wheelbox"><div class="ptr"></div>${wheelSVG(M.wheel, (s, k) => typeof s === 'string' ? ({ MINI: '#2fa86a', MINOR: '#173f86', MAJOR: '#7a1a8a', GRAND: '#ffd23f' })[s] : ['#c0201a', '#7c130c'][k % 2], (s) => (typeof s === 'string' ? s : s + '×'))}</div><div class="sub">Prizes × total bet</div>`;
          await spinWheel(feat.querySelector('.whsvg'), M.wheel.length, w.seg); await T(600);
          feat.hidden = true; feat.innerHTML = '';
          add = M.val(w.v) * f.unit;
          if (typeof w.v === 'string') { const j = meterEl.querySelector(`[data-jp="${w.v}"]`); j && j.classList.add('hit'); await banner(w.v + ' jackpot', fmtC(add) + ' credits', 1500); }
        } else add = M.val(v) * f.unit;
        sub += add; acc += add; await countWin(acc, 260);
      }
      if (f.mult > 1) { const extra = f.total - sub; acc += extra; await banner('Double collect', 'Two Generals collect twice', 1300); await countWin(acc, 500); }
      tgt.classList.remove('hit');
      await banner('Ingot Collect', `${fmtC(f.total)} credits · ${ctx.money(r2(f.total * denom))}`, 1500);
      return acc;
    }
    async function featVault(f, acc) {
      ctx.sfx('bonus'); await banner('Vault Run', 'Three vaults · the crew goes in', 1500);
      const L = M.ladder;
      feat.hidden = false; feat.classList.remove('alarm');
      feat.innerHTML = `<h3>Vault Run</h3><div class="sub">Every door opened climbs the ladder. The alarm ends the run.</div>
        <div class="sm-vrow"><div class="sm-door">${VAULT_DOOR}</div><div class="sm-ladder" style="width:min(100%,230px)">${L.map((v, j) => `<div data-l="${j}"><span>Door ${j + 1}</span><span>${v}× · ${fmtC(v * f.unit)}</span></div>`).reverse().join('')}</div></div><div class="sub vstat">Drilling…</div>`;
      const setL = (lv) => feat.querySelectorAll('.sm-ladder div').forEach((d) => { const j = +d.dataset.l; d.classList.toggle('on', j < lv); d.classList.toggle('cur', j === lv); });
      setL(0);
      const door = feat.querySelector('.sm-door'), vw = door.querySelector('.vw'), stat = feat.querySelector('.vstat');
      let lv = 0;
      for (const ok of f.path) {
        if (dead) break;
        stat.textContent = 'Drilling door ' + (lv + 2) + '…';
        const t0 = performance.now();
        while (performance.now() - t0 < 900 * pace()) {
          ctx.sfx('tick');
          if (!ctx.reduced) { const sp = document.createElement('i'); sp.className = 'spark'; door.appendChild(sp); sp.animate([{ transform: 'translate(-50%,-50%)', opacity: 1 }, { transform: `translate(${(Math.random() - 0.5) * 140}px, ${(Math.random() - 0.5) * 140}px)`, opacity: 0 }], { duration: 500 }).finished.then(() => sp.remove(), () => sp.remove()); }
          await sleep(60);
        }
        if (ok) {
          lv++; ctx.sfx('win');
          if (!ctx.reduced) vw.animate([{ transform: 'rotate(0deg)' }, { transform: 'rotate(180deg)' }], { duration: 500 * pace() });
          if (!ctx.reduced) door.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.12)' }, { transform: 'scale(1)' }], { duration: 500 * pace() });
          setL(lv); stat.textContent = 'Door open! ' + L[lv] + '× the bet'; await T(600);
        } else {
          feat.classList.add('alarm'); ctx.sfx('lose'); ctx.fx.shake(feat); stat.textContent = 'ALARM! The crew grabs ' + L[lv] + '× and runs';
          await T(1600);
        }
      }
      if (lv === L.length - 1) { stat.textContent = 'The main vault! ' + L[lv] + '×'; ctx.sfx('bigwin'); await T(1200); }
      feat.hidden = true; feat.innerHTML = ''; feat.classList.remove('alarm');
      acc += f.total; await countWin(acc, 800);
      await banner('Vault Run pays', `${L[lv]}× · ${fmtC(f.total)} credits`, 1800);
      return acc;
    }

    // ---------- a spin ----------
    async function present(o, t) {
      tbNow = t;
      await spinTo(o.grid, o.vals);
      if (o.rnd && o.rnd.type !== 'truck') await randomFx(o);
      const ws = allWins(o);
      let acc = 0;
      if (ws.length) {
        highlight(ws); drawLines(ws); ctx.sfx('win');
        msg(ws.length === 1 ? winText(ws[0]) : `${ws.length} wins`, true);
        const pre = ws.reduce((a, w) => a + w.pay, 0);
        acc = pre; await countWin(acc, 700); await T(500);
      }
      if (o.rnd && o.rnd.type === 'truck') { await truckFx(o.rnd.mult); const add = o.lineWin - o.wins.reduce((a, w) => a + w.pay, 0); acc += add; await countWin(acc, 500); }
      for (const f of o.feats) {
        if (dead) break;
        inFeat = true; paintBtns(); clearWins();
        if (auto > 0 && stopF) auto = 0;
        if (f.type === 'free') acc = await featFree(f, acc);
        else if (f.type === 'hold') acc = await featHold(f, acc);
        else if (f.type === 'safes' || f.type === 'pick') acc = await pickGame(f, acc, f.type);
        else if (f.type === 'mult') acc = await featMult(f, acc);
        else if (f.type === 'wheel') acc = await featWheel(f, acc);
        else if (f.type === 'collect') acc = await featCollect(f, acc, o);
        else if (f.type === 'vault') acc = await featVault(f, acc);
      }
      setWin(o.total);
      return ws;
    }
    async function spin() {
      if (dead || inFeat) return null;
      if (spinning) { slamStop(); return null; }
      const t = tb(), cost = r2(t * denom);
      if (cost > ctx.stake.max + 1e-9) { ctx.toast('Over the machine max', 'info'); return false; }
      if (!ctx.bet(cost)) { auto = 0; paintBtns(); return false; }
      spinning = true; clearWins(); setWin(0); paintBtns(); msg('Good luck!');
      autoBox.hidden = true;
      const o = playOrForce(M, ctx.rng, { lines, cpl });
      let ws = [];
      try { ws = await present(o, t); } catch (e) { console.error(e); }
      const won = r2(o.total * denom);
      if (won > 0) ctx.pay(won);
      inFeat = false; spinning = false; paintBtns(); clearWins();
      const x = o.total / t;
      if (o.total > 0) {
        if (ws.length) { highlight(ws); drawLines(ws); }
        msg(`Won ${fmtC(o.total)} credits · ${ctx.money(won)}`, true);
        if (x >= 15 && !dead) { if (auto > 0 && stopB) auto = 0; paintBtns(); await ctx.fx.bigWin(won, x >= 100 ? 'Epic win' : x >= 50 ? 'Mega win' : 'Big win'); }
        else ctx.fx.coins(Math.min(30, 4 + Math.round(x * 3)), winEl);
        startCycle(ws);
      } else msg(['No win this time', 'Spin again', 'So close', 'The reels are warming up'][Math.floor(Math.random() * 4)]);
      ctx.settle();
      return o;
    }
    async function runAuto(n) {
      auto = n; paintBtns();
      while (auto > 0 && !dead) {
        auto--; paintBtns();
        const o = await spin();
        if (!o) { auto = 0; break; }
        await sleep(650);
      }
      auto = 0; if (!dead) paintBtns();
    }

    // ---------- controls ----------
    root.addEventListener('click', (e) => {
      const st = e.target.closest('.sm-step button');
      if (st) {
        if (spinning || auto > 0) return;
        const k = st.closest('.sm-step').dataset.k, d = +st.dataset.d, opts = k === 'lines' ? M.lineOpts : M.cplOpts;
        const j = Math.max(0, Math.min(opts.length - 1, opts.indexOf(k === 'lines' ? lines : cpl) + d));
        if (k === 'lines') lines = opts[j]; else cpl = opts[j];
        tbNow = tb(); ctx.sfx('click'); meters(); return;
      }
      if (e.target.closest('.sm-spin')) { if (auto > 0 && !spinning) { auto = 0; paintBtns(); return; } spin(); return; }
      if (e.target.closest('.sm-max')) {
        if (spinning || auto > 0) return;
        if (M.lineOpts) lines = M.lineOpts[M.lineOpts.length - 1];
        cpl = M.cplOpts[M.cplOpts.length - 1]; tbNow = tb(); meters(); spin(); return;
      }
      if (e.target.closest('.sm-autob')) {
        if (auto > 0) { auto = 0; paintBtns(); return; }
        autoBox.hidden = !autoBox.hidden; autoBtn.setAttribute('aria-expanded', String(!autoBox.hidden)); return;
      }
      const an = e.target.closest('.sm-auto [data-n]');
      if (an) { autoBox.hidden = true; if (!spinning) runAuto(+an.dataset.n); }
    });
    autoBox.addEventListener('change', () => { stopF = autoBox.querySelector('.a-f').checked; stopB = autoBox.querySelector('.a-b').checked; });
    const isSpace = (e) => e.code === 'Space' || e.key === ' ';
    const blocked = (e) => !root.isConnected || (e.target && e.target.closest && e.target.closest('input,textarea,select')) || document.querySelector('.overlay:not([hidden])') || !feat.hidden;
    const onDown = (e) => {
      if (!isSpace(e) || blocked(e)) return;
      e.preventDefault(); if (e.repeat) return;
      if (inFeat) { const b = over.querySelector('.sm-banner'); b && b.click(); return; }
      if (auto > 0 && !spinning) { auto = 0; paintBtns(); return; }
      spin();
    };
    const onUp = (e) => { if (isSpace(e) && !blocked(e)) e.preventDefault(); };
    document.addEventListener('keydown', onDown); document.addEventListener('keyup', onUp);
    const onBank = () => { if (!spinning) meters(); };
    const bankPoll = setInterval(onBank, 1500);

    // first screen
    const first = M.play(Math.random, { lines, cpl });
    first.grid.forEach((c, r) => setReel(r, c, first.vals && first.vals[r]));
    setWin(0); paintBtns();
    msg(`${U.name} · ${fmtD(denom)} machine · press Spin or Space`);

    return {
      busy: () => spinning || inFeat,
      leave() { auto = 0; return 0; },
      destroy() {
        dead = true; auto = 0; clearInterval(cycleT); clearInterval(bankPoll); ro.disconnect();
        document.removeEventListener('keydown', onDown); document.removeEventListener('keyup', onUp);
        anims.forEach((a) => { try { a.cancel(); } catch (e) { /* gone */ } });
      }
    };
  }

  for (const id of IDS) {
    const U = UI[id];
    CWm.register({ id, name: U.name, section: 'slots', tier: U.tier, blurb: U.blurb, marquee: U.marquee, glyph: U.glyph, stakes: stakesFor(id), rules: rulesFor(id), mount: (root, ctx) => mount(id, root, ctx) });
  }
})();
