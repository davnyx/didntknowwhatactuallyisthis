'use strict';

/* ---------- Helper tampilan ---------- */
const row = (title, sub, right = '', extra = '') =>
  '<div class="list-row"><div><b>' + title + '</b><small>' + sub + '</small>' + extra + '</div>' + right + '</div>';
const btn = (label, action, enabled = true, cls = '') =>
  '<button class="btn ' + cls + '" data-do="' + action + '"' + (enabled ? '' : ' disabled') + '>' + label + '</button>';
const meter = (p, cls = '') => '<div class="meter ' + cls + '" style="--p:' + clamp(p, 0, 1).toFixed(2) + '"><i></i></div>';

const SHEET_ALIAS = { kerja: 'pelanggan', toko: 'stok' };
const SHEET_TITLES = {
  pelanggan: 'Pelanggan', upgrade: 'Upgrade', peta: 'Peta Cabang', misi: 'Misi', peringkat: 'Papan Peringkat',
  keuangan: 'Keuangan', stok: 'Stok & Toko', pinjaman: 'Pinjaman Kampus', juragan: 'Juragan', pesan: 'Pesan', menu: 'Menu & Setelan'
};
const NEWS = [
  ['🔥', 'Kos lagi viral! Calon pelanggan berdatangan.'], ['📣', 'Musim skripsi: dosen pembimbing lagi galak-galaknya.'],
  ['🌧️', 'Katanya mau hujan, ojol pada neduh di depan kios.'], ['🎓', 'Wisuda minggu depan, siapkan kertas foto!']
];

