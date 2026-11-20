// Casino World: Ultimate Texas Hold'em. Ante = Blind, optional Trips; play 4x/3x preflop, 2x on the flop, 1x on the river.
(function () {
  'use strict';
  const r2 = (n) => Math.round(n * 100) / 100;

  // ---------------- pure logic (exported for node tests) ----------------
  // Poker hand ranks as in CW.Poker: 0 high .. 8 straight flush, 9 royal.
  const BLIND = { 9: 500, 8: 50, 7: 10, 6: 3, 5: 1.5, 4: 1 };
  const TRIPS = { 9: 50, 8: 40, 7: 30, 6: 8, 5: 7, 4: 4, 3: 3 };
  const NAMES = ['High card', 'Pair', 'Two pair', 'Three of a kind', 'Straight', 'Flush', 'Full house', 'Four of a kind', 'Straight flush', 'Royal flush'];
  // bets: { ante, blind, play, trips, folded }; p, d: CW.Poker.best() results. Returns gross amounts returned per bet.
  function settle(bets, p, d) {
    const out = { ante: 0, blind: 0, play: 0, trips: 0, outcome: 'fold', qual: d.rank >= 1 };
    if (bets.trips && TRIPS[p.rank] != null) out.trips = r2(bets.trips * (1 + TRIPS[p.rank]));
    if (bets.folded) return out;
    if (p.score > d.score) {
      out.outcome = 'win';
      out.play = r2(bets.play * 2);
      out.ante = out.qual ? r2(bets.ante * 2) : bets.ante;
      out.blind = r2(bets.blind + r2(bets.blind * (BLIND[p.rank] || 0)));
    } else if (p.score === d.score) {
      out.outcome = 'tie'; out.play = bets.play; out.ante = bets.ante; out.blind = bets.blind;
    } else {
      out.outcome = 'lose';
      out.ante = out.qual ? 0 : bets.ante;
    }
    return out;
  }

  // Basic strategy (well-known simplified version) used for the optional hint.
  function preflopRaise(h) {
    const [a, b] = h.map((c) => c.r).sort((x, y) => y - x); const suited = h[0].s === h[1].s;
    if (a === b) return a >= 3;
    if (a === 14) return true;
    if (a === 13) return suited || b >= 5;
    if (a === 12) return suited ? b >= 6 : b >= 8;
    if (a === 11) return suited ? b >= 8 : b >= 10;
    return false;
  }
  // Flop: bet 2x with two pair or better, a hidden pair (except pocket deuces), or four to a flush with a hidden 10+ of that suit.
  function flopBet(h, board, P) {
    const all = h.concat(board); const e = P.best(all);
    if (e.rank >= 2 && usesHole(h, board, P)) return true;
    if (hiddenPair(h, board) && !(h[0].r === 2 && h[1].r === 2)) return true;
    for (const s of 'shdc') {
      if (all.filter((c) => c.s === s).length >= 4 && h.some((c) => c.s === s && c.r >= 10)) return true;
    }
    return false;
  }
  function hiddenPair(h, board) { return h[0].r === h[1].r || h.some((c) => board.some((b) => b.r === c.r)); }
  function usesHole(h, board, P) {
    const b = board.length >= 5 ? P.best(board) : null; const all = P.best(h.concat(board));
    return !b || all.score > b.score;
  }
  // River: bet 1x with a hidden pair or better; otherwise bet when fewer than 21 unseen cards would give the dealer a better hand.
  function riverBet(h, board, P, deck52) {
    const mine = P.best(h.concat(board));
    if (hiddenPair(h, board) || (mine.rank >= 2 && usesHole(h, board, P))) return { bet: true };
    const seen = new Set(h.concat(board).map((c) => c.r + c.s));
    let outs = 0;
    for (const c of deck52) { if (seen.has(c.r + c.s)) continue; if (P.best(board.concat([c])).score > mine.score) outs++; }
    return { bet: outs < 21, outs };
  }
  const L = { settle, BLIND, TRIPS, NAMES, preflopRaise, flopBet, riverBet };
  if (typeof module !== 'undefined' && module.exports) module.exports = L;
  if (typeof window === 'undefined' || !window.CW) return;

  // ---------------- UI ----------------
  const CSS = `
.g-uth .ut-wrap { display: grid; gap: 12px; }
.g-uth .felt { display: grid; gap: 8px; }
.g-uth .card { --cw: clamp(42px, 11.5vw, 68px); }
.g-uth .ut-zone { display: grid; justify-items: center; gap: 3px; }
.g-uth .ut-cards { display: flex; justify-content: center; gap: 5px; flex-wrap: nowrap; min-height: calc(var(--cw) * 1.4); }
.g-uth .ut-cards .slot { width: var(--cw); height: calc(var(--cw) * 1.4); border: 1.5px dashed rgba(255,246,222,.22); border-radius: 7px; flex: none; }
.g-uth .ut-arc { text-align: center; font-family: var(--f-display); color: rgba(255,246,222,.45); letter-spacing: .12em; text-transform: uppercase; font-size: clamp(.72rem, 2.8vw, 1rem); }
.g-uth .ut-arc small { display: block; font-family: var(--f-body); font-size: .6rem; letter-spacing: .18em; color: rgba(255,246,222,.4); }
.g-uth .ut-bets { display: grid; grid-template-columns: repeat(4, auto); justify-content: center; align-items: end; gap: 6px clamp(8px, 3vw, 22px); margin-top: 6px; }
.g-uth .ut-bet { display: grid; justify-items: center; gap: 4px; }
.g-uth .ut-bet .spot { width: clamp(58px, 16vw, 78px); height: clamp(58px, 16vw, 78px); min-width: 0; min-height: 0; font-size: .62rem; }
.g-uth .ut-bet .spot.trips { border-style: dashed; border-color: rgba(227,189,98,.7); color: var(--gold); }
.g-uth .ut-bet .spot.mirror { cursor: default; }
.g-uth .ut-bet .spot.ghost .stack { opacity: .45; }
.g-uth .ut-bet small { font-size: .62rem; color: rgba(255,246,222,.65); letter-spacing: .08em; text-transform: uppercase; white-space: nowrap; }
.g-uth .ut-eq { align-self: center; font-family: var(--f-display); color: rgba(255,246,222,.4); font-size: 1.2rem; }
.g-uth .ut-hint { text-align: center; font-size: .82rem; color: rgba(255,246,222,.75); min-height: 1.3em; }
.g-uth .ut-hint b { color: var(--gold); }
.g-uth .ut-foot { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr) minmax(0, 1fr); gap: 12px; }
@media (max-width: 860px) { .g-uth .ut-foot { grid-template-columns: minmax(0, 1fr); } }
.g-uth .panel h3 { font-size: 1.05rem; margin-bottom: 6px; }
.g-uth .ut-hist { display: flex; flex-wrap: wrap; gap: 6px; font-family: var(--f-mono); font-size: .78rem; }
.g-uth .ut-hist span { padding: 2px 8px; border-radius: 999px; background: var(--panel-2); border: 1px solid var(--line); }
.g-uth .ut-hist .w { color: var(--good); } .g-uth .ut-hist .l { color: var(--bad); } .g-uth .ut-hist .p { color: var(--muted); }
.g-uth .ut-note { color: var(--muted); font-size: .8rem; margin: 6px 0 0; }
.g-uth .ut-opts { display: flex; justify-content: center; }
@media (max-width: 420px) { .g-uth .ut-cards { gap: 3px; } .g-uth .card { --cw: clamp(40px, 11.5vw, 68px); } .g-uth .ut-eq { display: none; } .g-uth .ut-bets { grid-template-columns: repeat(4, auto); } }
`;
  function style() { if (!document.getElementById('st-uth')) { const s = document.createElement('style'); s.id = 'st-uth'; s.textContent = CSS; document.head.appendChild(s); } }
  const pt = (o, labels) => Object.keys(o).sort((a, b) => b - a).map((k) => `<tr data-k="${k}"><td>${labels[k]}</td><td>${o[k] === 1.5 ? '3:2' : o[k] + ':1'}</td></tr>`).join('');

  CW.register({
    id: 'uth', name: "Ultimate Texas Hold'em", section: 'tables', felt: '#0d3d66', glyph: 'UTH',
    blurb: 'Heads-up hold\u2019em against the dealer. Raise 4x before the flop when you like your cards.',
    stakes: [
      { id: '5', label: '$5 min \u00b7 $500 max ante', min: 5, max: 500 },
      { id: '10', label: '$10 min \u00b7 $1,000 max ante', min: 10, max: 1000 },
      { id: '25', label: '$25 min \u00b7 $2,500 max ante', min: 25, max: 2500 },
      { id: '100', label: '$100 min \u00b7 $10,000 max ante', min: 100, max: 10000 }
    ],
    rules: `<p>Bet equal <b>Ante</b> and <b>Blind</b> (the Blind is matched automatically), plus an optional <b>Trips</b> bet. You and the dealer each get two cards; five community cards are shared.</p>
<ul><li><b>Before the flop</b>: check, or make a Play bet of 3x or 4x the ante.</li><li><b>After the flop</b>: if you checked, check again or play 2x.</li><li><b>After the river</b>: if you still have not played, play 1x or fold (fold loses Ante and Blind).</li></ul>
<p>You can bet only once per hand. Best five-card hand from seven wins.</p>
<h4>Settling</h4><ul><li>Dealer needs a <b>pair or better</b> to open. If not, the Ante pushes; Play and Blind still play against the dealer.</li><li>You win: Play pays 1 to 1, Ante 1 to 1 (if the dealer opened), Blind per the table below (pushes below a straight).</li><li>Dealer wins: Play, Ante (if opened) and Blind lose. Tie: all push.</li></ul>
<h4>Blind</h4><table class="paytable">${pt(BLIND, NAMES).replace(/data-k="\d"/g, '')}</table>
<h4>Trips (pays on your hand, win or lose)</h4><table class="paytable">${pt(TRIPS, NAMES).replace(/data-k="\d"/g, '')}</table>
<p>To start a hand you need enough left in your bank for at least a 1x Play bet.</p>`,
    mount(root, ctx) {
      style();
      const { Cards, Chips, Poker, money, wait, sfx, fx } = ctx;
      root.innerHTML = `<div class="ut-wrap">
  <div class="felt">
    <div class="ut-zone"><div class="hand-label" data-r="dl">Dealer</div><div class="ut-cards" data-r="dealer"><span class="slot"></span><span class="slot"></span></div></div>
    <div class="ut-arc">Ultimate Texas Hold'em<small>Dealer needs a pair to open</small></div>
    <div class="ut-zone"><div class="ut-cards" data-r="board"><span class="slot"></span><span class="slot"></span><span class="slot"></span><span class="slot"></span><span class="slot"></span></div></div>
    <div class="dealer-msg" data-r="msg" aria-live="polite">Place your ante, then deal.</div>
    <div class="ut-zone"><div class="ut-cards" data-r="hand"><span class="slot"></span><span class="slot"></span></div><div class="hand-label" data-r="hl">Your hand</div></div>
    <div class="ut-hint" data-r="hint"></div>
    <div class="ut-bets">
      <div class="ut-bet"><div data-r="trips" class="trips" tabindex="0" role="button" aria-label="Trips bet"></div><small>Trips</small></div>
      <div class="ut-bet"><div data-r="ante" tabindex="0" role="button" aria-label="Ante bet"></div><small>Ante</small></div>
      <div class="ut-bet"><div data-r="blind" class="spot mirror" aria-label="Blind bet, equal to the ante"><div class="spot-chips"></div></div><small>Blind</small></div>
      <div class="ut-bet"><div data-r="play" class="spot mirror" aria-label="Play bet"><div class="spot-chips"></div></div><small>Play</small></div>
    </div>
    <div class="btn-row" style="margin-top:8px" data-r="acts">
      <button class="btn primary" data-r="deal" type="button">Deal</button>
      <button class="btn" data-r="check" type="button" hidden>Check</button>
      <button class="btn" data-r="fold" type="button" hidden>Fold</button>
      <button class="btn primary" data-r="b3" type="button" hidden>Bet 3x</button>
      <button class="btn primary" data-r="b4" type="button" hidden>Bet 4x</button>
      <button class="btn primary" data-r="b2" type="button" hidden>Bet 2x</button>
      <button class="btn primary" data-r="b1" type="button" hidden>Bet 1x</button>
    </div>
    <div class="ut-opts"><button class="mini" data-r="adv" type="button" aria-pressed="false">Hints off</button></div>
  </div>
  <div data-r="rack"></div>
  <div class="ut-foot">
    <div class="panel"><h3>Blind pays</h3><table class="paytable" data-r="bt">${pt(BLIND, NAMES)}<tr data-k="lo"><td>Anything less</td><td>push</td></tr></table></div>
    <div class="panel"><h3>Trips pays</h3><table class="paytable" data-r="tt">${pt(TRIPS, NAMES)}</table></div>
    <div class="panel"><h3>Last hands</h3><div class="ut-hist" data-r="hist"><span class="p">No hands yet</span></div><p class="ut-note">Click Ante or Trips to add the selected chip; right-click or long-press to take one off. The Blind matches the Ante when you deal.</p></div>
  </div>
</div>`;
      const q = (k) => root.querySelector(`[data-r="${k}"]`);
      const el = {}; ['dl', 'dealer', 'board', 'msg', 'hand', 'hl', 'hint', 'trips', 'ante', 'blind', 'play', 'deal', 'check', 'fold', 'b1', 'b2', 'b3', 'b4', 'adv', 'bt', 'tt', 'hist'].forEach((k) => (el[k] = q(k)));
      const rack = Chips.rack(q('rack'), Chips.denomsFor(ctx.stake.min));
      { const ds = Chips.denomsFor(ctx.stake.min); rack.set(ds.find((d) => d >= ctx.stake.min) || ds[0]); }
      let phase = 'bet', alive = true, last = null, hist = [];
      let hints = CW.store.get('uth-hints', false);
      const canBet = () => phase === 'bet';
      const ante = Chips.spot(el.ante, { ctx, rack, max: ctx.stake.max, canBet, onChange: paintBets });
      const trips = Chips.spot(el.trips, { ctx, rack, max: ctx.stake.max, canBet, onChange: paintBets });
      for (const s of [el.ante, el.trips]) s.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); s.click(); } });
      let blind = 0, play = 0, ph = [], dh = [], board = [], dEls = [], bEls = [];

      const msg = (t, tone) => { el.msg.textContent = t; el.msg.className = 'dealer-msg' + (tone ? ' ' + tone : ''); };
      function paintBets() {
        const b = phase === 'bet' ? ante.amount : blind;
        el.blind.querySelector('.spot-chips').innerHTML = Chips.stackHTML(b);
        el.blind.classList.toggle('ghost', phase === 'bet' && b > 0); el.blind.classList.toggle('has', b > 0);
        el.play.querySelector('.spot-chips').innerHTML = Chips.stackHTML(play); el.play.classList.toggle('has', play > 0);
        if (phase === 'bet') el.deal.textContent = !ante.amount && !trips.amount && last ? `Rebet ${money(last.ante * 2 + last.trips)} & deal` : 'Deal';
      }
      const show = (...ks) => { for (const k of ['deal', 'check', 'fold', 'b1', 'b2', 'b3', 'b4']) el[k].hidden = !ks.includes(k); };
      const paintAdv = () => { el.adv.textContent = hints ? 'Hints on' : 'Hints off'; el.adv.setAttribute('aria-pressed', String(hints)); };
      el.adv.addEventListener('click', () => { hints = !hints; CW.store.set('uth-hints', hints); paintAdv(); hint(); });
      paintAdv();
      const full52 = []; for (const s of 'shdc') for (let r = 2; r <= 14; r++) full52.push({ r, s });
      function hint() {
        el.hint.innerHTML = '';
        if (!hints) return;
        if (phase === 'pre') el.hint.innerHTML = L.preflopRaise(ph) ? 'Basic strategy: <b>bet 4x</b>' : 'Basic strategy: <b>check</b>';
        else if (phase === 'flop') el.hint.innerHTML = L.flopBet(ph, board.slice(0, 3), Poker) ? 'Basic strategy: <b>bet 2x</b>' : 'Basic strategy: <b>check</b>';
        else if (phase === 'river') {
          const r = L.riverBet(ph, board, Poker, full52);
          el.hint.innerHTML = r.bet ? `Basic strategy: <b>bet 1x</b>${r.outs != null ? ` (dealer has ${r.outs} outs, under 21)` : ''}` : `Basic strategy: <b>fold</b> (dealer has ${r.outs} outs)`;
        }
      }
      function myHand(n) {
        const cs = ph.concat(board.slice(0, n));
        const e = cs.length >= 5 ? Poker.best(cs) : null;
        if (e) return NAMES[e.rank];
        return ph[0].r === ph[1].r ? 'Pocket pair' : (ph[0].s === ph[1].s ? 'Suited' : 'Offsuit');
      }
      function afford(x) { return ctx.bank() >= r2(ante.amount * x) - 1e-9; }

      function reset() {
        el.dealer.innerHTML = ''; el.board.innerHTML = '<span class="slot"></span>'.repeat(5); el.hand.innerHTML = '';
        el.dl.textContent = 'Dealer'; el.hl.textContent = 'Your hand'; el.hint.innerHTML = '';
        root.querySelectorAll('.spot').forEach((s) => s.classList.remove('win', 'lose'));
        root.querySelectorAll('.paytable tr').forEach((r) => r.classList.remove('hit'));
      }

      async function deal() {
        if (phase !== 'bet') return;
        if (!ante.amount && !trips.amount && last) {
          if (ctx.bank() < r2(last.ante * 3 + last.trips) - 1e-9) { ctx.toast('Not enough for the rebet plus a 1x play', 'lose'); return; }
          ctx.bet(last.ante); ante.set(last.ante);
          if (last.trips) { ctx.bet(last.trips); trips.set(last.trips); }
        }
        if (ante.amount < ctx.stake.min) { ctx.toast(`Table minimum is ${money(ctx.stake.min)} on the ante`, 'info'); return; }
        if (ctx.bank() < r2(ante.amount * 2) - 1e-9) { ctx.toast(`You need ${money(ante.amount * 2)} in the bank for the Blind and a 1x Play`, 'lose'); return; }
        ctx.bet(ante.amount); blind = ante.amount; play = 0;
        last = { ante: ante.amount, trips: trips.amount };
        phase = 'deal'; ante.lock(true); trips.lock(true); show(); paintBets();
        reset();
        const deck = Cards.deck(1);
        ph = [deck[0], deck[2]]; dh = [deck[1], deck[3]]; board = deck.slice(5, 10);
        msg('Dealing\u2026');
        dEls = [];
        for (let i = 0; i < 2; i++) {
          if (!alive) return;
          Cards.deal(el.hand, ph[i]); await wait(150);
          dEls.push(Cards.deal(el.dealer, null, { down: true })); await wait(150);
        }
        bEls = [...el.board.children];
        phase = 'pre'; el.hl.innerHTML = `Your hand \u00b7 <b>${myHand(0)}</b>`;
        msg('Check, or bet 3x or 4x the ante.');
        show('check', 'b3', 'b4');
        el.b3.disabled = !afford(3); el.b4.disabled = !afford(4);
        hint();
      }
      async function flipBoard(from, to) {
        for (let i = from; i < to; i++) {
          if (!alive) return;
          const e = Cards.el(board[i]); bEls[i].replaceWith(e); bEls[i] = e; sfx('card');
          await wait(200);
        }
      }
      async function bet(x) {
        if (!['pre', 'flop', 'river'].includes(phase)) return;
        const amt = r2(ante.amount * x);
        if (!ctx.bet(amt)) return;
        play = amt; sfx('chip'); show(); el.hint.innerHTML = '';
        const from = phase; phase = 'run'; paintBets();
        msg(`Play bet ${money(amt)} (${x}x).`);
        if (from === 'pre') { await wait(300); await flipBoard(0, 3); await wait(200); await flipBoard(3, 5); }
        else if (from === 'flop') { await wait(300); await flipBoard(3, 5); }
        await showdown(false);
      }
      async function check() {
        if (phase === 'pre') {
          phase = 'run'; show(); el.hint.innerHTML = ''; sfx('click'); msg('Check. The flop\u2026');
          await flipBoard(0, 3); if (!alive) return;
          phase = 'flop'; el.hl.innerHTML = `Your hand \u00b7 <b>${myHand(3)}</b>`;
          msg('Check, or bet 2x the ante.'); show('check', 'b2'); el.b2.disabled = !afford(2); hint();
        } else if (phase === 'flop') {
          phase = 'run'; show(); el.hint.innerHTML = ''; sfx('click'); msg('Check. Turn and river\u2026');
          await flipBoard(3, 5); if (!alive) return;
          phase = 'river'; el.hl.innerHTML = `Your hand \u00b7 <b>${myHand(5)}</b>`;
          msg('Bet 1x the ante, or fold.'); show('fold', 'b1'); el.b1.disabled = !afford(1); hint();
        }
      }
      el.deal.addEventListener('click', deal);
      el.check.addEventListener('click', check);
      el.b4.addEventListener('click', () => bet(4)); el.b3.addEventListener('click', () => bet(3));
      el.b2.addEventListener('click', () => bet(2)); el.b1.addEventListener('click', () => bet(1));
      el.fold.addEventListener('click', () => { if (phase === 'river') { phase = 'run'; show(); el.hint.innerHTML = ''; showdown(true); } });

      async function showdown(folded) {
        await wait(250); if (!alive) return;
        for (let i = 0; i < 2; i++) { Cards.flip(dEls[i], dh[i]); await wait(180); }
        const p = Poker.best(ph.concat(board)), d = Poker.best(dh.concat(board));
        const bets = { ante: ante.amount, blind, play, trips: trips.amount, folded };
        const s = settle(bets, p, d);
        el.hl.innerHTML = `Your hand \u00b7 <b>${NAMES[p.rank]}</b>`;
        el.dl.innerHTML = `Dealer \u00b7 <b>${NAMES[d.rank]}</b>${s.qual ? '' : ' \u00b7 does not open'}`;
        // highlight the winning five
        const best = (folded || s.outcome !== 'lose') ? p.cards : d.cards;
        root.querySelectorAll('.ut-cards .card').forEach((c) => { const k = c.card; c.classList.toggle('hl', !!k && best.some((b) => b.r === k.r && b.s === k.s)); });
        await wait(400); if (!alive) return;
        const back = r2(s.ante + s.blind + s.play + s.trips);
        const wagered = r2(bets.ante + bets.blind + bets.play + bets.trips);
        const net = r2(back - wagered);
        if (back > 0) ctx.pay(back);
        const mark = (spot, stake, got) => { if (!stake) return; spot.classList.add(got > stake ? 'win' : got < stake ? 'lose' : 'x'); };
        mark(el.ante, bets.ante, s.ante); mark(el.blind, bets.blind, s.blind); mark(el.play, bets.play, s.play); mark(el.trips, bets.trips, s.trips);
        if (s.outcome === 'win') { const row = el.bt.querySelector(`[data-k="${p.rank}"]`) || el.bt.querySelector('[data-k="lo"]'); row.classList.add('hit'); }
        if (bets.trips && TRIPS[p.rank] != null) el.tt.querySelector(`[data-k="${p.rank}"]`).classList.add('hit');
        const parts = [];
        if (folded) parts.push('You fold: Ante and Blind lose');
        else if (s.outcome === 'win') {
          parts.push(`${NAMES[p.rank]} beats ${NAMES[d.rank].toLowerCase()}`);
          parts.push(s.qual ? 'Ante pays' : 'dealer does not open, Ante pushes');
          parts.push(BLIND[p.rank] ? `Blind pays ${BLIND[p.rank] === 1.5 ? '3 to 2' : BLIND[p.rank] + ' to 1'}` : 'Blind pushes');
        } else if (s.outcome === 'tie') parts.push(`Tie with the dealer (${NAMES[p.rank].toLowerCase()}): everything pushes`);
        else parts.push(`Dealer's ${NAMES[d.rank].toLowerCase()} wins` + (s.qual ? '' : '; dealer did not open, Ante pushes'));
        if (bets.trips) parts.push(s.trips ? `Trips pays ${TRIPS[p.rank]} to 1` : 'Trips loses');
        msg(`${parts.join('. ')}. Net ${money(net, { sign: net > 0 })}.`, net > 0 ? 'win' : net < 0 ? 'lose' : '');
        if (net > 0) { sfx('win'); fx.coins(Math.min(36, 8 + Math.round(net / Math.max(1, bets.ante))), el.play); } else if (net < 0) sfx('lose');
        hist.unshift(net); hist = hist.slice(0, 10);
        el.hist.innerHTML = hist.map((h) => `<span class="${h > 0 ? 'w' : h < 0 ? 'l' : 'p'}">${h ? money(h, { sign: h > 0 }) : 'Push'}</span>`).join('');
        if (net >= 25 * Math.max(1, bets.ante + bets.blind)) await fx.bigWin(net, NAMES[p.rank]);
        await wait(300);
        ante.set(0); trips.set(0); blind = 0; play = 0; ante.lock(false); trips.lock(false);
        phase = 'bet'; show('deal'); paintBets();
        ctx.settle();
      }

      paintBets();
      return {
        busy: () => phase !== 'bet',
        leave() { if (phase !== 'bet') return 0; const a = r2(ante.amount + trips.amount); ante.set(0); trips.set(0); return a; },
        destroy() { alive = false; }
      };
    }
  });
})();
