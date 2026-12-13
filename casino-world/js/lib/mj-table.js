/* Mahjong table UI shared by the Mahjong Trainer and Casino World. Needs mj-engine.js (window.MJ).
   MJT.mount(root, opts) draws a four-seat table (you at the bottom, turn order runs to your right) and
   runs hands with MJ.playHand, using a human agent for seat 0 and MJ.AI for the rest.
   opts: { rules, gameOpts, wait(ms), sfx(name), hooks: { onTurn, onDiscard, onClaim, onClaimChoice, onCharleston, onNotice, onHandEnd(res, G) -> html|Promise, onEvent }, hintBefore() -> bool, index: bool } */
(function () {
  'use strict';
  const MJ = window.MJ;
  const NUMS = ['一', '二', '三', '四', '五', '六', '七', '八', '九'];
  const DOTC = ['#1d4fa0', '#1f7a48', '#c0262d'];
  const enc = (s) => 'data:image/svg+xml;utf8,' + encodeURIComponent(s);
  const faceCache = {};
  function dot(x, y, r, col) {
    return `<circle cx="${x}" cy="${y}" r="${r}" fill="${col}"/><circle cx="${x}" cy="${y}" r="${r * 0.62}" fill="#fbf6ea"/><circle cx="${x}" cy="${y}" r="${r * 0.36}" fill="${col}"/>`;
  }
  function stick(x, y, col, h = 17) {
    return `<rect x="${x - 3.2}" y="${y - h / 2}" width="6.4" height="${h}" rx="3" fill="${col}"/><rect x="${x - 3.2}" y="${y - 1}" width="6.4" height="2" fill="#fbf6ea" opacity=".75"/><rect x="${x - 1}" y="${y - h / 2 + 2}" width="2" height="${h - 4}" fill="#fff" opacity=".25"/>`;
  }
  const DOTS = {
    1: [[30, 40]], 2: [[30, 22], [30, 58]], 3: [[16, 17], [30, 40], [44, 63]], 4: [[18, 22], [42, 22], [18, 58], [42, 58]],
    5: [[17, 18], [43, 18], [30, 40], [17, 62], [43, 62]], 6: [[18, 16], [42, 16], [18, 40], [42, 40], [18, 64], [42, 64]],
    7: [[14, 12], [30, 22], [46, 32], [18, 50], [42, 50], [18, 67], [42, 67]], 8: [[18, 12], [42, 12], [18, 31], [42, 31], [18, 49], [42, 49], [18, 68], [42, 68]],
    9: [[14, 15], [30, 15], [46, 15], [14, 40], [30, 40], [46, 40], [14, 65], [30, 65], [46, 65]]
  };
  const BAMS = {
    2: [[30, 22], [30, 58]], 3: [[30, 22], [18, 58], [42, 58]], 4: [[18, 22], [42, 22], [18, 58], [42, 58]],
    5: [[16, 22], [44, 22], [30, 40], [16, 58], [44, 58]], 6: [[16, 22], [30, 22], [44, 22], [16, 58], [30, 58], [44, 58]],
    7: [[30, 14], [16, 40], [30, 40], [44, 40], [16, 66], [30, 66], [44, 66]], 8: [[12, 22], [24, 22], [36, 22], [48, 22], [12, 58], [24, 58], [36, 58], [48, 58]],
    9: [[16, 14], [30, 14], [44, 14], [16, 40], [30, 40], [44, 40], [16, 66], [30, 66], [44, 66]]
  };
  function face(t, red, rules, index) {
    const key = t + ':' + (red ? 1 : 0) + rules + (index ? 1 : 0);
    if (faceCache[key]) return faceCache[key];
    let b = '';
    const corner = (txt, col) => (index ? `<text x="3" y="12" font-family="Helvetica,Arial,sans-serif" font-weight="700" font-size="11" fill="${col}">${txt}</text>` : '');
    if (t === MJ.JOKER) {
      b = `<text x="30" y="30" text-anchor="middle" font-family="Georgia,serif" font-weight="700" font-size="17" fill="#c0262d">JO</text><text x="30" y="50" text-anchor="middle" font-family="Georgia,serif" font-weight="700" font-size="17" fill="#1d4fa0">KER</text><path d="M30 56 l3 6 6.5 .8 -4.8 4.4 1.3 6.4 -6-3.2 -6 3.2 1.3-6.4 -4.8-4.4 6.5-.8z" fill="#e0a526"/>`;
    } else if (MJ.isFlower(t)) {
      const k = (t - 34) % 4; const season = t >= 38;
      const pc = season ? ['#2f8f5a', '#d0701c', '#b8452a', '#3d6fb4'][k] : ['#d0467a', '#8d4fc0', '#e0a526', '#2f8f5a'][k];
      let petals = '';
      for (let i = 0; i < 5; i++) { const a = (i / 5) * Math.PI * 2 - Math.PI / 2; petals += `<ellipse cx="${30 + Math.cos(a) * 9}" cy="${40 + Math.sin(a) * 9}" rx="7" ry="5" transform="rotate(${(a * 180) / Math.PI} ${30 + Math.cos(a) * 9} ${40 + Math.sin(a) * 9})" fill="${pc}"/>`; }
      b = `<path d="M30 52 Q28 64 22 74" stroke="#2f7d4a" stroke-width="2.4" fill="none"/><ellipse cx="22" cy="64" rx="5" ry="2.4" fill="#2f7d4a" transform="rotate(-30 22 64)"/>${petals}<circle cx="30" cy="40" r="4.6" fill="#f2c94c"/>`;
      b += rules === 'am' ? corner('F', '#2f7d4a') : `<text x="57" y="13" text-anchor="end" font-family="Helvetica,Arial,sans-serif" font-weight="700" font-size="11" fill="${pc}">${season ? 'S' : 'F'}${k + 1}</text>`;
    } else if (t < 9) {
      const n = t + 1; const c = red ? '#c0262d' : '#1b2a55';
      b = `<text x="30" y="34" text-anchor="middle" font-family="'Songti SC','Noto Serif CJK SC','SimSun',serif" font-weight="700" font-size="26" fill="${c}">${NUMS[n - 1]}</text><text x="30" y="70" text-anchor="middle" font-family="'Songti SC','Noto Serif CJK SC','SimSun',serif" font-weight="700" font-size="30" fill="#c0262d">萬</text>` + corner(n, c);
    } else if (t < 18) {
      const n = t - 8;
      b = DOTS[n].map(([x, y], i) => dot(x, y, n === 1 ? 17 : n <= 4 ? 10 : n <= 6 ? 9 : 7.6, red ? '#c0262d' : n === 1 ? DOTC[2] : DOTC[(i + (n % 3)) % 3])).join('');
      if (n === 1) b += `<circle cx="30" cy="40" r="22" fill="none" stroke="#1f7a48" stroke-width="2"/>`;
      b += corner(n, red ? '#c0262d' : '#1d4fa0');
    } else if (t < 27) {
      const n = t - 17;
      if (n === 1) {
        b = `<ellipse cx="30" cy="46" rx="13" ry="10" fill="#1f7a48"/><circle cx="40" cy="31" r="7" fill="#1f7a48"/><circle cx="42" cy="30" r="1.6" fill="#fff"/><path d="M46 31 l7 2 -7 2z" fill="#d0701c"/><path d="M18 44 Q4 30 10 18 Q16 34 22 40z" fill="#c0262d"/><path d="M19 49 Q6 56 8 68 Q16 56 24 52z" fill="#1d4fa0"/><path d="M26 55 l-3 12 M33 55 l2 12" stroke="#7a4a1d" stroke-width="2"/>`;
      } else {
        b = BAMS[n].map(([x, y], i) => stick(x, y, red ? '#c0262d' : (n === 9 && i % 3 === 1) || (n === 7 && i === 0) || (n === 5 && i === 2) ? '#c0262d' : (i % 2 && n === 8 ? '#1d4fa0' : '#1f7a48'), n === 8 ? 26 : 19)).join('');
      }
      b += corner(n, red ? '#c0262d' : '#1f7a48');
    } else if (t < 31) {
      b = `<text x="30" y="56" text-anchor="middle" font-family="'Songti SC','Noto Serif CJK SC','SimSun',serif" font-weight="700" font-size="38" fill="#1b2a55">${'東南西北'[t - 27]}</text>` + corner('ESWN'[t - 27], '#1b2a55');
    } else if (t === 31) {
      b = `<rect x="13" y="14" width="34" height="52" rx="3" fill="none" stroke="#1d4fa0" stroke-width="3"/><rect x="18" y="19" width="24" height="42" rx="2" fill="none" stroke="#1d4fa0" stroke-width="1.4"/>` + (rules === 'am' ? corner('0', '#1d4fa0') : '');
    } else if (t === 32) {
      b = `<text x="30" y="56" text-anchor="middle" font-family="'Songti SC','Noto Serif CJK SC','SimSun',serif" font-weight="700" font-size="38" fill="#1f7a48">發</text>` + corner('G', '#1f7a48');
    } else {
      b = `<text x="30" y="56" text-anchor="middle" font-family="'Songti SC','Noto Serif CJK SC','SimSun',serif" font-weight="700" font-size="40" fill="#c0262d">中</text>` + corner('R', '#c0262d');
    }
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 60 80">${b}</svg>`;
    return (faceCache[key] = enc(svg));
  }

  const CSS = `
.mjt { --tw: clamp(27px, 5.6vw, 46px); --ts: clamp(15px, 2.3vw, 22px); --tm: clamp(17px, 2.8vw, 26px); display: grid; gap: 10px; min-width: 0; position: relative; }
.mt { display: inline-block; flex: none; width: var(--w, 26px); height: calc(var(--w, 26px) * 1.34); border-radius: calc(var(--w, 26px) * .14);
  background: #f8f2e2 var(--f) center 46% / 88% no-repeat; box-shadow: inset 0 -2px 0 #ddd2b8, inset 0 1px 0 #fff, 0 calc(var(--w, 26px) * .08) 0 #2f7d5a, 0 calc(var(--w, 26px) * .1) 3px rgba(0,0,0,.45); position: relative; vertical-align: bottom; }
.mt.back { background: linear-gradient(160deg, #3fa37a, #1f6b4c); box-shadow: inset 0 0 0 2px rgba(255,255,255,.12), 0 2px 3px rgba(0,0,0,.45); }
.mt.side { transform: rotate(90deg); margin: 0 calc(var(--w, 26px) * .17); }
.mt.last { outline: 2px solid #f2c94c; outline-offset: 1px; }
.mt.called { opacity: .35; }
.mt.new { animation: mjt-pop .32s ease-out; }
@keyframes mjt-pop { from { transform: translateY(-10px) scale(1.15); opacity: .2; } to { transform: none; opacity: 1; } }
.mt.side.new { animation: none; }
.mjt-info { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 14px; font-size: .82rem; color: var(--muted, #aaa); }
.mjt-info b { color: var(--ivory, #f5efe1); font-family: var(--f-mono, monospace); font-weight: 600; }
.mjt-info .dora { display: inline-flex; gap: 3px; align-items: center; --w: var(--tm); }
.mjt-board { display: grid; grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr); grid-template-rows: auto auto; gap: 8px; align-items: start; }
.mjt-opp { background: rgba(0,0,0,.22); border: 1px solid rgba(255,255,255,.08); border-radius: 10px; padding: 7px 8px; display: grid; gap: 5px; min-width: 0; align-content: start; }
.mjt-opp.turn, .mjt-me.turn { border-color: rgba(242,201,76,.75); box-shadow: 0 0 0 1px rgba(242,201,76,.35); }
.mjt-opp .who, .mjt-me .who { display: flex; align-items: baseline; gap: 8px; flex-wrap: wrap; font-size: .82rem; }
.mjt .who b { color: var(--ivory, #f5efe1); font-weight: 600; }
.mjt .who .wind { display: inline-grid; place-items: center; width: 1.45em; height: 1.45em; border-radius: 50%; background: rgba(255,255,255,.12); color: #f2c94c; font-weight: 700; font-size: .78rem; }
.mjt .who .wind.dealer { background: #c0262d; color: #fff; }
.mjt .who .pts { font-family: var(--f-mono, monospace); margin-left: auto; color: var(--ivory, #f5efe1); }
.mjt .who .rii { font-size: .66rem; letter-spacing: .08em; text-transform: uppercase; background: #f2c94c; color: #2a1d00; border-radius: 4px; padding: 0 5px; font-weight: 700; }
.mjt .who .say { color: #f2c94c; font-weight: 700; font-size: .78rem; }
.mjt-opp .backs { display: flex; flex-wrap: wrap; gap: 1px; --w: var(--ts); }
.mjt .melds { display: flex; flex-wrap: wrap; gap: 6px; align-items: flex-end; --w: var(--ts); }
.mjt .meld { display: inline-flex; gap: 1px; align-items: flex-end; }
.mjt .flowers { display: inline-flex; gap: 1px; --w: var(--ts); }
.mjt-opp.top { grid-column: 1 / -1; justify-self: center; width: min(100%, 520px); }
.mjt-center { grid-row: 2; grid-column: 2; display: grid; grid-template-columns: auto auto auto; grid-template-rows: auto auto auto; gap: 5px; place-items: center; background: rgba(0,0,0,.18); border-radius: 12px; padding: 8px; }
.mjt .pond { display: grid; grid-template-columns: repeat(6, var(--ts)); gap: 2px 1px; --w: var(--ts); min-height: calc(var(--ts) * 1.4); align-content: start; }
.mjt .pond.p2 { grid-column: 2; grid-row: 1; }
.mjt .pond.p3 { grid-column: 1; grid-row: 2; }
.mjt .pond.p1 { grid-column: 3; grid-row: 2; }
.mjt .pond.p0 { grid-column: 2; grid-row: 3; }
.mjt .pond .mt.side { margin: 0 calc(var(--ts) * .17); }
.mjt .mid { grid-column: 2; grid-row: 2; display: grid; place-items: center; text-align: center; gap: 2px; min-width: calc(var(--ts) * 5); padding: 6px; border-radius: 10px; background: rgba(0,0,0,.28); font-size: .74rem; color: var(--muted, #aaa); }
.mjt .mid b { font-family: var(--f-display, serif); font-weight: 400; font-size: 1.25rem; color: var(--ivory, #f5efe1); line-height: 1.1; }
.mjt .mid .wall { font-family: var(--f-mono, monospace); color: var(--ivory, #f5efe1); }
.mjt-opp.left { grid-row: 2; grid-column: 1; }
.mjt-opp.right { grid-row: 2; grid-column: 3; }
.mjt-me { background: rgba(0,0,0,.25); border: 1px solid rgba(255,255,255,.1); border-radius: 12px; padding: 10px; display: grid; gap: 8px; }
.mjt-me .row { display: flex; flex-wrap: wrap; gap: 10px; align-items: flex-end; }
.mjt-me .melds { --w: var(--tm); }
.mjt-me .flowers { --w: var(--tm); }
.mjt-hand { --w: var(--tw); display: flex; flex-wrap: nowrap; align-items: flex-end; gap: 2px; overflow-x: auto; padding: 12px 2px 6px; scrollbar-width: none; }
.mjt-hand .mt { cursor: default; transition: transform .12s ease; border: none; padding: 0; font: inherit; }
.mjt-hand .mt.drawn { margin-left: calc(var(--tw) * .35); }
.mjt-hand.live .mt.ok { cursor: pointer; }
.mjt-hand.live .mt.ok:hover { transform: translateY(-4px); }
.mjt-hand .mt.sel { transform: translateY(-11px) !important; box-shadow: inset 0 -2px 0 #ddd2b8, 0 calc(var(--tw) * .08) 0 #2f7d5a, 0 0 0 3px #f2c94c, 0 6px 10px rgba(0,0,0,.5); }
.mjt-hand.live .mt:not(.ok) { filter: brightness(.62); }
.mjt-hand .mt.hint::after { content: ""; position: absolute; left: 20%; right: 20%; bottom: -9px; height: 4px; border-radius: 2px; background: #67d69a; }
.mjt-hand .mt.pick { transform: translateY(-11px); box-shadow: inset 0 -2px 0 #ddd2b8, 0 0 0 3px #8fb7f0, 0 6px 10px rgba(0,0,0,.5); }
.mjt-acts { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; min-height: 42px; }
.mjt-acts button { border-radius: 9px; padding: 9px 14px; border: 1px solid rgba(255,255,255,.18); background: rgba(255,255,255,.07); color: var(--ivory, #f5efe1); font-weight: 600; display: inline-flex; gap: 6px; align-items: center; --w: 16px; }
.mjt-acts button.go { background: #f2c94c; color: #2a1d00; border-color: #f2c94c; }
.mjt-acts button.win { background: #c0262d; color: #fff; border-color: #e0545b; }
.mjt-acts button:disabled { opacity: .45; cursor: default; }
.mjt-acts .msg { color: var(--muted, #aaa); font-size: .86rem; }
.mjt-result { position: absolute; inset: 0; background: rgba(6,8,6,.78); backdrop-filter: blur(2px); display: grid; place-items: center; z-index: 5; border-radius: 12px; padding: 12px; }
.mjt-result .mjt-rcard { background: #141a14; border: 1px solid rgba(242,201,76,.4); border-radius: 14px; padding: 16px 18px; width: min(560px, 100%); display: grid; gap: 10px; max-height: 100%; overflow: auto; }
.mjt-result h3 { margin: 0; font-family: var(--f-display, serif); font-weight: 400; font-size: 1.5rem; color: #f2c94c; }
.mjt-result .mjt-rhand { display: flex; flex-wrap: wrap; gap: 2px; --w: var(--tm); align-items: flex-end; }
.mjt-result .mjt-rhand .gap { width: 8px; }
.mjt-result table { width: 100%; border-collapse: collapse; font-size: .88rem; }
.mjt-result td { padding: 3px 4px; border-bottom: 1px solid rgba(255,255,255,.07); }
.mjt-result td:last-child { text-align: right; font-family: var(--f-mono, monospace); }
.mjt-result .tot td { font-weight: 700; color: #f2c94c; border-bottom: none; }
.mjt-result .deltas { display: grid; grid-template-columns: repeat(4, 1fr); gap: 6px; font-size: .8rem; text-align: center; }
.mjt-result .deltas div { background: rgba(255,255,255,.05); border-radius: 8px; padding: 5px; }
.mjt-result .deltas b { display: block; font-family: var(--f-mono, monospace); font-size: .95rem; }
.mjt-result .up { color: #67d69a; } .mjt-result .down { color: #f2786a; }
.mjt-result .extra { font-size: .88rem; }
.mjt-result button { justify-self: start; border-radius: 9px; padding: 10px 18px; border: none; background: #f2c94c; color: #2a1d00; font-weight: 700; }
.mjt-toast { position: absolute; left: 50%; top: 42%; transform: translate(-50%, -50%); background: rgba(10,10,10,.88); color: #f2c94c; border: 1px solid rgba(242,201,76,.5); padding: 8px 18px; border-radius: 10px; font-family: var(--f-display, serif); font-size: 1.5rem; pointer-events: none; z-index: 6; animation: mjt-toast 1.1s ease forwards; white-space: nowrap; }
@keyframes mjt-toast { 0% { opacity: 0; transform: translate(-50%, -30%) scale(.9); } 15% { opacity: 1; transform: translate(-50%, -50%) scale(1); } 80% { opacity: 1; } 100% { opacity: 0; } }
@media (max-width: 640px) { .mjt { --tw: clamp(22px, 6.6vw, 40px); --ts: clamp(13px, 3.4vw, 20px); } .mjt-board { grid-template-columns: 1fr 1fr; } .mjt-center { grid-row: 3; grid-column: 1 / -1; } .mjt-opp.left { grid-row: 2; grid-column: 1; } .mjt-opp.right { grid-row: 2; grid-column: 2; } }
@media (prefers-reduced-motion: reduce) { .mt.new, .mjt-toast { animation: none; } }
`;
  let cssDone = false;
  function injectCSS() { if (cssDone) return; cssDone = true; const s = document.createElement('style'); s.textContent = CSS; document.head.appendChild(s); }

  const sortTiles = (a) => a.slice().sort((x, y) => x.t - y.t || (x.red - y.red) || x.id - y.id);
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  function mount(root, opts) {
    injectCSS();
    const rules = opts.rules;
    const G = MJ.newGame(rules, Object.assign({ names: opts.names }, opts.gameOpts || {}));
    const hooks = opts.hooks || {};
    let dead = false; let inHand = false; let index = opts.index !== false;
    const wait = (ms) => (dead ? new Promise(() => {}) : (opts.wait ? opts.wait(ms) : new Promise((r) => setTimeout(r, ms))));
    const sfx = (n) => { if (opts.sfx) opts.sfx(n); };
    const tileHTML = (x, cls = '', attrs = '') => (x ? `<i class="mt ${cls}" style="--f:url(&quot;${face(x.t !== undefined ? x.t : x, x.red, rules, index)}&quot;)" ${attrs} title="${esc(MJ.tileName(x.t !== undefined ? x.t : x, rules))}"></i>` : '');
    const typeHTML = (t, cls = '') => tileHTML({ t, red: false }, cls);
    root.innerHTML = `<div class="mjt">
      <div class="mjt-info"></div>
      <div class="mjt-board">
        <div class="mjt-opp top s2"></div>
        <div class="mjt-opp left s3"></div>
        <div class="mjt-center"><div class="pond p2"></div><div class="pond p3"></div><div class="mid"></div><div class="pond p1"></div><div class="pond p0"></div></div>
        <div class="mjt-opp right s1"></div>
      </div>
      <div class="mjt-me s0"><div class="who"></div><div class="row"><div class="melds"></div><div class="flowers"></div></div><div class="mjt-hand"></div><div class="mjt-acts"></div></div>
    </div>`;
    const $ = (s) => root.querySelector(s);
    const elOpp = (i) => root.querySelector(`.mjt-opp.s${i}`);
    const handEl = $('.mjt-hand'); const actsEl = $('.mjt-acts');
    let lastDiscard = null; let turnSeat = -1; const says = {};
    let sel = null; let hintT = null;

    function whoHTML(i) {
      const H = G.H; const p = H && H.P[i];
      const w = p ? p.wind : (i - G.dealer + 4) % 4;
      const sc = rules === 'riichi' ? G.scores[i].toLocaleString() : (G.scores[i] > 0 ? '+' : '') + G.scores[i];
      return `<span class="wind ${w === 0 ? 'dealer' : ''}" title="${MJ.WINDS[w]} seat${w === 0 ? ' (dealer)' : ''}">${'ESWN'[w]}</span><b>${esc(G.names[i])}</b>${p && p.riichi ? '<span class="rii">Riichi</span>' : ''}${says[i] ? `<span class="say">${esc(says[i])}</span>` : ''}<span class="pts">${sc}</span>`;
    }
    function meldHTML(m, i) {
      return `<span class="meld">${m.tiles.map((x) => {
        if (m.kind === 'ankan') { const k = m.tiles.indexOf(x); return k === 0 || k === 3 ? '<i class="mt back"></i>' : tileHTML(x); }
        return tileHTML(x, x === m.calledTile ? 'side' : '');
      }).join('')}</span>`;
    }
    function paintInfo() {
      const H = G.H;
      const parts = [`<span>Round <b>${MJ.WINDS[G.round]}</b></span>`, `<span>Hand <b>${G.handNo + 1}</b></span>`, `<span>Dealer <b>${esc(G.names[G.dealer])}</b></span>`];
      if (rules === 'riichi') {
        parts.push(`<span>Honba <b>${G.honba}</b></span>`, `<span>Riichi sticks <b>${G.sticks}</b></span>`);
        if (H) parts.push(`<span class="dora">Dora ${H.doraInd.slice(0, H.doraShown).map((x) => tileHTML(x)).join('')}<span>→</span>${H.doraInd.slice(0, H.doraShown).map((x) => typeHTML(MJ.doraNext(x.t))).join('')}</span>`);
      }
      if (rules === 'hk') parts.push(`<span>Minimum <b>${G.opts.minFaan} faan</b></span>`);
      if (rules === 'am') parts.push(`<span>Card <b>Casino World house card</b></span>`);
      $('.mjt-info').innerHTML = parts.join('');
    }
    function paintOpp(i) {
      const H = G.H; const p = H && H.P[i]; const el = elOpp(i);
      el.classList.toggle('turn', turnSeat === i);
      if (!p) { el.innerHTML = `<div class="who">${whoHTML(i)}</div>`; return; }
      const show = H.result && H.result.type === 'draw' && rules === 'riichi' && H.result.tenpai[i];
      el.innerHTML = `<div class="who">${whoHTML(i)}</div>
        <div class="backs">${show ? sortTiles(p.hand).map((x) => tileHTML(x)).join('') : p.hand.map(() => '<i class="mt back"></i>').join('')}</div>
        ${p.melds.length || p.flowers.length ? `<div class="melds">${p.melds.map((m) => meldHTML(m, i)).join('')}${p.flowers.length ? `<span class="flowers">${p.flowers.map((x) => tileHTML(x)).join('')}</span>` : ''}</div>` : ''}`;
    }
    function paintPonds() {
      const H = G.H;
      for (let i = 0; i < 4; i++) {
        const el = root.querySelector('.pond.p' + i);
        el.innerHTML = H ? H.P[i].discards.map((d) => tileHTML(d.tile, (d.riichi ? 'side ' : '') + (d.called ? 'called ' : '') + (d === lastDiscard ? 'last new' : ''))).join('') : '';
      }
      const mid = $('.mid');
      mid.innerHTML = `<span>${MJ.WINDS[G.round]} round</span><b>${rules === 'am' ? 'American' : rules === 'hk' ? 'Hong Kong' : 'Riichi'}</b><span class="wall">${H ? H.wall.length : 0} in wall</span>`;
    }
    function paintMe(live) {
      const H = G.H; const me = $('.mjt-me');
      me.classList.toggle('turn', turnSeat === 0);
      me.querySelector('.who').innerHTML = whoHTML(0);
      if (!H) { handEl.innerHTML = ''; return; }
      const p = H.P[0];
      me.querySelector('.melds').innerHTML = p.melds.map((m) => meldHTML(m, 0)).join('');
      me.querySelector('.flowers').innerHTML = p.flowers.map((x) => tileHTML(x)).join('');
      const drawn = p.drawn && p.hand.includes(p.drawn) && p.hand.length % 3 === 2 ? p.drawn : null;
      const rest = sortTiles(p.hand.filter((x) => x !== drawn));
      const list = drawn ? rest.concat([drawn]) : rest;
      handEl.classList.toggle('live', !!live);
      handEl.innerHTML = list.map((x) => {
        const ok = live && live.ok(x);
        const cls = [x === drawn ? 'drawn' : '', ok ? 'ok' : '', sel === x ? 'sel' : '', live && live.picked && live.picked.includes(x) ? 'pick' : '', hintT !== null && live && ok && (x.t === hintT || (rules === 'am' && MJ.amType(x.t) === MJ.amType(hintT))) ? 'hint' : '', x === drawn && live === null ? 'new' : ''].join(' ');
        return tileHTML(x, cls, `data-id="${x.id}" role="button" tabindex="${ok ? 0 : -1}" aria-label="${esc(MJ.tileName(x.t, rules))}"`);
      }).join('');
    }
    function paintAll(live) { paintInfo(); for (let i = 1; i < 4; i++) paintOpp(i); paintPonds(); paintMe(live); }
    function toast(txt) { const d = document.createElement('div'); d.className = 'mjt-toast'; d.textContent = txt; $('.mjt').appendChild(d); setTimeout(() => d.remove(), 1200); }
    function say(i, txt) { says[i] = txt; if (i === 0) paintMe(curLive); else paintOpp(i); setTimeout(() => { if (says[i] === txt) { delete says[i]; if (!dead) { if (i === 0) paintMe(curLive); else paintOpp(i); } } }, 1500); }
    let curLive = null;

    // ---------- human agent ----------
    function choose(live, buttons, msg) {
      return new Promise((resolve) => {
        curLive = live; sel = null;
        paintMe(live);
        const btns = buttons.map((b, k) => `<button type="button" class="${b.cls || ''}" data-k="${k}" ${b.disabled ? 'disabled' : ''}>${b.html}</button>`).join('');
        actsEl.innerHTML = btns + (msg ? `<span class="msg">${msg}</span>` : '');
        const done = (v) => { handEl.onclick = null; actsEl.onclick = null; handEl.onkeydown = null; curLive = null; sel = null; resolve(v); };
        actsEl.onclick = (e) => { const b = e.target.closest('button[data-k]'); if (!b || b.disabled) return; const r = buttons[+b.dataset.k].act(); if (r !== undefined) done(r); else { paintMe(curLive); } };
        const pickTile = (id) => {
          const x = G.H.P[0].hand.find((y) => y.id === +id); if (!x || !live || !live.ok(x)) return;
          const r = live.tap(x); if (r !== undefined) done(r); else paintMe(curLive);
        };
        handEl.onclick = (e) => { const t = e.target.closest('.mt[data-id]'); if (t) pickTile(t.dataset.id); };
        handEl.onkeydown = (e) => { if (e.key === 'Enter' || e.key === ' ') { const t = e.target.closest('.mt[data-id]'); if (t) { e.preventDefault(); pickTile(t.dataset.id); } } };
      });
    }
    const human = {
      async turn(G_, H, me, o) {
        turnSeat = 0; paintAll(null);
        if (hooks.onTurn) hooks.onTurn(G, H, o);
        const table = (opts.hintBefore && opts.hintBefore()) ? MJ.discardTable(G, H, 0) : null;
        hintT = table && table.length ? (rules === 'riichi' && MJ.riichiOpponents(H, 0) && G.opts.defense && table[0].s >= 1 ? table.slice().sort((a, b) => a.danger - b.danger || a.s - b.s)[0].t : table[0].t) : null;
        let riichiMode = false;
        const buttons = [];
        const dTile = (x) => ({ type: 'discard', tile: x, riichi: riichiMode });
        const finish = (x) => { const r = dTile(x); if (hooks.onDiscard) hooks.onDiscard(G, H, o, r); hintT = null; return r; };
        const live = {
          ok: (x) => (riichiMode ? o.riichi.includes(x) : o.discards.includes(x)),
          tap: (x) => { if (sel === x || opts.oneTap) return finish(x); sel = x; if (hooks.onSelect) hooks.onSelect(G, H, x); return undefined; }
        };
        if (o.tsumo) buttons.push({ cls: 'win', html: rules === 'riichi' ? 'Tsumo' : 'Mahjong', act: () => ({ type: 'tsumo' }) });
        if (o.riichi) buttons.push({ cls: 'go', html: 'Riichi', act: () => { riichiMode = !riichiMode; sel = null; actsEl.querySelector('.go').textContent = riichiMode ? 'Cancel riichi' : 'Riichi'; actsEl.querySelector('.msg').textContent = riichiMode ? 'Pick the discard that keeps you ready.' : msgBase; return undefined; } });
        (o.ankan || []).forEach((t) => buttons.push({ html: 'Kong ' + typeHTML(t), act: () => ({ type: 'ankan', t }) }));
        (o.kakan || []).forEach((mi) => buttons.push({ html: 'Add kong ' + typeHTML(H.P[0].melds[mi].t), act: () => ({ type: 'kakan', meld: mi }) }));
        (o.swaps || []).forEach((sw) => buttons.push({ html: 'Swap ' + tileHTML(sw.tile) + ' for ' + esc(G.names[sw.owner]) + '’s joker', act: () => ({ type: 'swap', swap: sw }) }));
        if (o.discards.length === 1 && H.P[0].riichi && !o.tsumo) { await wait(500); return finish(o.discards[0]); }
        const msgBase = o.tsumoInvalid ? (o.tsumoInvalid.noYaku ? 'Complete shape, but no yaku: you cannot win this tile.' : `Complete, but only ${o.tsumoInvalid.faan} faan (need ${G.opts.minFaan}).`) : (H.P[0].riichi ? 'In riichi: your drawn tile goes out.' : 'Tap a tile, tap again to discard.');
        return choose(live, buttons, msgBase);
      },
      async claim(G_, H, me, options, tile, from) {
        paintAll(null);
        if (hooks.onClaim) hooks.onClaim(G, H, options, tile, from);
        const buttons = options.map((o) => {
          let html;
          if (o.type === 'win') html = rules === 'riichi' ? 'Ron' : 'Mahjong';
          else if (o.type === 'pon') html = 'Pung ' + typeHTML(tile.t) + typeHTML(tile.t) + typeHTML(tile.t);
          else if (o.type === 'minkan') html = 'Kong ' + typeHTML(tile.t);
          else if (o.type === 'chi') html = 'Chow ' + [tile].concat(o.use).sort((a, b) => a.t - b.t).map((x) => tileHTML(x)).join('');
          else if (o.type === 'call') html = o.label + ' ' + o.use.concat([tile]).map((x) => tileHTML(x)).join('');
          return { cls: o.type === 'win' ? 'win' : '', html, act: () => { if (hooks.onClaimChoice) hooks.onClaimChoice(G, H, options, o, tile); return o; } };
        });
        buttons.push({ html: 'Pass', act: () => { if (hooks.onClaimChoice) hooks.onClaimChoice(G, H, options, null, tile); return null; } });
        return choose(null, buttons, `${esc(G.names[from])} discarded ${esc(MJ.tileName(tile.t, rules))}.`);
      },
      async notice(G_, H, me, options, tile) {
        if (hooks.onNotice) hooks.onNotice(G, H, options, tile);
      },
      async charleston(G_, H, me, dir, label) {
        paintAll(null);
        const picked = [];
        if (hooks.onCharleston) hooks.onCharleston(G, H, dir, label);
        const live = {
          picked,
          ok: (x) => x.t !== MJ.JOKER,
          tap: (x) => { const k = picked.indexOf(x); if (k >= 0) picked.splice(k, 1); else if (picked.length < 3) picked.push(x); actsEl.querySelector('button').disabled = picked.length !== 3; return undefined; }
        };
        return choose(live, [{ cls: 'go', html: 'Pass 3 tiles', disabled: true, act: () => (picked.length === 3 ? picked.slice() : undefined) }, { html: 'Coach pick', act: () => { picked.length = 0; MJ.AI.charleston(G, H, 0).forEach((x) => picked.push(x)); actsEl.querySelector('button').disabled = false; return undefined; } }], esc(label) + '. Pick 3 tiles (jokers never pass).');
      },
      async secondCharleston() {
        paintAll(null);
        return choose(null, [{ cls: 'go', html: 'Second Charleston', act: () => true }, { html: 'Stop passing', act: () => false }], 'Everyone passed three times. Pass three more rounds?');
      }
    };
    const aiAgent = {
      async turn(G_, H, i, o) { turnSeat = i; paintOpp(i); await wait(o.tsumo ? 250 : 420); return MJ.AI.turn(G, H, i, o); },
      async claim(G_, H, i, o, tile) { return MJ.AI.claim(G, H, i, o, tile); },
      async charleston(G_, H, i) { return MJ.AI.charleston(G, H, i); },
      async secondCharleston() { return true; }
    };
    const agents = [human, aiAgent, aiAgent, aiAgent];

    async function onEvent(type, d) {
      if (dead) return new Promise(() => {});
      if (hooks.onEvent) hooks.onEvent(type, d, G);
      if (type === 'deal') { lastDiscard = null; turnSeat = G.dealer; paintAll(null); sfx('shuffle'); await wait(500); }
      else if (type === 'draw') { if (d.seat === 0) { turnSeat = 0; paintMe(null); paintPonds(); } else { paintOpp(d.seat); paintPonds(); } if (d.rinshan && d.seat !== 0) await wait(200); }
      else if (type === 'discard') {
        lastDiscard = G.H.P[d.seat].discards[G.H.P[d.seat].discards.length - 1];
        if (d.riichi) { say(d.seat, 'Riichi!'); toast((d.seat === 0 ? 'You' : G.names[d.seat]) + ': Riichi'); sfx('bonus'); }
        sfx('tile'); paintPonds(); if (d.seat === 0) paintMe(null); else paintOpp(d.seat);
        await wait(d.seat === 0 ? 120 : 260);
      } else if (type === 'call') {
        const nm = { pon: 'Pung', chi: 'Chow', minkan: 'Kong', am: ['', '', '', 'Pung', 'Kong', 'Quint', 'Sextet'][d.meld.tiles.length] }[d.meld.kind];
        say(d.seat, nm + '!'); sfx('call'); turnSeat = d.seat; lastDiscard = null; paintAll(null); await wait(650);
      } else if (type === 'kan') { say(d.seat, 'Kong!'); sfx('call'); paintAll(null); await wait(600); }
      else if (type === 'flower') { say(d.seat, 'Flower'); paintAll(null); await wait(300); }
      else if (type === 'swap') { say(d.seat, 'Joker swap'); paintAll(null); await wait(500); }
      else if (type === 'charleston') { paintAll(null); await wait(350); }
      else if (type === 'riichiStick') { paintAll(null); }
      else if (type === 'end') { turnSeat = -1; paintAll(null); }
    }

    function resultHTML(res) {
      const H = G.H;
      let h = '';
      const dl = `<div class="deltas">${[0, 1, 2, 3].map((i) => `<div>${esc(G.names[i])}<b class="${res.net[i] > 0 ? 'up' : res.net[i] < 0 ? 'down' : ''}">${res.net[i] > 0 ? '+' : ''}${res.net[i]}</b></div>`).join('')}</div>`;
      if (res.type === 'draw') {
        h = `<h3>${rules === 'am' ? 'Wall game' : 'Exhaustive draw'}</h3><p class="extra">The wall ran out with no winner.${rules === 'riichi' ? ' Ready (tenpai) hands: ' + (res.tenpai.map((t, i) => (t ? G.names[i] : null)).filter(Boolean).join(', ') || 'none') + '. Players not ready pay 3,000 split among the ready hands.' : rules === 'hk' ? ' The dealer deals again.' : ' Nobody pays; the deal passes right.'}</p>`;
      } else {
        const w = res.winner; const inf = res.info;
        const title = (w === 0 ? 'You win' : esc(G.names[w]) + ' wins') + (res.tsumo ? ' by self-draw' : ' off ' + (res.from === 0 ? 'your discard' : esc(G.names[res.from]) + '’s discard'));
        const p = H.P[w];
        const handTiles = sortTiles(res.tsumo ? p.hand.filter((x) => x !== res.tile) : p.hand);
        const hand = `<div class="mjt-rhand">${handTiles.map((x) => tileHTML(x)).join('')}<span class="gap"></span>${tileHTML(res.tile, 'last')}<span class="gap"></span>${p.melds.map((m) => meldHTML(m, w)).join('<span class="gap"></span>')}${p.flowers.length ? '<span class="gap"></span>' + p.flowers.map((x) => tileHTML(x)).join('') : ''}</div>`;
        let tbl = '';
        if (rules === 'riichi') {
          tbl = `<table>${inf.yaku.map(([n, v]) => `<tr><td>${esc(n)}</td><td>${inf.yakuman ? 'Yakuman' : v + ' han'}</td></tr>`).join('')}
            <tr class="tot"><td>${inf.yakuman ? '' : inf.han + ' han' + (inf.fu ? ' · ' + inf.fu + ' fu' : '')} ${inf.name ? '· ' + inf.name : ''}</td><td>${(res.deltas[w] - (res.riichiSticks || 0) * 1000).toLocaleString()} pts</td></tr></table>`;
          if (res.riichiSticks) tbl += `<p class="extra">Plus ${res.riichiSticks} riichi stick${res.riichiSticks > 1 ? 's' : ''} (${(res.riichiSticks * 1000).toLocaleString()}) from the table.</p>`;
        } else if (rules === 'hk') {
          tbl = `<table>${inf.items.map(([n, v]) => `<tr><td>${esc(n)}</td><td>${v >= 13 ? 'Limit' : v + ' faan'}</td></tr>`).join('')}
            <tr class="tot"><td>${inf.faan} faan${inf.limit ? ' (limit)' : ''} = ${inf.units} unit${inf.units > 1 ? 's' : ''}</td><td>${res.tsumo ? 'each pays ' + 2 * inf.units : 'discarder pays ' + 2 * inf.units + ', others ' + inf.units}</td></tr></table>`;
        } else {
          tbl = `<table><tr><td>${esc(inf.line.cat)} · ${esc(cardText(inf.line))}</td><td>${inf.line.val} pts</td></tr>${inf.jokerless ? '<tr><td>Jokerless bonus</td><td>x2</td></tr>' : ''}
            <tr class="tot"><td>Hand value ${inf.value}</td><td>${res.tsumo ? 'each pays ' + 2 * inf.value : 'discarder pays ' + 2 * inf.value + ', others ' + inf.value}</td></tr></table>`;
        }
        h = `<h3>${title}</h3>${hand}${tbl}`;
      }
      return h + dl;
    }
    function cardText(line) { return line.text.replace(/\.[abc]/g, ''); }

    async function handLoop() {
      while (!dead) {
        inHand = true;
        const res = await MJ.playHand(G, agents, { event: onEvent });
        if (dead) return;
        // settle (the host may move money) before the table reports itself idle
        let extra = '';
        if (hooks.onHandEnd) extra = (await hooks.onHandEnd(res, G)) || '';
        inHand = false;
        if (dead) return;
        if (res.type === 'win') { sfx(res.winner === 0 ? 'win' : 'lose'); toast(res.winner === 0 ? (rules === 'riichi' ? (res.tsumo ? 'Tsumo!' : 'Ron!') : 'Mahjong!') : (G.names[res.winner] + (rules === 'riichi' ? (res.tsumo ? ': Tsumo' : ': Ron') : ': Mahjong'))); }
        await wait(1300);
        if (dead) return;
        const ov = document.createElement('div'); ov.className = 'mjt-result';
        ov.innerHTML = `<div class="mjt-rcard">${resultHTML(res)}${extra ? `<div class="extra">${extra}</div>` : ''}<button type="button">Next hand</button></div>`;
        $('.mjt').appendChild(ov);
        const btn = ov.querySelector('button');
        if (opts.canContinue && !opts.canContinue()) btn.textContent = 'Continue';
        btn.focus({ preventScroll: true });
        await new Promise((r) => (btn.onclick = r));
        ov.remove();
        if (opts.beforeNext) { const ok = await opts.beforeNext(); if (!ok) return; }
        G.H = null;
      }
    }
    paintAll(null);
    return {
      G,
      start() { handLoop(); },
      busy: () => inHand,
      destroy() { dead = true; },
      setIndex(v) { index = v; if (G.H) paintAll(curLive); },
      repaint() { paintAll(curLive); },
      tileHTML, typeHTML, face, cardText
    };
  }
  window.MJT = { mount, face };
})();
