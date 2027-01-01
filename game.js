'use strict';

/* ---------- Game: mesin status & loop utama ----------
   BOOT -> MAIN_MENU -> PLAYING <-> PAUSED / MINIGAME / DAY_SUMMARY */
const Game = {
  mode: 'BOOT', last: 0, saveTimer: 0, noticeTimer: 40,

  setMode(m) { this.mode = m; },
  hint(n) { if (S.hintStep < n) { S.hintStep = n; UI.renderHint(); } },

  boot() {
    const hadSave = SaveManager.load();
    document.body.classList.toggle('lite', !!S.settings.lite);
    World.init(); UI.init(); Workbench.init();
    if (!S.missions.length) Sim.newMissions();
    this.mode = 'MAIN_MENU';
    $('boot').dataset.open = 'false';
    UI.modal('🖨️ Fotocopy Simulator',
      '<p>Kios fotokopi & print dekat kampus. Layani mahasiswa, kejar deadline, dan jadi Raja Percetakan Nasional!</p>',
      [{ label: hadSave ? 'Lanjutkan' : 'Mulai Main', run: () => this.start() }], true);
    addEventListener('visibilitychange', () => { if (document.hidden) SaveManager.flush(); });
    addEventListener('pagehide', () => SaveManager.flush());
    requestAnimationFrame((t) => { this.last = t; this.frame(t); });
  },

  start() {
    AudioManager.init();
    const off = Sim.offlineEarnings();
    S.lastSeen = Date.now();
    this.mode = 'PLAYING';
    if (off.gain > 0) {
      S.cash += off.gain;
      UI.modal('🌙 Pendapatan Saat Toko Tutup',
        '<p>Kamu pergi ' + FORMAT.duration(off.away) + '. Cabang & staf tetap jalan:</p><h2 class="pos">+' + FORMAT.rp(off.gain) + '</h2>',
        [{ label: 'Mantap!' }]);
    }
    UI.renderHint(); UI.syncMode(); SaveManager.mark();
  },

  frame(now) {
    const dt = Math.min((now - this.last) / 1000, 0.05); // cegah simulasi liar saat tab tidak aktif
    this.last = now;
    if (this.mode === 'PLAYING') {
      Sim.tick(dt);
      this.saveTimer += dt;
      if (this.saveTimer > 8) { this.saveTimer = 0; SaveManager.mark(); }
      this.noticeTimer -= dt;
      if (this.noticeTimer <= 0) { this.noticeTimer = 60; const n = pick(NEWS); UI.notice(n[0], n[1]); }
    }
    World.update(dt); World.draw(dt); UI.hud(dt);
    requestAnimationFrame((t) => this.frame(t));
  },

  endDay() {
    this.mode = 'DAY_SUMMARY';
    const T = S.today, due = Math.round(S.bills + S.tax), paid = Math.min(S.cash, due), bonus = T.bestCombo * 2500;
    S.cash -= paid; T.expense += paid; S.bills = 0; S.tax = 0; S.cash += bonus;
    if (S.debt > 0 && S.cash > 5000) { const r = Math.min(S.debt, Math.floor(S.cash * 0.3)); S.debt -= r; S.cash -= r; }
    S.best.wealth = Math.max(S.best.wealth, Sim.wealth());
    S.best.orders = Math.max(S.best.orders, S.totals.orders);
    S.best.day = Math.max(S.best.day, S.day);
    Sim.log('Rekap: pendapatan ' + FORMAT.compact(T.revenue));
    AudioManager.play('up');
    UI.modal('📋 Rekap Hari ' + S.day,
      row('Pendapatan', '', '<span class="pos">' + FORMAT.rp(T.revenue) + '</span>') +
      row('Pengeluaran', 'Sewa, gaji, pajak & bahan' + (paid < due ? ' (kas tipis, sebagian ditunda)' : ''), '<span class="neg">' + FORMAT.rp(T.expense) + '</span>') +
      row('Order selesai', '', String(T.orders)) +
      row('Kepuasan', '', T.orders ? FORMAT.pct(T.sat / T.orders) : '-') +
      row('Bonus combo', 'Combo terbaik ×' + T.bestCombo, '<span class="pos">' + FORMAT.rp(bonus) + '</span>'),
      [{ label: 'Lanjut ke Hari ' + (S.day + 1), run: () => this.nextDay() }], true);
    SaveManager.flush();
  },

  nextDay() {
    S.day++; S.clock = 0; S.today = newToday();
    Sim.customers = []; Sim.active = null;
    Sim.newMissions();
    this.mode = 'PLAYING';
    UI.syncMode(); SaveManager.flush();
  }
};

Game.boot();
