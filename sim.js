'use strict';

/* ---------- SimEngine: ekonomi, pelanggan, staf, misi ---------- */
const Sim = {
  customers: [], nextId: 1, spawnTimer: 2, autoTimer: 6, active: null,

  level() { return 1 + Math.floor(Math.sqrt(S.xp / 40)); },
  xpProgress() {
    const L = this.level(), lo = (L - 1) ** 2 * 40, hi = L * L * 40;
    return clamp((S.xp - lo) / (hi - lo), 0, 1);
  },
  wealth() { return S.cash + S.invested * 0.6; },
  score() { return this.wealth() + S.totals.orders * 3000 + S.rep * 5000; },
  rank() { return CONFIG.ranks.filter((r) => this.score() >= r[1]).pop()[0]; },
  phase() { return CONFIG.phases.filter((p) => S.clock >= p.from).pop(); },
  staffCount() { return CONFIG.staff.filter((s) => S.staff[s.id] > 0).length; },
  wageTotal() { return (S.staff.kasir + S.staff.operator + S.staff.jilid) * 12000; },
  rentTotal() { return CONFIG.branches.reduce((sum, b, i) => sum + (S.unlocked[i] ? b.rent : 0), 0); },
  machineCost(id) { return Math.round((120000 * CONFIG.growth ** (S.machines[id] - 1)) / 1000) * 1000; },
  staffCost(id) { return Math.round((150000 * 1.5 ** S.staff[id]) / 1000) * 1000; },
  paper(id) { return CONFIG.papers.find((p) => p.id === id); },
  log(text) { S.log.unshift('Hari ' + S.day + ': ' + text); S.log.length = Math.min(S.log.length, 14); },

  reset() { this.customers = []; this.active = null; this.spawnTimer = 2; },

  /* Harga nota dasar (dibulatkan ke Rp 1.000) */
  basePrice(c) {
    const o = c.order, br = CONFIG.branches[S.branch];
    const bindFee = o.bind ? 15000 * (1 + 0.1 * (S.machines.binder - 1)) : 0;
    return Math.max(1000, Math.round((c.units * o.rate * br.mult + bindFee) / 1000) * 1000);
  },

  spawn() {
    const pool = CONFIG.orders.filter((o) => o.level <= this.level());
    let total = 0;
    pool.forEach((o) => { total += o.weight[S.branch]; });
    if (!total) return;
    let r = Math.random() * total, order = pool[0];
    for (const o of pool) { r -= o.weight[S.branch]; if (r <= 0) { order = o; break; } }
    this.customers.push({ id: this.nextId++, order, units: randInt(order.units[0], order.units[1]), patience: 1 });
  },

  leave(c) {
    this.customers = this.customers.filter((x) => x !== c);
    S.rep = Math.max(0, S.rep - 2);
    S.today.combo = 0;
    this.log('Pelanggan kabur: ' + c.order.title);
    UI.toast('😤 Pelanggan kabur: ' + c.order.title);
  },

  /* Pakai bahan: kertas + toner */
  consume(c) {
    S.stock[c.order.paper] = Math.max(0, S.stock[c.order.paper] - c.units);
    (c.order.color ? ['k', 'c', 'm', 'y'] : ['k']).forEach((t) => { S.toner[t] = Math.max(0, S.toner[t] - c.units * 0.15); });
  },

  /* Selesaikan order. result = { accuracy 0..1, noTip, auto } */
  finishJob(c, result) {
    const acc = clamp(result.accuracy, 0, 1), L0 = this.level(), T = S.today;
    const base = this.basePrice(c);
    let pay = Math.round(base * (0.6 + 0.4 * acc) * (1 + 0.08 * (S.machines.copier - 1)));
    if (acc >= 0.9 && !result.noTip) pay += Math.round(base * 0.1);
    this.consume(c);
    this.customers = this.customers.filter((x) => x !== c);
    S.cash += pay; T.revenue += pay; S.totals.revenue += pay; S.totals.orders++; T.orders++; T.sat += acc;
    S.tax += pay * CONFIG.taxRate;
    S.xp += 5 + Math.floor(c.units / 5);
    S.rep = clamp(S.rep + (acc >= 0.8 ? 0.5 : acc < 0.5 ? -1.5 : 0), 0, 100);
    if (acc >= 0.6) { T.combo++; T.bestCombo = Math.max(T.bestCombo, T.combo); } else T.combo = 0;
    this.progress('orders'); this.progress('revenue', pay);
    if (c.order.bind) this.progress('bind');
    if (c.order.usb) this.progress('usb');
    if (acc >= 0.9) this.progress('perfect');
    AudioManager.play('coin');
    if (this.level() > L0) { AudioManager.play('up'); UI.toast('🎉 Naik ke Level ' + this.level() + '!'); }
    const line = acc >= 0.9 ? 'Mantap bang, rapi banget!' : acc >= 0.6 ? 'Lumayan lah, makasih bang.'
      : pick(['Bang, kok margin-nya begini sih?', 'Masih ada typo bang... 😭', 'Yaelah bang, dosen saya bisa ngamuk!']);
    this.log(c.order.title + ' +' + FORMAT.rp(pay));
    SaveManager.mark();
    return { pay, line };
  },

  tick(dt) {
    dt *= S.speed;
    if (!dt) return;
    const phase = this.phase(), br = CONFIG.branches[S.branch];
    S.clock += dt / CONFIG.dayLength;

    this.spawnTimer -= dt;
    if (this.spawnTimer <= 0) {
      this.spawnTimer = (9 / (br.traffic * phase.spawn * (0.7 + S.rep / 150))) * (0.7 + Math.random() * 0.6);
      if (this.customers.length < 6) this.spawn();
    }
    const decay = (dt / 50) * (phase.spawn > 1.5 ? 1.4 : 1) / (1 + 0.1 * (S.machines.kasir - 1));
    for (const c of [...this.customers]) {
      if (c === this.active) continue;
      c.patience -= decay;
      if (c.patience <= 0) this.leave(c);
    }

    // Tagihan (sewa + gaji) menumpuk sepanjang hari; cabang lain menghasilkan pendapatan pasif
    S.bills += ((this.rentTotal() + this.wageTotal()) * dt) / CONFIG.dayLength;
    CONFIG.branches.forEach((b, i) => {
      if (S.unlocked[i] && i !== S.branch) S.pending += (b.income * (1 + 0.15 * this.staffCount()) * dt) / 60;
    });

    this.autoTimer -= dt;
    if (this.autoTimer <= 0) { this.autoTimer = 6; this.autoWork(); }
    if (S.clock >= 1 && Game.mode === 'PLAYING') Game.endDay();
  },

  autoWork() {
    const c = this.customers.find((x) => x !== this.active && S.stock[x.order.paper] >= x.units &&
      (x.order.bind ? S.staff.jilid > 0 : S.staff.operator > 0));
    if (c) this.finishJob(c, { accuracy: 0.75, auto: true });
  },

  /* ---- Pendapatan offline (maks 8 jam) ---- */
  offlineEarnings() {
    const away = Math.min((Date.now() - S.lastSeen) / 1000, CONFIG.offlineCap);
    if (!S.lastSeen || away < 60) return { gain: 0, away: 0 };
    let perMin = 0;
    CONFIG.branches.forEach((b, i) => { if (S.unlocked[i]) perMin += b.income * (0.3 + 0.2 * this.staffCount()); });
    return { gain: Math.round((perMin * away) / 60), away };
  },

  /* ---- Misi ---- */
  newMissions() {
    S.missions = [0, 2, 4].map((o) => ({ idx: (S.day + o) % CONFIG.missions.length, p: 0, claimed: false }));
  },
  progress(kind, n = 1) {
    S.missions.forEach((m) => { const d = CONFIG.missions[m.idx]; if (d.kind === kind) m.p = Math.min(d.goal, m.p + n); });
  },

  /* ---- Aksi ekonomi: mengembalikan pesan untuk toast ---- */
  spend(cost, invest) {
    if (S.cash < cost) return false;
    S.cash -= cost; S.today.expense += cost;
    if (invest) S.invested += cost;
    return true;
  },
  upgradeMachine(id) {
    if (S.machines[id] >= 6) return 'Sudah level maksimal';
    if (!this.spend(this.machineCost(id), true)) return 'Kas belum cukup';
    S.machines[id]++; AudioManager.play('up'); return '🔧 Upgrade berhasil!';
  },
  hireStaff(id) {
    if (S.staff[id] >= 3 || this.level() < 2) return 'Butuh Level 2 / sudah maksimal';
    if (!this.spend(this.staffCost(id), true)) return 'Kas belum cukup';
    S.staff[id]++; AudioManager.play('up'); return '🧑‍🔧 Karyawan siap kerja!';
  },
  switchBranch(i) {
    const b = CONFIG.branches[i];
    if (!S.unlocked[i]) {
      if (this.level() < b.level || !this.spend(b.cost, true)) return 'Belum cukup (Level ' + b.level + ' & ' + FORMAT.compact(b.cost) + ')';
      S.unlocked[i] = true; AudioManager.play('up');
    }
    if (S.branch !== i) { S.branch = i; this.reset(); World.changeBranch(); }
    return '🏪 Pindah ke ' + b.name;
  },
  buyPaper(id) {
    const p = this.paper(id), cost = Math.round(p.cost * 90);
    if (!this.spend(cost, false)) return 'Kas belum cukup';
    S.stock[id] += 100; return '📦 +100 ' + p.name;
  },
  claimMission(i) {
    const m = S.missions[i], d = CONFIG.missions[m.idx];
    if (m.claimed || m.p < d.goal) return '';
    m.claimed = true; S.cash += d.reward; S.xp += 30; AudioManager.play('coin');
    return '🎁 Hadiah ' + FORMAT.rp(d.reward);
  },
  claimMilestone() {
    const m = CONFIG.milestones[S.milestone];
    if (!m || S.totals.orders < m[0]) return '';
    S.cash += m[1]; S.xp += 80; S.milestone++; AudioManager.play('up');
    return '🏆 Tujuan tercapai! ' + FORMAT.rp(m[1]);
  },
  collectPending() {
    if (S.pending < 1) return 'Belum ada kas dari cabang lain';
    const g = Math.floor(S.pending); S.cash += g; S.today.revenue += g; S.pending = 0;
    AudioManager.play('coin'); return '💰 Kas cabang +' + FORMAT.rp(g);
  },
  /* Anti-soft-lock */
  emergency() {
    if (S.stock.a4_70 >= 30 && S.toner.k >= 15) return 'Stok masih cukup';
    S.stock.a4_70 += 100; S.toner.k = Math.max(S.toner.k, 40);
    return '📦 Paket Darurat dari ibu kos: +100 kertas, toner K terisi';
  },
  takeLoan() {
    if (S.cash >= 5000) return 'Kas masih ada, belum perlu pinjam';
    S.cash += 40000; S.debt += 40000;
    return '🤝 Pinjaman kampus +Rp 40.000 (tanpa bunga)';
  },

  leaderboard() {
    const d = S.day - 1;
    const rows = [{ name: S.shopName + ' (Kamu)', wealth: this.wealth(), orders: S.totals.orders, rep: S.rep, me: true }];
    CONFIG.rivals.forEach((r) => rows.push({ name: r[0], wealth: r[1] * (1 + r[2] * d), orders: r[3] + r[4] * d, rep: Math.min(95, r[5] + d * 0.4) }));
    return rows;
  }
};
