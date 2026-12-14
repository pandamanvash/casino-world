// Casino World: Mahjong parlor. Three four-player tables (Hong Kong, Riichi, American) against the house regulars.
// Uses js/lib/mj-engine.js (rules, scoring, AI) and js/lib/mj-table.js (shared table UI, also used by the Mahjong Trainer).
// You buy in for a table stack; every hand settles in cash at the table's rate; leaving cashes the stack back to the bank.
(function () {
  'use strict';
  const MJ = window.MJ, MJT = window.MJT;
  if (!MJ || !MJT) return;
  const SFX = { tile: 'click', call: 'chip', shuffle: 'whoosh', win: 'win', lose: 'lose', bonus: 'bonus' };
  const RULES = {
    hk: `<p>Hong Kong style for four: 144 tiles with flowers and seasons. Make four sets (chow, pung or kong) and a pair. Chow only from the player on your left; pung, kong or Mahjong from anyone.</p>
      <p>You need <b>3 faan</b> to win. Common faan: self-drawn 1, concealed hand 1, no flowers 1, seat flower 1, dragon pung 1, seat or prevailing wind pung 1, all chows 1, all pungs 3, mixed one suit 3, small three dragons 5, full flush 7, great three dragons 8; limit hands 13.</p>
      <p>Faan become units: 3 = 8, 4 = 16, 5 = 24, 6 = 32, 7 = 48, 8 = 64, 9 = 96, 10 = 128 ... 13 = 384. On a discard win the discarder pays 2 units and the others 1; self-draw, everyone pays 2. Your share is paid in cash at the table's rate.</p>`,
    riichi: `<p>Japanese riichi for four, East seat rotating, red fives in. Every win needs a <b>yaku</b> (riichi, all simples, a dragon or value-wind pung, pinfu, a flush ...). Dora add han.</p>
      <p>Declare <b>riichi</b> when closed and ready: it costs a 1,000-point stick, adds a han and locks your hand. Furiten: if a winning tile is in your own discards you can only win by self-draw.</p>
      <p>Points use han and fu (mangan 8,000, dealer 12,000). An exhaustive draw pays 3,000 from not-ready to ready hands. Every point you gain or lose is paid in cash at the table's rate per 1,000.</p>`,
    am: `<p>American style for four: 152 tiles with 8 flowers and 8 jokers. After the Charleston (pass 3 right, across, left, then optionally left, across, right), build one hand from the Casino World house card.</p>
      <p>No chows. Call a discard only to expose a pung, kong or quint, or for Mahjong. Jokers fill groups of three or more, never pairs or singles, and you can swap a matching tile for a joker in any exposure on your turn.</p>
      <p>Hands are worth 25 to 75 points; jokerless doubles. On a discard win the discarder pays double and the others pay the value; self-draw, everyone pays double. Points are paid in cash at the table's rate.</p>`
  };
  const DEFS = [
    { id: 'mj-hk', rules: 'hk', name: 'Hong Kong Mahjong', glyph: '中', felt: '#2b5d45', blurb: 'Four-handed Hong Kong rules, 3-faan minimum, paid in units.', unit: 'unit',
      stakes: [{ id: 'a', label: '$0.25 a unit · $50 buy-in', min: 50, rate: 0.25, buy: 50 }, { id: 'b', label: '$1 a unit · $200 buy-in', min: 200, rate: 1, buy: 200 }, { id: 'c', label: '$5 a unit · $1,000 buy-in', min: 1000, rate: 5, buy: 1000 }] },
    { id: 'mj-riichi', rules: 'riichi', name: 'Riichi Mahjong', glyph: '立', felt: '#34466e', blurb: 'Japanese riichi with red fives. Points settle in cash every hand.', unit: '1,000 pts',
      stakes: [{ id: 'a', label: '$1 per 1,000 points · $25 buy-in', min: 25, rate: 0.001, buy: 25 }, { id: 'b', label: '$4 per 1,000 points · $100 buy-in', min: 100, rate: 0.004, buy: 100 }, { id: 'c', label: '$20 per 1,000 points · $500 buy-in', min: 500, rate: 0.02, buy: 500 }] },
    { id: 'mj-am', rules: 'am', name: 'American Mahjong', glyph: 'J', felt: '#6a3346', blurb: 'Charleston, jokers and the house card of hands.', unit: 'point',
      stakes: [{ id: 'a', label: '$0.10 a point · $50 buy-in', min: 50, rate: 0.1, buy: 50 }, { id: 'b', label: '$0.50 a point · $250 buy-in', min: 250, rate: 0.5, buy: 250 }, { id: 'c', label: '$2 a point · $1,000 buy-in', min: 1000, rate: 2, buy: 1000 }] }
  ];
  const NAMES = { hk: ['You', 'Uncle Wai', 'Fanny', 'Mr. Lo'], riichi: ['You', 'Tanaka', 'Aiko', 'Ren'], am: ['You', 'Shirley', 'Bev', 'Ruthie'] };

  DEFS.forEach((d) => CW.register({
    id: d.id, name: d.name, section: 'mahjong', felt: d.felt, glyph: d.glyph, blurb: d.blurb, stakes: d.stakes, rules: RULES[d.rules],
    mount(root, ctx) {
      const stake = ctx.stake;
      let stack = 0; let dead = false; let net = 0; let hands = 0;
      root.innerHTML = `<div class="felt mj-felt" style="border-radius:26px;padding:16px clamp(8px,2vw,18px) 18px"><div class="mj-host"></div></div>
        <div class="panel mj-sess" style="margin-top:12px;display:flex;flex-wrap:wrap;gap:8px 22px;align-items:center;font-size:.9rem"></div>`;
      const sessEl = root.querySelector('.mj-sess');
      const money = ctx.money;
      const paintSess = () => {
        sessEl.innerHTML = `<span>Table stack <b style="font-family:var(--f-mono);color:var(--gold)">${money(stack)}</b></span><span>Hands <b>${hands}</b></span><span>Session <b class="${net >= 0 ? 'up' : 'down'}">${money(net, { sign: net > 0 })}</b></span><span style="color:var(--muted)">${stake.label}. Money moves only when a hand ends.</span>`;
      };
      const buyIn = () => { if (!ctx.bet(stake.buy)) return false; stack += stake.buy; ctx.setAtTable(stack); ctx.sfx('chip'); paintSess(); return true; };
      if (!buyIn()) { root.innerHTML = '<p>Not enough in the bank for this buy-in.</p>'; return { busy: () => false, leave: () => 0, destroy() {} }; }
      const T = MJT.mount(root.querySelector('.mj-host'), {
        rules: d.rules, names: NAMES[d.rules], index: true,
        gameOpts: { minFaan: 3, red: true, defense: true },
        wait: (ms) => ctx.wait(ms), sfx: (n) => SFX[n] && ctx.sfx(SFX[n]),
        hooks: {
          onHandEnd(res) {
            if (dead) return '';
            hands++;
            let delta = Math.round(res.net[0] * stake.rate * 100) / 100;
            if (delta < 0 && -delta > stack) delta = -stack;
            stack = Math.round((stack + delta) * 100) / 100; net = Math.round((net + delta) * 100) / 100;
            ctx.setAtTable(stack); paintSess();
            if (delta > 0) { ctx.fx.coins(Math.min(30, 6 + Math.round(delta / stake.buy * 20)), root.querySelector('.mjt-me')); if (delta >= stake.buy) ctx.fx.bigWin(delta, res.info && res.info.name ? res.info.name : 'Big hand'); else ctx.toast('You win ' + money(delta), 'win'); }
            else if (delta < 0) ctx.toast('You pay ' + money(-delta), 'lose');
            ctx.settle();
            const pts = res.net[0];
            const unitTxt = d.rules === 'riichi' ? `${pts > 0 ? '+' : ''}${pts.toLocaleString()} points` : `${pts > 0 ? '+' : ''}${pts} ${d.rules === 'hk' ? 'units' : 'points'}`;
            return `<p style="margin:0">Your share: <b>${unitTxt}</b> = <b class="${delta >= 0 ? 'up' : 'down'}">${money(delta, { sign: delta > 0 })}</b>. Table stack ${money(stack)}.</p>`;
          }
        },
        async beforeNext() {
          if (dead) return false;
          if (stack > 0) return true;
          // busted at this table: offer a rebuy
          const host = root.querySelector('.mj-felt');
          const ov = document.createElement('div');
          ov.className = 'mjt-result';
          const can = ctx.bank() >= stake.buy;
          ov.innerHTML = `<div class="mjt-rcard"><h3>Out of chips</h3><p>Your table stack is gone.${can ? ` Rebuy for ${money(stake.buy)}, or use Leave table.` : ' Your bank cannot cover another buy-in here; use Leave table.'}</p>${can ? '<button type="button">Rebuy</button>' : ''}</div>`;
          host.querySelector('.mjt').appendChild(ov);
          if (!can) return new Promise(() => {});
          await new Promise((r) => (ov.querySelector('button').onclick = r));
          ov.remove();
          return buyIn();
        }
      });
      paintSess();
      T.start();
      return {
        busy() { return !dead && T.busy(); },
        leave() { dead = true; T.destroy(); const s = stack; stack = 0; ctx.setAtTable(0); return s; },
        destroy() { dead = true; T.destroy(); }
      };
    }
  }));
})();
