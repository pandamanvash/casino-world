// Casino World: Baccarat (punto banco). 8-deck shoe, full third-card tableau, Player 1:1, Banker 0.95:1
// (5% commission paid to the cent), Tie 8:1 (Player/Banker push on a tie), Player Pair and Banker Pair 11:1.
// Squeeze reveal of the cards, bead plate and big road scoreboards for the current shoe.
(function () {
  'use strict';

  // ---------------- pure rules (no DOM, node-testable) ----------------
  const BAC = (() => {
    const val = (c) => (c.r === 14 ? 1 : c.r >= 10 ? 0 : c.r);
    const tot = (cards) => cards.reduce((a, c) => a + val(c), 0) % 10;
    // Banker draws on bt given the player's third card value p3 (null when player stood).
    function bankerDraws(bt, p3) {
      if (p3 === null) return bt <= 5;
      if (bt <= 2) return true;
      if (bt === 3) return p3 !== 8;
      if (bt === 4) return p3 >= 2 && p3 <= 7;
      if (bt === 5) return p3 >= 4 && p3 <= 7;
      if (bt === 6) return p3 === 6 || p3 === 7;
      return false;
    }
    // Plays a coup. draw() returns the next card. Returns full result.
    function coup(draw) {
      const p = [draw()], b = [draw()]; p.push(draw()); b.push(draw());
      let pt = tot(p), bt = tot(b);
      const natural = pt >= 8 || bt >= 8;
      let p3 = null;
      if (!natural) {
        if (pt <= 5) { const c = draw(); p.push(c); p3 = val(c); pt = tot(p); }
        if (bankerDraws(bt, p3)) { b.push(draw()); bt = tot(b); }
      }
      return result(p, b);
    }
    function result(p, b) {
      const pt = tot(p), bt = tot(b);
      return {
        p, b, pt, bt,
        winner: pt > bt ? 'P' : bt > pt ? 'B' : 'T',
        natural: tot(p.slice(0, 2)) >= 8 || tot(b.slice(0, 2)) >= 8,
        pPair: p[0].r === p[1].r, bPair: b[0].r === b[1].r
      };
    }
    const r2 = (n) => Math.round(n * 100) / 100;
    // bets: { player, banker, tie, ppair, bpair } -> gross returned for each
    function settle(bets, res) {
      const g = { player: 0, banker: 0, tie: 0, ppair: 0, bpair: 0 };
      if (res.winner === 'T') { g.player = bets.player || 0; g.banker = bets.banker || 0; g.tie = r2((bets.tie || 0) * 9); }
      else if (res.winner === 'P') g.player = r2((bets.player || 0) * 2);
      else g.banker = r2((bets.banker || 0) + r2((bets.banker || 0) * 0.95));
      if (res.pPair) g.ppair = r2((bets.ppair || 0) * 12);
      if (res.bPair) g.bpair = r2((bets.bpair || 0) * 12);
      return g;
    }
    // Big road layout: returns [{x, y, w, ties}] with dragon tails.
    function bigRoad(hist) {
      const out = []; const occ = new Set(); let lead = 0;
      let last = null, startX = -1, x = 0, y = 0;
      for (const h of hist) {
        if (h.w === 'T') { if (out.length) out[out.length - 1].ties++; else lead++; continue; }
        if (h.w !== last) { startX++; x = startX; y = 0; while (occ.has(x + ',' + y)) x++; }
        else if (y < 5 && !occ.has(x + ',' + (y + 1))) y++;
        else x++;
        occ.add(x + ',' + y);
        out.push({ x, y, w: h.w, ties: out.length ? 0 : lead });
        last = h.w;
      }
      return out;
    }
    return { val, tot, bankerDraws, coup, result, settle, bigRoad };
  })();
  if (typeof module !== 'undefined' && module.exports) module.exports = BAC;
  if (typeof window === 'undefined' || !window.CW) return;

  const CW = window.CW;
  const r2 = CW.r2;
  const STAKES = [
    { id: '5', label: '$5 min · $500 max', min: 5, max: 500 },
    { id: '10', label: '$10 min · $1,000 max', min: 10, max: 1000 },
    { id: '25', label: '$25 min · $2,500 max', min: 25, max: 2500 },
    { id: '100', label: '$100 min · $10,000 max', min: 100, max: 10000 }
  ];
  const DECKS = 8;
  const BETS = [
    { k: 'ppair', label: 'Player pair', odds: '11 to 1', side: true },
    { k: 'tie', label: 'Tie', odds: '8 to 1', side: true },
    { k: 'bpair', label: 'Banker pair', odds: '11 to 1', side: true },
    { k: 'player', label: 'Player', odds: '1 to 1' },
    { k: 'banker', label: 'Banker', odds: '0.95 to 1' }
  ];

  const CSS = `
.g-baccarat .bac-board { display: grid; grid-template-columns: auto minmax(0, 1fr); gap: 10px; align-items: start; background: #f3eee2; color: #222; border-radius: 10px; padding: 8px; margin-bottom: 12px; box-shadow: 0 6px 18px rgba(0,0,0,.4); }
.g-baccarat .bac-board h4 { margin: 0 0 4px; font: 600 .62rem var(--f-body); letter-spacing: .12em; text-transform: uppercase; color: #7a6a55; }
.g-baccarat .bac-bead { display: grid; grid-template-rows: repeat(6, 18px); grid-auto-flow: column; grid-auto-columns: 18px; gap: 1px; background: #d8cfbd; border: 1px solid #d8cfbd; min-width: calc(6 * 19px); min-height: calc(6 * 19px); }
.g-baccarat .bac-bead span { background: #fbf8f1; display: grid; place-items: center; position: relative; }
.g-baccarat .bac-bead i { width: 15px; height: 15px; border-radius: 50%; display: grid; place-items: center; font: 700 9px var(--f-mono); color: #fff; font-style: normal; }
.g-baccarat .bac-bead i.P { background: #2556c4; } .g-baccarat .bac-bead i.B { background: #c42d2d; } .g-baccarat .bac-bead i.T { background: #1f9a4e; }
.g-baccarat .dot { position: absolute; width: 5px; height: 5px; border-radius: 50%; border: 1px solid #fff; }
.g-baccarat .dot.pp { right: 0; bottom: 0; background: #2556c4; } .g-baccarat .dot.bp { left: 0; top: 0; background: #c42d2d; }
.g-baccarat .bac-road-wrap { overflow-x: auto; min-width: 0; }
.g-baccarat .bac-road { position: relative; height: calc(6 * 15px + 1px); background-color: #fbf8f1; background-image: linear-gradient(#d8cfbd 1px, transparent 1px), linear-gradient(90deg, #d8cfbd 1px, transparent 1px); background-size: 15px 15px; border: 1px solid #d8cfbd; min-width: 100%; }
.g-baccarat .bac-road b { position: absolute; width: 12px; height: 12px; margin: 2px; border-radius: 50%; border: 2.5px solid; box-sizing: border-box; }
.g-baccarat .bac-road b.P { border-color: #2556c4; } .g-baccarat .bac-road b.B { border-color: #c42d2d; }
.g-baccarat .bac-road b.t::after { content: ""; position: absolute; left: -2px; right: -2px; top: 50%; height: 2px; background: #1f9a4e; transform: rotate(-45deg); }
.g-baccarat .bac-road b em { position: absolute; right: -6px; top: -6px; font: 700 7px var(--f-mono); color: #1f9a4e; font-style: normal; }
.g-baccarat .bac-counts { display: flex; flex-wrap: wrap; gap: 4px 10px; font: 600 .7rem var(--f-mono); margin-top: 6px; color: #555; }
.g-baccarat .bac-counts .P { color: #2556c4; } .g-baccarat .bac-counts .B { color: #c42d2d; } .g-baccarat .bac-counts .T { color: #1f9a4e; }
.g-baccarat .bac-felt { display: grid; gap: 12px; overflow-x: clip; }
.g-baccarat .bac-hands { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; }
.g-baccarat .bac-box { display: grid; justify-items: center; gap: 6px; padding: 8px 4px 10px; border-radius: 14px; border: 2px solid rgba(120,160,255,.6); background: rgba(10,20,60,.18); min-width: 0; transition: box-shadow .3s; }
.g-baccarat .bac-box.b { border-color: rgba(255,120,120,.6); background: rgba(70,0,0,.18); }
.g-baccarat .bac-box.won { box-shadow: 0 0 0 3px var(--gold), 0 0 26px rgba(227,189,98,.6); }
.g-baccarat .bac-box h3 { font-family: var(--f-display); font-size: 1.05rem; letter-spacing: .14em; color: #cfe0ff; }
.g-baccarat .bac-box.b h3 { color: #ffd2cc; }
.g-baccarat .bac-tot { font: 600 1.05rem var(--f-mono); color: var(--ivory); background: rgba(0,0,0,.45); border-radius: 999px; min-width: 2.2em; text-align: center; padding: 0 8px; }
.g-baccarat .bac-tot.nat { background: linear-gradient(180deg, #f0cd77, #c99a3a); color: #2a1a05; }
.g-baccarat .bac-cards { display: flex; align-items: center; justify-content: center; gap: 4px; min-height: calc(clamp(38px, 10vw, 64px) * 1.4); perspective: 800px; }
.g-baccarat .bac-cards .card { --cw: clamp(38px, 10vw, 64px); }
.g-baccarat .bac-cards .card.third { transform: rotate(90deg); margin: 0 calc(var(--cw) * .2); }
.g-baccarat .bac-cover { position: absolute; inset: 0; border-radius: inherit; background: repeating-linear-gradient(45deg, #6e1a2c 0 4px, #8e2a3f 4px 8px); border: 3px solid #f4ecd8; box-shadow: 0 -3px 6px rgba(0,0,0,.35); }
.g-baccarat .bac-bets { display: grid; gap: 8px; }
.g-baccarat .bac-row { display: grid; gap: 8px; }
.g-baccarat .bac-row.side { grid-template-columns: repeat(3, minmax(0, 1fr)); }
.g-baccarat .bac-row.main { grid-template-columns: repeat(2, minmax(0, 1fr)); }
.g-baccarat .bac-row .spot { border-radius: 999px; min-height: 58px; min-width: 0; width: 100%; padding: 4px 6px; display: grid; align-content: center; gap: 0; line-height: 1.15; }
.g-baccarat .bac-row.main .spot { min-height: 84px; font-size: .9rem; letter-spacing: .18em; font-family: var(--f-display); }
.g-baccarat .bac-row .spot small { display: block; font: 500 .6rem var(--f-mono); letter-spacing: 0; opacity: .75; text-transform: none; }
.g-baccarat .spot[data-k=player] { border-color: rgba(150,185,255,.8); color: #d8e5ff; }
.g-baccarat .spot[data-k=banker] { border-color: rgba(255,160,150,.8); color: #ffe0da; }
.g-baccarat .spot[data-k=tie] { border-color: rgba(140,230,170,.75); color: #d8ffe5; }
.g-baccarat .bac-row .spot-chips { justify-items: end; padding-right: 14%; }
.g-baccarat .bac-ctl { display: grid; gap: 10px; margin-top: 12px; }
.g-baccarat .bac-shuffle { text-align: center; font-size: .78rem; color: #ffe9a8; letter-spacing: .1em; text-transform: uppercase; }
@media (max-width: 600px) {
  .g-baccarat .felt .inscr { font-size: .66rem; letter-spacing: .06em; }
  .g-baccarat .bac-board { grid-template-columns: minmax(0, 1fr); }
  .g-baccarat .bac-bead { grid-auto-columns: 16px; grid-template-rows: repeat(6, 16px); min-height: 0; }
  .g-baccarat .bac-bead i { width: 13px; height: 13px; font-size: 8px; }
  .g-baccarat .bac-bead-wrap { overflow-x: auto; }
  .g-baccarat .bac-row .spot { font-size: .58rem; letter-spacing: .04em; }
  .g-baccarat .bac-row .spot-chips { padding-right: 4%; }
  .g-baccarat .bac-row.main .spot { font-size: .8rem; letter-spacing: .1em; }
}`;
  function injectCSS() {
    if (document.getElementById('st-baccarat')) return;
    const s = document.createElement('style'); s.id = 'st-baccarat'; s.textContent = CSS; document.head.appendChild(s);
  }

  function mount(root, ctx) {
    injectCSS();
    const { Cards, Chips, money } = ctx;
    const stake = ctx.stake;
    const sideMax = Math.max(1, Math.round(stake.max / 5));
    let dead = false, phase = 'bet', lastBets = null;
    let hist = [];
    let shoe = [], cutLeft = 16, needShuffle = true;
    const shuffleShoe = () => { shoe = Cards.deck(DECKS); cutLeft = 14 + ctx.rint(6); hist = []; needShuffle = false; };
    const draw = () => { if (!shoe.length) shoe = Cards.deck(DECKS); const c = shoe.pop(); if (shoe.length <= cutLeft) needShuffle = true; return c; };

    root.innerHTML = `
      <div class="bac-board" aria-label="Scoreboard for this shoe">
        <div class="bac-bead-wrap"><h4>Bead plate</h4><div class="bac-bead"></div></div>
        <div style="min-width:0"><h4>Big road</h4><div class="bac-road-wrap"><div class="bac-road"></div></div><div class="bac-counts"></div></div>
      </div>
      <div class="felt bac-felt">
        <div class="inscr">Banker pays 19 to 20 · Tie pays 8 to 1</div>
        <div class="bac-shuffle" hidden>Shuffling eight decks</div>
        <div class="bac-hands">
          <div class="bac-box p"><h3>PLAYER</h3><div class="bac-cards"></div><div class="bac-tot">–</div></div>
          <div class="bac-box b"><h3>BANKER</h3><div class="bac-cards"></div><div class="bac-tot">–</div></div>
        </div>
        <div class="dealer-msg" aria-live="polite">Bet Player, Banker or both, then deal.</div>
        <div class="bac-bets">
          <div class="bac-row side">${BETS.filter((b) => b.side).map((b) => `<div data-k="${b.k}" tabindex="0" role="button" aria-label="${b.label} bet, pays ${b.odds}">${b.label}<small>${b.odds}</small></div>`).join('')}</div>
          <div class="bac-row main">${BETS.filter((b) => !b.side).map((b) => `<div data-k="${b.k}" tabindex="0" role="button" aria-label="${b.label} bet, pays ${b.odds}">${b.label}<small>${b.odds}</small></div>`).join('')}</div>
        </div>
      </div>
      <div class="bac-ctl"><div class="btn-row bac-acts"></div><div class="bac-rack"></div></div>`;

    const $ = (s) => root.querySelector(s);
    const msgEl = $('.dealer-msg'), acts = $('.bac-acts');
    const boxP = $('.bac-box.p'), boxB = $('.bac-box.b');
    const say = (t, tone) => { msgEl.textContent = t; msgEl.className = 'dealer-msg' + (tone ? ' ' + tone : ''); };
    const rack = Chips.rack($('.bac-rack'), Chips.denomsFor(stake.min));
    const canBet = () => phase === 'bet';
    const spots = {};
    for (const b of BETS) {
      const el = root.querySelector(`[data-k="${b.k}"]`);
      spots[b.k] = Chips.spot(el, { ctx, rack, max: b.side ? sideMax : stake.max, canBet, onChange: () => paintActs() });
      el.addEventListener('keydown', (ev) => { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); el.click(); } });
    }
    const amounts = () => Object.fromEntries(BETS.map((b) => [b.k, spots[b.k].amount]));
    const sum = (o) => r2(Object.values(o).reduce((a, b) => a + b, 0));

    function paintBoard() {
      // Keep the most recent whole columns on the bead plate.
      const maxCols = 14;
      const startCol = Math.max(0, Math.ceil(hist.length / 6) - maxCols);
      const beads = hist.slice(startCol * 6);
      const cells = [];
      for (let i = 0; i < Math.max(36, Math.ceil(beads.length / 6) * 6); i++) {
        const h = beads[i];
        cells.push(h ? `<span><i class="${h.w}">${h.w}</i>${h.pp ? '<i class="dot pp"></i>' : ''}${h.bp ? '<i class="dot bp"></i>' : ''}</span>` : '<span></span>');
      }
      $('.bac-bead').innerHTML = cells.join('');
      const road = BAC.bigRoad(hist);
      const w = Math.max(...road.map((b) => b.x), 0) + 2;
      const re = $('.bac-road');
      re.style.width = w * 15 + 1 + 'px';
      re.innerHTML = road.map((b) => `<b class="${b.w}${b.ties ? ' t' : ''}" style="left:${b.x * 15}px;top:${b.y * 15}px">${b.ties > 1 ? `<em>${b.ties}</em>` : ''}</b>`).join('');
      const wrap = $('.bac-road-wrap'); wrap.scrollLeft = wrap.scrollWidth;
      const c = (k) => hist.filter((h) => h.w === k).length;
      $('.bac-counts').innerHTML = `<span class="P">Player ${c('P')}</span><span class="B">Banker ${c('B')}</span><span class="T">Tie ${c('T')}</span><span>Naturals ${hist.filter((h) => h.nat).length}</span><span>Hands ${hist.length}</span>`;
    }

    function btn(act, label, opts = {}) {
      return `<button type="button" class="btn ${opts.primary ? 'primary' : ''}" data-act="${act}" ${opts.disabled ? 'disabled' : ''}>${label}</button>`;
    }
    function paintActs() {
      if (dead) return;
      if (phase !== 'bet') { acts.innerHTML = ''; return; }
      const a = amounts(); const any = sum(a) > 0;
      acts.innerHTML = btn('deal', 'Deal', { primary: true, disabled: !(a.player || a.banker) }) + btn('clear', 'Clear bets', { disabled: !any }) +
        (lastBets ? btn('rebet', 'Rebet', { disabled: any }) + btn('rebetdeal', 'Rebet and deal', { disabled: any }) : '');
    }
    acts.addEventListener('click', (e) => {
      const b = e.target.closest('button[data-act]'); if (!b || b.disabled || phase !== 'bet') return;
      const a = b.dataset.act;
      if (a === 'deal') deal();
      else if (a === 'clear') { BETS.forEach((x) => spots[x.k].clear(true)); ctx.sfx('chip'); paintActs(); }
      else if (a === 'rebet' || a === 'rebetdeal') {
        const need = sum(lastBets);
        if (need > ctx.bank() + 1e-9) { ctx.toast('Not enough in your bank to repeat ' + money(need), 'lose'); return; }
        BETS.forEach((x) => { const v = lastBets[x.k]; if (v && ctx.bet(v)) spots[x.k].set(v); });
        ctx.sfx('chip'); paintActs();
        if (a === 'rebetdeal') deal();
      }
    });

    async function squeeze(e, c, slow) {
      if (ctx.reduced) { Cards.flip(e, c); return; }
      Cards.paint(e, c); e.classList.remove('down');
      const cover = document.createElement('div'); cover.className = 'bac-cover'; e.appendChild(cover);
      ctx.sfx('flip');
      const d = (slow ? 1700 : 1000) * (CW.turbo ? 0.4 : 1);
      const tilt = e.classList.contains('third') ? 'rotate(90deg)' : 'none';
      e.animate([{ transform: tilt }, { transform: `${tilt === 'none' ? '' : tilt + ' '}scale(1.12) rotate(-3deg)`, offset: 0.5 }, { transform: tilt }], { duration: d, easing: 'ease-in-out' });
      await cover.animate([
        { clipPath: 'inset(0 0 0 0)' },
        { clipPath: 'inset(0 0 18% 0)', offset: 0.3 },
        { clipPath: 'inset(0 0 26% 0)', offset: 0.65 },
        { clipPath: 'inset(0 0 100% 0)' }
      ], { duration: d, easing: 'ease-in', fill: 'forwards' }).finished.catch(() => {});
      cover.remove(); ctx.sfx('card');
    }
    function placeDown(box, third) {
      const e = Cards.deal(box.querySelector('.bac-cards'), null, {});
      e.classList.add('down'); if (third) e.classList.add('third');
      e.setAttribute('aria-label', 'Face-down card');
      return e;
    }
    function paintTot(box, cards, natural) {
      const t = box.querySelector('.bac-tot'); t.textContent = cards.length ? String(BAC.tot(cards)) : '–';
      t.classList.toggle('nat', !!natural);
    }

    async function deal() {
      if (phase !== 'bet') return;
      const a = amounts();
      if (!a.player && !a.banker) { ctx.toast('Bet on Player or Banker to deal', 'info'); return; }
      for (const k of ['player', 'banker']) if (a[k] && a[k] < stake.min) { ctx.toast(`Minimum on ${k === 'player' ? 'Player' : 'Banker'} is ${money(stake.min)}`, 'info'); ctx.fx.shake(spots[k].el); return; }
      phase = 'deal'; paintActs();
      lastBets = a;
      BETS.forEach((x) => { spots[x.k].lock(true); spots[x.k].el.classList.remove('win', 'lose'); });
      [boxP, boxB].forEach((b) => { b.classList.remove('won'); b.querySelector('.bac-cards').innerHTML = ''; paintTot(b, []); });

      if (needShuffle) {
        const sh = $('.bac-shuffle'); sh.hidden = false; say('New shoe. The scoreboard starts fresh.'); ctx.sfx('whoosh');
        await ctx.wait(ctx.reduced ? 200 : 1200); shuffleShoe(); paintBoard(); sh.hidden = true;
      }
      if (dead) return;
      const res = BAC.coup(draw);
      say('Cards out…');
      const pe = [placeDown(boxP)]; await ctx.wait(300);
      const be = [placeDown(boxB)]; await ctx.wait(300);
      pe.push(placeDown(boxP)); await ctx.wait(300);
      be.push(placeDown(boxB)); await ctx.wait(400);
      if (dead) return;
      const pNat = BAC.tot(res.p.slice(0, 2)) >= 8, bNat = BAC.tot(res.b.slice(0, 2)) >= 8;
      say('Player’s cards…');
      Cards.flip(pe[0], res.p[0]); paintTot(boxP, [res.p[0]]); await ctx.wait(400);
      await squeeze(pe[1], res.p[1], pNat); paintTot(boxP, res.p.slice(0, 2), pNat);
      if (pNat) { say(`Player natural ${BAC.tot(res.p.slice(0, 2))}!`); ctx.sfx('bonus'); }
      await ctx.wait(400);
      if (dead) return;
      say('Banker’s cards…');
      Cards.flip(be[0], res.b[0]); paintTot(boxB, [res.b[0]]); await ctx.wait(400);
      await squeeze(be[1], res.b[1], bNat); paintTot(boxB, res.b.slice(0, 2), bNat);
      if (bNat) { say(`Banker natural ${BAC.tot(res.b.slice(0, 2))}!`); ctx.sfx('bonus'); }
      await ctx.wait(500);
      if (dead) return;
      if (res.p.length === 3) {
        say(`Player draws on ${BAC.tot(res.p.slice(0, 2))}.`);
        const e = placeDown(boxP, true); await ctx.wait(350);
        await squeeze(e, res.p[2], false); paintTot(boxP, res.p); await ctx.wait(400);
      } else if (!res.natural) { say(`Player stands on ${res.pt}.`); await ctx.wait(500); }
      if (dead) return;
      if (res.b.length === 3) {
        say(`Banker draws on ${BAC.tot(res.b.slice(0, 2))}.`);
        const e = placeDown(boxB, true); await ctx.wait(350);
        await squeeze(e, res.b[2], false); paintTot(boxB, res.b); await ctx.wait(400);
      } else if (!res.natural) { say(`Banker stands on ${res.bt}.`); await ctx.wait(500); }
      if (dead) return;

      // settle
      const g = BAC.settle(a, res);
      let paid = 0;
      for (const x of BETS) {
        const amt = a[x.k]; if (!amt) continue;
        const back = g[x.k];
        if (back > 0) { ctx.pay(back); paid = r2(paid + back); }
        if (back > amt) { spots[x.k].el.classList.add('win'); ctx.fx.coins(8, spots[x.k].el); }
        else if (back < amt) spots[x.k].el.classList.add('lose');
      }
      if (res.winner !== 'T') (res.winner === 'P' ? boxP : boxB).classList.add('won');
      hist.push({ w: res.winner, pp: res.pPair, bp: res.bPair, nat: res.natural });
      paintBoard();
      const net = r2(paid - sum(a));
      const head = res.winner === 'T' ? `Tie at ${res.pt}.` : `${res.winner === 'P' ? 'Player' : 'Banker'} wins ${Math.max(res.pt, res.bt)} over ${Math.min(res.pt, res.bt)}.`;
      const extras = [res.pPair && 'Player pair', res.bPair && 'Banker pair'].filter(Boolean).join(', ');
      say(`${head}${extras ? ' ' + extras + '.' : ''} Net ${money(net, { sign: net > 0 })}.`, net > 0 ? 'win' : net < 0 ? 'lose' : '');
      if (net > 0) ctx.sfx('win'); else if (net < 0) ctx.sfx('lose');
      const mainTotal = (a.player || 0) + (a.banker || 0);
      if (net > 0 && net >= 25 * mainTotal) await ctx.fx.bigWin(net, res.winner === 'T' ? 'Tie pays' : 'Big win');
      await ctx.wait(200);
      BETS.forEach((x) => { spots[x.k].set(0); spots[x.k].lock(false); });
      phase = 'bet';
      if (needShuffle) say(msgEl.textContent + ' Cut card is out: new shoe next hand.', net > 0 ? 'win' : net < 0 ? 'lose' : '');
      paintActs();
      ctx.settle();
    }

    paintBoard(); paintActs();
    return {
      busy: () => phase !== 'bet',
      leave() { const t = sum(amounts()); BETS.forEach((x) => spots[x.k].set(0)); return t; },
      destroy() { dead = true; }
    };
  }

  CW.register({
    id: 'baccarat',
    name: 'Baccarat',
    section: 'tables',
    blurb: 'Eight decks, squeezed cards, and a scoreboard to chase streaks.',
    felt: '#5a1324',
    glyph: 'BAC',
    stakes: STAKES,
    mount,
    rules: `
      <p>Bet on which hand finishes closer to 9: Player or Banker. Tens and faces count 0, aces 1, other cards face value; only the last digit of the total counts (7 + 8 = 5).</p>
      <h4>Payouts</h4>
      <table class="paytable"><tr><th>Bet</th><th>Pays</th></tr>
        <tr><td>Player</td><td>1 to 1</td></tr>
        <tr><td>Banker (5% commission)</td><td>0.95 to 1</td></tr>
        <tr><td>Tie (Player and Banker bets push)</td><td>8 to 1</td></tr>
        <tr><td>Player pair / Banker pair (first two cards)</td><td>11 to 1</td></tr></table>
      <h4>Drawing rules</h4>
      <ul>
        <li>An 8 or 9 on the first two cards of either hand is a natural: both stand.</li>
        <li>Player draws on 0–5 and stands on 6–7.</li>
        <li>If Player stood, Banker draws on 0–5 and stands on 6–7.</li>
        <li>If Player drew, Banker draws on 0–2; on 3 unless Player's third card is an 8; on 4 against 2–7; on 5 against 4–7; on 6 against 6–7; stands on 7.</li>
      </ul>
      <p>Main bets need at least the table minimum on Player or Banker. Tie and pair bets go from $1 to one fifth of the table maximum. Eight-deck shoe, reshuffled near the end; the bead plate and big road track the current shoe.</p>`
  });
})();
