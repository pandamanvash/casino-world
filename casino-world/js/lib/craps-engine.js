// ---------- pure game logic (no DOM) ----------
const Craps = (() => {
  const NUMS = [4, 5, 6, 8, 9, 10];
  const WAYS = { 2: 1, 3: 2, 4: 3, 5: 4, 6: 5, 7: 6, 8: 5, 9: 4, 10: 3, 11: 2, 12: 1 };
  const TAKE = { 4: [2, 1], 5: [3, 2], 6: [6, 5], 8: [6, 5], 9: [3, 2], 10: [2, 1] };
  const LAY = { 4: [1, 2], 5: [2, 3], 6: [5, 6], 8: [5, 6], 9: [2, 3], 10: [1, 2] };
  const PLACE = { 4: [9, 5], 5: [7, 5], 6: [7, 6], 8: [7, 6], 9: [7, 5], 10: [9, 5] };
  const PROPS = { any7: [4, 1], anycraps: [7, 1], two: [30, 1], three: [15, 1], yo: [15, 1], twelve: [30, 1] };
  const PROP_HITS = { any7: [7], anycraps: [2, 3, 12], two: [2], three: [3], yo: [11], twelve: [12] };
  // Hop bets: one roll on an exact pair of dice. Aces, ace-deuce, yo and twelve already have their own spots.
  const HOPS = [[1, 3], [1, 4], [2, 3], [1, 5], [2, 4], [1, 6], [2, 5], [3, 4], [2, 6], [3, 5], [3, 6], [4, 5], [4, 6], [2, 2], [3, 3], [4, 4], [5, 5]];
  const hopKey = (h) => 'hop' + h[0] + h[1];
  // Lucky Roller: every number in the set rolls before a 7.
  const LUCKY = { lrlow: { nums: [2, 3, 4, 5, 6], pays: 34, edge: 7.76 }, lrhigh: { nums: [8, 9, 10, 11, 12], pays: 34, edge: 7.76 }, lrall: { nums: [2, 3, 4, 5, 6, 8, 9, 10, 11, 12], pays: 175, edge: 7.46 } };
  const WORD = { 2: 'Two', 3: 'Three', 4: 'Four', 5: 'Five', 6: 'Six', 7: 'Seven', 8: 'Eight', 9: 'Nine', 10: 'Ten', 11: 'Eleven', 12: 'Twelve' };
  const ODDS_LIMITS = {
    '2x': () => 2,
    '345': (n) => (n === 4 || n === 10 ? 3 : n === 5 || n === 9 ? 4 : 5),
    '5x': () => 5,
    '10x': () => 10
  };
  // Dealers pay whole dollars and round down.
  const pay = (amt, r) => Math.floor((amt * r[0]) / r[1] + 1e-9);
  const pWin = (n) => WAYS[n] / (WAYS[n] + 6); // number before a seven

  // ---------- names ----------
  function name(key) {
    if (key.startsWith('odds:')) {
      const b = key.slice(5);
      if (b === 'pass') return 'Pass line odds';
      if (b === 'dp') return "Don't pass odds";
      if (b.startsWith('come')) return 'Odds on come ' + b.slice(4);
      return "Odds on don't come " + b.slice(2);
    }
    if (key.startsWith('hop')) return `Hop ${key[3]}-${key[4]}`;
    if (key === 'lrlow') return 'Lucky Roller low';
    if (key === 'lrhigh') return 'Lucky Roller high';
    if (key === 'lrall') return 'Lucky Roller all';
    const n = num(key);
    if (key.startsWith('place')) return 'Place ' + n;
    if (key.startsWith('hard')) return 'Hard ' + n;
    if (key.startsWith('big')) return 'Big ' + n;
    if (/^come\d/.test(key)) return 'Come bet on ' + n;
    if (/^dc\d/.test(key)) return "Don't come on " + n;
    return {
      pass: 'Pass line', dp: "Don't pass", come: 'Come', dc: "Don't come", field: 'Field',
      any7: 'Any seven', anycraps: 'Any craps', two: 'Aces (2)', three: 'Ace-deuce (3)', yo: 'Yo (11)', twelve: 'Twelve'
    }[key];
  }
  const num = (key) => +(key.match(/\d+$/) || [0])[0];

  // Payout as text and the house edge at the standard amount, as a percent.
  function info(key, opts) {
    if (key.startsWith('odds:')) {
      return { pays: 'True odds', edge: 0, group: 'odds' };
    }
    if (key.startsWith('hop')) return key[3] === key[4] ? { pays: '30 to 1', edge: 13.89, group: 'prop' } : { pays: '15 to 1', edge: 11.11, group: 'prop' };
    if (LUCKY[key]) return { pays: LUCKY[key].pays + ' to 1', edge: LUCKY[key].edge, group: 'side' };
    const n = num(key);
    if (key === 'pass' || key === 'come' || /^come\d/.test(key)) return { pays: '1 to 1', edge: 1.41, group: 'line' };
    if (key === 'dp' || key === 'dc' || /^dc\d/.test(key)) return { pays: '1 to 1', edge: 1.36, group: 'line' };
    if (key.startsWith('place')) return { pays: PLACE[n].join(' to '), edge: { 4: 6.67, 5: 4.0, 6: 1.52 }[Math.min(n, 14 - n)], group: 'place' };
    if (key === 'field') return { pays: opts.field12 === 3 ? '1 to 1, 2 pays 2x, 12 pays 3x' : '1 to 1, 2 and 12 pay 2x', edge: opts.field12 === 3 ? 2.78 : 5.56, group: 'field' };
    if (key.startsWith('big')) return { pays: '1 to 1', edge: 9.09, group: 'field' };
    if (key.startsWith('hard')) return { pays: n === 6 || n === 8 ? '9 to 1' : '7 to 1', edge: n === 6 || n === 8 ? 9.09 : 11.11, group: 'prop' };
    return { pays: PROPS[key].join(' to '), edge: { any7: 16.67, anycraps: 11.11, two: 13.89, twelve: 13.89, three: 11.11, yo: 11.11 }[key], group: 'prop' };
  }

  // Exact house edge for a given amount, counting the dealer's round-down. Percent of the bet, per decision.
  function effEdge(key, amt, base, opts) {
    if (amt <= 0) return 0;
    if (key.startsWith('odds:')) {
      const b = key.slice(5), n = base;
      const lay = b === 'dp' || b.startsWith('dc');
      const p = pWin(n);
      const ev = lay ? (1 - p) * pay(amt, LAY[n]) - p * amt : p * pay(amt, TAKE[n]) - (1 - p) * amt;
      return Math.max(0, (-ev / amt) * 100);
    }
    if (key.startsWith('place')) {
      const n = num(key), p = pWin(n);
      return (-(p * pay(amt, PLACE[n]) - (1 - p) * amt) / amt) * 100;
    }
    return info(key, opts).edge;
  }

  function maxOdds(key, st, opts) {
    const b = key.slice(5);
    const bet = st.bets[b];
    if (!bet) return 0;
    const n = b === 'pass' || b === 'dp' ? st.point : num(b);
    if (!n) return 0;
    const m = ODDS_LIMITS[opts.odds](n) * bet.amt;
    const lay = b === 'dp' || b.startsWith('dc');
    // A lay may win as much as the largest take on that number.
    return lay ? Math.floor((m * LAY[n][1]) / LAY[n][0]) : m;
  }
  function oddsBase(key, st) { const b = key.slice(5); return b === 'pass' || b === 'dp' ? st.point : num(b); }

  // Can this chip go here right now? Returns '' when it can, or the reason it can't.
  function canPlace(key, st, opts) {
    const on = st.point != null;
    if ((key === 'pass' || key === 'dp') && on) return key === 'pass'
      ? 'The point is set, so new pass line bets are closed. Tap the pass line to add odds, or make a come bet.'
      : "The point is set, so new don't pass bets are closed. Tap don't pass to lay odds, or make a don't come bet.";
    if ((key === 'come' || key === 'dc') && !on) return key === 'come'
      ? 'Come bets open once a point is set. On the come-out, the pass line is your come bet.'
      : "Don't come opens once a point is set. On the come-out, use don't pass.";
    if (LUCKY[key] && (st.hits || []).length) return 'Lucky Roller bets go up only right after a 7 or a new shooter, before any number has rolled. Wait for the next 7.';
    if (key.startsWith('odds:')) {
      const b = key.slice(5);
      if (!st.bets[b]) return 'Odds need a flat bet underneath them first.';
      if ((b === 'pass' || b === 'dp') && !on) return 'Odds go up once a point is set.';
    }
    return '';
  }
  function canRemove(key, st) {
    const on = st.point != null;
    if (key === 'pass' && on) return 'Once a point is set the pass line is a contract bet. It stays until a 7 or the point.';
    if (LUCKY[key] && (st.hits || []).length) return 'Lucky Roller bets are working until a 7. They cannot come down mid-hand.';
    if (/^come\d/.test(key)) return 'A come bet that has moved to a number is a contract bet. You can take its odds down, not the bet.';
    return '';
  }

  // Grade a bet (or the new total on it) for the coach.
  function grade(key, total, st, opts) {
    const base = key.startsWith('odds:') ? oddsBase(key, st) : num(key);
    const std = info(key, opts).edge;
    const eff = effEdge(key, total, base, opts);
    let fix = 0;
    if (key.startsWith('place')) {
      const unit = base === 6 || base === 8 ? 6 : 5;
      if (total % unit) fix = Math.max(unit, Math.round(total / unit) * unit);
    } else if (key.startsWith('odds:')) {
      const b = key.slice(5), lay = b === 'dp' || b.startsWith('dc');
      const r = lay ? LAY[base] : TAKE[base];
      const unit = r[1];
      if (total % unit) fix = Math.max(unit, Math.floor(total / unit) * unit);
    }
    const e = Math.max(std, eff);
    const g = e <= 1.6 ? 'smart' : e <= 4.01 ? 'fair' : 'costly';
    return { std, eff, edge: e, grade: g, fix, base };
  }

  function clone(bets) { const o = {}; for (const k in bets) o[k] = { ...bets[k] }; return o; }

  // Settle one roll. Returns the new point and bets, the events for each bet touched, and the stickman's call.
  // Each event: { key, part:'flat'|'odds', type:'win'|'lose'|'push'|'move'|'return', stake, win, rack, to? }
  // rack is the money that goes back to the player's rack (winnings, plus the stake when the bet comes down).
  function resolve(st, d1, d2, opts) {
    const t = d1 + d2, hard = d1 === d2;
    const bets = clone(st.bets);
    const ev = [];
    const on = st.point != null, point = st.point;
    const E = (key, part, type, stake, win, down) => {
      const rack = type === 'win' ? win + (down ? stake : 0) : type === 'return' ? stake : 0;
      ev.push({ key, part, type, stake, win: win || 0, rack, down: !!down || type === 'lose' || type === 'return' });
    };
    // Line bets.
    const lineFlat = (k, b, wins, loses, push) => {
      if (wins) E(k, 'flat', 'win', b.amt, b.amt, false);
      else if (loses) { E(k, 'flat', 'lose', b.amt); }
      else if (push) E(k, 'flat', 'push', b.amt, 0, false);
    };
    if (bets.pass) {
      const b = bets.pass;
      if (!on) {
        lineFlat('pass', b, t === 7 || t === 11, t === 2 || t === 3 || t === 12);
        if (t === 2 || t === 3 || t === 12) delete bets.pass;
      } else if (t === 7) {
        E('pass', 'flat', 'lose', b.amt); if (b.odds) E('pass', 'odds', 'lose', b.odds); delete bets.pass;
      } else if (t === point) {
        E('pass', 'flat', 'win', b.amt, b.amt, false);
        if (b.odds) { E('pass', 'odds', 'win', b.odds, pay(b.odds, TAKE[point]), true); b.odds = 0; }
      }
    }
    if (bets.dp) {
      const b = bets.dp;
      if (!on) {
        lineFlat('dp', b, t === 2 || t === 3, t === 7 || t === 11, t === 12);
        if (t === 7 || t === 11) delete bets.dp;
      } else if (t === 7) {
        E('dp', 'flat', 'win', b.amt, b.amt, false);
        if (b.odds) { E('dp', 'odds', 'win', b.odds, pay(b.odds, LAY[point]), true); b.odds = 0; }
      } else if (t === point) {
        E('dp', 'flat', 'lose', b.amt); if (b.odds) E('dp', 'odds', 'lose', b.odds); delete bets.dp;
      }
    }
    // Come bets already on numbers. Their odds are off on the come-out.
    for (const n of NUMS) {
      const k = 'come' + n, b = bets[k];
      if (!b) continue;
      if (t === 7) {
        E(k, 'flat', 'lose', b.amt);
        if (b.odds) E(k, 'odds', on ? 'lose' : 'return', b.odds);
        delete bets[k];
      } else if (t === n) {
        E(k, 'flat', 'win', b.amt, b.amt, true);
        if (b.odds) { if (on) E(k, 'odds', 'win', b.odds, pay(b.odds, TAKE[n]), true); else E(k, 'odds', 'return', b.odds); }
        delete bets[k];
      }
    }
    for (const n of NUMS) {
      const k = 'dc' + n, b = bets[k];
      if (!b) continue;
      if (t === 7) {
        E(k, 'flat', 'win', b.amt, b.amt, true);
        if (b.odds) E(k, 'odds', 'win', b.odds, pay(b.odds, LAY[n]), true);
        delete bets[k];
      } else if (t === n) {
        E(k, 'flat', 'lose', b.amt); if (b.odds) E(k, 'odds', 'lose', b.odds);
        delete bets[k];
      }
    }
    // New come / don't come bets in the box.
    if (bets.come) {
      const b = bets.come;
      if (t === 7 || t === 11) E('come', 'flat', 'win', b.amt, b.amt, true);
      else if (t === 2 || t === 3 || t === 12) E('come', 'flat', 'lose', b.amt);
      else {
        const k = 'come' + t;
        bets[k] = { amt: (bets[k] ? bets[k].amt : 0) + b.amt, odds: bets[k] ? bets[k].odds : 0 };
        ev.push({ key: 'come', part: 'flat', type: 'move', stake: b.amt, win: 0, rack: 0, to: k });
      }
      delete bets.come;
    }
    if (bets.dc) {
      const b = bets.dc;
      if (t === 2 || t === 3) { E('dc', 'flat', 'win', b.amt, b.amt, true); delete bets.dc; }
      else if (t === 7 || t === 11) { E('dc', 'flat', 'lose', b.amt); delete bets.dc; }
      else if (t === 12) E('dc', 'flat', 'push', b.amt, 0, false);
      else {
        const k = 'dc' + t;
        bets[k] = { amt: (bets[k] ? bets[k].amt : 0) + b.amt, odds: bets[k] ? bets[k].odds : 0 };
        ev.push({ key: 'dc', part: 'flat', type: 'move', stake: b.amt, win: 0, rack: 0, to: k });
        delete bets.dc;
      }
    }
    // Place bets and hardways are off on the come-out.
    for (const n of NUMS) {
      const k = 'place' + n, b = bets[k];
      if (!b || !on) continue;
      if (t === 7) { E(k, 'flat', 'lose', b.amt); delete bets[k]; }
      else if (t === n) E(k, 'flat', 'win', b.amt, pay(b.amt, PLACE[n]), false);
    }
    for (const n of [4, 6, 8, 10]) {
      const k = 'hard' + n, b = bets[k];
      if (!b || !on) continue;
      if (t === 7 || (t === n && !hard)) { E(k, 'flat', 'lose', b.amt); delete bets[k]; }
      else if (t === n && hard) E(k, 'flat', 'win', b.amt, b.amt * (n === 6 || n === 8 ? 9 : 7), false);
    }
    for (const n of [6, 8]) {
      const k = 'big' + n, b = bets[k];
      if (!b) continue;
      if (t === 7) { E(k, 'flat', 'lose', b.amt); delete bets[k]; }
      else if (t === n) E(k, 'flat', 'win', b.amt, b.amt, false);
    }
    // One-roll bets. A winning field bet stays up; props come down win or lose.
    if (bets.field) {
      const b = bets.field;
      if ([5, 6, 7, 8].includes(t)) { E('field', 'flat', 'lose', b.amt); delete bets.field; }
      else E('field', 'flat', 'win', b.amt, b.amt * (t === 2 ? 2 : t === 12 ? opts.field12 : 1), false);
    }
    for (const k of Object.keys(PROPS)) {
      const b = bets[k];
      if (!b) continue;
      if (PROP_HITS[k].includes(t)) E(k, 'flat', 'win', b.amt, b.amt * PROPS[k][0], true);
      else E(k, 'flat', 'lose', b.amt);
      delete bets[k];
    }
    for (const h of HOPS) {
      const k = hopKey(h), b = bets[k];
      if (!b) continue;
      const hit = (d1 === h[0] && d2 === h[1]) || (d1 === h[1] && d2 === h[0]);
      if (hit) E(k, 'flat', 'win', b.amt, b.amt * (h[0] === h[1] ? 30 : 15), true);
      else E(k, 'flat', 'lose', b.amt);
      delete bets[k];
    }
    // Lucky Roller: track the numbers rolled since the last 7.
    const hits = t === 7 ? [] : [...new Set([...(st.hits || []), t])].sort((a, b) => a - b);
    for (const k of Object.keys(LUCKY)) {
      const b = bets[k];
      if (!b) continue;
      if (t === 7) { E(k, 'flat', 'lose', b.amt); delete bets[k]; }
      else if (LUCKY[k].nums.every((x) => hits.includes(x))) { E(k, 'flat', 'win', b.amt, b.amt * LUCKY[k].pays, true); delete bets[k]; }
    }

    let np = point;
    if (!on && NUMS.includes(t)) np = t;
    else if (on && (t === 7 || t === point)) np = null;
    return { point: np, bets, hits, events: ev, call: call(st.point, d1, d2), total: t, hard };
  }

  // What the stickman says.
  function call(point, d1, d2) {
    const t = d1 + d2, hard = d1 === d2, w = WORD[t];
    const how = [4, 6, 8, 10].includes(t) ? (hard ? ' the hard way' : ', easy') : '';
    if (point == null) {
      if (t === 7) return { big: 'Seven', line: 'Seven, front line winner! Pay the pass line.' };
      if (t === 11) return { big: 'Yo', line: 'Yo-leven, front line winner!' };
      if (t === 2) return { big: 'Craps', line: 'Aces, craps! Line away, pay the don’ts.' };
      if (t === 3) return { big: 'Craps', line: 'Ace-deuce, craps! Line away, pay the don’ts.' };
      if (t === 12) return { big: 'Craps', line: 'Twelve, craps! Line away, the don’ts push.' };
      return { big: w, line: `${w}${how}. The point is ${w.toLowerCase()}. Mark it!` };
    }
    if (t === 7) return { big: 'Seven out', line: 'Seven out, line away! Pay the don’ts. New shooter coming out.' };
    if (t === point) return { big: 'Winner', line: `${w}${how}, winner! Pay the line, the point is made.` };
    const extra = { 2: 'Aces, craps two.', 3: 'Ace-deuce, three craps three.', 11: 'Yo-leven!', 12: 'Twelve, midnight.', 9: 'Nine, center field nine.', 5: 'Five, no field five.' }[t];
    return { big: w, line: extra || `${w}${how}.` };
  }

  return { HOPS, hopKey, LUCKY, NUMS, WAYS, TAKE, LAY, PLACE, PROPS, ODDS_LIMITS, WORD, pay, pWin, name, num, info, effEdge, maxOdds, oddsBase, canPlace, canRemove, grade, resolve, call };
})();
if (typeof module !== 'undefined') module.exports = Craps;
