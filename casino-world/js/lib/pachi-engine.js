// Casino World pachinko engine: ball physics, board layouts, start-pocket lottery, rounds and rush.
// DOM-free. Runs in the browser (window.PachiEngine) and headless in node for payout tuning:
//   const P = require('./js/lib/pachi-engine.js'); const g = new P.Game(P.SPECS['pachi-coral'], { rng });
// Units: board is 420 x 600 logical px, time in seconds. The UI only renders what this engine decides.
(function (root) {
  'use strict';
  const W = 420, H = 600, CX = 210, CY = 250, R = 200, BR = 4.5;
  const LANE_X = 19, GUIDE_X = 28, GRAV = 1100, VMIN = 990, VMAX = 1265;

  function mulberry(seed) {
    let a = seed >>> 0;
    return function () {
      a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function gauss(rng) { let u = 0, v = 0; while (u === 0) u = rng(); v = rng(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); }
  function wpick(rng, tbl) { let t = 0; for (const x of tbl) t += x[1]; let r = rng() * t; for (const x of tbl) { r -= x[1]; if (r < 0) return x[0]; } return tbl[tbl.length - 1][0]; }

  // ===================================================================== layout builder
  function Layout(o = {}) {
    this.pins = []; this.segs = []; this.wind = []; this.pockets = []; this.sensors = []; this.lids = [];
    this.spinners = []; this.wings = []; this.rails = [];
    this.arc = o.arc !== false; this.box = o.box || null; this.lane = o.lane !== false;
    this.frame = null; this.tower = null; this.stage = null;
  }
  const LP = Layout.prototype;
  LP.pin = function (x, y, o) { const p = Object.assign({ x, y, r: 2, e: 0.5, j: 0.16 }, o); this.pins.push(p); return p; };
  LP.seg = function (x1, y1, x2, y2, o) { const s = Object.assign({ x1, y1, x2, y2, e: 0.3, th: 1.5 }, o); this.segs.push(s); return s; };
  LP.poly = function (pts, o) { for (let i = 0; i < pts.length - 1; i++) this.seg(pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1], o); };
  // A rail of pins close enough that a ball rolls along it.
  LP.pinLine = function (x1, y1, x2, y2, step = 7.5, o) {
    const n = Math.max(1, Math.round(Math.hypot(x2 - x1, y2 - y1) / step));
    for (let i = 0; i <= n; i++) this.pin(x1 + (x2 - x1) * i / n, y1 + (y2 - y1) * i / n, Object.assign({ j: 0.05, e: 0.35, rail: true }, o));
    this.rails.push([x1, y1, x2, y2]);
  };
  LP.wheel = function (x, y, w, o) { const m = Object.assign({ x, y, r: 8, w, a: 0, e: 0.45 }, o); this.wind.push(m); return m; };
  // Pocket: ball counts when it crosses the mouth line y between x0..x1 moving down. Walls make the cup.
  LP.pocket = function (id, cx, y, w, o = {}) {
    const pk = Object.assign({ id, x0: cx - w / 2, x1: cx + w / 2, y, cx, w, open: true, kind: id }, o);
    this.pockets.push(pk);
    const d = o.depth || 9;
    this.seg(pk.x0 - 1.6, y - d, pk.x0 - 1.6, y + 6, { e: 0.25, th: 1.6, cup: id });
    this.seg(pk.x1 + 1.6, y - d, pk.x1 + 1.6, y + 6, { e: 0.25, th: 1.6, cup: id });
    if (o.lid) {
      const tilt = o.tilt || 0;
      const lid = { x1: pk.x0 - 2, y1: y - 3, x2: pk.x1 + 2, y2: y - 3 + tilt, e: 0.2, th: 2, on: !pk.open, lid: id };
      this.lids.push(lid); pk.lidRef = lid;
    }
    return pk;
  };
  LP.sensor = function (id, x, y, r, o) { const s = Object.assign({ id, x, y, r }, o); this.sensors.push(s); return s; };
  LP.spinner = function (x, y, len, w, arms = 3) { const s = { x, y, len, w, arms, a: 0 }; this.spinners.push(s); return s; };
  LP.wing = function (px, py, len, closedA, openA) { const s = { px, py, len, a: closedA, closedA, openA, tgt: closedA }; this.wings.push(s); return s; };
  // Staggered pin field over a rectangle, skipping anything the reject() test refuses.
  LP.field = function (x0, x1, y0, y1, dx, dy, rng, reject) {
    let row = 0;
    for (let y = y0; y <= y1; y += dy, row++) {
      for (let x = x0 + (row % 2 ? dx / 2 : 0); x <= x1; x += dx) {
        const px = x + (rng() - 0.5) * 2.2, py = y + (rng() - 0.5) * 2.2;
        if (reject && reject(px, py)) continue;
        if (this.arc && py < CY && Math.hypot(px - CX, py - CY) > R - 13) continue;
        if (this.near(px, py, 9.5)) continue;
        this.pin(px, py);
      }
    }
  };
  LP.near = function (x, y, d) {
    for (const p of this.pins) if (Math.abs(p.x - x) < d && Math.abs(p.y - y) < d && Math.hypot(p.x - x, p.y - y) < d) return true;
    for (const m of this.wind) if (Math.hypot(m.x - x, m.y - y) < m.r + 9) return true;
    for (const pk of this.pockets) if (x > pk.x0 - 9 && x < pk.x1 + 9 && y > pk.y - 16 && y < pk.y + 12) return true;
    for (const s of this.segs) { if (distSeg(x, y, s) < 9) return true; }
    for (const s of this.sensors) if (Math.hypot(s.x - x, s.y - y) < s.r + 7) return true;
    return false;
  };
  function closest(px, py, x1, y1, x2, y2) {
    const dx = x2 - x1, dy = y2 - y1; const l2 = dx * dx + dy * dy;
    let t = l2 ? ((px - x1) * dx + (py - y1) * dy) / l2 : 0; t = t < 0 ? 0 : t > 1 ? 1 : t;
    return [x1 + dx * t, y1 + dy * t];
  }
  function distSeg(x, y, s) { const q = closest(x, y, s.x1, s.y1, s.x2, s.y2); return Math.hypot(x - q[0], y - q[1]); }

  // ===================================================================== world (physics)
  const CELL = 24;
  function World(L, rng, hooks) {
    this.L = L; this.rng = rng; this.hooks = hooks || {}; this.balls = []; this.t = 0; this.wind = 0; this.nid = 1; this.ticks = 0;
    this.cols = Math.ceil(W / CELL) + 1; this.rows = Math.ceil(H / CELL) + 1; this.grid = new Array(this.cols * this.rows);
    const add = (cx, cy, o) => { if (cx < 0 || cy < 0 || cx >= this.cols || cy >= this.rows) return; const k = cy * this.cols + cx; (this.grid[k] || (this.grid[k] = [])).push(o); };
    for (const p of L.pins) { p.k = 'p'; const m = p.r + BR + 2; for (let cx = Math.floor((p.x - m) / CELL); cx <= Math.floor((p.x + m) / CELL); cx++) for (let cy = Math.floor((p.y - m) / CELL); cy <= Math.floor((p.y + m) / CELL); cy++) add(cx, cy, p); }
    for (const s of L.segs) { s.k = 's'; const m = s.th + BR + 2; for (let cx = Math.floor((Math.min(s.x1, s.x2) - m) / CELL); cx <= Math.floor((Math.max(s.x1, s.x2) + m) / CELL); cx++) for (let cy = Math.floor((Math.min(s.y1, s.y2) - m) / CELL); cy <= Math.floor((Math.max(s.y1, s.y2) + m) / CELL); cy++) add(cx, cy, s); }
  }
  const WP = World.prototype;
  WP.add = function (x, y, vx, vy, o) { const b = Object.assign({ id: this.nid++, x, y, px: x, py: y, vx, vy, age: 0, still: 0 }, o); this.balls.push(b); return b; };
  // Circle contact with an optional moving surface (svx, svy) and pin jitter.
  function hit(w, b, cx, cy, rad, e, svx, svy, jit) {
    const dx = b.x - cx, dy = b.y - cy; const rr = rad + BR; const d2 = dx * dx + dy * dy;
    if (d2 >= rr * rr || d2 < 1e-9) return 0;
    const d = Math.sqrt(d2), nx = dx / d, ny = dy / d;
    b.x = cx + nx * rr; b.y = cy + ny * rr;
    const rvx = b.vx - svx, rvy = b.vy - svy; const vn = rvx * nx + rvy * ny;
    if (vn >= 0) return 0;
    const tx = -ny, ty = nx; let vt = rvx * tx + rvy * ty;
    const ee = -vn > 60 ? e : 0.05; // slow contacts roll instead of chattering
    let nvn = -vn * ee; vt *= 0.985;
    let ox = nx * nvn + tx * vt, oy = ny * nvn + ty * vt;
    if (jit && -vn > 50) { const a = (w.rng() - 0.5) * 2 * jit; const c = Math.cos(a), s = Math.sin(a); const qx = ox * c - oy * s; oy = ox * s + oy * c; ox = qx; }
    b.vx = ox + svx; b.vy = oy + svy;
    return -vn;
  }
  WP.step = function (dt) {
    const L = this.L; const n = Math.max(1, Math.ceil(dt / 0.0021)); const h = dt / n;
    for (let s = 0; s < n; s++) this.sub(h);
  };
  WP.sub = function (h) {
    const L = this.L; this.t += h;
    for (const m of L.wind) m.a += m.w * h;
    for (const sp of L.spinners) sp.a += sp.w * h;
    for (const wg of L.wings) { const d = wg.tgt - wg.a; const mx = 11 * h; wg.wv = Math.abs(d) < mx ? d / h : Math.sign(d) * 11; wg.a += Math.abs(d) < mx ? d : Math.sign(d) * mx; }
    const balls = this.balls;
    for (let i = balls.length - 1; i >= 0; i--) {
      const b = balls[i];
      if (b.dead) continue;
      b.px = b.x; b.py = b.y; b.age += h;
      b.vy += GRAV * h; if (this.wind && b.y > 60) b.vx += this.wind * h;
      const sp = Math.hypot(b.vx, b.vy); if (sp > 1500) { b.vx *= 1500 / sp; b.vy *= 1500 / sp; }
      b.x += b.vx * h; b.y += b.vy * h;
      // static colliders
      const cx = Math.floor(b.x / CELL), cy = Math.floor(b.y / CELL);
      if (cx >= 0 && cy >= 0 && cx < this.cols && cy < this.rows) {
        const cell = this.grid[cy * this.cols + cx];
        if (cell) for (let k = 0; k < cell.length; k++) {
          const o = cell[k];
          if (o.k === 'p') { const vn = hit(this, b, o.x, o.y, o.r, o.e, 0, 0, o.j); if (vn) { o.lit = this.t; if (vn > 140) this.ticks++; if (o.hook && this.hooks.pin) this.hooks.pin(b, o, vn); } }
          else { const q = closest(b.x, b.y, o.x1, o.y1, o.x2, o.y2); hit(this, b, q[0], q[1], o.th, o.e, 0, 0, 0.02); }
        }
      }
      for (const lid of L.lids) if (lid.on) { const q = closest(b.x, b.y, lid.x1, lid.y1, lid.x2, lid.y2); hit(this, b, q[0], q[1], lid.th, lid.e, 0, 0, 0); }
      for (const m of L.wind) { const dx = b.x - m.x, dy = b.y - m.y; if (dx * dx + dy * dy < (m.r + BR + 1) ** 2) { const d = Math.hypot(dx, dy) || 1; hit(this, b, m.x, m.y, m.r, m.e, -m.w * m.r * dy / d, m.w * m.r * dx / d, 0.25); m.lit = this.t; } }
      for (const sp of L.spinners) {
        if (Math.abs(b.x - sp.x) > sp.len + 8 || Math.abs(b.y - sp.y) > sp.len + 8) continue;
        for (let a = 0; a < sp.arms; a++) {
          const an = sp.a + a * Math.PI * 2 / sp.arms; const ex = sp.x + Math.cos(an) * sp.len, ey = sp.y + Math.sin(an) * sp.len;
          const q = closest(b.x, b.y, sp.x, sp.y, ex, ey);
          hit(this, b, q[0], q[1], 2, 0.4, -sp.w * (q[1] - sp.y), sp.w * (q[0] - sp.x), 0.1);
        }
        hit(this, b, sp.x, sp.y, 4, 0.4, 0, 0, 0.2);
      }
      for (const wg of L.wings) {
        const ex = wg.px + Math.cos(wg.a) * wg.len, ey = wg.py + Math.sin(wg.a) * wg.len;
        const q = closest(b.x, b.y, wg.px, wg.py, ex, ey);
        const w = wg.wv || 0; hit(this, b, q[0], q[1], 2.2, 0.3, -w * (q[1] - wg.py), w * (q[0] - wg.px), 0);
      }
      // walls
      if (L.arc) {
        if (b.y < CY) {
          const dx = b.x - CX, dy = b.y - CY; const d = Math.hypot(dx, dy);
          if (d > R - BR) {
            const ux = dx / d, uy = dy / d; b.x = CX + ux * (R - BR); b.y = CY + uy * (R - BR);
            const vn = b.vx * ux + b.vy * uy; if (vn > 0) { b.vx -= 1.1 * vn * ux; b.vy -= 1.1 * vn * uy; b.vx *= 0.9994; b.vy *= 0.9994; }
          }
        } else {
          if (b.x < 10 + BR) { b.x = 10 + BR; if (b.vx < 0) b.vx = -b.vx * 0.3; }
          if (b.x > W - 10 - BR) { b.x = W - 10 - BR; if (b.vx > 0) b.vx = -b.vx * 0.3; }
        }
      }
      if (L.box) {
        const bx = L.box;
        if (b.x < bx[0] + BR) { b.x = bx[0] + BR; if (b.vx < 0) b.vx = -b.vx * 0.35; }
        if (b.x > bx[2] - BR) { b.x = bx[2] - BR; if (b.vx > 0) b.vx = -b.vx * 0.35; }
        if (b.y < bx[1] + BR) { b.y = bx[1] + BR; if (b.vy < 0) b.vy = -b.vy * 0.35; }
      }
      // pockets
      for (const pk of L.pockets) {
        if (!pk.open) continue;
        if (b.py < pk.y && b.y >= pk.y && b.x > pk.x0 && b.x < pk.x1) { b.dead = true; this.hooks.pocket && this.hooks.pocket(b, pk); break; }
      }
      if (b.dead) { balls.splice(i, 1); continue; }
      for (const sn of L.sensors) {
        if (sn.off) continue;
        const dx = b.x - sn.x, dy = b.y - sn.y;
        if (dx * dx + dy * dy < sn.r * sn.r) { this.hooks.sensor && this.hooks.sensor(b, sn); if (b.dead) break; }
      }
      if (b.dead) { balls.splice(i, 1); continue; }
      // exits
      const floor = L.box ? L.box[3] : H - 14;
      if (b.y > floor) { b.dead = true; balls.splice(i, 1); this.hooks.drain && this.hooks.drain(b); continue; }
      if (L.lane && b.x < GUIDE_X - 2 && b.y > CY + 30 && b.vy > 0 && b.left) { b.dead = true; balls.splice(i, 1); this.hooks.foul && this.hooks.foul(b); continue; }
      if (L.lane && b.x < GUIDE_X - 2 && b.y < CY) b.left = true;
      const v2 = b.vx * b.vx + b.vy * b.vy; b.still = v2 < 400 ? b.still + h : 0;
      if (b.still > 1.2) { b.vx += (this.rng() - 0.5) * 160; b.vy -= 60; b.still = 0; } // nudge a ball resting on a pin pair
      if (b.age > 25) { b.dead = true; balls.splice(i, 1); this.hooks.drain && this.hooks.drain(b); continue; }
    }
    // ball to ball
    if (balls.length > 1) {
      for (let i = 0; i < balls.length; i++) for (let j = i + 1; j < balls.length; j++) {
        const a = balls[i], c = balls[j]; const dx = c.x - a.x, dy = c.y - a.y; const d2 = dx * dx + dy * dy;
        if (d2 >= 4 * BR * BR || d2 < 1e-9) continue;
        const d = Math.sqrt(d2), nx = dx / d, ny = dy / d, pen = (2 * BR - d) / 2;
        a.x -= nx * pen; a.y -= ny * pen; c.x += nx * pen; c.y += ny * pen;
        const rv = (c.vx - a.vx) * nx + (c.vy - a.vy) * ny; if (rv >= 0) continue;
        const imp = -rv * 0.9; a.vx -= nx * imp; a.vy -= ny * imp; c.vx += nx * imp; c.vy += ny * imp;
      }
    }
  };

  // ===================================================================== board layouts
  // Standard screen board: round top, launch lane on the left, a framed screen in the middle with a warp
  // and a stage that drops onto the start pocket, a left "path" rail into the centre, a right-hand route
  // to the electric chucker and the attacker (both only reachable by shooting hard, over the top).
  function screenBoard(seed, o = {}) {
    const rng = mulberry(seed); const L = new Layout();
    // lane guide
    L.seg(GUIDE_X, CY + 18, GUIDE_X, H - 4, { e: 0.3, th: 1.5 });
    L.seg(GUIDE_X, CY + 18, GUIDE_X + 5, CY + 6, { e: 0.3 });
    // screen frame (balls bounce around it)
    const F = L.frame = { x0: 128, y0: 82, x1: 292, y1: 262 };
    L.poly([[F.x0 - 4, 102], [CX, 72], [F.x1 + 4, 102]], { e: 0.35 });
    L.seg(F.x0 - 4, 102, F.x0 - 4, F.y1, { e: 0.3 }); L.seg(F.x1 + 4, 102, F.x1 + 4, F.y1, { e: 0.3 });
    L.seg(F.x0 - 4, F.y1, F.x1 + 4, F.y1, { e: 0.3 });
    // warp mouth on the frame's left side; ball reappears on the stage
    const wy = o.warpY || 222;
    L.sensor('warp', F.x0 - 9, wy, 4.2);
    // pins down the frame's left side knock most frame-huggers away from the warp
    for (let y = 122; y < wy - 16; y += 22) L.pin(F.x0 - 9 - ((y / 22) % 2 ? 0 : 3), y, { j: 0.3 });
    L.pin(F.x0 - 19, wy - 9, { j: 0.12 });
    // stage: shallow bowl under the screen with a centre drop
    const sy = F.y1 + 14; L.stage = { y: sy };
    L.poly([[F.x0 + 6, sy - 9], [F.x0 + 10, sy - 2], [CX - 9, sy + 7]], { e: 0.15 });
    L.poly([[CX + 9, sy + 7], [F.x1 - 10, sy - 2], [F.x1 - 6, sy - 9]], { e: 0.15 });
    // start pocket ("heso") with its two guard pins
    const hy = o.hesoY || 368;
    L.heso = L.pocket('heso', CX, hy, 12, { kind: 'heso' });
    L.pin(CX - 9, hy - 12, { j: 0.08 }); L.pin(CX + 9, hy - 12, { j: 0.08 });
    L.pin(CX - 17, hy - 24, { j: 0.2 }); L.pin(CX + 17, hy - 24, { j: 0.2 }); L.pin(CX, hy - 34, { j: 0.3 });
    // left path rail toward the centre, and a short catch rail on the right that turns balls outward
    L.pinLine(36, o.railY || 312, 168, (o.railY || 312) + 40, 5.5);
    L.pinLine(300, 300, 330, 312, 7.5);
    // windmills
    L.wheel(70, o.wheelY || 238, 7);
    L.wheel(352, 236, -6);
    // side pockets
    L.pocket('side', 66, 452, 13, { kind: 'side' });
    L.pocket('side2', 258, 492, 12, { kind: 'side' });
    // right route: electric chucker then the attacker
    L.pinLine(405, 352, 395, 378, 7.5);
    L.chucker = L.pocket('chucker', 386, 392, 18, { kind: 'chucker', open: false, lid: true, tilt: -6 });
    L.pinLine(406, 405, 372, 436, 7.5);
    L.attacker = L.pocket('attacker', 338, 476, 44, { kind: 'attacker', open: false, lid: true, tilt: -9, depth: 5 });
    L.pinLine(404, 440, 380, 462, 7.5);
    L.pin(312, 462); L.pin(300, 450);
    // return rubber: knocks wall-riders off the right wall into the right field
    L.seg(W - 10, 196, W - 24, 214, { e: 0.55 }); L.seg(W - 10, 300, W - 20, 312, { e: 0.5 });
    // chaos feature (per machine)
    if (o.chaos) o.chaos(L, rng);
    // bottom deflectors toward the out hole
    L.poly([[GUIDE_X, 560], [180, 588]], { e: 0.2 }); L.poly([[W - 10, 560], [240, 588]], { e: 0.2 });
    // pin fields
    const F2 = F; const nearRoof = (x, y) => Math.hypot(x - (F.x0 - 4), y - 102) < 16 || Math.hypot(x - (F.x1 + 4), y - 102) < 16;
    const inHesoZone = (x, y) => Math.abs(x - CX) < 30 && y > hy - 42 && y < hy + 16;
    const railY = (x) => (o.railY || 312) + (x - 36) * 40 / 132;
    L.field(36, 114, 100, 296, o.dx || 16, o.dy || 15, rng, (x, y) => (Math.hypot(x - 70, y - (o.wheelY || 238)) < 20) || (x < 44 && y > 260) || y > railY(x) - 12 || nearRoof(x, y));
    L.field(306, 402, 100, 290, o.dx || 16, o.dy || 15, rng, (x, y) => Math.hypot(x - 352, y - 236) < 20 || nearRoof(x, y) || (x > 386 && y > 186 && y < 222));
    // top arc pins
    for (let a = 196; a <= 344; a += 7) {
      const t = a * Math.PI / 180; const x = CX + Math.cos(t) * (R - 22), y = CY + Math.sin(t) * (R - 22);
      if (x > F2.x0 - 26 && x < F2.x1 + 26) continue; if (!L.near(x, y, 9)) L.pin(x, y, { j: 0.2 });
    }
    // lower field: left, centre and right
    L.field(38, 196, railY(60) + 24, 548, o.ldx || 19, o.ldy || 17, rng, (x, y) => y < railY(x) + 14 || inHesoZone(x, y));
    L.field(224, 300, sy + 24, 548, 19, 17, rng, (x, y) => inHesoZone(x, y) || (x > 296 && y > 440));
    L.field(150, 270, sy + 22, hy - 44, 18, 14, rng, (x, y) => inHesoZone(x, y));
    L.field(312, 400, 330, 386, 18, 16, rng, (x, y) => y > 380 && x > 360);
    L.field(318, 360, 500, 548, 19, 17, rng, null);
    return L;
  }

  // Hanemono tower board: no screen. A tower in the middle with two wings over its mouth.
  // Chuckers flip the wings open; a ball caught by them falls into the tower, where a spinner
  // decides whether it finds the V pocket.
  function towerBoard(seed) {
    const rng = mulberry(seed); const L = new Layout();
    L.seg(GUIDE_X, CY + 18, GUIDE_X, H - 4, { e: 0.3, th: 1.5 });
    L.seg(GUIDE_X, CY + 18, GUIDE_X + 5, CY + 6, { e: 0.3 });
    const T = L.tower = { x0: 158, y0: 176, x1: 262, y1: 340, mx: CX, my: 172 };
    // tower body
    L.poly([[T.x0, 188], [CX - 13, 176]], { e: 0.3 }); L.poly([[CX + 13, 176], [T.x1, 188]], { e: 0.3 });
    L.seg(T.x0, 188, T.x0, T.y1, { e: 0.3 }); L.seg(T.x1, 188, T.x1, T.y1, { e: 0.3 }); L.seg(T.x0, T.y1, T.x1, T.y1, { e: 0.3 });
    L.tower.mouth = L.pocket('tower', CX, 178, 22, { kind: 'tower', depth: 4 });
    // wings: closed = upright, open = splayed out to catch
    L.wing(CX - 13, 172, 32, -Math.PI / 2 + 0.44, -Math.PI + 0.85);
    L.wing(CX + 13, 172, 32, -Math.PI / 2 - 0.44, -0.85);
    // chuckers that flip the wings
    L.pocket('c1L', 108, 410, 11, { kind: 'c1' }); L.pin(108, 388, { j: 0.3 });
    L.pocket('c1R', 312, 410, 11, { kind: 'c1' }); L.pin(312, 388, { j: 0.3 });
    L.pocket('c2', CX, 392, 13, { kind: 'c2' });
    L.pin(CX - 9, 380, { j: 0.08 }); L.pin(CX + 9, 380, { j: 0.08 });
    L.pin(108 - 9, 398); L.pin(108 + 9, 398); L.pin(312 - 9, 398); L.pin(312 + 9, 398);
    // bell pocket (chaos)
    L.pocket('bell', 82, 300, 11, { kind: 'chaos' }); L.pin(82, 278, { j: 0.3 });
    L.pin(82 - 9, 288); L.pin(82 + 9, 288);
    L.wheel(74, 214, 6); L.wheel(346, 214, -6);
    L.seg(W - 10, 196, W - 24, 214, { e: 0.55 }); L.seg(W - 10, 300, W - 20, 312, { e: 0.5 });
    L.pinLine(300, 300, 344, 320, 7.5);
    // tower roof funnel pins: steer balls toward the mouth
    L.pinLine(120, 128, 160, 146, 7.5); L.pinLine(300, 128, 260, 146, 7.5);
    L.poly([[GUIDE_X, 560], [180, 588]], { e: 0.2 }); L.poly([[W - 10, 560], [240, 588]], { e: 0.2 });
    const inTower = (x, y) => x > T.x0 - 10 && x < T.x1 + 10 && y > 120 && y < T.y1 + 12;
    L.field(36, 400, 70, 560, 17, 16, rng, (x, y) => inTower(x, y) || (Math.abs(x - CX) < 40 && y < 130 && y > 60) || Math.hypot(x - 74, y - 214) < 20 || Math.hypot(x - 346, y - 214) < 20);
    // the tower interior is its own little world
    const I = new Layout({ arc: false, lane: false, box: [0, 0, 100, 170] });
    I.pin(36, 30, { j: 0.3 }); I.pin(64, 30, { j: 0.3 }); I.pin(50, 42, { j: 0.3 });
    I.spinner(50, 82, 25, 3.1, 3);
    I.poly([[0, 108], [30, 128]], { e: 0.2 }); I.poly([[100, 108], [70, 128]], { e: 0.2 });
    I.pin(50, 138, { j: 0.3 }); I.pin(40, 150, { j: 0.2 }); I.pin(60, 150, { j: 0.2 });
    I.pocket('vout', 22, 162, 30, { kind: 'out', depth: 8 }); I.pocket('V', 50, 162, 12, { kind: 'V', depth: 8 }); I.pocket('vout2', 78, 162, 30, { kind: 'out', depth: 8 });
    I.seg(0, 168, 100, 168, { e: 0.1 });
    L.inner = I;
    return L;
  }

  // ===================================================================== machine specs
  // odds: start-pocket jackpot odds (1 in N). rushOdds/st: rush (ST) odds and spins.
  // rushIn: share of first hits that go into rush. rounds: [[rounds, weight]...] for first hits,
  // rushRounds for hits during rush. attPay: balls per attacker entry (cap per round).
  const SPECS = {
    'pachi-coral': {
      kind: 'digital', odds: 39, rushOdds: 9, st: 7, rushIn: 0.5,
      rounds: [[4, 70], [8, 30]], rushRounds: [[4, 50], [8, 40], [12, 10]], attPay: 4, attCap: 9,
      hesoPay: 1, sidePay: 5, chuckPay: 1, gold: 1 / 60, jit: 0.006,
      chaos: { pay: 2, spawn: 3, hold: true, label: 'Pearl clam' },
      build: () => screenBoard(11, {
        chaos(L) { L.chaosPk = L.pocket('chaos', 112, 420, 13, { kind: 'chaos' }); L.pin(112 - 9, 408); L.pin(112 + 9, 408); }
      })
    },
    'pachi-seraph': {
      kind: 'digital', odds: 69, rushOdds: 16, st: 22, rushIn: 0.6,
      rounds: [[3, 40], [10, 60]], rushRounds: [[10, 75], [3, 25]], attPay: 5, attCap: 10,
      hesoPay: 1, sidePay: 5, chuckPay: 1, gold: 1 / 70, jit: 0.006,
      chaos: { pay: 3, spawn: 2, hold: true, berserk: 1 / 8, berserkSpawn: 7, label: 'Core breach' },
      build: () => screenBoard(23, {
        chaos(L) { L.chaosPk = L.pocket('chaos', 156, 326, 11, { kind: 'chaos' }); }
      })
    },
    'pachi-fist': {
      kind: 'digital', odds: 99, rushOdds: 20, st: 34, rushIn: 0.5,
      rounds: [[3, 55], [10, 45]], rushRounds: [[10, 85], [16, 15]], attPay: 4, attCap: 9,
      hesoPay: 1, sidePay: 5, chuckPay: 1, gold: 1 / 80, jit: 0.007,
      chaos: { pin: true, p: 1 / 9, spawn: 5, label: 'Pressure point' },
      build: () => screenBoard(47, {
        chaos(L) { L.chaosPin = L.pin(96, 196, { r: 3.2, j: 0.5, hook: true, chaos: true }); }
      })
    },
    'pachi-hollow': {
      kind: 'digital', odds: 49, rushOdds: 14, st: 15, rushIn: 0.55,
      rounds: [[4, 50], [10, 50]], rushRounds: [[10, 60], [4, 40]], attPay: 4, attCap: 10,
      hesoPay: 1, sidePay: 5, chuckPay: 1, gold: 1 / 66, jit: 0.006,
      chaos: { sensor: true, spawn: 3, pay: 0, hold: true, wind: true, label: 'The broadcast' },
      build: () => screenBoard(83, {
        wheelY: 246,
        chaos(L) { L.chaosSn = L.sensor('chaos', 176, 448, 7); L.pin(166, 438); L.pin(186, 438); }
      })
    },
    'pachi-heist': {
      kind: 'digital', odds: 79, rushOdds: 12, st: 12, rushIn: 0.5,
      rounds: [[4, 60], [10, 40]], rushRounds: [[10, 55], [4, 45]], attPay: 4, attCap: 9,
      hesoPay: 1, sidePay: 5, chuckPay: 1, gold: 1 / 60, jit: 0.006,
      chaos: { pay: 2, spawn: 4, hold: true, label: 'Safe cracked' },
      build: () => screenBoard(131, {
        railY: 306,
        chaos(L) { L.chaosPk = L.pocket('chaos', 150, 500, 13, { kind: 'chaos' }); L.pin(150 - 9, 488); L.pin(150 + 9, 488); }
      })
    },
    'pachi-tower': {
      kind: 'hane', c1Pay: 3, c2Pay: 4, attPay: 5, roundCycles: 12, roundCap: 6, maxRounds: 8,
      wingOpen: 0.14, wingShut: 0.3, roundOpen: 0.85, roundShut: 0.45, gold: 1 / 60, jit: 0.007,
      chaos: { pay: 2, spawn: 2, label: 'Bell tolls' },
      build: () => towerBoard(7)
    }
  };

  // ===================================================================== game
  function Game(spec, opts = {}) {
    this.s = spec; this.rng = opts.rng || Math.random; this.pace = 1;
    this.L = spec.build();
    this.w = new World(this.L, this.rng, this.worldHooks());
    if (this.L.inner) this.iw = new World(this.L.inner, this.rng, this.innerHooks());
    this.tray = 0; this.t = 0; this.mode = 'normal'; this.holds = []; this.cholds = []; this.spin = null; this.ev = [];
    this.stLeft = 0; this.round = null; this.hot = 0; this.hesoT = []; this.chuckT = 0; this.wingQ = 0; this.wingT = 0; this.wingOpen = false;
    this.stats = { fired: 0, paid: 0, heso: 0, spins: 0, hits: 0, foul: 0, chaos: 0, free: 0, biggest: 0, chain: 0 };
    this.chain = 0; this.chainPaid = 0; this.windT = 0;
  }
  const GP = Game.prototype;
  GP.emit = function (e) { e.at = this.t; this.ev.push(e); if (this.ev.length > 400) this.ev.splice(0, 200); };
  GP.pay = function (n, why, b) {
    if (b && b.gold) n *= 2;
    this.tray += n; this.stats.paid += n; this.chainPaid += n;
    this.emit({ t: 'pay', n, why, x: b ? b.x : CX, y: b ? b.y : 400 });
  };
  GP.inPlay = function () { return this.w.balls.length + (this.iw ? this.iw.balls.length : 0); };
  GP.busy = function () { return this.inPlay() > 0 || !!this.spin || this.holds.length > 0 || this.cholds.length > 0 || this.mode !== 'normal'; };
  // power 0..1, tension 0..1 (spring tension widens the scatter)
  GP.fire = function (power, tension = 0) {
    if (this.tray <= 0) return null;
    this.tray--; this.stats.fired++;
    const s = this.s; const sig = s.jit * (1 + 2.6 * tension);
    const v = (VMIN + (VMAX - VMIN) * Math.max(0, Math.min(1, power))) * (1 + gauss(this.rng) * sig);
    const gold = this.rng() < s.gold * (this.hot > this.t ? 3 : 1);
    const b = this.w.add(LANE_X, H - 26, (this.rng() - 0.5) * 6, -v, { gold, fired: true, pw: power });
    if (gold) this.emit({ t: 'gold' });
    return b;
  };
  GP.spawnFree = function (n, x, y, spread) {
    for (let i = 0; i < n; i++) {
      const a = -Math.PI / 2 + (this.rng() - 0.5) * (spread || 2.4);
      const sp = 160 + this.rng() * 220;
      const bx = x != null ? x : 60 + this.rng() * 300, by = y != null ? y : 70 + this.rng() * 20;
      this.w.add(bx, by, Math.cos(a) * sp, Math.sin(a) * sp, { free: true, left: true });
    }
    this.stats.free += n;
  };
  GP.worldHooks = function () {
    const g = this;
    return {
      pocket(b, pk) { g.onPocket(b, pk); },
      sensor(b, sn) {
        if (sn.id === 'warp') { b.x = g.L.frame.x0 + 12; b.y = g.L.stage.y - 14; b.vx = 70 + g.rng() * 150; b.vy = 0; g.emit({ t: 'warp' }); return; }
        if (sn.id === 'chaos') { if (b.sens) return; b.sens = true; g.chaos(b); }
      },
      pin(b, pin, vn) { if (pin.chaos && vn > 120 && g.rng() < g.s.chaos.p) g.chaos(b); },
      drain(b) { g.emit({ t: 'drain', x: b.x }); },
      foul(b) { g.tray++; g.stats.foul++; g.emit({ t: 'foul' }); }
    };
  };
  GP.innerHooks = function () {
    const g = this;
    return {
      pocket(b, pk) {
        if (pk.kind === 'V') { g.emit({ t: 'V' }); if (g.mode === 'round') g.round.cont = true; else g.startHaneRound(); }
        else g.emit({ t: 'vout' });
      },
      drain() {}
    };
  };
  GP.chaos = function (b) {
    const c = this.s.chaos; this.stats.chaos++;
    let n = c.spawn; let big = false;
    if (c.berserk && this.rng() < c.berserk) { n = c.berserkSpawn; big = true; }
    if (c.pay) this.pay(c.pay, 'chaos', b);
    if (c.pin) this.spawnFree(n, b.x, b.y, 3.6); else if (this.s.kind === 'hane') this.spawnFree(n, CX + (this.rng() - 0.5) * 60, 96, 1.2); else this.spawnFree(n);
    if (c.wind) { this.w.wind = (this.rng() < 0.5 ? -1 : 1) * (380 + this.rng() * 200); this.windT = this.t + 2.2; }
    if (c.hold) this.addHold(false, b && b.gold);
    this.emit({ t: 'chaos', n, big, x: b.x, y: b.y });
  };
  GP.addHold = function (rush, gold) {
    const q = rush ? this.cholds : this.holds;
    if (q.length >= 4) return false;
    const lamp = this.preLamp(gold);
    q.push({ gold: !!gold, lamp }); this.emit({ t: 'hold', rush, lamp });
    return true;
  };
  // hold colour is decided now but the hit is decided at spin time: colour only shifts the odds it shows
  GP.preLamp = function (gold) { if (gold) return 'gold'; const r = this.rng(); return r < 0.04 ? 'red' : r < 0.14 ? 'green' : 'blue'; };
  GP.onPocket = function (b, pk) {
    const s = this.s;
    this.emit({ t: 'pk', kind: pk.kind, id: pk.id, pw: b.pw, x: b.x, y: pk.y, gold: !!b.gold });
    switch (pk.kind) {
      case 'heso': {
        this.stats.heso++;
        this.hesoT.push(this.t); this.hesoT = this.hesoT.filter((x) => x > this.t - 7);
        if (this.hesoT.length >= 3 && this.hot < this.t) { this.hot = this.t + 20; this.emit({ t: 'hot' }); }
        this.pay(s.hesoPay * (this.hot > this.t ? 2 : 1), 'heso', b);
        this.addHold(false, b.gold); this.emit({ t: 'heso', gold: b.gold }); break;
      }
      case 'chucker': this.pay(s.chuckPay, 'chucker', b); this.addHold(true, b.gold); break;
      case 'side': this.pay(s.sidePay, 'side', b); break;
      case 'attacker': {
        this.pay(s.attPay, 'attacker', b);
        if (this.round) { this.round.n++; this.emit({ t: 'count', n: this.round.n }); }
        break;
      }
      case 'chaos': this.chaos(b); break;
      case 'c1': this.pay(s.c1Pay, 'chucker', b); this.wingQ += 1; this.emit({ t: 'c1' }); break;
      case 'c2': this.pay(s.c2Pay, 'chucker', b); this.wingQ += 2; this.emit({ t: 'c2' }); break;
      case 'tower': {
        this.iw.add(50 + (this.rng() - 0.5) * 8, 6, (this.rng() - 0.5) * 60, 40, { gold: b.gold });
        if (this.mode === 'round') { this.pay(s.attPay, 'tower', b); this.round.n++; this.emit({ t: 'count', n: this.round.n }); }
        this.emit({ t: 'tower' }); break;
      }
    }
  };
  GP.setPocket = function (pk, open) { if (!pk || pk.open === open) return; pk.open = open; if (pk.lidRef) pk.lidRef.on = !open; this.emit({ t: open ? 'open' : 'shut', id: pk.id }); };

  // ---------- lottery ----------
  const REACH_HIT = [[1, 12], [2, 45], [3, 43]], REACH_MISS = [[1, 76], [2, 21], [3, 3]];
  GP.startSpin = function () {
    const s = this.s; const rush = this.mode === 'rush';
    const h = (rush && this.cholds.length) ? this.cholds.shift() : this.holds.length ? this.holds.shift() : null;
    if (!h) return;
    let odds = rush ? s.rushOdds : s.odds; if (h.gold) odds /= 4; if (h.lamp === 'red') odds /= 1; // lamps are cosmetic hints
    const hit = this.rng() < 1 / odds;
    let reach = 0;
    if (hit) reach = wpick(this.rng, REACH_HIT);
    else if (h.gold || this.rng() < (rush ? 0.12 : 0.16)) reach = wpick(this.rng, REACH_MISS);
    if (h.gold && reach < 2) reach = 2;
    // lamp hints: red / gold more likely on hits (rewrite the lamp on the hold being spun)
    if (hit && !h.gold && this.rng() < 0.35) h.lamp = this.rng() < 0.6 ? 'red' : 'green';
    // odd-number jackpots go into rush
    const rushNext = hit ? (rush ? true : this.rng() < s.rushIn) : false;
    let d1 = 1 + Math.floor(this.rng() * 9);
    if (hit) { const pool = rushNext ? [1, 3, 5, 7, 9] : [2, 4, 6, 8]; d1 = pool[Math.floor(this.rng() * pool.length)]; }
    let d2 = d1, d3 = d1;
    if (!reach) { d2 = 1 + Math.floor(this.rng() * 9); if (d2 === d1) d2 = (d1 % 9) + 1; d3 = 1 + Math.floor(this.rng() * 9); }
    else if (!hit) { d3 = (d1 + (this.rng() < 0.6 ? (this.rng() < 0.5 ? 1 : 8) : 1 + Math.floor(this.rng() * 8))) % 9 || 9; if (d3 === d1) d3 = (d1 % 9) + 1; }
    const P = this.pace; const base = rush ? 1.3 : 3.0;
    const dur = (reach === 0 ? base : rush ? [0, 3.2, 4.6, 6][reach] : [0, 6.5, 9.5, 12.5][reach]) * P;
    if (rush) this.stLeft = Math.max(0, this.stLeft - 1);
    this.stats.spins++;
    this.spin = { t0: this.t, dur, hit, reach, digits: [d1, d2, d3], rush, rushNext, gold: h.gold, lamp: h.lamp, st: this.stLeft, id: this.stats.spins };
    this.emit({ t: 'spin', spin: this.spin });
  };
  GP.endSpin = function () {
    const sp = this.spin; this.spin = null;
    this.emit({ t: 'spinEnd', spin: sp });
    if (sp.hit) return this.jackpot(sp.rush, sp.rushNext);
    if (sp.rush && this.stLeft <= 0) this.endRush();
  };
  GP.jackpot = function (fromRush, rushNext) {
    const s = this.s; this.stats.hits++;
    const rounds = wpick(this.rng, fromRush ? s.rushRounds : s.rounds);
    if (!fromRush) { this.chain = 0; this.chainPaid = 0; }
    this.chain++;
    this.mode = 'fanfare'; this.fanT = this.t + (this.s.trigger ? 6 : 3.4) * this.pace;
    this.round = { i: 0, total: rounds, n: 0, t0: 0, open: false, rushNext, fromRush };
    this.emit({ t: 'jackpot', rounds, rushNext, fromRush, chain: this.chain });
  };
  GP.bonus = function (n, why) { this.pay(n, why || 'bonus'); };
  GP.squeeze = function () { if (this.mode === 'fanfare') this.fanT = Math.min(this.fanT, this.t + 0.2); };
  GP.endRush = function () { this.mode = 'normal'; this.setPocket(this.L.chucker, false); this.emit({ t: 'rushEnd', chain: this.chain, paid: this.chainPaid }); this.stats.biggest = Math.max(this.stats.biggest, this.chainPaid); };
  GP.startHaneRound = function () {
    if (this.mode === 'round') return;
    this.stats.hits++; this.chain = 0; this.chainPaid = 0;
    this.mode = 'round'; this.round = { i: 1, total: this.s.maxRounds, n: 0, cyc: 0, cont: false, t0: this.t, phase: 'open', pt: this.t };
    this.emit({ t: 'jackpot', rounds: this.s.maxRounds, hane: true }); this.emit({ t: 'round', i: 1 });
  };

  GP.update = function (dt) {
    this.t += dt;
    this.w.step(dt); if (this.iw) this.iw.step(dt);
    if (this.windT && this.t > this.windT) { this.w.wind = 0; this.windT = 0; }
    if (this.s.kind === 'hane') return this.updateHane();
    const s = this.s, L = this.L;
    if (this.mode === 'normal' || this.mode === 'rush') {
      if (this.spin && this.t >= this.spin.t0 + this.spin.dur) this.endSpin();
      if (!this.spin && (this.mode === 'normal' || this.mode === 'rush') && (this.holds.length || this.cholds.length)) this.startSpin();
      if (this.mode === 'rush') {
        // electric chucker cycles open while rush runs
        const ph = (this.t - this.chuckT) % 2.2; this.setPocket(L.chucker, ph < 1.7);
      }
    } else if (this.mode === 'fanfare') {
      if (this.t >= this.fanT) { this.mode = 'round'; this.nextRound(); }
    } else if (this.mode === 'round') {
      const r = this.round;
      if (r.open) {
        if (r.n >= s.attCap || this.t - r.t0 > 26) { r.open = false; r.gap = this.t + 1.4 * this.pace; this.setPocket(L.attacker, false); this.emit({ t: 'roundEnd', i: r.i }); }
      } else if (this.t >= r.gap) this.nextRound();
    }
  };
  GP.nextRound = function () {
    const r = this.round; const L = this.L;
    if (r.i >= r.total) {
      this.setPocket(L.attacker, false);
      this.stats.biggest = Math.max(this.stats.biggest, this.chainPaid);
      if (r.rushNext) { this.mode = 'rush'; this.stLeft = this.s.st; this.chuckT = this.t; this.emit({ t: 'rush', st: this.stLeft, chain: this.chain }); }
      else { this.mode = 'normal'; this.emit({ t: 'roundsDone', chain: this.chain, paid: this.chainPaid }); }
      this.round = null; return;
    }
    r.i++; r.n = 0; r.t0 = this.t; r.open = true; this.setPocket(L.attacker, true); this.emit({ t: 'round', i: r.i, total: r.total });
  };
  GP.updateHane = function () {
    const s = this.s; const [wl, wr] = this.L.wings;
    const setW = (o) => { if (this.wingOpen === o) return; this.wingOpen = o; wl.tgt = o ? wl.openA : wl.closedA; wr.tgt = o ? wr.openA : wr.closedA; this.emit({ t: o ? 'wingOpen' : 'wingShut' }); };
    if (this.mode === 'round') {
      const r = this.round; const P = this.pace;
      if (r.phase === 'open' && this.t - r.pt > s.roundOpen * P) { r.phase = 'shut'; r.pt = this.t; r.cyc++; }
      else if (r.phase === 'shut' && this.t - r.pt > s.roundShut * P) {
        if (r.cyc >= s.roundCycles || r.n >= s.roundCap) r.phase = 'drain';
        else { r.phase = 'open'; r.pt = this.t; }
      }
      if (r.phase === 'open' && r.n >= s.roundCap) { r.phase = 'drain'; }
      setW(r.phase === 'open');
      if (r.phase === 'drain' && this.iw.balls.length === 0 && this.t - r.pt > 0.6) {
        if (r.cont && r.i < r.total) { r.i++; r.n = 0; r.cyc = 0; r.cont = false; r.phase = 'open'; r.pt = this.t; this.chain = r.i; this.emit({ t: 'round', i: r.i }); }
        else { this.mode = 'normal'; this.stats.biggest = Math.max(this.stats.biggest, this.chainPaid); this.emit({ t: 'roundsDone', rounds: r.i, paid: this.chainPaid }); this.round = null; this.wingQ = 0; setW(false); }
      }
      return;
    }
    // normal: wing flips queued by the chuckers
    if (this.wingT && this.t < this.wingT) return;
    if (this.wingOpen) { setW(false); this.wingT = this.t + s.wingShut * this.pace; return; }
    if (this.wingQ > 0) { this.wingQ--; setW(true); this.wingT = this.t + s.wingOpen * this.pace; }
    else this.wingT = 0;
  };
  // Drain the UI events.
  GP.take = function () { const e = this.ev; this.ev = []; return e; };

  const API = { W, H, CX, CY, R, BR, LANE_X, GUIDE_X, SPECS, Game, World, Layout, mulberry, closest };
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
  else root.PachiEngine = API;
})(typeof window !== 'undefined' ? window : this);
