// Casino World: Three Card Poker. Ante/Play with ante bonus, Pair Plus, and the 6-Card Bonus side bet.
// Dealer qualifies with queen high or better. Uses CW.Poker.eval3 and Poker.best for the 6-card hand.
(function () {
  'use strict';

  // ---------------- pure rules (no DOM, node-testable) ----------------
  const TCP = (() => {
    const r2 = (n) => Math.round(n * 100) / 100;
    // eval3 ranks: 0 high, 1 pair, 2 flush, 3 straight, 4 trips, 5 straight flush
    const PAIR_PLUS = { 5: 40, 4: 30, 3: 6, 2: 4, 1: 1 };
    const ANTE_BONUS = { 5: 5, 4: 4, 3: 1 };
    // eval5 ranks: 9 royal, 8 SF, 7 quads, 6 FH, 5 flush, 4 straight, 3 trips
    const SIX_CARD = { 9: 1000, 8: 200, 7: 100, 6: 20, 5: 15, 4: 10, 3: 7 };
    const qualifies = (e) => e.rank > 0 || e.kick[0] >= 12;
    // Q-6-4 or better: play.
    function shouldPlay(e) {
      if (e.rank > 0) return true;
      const k = e.kick;
      if (k[0] !== 12) return k[0] > 12;
      if (k[1] !== 6) return k[1] > 6;
      return k[2] >= 4;
    }
    // bets: { ante, play (0 when folded), pp, six }. Returns gross amounts and details.
    function settle(bets, player, dealer, Poker) {
      const pe = Poker.eval3(player), de = Poker.eval3(dealer);
      const out = { pe, de, ante: 0, play: 0, bonus: 0, pp: 0, six: 0, dq: qualifies(de), cmp: 0, sixEval: null };
      const folded = !bets.play;
      if (!folded) {
        out.cmp = pe.score > de.score ? 1 : pe.score < de.score ? -1 : 0;
        if (!out.dq) { out.ante = bets.ante * 2; out.play = bets.play; }
        else if (out.cmp > 0) { out.ante = bets.ante * 2; out.play = bets.play * 2; }
        else if (out.cmp === 0) { out.ante = bets.ante; out.play = bets.play; }
        out.bonus = r2(bets.ante * (ANTE_BONUS[pe.rank] || 0));
      }
      if (bets.pp && PAIR_PLUS[pe.rank]) out.pp = r2(bets.pp * (PAIR_PLUS[pe.rank] + 1));
      out.sixEval = Poker.best(player.concat(dealer), 5);
      if (bets.six && SIX_CARD[out.sixEval.rank]) out.six = r2(bets.six * (SIX_CARD[out.sixEval.rank] + 1));
      out.ante = r2(out.ante); out.play = r2(out.play);
      return out;
    }
    return { PAIR_PLUS, ANTE_BONUS, SIX_CARD, qualifies, shouldPlay, settle };
  })();
  if (typeof module !== 'undefined' && module.exports) module.exports = TCP;
  if (typeof window === 'undefined' || !window.CW) return;

  const CW = window.CW;
  const r2 = CW.r2;
  const STAKES = [
    { id: '5', label: '$5 min · $500 max', min: 5, max: 500 },
    { id: '10', label: '$10 min · $1,000 max', min: 10, max: 1000 },
    { id: '25', label: '$25 min · $2,500 max', min: 25, max: 2500 },
    { id: '100', label: '$100 min · $10,000 max', min: 100, max: 10000 }
  ];
  const N3 = ['High card', 'Pair', 'Flush', 'Straight', 'Three of a kind', 'Straight flush'];
  const PT = {
    pp: [[5, 'Straight flush', 40], [4, 'Three of a kind', 30], [3, 'Straight', 6], [2, 'Flush', 4], [1, 'Pair', 1]],
    ab: [[5, 'Straight flush', 5], [4, 'Three of a kind', 4], [3, 'Straight', 1]],
    six: [[9, 'Royal flush', 1000], [8, 'Straight flush', 200], [7, 'Four of a kind', 100], [6, 'Full house', 20], [5, 'Flush', 15], [4, 'Straight', 10], [3, 'Three of a kind', 7]]
  };
  const ptHTML = (key, title) => `<div class="panel tcp-pt" data-pt="${key}"><h4>${title}</h4><table class="paytable">${PT[key].map(([r, n, m]) => `<tr data-r="${r}"><td>${n}</td><td>${m} to 1</td></tr>`).join('')}</table></div>`;

  const CSS = `
.g-threecard .tcp-felt { display: grid; gap: 10px; overflow-x: clip; }
.g-threecard .tcp-hand { display: grid; gap: 4px; justify-items: center; }
.g-threecard .tcp-hand .hand { min-height: calc(var(--cw) * 1.4); }
.g-threecard .tcp-name { font: 600 .8rem var(--f-mono); color: #ffe9a8; min-height: 1.3em; text-align: center; }
.g-threecard .tcp-arc { text-align: center; font-family: var(--f-display); color: rgba(255,246,222,.55); letter-spacing: .14em; font-size: .82rem; text-transform: uppercase; border-top: 1px solid rgba(255,246,222,.22); border-bottom: 1px solid rgba(255,246,222,.22); padding: 4px 0; border-radius: 50% / 10px; }
.g-threecard .tcp-spots { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 6px; justify-items: center; align-items: end; }
.g-threecard .tcp-spot { display: grid; gap: 12px; justify-items: center; min-width: 0; }
.g-threecard .tcp-spot > small { font-size: .62rem; letter-spacing: .1em; text-transform: uppercase; color: rgba(255,246,222,.7); text-align: center; line-height: 1.2; }
.g-threecard .tcp-spot .spot { width: 70px; height: 70px; min-width: 0; min-height: 0; font-size: .58rem; }
.g-threecard .tcp-spot.side .spot { width: 56px; height: 56px; border-style: dashed; }
.g-threecard .tcp-spot.play .spot { border-color: rgba(255,246,222,.35); }
.g-threecard .tcp-res { font: 600 .68rem var(--f-mono); min-height: 1.2em; color: #ffe9a8; text-align: center; }
.g-threecard .tcp-ctl { display: grid; gap: 10px; margin-top: 12px; }
.g-threecard .tcp-tip { text-align: center; color: var(--muted); font-size: .84rem; min-height: 1.2em; }
.g-threecard .tcp-pts { display: grid; grid-template-columns: repeat(auto-fit, minmax(190px, 1fr)); gap: 10px; }
.g-threecard .tcp-pt h4 { margin: 0 0 4px; font: 600 .7rem var(--f-body); letter-spacing: .14em; text-transform: uppercase; color: var(--gold); }
.g-threecard .tcp-pt { padding: 10px 12px; }
.g-threecard .tcp-strip { display: flex; flex-wrap: wrap; gap: 4px; justify-content: center; font: .72rem var(--f-mono); }
.g-threecard .tcp-strip span { padding: 1px 6px; border-radius: 4px; background: var(--panel-2); color: var(--muted); }
.g-threecard .tcp-strip .up { color: var(--good); } .g-threecard .tcp-strip .down { color: var(--bad); }
@media (max-width: 600px) {
  .g-threecard .tcp-spot .spot { width: 60px; height: 60px; }
  .g-threecard .tcp-spot.side .spot { width: 50px; height: 50px; }
  .g-threecard .tcp-arc { font-size: .66rem; letter-spacing: .08em; }
}`;
  function injectCSS() {
    if (document.getElementById('st-threecard')) return;
    const s = document.createElement('style'); s.id = 'st-threecard'; s.textContent = CSS; document.head.appendChild(s);
  }

  function mount(root, ctx) {
    injectCSS();
    const { Cards, Chips, Poker, money } = ctx;
    const stake = ctx.stake;
    const sideMax = Math.max(1, Math.round(stake.max / 5));
    let dead = false, phase = 'bet', pending = null, lastBets = null;
    const history = [];

    root.innerHTML = `
      <div class="felt tcp-felt">
        <div class="tcp-hand"><div class="hand-label">Dealer</div><div class="hand tcp-d"></div><div class="tcp-name tcp-dn"></div></div>
        <div class="tcp-arc">Dealer plays with queen high or better</div>
        <div class="dealer-msg" aria-live="polite">Place an Ante to play. Pair Plus and 6-Card Bonus are optional.</div>
        <div class="tcp-hand"><div class="hand tcp-p"></div><div class="tcp-name tcp-pn"></div></div>
        <div class="tcp-spots">
          <div class="tcp-spot side" data-k="six"><div class="spot" tabindex="0" role="button" aria-label="6-Card Bonus bet">6-Card</div><small>6-Card Bonus</small><div class="tcp-res"></div></div>
          <div class="tcp-spot side" data-k="pp"><div class="spot" tabindex="0" role="button" aria-label="Pair Plus bet">Pair+</div><small>Pair Plus</small><div class="tcp-res"></div></div>
          <div class="tcp-spot" data-k="ante"><div class="spot" tabindex="0" role="button" aria-label="Ante bet">Ante</div><small>Ante</small><div class="tcp-res"></div></div>
          <div class="tcp-spot play" data-k="play"><div class="spot" aria-label="Play bet, placed when you play">Play</div><small>Play</small><div class="tcp-res"></div></div>
        </div>
      </div>
      <div class="tcp-ctl">
        <div class="tcp-tip" aria-live="polite"></div>
        <div class="btn-row tcp-acts"></div>
        <div class="tcp-rack"></div>
        <div class="tcp-strip"></div>
        <div class="tcp-pts">${ptHTML('pp', 'Pair Plus')}${ptHTML('ab', 'Ante bonus')}${ptHTML('six', '6-Card Bonus')}</div>
      </div>`;
    const $ = (s) => root.querySelector(s);
    const msgEl = $('.dealer-msg'), acts = $('.tcp-acts'), tip = $('.tcp-tip');
    const say = (t, tone) => { msgEl.textContent = t; msgEl.className = 'dealer-msg' + (tone ? ' ' + tone : ''); };
    const rack = Chips.rack($('.tcp-rack'), Chips.denomsFor(stake.min));
    const canBet = () => phase === 'bet';
    const sp = {};
    for (const k of ['six', 'pp', 'ante', 'play']) {
      const wrap = root.querySelector(`.tcp-spot[data-k="${k}"]`);
      const el = wrap.querySelector('.spot');
      sp[k] = Chips.spot(el, { ctx, rack, max: k === 'six' || k === 'pp' ? sideMax : stake.max, canBet: k === 'play' ? () => false : canBet, onChange: () => paintActs() });
      sp[k].res = wrap.querySelector('.tcp-res');
      el.addEventListener('keydown', (ev) => { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); el.click(); } });
    }
    const KEYS = ['six', 'pp', 'ante', 'play'];
    const total = () => r2(KEYS.reduce((a, k) => a + sp[k].amount, 0));

    function btn(act, label, opts = {}) { return `<button type="button" class="btn ${opts.primary ? 'primary' : ''}" data-act="${act}" ${opts.disabled ? 'disabled' : ''}>${label}</button>`; }
    function paintActs() {
      if (dead) return;
      let h = '';
      if (phase === 'bet') {
        const any = total() > 0;
        h = btn('deal', 'Deal', { primary: true, disabled: !sp.ante.amount }) + btn('clear', 'Clear bets', { disabled: !any }) +
          (lastBets ? btn('rebet', 'Rebet', { disabled: any }) + btn('rebetdeal', 'Rebet and deal', { disabled: any }) : '');
      } else if (phase === 'decide') {
        h = btn('play', `Play (${money(sp.ante.amount)})`, { primary: true, disabled: ctx.bank() < sp.ante.amount }) + btn('fold', 'Fold');
      }
      acts.innerHTML = h;
    }
    acts.addEventListener('click', (e) => {
      const b = e.target.closest('button[data-act]'); if (!b || b.disabled) return;
      const a = b.dataset.act;
      if (phase === 'decide' && (a === 'play' || a === 'fold')) { if (pending) { const p = pending; pending = null; p(a); } return; }
      if (phase !== 'bet') return;
      if (a === 'deal') deal();
      else if (a === 'clear') { KEYS.forEach((k) => sp[k].clear(true)); ctx.sfx('chip'); paintActs(); }
      else if (a === 'rebet' || a === 'rebetdeal') {
        const need = lastBets.ante + lastBets.pp + lastBets.six;
        if (need > ctx.bank() + 1e-9) { ctx.toast('Not enough in your bank to repeat ' + money(need), 'lose'); return; }
        for (const k of ['ante', 'pp', 'six']) if (lastBets[k] && ctx.bet(lastBets[k])) sp[k].set(lastBets[k]);
        ctx.sfx('chip'); paintActs();
        if (a === 'rebetdeal') deal();
      }
    });

    function hl(key, rank) { root.querySelectorAll(`[data-pt="${key}"] tr`).forEach((tr) => tr.classList.toggle('hit', rank != null && +tr.dataset.r === rank)); }
    function paintStrip() { $('.tcp-strip').innerHTML = history.length ? '<span>Last hands</span>' + history.slice(-10).map((n) => `<span class="${n > 0 ? 'up' : n < 0 ? 'down' : ''}">${money(n, { sign: n > 0 })}</span>`).join('') : ''; }

    async function deal() {
      if (phase !== 'bet') return;
      const a = sp.ante.amount;
      if (!a) { ctx.toast('Place an Ante first', 'info'); return; }
      if (a < stake.min) { ctx.toast(`Minimum Ante is ${money(stake.min)}`, 'info'); ctx.fx.shake(sp.ante.el); return; }
      if (ctx.bank() < a) { ctx.toast(`Keep ${money(a)} in your bank to cover the Play bet`, 'info'); return; }
      phase = 'deal'; paintActs(); tip.textContent = '';
      lastBets = { ante: a, pp: sp.pp.amount, six: sp.six.amount };
      const staked = total();
      KEYS.forEach((k) => { sp[k].lock(true); sp[k].el.classList.remove('win', 'lose'); sp[k].res.textContent = ''; });
      ['pp', 'ab', 'six'].forEach((k) => hl(k, null));
      const dEl = $('.tcp-d'), pEl = $('.tcp-p'); dEl.innerHTML = ''; pEl.innerHTML = ''; $('.tcp-dn').textContent = ''; $('.tcp-pn').textContent = '';
      const deck = Cards.deck(1);
      const pc = [deck.pop(), deck.pop(), deck.pop()], dc = [deck.pop(), deck.pop(), deck.pop()];
      say('Dealing…');
      const dEls = [];
      for (let i = 0; i < 3; i++) {
        Cards.deal(pEl, pc[i]); await ctx.wait(220);
        const e = Cards.deal(dEl, dc[i], { down: true }); e.setAttribute('aria-label', 'Face-down card'); dEls.push(e); await ctx.wait(220);
      }
      if (dead) return;
      const pe = Poker.eval3(pc);
      $('.tcp-pn').textContent = N3[pe.rank];
      hl('pp', TCP.PAIR_PLUS[pe.rank] ? pe.rank : null); hl('ab', TCP.ANTE_BONUS[pe.rank] ? pe.rank : null);
      phase = 'decide';
      say(`You hold ${N3[pe.rank].toLowerCase()}. Play or fold?`);
      tip.textContent = `Strategy: play queen-six-four or better. ${TCP.shouldPlay(pe) ? 'This hand plays.' : 'This hand folds.'}`;
      const choice = await new Promise((res) => { pending = res; paintActs(); });
      if (dead) return;
      phase = 'deal'; acts.innerHTML = ''; tip.textContent = '';
      let play = 0;
      if (choice === 'play' && ctx.bet(a)) { play = a; sp.play.set(a); ctx.sfx('chip'); }
      else { sp.ante.el.classList.add('lose'); sp.play.res.textContent = 'Folded'; pEl.querySelectorAll('.card').forEach((c) => c.classList.add('dim')); }
      await ctx.wait(300);
      for (let i = 0; i < 3; i++) { Cards.flip(dEls[i], dc[i]); await ctx.wait(260); }
      if (dead) return;
      const R = TCP.settle({ ante: a, play, pp: lastBets.pp, six: lastBets.six }, pc, dc, Poker);
      $('.tcp-dn').textContent = N3[R.de.rank] + (R.dq ? '' : ' · does not qualify');
      if (lastBets.six) hl('six', TCP.SIX_CARD[R.sixEval.rank] ? R.sixEval.rank : null);
      await ctx.wait(400);

      let back = 0;
      const payTo = (k, gross, label) => {
        const amt = sp[k].amount;
        if (gross > 0) { ctx.pay(gross); back = r2(back + gross); }
        if (gross > amt) { sp[k].el.classList.add('win'); sp[k].res.textContent = label || `+${money(gross - amt)}`; ctx.fx.coins(8, sp[k].el); }
        else if (amt && gross === amt) sp[k].res.textContent = 'Push';
        else if (amt) { sp[k].el.classList.add('lose'); if (!sp[k].res.textContent) sp[k].res.textContent = 'Lose'; }
      };
      payTo('ante', r2(R.ante + R.bonus), R.bonus ? `+${money(R.ante + R.bonus - a)} (bonus ${money(R.bonus)})` : '');
      if (play) payTo('play', R.play);
      if (lastBets.pp) payTo('pp', R.pp);
      if (lastBets.six) payTo('six', R.six, R.six ? `${R.sixEval.name} +${money(R.six - lastBets.six)}` : '');
      const net = r2(back - (staked + play));
      history.push(net); paintStrip();
      let head;
      if (!play) head = 'You fold.';
      else if (!R.dq) head = 'Dealer does not qualify: Ante pays, Play pushes.';
      else head = R.cmp > 0 ? `${N3[R.pe.rank]} beats the dealer's ${N3[R.de.rank].toLowerCase()}.` : R.cmp < 0 ? `Dealer's ${N3[R.de.rank].toLowerCase()} wins.` : 'Same hand: Ante and Play push.';
      say(`${head} Net ${money(net, { sign: net > 0 })}.`, net > 0 ? 'win' : net < 0 ? 'lose' : '');
      if (net > 0) ctx.sfx('win'); else if (net < 0) ctx.sfx('lose');
      if (net > 0 && net >= 25 * a) await ctx.fx.bigWin(net, R.six > 0 && R.sixEval.rank >= 7 ? R.sixEval.name : 'Big win');
      await ctx.wait(200);
      KEYS.forEach((k) => { sp[k].set(0); sp[k].lock(false); });
      phase = 'bet'; paintActs();
      ctx.settle();
    }

    paintActs();
    return {
      busy: () => phase !== 'bet',
      leave() { const t = total(); KEYS.forEach((k) => sp[k].set(0)); return t; },
      destroy() { dead = true; if (pending) { const p = pending; pending = null; p('fold'); } }
    };
  }

  CW.register({
    id: 'threecard',
    name: 'Three Card Poker',
    section: 'tables',
    blurb: 'Ante and play against the dealer, with Pair Plus and the 6-Card Bonus.',
    felt: '#14532d',
    glyph: '3CP',
    stakes: STAKES,
    mount,
    rules: `
      <p>Make an Ante (table minimum or more) and you and the dealer each get three cards. Look at yours, then Play (a bet equal to the Ante) or Fold (lose the Ante).</p>
      <h4>Hand ranks (high to low)</h4>
      <p>Straight flush, three of a kind, straight, flush, pair, high card. A-2-3 is the lowest straight; Q-K-A the highest.</p>
      <h4>Against the dealer</h4>
      <ul>
        <li>The dealer needs queen high or better to qualify. If not, the Ante pays 1 to 1 and the Play pushes.</li>
        <li>If the dealer qualifies and you win, Ante and Play both pay 1 to 1. Ties push; a loss takes both.</li>
        <li>Ante bonus is paid whenever you play, win or lose: straight 1 to 1, three of a kind 4 to 1, straight flush 5 to 1.</li>
        <li>Basic strategy: play queen-six-four or better, fold anything lower.</li>
      </ul>
      <h4>Pair Plus (pays on your hand alone, even if you fold)</h4>
      <table class="paytable"><tr><th>Hand</th><th>Pays</th></tr>${PT.pp.map(([, n, m]) => `<tr><td>${n}</td><td>${m} to 1</td></tr>`).join('')}</table>
      <h4>6-Card Bonus (best five of your three plus the dealer's three)</h4>
      <table class="paytable"><tr><th>Hand</th><th>Pays</th></tr>${PT.six.map(([, n, m]) => `<tr><td>${n}</td><td>${m} to 1</td></tr>`).join('')}</table>
      <p>Side bets from $1 up to one fifth of the table maximum. Keep enough in your bank to cover the Play bet before you deal.</p>`
  });
})();
