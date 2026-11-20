// Casino World: Let It Ride (paytable 1) with the $1 three-card bonus. Hand logic from js/lib/lir-engine.js (global LIR).
(function () {
  'use strict';
  const r2 = (n) => Math.round(n * 100) / 100;

  // ---------------- pure logic (exported for node tests) ----------------
  // 3-card bonus (odds to 1): mini royal 50, straight flush 40, trips 30, straight 6, flush 3, pair 1.
  const BONUS3 = [['mini', 'Mini royal (A-K-Q suited)', 50], ['sf', 'Straight flush', 40], ['trips', 'Three of a kind', 30], ['straight', 'Straight', 6], ['flush', 'Flush', 3], ['pair', 'Pair', 1]];
  function bonus3(cards) {
    const rs = cards.map((c) => c.r).sort((a, b) => b - a);
    const flush = cards.every((c) => c.s === cards[0].s);
    let st = 0;
    if (rs[0] !== rs[1] && rs[1] !== rs[2]) { if (rs[0] - rs[2] === 2) st = rs[0]; else if (rs[0] === 14 && rs[1] === 3 && rs[2] === 2) st = 3; }
    if (st && flush) return st === 14 ? BONUS3[0] : BONUS3[1];
    if (rs[0] === rs[2]) return BONUS3[2];
    if (st) return BONUS3[3];
    if (flush) return BONUS3[4];
    if (rs[0] === rs[1] || rs[1] === rs[2]) return BONUS3[5];
    return null;
  }
  // Gross returned on the main bets: each bet still riding pays unit * (1 + odds) on a paying hand, else loses.
  function mainGross(unit, riding, mult) { return mult >= 0 ? r2(unit * riding * (1 + mult)) : 0; }
  const L = { bonus3, mainGross, BONUS3 };
  if (typeof module !== 'undefined' && module.exports) module.exports = L;
  if (typeof window === 'undefined' || !window.CW) return;

  // ---------------- engine loader ----------------
  let engineP = null;
  function engine() {
    // lir-engine declares a top-level const, which is a global binding but not a window property.
    if (typeof LIR !== 'undefined') return Promise.resolve(LIR);
    if (!engineP) {
      engineP = new Promise((res, rej) => {
        const s = document.createElement('script'); s.src = 'js/lib/lir-engine.js';
        s.onload = () => (typeof LIR !== 'undefined' ? res(LIR) : rej(new Error('LIR missing')));
        s.onerror = () => { engineP = null; rej(new Error('LIR engine failed to load')); };
        document.head.appendChild(s);
      });
    }
    return engineP;
  }

  const CSS = `
.g-letitride .lr-wrap { display: grid; gap: 12px; }
.g-letitride .felt { display: grid; gap: 10px; }
.g-letitride .lr-arc { text-align: center; font-family: var(--f-display); color: rgba(255,246,222,.5); letter-spacing: .14em; text-transform: uppercase; font-size: clamp(.8rem, 3vw, 1.1rem); }
.g-letitride .lr-arc small { display: block; font-family: var(--f-body); font-size: .62rem; letter-spacing: .2em; color: rgba(255,246,222,.4); }
.g-letitride .lr-board { display: grid; justify-items: center; gap: 4px; }
.g-letitride .lr-cards { display: flex; justify-content: center; gap: 6px; flex-wrap: nowrap; min-height: calc(var(--cw) * 1.4); }
.g-letitride .lr-cards.slots .slot { width: var(--cw); height: calc(var(--cw) * 1.4); border: 1.5px dashed rgba(255,246,222,.25); border-radius: 7px; flex: none; }
.g-letitride .lr-hand { display: flex; justify-content: center; gap: 6px; flex-wrap: nowrap; }
.g-letitride .lr-spots { display: flex; justify-content: center; align-items: center; gap: clamp(10px, 4vw, 26px); flex-wrap: wrap; margin-top: 4px; }
.g-letitride .lr-spots .spot { width: clamp(66px, 19vw, 86px); height: clamp(66px, 19vw, 86px); min-width: 0; min-height: 0; font-family: var(--f-display); font-size: 1.5rem; letter-spacing: 0; color: rgba(255,246,222,.5); }
.g-letitride .lr-spots .spot.pulled { border-style: dashed; opacity: .55; }
.g-letitride .lr-spots .spot.ride { box-shadow: 0 0 0 2px var(--gold), 0 0 14px rgba(227,189,98,.45); }
.g-letitride .lr-bonus { width: 58px !important; height: 58px !important; font-size: .58rem !important; font-family: var(--f-body) !important; letter-spacing: .08em !important; border-color: rgba(227,189,98,.7) !important; color: var(--gold) !important; border-style: dashed !important; }
.g-letitride .lr-bonus.has { border-style: solid !important; }
.g-letitride .lr-help { text-align: center; font-size: .82rem; color: rgba(255,246,222,.75); min-height: 1.3em; }
.g-letitride .lr-help b { color: var(--gold); }
.g-letitride .lr-foot { display: grid; grid-template-columns: minmax(0, 1.2fr) minmax(0, 1fr); gap: 12px; }
@media (max-width: 760px) { .g-letitride .lr-foot { grid-template-columns: minmax(0, 1fr); } }
.g-letitride .panel h3 { font-size: 1.05rem; margin-bottom: 6px; }
.g-letitride .lr-hist { display: flex; flex-wrap: wrap; gap: 6px; font-family: var(--f-mono); font-size: .78rem; margin-top: 8px; }
.g-letitride .lr-hist span { padding: 2px 8px; border-radius: 999px; background: var(--panel-2); border: 1px solid var(--line); }
.g-letitride .lr-hist .w { color: var(--good); } .g-letitride .lr-hist .l { color: var(--bad); } .g-letitride .lr-hist .p { color: var(--muted); }
.g-letitride .lr-opts { display: flex; gap: 8px; justify-content: center; flex-wrap: wrap; }
.g-letitride .lr-note { color: var(--muted); font-size: .8rem; margin: 6px 0 0; }
.g-letitride .lr-chipback { position: fixed; pointer-events: none; z-index: 40; }
`;
  function style() { if (!document.getElementById('st-letitride')) { const s = document.createElement('style'); s.id = 'st-letitride'; s.textContent = CSS; document.head.appendChild(s); } }

  const PAYROWS = [['royal', 'Royal flush', 1000], ['sf', 'Straight flush', 200], ['quads', 'Four of a kind', 50], ['fh', 'Full house', 11], ['flush', 'Flush', 8], ['straight', 'Straight', 5], ['trips', 'Three of a kind', 3], ['twopair', 'Two pair', 2], ['pair', 'Pair of 10s or better', 1]];
  const NAMEOF = { royal: 'Royal flush', sf: 'Straight flush', quads: 'Four of a kind', fh: 'Full house', flush: 'Flush', straight: 'Straight', trips: 'Three of a kind', twopair: 'Two pair', pair: 'Pair of 10s or better', lowpair: 'Small pair', high: 'No pair' };

  CW.register({
    id: 'letitride', name: 'Let It Ride', section: 'tables', felt: '#3b444f', glyph: 'LIR',
    blurb: 'Three bets, two chances to pull them back. Tens or better pays; a royal pays 1,000 to 1.',
    stakes: [
      { id: '5', label: '$5 min \u00b7 $500 max per circle', min: 5, max: 500 },
      { id: '10', label: '$10 min \u00b7 $1,000 max per circle', min: 10, max: 1000 },
      { id: '25', label: '$25 min \u00b7 $2,500 max per circle', min: 25, max: 2500 },
      { id: '100', label: '$100 min \u00b7 $10,000 max per circle', min: 100, max: 10000 }
    ],
    rules: `<p>Place three equal bets (circles <b>1</b>, <b>2</b> and <b>$</b>). You get three cards; two community cards are dealt face down. There is no dealer hand: you are paid on your final five-card hand.</p>
<ul><li>After your three cards you may <b>pull back bet 1</b> or let it ride.</li><li>After the first community card turns, you may <b>pull back bet 2</b> (whatever you did with bet 1).</li><li>The <b>$</b> bet always stays.</li></ul>
<h4>Pay table (each bet still riding, odds to 1)</h4>
<table class="paytable">${PAYROWS.map((p) => `<tr><td>${p[1]}</td><td>${p[2].toLocaleString()} to 1</td></tr>`).join('')}</table>
<h4>$1 three-card bonus (optional)</h4><p>Pays on your first three cards only, win or lose on the main game.</p>
<table class="paytable">${BONUS3.map((p) => `<tr><td>${p[1]}</td><td>${p[2]} to 1</td></tr>`).join('')}</table>
<h4>Strategy</h4><p>Ride bet 1 with a paying hand, three to a royal, or suited 3-card straight-flush draws with enough high cards. Ride bet 2 with a paying hand, four to a flush, or an open-ended straight with a ten or higher. Turn on <b>Advice</b> to see the exact expected value of each choice.</p>`,
    mount(root, ctx) {
      style();
      const { Cards, Chips, money, wait, sfx, fx } = ctx;
      root.innerHTML = `<div class="lr-wrap">
  <div class="felt">
    <div class="lr-arc">Let It Ride<small>Pays 1,000 to 1 \u00b7 Tens or better</small></div>
    <div class="lr-board"><div class="hand-label">Community</div><div class="lr-cards slots" data-r="comm"><span class="slot"></span><span class="slot"></span></div></div>
    <div class="dealer-msg" data-r="msg" aria-live="polite">Place a bet in each circle, then deal.</div>
    <div class="lr-board"><div class="lr-cards slots" data-r="hand"><span class="slot"></span><span class="slot"></span><span class="slot"></span></div><div class="hand-label" data-r="hl">Your cards</div></div>
    <div class="lr-help" data-r="help"></div>
    <div class="lr-spots">
      <div data-r="b1" tabindex="0" role="button" aria-label="Bet 1">1</div>
      <div data-r="b2" tabindex="0" role="button" aria-label="Bet 2">2</div>
      <div data-r="b3" tabindex="0" role="button" aria-label="Dollar bet">$</div>
      <div data-r="bb" class="lr-bonus" tabindex="0" role="button" aria-pressed="false" aria-label="One dollar three-card bonus">$1 bonus</div>
    </div>
    <div class="btn-row" style="margin-top:8px">
      <button class="btn primary" data-r="deal" type="button">Deal</button>
      <button class="btn" data-r="pull" type="button" hidden>Pull back bet 1</button>
      <button class="btn primary" data-r="ride" type="button" hidden>Let it ride</button>
    </div>
    <div class="lr-opts"><button class="mini" data-r="adv" type="button" aria-pressed="false">Advice off</button></div>
  </div>
  <div data-r="rack"></div>
  <div class="lr-foot">
    <div class="panel"><h3>Pay table</h3><table class="paytable" data-r="pt">${PAYROWS.map((p) => `<tr data-k="${p[0]}"><td>${p[1]}</td><td>${p[2].toLocaleString()}:1</td></tr>`).join('')}</table></div>
    <div class="panel"><h3>3-card bonus \u00b7 $1</h3><table class="paytable" data-r="bt">${BONUS3.map((p) => `<tr data-k="${p[0]}"><td>${p[1]}</td><td>${p[2]}:1</td></tr>`).join('')}</table>
      <div class="lr-hist" data-r="hist"></div>
      <p class="lr-note">Click a circle to add the selected chip to all three; right-click or long-press to take one off.</p></div>
  </div>
</div>`;
      const q = (k) => root.querySelector(`[data-r="${k}"]`);
      const el = {}; ['comm', 'msg', 'hand', 'hl', 'help', 'b1', 'b2', 'b3', 'bb', 'deal', 'pull', 'ride', 'adv', 'pt', 'bt', 'hist'].forEach((k) => (el[k] = q(k)));
      const rack = Chips.rack(q('rack'), Chips.denomsFor(ctx.stake.min));
      { const ds = Chips.denomsFor(ctx.stake.min); rack.set(ds.find((d) => d >= ctx.stake.min) || ds[0]); }
      const circles = [el.b1, el.b2, el.b3];
      circles.forEach((c) => { c.classList.add('spot'); const h = document.createElement('div'); h.className = 'spot-chips'; c.appendChild(h); });
      el.bb.classList.add('spot');
      let phase = 'bet', unit = 0, bonusOn = false, riding = [true, true, true], last = null, hist = [], alive = true;
      let advice = CW.store.get('lr-adv', false);
      let pcs = [], comm = [], commEls = [];

      const msg = (t, tone) => { el.msg.textContent = t; el.msg.className = 'dealer-msg' + (tone ? ' ' + tone : ''); };
      function drawSpots() {
        circles.forEach((c, i) => {
          const amt = riding[i] ? unit : 0;
          c.querySelector('.spot-chips').innerHTML = Chips.stackHTML(amt);
          c.classList.toggle('has', amt > 0);
          c.classList.toggle('pulled', !riding[i] && phase !== 'bet');
        });
        el.bb.classList.toggle('has', bonusOn); el.bb.setAttribute('aria-pressed', String(bonusOn));
        el.bb.innerHTML = bonusOn ? `<span class="spot-chips">${Chips.chipHTML(1)}</span>` : '$1 bonus';
        if (phase === 'bet') el.deal.textContent = !unit && last ? `Rebet ${money(last.unit)} \u00d73${last.bonus ? ' + $1' : ''} & deal` : 'Deal';
      }
      function add() {
        if (phase !== 'bet') return;
        let v = rack.value;
        if (unit + v > ctx.stake.max) v = r2(ctx.stake.max - unit);
        if (v <= 0) { ctx.toast(`Table max is ${money(ctx.stake.max)} per circle`); return; }
        if (!ctx.bet(r2(v * 3))) return;
        unit = r2(unit + v); sfx('chip'); drawSpots();
      }
      function remove() {
        if (phase !== 'bet' || !unit) return;
        const v = Math.min(rack.value, unit); ctx.pay(r2(v * 3)); unit = r2(unit - v); sfx('chip'); drawSpots();
      }
      circles.forEach((c) => {
        c.addEventListener('click', add);
        c.addEventListener('contextmenu', (e) => { e.preventDefault(); remove(); });
        c.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); add(); } else if (e.key === 'Backspace' || e.key === 'Delete') remove(); });
        let lp; c.addEventListener('touchstart', () => { lp = setTimeout(() => { lp = 'done'; remove(); }, 550); }, { passive: true });
        c.addEventListener('touchend', (e) => { if (lp === 'done') e.preventDefault(); clearTimeout(lp); lp = null; });
      });
      const toggleBonus = () => {
        if (phase !== 'bet') return;
        if (bonusOn) { ctx.pay(1); bonusOn = false; } else if (ctx.bet(1)) bonusOn = true;
        sfx('chip'); drawSpots();
      };
      el.bb.addEventListener('click', toggleBonus);
      el.bb.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggleBonus(); } });
      const paintAdv = () => { el.adv.textContent = advice ? 'Advice on' : 'Advice off'; el.adv.setAttribute('aria-pressed', String(advice)); };
      el.adv.addEventListener('click', () => { advice = !advice; CW.store.set('lr-adv', advice); paintAdv(); showAdvice(); });
      paintAdv();

      async function showAdvice() {
        el.help.innerHTML = '';
        if (!advice || (phase !== 'd1' && phase !== 'd2')) return;
        const E = await engine();
        const known = phase === 'd1' ? pcs : pcs.concat(comm.slice(0, 1));
        const ev = E.evRide(known.map(toE));
        const rule = phase === 'd1' ? E.rule3(known.map(toE)) : E.rule4(known.map(toE));
        const say = rule.ride === 'even' ? 'Either choice (break-even)' : rule.ride ? '<b>Let it ride</b>' : '<b>Pull it back</b>';
        el.help.innerHTML = `${say} \u00b7 riding is worth ${ev >= 0 ? '+' : ''}${ev.toFixed(3)} per $1 (pulling back is 0)`;
      }
      const toE = (c) => ({ r: c.r, s: c.s, id: 'shdc'.indexOf(c.s) * 13 + c.r - 2 });
      // lir-engine numbers cards by suit order s,h,d,c and rank 2..14, matching toE.

      function resetFelt() {
        el.comm.className = 'lr-cards'; el.comm.innerHTML = ''; el.hand.className = 'lr-cards'; el.hand.innerHTML = '';
        el.pt.querySelectorAll('tr').forEach((r) => r.classList.remove('hit')); el.bt.querySelectorAll('tr').forEach((r) => r.classList.remove('hit'));
        circles.forEach((c) => c.classList.remove('win', 'lose', 'ride')); el.bb.classList.remove('win', 'lose');
        el.hl.textContent = 'Your cards'; el.help.innerHTML = '';
      }

      async function deal() {
        if (phase !== 'bet') return;
        if (!unit && last) {
          const need = r2(last.unit * 3 + (last.bonus ? 1 : 0));
          if (ctx.bank() < need - 1e-9) { ctx.toast('Not enough for the rebet', 'lose'); return; }
          ctx.bet(r2(last.unit * 3)); unit = last.unit;
          if (last.bonus && !bonusOn) { ctx.bet(1); bonusOn = true; }
          drawSpots();
        }
        if (unit < ctx.stake.min) { ctx.toast(`Table minimum is ${money(ctx.stake.min)} per circle`, 'info'); return; }
        let E;
        try { E = await engine(); } catch (e) { ctx.toast('Could not load the Let It Ride engine', 'lose'); return; }
        if (phase !== 'bet') return;
        last = { unit, bonus: bonusOn };
        phase = 'deal'; riding = [true, true, true]; el.deal.hidden = true;
        resetFelt();
        const deck = Cards.deck(1);
        pcs = deck.slice(0, 3); comm = deck.slice(3, 5);
        msg('Dealing\u2026');
        for (let i = 0; i < 3; i++) { if (!alive) return; Cards.deal(el.hand, pcs[i]); await wait(170); }
        commEls = [];
        for (let i = 0; i < 2; i++) { if (!alive) return; commEls.push(Cards.deal(el.comm, null, { down: true })); await wait(150); }
        if (!alive) return;
        const b = bonusOn ? bonus3(pcs) : null;
        if (bonusOn) {
          if (b) { el.bt.querySelector(`[data-k="${b[0]}"]`).classList.add('hit'); el.bb.classList.add('win'); }
          else el.bb.classList.add('lose');
        }
        phase = 'd1';
        el.hl.innerHTML = `Your cards \u00b7 <b>${NAMEOF[hand3name(pcs)]}</b>`;
        msg('Pull back bet 1, or let it ride?');
        el.pull.textContent = 'Pull back bet 1'; el.pull.hidden = false; el.ride.hidden = false;
        drawSpots(); showAdvice(); el.ride.focus();
      }
      function hand3name(cs) {
        const rs = cs.map((c) => c.r).sort((a, b) => b - a);
        if (rs[0] === rs[2]) return 'trips';
        if (rs[0] === rs[1] || rs[1] === rs[2]) return rs[1] >= 10 ? 'pair' : 'lowpair';
        return 'high';
      }

      function slideBack(spot) {
        if (ctx.reduced) return;
        const st = spot.querySelector('.stack'); if (!st) return;
        const r = spot.getBoundingClientRect(); const g = st.cloneNode(true);
        g.className = 'stack lr-chipback'; g.style.left = r.left + r.width / 2 + 'px'; g.style.top = r.top + r.height / 2 + 'px';
        document.body.appendChild(g);
        g.animate([{ transform: 'translate(-50%,-50%)', opacity: 1 }, { transform: 'translate(-50%, 90px) scale(.8)', opacity: 0 }], { duration: 450, easing: 'ease-in' }).onfinish = () => g.remove();
      }

      async function decide(ride) {
        if (phase !== 'd1' && phase !== 'd2') return;
        const i = phase === 'd1' ? 0 : 1;
        el.pull.hidden = true; el.ride.hidden = true; el.help.innerHTML = '';
        if (!ride) { slideBack(circles[i]); riding[i] = false; ctx.pay(unit); sfx('chip'); ctx.toast(`Bet ${i + 1} pulled back: ${money(unit)}`); }
        else { circles[i].classList.add('ride'); sfx('click'); }
        const was = phase; phase = 'turn'; drawSpots();
        await wait(350); if (!alive) return;
        Cards.flip(commEls[i], comm[i]);
        await wait(450); if (!alive) return;
        if (was === 'd1') {
          phase = 'd2';
          msg('Pull back bet 2, or let it ride?');
          el.pull.textContent = 'Pull back bet 2'; el.pull.hidden = false; el.ride.hidden = false;
          showAdvice(); el.ride.focus();
        } else resolve();
      }
      el.pull.addEventListener('click', () => decide(false));
      el.ride.addEventListener('click', () => decide(true));
      el.deal.addEventListener('click', deal);

      async function resolve() {
        const E = await engine();
        const five = pcs.concat(comm);
        const k = E.hand5(five.map(toE)); const mult = E.payOf(k);
        const nRide = riding.filter(Boolean).length;
        const main = mainGross(unit, nRide, mult);
        const b = bonusOn ? bonus3(pcs) : null;
        const bg = b ? r2(1 + b[2]) : 0;
        const wagered = r2(unit * nRide + (bonusOn ? 1 : 0));
        const back = r2(main + bg), net = r2(back - wagered);
        if (back > 0) ctx.pay(back);
        // highlight
        const row = el.pt.querySelector(`[data-k="${k}"]`); if (row) row.classList.add('hit');
        circles.forEach((c, i) => { if (riding[i]) c.classList.add(mult >= 0 ? 'win' : 'lose'); });
        el.hl.innerHTML = `Final hand \u00b7 <b>${NAMEOF[k]}</b>`;
        const parts = [];
        parts.push(mult >= 0 ? `${NAMEOF[k]} pays ${mult.toLocaleString()} to 1 on ${nRide} bet${nRide > 1 ? 's' : ''} (${money(r2(unit * nRide * mult), { sign: true })})` : `${NAMEOF[k]}: ${nRide} riding bet${nRide > 1 ? 's' : ''} lose${nRide > 1 ? '' : 's'}`);
        if (bonusOn) parts.push(b ? `bonus ${b[1].toLowerCase()} +${money(b[2])}` : 'bonus loses');
        msg(`${parts.join('; ')}. Net ${money(net, { sign: net > 0 })}.`, net > 0 ? 'win' : net < 0 ? 'lose' : '');
        if (net > 0) { sfx('win'); fx.coins(Math.min(36, 8 + Math.round(net / unit)), el.b3); } else if (net < 0) sfx('lose');
        hist.unshift(net); hist = hist.slice(0, 10);
        el.hist.innerHTML = hist.map((h) => `<span class="${h > 0 ? 'w' : h < 0 ? 'l' : 'p'}">${h ? money(h, { sign: h > 0 }) : 'Even'}</span>`).join('');
        if (net >= 25 * Math.max(1, unit * 3)) await fx.bigWin(net, NAMEOF[k]);
        await wait(300);
        unit = 0; bonusOn = false; riding = [true, true, true];
        phase = 'bet'; el.deal.hidden = false; drawSpots();
        ctx.settle();
      }

      drawSpots();
      engine().catch(() => {});
      return {
        busy: () => phase !== 'bet',
        leave() { if (phase !== 'bet') return 0; const a = r2(unit * 3 + (bonusOn ? 1 : 0)); unit = 0; bonusOn = false; drawSpots(); return a; },
        destroy() { alive = false; }
      };
    }
  });
})();
