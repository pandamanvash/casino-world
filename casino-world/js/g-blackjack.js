// Casino World: Blackjack. 6-deck shoe with cut card, dealer stands on all 17s, blackjack pays 3:2,
// double on any two (also after split), split to 4 hands, one card to split aces, late surrender,
// insurance 2:1 with dealer peek, up to three betting spots, Perfect Pairs side bet, basic strategy hints.
(function () {
  'use strict';

  // ---------------- pure rules (no DOM, node-testable) ----------------
  const BJ = (() => {
    const val = (c) => (c.r === 14 ? 11 : c.r >= 10 ? 10 : c.r);
    function total(cards) {
      let t = 0, a = 0;
      for (const c of cards) { t += val(c); if (c.r === 14) a++; }
      while (t > 21 && a) { t -= 10; a--; }
      return { t, soft: a > 0 };
    }
    const isBJ = (cards) => cards.length === 2 && total(cards).t === 21;
    const red = (c) => c.s === 'h' || c.s === 'd';
    // Perfect Pairs: returns [multiplier (net), name] or [0, '']
    function pairPay(a, b) {
      if (!a || !b || a.r !== b.r) return [0, ''];
      if (a.s === b.s) return [25, 'Perfect pair'];
      if (red(a) === red(b)) return [12, 'Coloured pair'];
      return [6, 'Mixed pair'];
    }
    // Dealer stands on all 17s.
    const dealerDone = (cards) => total(cards).t >= 17;
    // Gross return for a finished (non-surrendered) hand against the dealer's final hand.
    // h: { cards, bet, natural } natural = two-card 21 on an unsplit hand.
    function grossFor(h, dealer) {
      const p = total(h.cards).t, dBJ = isBJ(dealer), d = total(dealer).t;
      if (h.surrendered) return Math.round(h.bet * 50) / 100;
      if (p > 21) return 0;
      if (h.natural) return dBJ ? h.bet : Math.round(h.bet * 250) / 100;
      if (dBJ) return 0;
      if (d > 21 || p > d) return h.bet * 2;
      if (p === d) return h.bet;
      return 0;
    }
    // Basic strategy for 6 decks, S17, DAS, late surrender, no resplit aces.
    // o: { canDouble, canSplit, canSurrender }. Returns 'H' | 'S' | 'D' | 'P' | 'R'.
    function strategy(cards, up, o = {}) {
      const d = val(up);
      const { t, soft } = total(cards);
      if (o.canSplit && cards.length === 2 && val(cards[0]) === val(cards[1])) {
        const v = val(cards[0]);
        const split =
          v === 11 || v === 8 ||
          (v === 9 && ((d >= 2 && d <= 6) || d === 8 || d === 9)) ||
          (v === 7 && d <= 7) || (v === 6 && d <= 6) ||
          (v === 4 && (d === 5 || d === 6)) ||
          ((v === 3 || v === 2) && d <= 7);
        if (split) return 'P';
      }
      if (o.canSurrender && !soft && ((t === 16 && d >= 9) || (t === 15 && d === 10))) return 'R';
      const D = (fallback) => (o.canDouble ? 'D' : fallback);
      if (soft) {
        if (t >= 19) return 'S';
        if (t === 18) return d >= 3 && d <= 6 ? D('S') : d <= 8 ? 'S' : 'H';
        if (t === 17) return d >= 3 && d <= 6 ? D('H') : 'H';
        if (t === 15 || t === 16) return d >= 4 && d <= 6 ? D('H') : 'H';
        if (t === 13 || t === 14) return d >= 5 && d <= 6 ? D('H') : 'H';
        return 'H';
      }
      if (t >= 17) return 'S';
      if (t >= 13) return d <= 6 ? 'S' : 'H';
      if (t === 12) return d >= 4 && d <= 6 ? 'S' : 'H';
      if (t === 11) return d <= 10 ? D('H') : 'H';
      if (t === 10) return d <= 9 ? D('H') : 'H';
      if (t === 9) return d >= 3 && d <= 6 ? D('H') : 'H';
      return 'H';
    }
    return { val, total, isBJ, pairPay, dealerDone, grossFor, strategy };
  })();
  if (typeof module !== 'undefined' && module.exports) module.exports = BJ;
  if (typeof window === 'undefined' || !window.CW) return;

  const CW = window.CW;
  const r2 = CW.r2;
  const STAKES = [
    { id: '5', label: '$5 min · $500 max', min: 5, max: 500 },
    { id: '10', label: '$10 min · $1,000 max', min: 10, max: 1000 },
    { id: '25', label: '$25 min · $2,500 max', min: 25, max: 2500 },
    { id: '100', label: '$100 min · $10,000 max', min: 100, max: 10000 }
  ];
  const SEATS = 3, DECKS = 6, MAX_HANDS = 4;
  const ACT_NAME = { H: 'Hit', S: 'Stand', D: 'Double down', P: 'Split', R: 'Surrender' };

  const CSS = `
.g-blackjack .bj-felt { display: grid; gap: 10px; overflow-x: clip; }
.g-blackjack .bj-top { display: grid; grid-template-columns: 64px minmax(0,1fr) 64px; align-items: start; gap: 8px; }
.g-blackjack .bj-dealer { display: grid; gap: 4px; justify-items: center; min-width: 0; }
.g-blackjack .bj-dealer .hand { min-height: calc(var(--cw) * 1.4); }
.g-blackjack .bj-shoe, .g-blackjack .bj-tray { display: grid; justify-items: center; gap: 4px; font-size: .62rem; letter-spacing: .1em; text-transform: uppercase; color: rgba(255,246,222,.6); }
.g-blackjack .bj-shoe-box { position: relative; width: 52px; height: 40px; border-radius: 6px 14px 6px 6px; background: linear-gradient(160deg, #2a2a30, #0d0d10); box-shadow: inset 0 0 0 2px #444, 0 4px 8px rgba(0,0,0,.4); overflow: hidden; }
.g-blackjack .bj-shoe-box i { position: absolute; left: 4px; right: 4px; bottom: 4px; border-radius: 2px; background: repeating-linear-gradient(90deg, #8e2a3f 0 2px, #f4ecd8 2px 3px); transition: height .4s; }
.g-blackjack .bj-shoe-box b { position: absolute; left: 0; right: 0; height: 2px; background: #f2c94c; box-shadow: 0 0 4px #f2c94c; }
.g-blackjack .bj-tray-box { width: 40px; height: 40px; border-radius: 4px; border: 2px solid rgba(255,246,222,.3); position: relative; overflow: hidden; }
.g-blackjack .bj-tray-box i { position: absolute; left: 3px; right: 3px; bottom: 3px; background: repeating-linear-gradient(0deg, #8e2a3f 0 2px, #f4ecd8 2px 3px); transition: height .4s; }
.g-blackjack .bj-arc { width: 100%; max-width: 560px; height: auto; display: block; margin: -6px auto -10px; overflow: visible; }
.g-blackjack .bj-arc text { font-family: var(--f-display); fill: rgba(255,246,222,.55); letter-spacing: 3px; }
.g-blackjack .bj-arc .sub { fill: rgba(255,246,222,.38); letter-spacing: 2px; }
.g-blackjack .bj-seats { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 6px; align-items: end; }
.g-blackjack .bj-seat { display: grid; gap: 6px; justify-items: center; min-width: 0; }
.g-blackjack .bj-hands { display: flex; flex-wrap: wrap; justify-content: center; align-items: flex-end; gap: 8px 6px; min-height: calc(clamp(34px, 9.5vw, 62px) * 1.4 + 38px); width: 100%; }
.g-blackjack .bj-hand { display: grid; justify-items: center; gap: 3px; padding: 4px; border-radius: 10px; border: 1px solid transparent; transition: border-color .2s, background .2s; }
.g-blackjack .bj-hand.active { border-color: var(--gold); background: rgba(227,189,98,.10); box-shadow: 0 0 14px rgba(227,189,98,.35); }
.g-blackjack .bj-cards { display: flex; perspective: 800px; }
.g-blackjack .bj-cards .card { --cw: clamp(34px, 9.5vw, 62px); }
.g-blackjack .bj-cards .card + .card { margin-left: calc(var(--cw) * -0.58); }
.g-blackjack .bj-tot { font-family: var(--f-mono); font-size: .74rem; color: var(--ivory); background: rgba(0,0,0,.45); border-radius: 999px; padding: 0 7px; white-space: nowrap; }
.g-blackjack .bj-tag { font-size: .66rem; font-weight: 700; letter-spacing: .06em; text-transform: uppercase; border-radius: 4px; padding: 0 5px; white-space: nowrap; }
.g-blackjack .bj-tag.w { background: #1f7a4a; color: #e7ffef; } .g-blackjack .bj-tag.l { background: #7a2a24; color: #ffe2dc; } .g-blackjack .bj-tag.p { background: #4b4b55; color: #eee; }
.g-blackjack .bj-circles { position: relative; display: flex; align-items: center; justify-content: center; gap: 4px; }
.g-blackjack .bj-main.spot { min-width: 66px; min-height: 66px; width: 66px; height: 66px; font-size: .6rem; }
.g-blackjack .bj-pp.spot { min-width: 38px; min-height: 38px; width: 38px; height: 38px; font-size: .5rem; letter-spacing: .04em; border-style: dashed; }
.g-blackjack .bj-pp .stack em { top: 14px; font-size: .62rem; }
.g-blackjack .bj-pp .chip { width: 24px; height: 24px; }
.g-blackjack .bj-seat-res { min-height: 1.2em; font-size: .68rem; color: #ffe9a8; text-align: center; line-height: 1.2; }
.g-blackjack .bj-ctl { display: grid; gap: 10px; margin-top: 12px; }
.g-blackjack .bj-acts { min-height: 44px; }
.g-blackjack .bj-acts .btn kbd { font-family: var(--f-mono); font-size: .7em; opacity: .6; margin-left: 4px; }
.g-blackjack .bj-hint { text-align: center; color: #ffe9a8; font-size: .88rem; min-height: 1.3em; }
.g-blackjack .bj-strip { display: flex; flex-wrap: wrap; gap: 4px; justify-content: center; font-family: var(--f-mono); font-size: .72rem; }
.g-blackjack .bj-strip span { padding: 1px 6px; border-radius: 4px; background: var(--panel-2); color: var(--muted); }
.g-blackjack .bj-strip .up { color: var(--good); } .g-blackjack .bj-strip .down { color: var(--bad); }
.g-blackjack .bj-shuffle { text-align: center; font-size: .78rem; color: #ffe9a8; letter-spacing: .1em; text-transform: uppercase; }
@media (max-width: 600px) {
  .g-blackjack .bj-top { grid-template-columns: 44px minmax(0,1fr) 44px; gap: 4px; }
  .g-blackjack .bj-shoe-box { width: 38px; height: 30px; }
  .g-blackjack .bj-tray-box { width: 30px; height: 30px; }
  .g-blackjack .bj-main.spot { min-width: 54px; min-height: 54px; width: 54px; height: 54px; }
  .g-blackjack .bj-pp.spot { min-width: 32px; min-height: 32px; width: 32px; height: 32px; }
  .g-blackjack .bj-acts .btn { padding: 8px 11px; }
  .g-blackjack .bj-acts .btn kbd { display: none; }
}`;

  function injectCSS() {
    if (document.getElementById('st-blackjack')) return;
    const s = document.createElement('style'); s.id = 'st-blackjack'; s.textContent = CSS; document.head.appendChild(s);
  }

  function totalLabel(cards) {
    if (!cards.length) return '';
    const { t, soft } = BJ.total(cards);
    if (BJ.isBJ(cards)) return 'Blackjack';
    if (t > 21) return t + ' bust';
    return soft && t < 21 ? `${t - 10} / ${t}` : String(t);
  }

  function mount(root, ctx) {
    injectCSS();
    const { Cards, Chips, money } = ctx;
    const stake = ctx.stake;
    const sideMax = Math.max(1, Math.round(stake.max / 5));
    let dead = false;
    let phase = 'bet'; // bet | deal | insurance | play | dealer
    let pending = null; // resolver for player decisions
    let lastBets = null;
    const history = [];
    let roundIn = 0, roundOut = 0;

    // shoe
    let shoe = [], dealt = 0, cut = 0, needShuffle = false;
    const shuffleShoe = () => { shoe = Cards.deck(DECKS); dealt = 0; cut = Math.floor(shoe.length * (0.72 + ctx.rng() * 0.08)); needShuffle = false; };
    shuffleShoe();
    const draw = () => {
      if (!shoe.length) { shuffleShoe(); }
      dealt++; if (dealt >= cut) needShuffle = true;
      return shoe.pop();
    };

    root.innerHTML = `
      <div class="felt bj-felt">
        <div class="bj-top">
          <div class="bj-shoe" aria-hidden="true"><div class="bj-shoe-box"><i></i><b></b></div><span>Shoe</span></div>
          <div class="bj-dealer"><div class="hand-label">Dealer <b class="bj-dtot"></b></div><div class="hand bj-dhand"></div></div>
          <div class="bj-tray" aria-hidden="true"><div class="bj-tray-box"><i></i></div><span>Discards</span></div>
        </div>
        <svg class="bj-arc" viewBox="0 0 600 104" aria-hidden="true">
          <path id="bj-arc1" d="M 40 14 Q 300 104 560 14" fill="none"/>
          <path id="bj-arc2" d="M 50 50 Q 300 136 550 50" fill="none"/>
          <text font-size="24" text-anchor="middle"><textPath href="#bj-arc1" startOffset="50%">BLACKJACK PAYS 3 TO 2</textPath></text>
          <text class="sub" font-size="12.5" text-anchor="middle"><textPath href="#bj-arc2" startOffset="50%">DEALER MUST STAND ON ALL 17s · INSURANCE PAYS 2 TO 1</textPath></text>
        </svg>
        <div class="bj-shuffle" hidden>Shuffling a fresh shoe</div>
        <div class="dealer-msg" aria-live="polite">Place a bet on one, two or three spots.</div>
        <div class="bj-seats">
          ${[0, 1, 2].map((i) => `<div class="bj-seat" data-seat="${i}">
            <div class="bj-hands"></div>
            <div class="bj-seat-res"></div>
            <div class="bj-circles"><div class="bj-pp" tabindex="0" role="button" aria-label="Perfect Pairs side bet, spot ${i + 1}">Pair</div><div class="bj-main" tabindex="0" role="button" aria-label="Main bet, spot ${i + 1}">Bet</div></div>
          </div>`).join('')}
        </div>
      </div>
      <div class="bj-ctl">
        <div class="bj-hint" aria-live="polite"></div>
        <div class="btn-row bj-acts"></div>
        <div class="bj-rack"></div>
        <div class="bj-strip" aria-label="Recent rounds"></div>
      </div>`;

    const $ = (s) => root.querySelector(s);
    const msgEl = $('.dealer-msg'), dHand = $('.bj-dhand'), dTot = $('.bj-dtot'), acts = $('.bj-acts'), hintEl = $('.bj-hint');
    const say = (t, tone) => { msgEl.textContent = t; msgEl.className = 'dealer-msg' + (tone ? ' ' + tone : ''); };
    const rack = Chips.rack($('.bj-rack'), Chips.denomsFor(stake.min));
    const canBet = () => phase === 'bet';

    const seats = [...root.querySelectorAll('.bj-seat')].map((el, i) => {
      const s = { i, el, handsEl: el.querySelector('.bj-hands'), resEl: el.querySelector('.bj-seat-res'), hands: [], pp: 0 };
      s.main = Chips.spot(el.querySelector('.bj-main'), { ctx, rack, max: stake.max, canBet, onChange: () => paintActs() });
      s.side = Chips.spot(el.querySelector('.bj-pp'), { ctx, rack, max: sideMax, canBet, onChange: () => paintActs() });
      return s;
    });
    [...root.querySelectorAll('.bj-main, .bj-pp')].forEach((e) => e.addEventListener('keydown', (ev) => { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); e.click(); } }));

    function paintShoe() {
      const left = 1 - dealt / (DECKS * 52);
      $('.bj-shoe-box i').style.height = Math.max(2, left * 30) + 'px';
      $('.bj-shoe-box b').style.bottom = (4 + (1 - cut / (DECKS * 52)) * 30) + 'px';
      $('.bj-tray-box i').style.height = Math.min(34, (dealt / (DECKS * 52)) * 34) + 'px';
    }
    paintShoe();

    function paintStrip() {
      $('.bj-strip').innerHTML = history.length ? '<span>Last rounds</span>' + history.slice(-10).map((n) => `<span class="${n > 0 ? 'up' : n < 0 ? 'down' : ''}">${money(n, { sign: n > 0 })}</span>`).join('') : '';
    }

    // ----- hands drawing -----
    function handEl(seat, h) {
      const e = document.createElement('div'); e.className = 'bj-hand';
      e.innerHTML = `<div class="bj-cards"></div><div class="bj-tot"></div><div class="bj-bet bj-tot" style="opacity:.8"></div>`;
      h.el = e; h.cardsEl = e.querySelector('.bj-cards'); h.totEl = e.querySelector('.bj-tot'); h.betEl = e.querySelector('.bj-bet');
      seat.handsEl.appendChild(e);
      paintHand(h);
      return e;
    }
    function paintHand(h) {
      h.totEl.textContent = totalLabel(h.cards) || '—';
      h.betEl.textContent = money(h.bet) + (h.doubled ? ' ×2' : '');
    }
    function tag(h, text, kind) {
      let t = h.el.querySelector('.bj-tag');
      if (!t) { t = document.createElement('div'); h.el.appendChild(t); }
      t.className = 'bj-tag ' + kind; t.textContent = text;
    }
    async function dealTo(h, opts = {}) {
      const c = draw();
      h.cards.push(c);
      Cards.deal(h.cardsEl, c, { small: false });
      paintHand(h); paintShoe();
      await ctx.wait(opts.fast ? 200 : 380);
      return c;
    }
    let dealer = [], holeEl = null;
    async function dealDealer(down) {
      const c = draw(); dealer.push(c);
      const e = Cards.deal(dHand, c, { down });
      if (down) { holeEl = e; e.setAttribute('aria-label', 'Face-down card'); }
      paintDealerTotal(); paintShoe();
      await ctx.wait(380);
    }
    function paintDealerTotal() {
      const shown = holeEl ? dealer.filter((_, i) => i !== 1) : dealer;
      dTot.textContent = shown.length ? totalLabel(shown) : '';
    }
    async function revealHole() {
      if (!holeEl) return;
      Cards.flip(holeEl, dealer[1]); holeEl = null; paintDealerTotal();
      await ctx.wait(450);
    }

    const pay = (amt) => { amt = r2(amt); if (amt > 0) { ctx.pay(amt); roundOut = r2(roundOut + amt); } };
    const take = (amt) => { if (!ctx.bet(amt)) return false; roundIn = r2(roundIn + amt); return true; };

    // ----- action bar -----
    function btn(act, label, opts = {}) {
      return `<button type="button" class="btn ${opts.primary ? 'primary' : ''} small" data-act="${act}" ${opts.disabled ? 'disabled' : ''}>${label}${opts.key ? `<kbd>${opts.key}</kbd>` : ''}</button>`;
    }
    let activeHand = null, activeSeat = null;
    function handOptions(seat, h) {
      const two = h.cards.length === 2;
      const canDouble = two && !h.splitAces && ctx.bank() >= h.bet;
      const canSplit = two && BJ.val(h.cards[0]) === BJ.val(h.cards[1]) && seat.hands.length < MAX_HANDS && !h.splitAces && ctx.bank() >= h.bet;
      const canSurrender = two && !h.fromSplit;
      return { canDouble, canSplit, canSurrender };
    }
    function paintActs() {
      if (dead) return;
      let html = '';
      if (phase === 'bet') {
        const any = seats.some((s) => s.main.amount || s.side.amount);
        html = btn('deal', 'Deal', { primary: true, disabled: !seats.some((s) => s.main.amount), key: 'Enter' }) +
          btn('clear', 'Clear bets', { disabled: !any }) +
          (lastBets ? btn('rebet', 'Rebet', { disabled: any }) + btn('rebetdeal', 'Rebet and deal', { disabled: any }) : '');
      } else if (phase === 'insurance') {
        const cost = insuranceCost();
        html = btn('ins-yes', `Take insurance (${money(cost)})`, { disabled: ctx.bank() < cost }) + btn('ins-no', 'No insurance', { primary: true });
      } else if (phase === 'play' && activeHand) {
        const o = handOptions(activeSeat, activeHand);
        html = btn('H', 'Hit', { primary: true, key: 'H' }) + btn('S', 'Stand', { key: 'S' }) +
          btn('D', 'Double', { disabled: !o.canDouble, key: 'D' }) + btn('P', 'Split', { disabled: !o.canSplit, key: 'P' }) +
          btn('R', 'Surrender', { disabled: !o.canSurrender, key: 'R' }) + btn('hint', 'Ask the dealer', { key: '?' });
      }
      acts.innerHTML = html;
    }
    acts.addEventListener('click', (e) => {
      const b = e.target.closest('button[data-act]'); if (!b || b.disabled) return;
      command(b.dataset.act);
    });
    function command(a) {
      if (phase === 'bet') {
        if (a === 'deal') startRound();
        else if (a === 'clear') { seats.forEach((s) => { s.main.clear(true); s.side.clear(true); }); ctx.sfx('chip'); paintActs(); }
        else if (a === 'rebet' || a === 'rebetdeal') { if (rebet() && a === 'rebetdeal') startRound(); }
      } else if (phase === 'insurance' && (a === 'ins-yes' || a === 'ins-no')) {
        if (pending) { const p = pending; pending = null; p(a); }
      } else if (phase === 'play') {
        if (a === 'hint') { showHint(); return; }
        if (!'HSDPR'.includes(a) || !activeHand) return;
        const o = handOptions(activeSeat, activeHand);
        if ((a === 'D' && !o.canDouble) || (a === 'P' && !o.canSplit) || (a === 'R' && !o.canSurrender)) return;
        if (pending) { const p = pending; pending = null; hintEl.textContent = ''; p(a); }
      }
    }
    function showHint() {
      if (!activeHand) return;
      const o = handOptions(activeSeat, activeHand);
      const up = dealer[0];
      // Surrender / double advice ignores whether the bank can cover it; say so if needed.
      const full = { canDouble: activeHand.cards.length === 2 && !activeHand.splitAces, canSplit: activeHand.cards.length === 2 && BJ.val(activeHand.cards[0]) === BJ.val(activeHand.cards[1]) && activeSeat.hands.length < MAX_HANDS, canSurrender: o.canSurrender };
      const ideal = BJ.strategy(activeHand.cards, up, full);
      const doable = BJ.strategy(activeHand.cards, up, o);
      const { t, soft } = BJ.total(activeHand.cards);
      const what = `${soft ? 'soft' : 'hard'} ${t}`;
      let s = `Dealer: "With ${what} against my ${Cards.rankChar(up.r)}, the book says ${ACT_NAME[ideal].toLowerCase()}."`;
      if (doable !== ideal) s += ` You can't cover that, so ${ACT_NAME[doable].toLowerCase()}.`;
      hintEl.textContent = s;
      ctx.sfx('click');
    }
    const onKey = (e) => {
      if (dead || root.offsetParent === null) return;
      if (e.target.closest && e.target.closest('input, textarea, select')) return;
      if (document.querySelector('.overlay:not([hidden])')) return;
      const k = e.key.toUpperCase();
      if (phase === 'play' && 'HSDPR'.includes(k) && k.length === 1) { e.preventDefault(); command(k); }
      else if (phase === 'play' && e.key === '?') command('hint');
      else if (phase === 'bet' && e.key === 'Enter' && !(e.target.closest && e.target.closest('button, [role=button]'))) { e.preventDefault(); if (seats.some((s) => s.main.amount)) startRound(); }
    };
    document.addEventListener('keydown', onKey);

    function rebet() {
      const need = lastBets.reduce((a, b) => a + b.main + b.pp, 0);
      if (need > ctx.bank() + 1e-9) { ctx.toast('Not enough in your bank to repeat ' + money(need), 'lose'); return false; }
      lastBets.forEach((b, i) => { if (b.main && ctx.bet(b.main)) seats[i].main.set(b.main); if (b.pp && ctx.bet(b.pp)) seats[i].side.set(b.pp); });
      ctx.sfx('chip'); paintActs(); return true;
    }
    function insuranceCost() {
      return r2(seats.reduce((a, s) => a + (s.hands[0] ? r2(s.hands[0].bet / 2) : 0), 0));
    }
    const decide = () => new Promise((res) => { pending = res; paintActs(); });

    // ----- round -----
    async function startRound() {
      if (phase !== 'bet') return;
      const bad = seats.find((s) => s.main.amount && s.main.amount < stake.min);
      if (bad) { ctx.toast(`Minimum bet is ${money(stake.min)} per spot`, 'info'); ctx.fx.shake(bad.main.el); return; }
      seats.forEach((s) => { if (s.side.amount && !s.main.amount) { ctx.toast('Pair bets need a main bet on that spot. Returned.', 'info'); s.side.clear(true); } });
      const playing = seats.filter((s) => s.main.amount);
      if (!playing.length) { ctx.toast('Place a bet first', 'info'); return; }

      phase = 'deal'; acts.innerHTML = ''; hintEl.textContent = '';
      lastBets = seats.map((s) => ({ main: s.main.amount, pp: s.side.amount }));
      roundIn = r2(seats.reduce((a, s) => a + s.main.amount + s.side.amount, 0)); roundOut = 0;
      seats.forEach((s) => { s.main.lock(true); s.side.lock(true); s.handsEl.innerHTML = ''; s.resEl.textContent = ''; s.hands = []; s.main.el.classList.remove('win', 'lose'); s.side.el.classList.remove('win', 'lose'); });
      dHand.innerHTML = ''; dealer = []; holeEl = null; dTot.textContent = '';

      if (needShuffle) {
        const sh = $('.bj-shuffle'); sh.hidden = false; ctx.sfx('whoosh'); say('Cut card is out. Fresh shoe.');
        await ctx.wait(ctx.reduced ? 200 : 1100); shuffleShoe(); paintShoe(); sh.hidden = true;
      }
      if (dead) return;
      say('Dealing…');
      for (const s of playing) { const h = { cards: [], bet: s.main.amount, seat: s }; s.hands.push(h); handEl(s, h); }
      for (const s of playing) await dealTo(s.hands[0]);
      await dealDealer(false);
      for (const s of playing) await dealTo(s.hands[0]);
      await dealDealer(true);
      if (dead) return;
      for (const s of playing) { const h = s.hands[0]; h.natural = BJ.isBJ(h.cards); if (h.natural) h.el.classList.add('active'); }

      // Perfect Pairs
      for (const s of playing) {
        if (!s.side.amount) continue;
        const [m, name] = BJ.pairPay(s.hands[0].cards[0], s.hands[0].cards[1]);
        if (m) { const g = r2(s.side.amount * (m + 1)); pay(g); s.side.el.classList.add('win'); s.resEl.textContent = `${name} ${m}:1 +${money(g - s.side.amount)}`; ctx.sfx('win'); ctx.fx.coins(10, s.side.el); }
        else s.side.el.classList.add('lose');
      }
      await ctx.wait(300);

      const up = dealer[0];
      let insured = 0;
      if (up.r === 14) {
        phase = 'insurance';
        say('Insurance? It pays 2 to 1 if the dealer has blackjack.');
        const a = await new Promise((res) => { pending = res; paintActs(); });
        if (dead) return;
        acts.innerHTML = '';
        if (a === 'ins-yes') { const c = insuranceCost(); if (take(c)) { insured = c; ctx.sfx('chip'); } }
        phase = 'deal';
      }
      const dBJ = BJ.isBJ(dealer);
      if (up.r === 14 || BJ.val(up) === 10) {
        say('Dealer checks for blackjack…');
        if (!ctx.reduced && holeEl) holeEl.animate([{ transform: 'none' }, { transform: 'translateY(-5px) rotate(-4deg)' }, { transform: 'none' }], { duration: 600 });
        await ctx.wait(800);
      }
      if (dead) return;
      if (dBJ) {
        await revealHole();
        let txt = 'Dealer has blackjack.';
        if (insured) { pay(insured * 3); txt += ` Insurance pays ${money(insured * 2)}.`; }
        for (const s of playing) {
          const h = s.hands[0];
          if (h.natural) { pay(h.bet); tag(h, 'Push', 'p'); } else tag(h, 'Lose', 'l');
        }
        return endRound(txt);
      }
      if (insured) say('No blackjack. Insurance loses.');
      else if (up.r === 14 || BJ.val(up) === 10) say('No dealer blackjack.');

      // pay naturals now
      for (const s of playing) {
        const h = s.hands[0];
        if (h.natural) { const g = r2(h.bet * 2.5); pay(g); h.done = true; h.paid = true; h.el.classList.remove('active'); tag(h, `Blackjack +${money(g - h.bet)}`, 'w'); ctx.sfx('win'); ctx.fx.coins(12, h.el); }
      }

      // player turns
      phase = 'play';
      for (const s of playing) {
        for (let hi = 0; hi < s.hands.length; hi++) {
          const h = s.hands[hi];
          if (h.done) continue;
          activeSeat = s; activeHand = h; h.el.classList.add('active');
          if (h.cards.length === 1) await dealTo(h); // second card after a split
          if (dead) return;
          if (h.splitAces) { h.done = true; h.el.classList.remove('active'); paintHand(h); continue; }
          while (!h.done) {
            const t = BJ.total(h.cards).t;
            if (t >= 21) { h.done = true; break; }
            say(`Spot ${s.i + 1}${s.hands.length > 1 ? ' · hand ' + (hi + 1) : ''}: ${totalLabel(h.cards)} against ${Cards.rankChar(up.r)}`);
            const a = await decide();
            if (dead) return;
            acts.innerHTML = '';
            if (a === 'H') { await dealTo(h); }
            else if (a === 'S') { h.done = true; }
            else if (a === 'D') {
              if (!take(h.bet)) continue;
              h.bet = r2(h.bet * 2); h.doubled = true; ctx.sfx('chip'); paintHand(h);
              await dealTo(h); h.done = true;
            } else if (a === 'R') {
              h.surrendered = true; h.done = true; const g = r2(h.bet / 2); pay(g); tag(h, `Surrender −${money(h.bet - g)}`, 'l');
            } else if (a === 'P') {
              if (!take(h.bet)) continue;
              ctx.sfx('chip');
              const c2 = h.cards.pop();
              const nh = { cards: [c2], bet: h.bet, seat: s, fromSplit: true };
              h.fromSplit = true;
              if (h.cards[0].r === 14) { h.splitAces = true; nh.splitAces = true; }
              s.hands.splice(hi + 1, 0, nh);
              handEl(s, nh); h.el.after(nh.el);
              nh.cardsEl.appendChild(h.cardsEl.lastElementChild);
              paintHand(h); paintHand(nh);
              await ctx.wait(250);
              await dealTo(h);
              if (h.splitAces) { await dealTo(nh); nh.done = true; h.done = true; }
            }
            if (BJ.total(h.cards).t > 21) { h.done = true; tag(h, 'Bust', 'l'); ctx.sfx('lose'); }
          }
          h.el.classList.remove('active'); paintHand(h);
        }
      }
      activeHand = null; activeSeat = null; acts.innerHTML = '';
      if (dead) return;

      // dealer
      phase = 'dealer';
      const live = seats.flatMap((s) => s.hands).filter((h) => !h.paid && !h.surrendered && BJ.total(h.cards).t <= 21);
      await revealHole();
      if (live.length) {
        while (!BJ.dealerDone(dealer)) { await dealDealer(false); if (dead) return; }
      }
      const dt = BJ.total(dealer).t;
      for (const h of live) {
        const g = BJ.grossFor(h, dealer);
        pay(g);
        if (g > h.bet) { tag(h, `Win +${money(g - h.bet)}`, 'w'); ctx.fx.coins(8, h.el); }
        else if (g === h.bet) tag(h, 'Push', 'p');
        else tag(h, 'Lose', 'l');
      }
      const dText = !live.length ? 'Dealer turns the hole card.' : dt > 21 ? `Dealer busts with ${dt}.` : `Dealer stands on ${dt}.`;
      return endRound(dText);
    }

    async function endRound(text) {
      const net = r2(roundOut - roundIn);
      history.push(net); paintStrip();
      const tone = net > 0 ? 'win' : net < 0 ? 'lose' : '';
      say(`${text ? text + ' ' : ''}Net ${money(net, { sign: net > 0 })} this round.`, tone);
      if (net > 0) ctx.sfx('win'); else if (net < 0) ctx.sfx('lose');
      const mainTotal = (lastBets || []).reduce((a, b) => a + b.main, 0);
      if (net > 0 && net >= 25 * mainTotal) await ctx.fx.bigWin(net, 'Big win');
      seats.forEach((s) => { s.main.set(0); s.side.set(0); s.main.lock(false); s.side.lock(false); });
      phase = 'bet';
      if (needShuffle) say(msgEl.textContent + ' Cut card is out: new shoe next hand.', tone);
      paintActs();
      ctx.settle();
    }

    paintActs(); paintStrip();

    return {
      busy: () => phase !== 'bet',
      leave() {
        let refund = 0;
        seats.forEach((s) => { refund += s.main.amount + s.side.amount; s.main.set(0); s.side.set(0); });
        return r2(refund);
      },
      destroy() { dead = true; document.removeEventListener('keydown', onKey); if (pending) { const p = pending; pending = null; p('S'); } }
    };
  }

  CW.register({
    id: 'blackjack',
    name: 'Blackjack',
    section: 'tables',
    blurb: 'Six-deck shoe, 3:2 blackjack, play up to three spots plus Perfect Pairs.',
    felt: '#0f5b4f',
    glyph: 'BJ',
    stakes: STAKES,
    mount,
    rules: `
      <p>Beat the dealer's hand without going over 21. Cards 2–10 count face value, J/Q/K count 10, aces count 1 or 11. Play one, two or three spots; each spot is its own hand against the dealer.</p>
      <h4>Table rules</h4>
      <ul>
        <li>Six-deck shoe, reshuffled when the cut card comes out.</li>
        <li>Dealer stands on all 17s, including soft 17.</li>
        <li>Blackjack pays 3 to 2. A 21 made after a split is not a blackjack.</li>
        <li>Double down on any first two cards, including after a split.</li>
        <li>Split pairs of equal value up to four hands per spot. Split aces get one card each and cannot be re-split.</li>
        <li>Late surrender: give up half your bet on your first two cards, after the dealer checks for blackjack.</li>
        <li>Dealer peeks for blackjack with an ace or ten-value card up. With an ace up you are offered insurance (half your bet), which pays 2 to 1.</li>
      </ul>
      <h4>Perfect Pairs side bet</h4>
      <table class="paytable"><tr><th>Your first two cards</th><th>Pays</th></tr>
        <tr><td>Perfect pair (same rank and suit)</td><td>25 to 1</td></tr>
        <tr><td>Coloured pair (same rank and colour)</td><td>12 to 1</td></tr>
        <tr><td>Mixed pair (same rank, red and black)</td><td>6 to 1</td></tr></table>
      <p>Side bets from $1 up to one fifth of the table maximum. Right-click or long-press a bet circle to take chips back before the deal.</p>
      <h4>Ask the dealer</h4>
      <p>During your turn, "Ask the dealer" (or the ? key) gives the basic-strategy play for this exact rule set. Keys: H hit, S stand, D double, P split, R surrender.</p>`
  });
})();
