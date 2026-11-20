// Casino World: High Card Flush. Seven cards each; your hand is your longest flush (then its high cards).
// Ante + Raise (1x for 2-4 card flush, up to 2x for 5, up to 3x for 6-7). Dealer qualifies with a
// 3-card 9-high flush. Flush side bet and Straight Flush side bet.
(function () {
  'use strict';

  // ---------------- pure rules (no DOM, node-testable) ----------------
  const HCF = (() => {
    const r2 = (n) => Math.round(n * 100) / 100;
    const FLUSH_PAY = { 7: 300, 6: 100, 5: 10, 4: 1 };
    const SF_PAY = { 7: 8000, 6: 1000, 5: 100, 4: 60, 3: 7 };
    // Best flush: longest suit, then highest cards in it.
    function hand(cards) {
      let best = null;
      for (const s of 'shdc') {
        const rs = cards.filter((c) => c.s === s).map((c) => c.r).sort((a, b) => b - a);
        if (!rs.length) continue;
        let score = rs.length;
        for (let i = 0; i < 7; i++) score = score * 15 + (rs[i] || 0);
        if (!best || score > best.score) best = { suit: s, len: rs.length, ranks: rs, score };
      }
      return best;
    }
    const qualifies = (h) => h.len >= 4 || (h.len === 3 && h.ranks[0] >= 9);
    const maxRaise = (h) => (h.len >= 6 ? 3 : h.len === 5 ? 2 : 1);
    // Longest straight flush run (ace plays high or low).
    function sfLen(cards) {
      let best = 0;
      for (const s of 'shdc') {
        const set = new Set(cards.filter((c) => c.s === s).map((c) => c.r));
        if (set.has(14)) set.add(1);
        let run = 0;
        for (let r = 1; r <= 14; r++) { run = set.has(r) ? run + 1 : 0; if (run > best) best = run; }
      }
      return best;
    }
    // bets: { ante, raise (0 = fold), flush, sf } -> gross per bet and details
    function settle(bets, player, dealer) {
      const ph = hand(player), dh = hand(dealer);
      const out = { ph, dh, dq: qualifies(dh), cmp: 0, ante: 0, raise: 0, flush: 0, sf: 0, sfLen: sfLen(player) };
      if (bets.raise) {
        out.cmp = ph.score > dh.score ? 1 : ph.score < dh.score ? -1 : 0;
        if (!out.dq) { out.ante = bets.ante * 2; out.raise = bets.raise; }
        else if (out.cmp > 0) { out.ante = bets.ante * 2; out.raise = bets.raise * 2; }
        else if (out.cmp === 0) { out.ante = bets.ante; out.raise = bets.raise; }
      }
      if (bets.flush && FLUSH_PAY[ph.len]) out.flush = r2(bets.flush * (FLUSH_PAY[ph.len] + 1));
      if (bets.sf && SF_PAY[out.sfLen]) out.sf = r2(bets.sf * (SF_PAY[out.sfLen] + 1));
      out.ante = r2(out.ante); out.raise = r2(out.raise);
      return out;
    }
    return { FLUSH_PAY, SF_PAY, hand, qualifies, maxRaise, sfLen, settle };
  })();
  if (typeof module !== 'undefined' && module.exports) module.exports = HCF;
  if (typeof window === 'undefined' || !window.CW) return;

  const CW = window.CW;
  const r2 = CW.r2;
  const STAKES = [
    { id: '5', label: '$5 min · $500 max', min: 5, max: 500 },
    { id: '10', label: '$10 min · $1,000 max', min: 10, max: 1000 },
    { id: '25', label: '$25 min · $2,500 max', min: 25, max: 2500 },
    { id: '100', label: '$100 min · $10,000 max', min: 100, max: 10000 }
  ];
  const SUITN = { s: 'spades', h: 'hearts', d: 'diamonds', c: 'clubs' };
  const handName = (h, Cards) => `${h.len}-card ${Cards.rankChar(h.ranks[0])}-high ${SUITN[h.suit]} flush`;

  const CSS = `
.g-highcard .hcf-felt { display: grid; gap: 10px; overflow-x: clip; }
.g-highcard .hcf-hand { display: grid; gap: 4px; justify-items: center; min-width: 0; }
.g-highcard .hcf-cards { display: flex; justify-content: center; perspective: 800px; min-height: calc(clamp(40px, 11vw, 66px) * 1.4); }
.g-highcard .hcf-cards .card { --cw: clamp(40px, 11vw, 66px); transition: transform .25s, filter .25s; }
.g-highcard .hcf-cards .card + .card { margin-left: calc(var(--cw) * -0.3); }
.g-highcard .hcf-cards .card.split { margin-left: 4px; }
.g-highcard .hcf-cards .card.lift { transform: translateY(-8px); }
.g-highcard .hcf-name { font: 600 .8rem var(--f-mono); color: #ffe9a8; min-height: 1.3em; text-align: center; }
.g-highcard .hcf-arc { text-align: center; font-family: var(--f-display); color: rgba(255,246,222,.55); letter-spacing: .14em; font-size: .82rem; text-transform: uppercase; border-top: 1px solid rgba(255,246,222,.22); border-bottom: 1px solid rgba(255,246,222,.22); padding: 4px 0; border-radius: 50% / 10px; }
.g-highcard .hcf-spots { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 6px; justify-items: center; align-items: end; }
.g-highcard .hcf-spot { display: grid; gap: 12px; justify-items: center; min-width: 0; }
.g-highcard .hcf-spot > small { font-size: .62rem; letter-spacing: .1em; text-transform: uppercase; color: rgba(255,246,222,.7); text-align: center; line-height: 1.2; }
.g-highcard .hcf-spot .spot { width: 70px; height: 70px; min-width: 0; min-height: 0; font-size: .58rem; }
.g-highcard .hcf-spot.side .spot { width: 56px; height: 56px; border-style: dashed; }
.g-highcard .hcf-spot.raise .spot { border-color: rgba(255,246,222,.35); }
.g-highcard .hcf-res { font: 600 .68rem var(--f-mono); min-height: 1.2em; color: #ffe9a8; text-align: center; }
.g-highcard .hcf-ctl { display: grid; gap: 10px; margin-top: 12px; }
.g-highcard .hcf-tip { text-align: center; color: var(--muted); font-size: .84rem; min-height: 1.2em; }
.g-highcard .hcf-pts { display: grid; grid-template-columns: repeat(auto-fit, minmax(190px, 1fr)); gap: 10px; }
.g-highcard .hcf-pt { padding: 10px 12px; }
.g-highcard .hcf-pt h4 { margin: 0 0 4px; font: 600 .7rem var(--f-body); letter-spacing: .14em; text-transform: uppercase; color: var(--gold); }
.g-highcard .hcf-strip { display: flex; flex-wrap: wrap; gap: 4px; justify-content: center; font: .72rem var(--f-mono); }
.g-highcard .hcf-strip span { padding: 1px 6px; border-radius: 4px; background: var(--panel-2); color: var(--muted); }
.g-highcard .hcf-strip .up { color: var(--good); } .g-highcard .hcf-strip .down { color: var(--bad); }
@media (max-width: 600px) {
  .g-highcard .hcf-spot .spot { width: 60px; height: 60px; }
  .g-highcard .hcf-spot.side .spot { width: 50px; height: 50px; }
  .g-highcard .hcf-arc { font-size: .66rem; letter-spacing: .08em; }
  .g-highcard .hcf-cards .card + .card { margin-left: calc(var(--cw) * -0.45); }
  .g-highcard .hcf-cards .card.split { margin-left: calc(var(--cw) * -0.2); }
}`;
  function injectCSS() {
    if (document.getElementById('st-highcard')) return;
    const s = document.createElement('style'); s.id = 'st-highcard'; s.textContent = CSS; document.head.appendChild(s);
  }
  // Sorts so the flush suit comes first (high to low), then the rest by suit and rank.
  function arrange(cards, suit) {
    const ord = (c) => (c.s === suit ? 0 : 1 + 'shdc'.indexOf(c.s));
    return cards.slice().sort((a, b) => ord(a) - ord(b) || b.r - a.r);
  }

  function mount(root, ctx) {
    injectCSS();
    const { Cards, Chips, money } = ctx;
    const stake = ctx.stake;
    const sideMax = Math.max(1, Math.round(stake.max / 5));
    let dead = false, phase = 'bet', pending = null, lastBets = null, curHand = null;
    const history = [];

    root.innerHTML = `
      <div class="felt hcf-felt">
        <div class="hcf-hand"><div class="hand-label">Dealer</div><div class="hcf-cards hcf-d"></div><div class="hcf-name hcf-dn"></div></div>
        <div class="hcf-arc">Dealer qualifies with a three-card nine-high flush</div>
        <div class="dealer-msg" aria-live="polite">Place an Ante. The Flush and Straight Flush bets are optional.</div>
        <div class="hcf-hand"><div class="hcf-cards hcf-p"></div><div class="hcf-name hcf-pn"></div></div>
        <div class="hcf-spots">
          <div class="hcf-spot side" data-k="sf"><div class="spot" tabindex="0" role="button" aria-label="Straight Flush side bet">SF</div><small>Straight flush</small><div class="hcf-res"></div></div>
          <div class="hcf-spot side" data-k="flush"><div class="spot" tabindex="0" role="button" aria-label="Flush side bet">Flush</div><small>Flush</small><div class="hcf-res"></div></div>
          <div class="hcf-spot" data-k="ante"><div class="spot" tabindex="0" role="button" aria-label="Ante bet">Ante</div><small>Ante</small><div class="hcf-res"></div></div>
          <div class="hcf-spot raise" data-k="raise"><div class="spot" aria-label="Raise bet, placed when you raise">Raise</div><small>Raise</small><div class="hcf-res"></div></div>
        </div>
      </div>
      <div class="hcf-ctl">
        <div class="hcf-tip" aria-live="polite"></div>
        <div class="btn-row hcf-acts"></div>
        <div class="hcf-rack"></div>
        <div class="hcf-strip"></div>
        <div class="hcf-pts">
          <div class="panel hcf-pt" data-pt="flush"><h4>Flush bet</h4><table class="paytable">${[7, 6, 5, 4].map((n) => `<tr data-r="${n}"><td>${n}-card flush</td><td>${HCF.FLUSH_PAY[n]} to 1</td></tr>`).join('')}</table></div>
          <div class="panel hcf-pt" data-pt="sf"><h4>Straight Flush bet</h4><table class="paytable">${[7, 6, 5, 4, 3].map((n) => `<tr data-r="${n}"><td>${n}-card straight flush</td><td>${HCF.SF_PAY[n].toLocaleString()} to 1</td></tr>`).join('')}</table></div>
          <div class="panel hcf-pt" data-pt="raise"><h4>Raise allowed</h4><table class="paytable"><tr data-r="1"><td>2 to 4-card flush</td><td>1× Ante</td></tr><tr data-r="2"><td>5-card flush</td><td>up to 2×</td></tr><tr data-r="3"><td>6 or 7-card flush</td><td>up to 3×</td></tr></table></div>
        </div>
      </div>`;
    const $ = (s) => root.querySelector(s);
    const msgEl = $('.dealer-msg'), acts = $('.hcf-acts'), tip = $('.hcf-tip');
    const say = (t, tone) => { msgEl.textContent = t; msgEl.className = 'dealer-msg' + (tone ? ' ' + tone : ''); };
    const rack = Chips.rack($('.hcf-rack'), Chips.denomsFor(stake.min));
    const canBet = () => phase === 'bet';
    const KEYS = ['sf', 'flush', 'ante', 'raise'];
    const sp = {};
    for (const k of KEYS) {
      const wrap = root.querySelector(`.hcf-spot[data-k="${k}"]`); const el = wrap.querySelector('.spot');
      sp[k] = Chips.spot(el, { ctx, rack, max: k === 'sf' || k === 'flush' ? sideMax : stake.max, canBet: k === 'raise' ? () => false : canBet, onChange: () => paintActs() });
      sp[k].res = wrap.querySelector('.hcf-res');
      el.addEventListener('keydown', (ev) => { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); el.click(); } });
    }
    const total = () => r2(KEYS.reduce((a, k) => a + sp[k].amount, 0));
    function hl(key, r) { root.querySelectorAll(`[data-pt="${key}"] tr`).forEach((tr) => tr.classList.toggle('hit', r != null && +tr.dataset.r === r)); }
    function paintStrip() { $('.hcf-strip').innerHTML = history.length ? '<span>Last hands</span>' + history.slice(-10).map((n) => `<span class="${n > 0 ? 'up' : n < 0 ? 'down' : ''}">${money(n, { sign: n > 0 })}</span>`).join('') : ''; }

    function btn(act, label, opts = {}) { return `<button type="button" class="btn ${opts.primary ? 'primary' : ''}" data-act="${act}" ${opts.disabled ? 'disabled' : ''}>${label}</button>`; }
    function paintActs() {
      if (dead) return;
      let h = '';
      if (phase === 'bet') {
        const any = total() > 0;
        h = btn('deal', 'Deal', { primary: true, disabled: !sp.ante.amount }) + btn('clear', 'Clear bets', { disabled: !any }) +
          (lastBets ? btn('rebet', 'Rebet', { disabled: any }) + btn('rebetdeal', 'Rebet and deal', { disabled: any }) : '');
      } else if (phase === 'decide' && curHand) {
        const a = sp.ante.amount, mx = HCF.maxRaise(curHand);
        h = btn('fold', 'Fold');
        for (let m = 1; m <= mx; m++) h += btn('r' + m, `Raise ${m}× (${money(a * m)})`, { primary: m === mx, disabled: ctx.bank() < a * m - 1e-9 });
      }
      acts.innerHTML = h;
    }
    acts.addEventListener('click', (e) => {
      const b = e.target.closest('button[data-act]'); if (!b || b.disabled) return;
      const a = b.dataset.act;
      if (phase === 'decide') { if (pending && (a === 'fold' || /^r[123]$/.test(a))) { const p = pending; pending = null; p(a); } return; }
      if (phase !== 'bet') return;
      if (a === 'deal') deal();
      else if (a === 'clear') { KEYS.forEach((k) => sp[k].clear(true)); ctx.sfx('chip'); paintActs(); }
      else if (a === 'rebet' || a === 'rebetdeal') {
        const need = lastBets.ante + lastBets.flush + lastBets.sf;
        if (need > ctx.bank() + 1e-9) { ctx.toast('Not enough in your bank to repeat ' + money(need), 'lose'); return; }
        for (const k of ['ante', 'flush', 'sf']) if (lastBets[k] && ctx.bet(lastBets[k])) sp[k].set(lastBets[k]);
        ctx.sfx('chip'); paintActs();
        if (a === 'rebetdeal') deal();
      }
    });

    function showHand(container, cards, h, faceDown) {
      container.innerHTML = '';
      const els = arrange(cards, h.suit).map((c, i) => {
        const e = Cards.el(c, { down: faceDown, delay: i * 70 }); container.appendChild(e);
        if (faceDown) e.setAttribute('aria-label', 'Face-down card');
        return e;
      });
      return els;
    }
    function markFlush(els, h) { let first = true; els.forEach((e) => { const on = e.card.s === h.suit; e.classList.toggle('hl', on); e.classList.toggle('lift', on); e.classList.toggle('dim', !on); e.classList.toggle('split', !on && first); if (!on) first = false; }); }

    async function deal() {
      if (phase !== 'bet') return;
      const a = sp.ante.amount;
      if (!a) { ctx.toast('Place an Ante first', 'info'); return; }
      if (a < stake.min) { ctx.toast(`Minimum Ante is ${money(stake.min)}`, 'info'); ctx.fx.shake(sp.ante.el); return; }
      if (ctx.bank() < a) { ctx.toast(`Keep at least ${money(a)} in your bank to raise`, 'info'); return; }
      phase = 'deal'; paintActs(); tip.textContent = '';
      lastBets = { ante: a, flush: sp.flush.amount, sf: sp.sf.amount };
      const staked = total();
      KEYS.forEach((k) => { sp[k].lock(true); sp[k].el.classList.remove('win', 'lose'); sp[k].res.textContent = ''; });
      ['flush', 'sf', 'raise'].forEach((k) => hl(k, null));
      $('.hcf-dn').textContent = ''; $('.hcf-pn').textContent = '';
      const deck = Cards.deck(1);
      const pc = deck.splice(0, 7), dc = deck.splice(0, 7);
      const ph = HCF.hand(pc), dh = HCF.hand(dc);
      say('Dealing seven each…');
      ctx.sfx('card');
      const pEls = showHand($('.hcf-p'), pc, ph, false);
      const dEls = showHand($('.hcf-d'), dc, dh, true);
      for (let i = 0; i < 4; i++) { ctx.sfx('card'); await ctx.wait(140); }
      await ctx.wait(300);
      if (dead) return;
      markFlush(pEls, ph);
      $('.hcf-pn').textContent = handName(ph, Cards);
      hl('raise', HCF.maxRaise(ph)); hl('flush', HCF.FLUSH_PAY[ph.len] ? ph.len : null);
      const sl = HCF.sfLen(pc); hl('sf', HCF.SF_PAY[sl] ? sl : null);
      curHand = ph; phase = 'decide';
      say(`You have a ${handName(ph, Cards)}. Fold or raise?`);
      tip.textContent = ph.len >= 4 ? 'A four-card flush or better is always worth a raise, and raise the most you are allowed.' : ph.len === 3 ? 'With a three-card flush, raise jack-high or better (10-9 is borderline); fold weaker ones.' : 'A two-card flush rarely beats a qualifying dealer.';
      const choice = await new Promise((res) => { pending = res; paintActs(); });
      if (dead) return;
      phase = 'deal'; acts.innerHTML = ''; tip.textContent = ''; curHand = null;
      let raise = 0;
      if (choice !== 'fold') { const m = +choice[1]; if (ctx.bet(a * m)) { raise = r2(a * m); sp.raise.set(raise); ctx.sfx('chip'); } }
      if (!raise) { sp.raise.res.textContent = 'Folded'; sp.ante.el.classList.add('lose'); pEls.forEach((e) => e.classList.add('dim')); }
      await ctx.wait(300);
      for (const e of dEls) { Cards.flip(e); await ctx.wait(110); }
      await ctx.wait(250);
      markFlush(dEls, dh);
      const R = HCF.settle({ ante: a, raise, flush: lastBets.flush, sf: lastBets.sf }, pc, dc);
      $('.hcf-dn').textContent = handName(dh, Cards) + (R.dq ? '' : ' · does not qualify');
      await ctx.wait(450);
      if (dead) return;

      let back = 0;
      const payTo = (k, gross, label) => {
        const amt = sp[k].amount;
        if (gross > 0) { ctx.pay(gross); back = r2(back + gross); }
        if (gross > amt) { sp[k].el.classList.add('win'); sp[k].res.textContent = label || `+${money(gross - amt)}`; ctx.fx.coins(8, sp[k].el); }
        else if (amt && gross === amt) sp[k].res.textContent = 'Push';
        else if (amt) { sp[k].el.classList.add('lose'); if (!sp[k].res.textContent) sp[k].res.textContent = 'Lose'; }
      };
      payTo('ante', R.ante);
      if (raise) payTo('raise', R.raise);
      if (lastBets.flush) payTo('flush', R.flush, R.flush ? `${R.ph.len}-card +${money(R.flush - lastBets.flush)}` : '');
      if (lastBets.sf) payTo('sf', R.sf, R.sf ? `${R.sfLen}-card SF +${money(R.sf - lastBets.sf)}` : '');
      const net = r2(back - (staked + raise));
      history.push(net); paintStrip();
      let head;
      if (!raise) head = 'You fold.';
      else if (!R.dq) head = 'Dealer does not qualify: Ante pays, Raise pushes.';
      else head = R.cmp > 0 ? 'Your flush beats the dealer.' : R.cmp < 0 ? 'Dealer’s flush wins.' : 'Identical flushes: push.';
      say(`${head} Net ${money(net, { sign: net > 0 })}.`, net > 0 ? 'win' : net < 0 ? 'lose' : '');
      if (net > 0) ctx.sfx('win'); else if (net < 0) ctx.sfx('lose');
      if (net > 0 && net >= 25 * a) await ctx.fx.bigWin(net, R.sf ? `${R.sfLen}-card straight flush` : 'Big win');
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
    id: 'highcard',
    name: 'High Card Flush',
    section: 'tables',
    blurb: 'Seven cards, longest flush wins. Raise up to 3× on a big flush.',
    felt: '#3b1d5c',
    glyph: 'HCF',
    stakes: STAKES,
    mount,
    rules: `
      <p>You and the dealer each get seven cards. Your hand is the most cards you hold in one suit; a longer flush beats a shorter one, and equal lengths compare the highest card in the flush, then the next, and so on.</p>
      <h4>Ante and Raise</h4>
      <ul>
        <li>After seeing your cards, fold (lose the Ante) or raise.</li>
        <li>Raise 1× the Ante with a 2, 3 or 4-card flush; up to 2× with a 5-card flush; up to 3× with a 6 or 7-card flush.</li>
        <li>The dealer qualifies with a three-card 9-high flush or better. If not, the Ante pays 1 to 1 and the Raise pushes.</li>
        <li>If the dealer qualifies, a better flush wins 1 to 1 on Ante and Raise. Identical flushes push; a worse flush loses both.</li>
      </ul>
      <h4>Flush bet (your best flush length)</h4>
      <table class="paytable"><tr><th>Hand</th><th>Pays</th></tr>${[7, 6, 5, 4].map((n) => `<tr><td>${n}-card flush</td><td>${HCF.FLUSH_PAY[n]} to 1</td></tr>`).join('')}</table>
      <h4>Straight Flush bet (longest run in one suit; ace high or low)</h4>
      <table class="paytable"><tr><th>Hand</th><th>Pays</th></tr>${[7, 6, 5, 4, 3].map((n) => `<tr><td>${n}-card straight flush</td><td>${HCF.SF_PAY[n].toLocaleString()} to 1</td></tr>`).join('')}</table>
      <p>Strategy: always raise the maximum with four cards or more in a suit; raise a three-card flush that is jack-high or better; fold the rest.</p>
      <p>Side bets pay on your hand alone, even if you fold. They go from $1 up to one fifth of the table maximum. Keep at least one Ante in your bank before dealing so you can raise.</p>`
  });
})();
