'use strict';

/* ---------- World: kawasan kampus isometrik 2.5D ---------- */
const shade = (hex, amt) => {
  const n = parseInt(hex.slice(1), 16), c = (v) => clamp(v + amt, 0, 255);
  return 'rgb(' + c(n >> 16) + ',' + c((n >> 8) & 255) + ',' + c(n & 255) + ')';
};

const World = {
  N: 14, OX: 480, OY: 190, W: 960, H: 668,
  canvas: null, g: null, dpr: 1, w: 0, h: 0, shown: 0,
  cam: { x: 480, y: 330, z: 1, tx: 480, ty: 330, tz: 1 },
  cache: {}, prev: null, fade: 1, time: 0, keys: {},
  light: { r: 255, g: 255, b: 255, a: 0 }, rain: false, drops: [], lastPhase: '',
  bikes: [], labelEls: [], floaterEls: new Map(),
  LIGHT: { pagi: [255, 190, 120, 0.1], siang: [255, 255, 255, 0], sore: [255, 110, 40, 0.2], malam: [8, 18, 50, 0.5] },

  buildings: [
    { gx: 8, gy: 8, w: 4, d: 4, h: 70, neon: true },                                   // BLOK A • KIOS UTAMA
    { gx: 1, gy: 8, w: 4, d: 4, h: 55, color: '#d9b38c', roof: '#7f5539' },            // BLOK B
    { gx: 1, gy: 1, w: 3, d: 3, h: 150, color: '#b8c4d6', roof: '#5c6b82' },           // AREA KOS
    { gx: 4, gy: 1, w: 2, d: 3, h: 100, color: '#cdb4db', roof: '#6d597a' },
    { gx: 9, gy: 1, w: 4, d: 3, h: 38, color: '#a8dadc', roof: '#457b9d' },            // GERBANG KAMPUS
    { gx: 9, gy: 4, w: 4, d: 2, h: 5, color: '#f2c94c', roof: '#f2c94c' }              // lahan SEGERA HADIR
  ],
  trees: [[5, 5], [5, 9], [5, 12], [13, 10], [3, 5], [12, 13], [5, 0]],
  districts: [
    { text: 'BLOK A • KIOS UTAMA', cls: '', gx: 10, gy: 10, gz: 95 },
    { text: 'GERBANG KAMPUS', cls: 'district--gerbang', gx: 11, gy: 2.5, gz: 60 },
    { text: 'PEREMPATAN', cls: 'district--perempatan', gx: 7, gy: 7, gz: 10 },
    { text: 'BLOK B', cls: 'district--b', gx: 3, gy: 10, gz: 80 },
    { text: 'AREA KOS', cls: 'district--kos', gx: 2.5, gy: 2.5, gz: 175 },
    { text: '🔒 SEGERA HADIR', cls: 'district--soon', gx: 11, gy: 5, gz: 22 }
  ],

  /* ---- Proyeksi isometrik: grid -> piksel dunia ---- */
  pt(gx, gy, gz = 0) { return { x: this.OX + (gx - gy) * 32, y: this.OY + (gx + gy) * 16 - gz }; },
  poly(g, pts, fill) {
    g.beginPath();
    pts.forEach((p, i) => (i ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y)));
    g.closePath(); g.fillStyle = fill; g.fill();
  },
  box(g, gx, gy, w, d, h, color, roof) {
    const p = (x, y, z) => this.pt(x, y, z);
    this.poly(g, [p(gx, gy + d, h), p(gx + w, gy + d, h), p(gx + w, gy + d, 0), p(gx, gy + d, 0)], shade(color, -18));
    this.poly(g, [p(gx + w, gy, h), p(gx + w, gy + d, h), p(gx + w, gy + d, 0), p(gx + w, gy, 0)], shade(color, -40));
    this.poly(g, [p(gx, gy, h), p(gx + w, gy, h), p(gx + w, gy + d, h), p(gx, gy + d, h)], roof ? shade(roof, 0) : shade(color, 14));
  },
  windows(g, b) {
    [['L', b.w], ['R', b.d]].forEach(([side, len]) => {
      const at = (u, z) => (side === 'L' ? this.pt(b.gx + u, b.gy + b.d, z) : this.pt(b.gx + b.w, b.gy + u, z));
      for (let u = 0.3; u < len - 0.5; u += 0.7) {
        for (let z = 18; z < b.h - 14; z += 24) {
          this.poly(g, [at(u, z), at(u + 0.35, z), at(u + 0.35, z + 12), at(u, z + 12)], 'rgba(255,238,170,0.8)');
        }
      }
    });
  },
  drawBuilding(g, b, pal) {
    this.box(g, b.gx, b.gy, b.w, b.d, b.h, b.color || pal.wall, b.roof || pal.roof);
    this.windows(g, b);
    if (b.neon) { // papan neon di dinding depan kios
      const y = b.gy + b.d;
      this.poly(g, [this.pt(b.gx + 1, y, b.h - 6), this.pt(b.gx + 3, y, b.h - 6), this.pt(b.gx + 3, y, b.h - 18), this.pt(b.gx + 1, y, b.h - 18)], '#ff4d6d');
    }
  },
  drawTree(g, gx, gy) {
    const p = this.pt(gx + 0.5, gy + 0.5);
    g.fillStyle = '#6d4c41'; g.fillRect(p.x - 2, p.y - 14, 4, 14);
    g.fillStyle = '#3f8f4f'; g.beginPath(); g.arc(p.x, p.y - 22, 13, 0, Math.PI * 2); g.fill();
  },

  /* ---- Lapisan statis per cabang (di-cache, digambar ulang hanya saat pindah cabang) ---- */
  renderLayer(i) {
    const c = document.createElement('canvas');
    c.width = this.W * 2; c.height = this.H * 2;
    const g = c.getContext('2d'); g.scale(2, 2);
    const pal = CONFIG.branches[i].pal;
    for (let gx = 0; gx < this.N; gx++) {
      for (let gy = 0; gy < this.N; gy++) {
        const road = (gx >= 6 && gx < 8) || (gy >= 6 && gy < 8);
        const color = road ? pal.road : ((gx + gy) % 2 ? pal.ground : shade(pal.ground, -8));
        this.poly(g, [this.pt(gx, gy), this.pt(gx + 1, gy), this.pt(gx + 1, gy + 1), this.pt(gx, gy + 1)], color);
        if (road && gy === 7 && (gx < 6 || gx >= 8)) {
          this.poly(g, [this.pt(gx + 0.25, 6.95), this.pt(gx + 0.75, 6.95), this.pt(gx + 0.75, 7.05), this.pt(gx + 0.25, 7.05)], 'rgba(255,255,255,0.7)');
        }
        if (road && gx === 7 && (gy < 6 || gy >= 8)) {
          this.poly(g, [this.pt(6.95, gy + 0.25), this.pt(7.05, gy + 0.25), this.pt(7.05, gy + 0.75), this.pt(6.95, gy + 0.75)], 'rgba(255,255,255,0.7)');
        }
      }
    }
    const items = this.buildings.map((b) => ({ depth: b.gx + b.w + b.gy + b.d, b }))
      .concat(this.trees.map((t) => ({ depth: t[0] + t[1] + 1, tree: t })));
    items.sort((a, b) => a.depth - b.depth)
      .forEach((it) => (it.b ? this.drawBuilding(g, it.b, pal) : this.drawTree(g, it.tree[0], it.tree[1])));
    return c;
  },
  layer(i) { if (!this.cache[i]) this.cache[i] = this.renderLayer(i); return this.cache[i]; },
  changeBranch() { this.prev = this.layer(this.shown); this.fade = 0; this.shown = S.branch; },

  /* ---- Inisialisasi ---- */
  init() {
    this.canvas = $('world'); this.g = this.canvas.getContext('2d');
    this.shown = S.branch;
    this.buildLabels(); this.makeBikes(); this.bindInput();
    this.resize();
    addEventListener('resize', () => this.resize());
  },
  resize() {
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.w = innerWidth; this.h = innerHeight;
    this.canvas.width = Math.round(this.w * this.dpr); this.canvas.height = Math.round(this.h * this.dpr);
    this.focus(true);
  },
  focus(now) {
    const p = this.pt(10, 10, 35), c = this.cam;
    c.tx = p.x; c.ty = p.y; c.tz = clamp(Math.min(this.w / 640, this.h / 520), 0.5, 1.6);
    if (now) { c.x = c.tx; c.y = c.ty; c.z = c.tz; }
  },
  zoomBy(f) { this.cam.tz = clamp(this.cam.tz * f, 0.5, 2.4); },

  buildLabels() {
    this.districts.forEach((d) => {
      const el = document.createElement('div');
      el.className = 'district ' + d.cls; el.textContent = d.text;
      $('districtLabels').appendChild(el); this.labelEls.push(el);
    });
  },
  makeBikes() {
    for (let i = 0; i < 10; i++) {
      const dir = i % 2 ? 1 : -1;
      this.bikes.push({
        axis: i % 4 < 2 ? 'h' : 'v', dir, lane: dir > 0 ? 6.4 : 7.3, t: Math.random() * 16 - 1,
        v: (1.2 + Math.random() * 1.2) * dir, color: pick(['#e53935', '#1e88e5', '#fdd835', '#43a047', '#8e24aa']), big: i === 0 || i === 5
      });
    }
  },

  /* ---- Pil melayang (pelanggan, kas, stok) ---- */
  setFloaters(list) {
    const keep = new Set();
    list.forEach((f) => {
      keep.add(f.key);
      let el = this.floaterEls.get(f.key);
      if (!el) {
        el = document.createElement('div');
        el.innerHTML = '<button class="floater-body" type="button" data-key="' + f.key + '"></button>';
        $('floaters').appendChild(el); this.floaterEls.set(f.key, el);
      }
      el.className = 'floater floater-' + f.cls;
      const body = el.firstChild;
      if (body._html !== f.html) { body._html = f.html; body.innerHTML = f.html; }
      el._anchor = f.anchor; el._dy = f.dy || 0;
    });
    for (const [key, el] of this.floaterEls) if (!keep.has(key)) { el.remove(); this.floaterEls.delete(key); }
  },
  syncOverlay() {
    const c = this.cam;
    const place = (el, a, dy) => {
      const p = this.pt(a.gx, a.gy, a.gz || 0);
      const x = (p.x - c.x) * c.z + this.w / 2, y = (p.y - c.y) * c.z + this.h / 2 + dy;
      const t = 'translate3d(' + x.toFixed(1) + 'px,' + y.toFixed(1) + 'px,0) translate(-50%,-50%)';
      if (el._t !== t) { el._t = t; el.style.transform = t; }
    };
    this.labelEls.forEach((el, i) => place(el, this.districts[i], 0));
    this.floaterEls.forEach((el) => place(el, el._anchor, el._dy));
  },

  /* ---- Update & gambar ---- */
  update(dt) {
    this.time += dt;
    const c = this.cam, k = this.keys, sp = (420 * dt) / c.z;
    if (Game.mode === 'PLAYING') {
      if (k.a || k.arrowleft) c.tx -= sp;
      if (k.d || k.arrowright) c.tx += sp;
      if (k.w || k.arrowup) c.ty -= sp;
      if (k.s || k.arrowdown) c.ty += sp;
    }
    c.tx = clamp(c.tx, 0, this.W); c.ty = clamp(c.ty, 0, this.H);

    const run = Game.mode === 'PLAYING' ? S.speed : 0;
    this.bikes.forEach((b) => {
      b.t += b.v * dt * run;
      if (b.t > this.N + 1) b.t = -1;
      if (b.t < -1) b.t = this.N + 1;
    });

    const phase = Sim.phase().id;
    if (phase !== this.lastPhase) {
      this.lastPhase = phase;
      this.rain = Math.random() < 0.25;
      document.body.dataset.rain = String(this.rain);
    }
    const target = this.LIGHT[phase], f = Math.min(1, dt * 0.8);
    ['r', 'g', 'b', 'a'].forEach((key, i) => { this.light[key] += (target[i] - this.light[key]) * f; });
  },
  drawBike(g, b) {
    const gx = b.axis === 'h' ? b.t : b.lane, gy = b.axis === 'h' ? b.lane : b.t, s = b.big ? 0.9 : 0.45;
    const w = b.axis === 'h' ? s : 0.24, d = b.axis === 'h' ? 0.24 : s;
    this.box(g, gx - w / 2, gy - d / 2, w, d, b.big ? 18 : 10, b.big ? '#f6c026' : b.color, null);
  },
  draw(dt) {
    const g = this.g, c = this.cam, k = Math.min(1, dt * 10);
    c.x += (c.tx - c.x) * k; c.y += (c.ty - c.y) * k; c.z += (c.tz - c.z) * k;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.fillStyle = '#2f4f3a'; g.fillRect(0, 0, this.canvas.width, this.canvas.height);
    g.setTransform(this.dpr * c.z, 0, 0, this.dpr * c.z, this.dpr * (this.w / 2 - c.x * c.z), this.dpr * (this.h / 2 - c.y * c.z));

    if (this.fade < 1) {
      this.fade = Math.min(1, this.fade + dt * 2.5);
      if (this.prev) g.drawImage(this.prev, 0, 0, this.W, this.H);
      g.globalAlpha = this.fade;
    }
    g.drawImage(this.layer(this.shown), 0, 0, this.W, this.H);
    g.globalAlpha = 1;
    this.bikes.forEach((b) => this.drawBike(g, b));
    if (this.light.a > 0.3) { // cahaya neon kios saat malam
      const p = this.pt(10, 12, 58);
      g.fillStyle = 'rgba(255,77,109,0.35)'; g.beginPath(); g.arc(p.x, p.y, 34, 0, Math.PI * 2); g.fill();
    }

    // Pencahayaan fase hari & hujan (ruang layar)
    g.setTransform(1, 0, 0, 1, 0, 0);
    const l = this.light;
    g.fillStyle = 'rgba(' + Math.round(l.r) + ',' + Math.round(l.g) + ',' + Math.round(l.b) + ',' + l.a.toFixed(3) + ')';
    g.fillRect(0, 0, this.canvas.width, this.canvas.height);
    if (this.rain) this.drawRain(g, dt);
    this.syncOverlay();
  },
  drawRain(g, dt) {
    const count = S.settings.lite ? 30 : 90, cw = this.canvas.width, ch = this.canvas.height;
    while (this.drops.length < count) this.drops.push({ x: Math.random() * cw, y: Math.random() * ch, v: 900 + Math.random() * 500 });
    this.drops.length = count;
    g.strokeStyle = 'rgba(190,210,255,0.5)'; g.lineWidth = this.dpr; g.beginPath();
    this.drops.forEach((d) => {
      d.y += d.v * dt * this.dpr; d.x -= 120 * dt * this.dpr;
      if (d.y > ch) { d.y = -20; d.x = Math.random() * cw + 100; }
      g.moveTo(d.x, d.y); g.lineTo(d.x - 4 * this.dpr, d.y + 14 * this.dpr);
    });
    g.stroke();
  },

  /* ---- Input kamera: geser, cubit, roda, WASD ---- */
  bindInput() {
    const cv = this.canvas, pts = new Map(), c = this.cam;
    let drag = false, pinch = 0, sx = 0, sy = 0;
    cv.addEventListener('pointerdown', (e) => {
      try { cv.setPointerCapture(e.pointerId); } catch (err) { /* abaikan */ }
      pts.set(e.pointerId, [e.clientX, e.clientY]);
      if (pts.size === 1) { sx = e.clientX; sy = e.clientY; drag = false; }
      if (pts.size === 2) { const [a, b] = [...pts.values()]; pinch = Math.hypot(a[0] - b[0], a[1] - b[1]); drag = true; }
    });
    cv.addEventListener('pointermove', (e) => {
      const prev = pts.get(e.pointerId);
      if (!prev) return;
      pts.set(e.pointerId, [e.clientX, e.clientY]);
      if (pts.size === 2) {
        const [a, b] = [...pts.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]);
        if (pinch) c.tz = clamp((c.tz * d) / pinch, 0.5, 2.4);
        pinch = d; return;
      }
      if (!drag && Math.hypot(e.clientX - sx, e.clientY - sy) > 8) drag = true; // ambang geser vs ketuk
      if (drag) { c.tx -= (e.clientX - prev[0]) / c.z; c.ty -= (e.clientY - prev[1]) / c.z; }
    });
    const end = (e) => { pts.delete(e.pointerId); if (!pts.size) drag = false; };
    cv.addEventListener('pointerup', end); cv.addEventListener('pointercancel', end);
    cv.addEventListener('wheel', (e) => { e.preventDefault(); this.zoomBy(e.deltaY < 0 ? 1.1 : 0.9); }, { passive: false });
    addEventListener('keydown', (e) => { this.keys[e.key.toLowerCase()] = true; });
    addEventListener('keyup', (e) => { this.keys[e.key.toLowerCase()] = false; });
  }
};