const UI = {
  sheet: null, tab: 'wealth', clockT: 1, modalActions: [], modalLock: false, noticeTimer: 0,

  init() {
    document.addEventListener('click', (e) => this.onClick(e));
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape') this.closeTop(); });
    $('noticeClose').addEventListener('click', () => { $('notice').dataset.open = 'false'; });
  },

  onClick(e) {
    const t = e.target;
    const key = t.closest('[data-key]');
    if (key) return this.floaterTap(key.dataset.key);
    const doEl = t.closest('[data-do]');
    if (doEl) return this.act(doEl.dataset.do);
    const mod = t.closest('[data-modal]');
    if (mod) return this.modalAction(+mod.dataset.modal);
    const sheetBtn = t.closest('[data-sheet]');
    if (sheetBtn) { AudioManager.play('click'); return this.toggleSheet(sheetBtn.dataset.sheet); }
    const speed = t.closest('[data-speed]');
    if (speed) { S.speed = +speed.dataset.speed; return; }
    const act = t.closest('[data-action]');
    if (act) return this.action(act.dataset.action);
    if (t.id === 'backdrop') this.closeTop();
  },

  action(name) {
    if (name.indexOf('bench-') === 0) return; // ditangani Workbench
    AudioManager.play('click');
    switch (name) {
      case 'close-sheet': this.closeSheet(); break;
      case 'toggle-rails': {
        const open = document.body.dataset.rails === 'open';
        document.body.dataset.rails = open ? 'closed' : 'open';
        document.querySelectorAll('.rail-toggle').forEach((b) => b.setAttribute('aria-expanded', String(!open)));
        break;
      }
      case 'collect-all': this.act('collect'); break;
      case 'reset-camera': World.focus(); break;
      case 'zoom-in': World.zoomBy(1.2); break;
      case 'zoom-out': World.zoomBy(1 / 1.2); break;
      case 'focus-kios': this.closeSheet(); World.focus(); break;
      case 'skip-hint': S.hintStep = 3; this.renderHint(); break;
    }
  },

  /* ---- Aksi dinamis di dalam panel ---- */
  act(str) {
    const [cmd, arg] = str.split(':');
    let msg = '';
    switch (cmd) {
      case 'work': {
        const c = Sim.customers.find((x) => x.id === +arg);
        if (c) { this.closeSheet(); Workbench.open(c); }
        return;
      }
      case 'upgrade': msg = Sim.upgradeMachine(arg); break;
      case 'hire': msg = Sim.hireStaff(arg); break;
      case 'branch': msg = Sim.switchBranch(+arg); break;
      case 'claim': msg = Sim.claimMission(+arg); break;
      case 'milestone': msg = Sim.claimMilestone(); break;
      case 'paper': msg = Sim.buyPaper(arg); break;
      case 'toner':
        if (Sim.spend(CONFIG.tonerCost, false)) { S.toner[arg] = 100; msg = '🖋 Toner ' + arg.toUpperCase() + ' terisi penuh'; } else msg = 'Kas belum cukup';
        break;
      case 'collect': msg = Sim.collectPending(); break;
      case 'emergency': msg = Sim.emergency(); break;
      case 'loan': msg = Sim.takeLoan(); break;
      case 'tab': this.tab = arg; break;
      case 'mute': S.settings.mute = !S.settings.mute; break;
      case 'lite': S.settings.lite = !S.settings.lite; document.body.classList.toggle('lite', S.settings.lite); break;
      case 'export': { const t = $('sv'); if (t) { t.value = SaveManager.exportJSON(); t.select(); } return; }
      case 'import': { const t = $('sv'); if (t && t.value.trim()) SaveManager.importJSON(t.value); else this.toast('Tempel data save dulu'); return; }
      case 'reset':
        this.modal('🗑 Reset Save?', '<p>Semua kemajuan akan hilang permanen.</p>',
          [{ label: 'Ya, hapus semuanya', cls: 'btn-danger', run: () => SaveManager.reset() }, { label: 'Batal', cls: 'btn-ghost' }]);
        return;
    }
    if (msg) this.toast(msg);
    this.renderSheet(); this.hud(1); SaveManager.mark();
  },

  floaterTap(key) {
    if (Game.mode !== 'PLAYING') return;
    if (key === 'collect') return this.act('collect');
    if (key === 'stok') return this.toggleSheet('stok');
    this.act('work:' + key.slice(1));
  },

  /* ---- Panel samping / bottom sheet ---- */
  toggleSheet(name) {
    if (Game.mode !== 'PLAYING' && Game.mode !== 'PAUSED') return;
    if ($('modal').dataset.open === 'true' && this.modalLock) return;
    if (this.sheet === name) return this.closeSheet();
    this.sheet = name; this.renderSheet();
    $('sheet').dataset.open = 'true'; this.syncBackdrop(); this.syncMode();
  },
  closeSheet() {
    this.sheet = null; $('sheet').dataset.open = 'false';
    document.querySelectorAll('.dock-btn').forEach((b) => b.classList.remove('is-active'));
    this.syncBackdrop(); this.syncMode();
  },
  renderSheet() {
    if (!this.sheet) return;
    const key = SHEET_ALIAS[this.sheet] || this.sheet, tabs = $('sheetTabs');
    $('sheetTitle').textContent = SHEET_TITLES[key];
    tabs.hidden = key !== 'peringkat';
    if (key === 'peringkat') {
      tabs.innerHTML = [['wealth', 'Kekayaan Bersih'], ['orders', 'Total Order'], ['rep', 'Reputasi']]
        .map(([k, l]) => '<button role="tab" aria-selected="' + (this.tab === k) + '" data-do="tab:' + k + '">' + l + '</button>').join('');
    }
    $('sheetBody').innerHTML = this['view_' + key]();
    document.querySelectorAll('.dock-btn').forEach((b) => b.classList.toggle('is-active', b.dataset.sheet === this.sheet));
  },
  closeTop() {
    if ($('modal').dataset.open === 'true' && !this.modalLock) this.closeModal();
    else if ($('bench').dataset.open === 'true') Workbench.pause();
    else if (this.sheet) this.closeSheet();
  },
  syncBackdrop() {
    const open = this.sheet || $('modal').dataset.open === 'true' || $('bench').dataset.open === 'true';
    $('backdrop').dataset.open = String(!!open);
  },
  syncMode() {
    if (Game.mode === 'PLAYING' || Game.mode === 'PAUSED') {
      Game.mode = this.sheet || $('modal').dataset.open === 'true' ? 'PAUSED' : 'PLAYING';
    }
  },

  /* ---- Modal, toast, kabar, petunjuk ---- */
  modal(title, html, actions, lock) {
    $('modalTitle').textContent = title; $('modalBody').innerHTML = html;
    this.modalActions = actions || []; this.modalLock = !!lock;
    $('modalActions').innerHTML = this.modalActions.map((a, i) => '<button class="btn ' + (a.cls || '') + '" data-modal="' + i + '">' + a.label + '</button>').join('');
    $('modal').dataset.open = 'true'; this.syncBackdrop(); this.syncMode();
  },
  closeModal() { $('modal').dataset.open = 'false'; this.modalLock = false; this.syncBackdrop(); this.syncMode(); },
  modalAction(i) { const a = this.modalActions[i]; this.closeModal(); if (a && a.run) a.run(); },
  toast(msg) {
    const box = $('toasts'), el = document.createElement('div');
    el.className = 'toast glass'; el.dataset.open = 'false'; el.textContent = msg;
    while (box.children.length >= 3) box.firstChild.remove();
    box.appendChild(el);
    requestAnimationFrame(() => requestAnimationFrame(() => { el.dataset.open = 'true'; }));
    setTimeout(() => { el.dataset.open = 'false'; setTimeout(() => el.remove(), 400); }, 2400);
  },
  notice(icon, text) {
    $('noticeIcon').textContent = icon; $('noticeText').textContent = text; $('notice').dataset.open = 'true';
    clearTimeout(this.noticeTimer); this.noticeTimer = setTimeout(() => { $('notice').dataset.open = 'false'; }, 7000);
  },
  renderHint() {
    const steps = ['1/3 · Ketuk pelanggan di depan kios 👆', '2/3 · Siapkan nampan & file, lalu cetak 🖨️', '3/3 · Terima bayaran & kembalian 💰'];
    const text = steps[S.hintStep];
    if (text) $('hintText').textContent = text;
    $('hint').dataset.open = String(!!text && Game.mode !== 'MAIN_MENU' && Game.mode !== 'BOOT');
  },

  /* ---- HUD (dibatasi ±5x per detik, hanya menulis jika berubah) ---- */
  set(id, text) { const el = $(id); if (el._t !== text) { el._t = text; el.textContent = text; } },
  badge(name, n) {
    document.querySelectorAll('[data-badge="' + name + '"]').forEach((el) => { el.hidden = !n; if (n) el.textContent = n; });
  },
  hud(dt) {
    this.clockT += dt;
    if (this.clockT < 0.2) return;
    this.clockT = 0;
    const T = S.today, ph = Sim.phase(), profit = T.revenue - T.expense;
    document.body.dataset.phase = ph.id;
    this.set('shopName', S.shopName); this.set('levelNum', String(Sim.level())); this.set('rankTitle', Sim.rank());
    $('xpFill').style.setProperty('--p', Sim.xpProgress().toFixed(3));
    this.set('dateLabel', 'Bulan ' + Math.ceil(S.day / 30) + ', Hari ' + S.day);
    this.set('clockLabel', FORMAT.clock(S.clock)); this.set('ratingNum', String(Math.round(S.rep)));
    $('dayRing').style.setProperty('--p', S.clock.toFixed(3)); $('dayProgress').style.setProperty('--p', S.clock.toFixed(3));
    this.set('mKas', FORMAT.compact(S.cash)); this.set('mKekayaan', FORMAT.compact(Sim.wealth()));
    this.set('mUntung', (profit >= 0 ? '+' : '') + FORMAT.compact(profit));
    $('mUntung').parentNode.classList.toggle('is-loss', profit < 0);
    this.set('mTagihan', FORMAT.compact(S.bills)); this.set('mPajak', FORMAT.compact(S.tax));
    this.set('collectValue', FORMAT.compact(S.pending));
    this.set('phaseIcon', ph.icon); this.set('phaseLabel', ph.name);
    this.set('tipsDone', String(S.missions.filter((m) => m.claimed).length)); this.set('tipsTotal', String(S.missions.length));
    this.set('staffCount', String(Sim.staffCount())); this.set('staffMax', '3');
    const rush = ph.id === 'sore';
    $('pillEvent').hidden = !rush;
    if (rush) { this.set('eventTitle', 'Rush deadline & ojol'); this.set('eventTimer', FORMAT.timer(((0.86 - S.clock) * CONFIG.dayLength) / Math.max(1, S.speed))); }
    document.querySelectorAll('[data-speed]').forEach((b) => b.setAttribute('aria-pressed', String(+b.dataset.speed === S.speed)));

    const claimable = S.missions.filter((m) => !m.claimed && m.p >= CONFIG.missions[m.idx].goal).length;
    const lowStock = CONFIG.papers.filter((p) => S.stock[p.id] < 20).length + ['k', 'c', 'm', 'y'].filter((t) => S.toner[t] < 15).length;
    this.badge('misi', claimable); this.badge('pelanggan', Sim.customers.length); this.badge('stok', lowStock);
    this.badge('pesan', 0); this.badge('toko', 0);
    document.querySelectorAll('[data-badge="kerja"]').forEach((el) => { el.hidden = !Sim.customers.length; });
    document.querySelectorAll('[data-badge="peta"]').forEach((el) => {
      el.hidden = !CONFIG.branches.some((b, i) => !S.unlocked[i] && Sim.level() >= b.level && S.cash >= b.cost);
    });
    $('bellBadge').hidden = !(claimable + lowStock); $('bellBadge').textContent = String(claimable + lowStock);
    this.syncFloaters(lowStock);
  },
  syncFloaters(lowStock) {
    const door = { gx: 10, gy: 12, gz: 0 }, list = [];
    Sim.customers.forEach((c, i) => {
      const cls = c.patience < 0.25 ? 'alert' : c.patience < 0.5 ? 'warn' : 'cash';
      list.push({ key: 'c' + c.id, cls, anchor: door, dy: -i * 38, html: c.order.emoji + ' ' + c.order.title.split(' ').slice(0, 2).join(' ') + ' · ' + FORMAT.pct(c.patience) });
    });
    if (S.pending >= 1000) list.push({ key: 'collect', cls: 'cash', anchor: { gx: 3, gy: 10, gz: 60 }, dy: 30, html: '💰 ' + FORMAT.compact(S.pending) });
    if (lowStock) list.push({ key: 'stok', cls: 'warn', anchor: { gx: 8, gy: 10, gz: 20 }, dy: 0, html: '📦 Stok menipis' });
    World.setFloaters(list);
  },

  /* ---- Isi panel ---- */
  view_pelanggan() {
    if (!Sim.customers.length) return '<p>Belum ada pelanggan. Sabar, mahasiswa lagi jalan kaki dari kelas…</p>';
    return Sim.customers.map((c) => row(c.order.emoji + ' ' + c.order.title,
      c.units + ' lembar · ' + FORMAT.rp(Sim.basePrice(c)) + ' · “' + c.order.say + '”',
      btn('Kerjakan', 'work:' + c.id), meter(c.patience, c.patience < 0.25 ? 'is-bad' : c.patience < 0.5 ? 'is-warn' : ''))).join('');
  },
  view_upgrade() {
    let h = '<p class="section-title">Mesin</p>';
    CONFIG.machines.forEach((m) => {
      const L = S.machines[m.id];
      h += row(m.name + ' · Lv ' + L, m.desc, L >= 6 ? '<em>MAKS</em>' : btn(FORMAT.compact(Sim.machineCost(m.id)), 'upgrade:' + m.id, S.cash >= Sim.machineCost(m.id)));
    });
    h += '<p class="section-title">Karyawan (butuh Level 2) · gaji Rp 12.000/level/hari</p>';
    CONFIG.staff.forEach((s) => {
      const L = S.staff[s.id];
      h += row(s.name + ' · Lv ' + L, s.desc, L >= 3 ? '<em>MAKS</em>' : btn((L ? 'Naik ' : 'Rekrut ') + FORMAT.compact(Sim.staffCost(s.id)), 'hire:' + s.id, Sim.level() >= 2 && S.cash >= Sim.staffCost(s.id)));
    });
    return h;
  },
  view_peta() {
    return CONFIG.branches.map((b, i) => {
      const net = Math.round(b.income * (1 + 0.15 * Sim.staffCount()) - b.rent / (CONFIG.dayLength / 60));
      const sub = b.desc + ' · sewa ' + FORMAT.compact(b.rent) + '/hari · untung ×' + b.mult +
        (S.unlocked[i] && i !== S.branch ? ' · <span class="pos">+' + FORMAT.compact(net) + '/mnt</span>' : '');
      const right = i === S.branch ? '<em>Aktif</em>' : S.unlocked[i] ? btn('Pindah', 'branch:' + i)
        : btn('Lv' + b.level + ' · ' + FORMAT.compact(b.cost), 'branch:' + i, Sim.level() >= b.level && S.cash >= b.cost);
      return row(b.name + (i === S.branch ? ' ✅' : ''), sub, right);
    }).join('');
  },
  view_misi() {
    const m = CONFIG.milestones[S.milestone];
    let h = '<p class="section-title">Tujuan utama</p>';
    h += m ? row(m[2], Math.min(S.totals.orders, m[0]) + ' / ' + m[0] + ' order · hadiah ' + FORMAT.compact(m[1]),
      btn('Klaim', 'milestone', S.totals.orders >= m[0]), meter(S.totals.orders / m[0])) : row('Semua tujuan tuntas!', 'Kamu legenda fotokopi', '🏅');
    h += '<p class="section-title">Misi harian</p>';
    S.missions.forEach((mi, i) => {
      const d = CONFIG.missions[mi.idx];
      const prog = d.kind === 'revenue' ? FORMAT.rp(mi.p) + ' / ' + FORMAT.rp(d.goal) : mi.p + ' / ' + d.goal;
      h += row(d.text, prog + ' · hadiah ' + FORMAT.compact(d.reward), mi.claimed ? '✔' : btn('Klaim', 'claim:' + i, mi.p >= d.goal), meter(mi.p / d.goal));
    });
    return h;
  },
  view_peringkat() {
    const t = this.tab, fmt = (v) => (t === 'wealth' ? FORMAT.compact(v) : t === 'orders' ? String(Math.round(v)) : Math.round(v) + '%');
    const rows = Sim.leaderboard().sort((a, b) => b[t] - a[t]);
    return rows.map((r, i) => '<div class="list-row' + (r.me ? ' is-me' : '') + '"><div><b>#' + (i + 1) + ' ' + r.name + '</b><small>' + (r.me ? 'Gelar: ' + Sim.rank() : 'Rival lokal') + '</small></div><b>' + fmt(r[t]) + '</b></div>').join('') +
      '<p class="section-title">Rekor pribadi</p>' + row('Kekayaan tertinggi', 'Hari terlama: ' + S.best.day + ' · Order: ' + S.best.orders, '<b>' + FORMAT.compact(Math.max(S.best.wealth, Sim.wealth())) + '</b>');
  },
  view_keuangan() {
    const T = S.today;
    return row('Kas', 'Uang di tangan', '<b>' + FORMAT.rp(S.cash) + '</b>') + row('Pendapatan hari ini', '', '<span class="pos">' + FORMAT.rp(T.revenue) + '</span>') +
      row('Pengeluaran hari ini', 'Bahan, upgrade, toner', '<span class="neg">' + FORMAT.rp(T.expense) + '</span>') +
      row('Tagihan berjalan', 'Sewa + gaji, dibayar saat rekap', '<b>' + FORMAT.rp(S.bills) + '</b>') + row('Pajak berjalan', FORMAT.pct(CONFIG.taxRate) + ' dari pendapatan', '<b>' + FORMAT.rp(S.tax) + '</b>') +
      row('Utang pinjaman', 'Dicicil otomatis saat rekap', '<b>' + FORMAT.rp(S.debt) + '</b>') + row('Kas cabang menunggu', 'Ketuk 💰 di rail kanan', '<b>' + FORMAT.rp(S.pending) + '</b>');
  },
  view_stok() {
    let h = '<p class="section-title">Kertas (paket 100 lembar)</p>';
    CONFIG.papers.forEach((p) => { h += row(p.name, 'Stok ' + S.stock[p.id] + ' lembar', btn(FORMAT.compact(p.cost * 90), 'paper:' + p.id, S.cash >= p.cost * 90)); });
    h += '<p class="section-title">Toner (isi penuh ' + FORMAT.rp(CONFIG.tonerCost) + ')</p>';
    ['k', 'c', 'm', 'y'].forEach((t) => { h += row('Toner ' + t.toUpperCase(), Math.round(S.toner[t]) + '%', btn('Isi', 'toner:' + t, S.cash >= CONFIG.tonerCost), meter(S.toner[t] / 100, S.toner[t] < 15 ? 'is-bad' : '')); });
    return h + '<p class="section-title">Darurat</p>' + row('Minta Kertas Sisa / Paket Darurat', 'Kalau kertas & toner K nyaris habis', btn('Minta', 'emergency'));
  },
  view_pinjaman() {
    return '<p>Koperasi kampus meminjamkan Rp 40.000 tanpa bunga saat kasmu hampir kosong. Dicicil otomatis saat rekap harian.</p>' +
      row('Utang saat ini', 'Maksimal tanpa batas, tapi jangan keterusan', '<b>' + FORMAT.rp(S.debt) + '</b>') + btn('Pinjam Rp 40.000', 'loan', S.cash < 5000, 'btn-block');
  },
  view_juragan() {
    const next = CONFIG.ranks.find((r) => r[1] > Sim.score());
    return row(S.shopName, 'Level ' + Sim.level() + ' · ' + FORMAT.pct(Sim.xpProgress()) + ' menuju level berikutnya', '<b>' + Sim.rank() + '</b>') +
      row('Skor gelar', next ? 'Berikutnya: ' + next[0] + ' di ' + FORMAT.compact(next[1]) : 'Gelar tertinggi!', '<b>' + FORMAT.compact(Sim.score()) + '</b>') +
      row('Total order', 'Pendapatan seumur hidup ' + FORMAT.compact(S.totals.revenue), '<b>' + S.totals.orders + '</b>') + row('Reputasi', 'Memengaruhi jumlah pelanggan', '<b>⭐ ' + Math.round(S.rep) + '</b>');
  },
  view_pesan() { return S.log.length ? S.log.map((l) => row(l, '')).join('') : '<p>Belum ada kabar. Layani pelanggan dulu!</p>'; },
  view_menu() {
    return row('Suara', 'Efek mesin & koin', btn(S.settings.mute ? 'Mati' : 'Nyala', 'mute', true, S.settings.mute ? 'btn-ghost' : 'btn-good')) +
      row('Mode Ringan', 'Kurangi blur & hujan (HP / laptop lawas)', btn(S.settings.lite ? 'Nyala' : 'Mati', 'lite', true, S.settings.lite ? 'btn-good' : 'btn-ghost')) +
      '<p class="section-title">Cadangan data</p><textarea id="sv" spellcheck="false" aria-label="Data save"></textarea>' +
      '<div class="list-row">' + btn('Ekspor', 'export') + btn('Impor', 'import') + btn('Reset Save', 'reset', true, 'btn-danger') + '</div>';
  }
};
