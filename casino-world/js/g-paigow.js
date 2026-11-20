// Casino World: Pai Gow Poker (53-card deck with joker), player vs dealer, with a Fortune-style 7-card bonus.
(function () {
  'use strict';

  // ---------------- pure logic (no DOM; exported for node tests) ----------------
  const B = 15;
  const W = [B ** 5, B ** 4, B ** 3, B ** 2, B, 1];
  const NAMES = ['High card', 'Pair', 'Two pair', 'Three of a kind', 'Straight', 'Flush', 'Full house', 'Four of a kind', 'Straight flush', 'Royal flush', 'Five aces'];
  const RW = { 14: 'Ace', 13: 'King', 12: 'Queen', 11: 'Jack', 10: 'Ten', 9: 'Nine', 8: 'Eight', 7: 'Seven', 6: 'Six', 5: 'Five', 4: 'Four', 3: 'Three', 2: 'Two' };
  const RP = { 14: 'Aces', 13: 'Kings', 12: 'Queens', 11: 'Jacks', 10: 'Tens', 9: 'Nines', 8: 'Eights', 7: 'Sevens', 6: 'Sixes', 5: 'Fives', 4: 'Fours', 3: 'Threes', 2: 'Twos' };
  const scoreOf = (cat, kick) => { let s = cat * W[0]; for (let i = 0; i < 5; i++) s += (kick[i] || 0) * W[i + 1]; return s; };

  // Natural 5-card hand. House rule: A-2-3-4-5 is the second-highest straight (kick 13.5, between A-high and K-high).
  function base5(cards) {
    const rs = cards.map((c) => c.r).sort((a, b) => b - a);
    const cnt = {}; rs.forEach((r) => (cnt[r] = (cnt[r] || 0) + 1));
    const g = Object.entries(cnt).map(([r, n]) => [n, +r]).sort((a, b) => b[0] - a[0] || b[1] - a[1]);
    const flush = cards.every((c) => c.s === cards[0].s && c.s !== 'x');
    let st = 0;
    if (g.length === 5) { if (rs[0] - rs[4] === 4) st = rs[0]; else if (rs[0] === 14 && rs[1] === 5) st = 13.5; }
    let rank, kick;
    if (st && flush) { rank = st === 14 ? 9 : 8; kick = [st]; }
    else if (g[0][0] === 4) { rank = 7; kick = g.map((x) => x[1]); }
    else if (g[0][0] === 3 && g[1][0] === 2) { rank = 6; kick = g.map((x) => x[1]); }
    else if (flush) { rank = 5; kick = rs; }
    else if (st) { rank = 4; kick = [st]; }
    else if (g[0][0] === 3) { rank = 3; kick = g.map((x) => x[1]); }
    else if (g[0][0] === 2 && g[1][0] === 2) { rank = 2; kick = g.map((x) => x[1]); }
    else if (g[0][0] === 2) { rank = 1; kick = g.map((x) => x[1]); }
    else { rank = 0; kick = rs; }
    return { rank, kick, score: scoreOf(Math.min(rank, 8), kick) };
  }

  // Joker-aware 5-card hand: the joker is an ace, or completes a straight, flush or straight flush. Four aces + joker = five aces.
  // In a flush/straight the joker becomes the highest rank not already in the hand.
  function eval5(cards) {
    const nat = cards.filter((c) => !c.joker);
    let e;
    if (nat.length === 5) e = base5(nat);
    else if (nat.filter((c) => c.r === 14).length === 4) e = { rank: 10, kick: [14], score: scoreOf(10, [14]) };
    else {
      e = base5([...nat, { r: 14, s: 'x' }]);
      const present = new Set(nat.map((c) => c.r));
      const suit = nat.every((c) => c.s === nat[0].s) ? nat[0].s : 'x';
      for (let r = 2; r <= 14; r++) {
        if (present.has(r)) continue;
        const t = base5([...nat, { r, s: suit }]);
        if ((t.rank === 4 || t.rank === 5 || t.rank === 8 || t.rank === 9) && t.score > e.score) e = t;
      }
    }
    e.name = describe(e); e.cat = NAMES[e.rank];
    return e;
  }
  // 2-card hand; the joker is always an ace here. Scored on the same scale as eval5 so high vs low compares directly.
  function eval2(cards) {
    const rs = cards.map((c) => (c.joker ? 14 : c.r)).sort((a, b) => b - a);
    const pair = rs[0] === rs[1];
    const e = pair ? { rank: 1, kick: [rs[0]] } : { rank: 0, kick: rs };
    e.score = scoreOf(e.rank, e.kick);
    e.name = pair ? 'Pair of ' + RP[rs[0]] : RW[rs[0]] + '-' + RW[rs[1]].toLowerCase();
    e.cat = NAMES[e.rank];
    return e;
  }
  function describe(e) {
    const k = e.kick;
    switch (e.rank) {
      case 10: return 'Five aces';
      case 9: return 'Royal flush';
      case 8: return k[0] === 13.5 ? 'Straight flush, wheel' : 'Straight flush to the ' + RW[k[0]];
      case 7: return 'Four ' + RP[k[0]];
      case 6: return RP[k[0]] + ' full of ' + RP[k[1]];
      case 5: return RW[k[0]] + '-high flush';
      case 4: return k[0] === 13.5 ? 'Wheel straight (A-5)' : 'Straight to the ' + RW[k[0]];
      case 3: return 'Three ' + RP[k[0]];
      case 2: return 'Two pair, ' + RP[k[0]] + ' and ' + RP[k[1]];
      case 1: return 'Pair of ' + RP[k[0]];
      default: return RW[k[0]] + ' high';
    }
  }

  const SPLITS = []; for (let i = 0; i < 7; i++) for (let j = i + 1; j < 7; j++) SPLITS.push([i, j]);
  function split(cards, low) { return { hi: cards.filter((_, i) => !low.includes(i)), lo: low.map((i) => cards[i]) }; }
  function check(cards, low) {
    const { hi, lo } = split(cards, low);
    const h = eval5(hi), l = eval2(lo);
    return { h, l, ok: h.score > l.score };
  }

  // House way (the dealer's fixed setting, also offered to the player).
  function houseWay(cards) {
    const R = (i) => (cards[i].joker ? 14 : cards[i].r);
    const by = {};
    cards.forEach((c, i) => { (by[R(i)] = by[R(i)] || []).push(i); });
    const groups = Object.entries(by).map(([r, ix]) => ({ r: +r, ix })).sort((a, b) => b.ix.length - a.ix.length || b.r - a.r);
    const singles = groups.filter((g) => g.ix.length === 1).map((g) => g.ix[0]);
    const pairs = groups.filter((g) => g.ix.length === 2);
    const trips = groups.filter((g) => g.ix.length === 3);
    const quads = groups.filter((g) => g.ix.length >= 4);
    const top2 = (pool) => pool.slice().sort((a, b) => R(b) - R(a)).slice(0, 2);
    let low, kind;
    if (quads.length) {
      const q = quads[0];
      const other = groups.filter((g) => g !== q && g.ix.length >= 2).sort((a, b) => b.r - a.r)[0];
      if (q.ix.length === 5) { kind = 'fiveaces'; low = other ? other.ix.slice(0, 2) : q.ix.slice(0, 2); }
      else if (other) { kind = 'quads'; low = other.ix.slice(0, 2); }
      else if (q.r <= 6) { kind = 'quads'; low = top2(singles); }
      else if (q.r <= 10) { kind = 'quads'; low = singles.some((i) => R(i) === 14) ? top2(singles) : q.ix.slice(0, 2); }
      else { kind = 'quads'; low = q.ix.slice(0, 2); }
    } else if (trips.length >= 2) { kind = 'fh'; low = trips[0].ix.slice(0, 2); }
    else if (trips.length && pairs.length) { kind = 'fh'; low = pairs[0].ix.slice(0, 2); }
    else if (trips.length) {
      kind = 'trips';
      low = trips[0].r === 14 ? [trips[0].ix[0], top2(singles)[0]] : top2(singles);
    } else if (pairs.length >= 3) { kind = 'threepair'; low = pairs[0].ix.slice(0, 2); }
    else if (pairs.length === 2) {
      kind = 'twopair';
      const hasAce = singles.some((i) => R(i) === 14);
      if (pairs[0].r >= 11 || !hasAce) low = pairs[1].ix.slice(0, 2);
      else low = top2(singles);
    } else if (pairs.length === 1) { kind = 'pair'; low = top2(singles); }
    else { kind = 'none'; const s = singles.slice().sort((a, b) => R(b) - R(a)); low = [s[1], s[2]]; }

    // Straight / flush override: with no pair, one pair or trips (not aces), play the straight or flush in the
    // high hand with the best two-card hand that allows. A straight flush is always played unless holding quads or five aces.
    const sf = [];
    for (const lw of SPLITS) { const c = check(cards, lw); if (c.ok && c.h.rank >= 4 && c.h.rank <= 9 && c.h.rank !== 6 && c.h.rank !== 7) sf.push({ lw, c }); }
    if (sf.length) {
      sf.sort((a, b) => b.c.l.score - a.c.l.score);
      const bestSF = sf.filter((x) => x.c.h.rank >= 8).sort((a, b) => b.c.l.score - a.c.l.score)[0];
      if (bestSF && kind !== 'quads' && kind !== 'fiveaces') low = bestSF.lw;
      else if (kind === 'none' || kind === 'pair' || (kind === 'trips' && trips[0].r !== 14)) low = sf[0].lw;
    }
    low = low.slice().sort((a, b) => a - b);
    if (!check(cards, low).ok) {
      // Safety net: best valid split by low hand strength.
      let best = null;
      for (const lw of SPLITS) { const c = check(cards, lw); if (c.ok && (!best || c.l.score > best.c.l.score || (c.l.score === best.c.l.score && c.h.score > best.c.h.score))) best = { lw, c }; }
      low = best.lw;
    }
    return low;
  }

  // Compare: ties ("copies") go to the dealer.
  function result(pc, pLow, dc, dLow) {
    const p = check(pc, pLow), d = check(dc, dLow);
    const hi = p.h.score > d.h.score ? 1 : -1, lo = p.l.score > d.l.score ? 1 : -1;
    const out = hi + lo > 0 ? 'win' : hi + lo < 0 ? 'lose' : 'push';
    return { p, d, hi, lo, out };
  }
  const r2 = (n) => Math.round(n * 100) / 100;
  // Gross returned on the main bet: win = stake + 95% of stake (5% commission, to the cent).
  function mainGross(bet, out) { return out === 'win' ? r2(bet + r2(bet * 0.95)) : out === 'push' ? bet : 0; }

  // Fortune-style bonus on the player's 7 cards. Pays odds "to 1".
  const BONUS = [
    ['sf7n', 'Natural 7-card straight flush', 8000],
    ['sf7j', '7-card straight flush with joker', 1000],
    ['five', 'Five aces', 400],
    ['royaln', 'Natural royal flush', 150],
    ['sf', 'Straight flush or royal with joker', 50],
    ['quads', 'Four of a kind', 25],
    ['fh', 'Full house', 5],
    ['flush', 'Flush', 4],
    ['trips', 'Three of a kind', 3],
    ['straight', 'Straight', 2]
  ];
  function combos5(arr) { const out = []; const n = arr.length; for (let a = 0; a < n; a++) for (let b = a + 1; b < n; b++) { out.push(arr.filter((_, i) => i !== a && i !== b)); } return out; }
  function sevenSF(cards) {
    const nat = cards.filter((c) => !c.joker); const jk = cards.length - nat.length;
    if (!nat.every((c) => c.s === nat[0].s)) return false;
    const rs = new Set(nat.map((c) => c.r)); if (rs.size !== nat.length) return false;
    for (let lo = 1; lo <= 8; lo++) {
      let have = 0;
      for (let r = lo; r < lo + 7; r++) if (rs.has(r === 1 ? 14 : r)) have++;
      if (have === nat.length && have + jk === 7) return true;
    }
    return false;
  }
  function bonus(cards) {
    const jk = cards.some((c) => c.joker);
    if (sevenSF(cards)) return jk ? BONUS[1] : BONUS[0];
    let best = null;
    for (const h of combos5(cards)) { const e = eval5(h); if (!best || e.rank > best.rank) best = e; }
    if (best.rank === 10) return BONUS[2];
    if (best.rank === 9) {
      const nat = cards.filter((c) => !c.joker);
      const natRoyal = 'shdc'.split('').some((s) => [10, 11, 12, 13, 14].every((r) => nat.some((c) => c.r === r && c.s === s)));
      return natRoyal ? BONUS[3] : BONUS[4];
    }
    const map = { 8: 4, 7: 5, 6: 6, 5: 7, 4: 9, 3: 8 };
    return best.rank in map ? BONUS[map[best.rank]] : null;
  }
  function deck53() {
    const d = []; for (const s of 'shdc') for (let r = 2; r <= 14; r++) d.push({ r, s });
    d.push({ joker: true, r: 15, s: 'j' }); return d;
  }
  const sortDesc = (cs) => cs.slice().sort((a, b) => (b.joker ? 15 : b.r) - (a.joker ? 15 : a.r) || (a.s < b.s ? -1 : 1));

  const L = { eval5, eval2, base5, check, houseWay, result, mainGross, bonus, BONUS, deck53, sortDesc, SPLITS, sevenSF };
  if (typeof module !== 'undefined' && module.exports) module.exports = L;
  if (typeof window === 'undefined' || !window.CW) return;

  // ---------------- UI ----------------
  const CSS = `
.g-paigow .pg-wrap { display: grid; gap: 12px; }
.g-paigow .felt { display: grid; gap: 10px; }
.g-paigow .card { --cw: clamp(38px, 10.6vw, 64px); }
.g-paigow .pg-side { display: grid; gap: 4px; }
.g-paigow .pg-row { display: grid; grid-template-columns: auto auto; justify-content: center; gap: 14px; align-items: start; }
.g-paigow .pg-col { display: grid; gap: 3px; min-width: 0; }
.g-paigow .pg-col .hand { min-height: calc(var(--cw, 52px) * 1.4); gap: 4px; flex-wrap: nowrap; }
.g-paigow .pg-col .hand { --cw: clamp(38px, 10.6vw, 64px); }
.g-paigow .pg-col.lo .hand { justify-content: flex-end; }
.g-paigow .pg-col.hi .hand { justify-content: flex-start; }
.g-paigow .pg-col .hand-label { min-height: 1.2em; }
.g-paigow .pg-col.lo .hand-label { text-align: right; } .g-paigow .pg-col.hi .hand-label { text-align: left; }
.g-paigow .pg-bets .spot.has, .g-paigow .pg-bets .spot.fortune.has { color: transparent; }
.g-paigow .pg-col.win .hand-label { color: #a6f2c4; }
.g-paigow .pg-col.lose .hand-label { color: #ffb4a8; }
.g-paigow .pg-col.win .hand { filter: drop-shadow(0 0 8px rgba(103,214,154,.55)); }
.g-paigow .pg-col.lose .hand .card { filter: brightness(.72); }
.g-paigow .pg-seven { display: flex; justify-content: center; gap: 4px; flex-wrap: nowrap; min-height: calc(clamp(38px, 10.6vw, 64px) * 1.4); }
.g-paigow .pg-player .card { cursor: pointer; transition: transform .15s; }
.g-paigow .pg-player.setting .card:hover { transform: translateY(-4px); }
.g-paigow .pg-player.setting .card:focus-visible { outline: 2px solid var(--gold); outline-offset: 2px; }
.g-paigow .pg-player:not(.setting) .card { cursor: default; }
.g-paigow .pg-status { text-align: center; font-size: .85rem; color: rgba(255,246,222,.8); min-height: 1.4em; }
.g-paigow .pg-status.bad { color: #ffc2b6; }
.g-paigow .pg-status.ok { color: #c9f5da; }
.g-paigow .pg-bets { display: flex; justify-content: center; gap: 22px; flex-wrap: wrap; margin-top: 6px; }
.g-paigow .pg-bets .spot { width: 86px; height: 86px; }
.g-paigow .pg-bets .spot.fortune { width: 70px; height: 70px; min-width: 70px; min-height: 70px; border-style: dashed; border-color: rgba(227,189,98,.7); color: var(--gold); font-size: .6rem; }
.g-paigow .spot-lbl { position: absolute; bottom: -18px; left: 50%; transform: translateX(-50%); font-size: .6rem; white-space: nowrap; color: rgba(255,246,222,.7); }
.g-paigow .pg-dealer-tag { text-align: center; font-size: .72rem; letter-spacing: .14em; text-transform: uppercase; color: rgba(255,246,222,.7); }
.g-paigow .pg-arc { text-align: center; font-family: var(--f-display); color: rgba(255,246,222,.32); font-size: clamp(.7rem, 2.6vw, .95rem); letter-spacing: .16em; text-transform: uppercase; border-top: 1px solid rgba(255,246,222,.18); border-bottom: 1px solid rgba(255,246,222,.18); padding: 4px 0; }
.g-paigow .pg-foot { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 12px; }
@media (max-width: 760px) { .g-paigow .pg-foot { grid-template-columns: minmax(0, 1fr); } }
.g-paigow .pg-hist { display: flex; flex-wrap: wrap; gap: 6px; font-family: var(--f-mono); font-size: .78rem; }
.g-paigow .pg-hist span { padding: 2px 8px; border-radius: 999px; background: var(--panel-2); border: 1px solid var(--line); }
.g-paigow .pg-hist .w { color: var(--good); } .g-paigow .pg-hist .l { color: var(--bad); } .g-paigow .pg-hist .p { color: var(--muted); }
.g-paigow .panel h3 { font-size: 1.05rem; margin-bottom: 6px; }
.g-paigow .pg-note { color: var(--muted); font-size: .8rem; margin: 6px 0 0; }
@media (max-width: 480px) { .g-paigow .pg-row { gap: 6px; } .g-paigow .pg-col .hand { gap: 2px; } .g-paigow .pg-seven { gap: 2px; } .g-paigow .card { --cw: clamp(34px, 10vw, 64px); } .g-paigow .pg-col .hand, .g-paigow .pg-seven { --cw: clamp(34px, 10vw, 64px); } }
`;
  function style() { if (!document.getElementById('st-paigow')) { const s = document.createElement('style'); s.id = 'st-paigow'; s.textContent = CSS; document.head.appendChild(s); } }

  const STAKES = [
    { id: '5', label: '$5 min \u00b7 $500 max', min: 5, max: 500 },
    { id: '10', label: '$10 min \u00b7 $1,000 max', min: 10, max: 1000 },
    { id: '25', label: '$25 min \u00b7 $2,500 max', min: 25, max: 2500 },
    { id: '100', label: '$100 min \u00b7 $10,000 max', min: 100, max: 10000 }
  ];

  CW.register({
    id: 'paigow', name: 'Pai Gow Poker', section: 'tables', felt: '#4a1a14', glyph: 'PG',
    blurb: 'Seven cards, two hands, one joker. Beat both of the dealer\u2019s hands; 5% commission on wins.',
    stakes: STAKES,
    rules: `<p>You and the dealer each get seven cards from a 53-card deck (one joker). Split yours into a <b>five-card high hand</b> and a <b>two-card low hand</b>. The high hand must outrank the low hand; the table will not let you set a fouled hand and tells you why.</p>
<h4>Settling</h4><ul><li>Win both hands: paid 1 to 1, less a 5% commission (to the cent).</li><li>Win one, lose one: push.</li><li>Lose both: lose. Ties (copies) go to the dealer.</li></ul>
<h4>The joker</h4><p>The joker is an ace, or completes a straight, flush or straight flush (it takes the highest rank missing). Four aces plus the joker is <b>five aces</b>, the top hand. In the two-card hand the joker is always an ace.</p>
<h4>House rules</h4><p>A-2-3-4-5 is the second-highest straight (above K-high). The dealer sets by the house way: pair goes high and the next two cards go low; two pair split when the top pair is jacks or better or there is no ace to play low; full houses put the pair low; straights and flushes are played over a single pair or trips.</p><p>Tap <b>House way</b> to have the dealer's method set your hand for you.</p>
<h4>Fortune bonus (optional, pays on your seven cards, odds to 1)</h4>
<table class="paytable">${BONUS.map((b) => `<tr><td>${b.name || b[1]}</td><td>${b[2].toLocaleString()} to 1</td></tr>`).join('')}</table>
<p>The bonus is decided by your best five cards from seven (or all seven for a 7-card straight flush), regardless of how you set the hand or whether the main bet wins. Needs a main bet.</p>`,
    mount(root, ctx) {
      style();
      const { Cards, Chips, money, wait, sfx, fx } = ctx;
      root.innerHTML = `<div class="pg-wrap">
  <div class="felt">
    <div class="pg-side pg-dealer"><div class="pg-dealer-tag">Dealer</div>
      <div class="pg-seven" data-r="dseven"></div>
      <div class="pg-row" data-r="drow" hidden><div class="pg-col lo"><div class="hand" data-r="dlo"></div><div class="hand-label" data-r="dlol"></div></div><div class="pg-col hi"><div class="hand" data-r="dhi"></div><div class="hand-label" data-r="dhil"></div></div></div>
    </div>
    <div class="pg-arc">Pai Gow Poker \u00b7 Joker plays as an ace or completes a straight or flush</div>
    <div class="dealer-msg" data-r="msg" aria-live="polite">Place your bet, then deal.</div>
    <div class="pg-side pg-player" data-r="player">
      <div class="pg-row"><div class="pg-col lo"><div class="hand-label">Low \u00b7 2</div><div class="hand" data-r="plo"></div><div class="hand-label" data-r="plol"></div></div>
      <div class="pg-col hi"><div class="hand-label">High \u00b7 5</div><div class="hand" data-r="phi"></div><div class="hand-label" data-r="phil"></div></div></div>
      <div class="pg-status" data-r="status"></div>
    </div>
    <div class="pg-bets"><div data-r="bet" tabindex="0" role="button" aria-label="Main bet">Bet<span class="spot-lbl">1 to 1 less 5%</span></div><div data-r="fort" class="fortune" tabindex="0" role="button" aria-label="Fortune bonus bet">Fortune<span class="spot-lbl">bonus</span></div></div>
    <div class="btn-row" style="margin-top:20px">
      <button class="btn primary" data-r="deal" type="button">Deal</button>
      <button class="btn" data-r="house" type="button" hidden>House way</button>
      <button class="btn primary" data-r="set" type="button" hidden>Set hand</button>
    </div>
  </div>
  <div data-r="rack"></div>
  <div class="pg-foot">
    <div class="panel"><h3>Fortune bonus</h3><table class="paytable" data-r="pt">${BONUS.map((b) => `<tr data-k="${b[0]}"><td>${b[1]}</td><td>${b[2].toLocaleString()}:1</td></tr>`).join('')}</table></div>
    <div class="panel"><h3>Last hands</h3><div class="pg-hist" data-r="hist"><span class="p">No hands yet</span></div>
      <p class="pg-note">Tap a card to move it between hands. Two cards go low. Right-click or long-press a bet to take chips back.</p></div>
  </div>
</div>`;
      const q = (k) => root.querySelector(`[data-r="${k}"]`);
      const el = { msg: q('msg'), dseven: q('dseven'), drow: q('drow'), dlo: q('dlo'), dhi: q('dhi'), dlol: q('dlol'), dhil: q('dhil'), player: q('player'), plo: q('plo'), phi: q('phi'), plol: q('plol'), phil: q('phil'), status: q('status'), deal: q('deal'), house: q('house'), set: q('set'), pt: q('pt'), hist: q('hist') };
      const rack = Chips.rack(q('rack'), Chips.denomsFor(ctx.stake.min));
      { const ds = Chips.denomsFor(ctx.stake.min); rack.set(ds.find((d) => d >= ctx.stake.min) || ds[0]); }
      let phase = 'bet';
      const canBet = () => phase === 'bet';
      const betSpot = Chips.spot(q('bet'), { ctx, rack, max: ctx.stake.max, canBet, onChange: paintDeal });
      const fortSpot = Chips.spot(q('fort'), { ctx, rack, max: ctx.stake.max, canBet, onChange: paintDeal });
      let pc = [], dc = [], low = [], cardEls = [], last = null, hist = [], alive = true;

      function msg(t, tone) { el.msg.textContent = t; el.msg.className = 'dealer-msg' + (tone ? ' ' + tone : ''); }
      function paintDeal() {
        if (phase !== 'bet') return;
        el.deal.textContent = !betSpot.amount && !fortSpot.amount && last ? `Rebet ${money(last.bet + last.fort)} & deal` : 'Deal';
      }
      // Spot keyboard support
      for (const s of [q('bet'), q('fort')]) s.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); s.click(); } });

      function clearTable() {
        for (const k of ['dseven', 'dlo', 'dhi', 'plo', 'phi']) el[k].innerHTML = '';
        for (const k of ['dlol', 'dhil', 'plol', 'phil']) el[k].textContent = '';
        el.drow.hidden = true; el.dseven.hidden = false; el.status.textContent = ''; el.status.className = 'pg-status';
        root.querySelectorAll('.pg-col').forEach((c) => c.classList.remove('win', 'lose'));
        root.querySelectorAll('.spot').forEach((s) => s.classList.remove('win', 'lose'));
        el.pt.querySelectorAll('tr').forEach((r) => r.classList.remove('hit'));
      }

      async function deal() {
        if (phase !== 'bet') return;
        if (!betSpot.amount && !fortSpot.amount && last) {
          const need = last.bet + last.fort;
          if (ctx.bank() < need) { ctx.toast('Not enough for the rebet', 'lose'); return; }
          ctx.bet(last.bet); betSpot.set(last.bet);
          if (last.fort) { ctx.bet(last.fort); fortSpot.set(last.fort); }
        }
        if (betSpot.amount < ctx.stake.min) { ctx.toast(`Table minimum is ${money(ctx.stake.min)} on the main bet`, 'info'); return; }
        last = { bet: betSpot.amount, fort: fortSpot.amount };
        phase = 'deal'; betSpot.lock(true); fortSpot.lock(true); el.deal.hidden = true;
        clearTable();
        const deck = Cards.shuffle(deck53());
        pc = sortDesc(deck.slice(0, 7)); dc = deck.slice(7, 14);
        msg('Dealing seven cards each\u2026');
        cardEls = [];
        for (let i = 0; i < 7; i++) {
          if (!alive) return;
          Cards.deal(el.dseven, null, { down: true });
          await wait(90);
        }
        low = [];
        for (let i = 0; i < 7; i++) {
          if (!alive) return;
          const e = Cards.el(pc[i], { delay: 0 }); e.tabIndex = 0; e.setAttribute('role', 'button'); e.dataset.i = i;
          cardEls.push(e); el.phi.appendChild(e); sfx('card');
          await wait(110);
        }
        phase = 'set';
        el.player.classList.add('setting');
        el.house.hidden = false; el.set.hidden = false;
        msg('Set your hands: tap two cards for the low hand.');
        paintSet();
      }

      function toggle(i) {
        if (phase !== 'set') return;
        const k = low.indexOf(i);
        if (k >= 0) low.splice(k, 1); else { low.push(i); if (low.length > 2) low.shift(); }
        sfx('click'); paintSet();
      }
      el.player.addEventListener('click', (e) => { const c = e.target.closest('.card'); if (c && c.dataset.i != null) toggle(+c.dataset.i); });
      el.player.addEventListener('keydown', (e) => { const c = e.target.closest('.card'); if (c && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); toggle(+c.dataset.i); c.focus(); } });

      function paintSet() {
        const lo = low.slice().sort((a, b) => a - b);
        // keep order: low in index order, high in index order
        lo.forEach((i) => el.plo.appendChild(cardEls[i]));
        for (let i = 0; i < 7; i++) if (!lo.includes(i)) el.phi.appendChild(cardEls[i]);
        if (lo.length < 2) {
          el.plol.textContent = ''; el.phil.textContent = '';
          el.status.className = 'pg-status'; el.status.textContent = `Pick ${2 - lo.length} more card${lo.length === 1 ? '' : 's'} for the low hand, or tap House way.`;
          el.set.disabled = true; return;
        }
        const c = check(pc, lo);
        el.plol.innerHTML = `<b>${c.l.name}</b>`; el.phil.innerHTML = `<b>${c.h.name}</b>`;
        if (c.ok) { el.status.className = 'pg-status ok'; el.status.textContent = 'Legal setting. Tap Set hand to play it.'; el.set.disabled = false; }
        else {
          el.status.className = 'pg-status bad';
          el.status.textContent = `Foul: your two-card hand (${c.l.name}) outranks your five-card hand (${c.h.name}). The five-card hand must be higher.`;
          el.set.disabled = true;
        }
      }
      el.house.addEventListener('click', () => { if (phase !== 'set') return; low = houseWay(pc); sfx('chip'); paintSet(); });
      el.set.addEventListener('click', () => { if (phase === 'set' && low.length === 2 && check(pc, low.slice().sort((a, b) => a - b)).ok) showdown(); });
      el.deal.addEventListener('click', deal);

      async function showdown() {
        phase = 'reveal';
        el.player.classList.remove('setting'); el.house.hidden = true; el.set.hidden = true;
        el.status.textContent = ''; el.status.className = 'pg-status';
        const pLow = low.slice().sort((a, b) => a - b);
        msg('Dealer turns over and sets the house way\u2026');
        const backs = [...el.dseven.children];
        for (let i = 0; i < 7; i++) { if (!alive) return; Cards.flip(backs[i], dc[i]); await wait(120); }
        await wait(500);
        const ds = sortDesc(dc); const dLow = houseWay(ds);
        el.dseven.hidden = true; el.drow.hidden = false;
        ds.forEach((c, i) => (dLow.includes(i) ? el.dlo : el.dhi).appendChild(Cards.el(c)));
        const r = result(pc, pLow, ds, dLow);
        el.dlol.innerHTML = `<b>${r.d.l.name}</b>`; el.dhil.innerHTML = `<b>${r.d.h.name}</b>`;
        await wait(600);
        if (!alive) return;
        const cols = root.querySelectorAll('.pg-player .pg-col');
        const dcols = root.querySelectorAll('.pg-dealer .pg-col');
        cols[0].classList.add(r.lo > 0 ? 'win' : 'lose'); dcols[0].classList.add(r.lo > 0 ? 'lose' : 'win');
        cols[1].classList.add(r.hi > 0 ? 'win' : 'lose'); dcols[1].classList.add(r.hi > 0 ? 'lose' : 'win');
        // money
        const bet = betSpot.amount, fort = fortSpot.amount;
        const g = mainGross(bet, r.out);
        let back = g, fNote = '';
        if (fort) {
          const b = bonus(pc);
          if (b) {
            const fg = r2(fort * (1 + b[2])); back = r2(back + fg); fNote = ` Fortune: ${b[1]} pays ${b[2].toLocaleString()} to 1 (${money(r2(fort * b[2]), { sign: true })}).`;
            const row = el.pt.querySelector(`[data-k="${b[0]}"]`); row && row.classList.add('hit');
            q('fort').classList.add('win');
          } else { fNote = ' Fortune bonus loses.'; q('fort').classList.add('lose'); }
        }
        const wager = r2(bet + fort), net = r2(back - wager);
        if (back > 0) ctx.pay(back);
        q('bet').classList.add(r.out === 'win' ? 'win' : r.out === 'lose' ? 'lose' : 'x');
        const hiTxt = r.hi > 0 ? 'High wins' : (r.p.h.score === r.d.h.score ? 'High copies (dealer)' : 'High loses');
        const loTxt = r.lo > 0 ? 'low wins' : (r.p.l.score === r.d.l.score ? 'low copies (dealer)' : 'low loses');
        const head = r.out === 'win' ? `You win both hands: ${money(r2(bet * 0.95), { sign: true })} after 5% commission.` : r.out === 'push' ? `${hiTxt}, ${loTxt}. Push.` : `${hiTxt}, ${loTxt}. Dealer wins.`;
        msg(`${head}${fNote} Net ${money(net, { sign: net > 0 })}.`, net > 0 ? 'win' : net < 0 ? 'lose' : '');
        if (net > 0) { sfx('win'); fx.coins(Math.min(30, 6 + Math.round(net / Math.max(1, bet))), q('bet')); }
        else if (net < 0 && r.out === 'lose') sfx('lose');
        hist.unshift({ net, out: r.out }); hist = hist.slice(0, 10);
        el.hist.innerHTML = hist.map((h) => `<span class="${h.net > 0 ? 'w' : h.net < 0 ? 'l' : 'p'}">${h.out === 'push' && !h.net ? 'Push' : money(h.net, { sign: h.net > 0 })}</span>`).join('');
        if (net >= 25 * wager) await fx.bigWin(net, 'Fortune hit');
        betSpot.set(0); fortSpot.set(0); betSpot.lock(false); fortSpot.lock(false);
        phase = 'bet'; el.deal.hidden = false; paintDeal();
        ctx.settle();
      }

      paintDeal();
      return {
        busy: () => phase !== 'bet',
        leave() { if (phase !== 'bet') return 0; const a = r2(betSpot.amount + fortSpot.amount); betSpot.set(0); fortSpot.set(0); return a; },
        destroy() { alive = false; }
      };
    }
  });
})();
