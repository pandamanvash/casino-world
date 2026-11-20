// Casino World: Roulette. American (0, 00) and European (single zero) wheels, full inside and outside layout.
(function () {
  'use strict';
  // ---------- pure logic (also exported for node tests) ----------
  const DZ = 37; // double zero
  const RED = new Set([1, 3, 5, 7, 9, 12, 14, 16, 18, 19, 21, 23, 25, 27, 30, 32, 34, 36]);
  const SEQ = {
    european: [0, 32, 15, 19, 4, 21, 2, 25, 17, 34, 6, 27, 13, 36, 11, 30, 8, 23, 10, 5, 24, 16, 33, 1, 20, 14, 31, 9, 22, 18, 29, 7, 28, 12, 35, 3, 26],
    american: [0, 28, 9, 26, 30, 11, 7, 20, 32, 17, 5, 22, 34, 15, 3, 24, 36, 13, 1, DZ, 27, 10, 25, 29, 12, 8, 19, 31, 18, 6, 21, 33, 16, 4, 23, 35, 14, 2]
  };
  const PAYS = { straight: 35, split: 17, street: 11, trio: 11, corner: 8, first4: 8, basket: 6, six: 5, dozen: 2, column: 2, red: 1, black: 1, odd: 1, even: 1, low: 1, high: 1 };
  const NAMES = { straight: 'Straight', split: 'Split', street: 'Street', trio: 'Trio', corner: 'Corner', first4: 'First four', basket: 'Top line', six: 'Six line', dozen: 'Dozen', column: 'Column', red: 'Red', black: 'Black', odd: 'Odd', even: 'Even', low: '1 to 18', high: '19 to 36' };
  const OUTSIDE = new Set(['dozen', 'column', 'red', 'black', 'odd', 'even', 'low', 'high']);
  const lab = (n) => (n === DZ ? '00' : String(n));
  const colorOf = (n) => (n === 0 || n === DZ ? 'g' : RED.has(n) ? 'r' : 'b');
  const range = (a, b, s = 1) => { const o = []; for (let i = a; i <= b; i += s) o.push(i); return o; };
  function outsideNums(type, i) {
    const all = range(1, 36);
    switch (type) {
      case 'dozen': return range(12 * (i - 1) + 1, 12 * i);
      case 'column': return range(i, 36, 3);
      case 'red': return all.filter((n) => RED.has(n));
      case 'black': return all.filter((n) => !RED.has(n));
      case 'odd': return all.filter((n) => n % 2);
      case 'even': return all.filter((n) => !(n % 2));
      case 'low': return range(1, 18);
      case 'high': return range(19, 36);
    }
    return [];
  }
  const keyOf = (type, nums, i) => (OUTSIDE.has(type) ? type + (i ? ':' + i : '') : type + ':' + nums.slice().sort((a, b) => a - b).map(lab).join('-'));
  function mkBet(type, nums, i) { if (OUTSIDE.has(type)) nums = outsideNums(type, i); return { key: keyOf(type, nums, i), type, nums: nums.slice().sort((a, b) => a - b), amt: 0 }; }
  // Gross return for a bet on result n (stake + winnings), or 0.
  const payout = (bet, n) => (bet.nums.includes(n) ? Math.round(bet.amt * (PAYS[bet.type] + 1) * 100) / 100 : 0);
  // Two numbers that share a line on this layout.
  function adjacent(a, b, wheel) {
    if (a === b) return false;
    const z = [a, b].filter((x) => x === 0 || x === DZ), o = [a, b].filter((x) => x !== 0 && x !== DZ);
    if (z.length === 2) return wheel === 'american';
    if (z.length === 1) {
      const n = o[0];
      if (wheel !== 'american') return z[0] === 0 && n >= 1 && n <= 3;
      return z[0] === 0 ? n === 1 || n === 2 : n === 2 || n === 3;
    }
    if (a > b) [a, b] = [b, a];
    if (b - a === 3) return true;
    return b - a === 1 && Math.floor((a - 1) / 3) === Math.floor((b - 1) / 3);
  }
  function specials(wheel) {
    return wheel === 'american'
      ? [['split', [0, DZ], '0-00'], ['split', [0, 1], '0-1'], ['split', [0, 2], '0-2'], ['split', [2, DZ], '00-2'], ['split', [3, DZ], '00-3'],
        ['trio', [0, 1, 2], '0-1-2'], ['trio', [0, 2, DZ], '0-00-2'], ['trio', [2, 3, DZ], '00-2-3'], ['basket', [0, DZ, 1, 2, 3], 'Top line 0-00-1-2-3']]
      : [['split', [0, 1], '0-1'], ['split', [0, 2], '0-2'], ['split', [0, 3], '0-3'], ['trio', [0, 1, 2], '0-1-2'], ['trio', [0, 2, 3], '0-2-3'], ['first4', [0, 1, 2, 3], 'First four 0-1-2-3']];
  }
  const RL = { DZ, RED, SEQ, PAYS, NAMES, OUTSIDE, lab, colorOf, outsideNums, mkBet, keyOf, payout, adjacent, specials };
  if (typeof CW === 'undefined') { if (typeof module !== 'undefined') module.exports = RL; return; }

  // ---------- styles ----------
  const CSS = `
.g-roulette .rl-wrap{display:grid;gap:12px;max-width:980px;margin:0 auto;min-width:0}
.g-roulette .rl-felt{display:grid;gap:12px}
.g-roulette .rl-top{display:grid;grid-template-columns:auto minmax(0,1fr);gap:16px;align-items:center}
.g-roulette .rl-wheelbox{position:relative;width:260px;height:260px}
.g-roulette .rl-wheelbox canvas{width:100%;height:100%;display:block;filter:drop-shadow(0 12px 18px rgba(0,0,0,.55))}
.g-roulette .rl-info{display:grid;gap:10px;justify-items:center;text-align:center;min-width:0}
.g-roulette .rl-res{display:grid;place-items:center;width:78px;height:78px;border-radius:50%;font:400 2.2rem var(--f-display);color:#fff;background:#222;border:3px solid rgba(255,246,222,.6);box-shadow:0 6px 18px rgba(0,0,0,.5)}
.g-roulette .rl-res.r{background:#b8231f}.g-roulette .rl-res.b{background:#141414}.g-roulette .rl-res.g{background:#13814a}
.g-roulette .rl-res.pop{animation:rlPop .5s cubic-bezier(.2,1.6,.4,1)}
@keyframes rlPop{from{transform:scale(.4)}}
.g-roulette .rl-hist{display:flex;flex-wrap:wrap;gap:4px;justify-content:center;max-width:100%}
.g-roulette .rl-hist span{display:inline-grid;place-items:center;min-width:26px;height:26px;padding:0 3px;border-radius:5px;font:600 .78rem var(--f-mono);color:#fff;border:1px solid rgba(255,255,255,.18)}
.g-roulette .rl-hist span.r{background:#b8231f}.g-roulette .rl-hist span.b{background:#141414}.g-roulette .rl-hist span.g{background:#13814a}
.g-roulette .rl-hist span:first-child{outline:2px solid var(--gold);outline-offset:1px}
.g-roulette .rl-msg small{display:block;font-weight:400;font-size:.82rem;color:rgba(255,246,222,.75)}
.g-roulette .rl-board{display:grid;gap:0;user-select:none;-webkit-user-select:none;font-family:var(--f-display);color:#fff;position:relative;touch-action:manipulation}
.g-roulette .rl-board.h{grid-template-columns:8% minmax(0,1fr) 8%;grid-template-rows:150px 42px 42px;grid-template-areas:"z n c" ". d ." ". e ."}
.g-roulette .rl-board.v{grid-template-columns:17% 17% minmax(0,1fr);grid-template-rows:46px 456px 42px;grid-template-areas:". . z" "e d n" ". . c"}
.g-roulette .rl-zero{grid-area:z;display:flex;position:relative}
.g-roulette .rl-board.h .rl-zero{flex-direction:column}
.g-roulette .rl-nums{grid-area:n;position:relative;outline:2px solid rgba(255,246,222,.75);outline-offset:-1px}
.g-roulette .rl-cols{grid-area:c;display:flex}
.g-roulette .rl-board.h .rl-cols{flex-direction:column-reverse}
.g-roulette .rl-doz,.g-roulette .rl-even{display:flex}
.g-roulette .rl-doz{grid-area:d}.g-roulette .rl-even{grid-area:e}
.g-roulette .rl-board.v .rl-doz,.g-roulette .rl-board.v .rl-even{flex-direction:column}
.g-roulette .rl-c{position:relative;flex:1 1 0;min-width:0;min-height:0;display:grid;place-items:center;border:1px solid rgba(255,246,222,.7);background:transparent;color:#fff;font:400 1.05rem var(--f-display);cursor:pointer;padding:0;transition:background .15s}
.g-roulette .rl-c:hover,.g-roulette .rl-c.hl{background:rgba(255,255,255,.16)}
.g-roulette .rl-c small{font:600 .62rem var(--f-body);letter-spacing:.08em;text-transform:uppercase}
.g-roulette .rl-board.v .rl-doz .rl-c span,.g-roulette .rl-board.v .rl-even .rl-c span{writing-mode:vertical-rl;transform:rotate(180deg);font-size:.9rem}
.g-roulette .rl-n{position:absolute;display:grid;place-items:center;border:1px solid rgba(255,246,222,.7);cursor:pointer;padding:0;font:400 1.05rem var(--f-display);color:#fff;background:transparent}
.g-roulette .rl-n i{display:grid;place-items:center;width:30px;height:30px;border-radius:50%;font-style:normal}
.g-roulette .rl-n.r i{background:#b8231f}.g-roulette .rl-n.b i{background:#141414}
.g-roulette .rl-zero .rl-c{background:#13814a33}
.g-roulette .rl-n.hl{background:rgba(255,255,255,.2)}
.g-roulette .rl-c.sel,.g-roulette .rl-n.sel{box-shadow:inset 0 0 0 3px var(--gold)}
.g-roulette .rl-rd i,.g-roulette .rl-bk i{display:block;width:26px;height:16px;transform:rotate(45deg) skew(10deg,10deg);border-radius:2px}
.g-roulette .rl-rd i{background:#b8231f}.g-roulette .rl-bk i{background:#141414;outline:1px solid #555}
.g-roulette .rl-z{position:absolute;padding:0;border:0;background:transparent;cursor:pointer;z-index:2;border-radius:4px}
.g-roulette .rl-z:hover{background:rgba(227,189,98,.35)}
.g-roulette .rl-board.pick .rl-z{pointer-events:none}
.g-roulette .rl-chips{position:absolute;inset:0;pointer-events:none;z-index:3}
.g-roulette .rl-chip{position:absolute;transform:translate(-50%,-50%);width:24px;height:24px;border-radius:50%;display:grid;place-items:center;font:600 8.5px var(--f-mono);color:#fff;text-shadow:0 1px 1px #000;background:radial-gradient(circle,var(--cc) 54%,transparent 55%),repeating-conic-gradient(var(--cc) 0 30deg,#fff 30deg 45deg);box-shadow:0 2px 3px rgba(0,0,0,.6);pointer-events:none;z-index:3;transition:opacity .4s,transform .4s}
.g-roulette .rl-c>.rl-chip{left:50%;top:50%}
.g-roulette .rl-chip.won{box-shadow:0 0 0 3px #67d69a,0 0 14px rgba(103,214,154,.9)}
.g-roulette .rl-chip.gone{opacity:0;transform:translate(-50%,-50%) scale(.3)}
.g-roulette .rl-dolly{position:absolute;left:50%;top:50%;width:22px;height:26px;transform:translate(-50%,-62%);z-index:4;pointer-events:none;border-radius:50% 50% 40% 40%/30% 30% 70% 70%;background:linear-gradient(90deg,#d9cfb4,#fffaf0 40%,#bfb291);box-shadow:0 4px 6px rgba(0,0,0,.6);animation:rlDrop .5s cubic-bezier(.3,1.5,.5,1)}
.g-roulette .rl-dolly::after{content:"";position:absolute;left:4px;right:4px;top:3px;height:6px;border-radius:50%;background:var(--gold)}
@keyframes rlDrop{from{transform:translate(-50%,-260%);opacity:0}}
.g-roulette .rl-tools{display:grid;gap:8px}
.g-roulette .rl-modes{display:flex;flex-wrap:wrap;gap:6px;justify-content:center;align-items:center}
.g-roulette .rl-modes small{color:var(--muted);font-size:.75rem;letter-spacing:.1em;text-transform:uppercase}
.g-roulette .rl-modes .btn[aria-pressed=true]{border-color:var(--gold);color:var(--gold)}
.g-roulette .rl-spec{display:flex;flex-wrap:wrap;gap:6px;justify-content:center}
.g-roulette .rl-spec .btn{font-family:var(--f-mono);font-weight:500}
.g-roulette .rl-spec .btn b{color:var(--gold);margin-left:4px}
.g-roulette .rl-tot{text-align:center;color:var(--muted);font-family:var(--f-mono);font-size:.85rem;margin:0}
.g-roulette .rl-spin{min-width:140px;font-size:1.05rem}
@media (max-width:700px){.g-roulette .rl-top{grid-template-columns:1fr;justify-items:center}.g-roulette .rl-wheelbox{width:230px;height:230px}}
`;
  function injectCSS() {
    if (document.getElementById('st-roulette')) return;
    const s = document.createElement('style'); s.id = 'st-roulette'; s.textContent = CSS; document.head.appendChild(s);
  }

  const RULES = `
<p>Place chips on the layout, then press <b>Spin</b>. The ball lands in one pocket; every bet that covers that number wins, the rest lose. Winning bets are paid and the table clears. <b>Rebet</b> puts the same bets back, <b>Double</b> doubles them.</p>
<h4>Payouts</h4>
<table class="paytable"><tr><th>Bet</th><th>Pays</th></tr>
<tr><td>Straight (1 number)</td><td>35:1</td></tr>
<tr><td>Split (2)</td><td>17:1</td></tr>
<tr><td>Street (3) / Trio with zero</td><td>11:1</td></tr>
<tr><td>Corner (4) / First four 0-1-2-3 (single zero)</td><td>8:1</td></tr>
<tr><td>Top line 0-00-1-2-3 (double zero only)</td><td>6:1</td></tr>
<tr><td>Six line (6)</td><td>5:1</td></tr>
<tr><td>Dozen / Column (12)</td><td>2:1</td></tr>
<tr><td>Red, Black, Odd, Even, 1-18, 19-36</td><td>1:1</td></tr></table>
<h4>Wheels</h4><p>American wheel: 38 pockets (0 and 00), house edge 5.26% (top line 7.89%). European wheel: 37 pockets, single zero, house edge 2.70%. On 0 or 00 all outside bets lose.</p>
<h4>Placing bets</h4><p>Tap a number for a straight bet. Tap the line between two numbers for a split, the corner where four meet for a corner, the outer edge of a row for a street, and the edge where two streets meet for a six line. On a phone, use the <b>Bet type</b> buttons instead: pick Split and tap two neighbouring numbers, or pick Street, Corner or Six line and tap a number. Zero bets are under <b>Zero bets</b>. Right-click or long-press a bet (or switch on Remove) to take a chip back. Each inside bet needs the inside minimum, each outside bet the outside minimum.</p>`;

  CW.register({
    id: 'roulette', name: 'Roulette', section: 'tables',
    blurb: 'Double-zero or single-zero wheel. Straight up to six lines, dozens, columns and the even-money bets.',
    felt: '#1d5c2e', glyph: 'RL',
    stakes: [
      { id: 'us1', label: '$1 inside \u00b7 $5 outside (00)', note: 'American double-zero wheel \u00b7 max $100 inside, $1,000 outside', min: 1, outMin: 5, max: 100, outMax: 1000, wheel: 'american' },
      { id: 'eu5', label: '$5 inside \u00b7 $10 outside (0)', note: 'European single-zero wheel \u00b7 max $250 inside, $2,500 outside', min: 5, outMin: 10, max: 250, outMax: 2500, wheel: 'european' },
      { id: 'us25', label: '$25 inside & outside (00)', note: 'American double-zero wheel \u00b7 max $1,000 inside, $10,000 outside', min: 25, outMin: 25, max: 1000, outMax: 10000, wheel: 'american' },
      { id: 'eu25', label: '$25 inside & outside (0)', note: 'European single-zero wheel \u00b7 max $1,000 inside, $10,000 outside', min: 25, outMin: 25, max: 1000, outMax: 10000, wheel: 'european' }
    ],
    rules: RULES,
    mount
  });

  function mount(root, ctx) {
    injectCSS();
    const S = ctx.stake, money = ctx.money, r2 = CW.r2;
    const wheel = S.wheel === 'european' ? 'european' : 'american';
    const seq = SEQ[wheel], N = seq.length, SEG = (Math.PI * 2) / N;
    let bets = {};          // key -> bet
    let last = null;        // previous spin's bets
    let spinning = false, alive = true, mode = 'auto', removeMode = false, pickFirst = null, result = null;
    const hist = [];
    const q = (s) => root.querySelector(s), qa = (s) => root.querySelectorAll(s);
    const minOf = (b) => (OUTSIDE.has(b.type) ? S.outMin || S.min : S.min);
    const maxOf = (b) => (OUTSIDE.has(b.type) ? S.outMax || S.max : S.max);

    root.innerHTML = `<div class="rl-wrap"><div class="felt rl-felt">
      <div class="rl-top">
        <div class="rl-wheelbox"><canvas aria-label="Roulette wheel"></canvas></div>
        <div class="rl-info">
          <div class="inscr">${wheel === 'american' ? 'American \u00b7 double zero' : 'European \u00b7 single zero'}</div>
          <div class="rl-res" aria-live="polite">-</div>
          <div class="rl-hist" aria-label="Last 15 numbers"></div>
          <div class="dealer-msg rl-msg" aria-live="polite">Place your bets.</div>
        </div>
      </div>
      <div class="rl-board"></div>
      <p class="rl-tot"></p>
    </div>
    <div class="rl-tools">
      <div class="rl-modes" role="group" aria-label="Bet type"><small>Bet type</small>
        ${[['auto', 'Tap layout'], ['split', 'Split'], ['street', 'Street'], ['corner', 'Corner'], ['six', 'Six line']].map(([m, t]) => `<button type="button" class="btn small" data-mode="${m}" aria-pressed="${m === 'auto'}">${t}</button>`).join('')}
      </div>
      <div class="rl-spec" aria-label="Zero bets"></div>
      <div class="rl-rack"></div>
      <div class="btn-row">
        <button type="button" class="btn primary rl-spin">Spin</button>
        <button type="button" class="btn rl-rebet">Rebet</button>
        <button type="button" class="btn rl-double">Double</button>
        <button type="button" class="btn rl-clear">Clear</button>
        <button type="button" class="btn rl-rm" aria-pressed="false">Remove</button>
      </div>
    </div></div>`;

    const denoms = ctx.Chips.denomsFor(S.min);
    const rack = ctx.Chips.rack(q('.rl-rack'), denoms);
    if (denoms.includes(S.min)) rack.set(S.min);
    const board = q('.rl-board'), msg = q('.rl-msg');

    // ---------- layout geometry ----------
    let vert = false;
    const AB = (n) => ({ a: Math.floor((n - 1) / 3), b: (n - 1) % 3 });
    function rect(ca, cb, sa, sb) {
      if (!vert) return { x: (ca / 12) * 100, y: ((3 - cb) / 3) * 100, w: (sa / 12) * 100, h: (sb / 3) * 100 };
      return { x: (cb / 3) * 100, y: (ca / 12) * 100, w: (sb / 3) * 100, h: (sa / 12) * 100 };
    }
    const pos = (r) => `left:${r.x - r.w / 2}%;top:${r.y - r.h / 2}%;width:${r.w}%;height:${r.h}%`;
    let centers = {}; // key -> {x,y} percent within .rl-nums
    function buildBoard() {
      vert = (root.clientWidth || 800) < 600;
      board.className = 'rl-board ' + (vert ? 'v' : 'h') + (mode !== 'auto' ? ' pick' : '');
      centers = {};
      const cells = [], zones = [];
      for (let n = 1; n <= 36; n++) {
        const { a, b } = AB(n), r = rect(a + 0.5, b + 0.5, 1, 1);
        const k = keyOf('straight', [n]); centers[k] = r;
        cells.push(`<button type="button" class="rl-n ${colorOf(n)}" data-n="${n}" data-key="${k}" style="${pos(r)}" aria-label="Straight ${n}"><i>${n}</i></button>`);
      }
      const Z = (type, nums, ca, cb, sa, sb, label) => {
        const r = rect(ca, cb, sa, sb), k = keyOf(type, nums); centers[k] = r;
        zones.push(`<button type="button" tabindex="-1" class="rl-z" data-key="${k}" data-t="${type}" data-nums="${nums.join(',')}" style="${pos(r)}" aria-label="${NAMES[type]} ${label || nums.join('-')}"></button>`);
      };
      for (let n = 1; n <= 36; n++) {
        const { a, b } = AB(n);
        if (b < 2) Z('split', [n, n + 1], a + 0.5, b + 1, 0.7, 0.3);
        if (a < 11) Z('split', [n, n + 3], a + 1, b + 0.5, 0.3, 0.5);
        if (b === 0) Z('street', [n, n + 1, n + 2], a + 0.5, 0.12, 0.7, 0.24);
        if (b === 0 && a < 11) Z('six', range(n, n + 5), a + 1, 0.12, 0.3, 0.24);
      }
      for (let n = 1; n <= 36; n++) { const { a, b } = AB(n); if (b < 2 && a < 11) Z('corner', [n, n + 1, n + 3, n + 4], a + 1, b + 1, 0.34, 0.34); }
      const zeros = wheel === 'american' ? (vert ? [0, DZ] : [DZ, 0]) : [0];
      const zc = (n) => `<button type="button" class="rl-c" data-n="${n}" data-key="${keyOf('straight', [n])}" aria-label="Straight ${lab(n)}">${lab(n)}</button>`;
      const oc = (type, i, inner, cls = '') => `<button type="button" class="rl-c ${cls}" data-key="${keyOf(type, null, i)}" data-t="${type}" data-i="${i || ''}" aria-label="${NAMES[type]}${i ? ' ' + i : ''}">${inner}</button>`;
      board.innerHTML = `<div class="rl-zero">${zeros.map(zc).join('')}</div>
        <div class="rl-nums">${cells.join('')}${zones.join('')}<div class="rl-chips"></div></div>
        <div class="rl-cols">${[1, 2, 3].map((i) => oc('column', i, '<small>2 to 1</small>')).join('')}</div>
        <div class="rl-doz">${[1, 2, 3].map((i) => oc('dozen', i, `<span>${['1st', '2nd', '3rd'][i - 1]} 12</span>`)).join('')}</div>
        <div class="rl-even">${oc('low', 0, '<span>1-18</span>')}${oc('even', 0, '<span>Even</span>')}${oc('red', 0, '<i></i>', 'rl-rd')}${oc('black', 0, '<i></i>', 'rl-bk')}${oc('odd', 0, '<span>Odd</span>')}${oc('high', 0, '<span>19-36</span>')}</div>`;
      paint();
    }
    function buildSpecials() {
      q('.rl-spec').innerHTML = '<small style="color:var(--muted);font-size:.75rem;letter-spacing:.1em;text-transform:uppercase;align-self:center">Zero bets</small>' +
        specials(wheel).map(([t, nums, l]) => { const k = keyOf(t, nums); return `<button type="button" class="btn small" data-key="${k}" data-t="${t}" data-nums="${nums.join(',')}" title="${NAMES[t]} pays ${PAYS[t]}:1">${l} <span style="color:var(--muted)">${PAYS[t]}:1</span><b></b></button>`; }).join('');
    }

    // ---------- chips on the felt ----------
    const COLS = ctx.Chips.COLORS, DEN = Object.keys(COLS).map(Number).sort((a, b) => b - a);
    const chipCol = (a) => COLS[DEN.find((d) => d <= a + 1e-9) || 1];
    const short = (a) => (a >= 1000 ? (Math.round(a / 100) / 10) + 'K' : String(r2(a)));
    const chipHTML = (b, style = '') => `<span class="rl-chip" data-k="${b.key}" style="--cc:${chipCol(b.amt)};${style}">${short(b.amt)}</span>`;
    const total = () => r2(Object.values(bets).reduce((s, b) => s + b.amt, 0));
    function paint() {
      const layer = q('.rl-chips');
      qa('.rl-c>.rl-chip,.rl-dolly').forEach((c) => c.remove());
      let html = '';
      for (const b of Object.values(bets)) {
        if (centers[b.key]) { const r = centers[b.key]; html += chipHTML(b, `left:${r.x}%;top:${r.y}%`); continue; }
        const cell = board.querySelector(`.rl-c[data-key="${b.key}"]`);
        if (cell) cell.insertAdjacentHTML('beforeend', chipHTML(b));
      }
      if (layer) layer.innerHTML = html;
      qa('.rl-spec [data-key]').forEach((el) => { const b = bets[el.dataset.key]; el.querySelector('b').textContent = b ? money(b.amt) : ''; });
      // The dolly sits on the last winning number until the next spin.
      if (result != null && !spinning) {
        const k = keyOf('straight', [result]);
        const host = centers[k] ? q('.rl-chips') : board.querySelector(`.rl-c[data-key="${k}"]`);
        if (host) {
          const d = document.createElement('span'); d.className = 'rl-dolly';
          if (centers[k]) { d.style.left = centers[k].x + '%'; d.style.top = centers[k].y + '%'; }
          host.appendChild(d);
        }
      }
      const t = total(); root.dataset.felt = t;
      q('.rl-tot').textContent = t ? `On the layout: ${money(t)} across ${Object.keys(bets).length} bet${Object.keys(bets).length > 1 ? 's' : ''}` : `Inside min ${money(S.min)} \u00b7 outside min ${money(S.outMin || S.min)} per bet`;
      q('.rl-spin').disabled = spinning || !t;
      q('.rl-clear').disabled = spinning || !t;
      q('.rl-rebet').disabled = spinning || !last;
      q('.rl-double').disabled = spinning || (!t && !last);
    }

    // ---------- placing bets ----------
    function place(type, nums, i, amtWanted) {
      if (spinning) return false;
      const proto = mkBet(type, nums, i);
      const cur = bets[proto.key];
      let v = amtWanted != null ? amtWanted : rack.value;
      const have = cur ? cur.amt : 0;
      if (!have && v < minOf(proto)) v = minOf(proto);
      if (have + v > maxOf(proto)) v = r2(maxOf(proto) - have);
      if (v <= 0) { ctx.toast(`Max on that bet is ${money(maxOf(proto))}.`); return false; }
      if (!ctx.bet(v)) return false;
      if (result != null) { result = null; }
      bets[proto.key] = Object.assign(proto, { amt: r2(have + v) });
      ctx.sfx('chip'); paint();
      return true;
    }
    function unplace(key) {
      if (spinning) return;
      const b = bets[key]; if (!b) return;
      let left = r2(b.amt - rack.value); if (left < minOf(b)) left = 0;
      ctx.pay(r2(b.amt - left));
      if (left) b.amt = left; else delete bets[key];
      ctx.sfx('chip'); paint();
    }
    function targetOf(el) {
      // -> [type, nums, i]
      if (el.classList.contains('rl-z') || el.closest('.rl-spec')) return [el.dataset.t, el.dataset.nums.split(',').map(Number)];
      if (el.dataset.t) return [el.dataset.t, null, +el.dataset.i || 0];
      return ['straight', [+el.dataset.n]];
    }
    function pickTap(n) {
      if (n === 0 || n === DZ) {
        if (mode !== 'split') { ctx.toast('For zero bets use the Zero bets buttons.'); return; }
      }
      if (mode === 'split') {
        if (pickFirst == null) { pickFirst = n; hl([n], 'sel'); ctx.sfx('click'); return; }
        const a = pickFirst; pickFirst = null; hl([], 'sel');
        if (a === n) return;
        if (!adjacent(a, n, wheel)) { ctx.toast(`${lab(a)} and ${lab(n)} do not share a line.`); return; }
        place('split', [a, n]);
        return;
      }
      const { a, b } = AB(n);
      if (mode === 'street') return place('street', [3 * a + 1, 3 * a + 2, 3 * a + 3]);
      if (mode === 'corner') { const aa = Math.min(a, 10), bb = Math.min(b, 1), lo = 3 * aa + bb + 1; return place('corner', [lo, lo + 1, lo + 3, lo + 4]); }
      if (mode === 'six') { const aa = Math.min(a, 10), lo = 3 * aa + 1; return place('six', range(lo, lo + 5)); }
    }
    function hl(nums, cls = 'hl') {
      qa('.rl-board .' + cls).forEach((e) => e.classList.remove(cls));
      for (const n of nums) { const e = board.querySelector(`[data-n="${n}"]`); e && e.classList.add(cls); }
    }

    const onBoardClick = (e) => {
      const el = e.target.closest('[data-key]'); if (!el || spinning) return;
      if (removeMode) { unplace(el.dataset.key); return; }
      if (mode !== 'auto' && el.dataset.n != null && !el.dataset.t) { pickTap(+el.dataset.n); return; }
      const [t, nums, i] = targetOf(el); place(t, nums, i);
    };
    board.addEventListener('click', onBoardClick);
    q('.rl-spec').addEventListener('click', onBoardClick);
    const onCtx = (e) => { const el = e.target.closest('[data-key]'); if (!el) return; e.preventDefault(); unplace(el.dataset.key); };
    board.addEventListener('contextmenu', onCtx); q('.rl-spec').addEventListener('contextmenu', onCtx);
    let lp = null;
    board.addEventListener('touchstart', (e) => { const el = e.target.closest('[data-key]'); if (!el) return; lp = setTimeout(() => { lp = 'done'; unplace(el.dataset.key); }, 550); }, { passive: true });
    board.addEventListener('touchend', (e) => { if (lp === 'done') e.preventDefault(); clearTimeout(lp); lp = null; });
    board.addEventListener('touchmove', () => { clearTimeout(lp); lp = null; }, { passive: true });
    board.addEventListener('pointerover', (e) => {
      const el = e.target.closest('[data-key]'); if (!el) return hl([]);
      if (el.dataset.nums) hl(el.dataset.nums.split(',').map(Number));
      else if (el.dataset.t) hl(outsideNums(el.dataset.t, +el.dataset.i || 0));
      else hl([+el.dataset.n]);
    });
    board.addEventListener('pointerleave', () => hl([]));
    q('.rl-modes').addEventListener('click', (e) => {
      const b = e.target.closest('[data-mode]'); if (!b) return;
      mode = b.dataset.mode; pickFirst = null; hl([], 'sel');
      qa('[data-mode]').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
      board.classList.toggle('pick', mode !== 'auto');
      if (mode === 'split') ctx.toast('Tap two neighbouring numbers.');
    });
    const rmBtn = q('.rl-rm');
    rmBtn.addEventListener('click', () => { removeMode = !removeMode; rmBtn.setAttribute('aria-pressed', String(removeMode)); rmBtn.textContent = removeMode ? 'Remove: on' : 'Remove'; });
    q('.rl-clear').addEventListener('click', () => { if (spinning) return; const t = total(); if (t) { ctx.pay(t); bets = {}; ctx.sfx('chip'); paint(); } });
    function putBack(src, mult) {
      const need = r2(src.reduce((s, b) => s + b.amt * mult, 0));
      if (need > ctx.bank() + 1e-9) { ctx.toast(`That needs ${money(need)}; your bank has ${money(ctx.bank())}.`, 'lose'); return; }
      for (const b of src) place(b.type, b.nums, b.type === 'dozen' || b.type === 'column' ? +b.key.split(':')[1] : 0, r2(b.amt * mult));
    }
    q('.rl-rebet').addEventListener('click', () => { if (!last || spinning) return; putBack(last, 1); });
    q('.rl-double').addEventListener('click', () => {
      if (spinning) return;
      const cur = Object.values(bets).map((b) => ({ ...b }));
      if (cur.length) putBack(cur, 1); else if (last) putBack(last, 2);
    });

    // ---------- wheel ----------
    const cv = q('canvas'), g = cv.getContext('2d');
    let size = 260, dpr = 1, disc = null;
    let wAng = ctx.rng() * Math.PI * 2, ballRel = null, ballR = 0, ballAbs = 0, winIdx = -1;
    function setup() {
      size = q('.rl-wheelbox').clientWidth || 260; dpr = Math.min(2, window.devicePixelRatio || 1);
      cv.width = Math.round(size * dpr); cv.height = Math.round(size * dpr);
      disc = document.createElement('canvas'); disc.width = cv.width; disc.height = cv.height;
      const d = disc.getContext('2d'), R = (size / 2) * dpr, c = R;
      d.translate(c, c);
      // number ring
      for (let i = 0; i < N; i++) {
        const a0 = i * SEG - SEG / 2 - Math.PI / 2, a1 = a0 + SEG, n = seq[i];
        d.beginPath(); d.moveTo(0, 0); d.arc(0, 0, R * 0.76, a0, a1); d.closePath();
        d.fillStyle = colorOf(n) === 'r' ? '#b8231f' : colorOf(n) === 'g' ? '#13814a' : '#141414'; d.fill();
      }
      // pockets (inner dark ring with frets)
      d.beginPath(); d.arc(0, 0, R * 0.62, 0, Math.PI * 2); d.fillStyle = '#2a1a10'; d.fill();
      for (let i = 0; i < N; i++) {
        const a0 = i * SEG - SEG / 2 - Math.PI / 2, a1 = a0 + SEG, n = seq[i];
        d.beginPath(); d.arc(0, 0, R * 0.62, a0 + 0.004, a1 - 0.004); d.arc(0, 0, R * 0.5, a1 - 0.004, a0 + 0.004, true); d.closePath();
        d.fillStyle = colorOf(n) === 'r' ? '#6e1512' : colorOf(n) === 'g' ? '#0c4f2d' : '#0b0b0b'; d.fill();
        d.strokeStyle = '#c9b27a'; d.lineWidth = 1.2 * dpr;
        d.beginPath(); d.moveTo(Math.cos(a0) * R * 0.5, Math.sin(a0) * R * 0.5); d.lineTo(Math.cos(a0) * R * 0.76, Math.sin(a0) * R * 0.76); d.stroke();
      }
      d.strokeStyle = '#d9c38a'; d.lineWidth = 2 * dpr;
      for (const rr of [0.76, 0.62, 0.5]) { d.beginPath(); d.arc(0, 0, R * rr, 0, Math.PI * 2); d.stroke(); }
      // numbers
      d.fillStyle = '#fff'; d.font = `600 ${Math.round(R * 0.075)}px "IBM Plex Mono", monospace`; d.textAlign = 'center'; d.textBaseline = 'middle';
      for (let i = 0; i < N; i++) { d.save(); d.rotate(i * SEG); d.fillText(lab(seq[i]), 0, -R * 0.69); d.restore(); }
      // cone and turret
      const cg = d.createRadialGradient(-R * 0.1, -R * 0.1, R * 0.05, 0, 0, R * 0.5);
      cg.addColorStop(0, '#a06a38'); cg.addColorStop(1, '#4a2a14');
      d.beginPath(); d.arc(0, 0, R * 0.49, 0, Math.PI * 2); d.fillStyle = cg; d.fill();
      d.strokeStyle = '#d9c38a'; d.lineWidth = 3 * dpr;
      for (let k = 0; k < 4; k++) { d.save(); d.rotate((k * Math.PI) / 2); d.beginPath(); d.moveTo(0, -R * 0.08); d.lineTo(0, -R * 0.3); d.stroke(); d.beginPath(); d.arc(0, -R * 0.32, R * 0.03, 0, Math.PI * 2); d.fillStyle = '#e8d49a'; d.fill(); d.restore(); }
      const tg = d.createRadialGradient(-R * 0.03, -R * 0.03, 1, 0, 0, R * 0.09); tg.addColorStop(0, '#fff3c4'); tg.addColorStop(1, '#a5853f');
      d.beginPath(); d.arc(0, 0, R * 0.09, 0, Math.PI * 2); d.fillStyle = tg; d.fill();
      drawWheel();
    }
    function drawWheel() {
      const R = (size / 2) * dpr, c = R;
      g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, cv.width, cv.height);
      // wooden rim and ball track
      const rg = g.createRadialGradient(c, c, R * 0.8, c, c, R);
      rg.addColorStop(0, '#2b170b'); rg.addColorStop(0.5, '#6b3f1f'); rg.addColorStop(1, '#2a160a');
      g.beginPath(); g.arc(c, c, R * 0.99, 0, Math.PI * 2); g.fillStyle = rg; g.fill();
      g.beginPath(); g.arc(c, c, R * 0.9, 0, Math.PI * 2); g.fillStyle = '#1d140f'; g.fill();
      g.strokeStyle = 'rgba(227,189,98,.6)'; g.lineWidth = 1.5 * dpr; g.stroke();
      // diamonds (deflectors)
      g.fillStyle = '#d9c38a';
      for (let k = 0; k < 8; k++) { const a = (k * Math.PI) / 4; g.save(); g.translate(c + Math.sin(a) * R * 0.8, c - Math.cos(a) * R * 0.8); g.rotate(a); g.beginPath(); g.moveTo(0, -R * 0.035); g.lineTo(R * 0.018, 0); g.lineTo(0, R * 0.035); g.lineTo(-R * 0.018, 0); g.closePath(); g.fill(); g.restore(); }
      g.save(); g.translate(c, c); g.rotate(wAng); g.drawImage(disc, -c, -c);
      if (winIdx >= 0 && !spinning) {
        const a0 = winIdx * SEG - SEG / 2 - Math.PI / 2;
        g.beginPath(); g.arc(0, 0, R * 0.765, a0, a0 + SEG); g.arc(0, 0, R * 0.5, a0 + SEG, a0, true); g.closePath();
        g.strokeStyle = '#ffe08a'; g.lineWidth = 3 * dpr; g.shadowColor = '#ffd36a'; g.shadowBlur = 12 * dpr; g.stroke();
      }
      g.restore();
      if (ballRel != null) {
        const B = wAng + ballRel, r = ballR * R;
        const x = c + Math.sin(B) * r, y = c - Math.cos(B) * r;
        const bg = g.createRadialGradient(x - R * 0.01, y - R * 0.01, 0.5, x, y, R * 0.035);
        bg.addColorStop(0, '#ffffff'); bg.addColorStop(1, '#a9a9a9');
        g.beginPath(); g.arc(x + R * 0.008, y + R * 0.012, R * 0.032, 0, Math.PI * 2); g.fillStyle = 'rgba(0,0,0,.45)'; g.fill();
        g.beginPath(); g.arc(x, y, R * 0.03, 0, Math.PI * 2); g.fillStyle = bg; g.fill();
      }
    }
    // Slow idle drift so the wheel feels alive.
    let idleT = performance.now();
    function idle(now) {
      if (!alive) return;
      if (!spinning && !ctx.reduced && document.visibilityState !== 'hidden') { wAng += ((now - idleT) / 1000) * 0.25; drawWheel(); }
      idleT = now; requestAnimationFrame(idle);
    }

    function animateSpin(n) {
      const idx = seq.indexOf(n);
      winIdx = idx;
      const relEnd = idx * SEG;
      if (ctx.reduced) { ballRel = relEnd; ballR = 0.56; drawWheel(); return Promise.resolve(); }
      const T = CW.turbo ? 2600 : 5600;
      const w0 = wAng, wSpeed = 2.6; // rad/s at start
      const rel0 = ballRel == null ? ctx.rng() * Math.PI * 2 : ballRel;
      const turns = CW.turbo ? 3 : 6;
      const D = (((rel0 - relEnd) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI) + turns * 2 * Math.PI + Math.PI * 2 * 0.5;
      // ballRel(t) = relEnd + D * (1 - ease(s)); ease has zero slope at the end so the ball locks into the pocket.
      const ease = (s) => 1 - Math.pow(1 - s, 3.2);
      const wob = (ctx.rng() < 0.5 ? -1 : 1) * SEG * (1.5 + ctx.rng() * 2);
      ctx.sfx('wheel');
      let ticked = 0;
      return new Promise((res) => {
        const t0 = performance.now();
        const step = (now) => {
          if (!alive) return res();
          const s = Math.min(1, (now - t0) / T), t = s * T / 1000;
          wAng = w0 + wSpeed * t - 0.5 * (wSpeed * 0.6 / (T / 1000)) * t * t;
          let rel = relEnd + D * (1 - ease(s));
          // Ball rides the track, drops across the deflectors, rattles, then settles.
          if (s < 0.55) ballR = 0.84;
          else if (s < 0.75) { const k = (s - 0.55) / 0.2; ballR = 0.84 - (0.84 - 0.6) * k * k + Math.abs(Math.sin(k * Math.PI * 3)) * 0.03 * (1 - k); }
          else { const k = (s - 0.75) / 0.25; ballR = 0.56 + Math.abs(Math.sin(k * Math.PI * 4)) * 0.04 * (1 - k); rel += wob * Math.sin(k * Math.PI * 2.5) * Math.pow(1 - k, 2) * 0.3; }
          ballRel = rel;
          drawWheel();
          if (s > 0.55 && ticked < 6 && s > 0.55 + ticked * 0.05) { ticked++; ctx.sfx('tick'); }
          if (s < 1) requestAnimationFrame(step); else { ballRel = relEnd; ballR = 0.56; ctx.sfx('stop'); res(); }
        };
        requestAnimationFrame(step);
      });
    }

    // ---------- spin ----------
    async function spin() {
      if (spinning || !alive) return;
      const list = Object.values(bets);
      if (!list.length) { ctx.toast('Place a bet first.'); return; }
      spinning = true; result = null; winIdx = -1; paint();
      msg.className = 'dealer-msg rl-msg'; msg.textContent = 'No more bets.';
      const resEl = q('.rl-res'); resEl.className = 'rl-res'; resEl.textContent = '-';
      const n = seq[ctx.rint(N)];
      await animateSpin(n);
      if (!alive) return;
      const staked = total();
      let paid = 0; const winners = [];
      for (const b of list) { const p = payout(b, n); if (p) { paid += p; winners.push(b); } }
      paid = r2(paid);
      const net = r2(paid - staked);
      const col = colorOf(n);
      resEl.textContent = lab(n); resEl.className = 'rl-res ' + col; void resEl.offsetWidth; resEl.classList.add('pop');
      hist.unshift(n); if (hist.length > 15) hist.pop();
      q('.rl-hist').innerHTML = hist.map((h) => `<span class="${colorOf(h)}">${lab(h)}</span>`).join('');
      // Show winners and sweep losers before paying.
      qa('.rl-chip').forEach((c) => { if (winners.some((w) => w.key === c.dataset.k)) c.classList.add('won'); else c.classList.add('gone'); });
      const desc = n === 0 || n === DZ ? 'green' : `${col === 'r' ? 'red' : 'black'}, ${n % 2 ? 'odd' : 'even'}, ${n <= 18 ? 'low' : 'high'}`;
      msg.className = 'dealer-msg rl-msg ' + (net > 0 ? 'win' : net < 0 ? 'lose' : '');
      msg.innerHTML = `${lab(n)} ${desc}. ${winners.length ? 'Winners: ' + winners.map((w) => `${NAMES[w.type]} pays ${money(r2(w.amt * PAYS[w.type]))}`).slice(0, 4).join(', ') + (winners.length > 4 ? '...' : '') : 'The house takes it.'}<small>Bet ${money(staked)} \u00b7 back ${money(paid)} \u00b7 net ${money(net, { sign: net > 0 })}</small>`;
      await ctx.wait(ctx.reduced ? 200 : 1100);
      if (!alive) return;
      if (paid) { ctx.pay(paid); ctx.sfx('win'); ctx.fx.coins(Math.min(30, 6 + winners.length * 4), q('.rl-board')); }
      else ctx.sfx('lose');
      last = list.map((b) => ({ ...b }));
      bets = {}; result = n; spinning = false; paint();
      if (paid - staked >= 25 * staked && paid > 0) await ctx.fx.bigWin(r2(paid - staked), lab(n) + ' hits');
      ctx.settle();
    }
    q('.rl-spin').addEventListener('click', spin);

    buildBoard(); buildSpecials(); paint();
    setup(); requestAnimationFrame(idle);
    let lastVert = vert;
    const onResize = () => { const nv = (root.clientWidth || 800) < 600; if (nv !== lastVert) { lastVert = nv; buildBoard(); } const s = q('.rl-wheelbox').clientWidth; if (s && s !== size) setup(); };
    window.addEventListener('resize', onResize);

    return {
      busy() { return spinning; },
      leave() { if (spinning) return 0; const t = total(); bets = {}; paint(); return t; },
      destroy() { alive = false; window.removeEventListener('resize', onResize); },
      _test: { RL, get bets() { return bets; } }
    };
  }
})();
