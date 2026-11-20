// ---------- pure game logic (no DOM) ----------
const LIR = (() => {
  const SUITS = ['s', 'h', 'd', 'c'];
  const FULL = [];
  let n = 0;
  for (const s of SUITS) for (let r = 2; r <= 14; r++) FULL.push({ r, s, id: n++ });
  // Net payout per bet left up. Standard paytable 1.
  const PAY = [
    ['royal', 'Royal flush', 1000], ['sf', 'Straight flush', 200], ['quads', 'Four of a kind', 50],
    ['fh', 'Full house', 11], ['flush', 'Flush', 8], ['straight', 'Straight', 5],
    ['trips', 'Three of a kind', 3], ['twopair', 'Two pair', 2], ['pair', 'Pair of 10s or better', 1]
  ];
  const MULT = Object.fromEntries(PAY.map((p) => [p[0], p[2]]));

  function counts(cards) {
    const m = {};
    for (const c of cards) m[c.r] = (m[c.r] || 0) + 1;
    return Object.keys(m).map((r) => [m[r], +r]).sort((a, b) => b[0] - a[0] || b[1] - a[1]);
  }
  function hand5(cards) {
    const g = counts(cards);
    const flush = cards.every((c) => c.s === cards[0].s);
    let st = 0;
    if (g.length === 5) {
      const rs = g.map((x) => x[1]);
      if (rs[0] - rs[4] === 4) st = rs[0]; else if (rs[0] === 14 && rs[1] === 5) st = 5;
    }
    if (st && flush) return st === 14 ? 'royal' : 'sf';
    if (g[0][0] === 4) return 'quads';
    if (g[0][0] === 3 && g[1][0] === 2) return 'fh';
    if (flush) return 'flush';
    if (st) return 'straight';
    if (g[0][0] === 3) return 'trips';
    if (g[0][0] === 2 && g[1][0] === 2) return 'twopair';
    if (g[0][0] === 2) return g[0][1] >= 10 ? 'pair' : 'lowpair';
    return 'high';
  }
  const payOf = (k) => (k in MULT ? MULT[k] : -1);

  // Exact EV of a bet left riding, given the known cards (3 or 4 of the 5).
  function evRide(known) {
    const ids = new Set(known.map((c) => c.id));
    const rest = FULL.filter((c) => !ids.has(c.id));
    let sum = 0, cnt = 0;
    if (known.length === 4) {
      for (const c of rest) { sum += payOf(hand5([...known, c])); cnt++; }
    } else {
      for (let i = 0; i < rest.length; i++) for (let j = i + 1; j < rest.length; j++) { sum += payOf(hand5([...known, rest[i], rest[j]])); cnt++; }
    }
    return sum / cnt;
  }

  // Rule-of-thumb strategy (Wizard of Odds), used to explain and to light the reference table.
  // Returns { ride, row, cat, d } where ride is true, false, or 'even' (break-even, either is fine).
  function rule3(cards) {
    const g = counts(cards);
    const rs = g.map((x) => x[1]);
    if (g[0][0] === 3) return { ride: true, row: 'pay3', cat: 'p3', d: { made: 'Three ' + rp(rs[0]) } };
    if (g[0][0] === 2) return g[0][1] >= 10
      ? { ride: true, row: 'pay3', cat: 'p3', d: { made: 'Pair of ' + rp(g[0][1]) } }
      : { ride: false, row: 'lowpair3', cat: 'n3', d: { p: g[0][1] } };
    const suited = cards.every((c) => c.s === cards[0].s);
    const high = rs.filter((r) => r >= 10).length;
    if (!suited) return { ride: false, row: 'junk3', cat: 'n3', d: {} };
    let spread = rs[0] - rs[2] + 1;
    if (rs[0] === 14) spread = Math.min(spread, rs[1] - 1 + 1);
    const lowAce = rs[0] === 14 && rs[1] <= 5;
    if (high === 3) return { ride: true, row: 'royal3', cat: 'd3', d: {} };
    if (spread === 3) {
      if ((rs[0] === 4 && rs[2] === 2) || (rs[0] === 14 && rs[1] === 3)) return { ride: false, row: 'sfexcept3', cat: 'd3', d: {} };
      return { ride: true, row: 'sfconn3', cat: 'd3', d: {} };
    }
    if (spread === 4 && (high >= 1 && !lowAce)) return { ride: true, row: 'sfgap1', cat: 'd3', d: { high } };
    if (spread === 5 && high >= 2) return { ride: true, row: 'sfgap2', cat: 'd3', d: { high } };
    if (spread <= 5) return { ride: false, row: 'sfweak3', cat: 'd3', d: { spread, high, lowAce } };
    return { ride: false, row: 'suited3', cat: 'd3', d: {} };
  }
  function straightOuts(cards) {
    const set = new Set(cards.map((c) => c.r));
    if (set.size !== 4) return 0;
    let outs = 0;
    for (let x = 2; x <= 14; x++) {
      if (set.has(x)) continue;
      const s = new Set(set); s.add(x);
      const arr = [...s].sort((a, b) => b - a);
      if (arr[0] - arr[4] === 4 || (arr[0] === 14 && arr[1] === 5)) outs++;
    }
    return outs;
  }
  function rule4(cards) {
    const g = counts(cards);
    const rs = g.map((x) => x[1]);
    const kind = g[0][0] === 4 ? 'quads' : g[0][0] === 3 ? 'trips' : g[0][0] === 2 && g[1][0] === 2 ? 'twopair'
      : g[0][0] === 2 ? (g[0][1] >= 10 ? 'pair' : 'lowpair') : 'high';
    if (kind !== 'high' && kind !== 'lowpair') {
      const name = { pair: 'Pair of ' + rp(g[0][1]), twopair: 'Two pair', trips: 'Three ' + rp(rs[0]), quads: 'Four ' + rp(rs[0]) }[kind];
      return { ride: true, row: 'pay4', cat: 'p4', d: { made: name } };
    }
    if (kind === 'lowpair') return { ride: false, row: 'lowpair4', cat: 'n4', d: { p: g[0][1] } };
    if (cards.every((c) => c.s === cards[0].s)) return { ride: true, row: 'flush4', cat: 'f4', d: {} };
    const outs = straightOuts(cards);
    const high = rs.filter((r) => r >= 10).length;
    if (outs === 2) return high >= 1 ? { ride: true, row: 'open4', cat: 's4', d: { high } } : { ride: 'even', row: 'openlow4', cat: 's4', d: {} };
    if (outs === 1) return high === 4 ? { ride: 'even', row: 'insidehigh4', cat: 's4', d: {} } : { ride: false, row: 'inside4', cat: 's4', d: { high } };
    return { ride: false, row: 'junk4', cat: 'n4', d: { high } };
  }
  function rp(r) { return ({ 11: 'Jacks', 12: 'Queens', 13: 'Kings', 14: 'Aces', 6: 'Sixes' })[r] || (r + 's'); }

  return { FULL, PAY, MULT, hand5, payOf, evRide, rule3, rule4, straightOuts, counts };
})();
if (typeof module !== 'undefined') module.exports = LIR;
