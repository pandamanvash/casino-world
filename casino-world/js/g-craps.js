// Casino World: Craps. Uses the pure engine in js/lib/craps-engine.js (global Craps) for every payout.
(function () {
  'use strict';
  if (typeof CW === 'undefined') return;

  // ---------- engine loader ----------
  let engineP = null;
  function loadEngine() {
    if (typeof Craps !== 'undefined') return Promise.resolve();
    if (engineP) return engineP;
    engineP = new Promise((res, rej) => {
      let s = document.querySelector('script[data-cr-engine]');
      if (!s) { s = document.createElement('script'); s.src = 'js/lib/craps-engine.js'; s.dataset.crEngine = '1'; document.head.appendChild(s); }
      s.addEventListener('load', () => res());
      s.addEventListener('error', () => { engineP = null; rej(new Error('craps engine failed to load')); });
    });
    return engineP;
  }
  loadEngine().catch(() => {});

  const NUMS = [4, 5, 6, 8, 9, 10];
  const NLAB = { 4: '4', 5: '5', 6: 'SIX', 8: '8', 9: 'NINE', 10: '10' };
  const PPAY = { 4: '9:5', 5: '7:5', 6: '7:6', 8: '7:6', 9: '7:5', 10: '9:5' };
  const OPTS = { odds: '345', field12: 3 };
  // Same center layout as the Craps Trainer: hard ways, one-roll bets, 17 hop bets and Lucky Roller.
  const HARDS = [['hard6', 'Hard 6', '9:1', [3, 3]], ['hard10', 'Hard 10', '7:1', [5, 5]], ['hard8', 'Hard 8', '9:1', [4, 4]], ['hard4', 'Hard 4', '7:1', [2, 2]]];
  const ONEROLL = [['two', 'Aces', '30:1', [1, 1]], ['twelve', 'Twelve', '30:1', [6, 6]], ['three', 'Ace-deuce', '15:1', [1, 2]], ['yo', 'Yo 11', '15:1', [5, 6]]];
  const HOPS = [[1, 3], [1, 4], [2, 3], [1, 5], [2, 4], [1, 6], [2, 5], [3, 4], [2, 6], [3, 5], [3, 6], [4, 5], [4, 6], [2, 2], [3, 3], [4, 4], [5, 5]];
  const LUCKY = [['lrlow', 'Low', '2 \u00b7 3 \u00b7 4 \u00b7 5 \u00b7 6', '34:1', [2, 3, 4, 5, 6]], ['lrhigh', 'High', '8 \u00b7 9 \u00b7 10 \u00b7 11 \u00b7 12', '34:1', [8, 9, 10, 11, 12]], ['lrall', 'All', '2\u20136 and 8\u201312', '175:1', [2, 3, 4, 5, 6, 8, 9, 10, 11, 12]]];
  const TRK = [2, 3, 4, 5, 6, 8, 9, 10, 11, 12];
  const isProp = (k) => /^(hard|any7|anycraps|two|three|yo|twelve|hop|lr)/.test(k);
  const isLucky = (k) => /^lr/.test(k);
  const PIPS = { 1: [4], 2: [0, 8], 3: [0, 4, 8], 4: [0, 2, 6, 8], 5: [0, 2, 4, 6, 8], 6: [0, 2, 3, 5, 6, 8] };
  const FINAL = { 1: [0, 0], 6: [0, 180], 3: [0, -90], 4: [0, 90], 2: [-90, 0], 5: [90, 0] };
  function dieSvg(v) {
    return `<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="1" y="1" width="22" height="22" rx="5" fill="#c81f2e"/>${PIPS[v].map((i) => `<circle cx="${6 + (i % 3) * 6}" cy="${6 + Math.floor(i / 3) * 6}" r="2.1" fill="#fff"/>`).join('')}</svg>`;
  }

  const CSS = `
.g-craps .cr-wrap{display:grid;gap:12px;max-width:860px;margin:0 auto;min-width:0}
.g-craps .cr-felt{display:grid;gap:8px;padding-bottom:26px}
.g-craps .cr-tray{position:relative;height:150px;border-radius:14px;background:radial-gradient(ellipse at 60% 40%,rgba(255,255,255,.08),rgba(0,0,0,.18));border:2px solid rgba(255,246,222,.25);overflow:hidden}
.g-craps .cr-wall{position:absolute;left:0;top:0;bottom:0;width:16px;background:repeating-linear-gradient(180deg,#1a1a1a 0 6px,#3a3a3a 6px 12px);box-shadow:inset -3px 0 6px rgba(0,0,0,.6)}
.g-craps .cr-tray .cr-ins{position:absolute;right:10px;bottom:6px;font-family:var(--f-display);color:rgba(255,246,222,.28);letter-spacing:.14em;font-size:.8rem;text-transform:uppercase}
.g-craps .cr-dice{position:absolute;inset:0;pointer-events:none}
.g-craps .cr-die{position:absolute;left:0;top:0;width:34px;height:34px;margin:-17px 0 0 -17px}
.g-craps .cr-shadow{position:absolute;inset:8%;border-radius:22%;background:rgba(0,0,0,.55);filter:blur(3px)}
.g-craps .cr-cube{position:absolute;inset:0;transform-style:preserve-3d}
.g-craps .cr-face{position:absolute;inset:0;border-radius:16%;background:radial-gradient(circle at 30% 25%,#ec4352 0%,#c81f2e 55%,#8e121d 100%);box-shadow:inset 0 0 0 1px rgba(255,255,255,.14),inset 0 0 6px rgba(0,0,0,.35);display:grid;grid-template:repeat(3,1fr)/repeat(3,1fr);padding:12%;backface-visibility:hidden;-webkit-backface-visibility:hidden}
.g-craps .cr-face i{width:62%;aspect-ratio:1;border-radius:50%;place-self:center;background:radial-gradient(circle at 40% 35%,#fff 0 45%,#d8d2c6 100%);visibility:hidden}
.g-craps .cr-face i.on{visibility:visible}
.g-craps .f1{transform:translateZ(17px)} .g-craps .f6{transform:rotateY(180deg) translateZ(17px)}
.g-craps .f3{transform:rotateY(90deg) translateZ(17px)} .g-craps .f4{transform:rotateY(-90deg) translateZ(17px)}
.g-craps .f2{transform:rotateX(90deg) translateZ(17px)} .g-craps .f5{transform:rotateX(-90deg) translateZ(17px)}
.g-craps .cr-call{position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);text-align:center;pointer-events:none;display:grid;gap:4px;background:rgba(8,16,36,.8);border:1px solid rgba(227,189,98,.45);border-radius:14px;padding:8px 18px 10px;opacity:0;max-width:90%}
.g-craps .cr-call b{font-family:var(--f-display);font-weight:400;font-size:clamp(26px,6vw,46px);line-height:1;color:var(--ivory);text-shadow:0 0 18px rgba(227,189,98,.6)}
.g-craps .cr-call small{font-size:.78rem;color:var(--ivory)}
.g-craps .cr-call.win b{color:#d6ffe7;text-shadow:0 0 18px rgba(99,209,150,.75)}
.g-craps .cr-call.lose b{color:#ffe0da;text-shadow:0 0 18px rgba(240,117,99,.8)}
.g-craps .cr-call.show{animation:crIn .3s cubic-bezier(.2,.9,.3,1.3) both,crOut .5s ease-in 2.4s forwards}
@keyframes crOut{to{opacity:0;transform:translate(-50%,-70%)}}
@keyframes crIn{from{opacity:0;transform:translate(-50%,-50%) scale(.7)}to{opacity:1;transform:translate(-50%,-50%) scale(1)}}
.g-craps button.cr-a{font:inherit;color:rgba(255,246,222,.92);background:transparent;border:2px solid rgba(255,246,222,.6);border-radius:8px;position:relative;cursor:pointer;min-width:0;padding:6px 4px;display:grid;place-items:center;align-content:center;gap:2px;text-transform:uppercase;letter-spacing:.08em;font-size:.72rem;user-select:none;-webkit-user-select:none;transition:background .15s,box-shadow .2s}
.g-craps button.cr-a:hover{background:rgba(255,255,255,.07)}
.g-craps button.cr-a small{font-family:var(--f-mono);letter-spacing:0;text-transform:none;font-size:.66rem;color:rgba(255,246,222,.7)}
.g-craps .cr-a>.cr-lab{display:grid;justify-items:center;gap:1px;line-height:1.15}
.g-craps .cr-a small{display:block}
.g-craps .cr-a.cr-pass .cr-stk,.g-craps .cr-a.cr-come .cr-stk,.g-craps .cr-a.cr-field .cr-stk,.g-craps .cr-a.cr-dp .cr-stk{justify-items:end;padding-right:16%}
.g-craps .cr-a .cr-stk{position:absolute;inset:0;display:grid;place-items:center;pointer-events:none}
.g-craps .cr-a.has>.cr-lab{opacity:.35}
.g-craps .cr-a.win{box-shadow:0 0 0 3px #67d69a,0 0 18px rgba(103,214,154,.6)}
.g-craps .cr-a.lose{box-shadow:0 0 0 3px #e0614f}
.g-craps .cr-nums{display:grid;grid-template-columns:repeat(6,minmax(0,1fr));gap:4px}
.g-craps .cr-num{display:grid;grid-template-rows:26px 76px 26px;gap:3px;min-width:0}
.g-craps .cr-sub{border-width:1px!important;border-style:dashed!important;font-size:.6rem!important;padding:0 2px!important;white-space:nowrap;overflow:hidden}
.g-craps .cr-sub .cr-stk{position:static!important;display:flex!important;gap:2px;align-items:center;justify-content:center}
.g-craps .cr-sub.has .cr-lab{display:none}
.g-craps .cr-place .cr-nlab{font-family:var(--f-display);font-size:1.45rem;letter-spacing:.02em;line-height:1;color:var(--ivory)}
.g-craps .cr-place.point{background:rgba(255,255,255,.1)}
.g-craps .cr-puck{position:absolute;top:-8px;right:-6px;width:28px;height:28px;border-radius:50%;display:none;place-items:center;font:700 9px var(--f-body);letter-spacing:.04em;z-index:2;box-shadow:0 3px 6px rgba(0,0,0,.6)}
.g-craps .cr-puck.on{display:grid;background:#f6f1e4;color:#111;border:3px solid #111}
.g-craps .cr-puck.off{display:grid;background:#111;color:#f6f1e4;border:3px solid #f6f1e4;position:static}
.g-craps .cr-mc{font-family:var(--f-mono);font-size:.62rem;color:#fff;background:rgba(0,0,0,.6);padding:0 3px;border-radius:3px}
.g-craps .cr-chip{display:inline-grid;place-items:center;width:18px;height:18px;border-radius:50%;background:radial-gradient(circle,var(--cc) 52%,transparent 53%),repeating-conic-gradient(var(--cc) 0 30deg,#fff 30deg 45deg);flex:none}
.g-craps .cr-row2{display:grid;grid-template-columns:2fr 1fr;gap:6px}
.g-craps .cr-row2 .cr-a,.g-craps .cr-pass{min-height:62px}
.g-craps .cr-come .cr-lab{font-family:var(--f-display);font-size:1.6rem;color:#e0614f;letter-spacing:.06em}
.g-craps .cr-field{min-height:64px}
.g-craps .cr-field .cr-lab{display:grid;gap:2px}
.g-craps .cr-field .cr-fn{font-family:var(--f-display);font-size:1.15rem;letter-spacing:.04em;color:#f3d37a;text-transform:none}
.g-craps .cr-field .cr-fn em{font-style:normal;display:inline-grid;place-items:center;width:26px;height:26px;border:1.5px solid #f3d37a;border-radius:50%}
.g-craps .cr-row3{display:grid;grid-template-columns:1fr 1fr 2fr 1fr;gap:6px}
.g-craps .cr-row3 .cr-a{min-height:56px}
.g-craps .cr-big{color:#e0614f!important}
.g-craps .cr-big .cr-lab b{font-family:var(--f-display);font-size:1.3rem;font-weight:400}
.g-craps .cr-row4{display:grid;grid-template-columns:3fr 1fr;gap:6px}
.g-craps .cr-pass .cr-lab{font-family:var(--f-display);font-size:1.5rem;letter-spacing:.12em;color:var(--ivory)}
.g-craps .cr-odds{border-style:dashed!important}
.g-craps .cr-center{display:grid;grid-template-columns:minmax(0,2fr) minmax(0,3fr);gap:6px}
.g-craps .cr-sec{display:grid;gap:4px;padding:6px;border-radius:10px;background:rgba(0,0,0,.18);border:1px solid rgba(227,189,98,.45);align-content:start;min-width:0}
.g-craps .cr-sec>h5{margin:0;text-align:center;font:600 .6rem var(--f-body);letter-spacing:.16em;text-transform:uppercase;color:#f3d37a}
.g-craps .cr-sec .cr-a{min-height:54px;font-size:.6rem;letter-spacing:.04em;border-width:1px}
.g-craps .cr-sec svg{width:15px;height:15px}
.g-craps .cr-g2{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:4px}
.g-craps .cr-g2 .cr-wide{grid-column:1/-1;min-height:40px!important}
.g-craps .cr-wide .cr-lab{color:#e0614f;font-family:var(--f-display);font-size:.95rem;letter-spacing:.08em}
.g-craps .cr-lower{display:grid;grid-template-columns:minmax(0,2fr) minmax(0,1fr);gap:6px}
.g-craps .cr-hops{display:grid;grid-template-columns:repeat(9,minmax(0,1fr));gap:3px}
.g-craps .cr-hops .cr-a{min-height:50px;padding:4px 1px}
.g-craps .cr-hops svg{width:13px;height:13px}
.g-craps .cr-lucky{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:4px}
.g-craps .cr-lucky .cr-a{min-height:74px}
.g-craps .cr-lucky .cr-lt{font-family:var(--f-display);font-size:1.05rem;color:#f3d37a;text-transform:none;letter-spacing:.04em}
.g-craps .cr-lucky .cr-ln{font-size:.5rem;letter-spacing:0;text-transform:none;color:rgba(255,246,222,.75)}
.g-craps .cr-trk{display:flex;flex-wrap:wrap;gap:3px;justify-content:center}
.g-craps .cr-trk span{display:inline-grid;place-items:center;width:21px;height:21px;border-radius:50%;font:600 .62rem var(--f-mono);border:1px solid rgba(255,246,222,.35);color:rgba(255,246,222,.55)}
.g-craps .cr-trk span.hit{background:#f3d37a;border-color:#f3d37a;color:#111}
.g-craps .cr-trkl{text-align:center;font-size:.52rem;letter-spacing:.12em;text-transform:uppercase;color:rgba(255,246,222,.55)}
.g-craps .cr-dd{display:flex;gap:2px;justify-content:center}
.g-craps .cr-pt{color:#f3d37a;font-family:var(--f-display);text-transform:none;letter-spacing:0;font-size:.9rem}
.g-craps .cr-msg{min-height:2.8em}
.g-craps .cr-msg small{display:block;font-weight:400;font-size:.82rem;color:rgba(255,246,222,.75)}
.g-craps .cr-ctl{display:grid;gap:10px}
.g-craps .cr-hint{text-align:center;color:var(--muted);font-size:.82rem;margin:0}
.g-craps .cr-roll{min-width:150px;font-size:1.05rem}
.g-craps .cr-td[aria-pressed=true]{border-color:#e0614f;color:#ffb4a8}
.g-craps .cr-hist{display:flex;flex-wrap:wrap;gap:4px;justify-content:center;font-family:var(--f-mono);font-size:.78rem;min-height:24px}
.g-craps .cr-hist span{display:inline-grid;place-items:center;min-width:24px;height:24px;border-radius:50%;background:#2b2233;border:1px solid rgba(255,255,255,.15);color:var(--ivory)}
.g-craps .cr-hist span.s{background:#7a2620;border-color:#e0614f}
.g-craps .cr-hist span.p{background:#6b5216;border-color:var(--gold)}
.g-craps .cr-float{position:absolute;z-index:5;pointer-events:none;font:600 .85rem var(--f-mono);color:#a6f2c4;text-shadow:0 1px 3px #000;transform:translate(-50%,-50%)}
.g-craps .cr-float.l{color:#ffb4a8}
@media (max-width:720px){.g-craps .cr-lower{grid-template-columns:1fr}.g-craps .cr-hops{grid-template-columns:repeat(6,minmax(0,1fr))}}
@media (max-width:600px){.g-craps .cr-center{grid-template-columns:1fr}.g-craps .cr-sec .cr-a{font-size:.54rem}.g-craps .cr-place .cr-nlab{font-size:1.1rem}.g-craps .cr-pass .cr-lab{font-size:1.15rem}.g-craps .cr-come .cr-lab{font-size:1.2rem}.g-craps .cr-num{grid-template-rows:24px 70px 24px}.g-craps button.cr-a{font-size:.62rem;letter-spacing:.04em}}
`;
  function injectCSS() {
    if (document.getElementById('st-craps')) return;
    const s = document.createElement('style'); s.id = 'st-craps'; s.textContent = CSS; document.head.appendChild(s);
  }

  const RULES = `
<p>Make a bet, then press <b>Roll</b>. The first roll of a hand is the <b>come-out</b>. A 7 or 11 wins the pass line, 2, 3 or 12 is craps. Any other number becomes the <b>point</b> (the puck turns ON). The shooter rolls until the point repeats (pass wins) or a 7 shows (seven out).</p>
<h4>Bets</h4>
<table class="paytable"><tr><th>Bet</th><th>Pays</th></tr>
<tr><td>Pass / Come</td><td>1:1</td></tr>
<tr><td>Don't pass / Don't come (12 pushes)</td><td>1:1</td></tr>
<tr><td>Odds behind pass/come on 4,10 / 5,9 / 6,8</td><td>2:1 / 3:2 / 6:5</td></tr>
<tr><td>Lay odds on don't on 4,10 / 5,9 / 6,8</td><td>1:2 / 2:3 / 5:6</td></tr>
<tr><td>Place 4 or 10 / 5 or 9 / 6 or 8</td><td>9:5 / 7:5 / 7:6</td></tr>
<tr><td>Field (3,4,9,10,11)</td><td>1:1</td></tr>
<tr><td>Field 2 / 12</td><td>2:1 / 3:1</td></tr>
<tr><td>Big 6 / Big 8</td><td>1:1</td></tr>
<tr><td>Hard 6 or 8 / Hard 4 or 10</td><td>9:1 / 7:1</td></tr>
<tr><td>Any 7 (one roll)</td><td>4:1</td></tr>
<tr><td>Any craps (one roll)</td><td>7:1</td></tr>
<tr><td>Ace-deuce 3 / Yo 11 (one roll)</td><td>15:1</td></tr>
<tr><td>Aces 2 / Twelve (one roll)</td><td>30:1</td></tr>
<tr><td>Hop bet, easy pair like 2-4 (one roll)</td><td>15:1</td></tr>
<tr><td>Hop bet, hard pair like 3-3 (one roll)</td><td>30:1</td></tr>
<tr><td>Lucky Roller low (2-6) or high (8-12) before a 7</td><td>34:1</td></tr>
<tr><td>Lucky Roller all (2-6 and 8-12) before a 7</td><td>175:1</td></tr></table>
<h4>Hop bets and Lucky Roller</h4><p>A hop bet is a one-roll bet on an exact pair of dice; it comes down after each roll, win or lose. Lucky Roller bets go up only right after a 7 (or for a new shooter), before any number has rolled, and win if every number in the set rolls before the next 7. The tracker under them shows what has rolled since the last 7. Once a number rolls they are working and stay until they win or a 7 shows.</p>
<h4>Odds</h4><p>3-4-5x odds: up to 3x the flat bet on 4 and 10, 4x on 5 and 9, 5x on 6 and 8. Tap the pass line odds box, or tap a come bet that has moved to a number, to add odds. Odds pay true odds; the house rounds down to whole dollars, so bet odds in amounts that divide evenly (even on 5/9, fives on 6/8).</p>
<h4>Taking bets down</h4><p>Right-click or long-press a bet, or switch on <b>Take down</b> and tap, to remove one chip. Once a point is set the pass line and come bets on numbers are contract bets and stay until they win or lose, so you can only leave the table between hands. Place bets and hardways are off on the come-out roll. Line, field, place and Big 6/8 bets need at least the table minimum; hardways, one-roll, hop and Lucky Roller bets take $1.</p>`;

  CW.register({
    id: 'craps', name: 'Craps', section: 'tables',
    blurb: 'Pass line, 3-4-5x odds, place bets, field and the props. Roll the bones.',
    felt: '#173f8a', glyph: 'CR',
    stakes: [
      { id: '5', label: '$5 min \u00b7 $1,000 max', min: 5, max: 1000 },
      { id: '10', label: '$10 min \u00b7 $2,000 max', min: 10, max: 2000 },
      { id: '25', label: '$25 min \u00b7 $5,000 max', min: 25, max: 5000 }
    ],
    rules: RULES,
    mount
  });

  function mount(root, ctx) {
    injectCSS();
    const S = ctx.stake; const money = ctx.money; const r2 = CW.r2;
    let E = null; // engine
    let st = { point: null, bets: {}, hits: [] };
    let rolling = false, takeDown = false, alive = true;
    const hist = [];
    const q = (s) => root.querySelector(s);
    const qa = (s) => root.querySelectorAll(s);

    const A = (b, cls, inner, show = b, extra = '') => `<button type="button" class="cr-a ${cls}" data-b="${b}" data-show="${show}" ${extra}><span class="cr-lab">${inner}</span><span class="cr-stk"></span></button>`;
    root.innerHTML = `<div class="cr-wrap">
      <div class="felt cr-felt">
        <div class="cr-tray" aria-hidden="true"><div class="cr-wall"></div><div class="cr-ins">Craps \u00b7 3-4-5x odds</div><div class="cr-dice"></div><div class="cr-call"><b></b><small></small></div></div>
        <div class="cr-nums">${NUMS.map((n) => `<div class="cr-num" data-n="${n}">
          ${A('odds:dc' + n, 'cr-sub cr-dcs', "Don't", 'dc' + n, `aria-label="Don't come on ${n}, tap to lay odds"`)}
          <button type="button" class="cr-a cr-place" data-b="place${n}" data-show="place${n}" aria-label="Place ${n}, pays ${PPAY[n]}"><span class="cr-lab"><span class="cr-nlab">${NLAB[n]}</span><small>${PPAY[n]}</small></span><span class="cr-stk"></span><span class="cr-puck">ON</span></button>
          ${A('odds:come' + n, 'cr-sub cr-cs', 'Come', 'come' + n, `aria-label="Come bet on ${n}, tap to add odds"`)}
        </div>`).join('')}</div>
        <div class="cr-row2">${A('come', 'cr-come', 'Come')}${A('dc', 'cr-dcbar', `<span class="cr-puck off" style="margin:0 auto">OFF</span>Don't come<small>bar 12</small>`)}</div>
        ${A('field', 'cr-field', `<span class="cr-fn"><em>2</em> \u00b7 3 \u00b7 4 \u00b7 9 \u00b7 10 \u00b7 11 \u00b7 <em>12</em></span>Field<small>2 pays double \u00b7 12 pays triple</small>`)}
        <div class="cr-row3">${A('big6', 'cr-big', '<b>6</b>Big')}${A('big8', 'cr-big', '<b>8</b>Big')}${A('dp', 'cr-dp', "Don't pass bar<small>12 pushes</small>")}${A('odds:dp', 'cr-odds', 'Lay<small>odds</small>', 'odds:dp')}</div>
        <div class="cr-row4">${A('pass', 'cr-pass', 'Pass line')}${A('odds:pass', 'cr-odds', 'Odds<small>3-4-5x</small>', 'odds:pass')}</div>
        <div class="cr-center">
          <div class="cr-sec"><h5>Hard ways</h5><div class="cr-g2">${HARDS.map(([k, n, p, d]) => A(k, 'cr-prop', `<span class="cr-dd">${dieSvg(d[0]) + dieSvg(d[1])}</span>${n}<small>${p}</small>`, k, `aria-label="${n}, pays ${p}"`)).join('')}</div></div>
          <div class="cr-sec"><h5>One-roll bets</h5><div class="cr-g2">${A('any7', 'cr-prop cr-wide', 'Seven<small>4:1</small>', 'any7', 'aria-label="Any seven, one roll, pays 4:1"')}${ONEROLL.map(([k, n, p, d]) => A(k, 'cr-prop', `<span class="cr-dd">${dieSvg(d[0]) + dieSvg(d[1])}</span>${n}<small>${p}</small>`, k, `aria-label="${n}, one roll, pays ${p}"`)).join('')}${A('anycraps', 'cr-prop cr-wide', 'Any craps<small>7:1</small>', 'anycraps', 'aria-label="Any craps, one roll, pays 7:1"')}</div></div>
        </div>
        <div class="cr-lower">
          <div class="cr-sec"><h5>Hop bets \u00b7 one roll on an exact pair</h5><div class="cr-hops">${HOPS.map((h) => { const p = h[0] === h[1] ? '30:1' : '15:1'; return A('hop' + h[0] + h[1], 'cr-prop', `<span class="cr-dd">${dieSvg(h[0]) + dieSvg(h[1])}</span><small>${p}</small>`, 'hop' + h[0] + h[1], `aria-label="Hop ${h[0]}-${h[1]}, one roll, pays ${p}"`); }).join('')}</div></div>
          <div class="cr-sec"><h5>Lucky Roller \u00b7 all before a 7</h5><div class="cr-lucky">${LUCKY.map(([k, t, ns, p]) => A(k, 'cr-prop', `<span class="cr-lt">${t}</span><span class="cr-ln">${ns}</span><small>${p}</small>`, k, `aria-label="Lucky Roller ${t}: ${ns} all before a 7, pays ${p}"`)).join('')}</div>
            <div class="cr-trk">${TRK.map((n) => `<span data-trk="${n}">${n}</span>`).join('')}</div><div class="cr-trkl">Rolled since the last 7</div></div>
        </div>
        <div class="dealer-msg cr-msg" aria-live="polite">Setting up the table...</div>
      </div>
      <div class="cr-ctl">
        <div class="cr-rack"></div>
        <div class="btn-row">
          <button type="button" class="btn primary cr-roll">Roll</button>
          <button type="button" class="btn cr-td" aria-pressed="false">Take down</button>
          <button type="button" class="btn cr-clear">Clear bets</button>
        </div>
        <p class="cr-hint"></p>
        <div class="cr-hist" aria-label="Last rolls"></div>
      </div>
    </div>`;

    const denoms = ctx.Chips.denomsFor(S.min);
    const rack = ctx.Chips.rack(q('.cr-rack'), denoms);
    if (denoms.includes(S.min)) rack.set(S.min);
    const msg = q('.cr-msg'), hint = q('.cr-hint'), rollBtn = q('.cr-roll'), tdBtn = q('.cr-td');

    // ---------- dice ----------
    const tray = q('.cr-tray');
    const dice = [0, 1].map((i) => {
      const d = document.createElement('div'); d.className = 'cr-die';
      d.innerHTML = `<div class="cr-shadow"></div><div class="cr-cube">${[1, 2, 3, 4, 5, 6].map((v) => `<div class="cr-face f${v}">${Array.from({ length: 9 }, (_, j) => `<i class="${PIPS[v].includes(j) ? 'on' : ''}"></i>`).join('')}</div>`).join('')}</div>`;
      q('.cr-dice').appendChild(d);
      const v = 1 + ctx.rint(6);
      return { el: d, cube: d.querySelector('.cr-cube'), sh: d.querySelector('.cr-shadow'), x: 0, y: 0, z: 0, rx: FINAL[v][0], ry: FINAL[v][1], rz: ctx.rint(360) };
    });
    function homeDice() {
      const W = tray.clientWidth || 300;
      dice.forEach((d, i) => { d.x = W - 40 - i * 42; d.y = 40 + i * 14; d.z = 0; draw(d); });
    }
    function draw(d) {
      const s = 1 + d.z / 160;
      d.el.style.transform = `translate(${d.x}px,${d.y}px)`;
      d.cube.style.transform = `perspective(420px) scale(${s}) rotateZ(${d.rz}deg) rotateX(${d.rx}deg) rotateY(${d.ry}deg)`;
      d.sh.style.transform = `translate(${d.z * 0.4}px,${d.z * 0.65}px) scale(${1 + d.z / 300})`;
      d.sh.style.opacity = Math.max(0.15, 0.6 - d.z / 200);
    }
    homeDice();
    const loop = (dur, fn) => new Promise((res) => {
      const t0 = performance.now();
      const tick = (now) => { if (!alive) return res(); const p = Math.min(1, (now - t0) / dur); fn(p); if (p < 1) requestAnimationFrame(tick); else res(); };
      requestAnimationFrame(tick);
    });
    async function throwDice(v1, v2) {
      const W = tray.clientWidth || 300, H = tray.clientHeight || 150, vals = [v1, v2];
      const ends = dice.map((d, i) => ({ x: W * (0.22 + ctx.rng() * 0.3) + i * 44, y: 34 + ctx.rng() * (H - 68), rz: ctx.rint(360) }));
      if (Math.abs(ends[0].y - ends[1].y) < 38 && Math.abs(ends[0].x - ends[1].x) < 38) ends[1].x = ends[0].x + 44;
      if (ctx.reduced) {
        dice.forEach((d, i) => { const f = FINAL[vals[i]]; Object.assign(d, { x: ends[i].x, y: ends[i].y, z: 0, rx: f[0], ry: f[1], rz: ends[i].rz }); draw(d); });
        return;
      }
      ctx.sfx('dice');
      const st0 = dice.map((d) => ({ x: W - 20, y: H * (0.3 + ctx.rng() * 0.4) }));
      const spin = dice.map(() => ({ sx: (ctx.rng() < 0.5 ? -1 : 1) * (720 + ctx.rint(540)), sy: (ctx.rng() < 0.5 ? -1 : 1) * (540 + ctx.rint(540)), sz: (ctx.rng() < 0.5 ? -1 : 1) * (180 + ctx.rint(300)) }));
      const wallT = 0.5, wx = 26;
      await loop(CW.turbo ? 700 : 1500, (p) => {
        dice.forEach((d, i) => {
          const f = FINAL[vals[i]], e = ends[i], s0 = st0[i];
          let x, y;
          if (p < wallT) { const k = p / wallT; x = s0.x + (wx + i * 6 - s0.x) * k; y = s0.y + (e.y - s0.y) * k * 0.6; }
          else { const k = (p - wallT) / (1 - wallT), ek = 1 - Math.pow(1 - k, 3); x = wx + i * 6 + (e.x - wx - i * 6) * ek; y = s0.y + (e.y - s0.y) * (0.6 + 0.4 * ek); }
          const z = 60 * Math.abs(Math.sin(Math.PI * 3.5 * p)) * Math.pow(1 - p, 1.6) + (p < 0.08 ? 40 * (1 - p / 0.08) : 0);
          const left = Math.pow(1 - p, 2);
          Object.assign(d, { x, y, z, rx: f[0] + spin[i].sx * left, ry: f[1] + spin[i].sy * left, rz: e.rz + spin[i].sz * left });
          draw(d);
        });
        if (Math.abs(p - wallT) < 0.02) ctx.sfx('tick');
      });
    }
    function callout(c, tone) {
      const el = q('.cr-call');
      el.querySelector('b').textContent = c.big; el.querySelector('small').textContent = c.line;
      el.className = 'cr-call ' + (tone || '');
      void el.offsetWidth; el.classList.add('show');
    }
    function hideCall() { q('.cr-call').className = 'cr-call'; }

    // ---------- bets ----------
    const minFor = (k) => (isProp(k) ? 1 : S.min);
    const chipCol = (a) => { const ds = Object.keys(ctx.Chips.COLORS).map(Number).sort((x, y) => y - x); return ctx.Chips.COLORS[ds.find((d) => d <= a + 1e-9) || 1]; };
    const short = (a) => (a >= 10000 ? '$' + Math.round(a / 1000) + 'K' : money(a));
    function render() {
      const on = st.point != null;
      qa('[data-show]').forEach((el) => {
        const k = el.dataset.show; let html = '', has = false;
        if (k.startsWith('odds:')) {
          const b = st.bets[k.slice(5)], a = b ? b.odds || 0 : 0;
          if (a) { html = ctx.Chips.stackHTML(a); has = true; }
        } else if (/^(come|dc)\d/.test(k)) {
          const b = st.bets[k];
          if (b) { has = true; html = `<span class="cr-chip" style="--cc:${chipCol(b.amt)}"></span><span class="cr-mc">${short(b.amt)}${b.odds ? '+' + short(b.odds) : ''}</span>`; }
        } else {
          const b = st.bets[k];
          if (b && b.amt) { html = ctx.Chips.stackHTML(b.amt); has = true; }
        }
        const s = el.querySelector('.cr-stk'); if (s.innerHTML !== html) s.innerHTML = html;
        el.classList.toggle('has', has);
      });
      qa('.cr-place').forEach((el) => {
        const n = +el.dataset.b.slice(5);
        el.classList.toggle('point', st.point === n);
        el.querySelector('.cr-puck').classList.toggle('on', st.point === n);
      });
      const hits = st.hits || [];
      qa('[data-trk]').forEach((el) => el.classList.toggle('hit', hits.includes(+el.dataset.trk)));
      root.dataset.felt = r2(Object.values(st.bets).reduce((a, b) => a + b.amt + (b.odds || 0), 0));
      q('.cr-dcbar .cr-puck').style.visibility = on ? 'hidden' : 'visible';
      rollBtn.disabled = rolling || !E;
      q('.cr-clear').disabled = rolling || !removableTotal();
      hint.textContent = !E ? '' : rolling ? 'Dice are out.' : contract()
        ? `Point is ${on ? st.point : 'off'}: contract${Object.keys(st.bets).some(luckyLocked) ? ' and Lucky Roller' : ''} bets are working, so you can leave once they resolve.`
        : on ? `The point is ${st.point}. Come bets, odds, place bets and props are open.` : 'Come-out roll. Bet the pass line or don\'t pass, then roll.';
    }
    const luckyLocked = (k) => isLucky(k) && (st.hits || []).length > 0;
    const contract = () => (st.point != null && !!st.bets.pass) || Object.keys(st.bets).some((k) => /^come\d/.test(k) || luckyLocked(k));
    function removable(k) { return !(k === 'pass' && st.point != null) && !/^come\d/.test(k) && !luckyLocked(k); }
    function removableTotal() {
      let t = 0;
      for (const k in st.bets) { const b = st.bets[k]; t += (b.odds || 0) + (removable(k) ? b.amt : 0); }
      return r2(t);
    }
    // Pulls every bet that may come down off the felt. Returns the dollars.
    function pullRemovable() {
      let t = 0;
      for (const k of Object.keys(st.bets)) {
        const b = st.bets[k];
        t += b.odds || 0; b.odds = 0;
        if (removable(k)) { t += b.amt; delete st.bets[k]; }
      }
      return r2(t);
    }

    function addBet(bk, el) {
      if (rolling || !E) return;
      const why = E.canPlace(bk, st, OPTS);
      if (why) { ctx.toast(why); return; }
      let v = rack.value;
      if (bk.startsWith('odds:')) {
        const b = st.bets[bk.slice(5)];
        const max = E.maxOdds(bk, st, OPTS), cur = b.odds || 0;
        v = Math.min(v, r2(max - cur));
        if (v <= 0) { ctx.toast(`Odds are at the 3-4-5x limit (${money(max)}).`); return; }
        if (!ctx.bet(v)) return;
        b.odds = r2(cur + v);
      } else {
        const b = st.bets[bk], cur = b ? b.amt : 0;
        if (!cur && v < minFor(bk)) v = minFor(bk);
        if (cur + v > S.max) v = r2(S.max - cur);
        if (v <= 0) { ctx.toast('Table max is ' + money(S.max) + ' per bet.'); return; }
        if (!ctx.bet(v)) return;
        st.bets[bk] = { amt: r2(cur + v), odds: b ? b.odds || 0 : 0 };
      }
      ctx.sfx('chip'); render();
      const c = el.querySelector('.cr-stk')?.lastElementChild;
      if (c && !ctx.reduced) c.animate([{ transform: 'translateY(-14px)', opacity: 0.3 }, { transform: 'none', opacity: 1 }], { duration: 180 });
    }
    function removeBet(bk) {
      if (rolling || !E) return;
      const v = rack.value;
      if (bk.startsWith('odds:')) {
        const b = st.bets[bk.slice(5)];
        if (!b || !b.odds) return;
        const take = Math.min(v, b.odds); b.odds = r2(b.odds - take); ctx.pay(take);
      } else {
        const b = st.bets[bk]; if (!b) return;
        const why = E.canRemove(bk, st);
        if (why || !removable(bk)) { ctx.toast(why || 'That bet is working until it resolves.'); return; }
        let left = r2(b.amt - v); if (left < minFor(bk)) left = 0;
        let back = r2(b.amt - left);
        if (!left) { back = r2(back + (b.odds || 0)); delete st.bets[bk]; } else b.amt = left;
        ctx.pay(back);
      }
      ctx.sfx('chip'); render();
    }

    const felt = q('.cr-felt');
    felt.addEventListener('click', (e) => {
      const el = e.target.closest('[data-b]'); if (!el) return;
      let bk = el.dataset.b;
      // A sub strip with no come bet on it does nothing; with one, it is the odds target.
      if (/^odds:(come|dc)\d/.test(bk) && !st.bets[bk.slice(5)]) { ctx.toast(bk.includes('dc') ? "Don't come bets move here after a don't come roll." : 'Come bets move here when the come roll is a number.'); return; }
      if (takeDown) removeBet(bk); else addBet(bk, el);
    });
    felt.addEventListener('contextmenu', (e) => { const el = e.target.closest('[data-b]'); if (!el) return; e.preventDefault(); removeBet(el.dataset.b); });
    let lp = null;
    felt.addEventListener('touchstart', (e) => { const el = e.target.closest('[data-b]'); if (!el) return; lp = setTimeout(() => { lp = 'done'; removeBet(el.dataset.b); }, 550); }, { passive: true });
    felt.addEventListener('touchend', (e) => { if (lp === 'done') e.preventDefault(); clearTimeout(lp); lp = null; });
    felt.addEventListener('touchmove', () => { clearTimeout(lp); lp = null; }, { passive: true });
    tdBtn.addEventListener('click', () => { takeDown = !takeDown; tdBtn.setAttribute('aria-pressed', String(takeDown)); tdBtn.textContent = takeDown ? 'Take down: on' : 'Take down'; });
    q('.cr-clear').addEventListener('click', () => {
      if (rolling) return;
      const t = pullRemovable(); if (t) { ctx.pay(t); ctx.sfx('chip'); ctx.toast(money(t) + ' back to your bank.'); } render();
    });

    function floatAt(el, text, lose) {
      if (ctx.reduced || !el) return;
      const fr = felt.getBoundingClientRect(), r = el.getBoundingClientRect();
      const f = document.createElement('div'); f.className = 'cr-float' + (lose ? ' l' : '');
      f.textContent = text; f.style.left = (r.left - fr.left + r.width / 2) + 'px'; f.style.top = (r.top - fr.top + r.height / 2) + 'px';
      felt.appendChild(f);
      f.animate([{ opacity: 0, transform: 'translate(-50%,-30%)' }, { opacity: 1, transform: 'translate(-50%,-80%)', offset: 0.2 }, { opacity: 0, transform: 'translate(-50%,-180%)' }], { duration: 1500, easing: 'ease-out' }).onfinish = () => f.remove();
    }
    function elFor(ev) {
      if (ev.part === 'odds') { if (ev.key === 'pass' || ev.key === 'dp') return q(`[data-show="odds:${ev.key}"]`); }
      return q(`[data-show="${ev.key}"]`);
    }

    async function roll() {
      if (rolling || !E || !alive) return;
      if (!Object.keys(st.bets).length) { ctx.toast('Put a bet on the layout first (the pass line is the classic start).'); return; }
      rolling = true; hideCall(); render();
      qa('.cr-a.win,.cr-a.lose').forEach((el) => el.classList.remove('win', 'lose'));
      msg.className = 'dealer-msg cr-msg'; msg.textContent = 'Shooter is coming out' + (st.point != null ? ` (point ${st.point})` : '') + '...';
      const d1 = 1 + ctx.rint(6), d2 = 1 + ctx.rint(6);
      const staked = r2(Object.values(st.bets).reduce((a, b) => a + b.amt + (b.odds || 0), 0));
      await throwDice(d1, d2);
      if (!alive) return;
      const res = E.resolve(st, d1, d2, OPTS);
      let paid = 0, won = 0, lost = 0, biggest = 0;
      for (const ev of res.events) {
        if (ev.rack > 0) paid += ev.rack;
        const el = elFor(ev);
        if (ev.type === 'win') { won += ev.win; biggest = Math.max(biggest, ev.win / (ev.stake || 1)); el && el.classList.add('win'); floatAt(el, '+' + money(ev.win)); }
        else if (ev.type === 'lose') { lost += ev.stake; el && el.classList.add('lose'); floatAt(el, '-' + money(ev.stake), true); }
      }
      const moved = res.events.filter((ev) => ev.type === 'move');
      st = { point: res.point, bets: res.bets, hits: res.hits };
      if (paid) ctx.pay(r2(paid));
      const net = r2(won - lost);
      const tone = net > 0 ? 'win' : net < 0 ? 'lose' : '';
      callout(res.call, tone);
      hist.unshift({ t: res.total, s: res.total === 7 && res.call.big === 'Seven out', p: res.call.big === 'Winner' });
      q('.cr-hist').innerHTML = hist.slice(0, 15).map((h) => `<span class="${h.s ? 's' : h.p ? 'p' : ''}">${h.t}</span>`).join('');
      const parts = [];
      if (won) parts.push('won ' + money(won));
      if (lost) parts.push('lost ' + money(lost));
      if (moved.length) parts.push(moved.map((m) => (m.key === 'come' ? 'come' : "don't come") + ' moves to ' + E.num(m.to)).join(', '));
      msg.className = 'dealer-msg cr-msg ' + tone;
      msg.innerHTML = `${d1} + ${d2} = ${res.total}${res.hard && [4, 6, 8, 10].includes(res.total) ? ' (hard)' : ''}. ${res.call.line}<small>${parts.length ? parts.join(' \u00b7 ') + ' \u00b7 ' : ''}net this roll ${money(net, { sign: net > 0 })}</small>`;
      if (net > 0) { ctx.sfx('win'); ctx.fx.coins(Math.min(30, 6 + Math.round(net / Math.max(1, S.min))), q('.cr-tray')); }
      else if (net < 0) ctx.sfx('lose');
      rolling = false; render();
      if (won >= 25 * Math.max(staked, 1) || (biggest >= 25 && won >= 20 * S.min)) await ctx.fx.bigWin(won, res.call.big);
      ctx.settle();
    }
    rollBtn.addEventListener('click', roll);

    loadEngine().then(() => {
      if (!alive) return;
      E = Craps;
      msg.textContent = 'New shooter coming out. Place your line bets.';
      render();
    }).catch(() => { msg.textContent = 'The dice engine did not load. Leave and come back.'; });
    render();
    const onResize = () => { if (!rolling) homeDiceIfIdle(); };
    let thrown = false;
    function homeDiceIfIdle() { if (!thrown) homeDice(); }
    window.addEventListener('resize', onResize);
    rollBtn.addEventListener('click', () => { thrown = true; });

    return {
      busy() { return rolling || contract(); },
      leave() { if (rolling) return 0; const t = pullRemovable(); render(); return t; },
      destroy() { alive = false; window.removeEventListener('resize', onResize); }
    };
  }
})();
