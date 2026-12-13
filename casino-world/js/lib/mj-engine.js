/* Mahjong engine: tiles, wall, three rule sets (Hong Kong, Riichi, American-style card), hand analysis,
   scoring, AI opponents and an async hand loop. DOM-free so it runs in node for simulation.
   Tile types: 0-8 characters (m), 9-17 dots (p), 18-26 bamboo (s), 27-30 winds E S W N,
   31 white dragon, 32 green dragon, 33 red dragon, 34-37 flowers 1-4, 38-41 seasons 1-4, 42 joker. */
(function (root) {
  'use strict';
  const MJ = {};
  const JOKER = 42;
  const isSuit = (t) => t < 27;
  const suitOf = (t) => Math.floor(t / 9);
  const numOf = (t) => (t % 9) + 1;
  const isHonor = (t) => t >= 27 && t < 34;
  const isWind = (t) => t >= 27 && t <= 30;
  const isDragon = (t) => t >= 31 && t <= 33;
  const isTerm = (t) => t < 27 && (t % 9 === 0 || t % 9 === 8);
  const isTH = (t) => isHonor(t) || isTerm(t);
  const isFlower = (t) => t >= 34 && t <= 41;
  const WINDS = ['East', 'South', 'West', 'North'];
  const SUITN = ['Characters', 'Dots', 'Bamboo'];
  const SUITA = ['Craks', 'Dots', 'Bams'];
  const FLOWERN = ['Plum', 'Orchid', 'Chrysanthemum', 'Bamboo', 'Spring', 'Summer', 'Autumn', 'Winter'];
  function tileName(t, rules) {
    if (t === JOKER) return 'Joker';
    if (isFlower(t)) return rules === 'am' ? 'Flower' : FLOWERN[t - 34];
    if (t < 27) return numOf(t) + ' ' + (rules === 'am' ? SUITA : SUITN)[suitOf(t)];
    if (isWind(t)) return WINDS[t - 27];
    return rules === 'am' ? ['Soap (White)', 'Green Dragon', 'Red Dragon'][t - 31] : ['White Dragon', 'Green Dragon', 'Red Dragon'][t - 31];
  }
  function tileCode(t) {
    if (t === JOKER) return 'J';
    if (isFlower(t)) return (t < 38 ? 'F' : 'S') + (((t - 34) % 4) + 1);
    if (t < 27) return numOf(t) + 'mps'[suitOf(t)];
    return ['E', 'S', 'W', 'N', 'Wh', 'Gr', 'Rd'][t - 27];
  }
  const shuffle = (a, rng) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); const x = a[i]; a[i] = a[j]; a[j] = x; } return a; };
  const defaultRng = () => Math.random();

  function buildWall(rules, opts, rng) {
    const w = []; let id = 0;
    for (let t = 0; t < 34; t++) for (let k = 0; k < 4; k++) w.push({ id: id++, t, red: rules === 'riichi' && opts.red !== false && k === 0 && (t === 4 || t === 13 || t === 22) });
    if (rules !== 'riichi') for (let t = 34; t < 42; t++) w.push({ id: id++, t, red: false });
    if (rules === 'am') for (let k = 0; k < 8; k++) w.push({ id: id++, t: JOKER, red: false });
    return shuffle(w, rng);
  }
  const counts = (tiles) => { const c = new Array(43).fill(0); for (const x of tiles) c[x.t]++; return c; };

  // ---------------- shanten ----------------
  function stdShanten(c, open) {
    let best = 8;
    const rec = (i, m, t, p) => {
      if (best === -1) return;
      while (i < 34 && !c[i]) i++;
      if (i === 34) {
        const mm = m + open; let tt = t; if (mm + tt > 4) tt = 4 - mm;
        const s = 8 - 2 * mm - tt - p; if (s < best) best = s; return;
      }
      const sq = i < 27 && i % 9 <= 6;
      if (c[i] >= 3) { c[i] -= 3; rec(i, m + 1, t, p); c[i] += 3; }
      if (sq && c[i + 1] && c[i + 2]) { c[i]--; c[i + 1]--; c[i + 2]--; rec(i, m + 1, t, p); c[i]++; c[i + 1]++; c[i + 2]++; }
      if (c[i] >= 2) { c[i] -= 2; if (!p) rec(i, m, t, 1); rec(i, m, t + 1, p); c[i] += 2; }
      if (i < 27 && i % 9 <= 7 && c[i + 1]) { c[i]--; c[i + 1]--; rec(i, m, t + 1, p); c[i]++; c[i + 1]++; }
      if (sq && c[i + 2]) { c[i]--; c[i + 2]--; rec(i, m, t + 1, p); c[i]++; c[i + 2]++; }
      c[i]--; rec(i + (c[i] ? 0 : 1), m, t, p); c[i]++;
    };
    rec(0, 0, 0, 0);
    return best;
  }
  function chiitoiShanten(c) { let p = 0, k = 0; for (let i = 0; i < 34; i++) { if (c[i] >= 1) k++; if (c[i] >= 2) p++; } return 6 - p + Math.max(0, 7 - k); }
  const TH = [0, 8, 9, 17, 18, 26, 27, 28, 29, 30, 31, 32, 33];
  function kokushiShanten(c) { let k = 0, pr = 0; for (const t of TH) { if (c[t]) k++; if (c[t] >= 2) pr = 1; } return 13 - k - pr; }
  function shanten(c, open, rules) {
    let s = stdShanten(c, open);
    if (open === 0 && rules !== 'am') {
      s = Math.min(s, kokushiShanten(c));
      if (rules === 'riichi') s = Math.min(s, chiitoiShanten(c));
    }
    return s;
  }
  function waitsOf(c, open, rules) {
    const out = [];
    for (let t = 0; t < 34; t++) { if (c[t] >= 4) continue; c[t]++; if (shanten(c, open, rules) === -1) out.push(t); c[t]--; }
    return out;
  }

  // ---------------- decomposition ----------------
  function decomps(c) {
    const out = []; const ms = [];
    const rec = (i, p) => {
      while (i < 34 && !c[i]) i++;
      if (i === 34) { out.push({ pair: p, sets: ms.slice() }); return; }
      if (c[i] >= 3) { c[i] -= 3; ms.push({ k: 'pung', t: i, open: false }); rec(i, p); ms.pop(); c[i] += 3; }
      if (i < 27 && i % 9 <= 6 && c[i + 1] && c[i + 2]) { c[i]--; c[i + 1]--; c[i + 2]--; ms.push({ k: 'chow', t: i, open: false }); rec(i, p); ms.pop(); c[i]++; c[i + 1]++; c[i + 2]++; }
    };
    for (let p = 0; p < 34; p++) if (c[p] >= 2) { c[p] -= 2; rec(0, p); c[p] += 2; }
    return out;
  }
  // which group the winning tile completes
  function placements(d, w) {
    const out = [];
    if (d.pair === w) out.push({ g: -1, wait: 'tanki' });
    d.sets.forEach((s, i) => {
      if (s.k === 'pung' && s.t === w) out.push({ g: i, wait: 'shanpon' });
      if (s.k === 'chow' && w >= s.t && w <= s.t + 2) {
        let wait = 'ryanmen';
        if (w === s.t + 1) wait = 'kanchan';
        else if (w === s.t && s.t % 9 === 6) wait = 'penchan';
        else if (w === s.t + 2 && s.t % 9 === 0) wait = 'penchan';
        out.push({ g: i, wait });
      }
    });
    return out;
  }
  function meldSets(melds) {
    return melds.map((m) => ({ k: m.kind === 'chi' ? 'chow' : (m.kind === 'pon' ? 'pung' : 'kong'), t: m.t, open: m.kind !== 'ankan' }));
  }
  const setTiles = (s) => (s.k === 'chow' ? [s.t, s.t + 1, s.t + 2] : [s.t]);

  // ---------------- Hong Kong scoring ----------------
  const HK_UNITS = [1, 2, 4, 8, 16, 24, 32, 48, 64, 96, 128, 192, 256, 384];
  function scoreHK(x) {
    // x: {c (closed counts incl. win tile), melds, win, tsumo, seat, round, flowers, last, rinshan, chankan, heaven, earth}
    const menzen = x.melds.every((m) => m.kind === 'ankan');
    const msets = meldSets(x.melds);
    const cands = [];
    const common = [];
    if (x.tsumo) common.push(['Self-drawn', 1]);
    if (menzen) common.push(['Concealed hand', 1]);
    const fl = x.flowers || [];
    if (!fl.length) common.push(['No flowers', 1]);
    else {
      const f = fl.filter((t) => t < 38).length, s = fl.filter((t) => t >= 38).length;
      if (f === 4) common.push(['All four flowers', 2]); else if (fl.includes(34 + x.seat)) common.push(['Seat flower', 1]);
      if (s === 4) common.push(['All four seasons', 2]); else if (fl.includes(38 + x.seat)) common.push(['Seat season', 1]);
    }
    if (x.last) common.push([x.tsumo ? 'Last tile of the wall' : 'Last discard', 1]);
    if (x.rinshan) common.push(['Win on kong replacement', 1]);
    if (x.chankan) common.push(['Robbing the kong', 1]);
    const limitOf = (name) => ({ items: [[name, 13]], faan: 13, limit: name });
    if (x.heaven) cands.push(limitOf('Heavenly hand'));
    if (x.earth) cands.push(limitOf('Earthly hand'));
    if (!x.melds.length && kokushiShanten(x.c) === -1) cands.push(limitOf('Thirteen orphans'));
    for (const d of decomps(x.c.slice(0, 34))) {
      for (const pl of placements(d, x.win)) {
        const sets = d.sets.map((s, i) => ({ ...s, open: (!x.tsumo && i === pl.g && s.k === 'pung') })).concat(msets);
        const items = common.slice();
        let limit = null;
        const pungs = sets.filter((s) => s.k !== 'chow');
        const allT = [].concat(...sets.map(setTiles), [d.pair]);
        const suits = new Set(allT.filter(isSuit).map(suitOf));
        const hon = allT.some(isHonor);
        const concealedP = pungs.filter((s) => !s.open).length;
        const kongs = sets.filter((s) => s.k === 'kong').length;
        if (pungs.length === 0) items.push(['All chows', 1]);
        if (pungs.length === 4) items.push(concealedP === 4 ? ['Four concealed pungs', 8] : ['All pungs', 3]);
        if (suits.size === 0) limit = 'All honors';
        else if (suits.size === 1 && hon) items.push(['Mixed one suit', 3]);
        else if (suits.size === 1) items.push(['Full flush', 7]);
        const dp = pungs.filter((s) => isDragon(s.t)).length;
        if (dp === 3) items.push(['Great three dragons', 8]);
        else if (dp === 2 && isDragon(d.pair)) items.push(['Small three dragons', 5]);
        else pungs.filter((s) => isDragon(s.t)).forEach((s) => items.push([tileName(s.t) + ' pung', 1]));
        const wp = pungs.filter((s) => isWind(s.t)).length;
        if (wp === 4) limit = 'Great four winds';
        else if (wp === 3 && isWind(d.pair)) items.push(['Small four winds', 6]);
        else {
          if (pungs.some((s) => s.t === 27 + x.seat)) items.push(['Seat wind pung', 1]);
          if (pungs.some((s) => s.t === 27 + x.round)) items.push(['Prevailing wind pung', 1]);
        }
        if (allT.every(isTH)) { if (!hon) limit = 'All terminals'; else if (suits.size) items.push(['Mixed orphans', 1]); }
        if (kongs === 4) limit = 'Four kongs';
        if (menzen && suits.size === 1 && !hon && !x.melds.length) {
          const s0 = [...suits][0] * 9; const base = [3, 1, 1, 1, 1, 1, 1, 1, 3];
          if (base.every((n, i) => x.c[s0 + i] >= n)) limit = 'Nine gates';
        }
        let res;
        if (limit) res = limitOf(limit);
        else { let f = items.reduce((a, it) => a + it[1], 0); res = { items, faan: Math.min(13, f), limit: f >= 13 ? 'Limit' : null }; }
        res.wait = pl.wait;
        cands.push(res);
      }
    }
    if (!cands.length) return null;
    cands.sort((a, b) => b.faan - a.faan);
    const r = cands[0];
    r.units = HK_UNITS[r.faan];
    return r;
  }

  // ---------------- Riichi scoring ----------------
  const doraNext = (t) => (t < 27 ? suitOf(t) * 9 + (t % 9 + 1) % 9 : t <= 30 ? 27 + (t - 27 + 1) % 4 : 31 + (t - 31 + 1) % 3);
  const LIMITS = [[13, 8000, 'Yakuman'], [11, 6000, 'Sanbaiman'], [8, 4000, 'Baiman'], [6, 3000, 'Haneman'], [5, 2000, 'Mangan']];
  const up100 = (n) => Math.ceil(n / 100) * 100;
  function riichiBase(han, fu) {
    for (const [h, b, n] of LIMITS) if (han >= h) return { base: b, name: n };
    const b = fu * Math.pow(2, han + 2);
    if (b >= 2000) return { base: 2000, name: 'Mangan' };
    return { base: b, name: '' };
  }
  function scoreRiichi(x) {
    // x: {c, melds, win, tsumo, seat, round, riichi, dbl, ippatsu, last, rinshan, chankan, heaven, earth, dora:[ind], ura:[ind], reds, allTiles(types incl melds)}
    const menzen = x.melds.every((m) => m.kind === 'ankan');
    const msets = meldSets(x.melds);
    const sit = [];
    if (x.dbl) sit.push(['Double riichi', 2]); else if (x.riichi) sit.push(['Riichi', 1]);
    if (x.ippatsu) sit.push(['Ippatsu', 1]);
    if (menzen && x.tsumo) sit.push(['Menzen tsumo', 1]);
    if (x.last) sit.push(x.tsumo ? ['Haitei (last tile)', 1] : ['Houtei (last discard)', 1]);
    if (x.rinshan) sit.push(['Rinshan kaihou', 1]);
    if (x.chankan) sit.push(['Chankan', 1]);
    const all = x.allTiles; // types incl. meld tiles and win tile
    const allSimple = all.every((t) => !isTH(t));
    const suits = new Set(all.filter(isSuit).map(suitOf));
    const hon = all.some(isHonor);
    let doraN = 0; for (const ind of x.dora) { const d = doraNext(ind); doraN += all.filter((t) => t === d).length; }
    let uraN = 0; if (x.riichi) for (const ind of x.ura) { const d = doraNext(ind); uraN += all.filter((t) => t === d).length; }
    const flushY = () => { if (suits.size === 1 && !hon) return ['Chinitsu (full flush)', menzen ? 6 : 5]; if (suits.size === 1 && hon) return ['Honitsu (half flush)', menzen ? 3 : 2]; return null; };
    const yakumanCommon = [];
    if (x.heaven) yakumanCommon.push('Tenhou');
    if (x.earth) yakumanCommon.push('Chiihou');
    if (all.every(isHonor)) yakumanCommon.push('Tsuuiisou (all honors)');
    if (all.every(isTerm)) yakumanCommon.push('Chinroutou (all terminals)');
    if (all.every((t) => [19, 20, 21, 23, 25, 32].includes(t))) yakumanCommon.push('Ryuuiisou (all green)');
    const cands = [];
    const finish = (yaku, fu, ym, wait) => {
      if (ym.length) { const n = ym.length; return { yaku: ym.map((y) => [y, 13]), han: 13 * n, fu: 0, yakuman: n, base: 8000 * n, name: n > 1 ? n + 'x Yakuman' : 'Yakuman', dora: 0, wait }; }
      const yh = yaku.reduce((a, y) => a + y[1], 0);
      if (!yh) return null;
      const list = yaku.slice();
      if (doraN) list.push(['Dora', doraN]);
      if (x.reds) list.push(['Red five', x.reds]);
      if (uraN) list.push(['Ura dora', uraN]);
      const han = yh + doraN + (x.reds || 0) + uraN;
      const b = riichiBase(han, fu);
      return { yaku: list, han, fu, base: b.base, name: b.name, wait };
    };
    // kokushi
    if (!x.melds.length && kokushiShanten(x.c) === -1) cands.push(finish([], 0, ['Kokushi musou (thirteen orphans)'].concat(yakumanCommon.filter((y) => /Tenhou|Chiihou/.test(y))), 'kokushi'));
    // chiitoitsu
    if (!x.melds.length && chiitoiShanten(x.c) === -1) {
      const y = sit.slice(); y.push(['Chiitoitsu (seven pairs)', 2]);
      if (allSimple) y.push(['Tanyao (all simples)', 1]);
      if (all.every(isTH)) y.push(['Honroutou', 2]);
      const f = flushY(); if (f) y.push(f);
      const ym = yakumanCommon.filter((s) => /Tenhou|Chiihou|Tsuuiisou/.test(s));
      cands.push(finish(y, 25, ym, 'tanki'));
    }
    for (const d of decomps(x.c.slice(0, 34))) {
      for (const pl of placements(d, x.win)) {
        const closed = d.sets.map((s, i) => ({ ...s, open: !x.tsumo && i === pl.g && s.k === 'pung' }));
        const sets = closed.concat(msets);
        const y = sit.slice(); const ym = yakumanCommon.slice();
        const pungs = sets.filter((s) => s.k !== 'chow');
        const chows = sets.filter((s) => s.k === 'chow');
        const valuePair = (t) => isDragon(t) || t === 27 + x.seat || t === 27 + x.round;
        const pinfu = menzen && chows.length === 4 && !valuePair(d.pair) && pl.wait === 'ryanmen';
        if (pinfu) y.push(['Pinfu', 1]);
        if (allSimple) y.push(['Tanyao (all simples)', 1]);
        if (menzen) {
          const cc = {}; closed.filter((s) => s.k === 'chow').forEach((s) => (cc[s.t] = (cc[s.t] || 0) + 1));
          const pairs = Object.values(cc).reduce((a, n) => a + Math.floor(n / 2), 0);
          if (pairs === 2) y.push(['Ryanpeikou', 3]); else if (pairs === 1) y.push(['Iipeikou', 1]);
        }
        pungs.forEach((s) => {
          if (isDragon(s.t)) y.push(['Yakuhai: ' + tileName(s.t), 1]);
          if (s.t === 27 + x.seat) y.push(['Yakuhai: seat wind', 1]);
          if (s.t === 27 + x.round) y.push(['Yakuhai: round wind', 1]);
        });
        for (let n = 0; n < 7; n++) if ([0, 1, 2].every((su) => chows.some((s) => s.t === su * 9 + n))) { y.push(['Sanshoku doujun', menzen ? 2 : 1]); break; }
        for (let su = 0; su < 3; su++) if ([0, 3, 6].every((n) => chows.some((s) => s.t === su * 9 + n))) { y.push(['Ittsu (straight)', menzen ? 2 : 1]); break; }
        const groupsTH = sets.every((s) => setTiles(s).some(isTH)) && isTH(d.pair);
        if (groupsTH && chows.length) {
          if (hon) y.push(['Chanta', menzen ? 2 : 1]); else y.push(['Junchan', menzen ? 3 : 2]);
        }
        if (pungs.length === 4) y.push(['Toitoi (all pungs)', 2]);
        const conP = pungs.filter((s) => !s.open).length;
        if (conP === 4) ym.push('Suuankou (four concealed pungs)'); else if (conP === 3) y.push(['Sanankou', 2]);
        for (let n = 0; n < 9; n++) if ([0, 1, 2].every((su) => pungs.some((s) => s.t === su * 9 + n))) { y.push(['Sanshoku doukou', 2]); break; }
        const kongs = sets.filter((s) => s.k === 'kong').length;
        if (kongs === 4) ym.push('Suukantsu (four kongs)'); else if (kongs === 3) y.push(['Sankantsu', 2]);
        const dp = pungs.filter((s) => isDragon(s.t)).length;
        if (dp === 3) ym.push('Daisangen (big three dragons)'); else if (dp === 2 && isDragon(d.pair)) y.push(['Shousangen', 2]);
        const wp = pungs.filter((s) => isWind(s.t)).length;
        if (wp === 4) ym.push('Daisuushii (big four winds)'); else if (wp === 3 && isWind(d.pair)) ym.push('Shousuushii (little four winds)');
        if (all.every(isTH) && hon && !all.every(isHonor)) y.push(['Honroutou', 2]);
        const f = flushY(); if (f) y.push(f);
        if (menzen && !x.melds.length && suits.size === 1 && !hon) {
          const s0 = [...suits][0] * 9; const base = [3, 1, 1, 1, 1, 1, 1, 1, 3];
          if (base.every((n, i) => x.c[s0 + i] >= n)) ym.push('Chuuren poutou (nine gates)');
        }
        // fu
        let fu;
        if (pinfu && x.tsumo) fu = 20;
        else if (pinfu) fu = 30;
        else {
          fu = 20;
          if (menzen && !x.tsumo) fu += 10;
          if (x.tsumo) fu += 2;
          for (const s of pungs) {
            let v = 2; if (isTH(s.t)) v *= 2; if (!s.open) v *= 2; if (s.k === 'kong') v *= 4; fu += v;
          }
          if (isDragon(d.pair)) fu += 2;
          if (d.pair === 27 + x.seat) fu += 2;
          if (d.pair === 27 + x.round) fu += 2;
          if (pl.wait === 'kanchan' || pl.wait === 'penchan' || pl.wait === 'tanki') fu += 2;
          fu = Math.ceil(fu / 10) * 10;
          if (fu === 20 && !menzen) fu = 30;
        }
        const r = finish(y, fu, ym, pl.wait);
        if (r) cands.push(r);
      }
    }
    const ok = cands.filter(Boolean);
    if (!ok.length) return null;
    ok.sort((a, b) => b.base - a.base || b.han - a.han);
    return ok[0];
  }
  function riichiPay(base, dealerWin, tsumo) {
    if (!tsumo) return { ron: up100(base * (dealerWin ? 6 : 4)) };
    if (dealerWin) return { each: up100(base * 2) };
    return { dealer: up100(base * 2), other: up100(base) };
  }

  // ---------------- American-style card (original Casino World house card) ----------------
  // Token chars: digits = numbers (0 = Soap/white dragon), F flower, N E W S winds, D dragon of the token's suit,
  // x y z u v = a number and the next ones up (x, x+1, x+2, x+3, x+4). ".a" ".b" ".c" = suit variable (all different suits).
  const CARD = [
    { cat: 'Year 2026', lines: [
      ['FF 222.a 0000 222.b 66.c', 25, 'X', 'Any 3 suits'],
      ['NN EEE 2026.a WWW SS', 30, 'C', 'Any 1 suit'],
      ['222.a 000 2222.b 6666.c', 25, 'X', 'Any 3 suits'],
      ['FFF 2026.a 2222.b 666.c', 30, 'X', 'Any 3 suits'],
      ['FF 2026.a 2026.b 2026.c', 75, 'C', 'Any 3 suits'] ] },
    { cat: 'Evens 2 4 6 8', lines: [
      ['222.a 444.a 6666.a 8888.a', 25, 'X', 'Any 1 suit'],
      ['FF 2222.a 44.b 66.b 8888.a', 25, 'X', 'Any 2 suits'],
      ['22.a 44.a 666.a 888.a DDDD.a', 25, 'X', 'Any 1 suit, matching dragon'],
      ['FFFF 2468.a 222.b 222.c', 30, 'X', 'Any 3 suits'],
      ['FF 22.a 44.a 66.a 22.b 44.b 66.b', 50, 'C', 'Any 2 suits, pairs only'] ] },
    { cat: 'Odds 1 3 5 7 9', lines: [
      ['11.a 333.a 5555.a 777.a 99.a', 25, 'X', 'Any 1 suit'],
      ['111.a 333.a 5555.b 7777.b', 25, 'X', 'Any 2 suits'],
      ['FFFF 1111.a 9999.b 11.c', 25, 'X', 'Any 3 suits'],
      ['FF 13579.a 13579.b 11.c', 40, 'C', 'Any 3 suits'],
      ['11.a 333.a NEWS 333.b 11.b', 35, 'C', 'Any 2 suits'] ] },
    { cat: 'Like Numbers', lines: [
      ['FF xxxx.a xxxx.b xxxx.c', 25, 'X', 'Any like number, 3 suits'],
      ['FFFF xxx.a xxx.b xxxx.c', 25, 'X', 'Any like number, 3 suits'],
      ['xx.a DDD.a xx.b DDD.b xxxx.c', 30, 'X', 'Any like number, dragons match their suits'] ] },
    { cat: 'Runs', lines: [
      ['xxx.a yyyy.a zzzz.a uuu.a', 25, 'X', 'Any 4 consecutive numbers, 1 suit'],
      ['FF xxxx.a yyyy.b zzzz.c', 25, 'X', 'Any 3 consecutive numbers, 3 suits'],
      ['FF xyzu.a xxxx.b uuuu.c', 30, 'C', 'Any 4 consecutive numbers'],
      ['EEEE xxx.a yyyy.a WWW', 30, 'X', 'Any 2 consecutive numbers, 1 suit'],
      ['xx.a yy.a zz.a uu.a vv.a DD.b DD.c', 50, 'C', 'Any 5 consecutive pairs, 1 suit, plus 2 other dragons'] ] },
    { cat: '3 6 9', lines: [
      ['333.a 666.a 9999.a DDDD.a', 25, 'X', 'Any 1 suit, matching dragon'],
      ['FF 3333.a 6666.b 9999.c', 25, 'X', 'Any 3 suits'],
      ['FF 369.a 333.b 666.b 999.b', 30, 'X', 'Any 2 suits'] ] },
    { cat: 'Winds & Dragons', lines: [
      ['NNNN EEE WWW SSSS', 25, 'X', ''],
      ['FF NNN EE WW SSS DD.a', 30, 'X', 'Any dragon pair'],
      ['FF NNN SSS DDD.a DDD.b', 25, 'X', 'Any 2 dragons'],
      ['FF EEE WWW DDD.a DDD.b', 25, 'X', 'Any 2 dragons'],
      ['NEWS DDD.a DDD.b DDDD.c', 35, 'C', 'All 3 dragons'],
      ['FF NN EEEE WWWW SS', 25, 'X', ''] ] },
    { cat: 'Quints', lines: [
      ['xxxxx.a yyyy.b zzzzz.c', 40, 'X', 'Any 3 consecutive numbers, 3 suits'],
      ['FFFF NNNNN DDDDD.a', 40, 'X', 'Any wind quint, any dragon'],
      ['FF xxxxx.a xx.b xxxxx.c', 45, 'X', 'Any like number, 3 suits'] ] }
  ];
  // parse + instantiate
  const PERMS = [[0, 1, 2], [0, 2, 1], [1, 0, 2], [1, 2, 0], [2, 0, 1], [2, 1, 0]];
  const DRAG = [33, 31, 32]; // craks->red, dots->white, bams->green
  function parseLine(text) {
    const groups = []; // {ch, n, sv, seg}
    text.split(' ').forEach((tok, seg) => {
      const [body, sv] = tok.split('.');
      let i = 0;
      while (i < body.length) { let j = i; while (j < body.length && body[j] === body[i]) j++; groups.push({ ch: body[i], n: j - i, sv: sv || null, seg }); i = j; }
    });
    return groups;
  }
  const VAR = { x: 0, y: 1, z: 2, u: 3, v: 4 };
  function instantiate(line) {
    const groups = parseLine(line.text);
    const svs = [...new Set(groups.map((g) => g.sv).filter(Boolean))];
    const maxOff = Math.max(-1, ...groups.filter((g) => g.ch in VAR).map((g) => VAR[g.ch]));
    const xs = maxOff < 0 ? [0] : Array.from({ length: 9 - maxOff }, (_, i) => i + 1);
    const seen = new Set(); const out = [];
    const perms = svs.length ? PERMS : [[0, 1, 2]];
    for (const pm of perms) {
      const sm = {}; svs.forEach((v, i) => (sm[v] = pm[i]));
      // the "D" in a token with no number partner in a line with 2-3 dragon tokens means different dragons
      for (const x of xs) {
        const runs = [];
        let bad = false;
        for (const g of groups) {
          let t;
          const ch = g.ch;
          if (ch === 'F') t = 34;
          else if (ch === 'N') t = 30; else if (ch === 'E') t = 27; else if (ch === 'W') t = 29; else if (ch === 'S') t = 28;
          else if (ch === '0') t = 31;
          else if (ch === 'D') t = DRAG[sm[g.sv]];
          else { const n = ch in VAR ? x + VAR[ch] : +ch; if (n < 1 || n > 9) { bad = true; break; } t = sm[g.sv] * 9 + n - 1; }
          runs.push({ t, n: g.n, jk: g.n >= 3, seg: g.seg });
        }
        if (bad) continue;
        const tot = {}; runs.forEach((r) => (tot[r.t] = (tot[r.t] || 0) + r.n));
        // natural tiles available: 4 each, 8 flowers; jokers cover the rest only in runs of 3+
        if (Object.entries(tot).some(([t, n]) => { const nonJ = runs.filter((r) => r.t === +t && !r.jk).reduce((a, r) => a + r.n, 0); return nonJ > (+t === 34 ? 8 : 4); })) continue;
        const key = runs.map((r) => r.t + ':' + r.n).sort().join(',');
        if (seen.has(key)) continue; seen.add(key);
        out.push({ line, runs, x, sm });
      }
    }
    return out;
  }
  const LINES = []; const INST = [];
  CARD.forEach((sec, si) => sec.lines.forEach(([text, val, xc, note], li) => {
    const line = { id: si * 10 + li, cat: sec.cat, text, val, concealed: xc === 'C', note, sp: !parseLine(text).some((g) => g.n >= 3) };
    LINES.push(line); instantiate(line).forEach((i) => INST.push(i));
  }));
  // flowers collapse to one type for matching
  const amType = (t) => (isFlower(t) ? 34 : t);
  function amCounts(tiles) { const c = new Array(43).fill(0); for (const x of tiles) c[amType(x.t)]++; return c; }
  // exposure: {t, n}. returns missing tile count for this instance, or -1 if exposures do not fit
  function amMissing(inst, c, J, exps) {
    if (exps.length && inst.line.concealed) return -1;
    const used = new Array(inst.runs.length).fill(false);
    for (const e of exps) {
      let k = -1;
      for (let i = 0; i < inst.runs.length; i++) if (!used[i] && inst.runs[i].t === e.t && inst.runs[i].n === e.n && inst.runs[i].jk) { k = i; break; }
      if (k < 0) return -1;
      used[k] = true;
    }
    const need = {};
    inst.runs.forEach((r, i) => { if (used[i]) return; const o = need[r.t] || (need[r.t] = { nj: 0, j: 0 }); if (r.jk) o.j += r.n; else o.nj += r.n; });
    let miss = 0, jneed = 0;
    for (const t in need) {
      const o = need[t]; const have = c[t];
      const nat4nj = Math.min(have, o.nj); miss += o.nj - nat4nj;
      const left = have - nat4nj; jneed += Math.max(0, o.j - left);
    }
    return miss + Math.max(0, jneed - J);
  }
  function amEval(tiles, exps) {
    // tiles: concealed instances. returns sorted list of {inst, miss}
    const c = amCounts(tiles); const J = c[JOKER];
    const res = [];
    for (const inst of INST) { const m = amMissing(inst, c, J, exps); if (m >= 0) res.push({ inst, miss: m }); }
    res.sort((a, b) => a.miss - b.miss || b.inst.line.val - a.inst.line.val);
    return res;
  }
  function amScoreList(list) { let s = 0; for (const r of list) s += Math.exp(-1.3 * r.miss) * (1 + r.inst.line.val / 100); return s; }
  const amExps = (melds) => melds.map((m) => ({ t: amType(m.t), n: m.tiles.length }));

  // ---------------- game state ----------------
  const RULESETS = {
    hk: { name: 'Hong Kong', short: 'HK' },
    riichi: { name: 'Riichi', short: 'Riichi' },
    am: { name: 'American', short: 'American' }
  };
  function newGame(rules, opts = {}) {
    const start = rules === 'riichi' ? 25000 : 0;
    return {
      rules, opts: Object.assign({ minFaan: 3, red: true, defense: true }, opts), rng: opts.rng || defaultRng,
      scores: [start, start, start, start], dealer: 0, round: 0, honba: 0, sticks: 0, handNo: 0,
      names: opts.names || ['You', 'Mei', 'Kenji', 'Rosa']
    };
  }
  const nextSeat = (i) => (i + 1) % 4;

  function visibleCounts(H, me) {
    const v = new Array(43).fill(0);
    for (const x of H.P[me].hand) v[x.t]++;
    for (const p of H.P) { for (const d of p.discards) if (!d.called) v[d.tile.t]++; for (const m of p.melds) for (const x of m.tiles) v[x.t]++; }
    for (const d of H.doraInd.slice(0, H.doraShown)) v[d.t]++;
    return v;
  }
  function liveCount(H) { return H.wall.length; }

  // Win check for HK/Riichi given a player's concealed tiles + optional extra tile
  function winInfo(G, H, seat, extra, ctx) {
    const p = H.P[seat];
    const tiles = extra ? p.hand.concat([extra]) : p.hand;
    const c = counts(tiles);
    const open = p.melds.length;
    if (G.rules === 'am') {
      const list = amEval(tiles, amExps(p.melds));
      const totalTiles = tiles.length + p.melds.reduce((a, m) => a + m.tiles.length, 0);
      if (totalTiles !== 14 || !list.length || list[0].miss !== 0) return null;
      const best = list.filter((r) => r.miss === 0).sort((a, b) => b.inst.line.val - a.inst.line.val)[0];
      const jokers = tiles.concat(...p.melds.map((m) => m.tiles)).some((x) => x.t === JOKER);
      const jokerless = !jokers && !best.inst.line.sp;
      return { am: true, line: best.inst.line, inst: best.inst, value: best.inst.line.val * (jokerless ? 2 : 1), jokerless };
    }
    if (shanten(c, open, G.rules) !== -1) return null;
    const win = extra ? extra.t : (ctx.winTile ? ctx.winTile.t : p.hand[p.hand.length - 1].t);
    if (G.rules === 'hk') {
      const r = scoreHK({ c, melds: p.melds, win, tsumo: ctx.tsumo, seat: p.wind, round: G.round, flowers: p.flowers.map((f) => f.t), last: ctx.last, rinshan: ctx.rinshan, chankan: ctx.chankan, heaven: ctx.heaven, earth: ctx.earth });
      if (!r) return null;
      r.ok = r.faan >= G.opts.minFaan;
      return r;
    }
    const allTiles = tiles.map((x) => x.t).concat(...p.melds.map((m) => m.tiles.map((x) => x.t)));
    const reds = tiles.concat(...p.melds.map((m) => m.tiles)).filter((x) => x.red).length;
    const r = scoreRiichi({ c, melds: p.melds, win, tsumo: ctx.tsumo, seat: p.wind, round: G.round, riichi: p.riichi, dbl: p.dbl, ippatsu: p.ippatsu, last: ctx.last, rinshan: ctx.rinshan, chankan: ctx.chankan, heaven: ctx.heaven, earth: ctx.earth, dora: H.doraInd.slice(0, H.doraShown).map((x) => x.t), ura: H.uraInd.slice(0, H.doraShown).map((x) => x.t), reds, allTiles });
    if (!r) return { ok: false, noYaku: true };
    r.ok = true;
    return r;
  }
  function isFuriten(G, H, seat) {
    if (G.rules !== 'riichi') return false;
    const p = H.P[seat];
    if (p.tempFuriten || p.riichiFuriten) return true;
    const w = waitsOf(counts(p.hand), p.melds.length, 'riichi');
    return p.discards.some((d) => w.includes(d.tile.t));
  }

  // ---------------- analysis (coach + AI) ----------------
  function dangerOf(H, me, t) {
    // danger vs the most dangerous riichi opponent (0 safe ... 10 risky)
    let worst = 0;
    H.P.forEach((p, i) => {
      if (i === me || !p.riichi) return;
      const own = p.discards.map((d) => d.tile.t);
      if (own.includes(t) || p.safeAfter.has(t)) return;
      const vis = visibleCounts(H, me)[t];
      let d;
      if (isHonor(t)) d = vis >= 3 ? 1 : vis === 2 ? 3 : 6;
      else {
        const n = numOf(t); const s0 = suitOf(t) * 9;
        const has = (k) => k >= 1 && k <= 9 && own.includes(s0 + k - 1);
        const suji = n <= 3 ? has(n + 3) : n >= 7 ? has(n - 3) : has(n - 3) && has(n + 3);
        const half = n > 3 && n < 7 && (has(n - 3) || has(n + 3));
        d = suji ? (isTerm(t) ? 2 : 4) : half ? 6 : isTerm(t) ? 7 : 9;
      }
      worst = Math.max(worst, d);
    });
    return worst;
  }
  function discardTable(G, H, me) {
    const p = H.P[me];
    const vis = visibleCounts(H, me);
    if (G.rules === 'am') {
      const exps = amExps(p.melds);
      const seen = new Set(); const out = [];
      for (const x of p.hand) {
        const key = amType(x.t); if (seen.has(key)) continue; seen.add(key);
        const rest = p.hand.filter((y) => y !== x);
        const list = amEval(rest, exps);
        const best = list.length ? list[0].miss : 99;
        out.push({ t: x.t, inst: x, miss: best, score: amScoreList(list), top: list.slice(0, 3), viable: list.filter((r) => r.miss <= best + 1).length });
      }
      out.sort((a, b) => a.miss - b.miss || b.score - a.score || (a.t === JOKER) - (b.t === JOKER));
      return out;
    }
    const c = counts(p.hand);
    const open = p.melds.length;
    const out = [];
    const types = [...new Set(p.hand.map((x) => x.t))];
    for (const t of types) {
      c[t]--;
      const s = shanten(c, open, G.rules);
      let u = 0; const acc = [];
      for (let k = 0; k < 34; k++) {
        if (c[k] >= 4) continue;
        const rem = Math.max(0, 4 - vis[k]);
        if (!rem) continue;
        c[k]++; const s2 = shanten(c, open, G.rules); c[k]--;
        if (s2 < s) { u += rem; acc.push(k); }
      }
      c[t]++;
      out.push({ t, s, u, acc, danger: G.rules === 'riichi' ? dangerOf(H, me, t) : 0, vb: aiValueBonus(G, H, me, t) });
    }
    out.sort((a, b) => a.s - b.s || b.u - a.u || b.vb - a.vb);
    return out;
  }
  function riichiOpponents(H, me) { return H.P.filter((p, i) => i !== me && p.riichi).length; }

  // ---------------- AI ----------------
  function aiValueBonus(G, H, me, t) {
    // positive = happier to discard t
    const p = H.P[me];
    let b = 0;
    const c = counts(p.hand);
    if (isHonor(t)) {
      const value = isDragon(t) || t === 27 + p.wind || t === 27 + G.round;
      if (c[t] === 1) b += value ? 2 : 4; else b -= value ? 6 : 1;
    } else if (isTerm(t)) b += 1.5;
    if (G.rules === 'riichi') {
      const dora = H.doraInd.slice(0, H.doraShown).map((x) => doraNext(x.t));
      if (dora.includes(t)) b -= 5;
      if (p.hand.some((x) => x.t === t && x.red) && c[t] === 1) b -= 4;
    }
    if (G.rules === 'hk') {
      const plan = hkPlan(G, H, me);
      if (plan.suit >= 0 && isSuit(t) && suitOf(t) !== plan.suit) b += 12;
      if (plan.suit >= 0 && isHonor(t)) b -= 3;
    }
    return b;
  }
  function hkPlan(G, H, me) {
    const p = H.P[me];
    const all = p.hand.map((x) => x.t).concat(...p.melds.map((m) => m.tiles.map((x) => x.t)));
    const sc = [0, 0, 0]; let hon = 0;
    all.forEach((t) => { if (isSuit(t)) sc[suitOf(t)]++; else if (isHonor(t)) hon++; });
    const best = sc.indexOf(Math.max(...sc));
    const meldSuits = new Set(p.melds.filter((m) => isSuit(m.t)).map((m) => suitOf(m.t)));
    if (sc[best] + hon >= 9 && [...meldSuits].every((s) => s === best)) return { suit: best };
    return { suit: -1 };
  }
  function aiDiscard(G, H, me) {
    const p = H.P[me];
    const allowed = H.allowedDiscards || p.hand;
    if (G.rules === 'am') {
      const tab = discardTable(G, H, me).filter((r) => allowed.some((x) => amType(x.t) === amType(r.t)));
      const r = tab.find((x) => x.t !== JOKER) || tab[0];
      return allowed.find((x) => amType(x.t) === amType(r.t));
    }
    let tab = discardTable(G, H, me).filter((r) => allowed.some((x) => x.t === r.t));
    const defend = G.opts.defense && G.rules === 'riichi' && riichiOpponents(H, me) && !p.riichi;
    let pick;
    if (defend && tab[0].s >= 1) {
      tab = tab.slice().sort((a, b) => a.danger - b.danger || a.s - b.s || b.u - a.u);
      pick = tab[0];
    } else {
      let best = null, bs = -1e9;
      for (const r of tab) {
        const sc = -r.s * 100 + r.u * 1.2 + aiValueBonus(G, H, me, r.t) - (defend ? r.danger * 3 : 0);
        if (sc > bs) { bs = sc; best = r; }
      }
      pick = best;
    }
    const cands = allowed.filter((x) => x.t === pick.t);
    return cands.find((x) => !x.red) || cands[0];
  }
  function aiShouldCall(G, H, me, opt, tile) {
    const p = H.P[me];
    if (G.rules === 'am') {
      const before = amEval(p.hand, amExps(p.melds));
      const b0 = before.length ? before[0].miss : 99;
      const rest = p.hand.filter((x) => !opt.use.includes(x));
      const exps = amExps(p.melds).concat([{ t: amType(tile.t), n: opt.n }]);
      const after = amEval(rest, exps);
      const a0 = after.length ? after[0].miss : 99;
      return a0 < b0 && a0 <= 5;
    }
    if (G.opts.defense && G.rules === 'riichi' && riichiOpponents(H, me)) {
      // only call when it gets us to tenpai
    }
    const c = counts(p.hand); const open = p.melds.length;
    const s0 = shanten(c, open, G.rules);
    for (const x of opt.use) c[x.t]--;
    let s1 = 9;
    for (let t = 0; t < 34; t++) if (c[t]) { c[t]--; s1 = Math.min(s1, shanten(c, open + 1, G.rules)); c[t]++; }
    if (s1 >= s0) return false;
    if (G.opts.defense && G.rules === 'riichi' && riichiOpponents(H, me) && s1 > 0) return false;
    const t = tile.t;
    const value = isDragon(t) || t === 27 + p.wind || t === 27 + G.round;
    if (opt.type === 'pon' && value) return true;
    const handT = p.hand.filter((x) => !opt.use.includes(x)).map((x) => x.t);
    const meldsHaveValue = p.melds.some((m) => m.kind !== 'chi' && (isDragon(m.t) || m.t === 27 + p.wind || m.t === 27 + G.round));
    if (G.rules === 'riichi') {
      if (meldsHaveValue) return true;
      const thLeft = handT.filter(isTH).length + p.melds.reduce((a, m) => a + m.tiles.filter((x) => isTH(x.t)).length, 0) + (isTH(t) ? 1 : 0);
      if (thLeft <= 1 && !isTH(t)) return s0 <= 3; // tanyao
      // value pair still in hand (could pon later) or flush
      const plan = hkPlan(G, H, me); if (plan.suit >= 0 && (isHonor(t) || suitOf(t) === plan.suit)) return s0 <= 3;
      return false;
    }
    // HK: need faan
    const plan = hkPlan(G, H, me);
    if (plan.suit >= 0 && (isHonor(t) || suitOf(t) === plan.suit)) return true;
    if (opt.type === 'pon') { const pairs = Object.values(handT.reduce((o, k) => ((o[k] = (o[k] || 0) + 1), o), {})).filter((n) => n >= 2).length; if (pairs + p.melds.filter((m) => m.kind !== 'chi').length >= 3 && !p.melds.some((m) => m.kind === 'chi')) return true; }
    return meldsHaveValue && s1 <= 1;
  }
  const AI = {
    turn(G, H, me, o) {
      if (o.tsumo) return { type: 'tsumo' };
      if (o.swaps && o.swaps.length) return { type: 'swap', swap: o.swaps[0] };
      if (o.ankan && o.ankan.length && !H.P[me].riichi) {
        const t = o.ankan[0]; const p = H.P[me]; const c = counts(p.hand); const s0 = shanten(c, p.melds.length, G.rules);
        c[t] -= 4; let s1 = 9; for (let k = 0; k < 34; k++) if (c[k]) { c[k]--; s1 = Math.min(s1, shanten(c, p.melds.length + 1, G.rules)); c[k]++; }
        if (s1 <= s0) return { type: 'ankan', t };
      }
      if (o.kakan && o.kakan.length) return { type: 'kakan', meld: o.kakan[0] };
      H.allowedDiscards = o.discards;
      const tile = aiDiscard(G, H, me);
      H.allowedDiscards = null;
      const riichi = !!(o.riichi && o.riichi.some((x) => x === tile));
      return { type: 'discard', tile, riichi };
    },
    claim(G, H, me, opts, tile) {
      const w = opts.find((o) => o.type === 'win'); if (w) return w;
      for (const o of opts) if (o.type === 'pon' || o.type === 'chi' || o.type === 'call') { if (aiShouldCall(G, H, me, o, tile)) return o; }
      return null;
    },
    charleston(G, H, me) {
      const p = H.P[me]; const pick = [];
      for (let k = 0; k < 3; k++) {
        let best = null, bs = -1;
        for (const x of p.hand) {
          if (x.t === JOKER || pick.includes(x)) continue;
          const rest = p.hand.filter((y) => y !== x && !pick.includes(y));
          const s = amScoreList(amEval(rest, []).slice(0, 60));
          if (s > bs) { bs = s; best = x; }
        }
        pick.push(best);
      }
      return pick;
    },
    secondCharleston() { return true; }
  };

  // ---------------- hand loop ----------------
  function selfOptions(G, H, seat, flags) {
    const p = H.P[seat];
    const o = { discards: p.hand.slice() };
    const wall = liveCount(H);
    if (G.rules === 'am') {
      if (!flags.afterCall) { const w = winInfo(G, H, seat, null, { tsumo: true }); if (w) o.tsumo = w; }
      o.swaps = [];
      H.P.forEach((q, qi) => q.melds.forEach((m, mi) => {
        const nat = p.hand.find((x) => amType(x.t) === amType(m.t) && x.t !== JOKER);
        if (nat && m.tiles.some((x) => x.t === JOKER)) o.swaps.push({ owner: qi, meld: mi, tile: nat });
      }));
      return o;
    }
    if (!flags.afterCall) {
      const w = winInfo(G, H, seat, null, { tsumo: true, winTile: p.drawn, last: wall === 0, rinshan: flags.rinshan, heaven: p.firstTurn && H.calls === 0 && seat === G.dealer, earth: p.firstTurn && H.calls === 0 && seat !== G.dealer });
      if (w && w.ok) o.tsumo = w; else if (w) o.tsumoInvalid = w;
    }
    if (p.riichi) { o.discards = [p.drawn]; return o; }
    if (wall > 0 && H.kans < 4 && !flags.afterCall) {
      const c = counts(p.hand);
      o.ankan = []; for (let t = 0; t < 34; t++) if (c[t] === 4) o.ankan.push(t);
      o.kakan = p.melds.map((m, i) => (m.kind === 'pon' && c[m.t] ? i : -1)).filter((i) => i >= 0);
    }
    if (flags.afterCall && flags.afterCall.kind !== 'minkan') {
      const ban = flags.afterCall.ban || [];
      const ok = p.hand.filter((x) => !ban.includes(x.t));
      if (ok.length) o.discards = ok;
    }
    if (G.rules === 'riichi' && !p.riichi && p.melds.every((m) => m.kind === 'ankan') && G.scores[seat] >= 1000 && wall >= 4 && !flags.afterCall) {
      const c = counts(p.hand); const rd = [];
      for (const x of p.hand) { c[x.t]--; if (shanten(c, p.melds.length, 'riichi') === 0) rd.push(x); c[x.t]++; }
      if (rd.length) o.riichi = rd;
    }
    return o;
  }
  function claimOptions(G, H, seat, from, tile) {
    const p = H.P[seat]; const out = [];
    const last = liveCount(H) === 0;
    if (G.rules === 'am') {
      if (tile.t === JOKER) return out;
      const w = winInfo(G, H, seat, tile, { tsumo: false });
      if (w) out.push({ type: 'win', info: w });
      if (last) return out;
      const nat = p.hand.filter((x) => amType(x.t) === amType(tile.t));
      const jok = p.hand.filter((x) => x.t === JOKER);
      for (let n = 3; n <= 6; n++) {
        if (nat.length + jok.length < n - 1) break;
        const fits = INST.some((ins) => !ins.line.concealed && ins.runs.some((r) => r.t === amType(tile.t) && r.n === n && r.jk));
        if (!fits) continue;
        const use = nat.slice(0, n - 1); use.push(...jok.slice(0, n - 1 - use.length));
        out.push({ type: 'call', n, use, label: ['', '', '', 'Pung', 'Kong', 'Quint', 'Sextet'][n] });
      }
      return out;
    }
    const w = winInfo(G, H, seat, tile, { tsumo: false, last, chankan: H.chankanCheck });
    if (w && w.ok && !isFuriten(G, H, seat)) out.push({ type: 'win', info: w });
    else if (w && (w.ok || w.noYaku)) out.push({ type: 'winBlocked', info: w, reason: w.ok ? 'furiten' : (w.noYaku ? 'no yaku' : 'not enough faan') });
    else if (w && !w.ok) out.push({ type: 'winBlocked', info: w, reason: 'below ' + G.opts.minFaan + ' faan' });
    if (last || p.riichi || H.chankanCheck) return out;
    const same = p.hand.filter((x) => x.t === tile.t);
    if (same.length >= 2) out.push({ type: 'pon', use: same.slice(0, 2).sort((a, b) => a.red - b.red) });
    if (same.length >= 3 && H.kans < 4) out.push({ type: 'minkan', use: same.slice(0, 3) });
    if (seat === nextSeat(from) && isSuit(tile.t)) {
      const t = tile.t; const n = numOf(t);
      const find = (k) => p.hand.find((x) => x.t === k && !x.red) || p.hand.find((x) => x.t === k);
      [[-2, -1], [-1, 1], [1, 2]].forEach(([a, b]) => {
        if (n + a < 1 || n + b > 9) return;
        const x = find(t + a), y = find(t + b);
        if (x && y) out.push({ type: 'chi', use: [x, y], low: Math.min(t, t + a) });
      });
    }
    return out;
  }

  async function playHand(G, agents, hooks = {}) {
    const ev = async (type, data) => { if (hooks.event) await hooks.event(type, data || {}); };
    const rng = G.rng;
    const H = { rules: G.rules, wall: buildWall(G.rules, G.opts, rng), P: [], doraInd: [], uraInd: [], rinshan: [], doraShown: 0, kans: 0, calls: 0, result: null, chankanCheck: false, log: [] };
    G.H = H;
    for (let i = 0; i < 4; i++) H.P.push({ seat: i, wind: (i - G.dealer + 4) % 4, hand: [], melds: [], discards: [], flowers: [], riichi: false, dbl: false, ippatsu: false, tempFuriten: false, riichiFuriten: false, drawn: null, firstTurn: true, safeAfter: new Set() });
    if (G.rules === 'riichi') {
      for (let k = 0; k < 5; k++) { H.doraInd.push(H.wall.pop()); H.uraInd.push(H.wall.pop()); }
      for (let k = 0; k < 4; k++) H.rinshan.push(H.wall.pop());
      H.doraShown = 1;
    }
    for (let r = 0; r < 13; r++) for (let k = 0; k < 4; k++) H.P[(G.dealer + k) % 4].hand.push(H.wall.shift());
    const d0 = H.wall.shift(); H.P[G.dealer].hand.push(d0); H.P[G.dealer].drawn = d0;
    const drawBack = () => (G.rules === 'riichi' ? H.rinshan.pop() : H.wall.pop());
    if (G.rules === 'hk') {
      for (let k = 0; k < 4; k++) {
        const p = H.P[(G.dealer + k) % 4];
        let f;
        while ((f = p.hand.find((x) => isFlower(x.t)))) { p.hand.splice(p.hand.indexOf(f), 1); p.flowers.push(f); const r = drawBack(); p.hand.push(r); if (p.drawn === f) p.drawn = r; }
      }
    }
    await ev('deal', { H });
    if (G.rules === 'am') {
      // Charleston: right, across, left; then optional second: left, across, right
      const dirs = [1, 2, 3];
      const pass = async (dir, label) => {
        const picks = [];
        for (let i = 0; i < 4; i++) picks[i] = await agents[i].charleston(G, H, i, dir, label);
        for (let i = 0; i < 4; i++) for (const x of picks[i]) H.P[i].hand.splice(H.P[i].hand.indexOf(x), 1);
        for (let i = 0; i < 4; i++) for (const x of picks[i]) H.P[(i + dir) % 4].hand.push(x);
        await ev('charleston', { dir, label, picks });
      };
      const D = { 1: 'right', 2: 'across', 3: 'left' };
      for (const d of dirs) await pass(d, 'First Charleston: pass ' + D[d]);
      let again = true;
      for (let i = 0; i < 4; i++) { const a = await agents[i].secondCharleston(G, H, i); if (!a) again = false; }
      if (again) for (const d of [3, 2, 1]) await pass(d, 'Second Charleston: pass ' + D[d]);
      H.P[G.dealer].drawn = null;
    }
    H.dep = [0, 0, 0, 0];
    const end = async (res) => { H.result = res; res.net = res.deltas.map((d, i) => d + H.dep[i]); applyResult(G, H, res); await ev('end', { res }); return res; };
    let cur = G.dealer; let needDraw = false; let afterCall = null; let rinshan = false;
    for (;;) {
      const p = H.P[cur];
      if (needDraw) {
        if (liveCount(H) === 0) return end(drawResult(G, H));
        let tile = rinshan ? drawBack() : H.wall.shift();
        if (G.rules === 'riichi' && rinshan) H.wall.pop();
        while (G.rules === 'hk' && isFlower(tile.t)) {
          p.flowers.push(tile); await ev('flower', { seat: cur, tile });
          if (!H.wall.length) return end(drawResult(G, H));
          tile = H.wall.pop(); rinshan = true;
        }
        p.hand.push(tile); p.drawn = tile;
        if (!p.riichi) p.tempFuriten = false;
        await ev('draw', { seat: cur, tile, rinshan });
      }
      // self actions
      let act;
      for (;;) {
        const o = selfOptions(G, H, cur, { afterCall, rinshan });
        act = await agents[cur].turn(G, H, cur, o);
        if (act.type === 'tsumo' && o.tsumo) {
          return end(winResult(G, H, cur, null, o.tsumo));
        }
        if (act.type === 'swap') {
          const sw = act.swap; const m = H.P[sw.owner].melds[sw.meld];
          const j = m.tiles.find((x) => x.t === JOKER);
          m.tiles[m.tiles.indexOf(j)] = sw.tile; p.hand.splice(p.hand.indexOf(sw.tile), 1); p.hand.push(j);
          await ev('swap', { seat: cur, owner: sw.owner, tile: sw.tile, joker: j });
          continue;
        }
        if (act.type === 'ankan' || act.type === 'kakan') {
          let t, meld;
          if (act.type === 'ankan') {
            t = act.t; const ts = p.hand.filter((x) => x.t === t);
            ts.forEach((x) => p.hand.splice(p.hand.indexOf(x), 1));
            meld = { kind: 'ankan', t, tiles: ts, from: null }; p.melds.push(meld);
          } else {
            meld = p.melds[act.meld]; t = meld.t; const x = p.hand.find((y) => y.t === t);
            p.hand.splice(p.hand.indexOf(x), 1); meld.tiles.push(x); meld.kind = 'kakan';
            // robbing the kong
            H.chankanCheck = true;
            for (let k = 1; k < 4; k++) {
              const j = (cur + k) % 4; const opts = claimOptions(G, H, j, cur, x).filter((q) => q.type === 'win');
              if (!opts.length) continue;
              const c = await agents[j].claim(G, H, j, opts, x, cur);
              if (c && c.type === 'win') { H.chankanCheck = false; meld.tiles.pop(); meld.kind = 'pon'; return end(winResult(G, H, j, cur, Object.assign(c.info, {}), x, true)); }
            }
            H.chankanCheck = false;
          }
          H.kans++; H.calls++; H.P.forEach((q) => (q.ippatsu = false));
          if (G.rules === 'riichi') H.doraShown = Math.min(5, H.doraShown + 1);
          await ev('kan', { seat: cur, meld });
          if (!liveCount(H)) return end(drawResult(G, H));
          let tile = drawBack(); if (G.rules === 'riichi') H.wall.pop();
          while (G.rules === 'hk' && isFlower(tile.t)) { p.flowers.push(tile); await ev('flower', { seat: cur, tile }); if (!H.wall.length) return end(drawResult(G, H)); tile = H.wall.pop(); }
          p.hand.push(tile); p.drawn = tile; rinshan = true; afterCall = null;
          await ev('draw', { seat: cur, tile, rinshan: true });
          continue;
        }
        break;
      }
      // discard
      const tile = act.tile;
      p.hand.splice(p.hand.indexOf(tile), 1);
      const tsumogiri = tile === p.drawn;
      p.drawn = null;
      const riichiNow = !!act.riichi && G.rules === 'riichi';
      if (!riichiNow && p.riichi) p.ippatsu = false;
      const dEntry = { tile, called: false, riichi: riichiNow, tsumogiri };
      p.discards.push(dEntry);
      if (riichiNow) { p.riichi = true; p.ippatsu = true; p.dbl = p.firstTurn && H.calls === 0; }
      p.firstTurn = false; rinshan = false; afterCall = null;
      H.P.forEach((q, qi) => { if (qi !== cur && q.riichi && !(riichiNow && qi === cur)) q.safeAfter.add(tile.t); });
      await ev('discard', { seat: cur, tile, riichi: riichiNow });
      // claims
      const claims = [];
      const asks = [];
      for (let k = 1; k < 4; k++) {
        const j = (cur + k) % 4;
        const opts = claimOptions(G, H, j, cur, tile);
        if (!opts.length) continue;
        asks.push({ j, opts });
      }
      for (const a of asks) {
        const real = a.opts.filter((o) => o.type !== 'winBlocked');
        let c = null;
        if (real.length) c = await agents[a.j].claim(G, H, a.j, real, tile, cur);
        else if (agents[a.j].notice) await agents[a.j].notice(G, H, a.j, a.opts, tile, cur);
        const could = a.opts.some((o) => o.type === 'win' || (o.type === 'winBlocked' && o.reason === 'furiten'));
        if (could && !(c && c.type === 'win') && G.rules === 'riichi') { H.P[a.j].tempFuriten = true; if (H.P[a.j].riichi) H.P[a.j].riichiFuriten = true; }
        if (c) claims.push({ j: a.j, c });
      }
      const win = claims.find((x) => x.c.type === 'win');
      if (win) return end(winResult(G, H, win.j, cur, win.c.info, tile));
      if (riichiNow) { G.scores[cur] -= 1000; H.dep[cur] -= 1000; G.sticks++; H.riichiPaid = (H.riichiPaid || 0) + 1; p.riichiStick = true; await ev('riichiStick', { seat: cur }); }
      const call = claims.find((x) => x.c.type === 'pon' || x.c.type === 'minkan' || x.c.type === 'call') || claims.find((x) => x.c.type === 'chi');
      if (call) {
        const q = H.P[call.j]; const c = call.c;
        dEntry.called = true;
        c.use.forEach((x) => q.hand.splice(q.hand.indexOf(x), 1));
        const kind = c.type === 'call' ? 'am' : c.type;
        const tiles = c.type === 'chi' ? [tile].concat(c.use).sort((a, b) => a.t - b.t) : c.use.concat([tile]);
        const meld = { kind, t: c.type === 'chi' ? c.low : (G.rules === 'am' ? amType(tile.t) : tile.t), tiles, from: cur, calledTile: tile };
        q.melds.push(meld);
        H.calls++; H.P.forEach((z) => { z.ippatsu = false; z.firstTurn = false; });
        let ban = [tile.t];
        if (c.type === 'chi') { const lo = c.low; if (tile.t === lo && numOf(lo) <= 6) ban.push(lo + 3); if (tile.t === lo + 2 && numOf(lo) >= 2) ban.push(lo - 1); }
        await ev('call', { seat: call.j, from: cur, meld });
        cur = call.j;
        if (c.type === 'minkan') { H.kans++; if (G.rules === 'riichi') H.doraShown = Math.min(5, H.doraShown + 1); needDraw = true; rinshan = true; afterCall = null; }
        else { needDraw = false; afterCall = { kind, ban: G.rules === 'riichi' ? ban : [] }; }
        continue;
      }
      cur = nextSeat(cur); needDraw = true;
    }
  }
  function winResult(G, H, w, from, info, tile, chankan) {
    const deltas = [0, 0, 0, 0];
    const tsumo = from === null;
    let detail;
    if (G.rules === 'riichi' && tile && !tsumo) {
      // recompute with exact context
      const p = H.P[w];
      info = winInfo(G, H, w, tile, { tsumo: false, last: liveCount(H) === 0, chankan: !!chankan });
    }
    if (G.rules === 'riichi') {
      const dealerWin = w === G.dealer;
      const pay = riichiPay(info.base, dealerWin, tsumo);
      const hb = G.honba * 300;
      if (tsumo) {
        for (let i = 0; i < 4; i++) if (i !== w) { const amt = (dealerWin ? pay.each : (i === G.dealer ? pay.dealer : pay.other)) + G.honba * 100; deltas[i] -= amt; deltas[w] += amt; }
      } else { deltas[from] -= pay.ron + hb; deltas[w] += pay.ron + hb; }
      deltas[w] += G.sticks * 1000;
      detail = { pay };
    } else if (G.rules === 'hk') {
      const u = info.units;
      if (tsumo) for (let i = 0; i < 4; i++) { if (i !== w) { deltas[i] -= 2 * u; deltas[w] += 2 * u; } }
      else for (let i = 0; i < 4; i++) if (i !== w) { const a = i === from ? 2 * u : u; deltas[i] -= a; deltas[w] += a; }
    } else {
      const v = info.value;
      if (tsumo) for (let i = 0; i < 4; i++) { if (i !== w) { deltas[i] -= 2 * v; deltas[w] += 2 * v; } }
      else for (let i = 0; i < 4; i++) if (i !== w) { const a = i === from ? 2 * v : v; deltas[i] -= a; deltas[w] += a; }
    }
    const p = H.P[w];
    return { type: 'win', winner: w, from, tsumo, info, deltas, tile: tile || p.drawn, hand: p.hand.slice().concat(tile && !tsumo ? [tile] : []), melds: p.melds, detail, riichiSticks: G.rules === 'riichi' ? G.sticks : 0, chankan: !!chankan };
  }
  function drawResult(G, H) {
    const deltas = [0, 0, 0, 0]; let tenpai = [];
    if (G.rules === 'riichi') {
      tenpai = H.P.map((p) => shanten(counts(p.hand), p.melds.length, 'riichi') === 0);
      const n = tenpai.filter(Boolean).length;
      if (n > 0 && n < 4) tenpai.forEach((t, i) => (deltas[i] = t ? 3000 / n : -3000 / (4 - n)));
    }
    return { type: 'draw', deltas, tenpai };
  }
  function applyResult(G, H, res) {
    for (let i = 0; i < 4; i++) G.scores[i] += res.deltas[i];
    G.handNo++;
    let keep;
    if (res.type === 'win') {
      if (G.rules === 'riichi') G.sticks = 0;
      keep = G.rules !== 'am' && res.winner === G.dealer;
      G.honba = keep ? G.honba + 1 : 0;
    } else {
      keep = G.rules === 'riichi' ? res.tenpai[G.dealer] : G.rules === 'hk';
      G.honba++;
    }
    res.dealerKept = keep;
    if (!keep) {
      G.dealer = (G.dealer + 1) % 4;
      if (G.dealer === 0) G.round = (G.round + 1) % 4;
      if (G.rules !== 'riichi') G.honba = 0;
    }
  }

  Object.assign(MJ, {
    JOKER, isSuit, suitOf, numOf, isHonor, isWind, isDragon, isTerm, isTH, isFlower, tileName, tileCode, WINDS,
    buildWall, counts, shanten, stdShanten, waitsOf, decomps, scoreHK, scoreRiichi, riichiPay, HK_UNITS, doraNext,
    CARD, LINES, INST, parseLine, amEval, amCounts, amExps, amType, amScoreList,
    RULESETS, newGame, playHand, selfOptions, claimOptions, winInfo, discardTable, dangerOf, visibleCounts, isFuriten, AI, riichiOpponents
  });
  if (typeof module !== 'undefined' && module.exports) module.exports = MJ; else root.MJ = MJ;
})(typeof window !== 'undefined' ? window : globalThis);
