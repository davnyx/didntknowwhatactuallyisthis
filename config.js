'use strict';

/* ---------- Helper umum ---------- */
const $ = (id) => document.getElementById(id);
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const pick = (list) => list[Math.floor(Math.random() * list.length)];
const randInt = (lo, hi) => lo + Math.floor(Math.random() * (hi - lo + 1));
const shuffle = (list) => list.map((x) => [Math.random(), x]).sort((a, b) => a[0] - b[0]).map((x) => x[1]);

/* ---------- CONFIG: semua angka keseimbangan ada di sini ---------- */
const CONFIG = {
  saveKey: 'fotocopy_sim_v2',
  dayLength: 150,        // detik per hari pada kecepatan 1x
  startCash: 250000,
  offlineCap: 8 * 3600,  // maksimal 8 jam pendapatan offline
  taxRate: 0.04,
  growth: 1.45,          // pengali biaya upgrade per level
  tonerCost: 15000,
  phases: [
    { id: 'pagi', name: 'Pagi', icon: '🌅', from: 0, spawn: 1.4 },
    { id: 'siang', name: 'Siang', icon: '☀️', from: 0.33, spawn: 0.8 },
    { id: 'sore', name: 'Sore', icon: '🌇', from: 0.62, spawn: 1.8 },
    { id: 'malam', name: 'Malam', icon: '🌙', from: 0.86, spawn: 0.5 }
  ],
  papers: [
    { id: 'a4_70', name: 'A4 70gsm', ratio: 210 / 297, cost: 100 },
    { id: 'a4_80', name: 'A4 80gsm', ratio: 210 / 297, cost: 130 },
    { id: 'f4', name: 'F4 Folio', ratio: 215 / 330, cost: 140 },
    { id: 'foto', name: 'Kertas Foto', ratio: 210 / 297, cost: 900 },
    { id: 'buffalo', name: 'Cover Buffalo', ratio: 210 / 297, cost: 600 }
  ],
  // weight = bobot muncul per cabang [Gang, Jalan Raya, Fakultas, Perkantoran]
  orders: [
    { id: 'ktp', emoji: '🪪', title: 'Fotokopi KTP/KK bolak-balik', say: 'Dibanyakin 5 lembar, jangan kepotong ya bang!',
      paper: 'a4_70', units: [5, 5], rate: 900, color: false, duplex: true, level: 1, weight: [5, 3, 2, 3], typos: [], margin: null, bind: null, usb: false },
    { id: 'tugas', emoji: '🧑‍🎓', title: 'Print tugas kuliah', say: 'Cepetan bang, kelas mulai 10 menit lagi!',
      paper: 'a4_70', units: [8, 20], rate: 700, color: false, duplex: false, level: 1, weight: [5, 3, 3, 2], margin: null, bind: null, usb: false,
      typos: [{ wrong: 'Univrsitas', right: 'Universitas', alts: ['Univeristas', 'Universitas', 'Universtas'] }] },
    { id: 'resi', emoji: '🛵', title: 'Cetak resi titipan ojol', say: 'Buruan bang, abang ojolnya nunggu di depan!',
      paper: 'a4_70', units: [1, 3], rate: 2500, color: false, duplex: false, level: 1, weight: [1, 6, 1, 2], typos: [], margin: null, bind: null, usb: false },
    { id: 'foto', emoji: '📸', title: 'Cetak foto wisuda 4R', say: 'Warnanya yang cerah ya bang, buat dipajang!',
      paper: 'foto', units: [4, 10], rate: 6000, color: true, duplex: false, level: 2, weight: [2, 2, 3, 2], typos: [], margin: null, bind: null, usb: false },
    { id: 'skripsi', emoji: '📚', title: 'Print skripsi revisi mepet', say: 'Margin 4-4-3-3 ya bang, dosen nunggu jam 3!',
      paper: 'a4_80', units: [30, 60], rate: 700, color: false, duplex: true, level: 2, weight: [2, 1, 6, 1], margin: [4, 4, 3, 3], bind: 'spiral', usb: true,
      typos: [
        { wrong: 'Daftar Pusaka', right: 'Daftar Pustaka', alts: ['Daftar Pustaka', 'Daftar Pusataka', 'Daftar Pustakaa'] },
        { wrong: 'Kata Pengatnar', right: 'Kata Pengantar', alts: ['Kata Pengantar', 'Kata Pengantaar', 'Kata Pengatar'] }
      ] },
    { id: 'lakban', emoji: '📕', title: 'Jilid lakban kilat', say: 'Lakban hitam ya bang, sejam lagi sidang!',
      paper: 'a4_70', units: [20, 40], rate: 600, color: false, duplex: false, level: 2, weight: [3, 2, 4, 1], typos: [], margin: null, bind: 'lakban', usb: false },
    { id: 'kontrak', emoji: '💼', title: 'Print kontrak & proposal', say: 'Dua rangkap, kop surat jangan miring ya.',
      paper: 'a4_80', units: [20, 50], rate: 2200, color: true, duplex: false, level: 3, weight: [0, 1, 1, 7], margin: null, bind: 'softcover', usb: true,
      typos: [{ wrong: 'Ynag Terhormat', right: 'Yang Terhormat', alts: ['Yang Terhormat', 'Yng Terhormat', 'Yang Terhormt'] }] }
  ],
  branches: [
    { name: 'Gang Sempit Dekat Kampus', desc: 'Kios mungil: mahasiswa, KTP, tugas harian', cost: 0, level: 1, mult: 1, traffic: 1, rent: 3000, income: 4000,
      pal: { ground: '#8fbf7a', road: '#59636b', wall: '#e8d9b5', roof: '#b5533c' } },
    { name: 'Pinggir Jalan Raya Utama', desc: 'Ojol & lalu lintas padat', cost: 1500000, level: 3, mult: 1.3, traffic: 1.3, rent: 8000, income: 9000,
      pal: { ground: '#9bb8a0', road: '#4a545c', wall: '#d6e2ea', roof: '#37698f' } },
    { name: 'Area Gedung Fakultas', desc: 'Rush skripsi & jilid, margin tinggi', cost: 6000000, level: 5, mult: 1.7, traffic: 1.1, rent: 20000, income: 18000,
      pal: { ground: '#a7c88a', road: '#5d676f', wall: '#f1e2c6', roof: '#7a4d9a' } },
    { name: 'Kawasan Perkantoran & Ruko', desc: 'Cetak massal & kontrak bernilai tinggi', cost: 20000000, level: 8, mult: 2.4, traffic: 1.2, rent: 50000, income: 40000,
      pal: { ground: '#b4bec6', road: '#3f484f', wall: '#cfd6dc', roof: '#3a4a5a' } }
  ],
  machines: [
    { id: 'copier', name: 'Mesin Fotokopi', desc: 'Bayaran & tip +8% per level, macet lebih jarang' },
    { id: 'binder', name: 'Meja Jilid', desc: 'Ongkos jilid +10% per level' },
    { id: 'kasir', name: 'Meja Kasir', desc: 'Pelanggan lebih sabar' }
  ],
  staff: [
    { id: 'kasir', name: 'Kasir', desc: 'Menerima bayaran otomatis (tanpa kembalian manual)' },
    { id: 'operator', name: 'Operator Mesin', desc: 'Mengerjakan order biasa secara otomatis' },
    { id: 'jilid', name: 'Anak Jilid', desc: 'Mengerjakan order jilid secara otomatis' }
  ],
  ranks: [['Magang Kertas', 0], ['Tukang Jilid Handal', 1e6], ['Juragan Fotokopi', 5e6], ['Bos Percetakan Kota', 3e7], ['Raja Percetakan Nasional', 2e8]],
  // [nama, kekayaan awal, pertumbuhan/hari, order awal, order/hari, reputasi awal]
  rivals: [
    ['Fotokopi Barokah Jaya', 3e5, 0.18, 30, 9, 48], ['Print Kilat Mbak Ratna', 9e5, 0.2, 60, 12, 55],
    ['Copy Center Sinar Abadi', 2.5e6, 0.17, 120, 16, 60], ['Jilid Cepat Pak Haji', 6e6, 0.15, 200, 18, 66],
    ['Digital Print Si Paling Deadline', 2e7, 0.14, 350, 24, 72], ['Fotokopi Untung Terus', 8e7, 0.12, 600, 30, 80]
  ],
  missions: [
    { kind: 'orders', goal: 8, text: 'Selesaikan 8 order hari ini', reward: 80000 },
    { kind: 'bind', goal: 3, text: 'Jilid 3 pesanan hari ini', reward: 120000 },
    { kind: 'usb', goal: 2, text: 'Bersihkan 2 flashdisk dengan aman', reward: 100000 },
    { kind: 'jam', goal: 2, text: 'Tarik 2 kertas macet tanpa sobek', reward: 90000 },
    { kind: 'perfect', goal: 3, text: 'Selesaikan 3 order dengan hasil rapi (90%+)', reward: 110000 },
    { kind: 'revenue', goal: 150000, text: 'Kumpulkan pendapatan Rp 150.000', reward: 100000 }
  ],
  milestones: [[10, 100000, 'Selesaikan 10 order'], [50, 300000, 'Capai 50 order'], [150, 1000000, 'Capai 150 order'], [400, 4000000, 'Capai 400 order']]
};

/* ---------- FORMAT ---------- */
const FORMAT = {
  rp(n) { return 'Rp ' + Math.round(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.'); },
  compact(n) {
    const f = (v, unit) => 'Rp ' + (Math.round(v * 10) / 10).toString().replace('.', ',') + ' ' + unit;
    if (Math.abs(n) >= 1e9) return f(n / 1e9, 'M');
    if (Math.abs(n) >= 1e6) return f(n / 1e6, 'jt');
    if (Math.abs(n) >= 1e4) return f(n / 1e3, 'rb');
    return this.rp(n);
  },
  clock(t) {
    const m = 7 * 60 + Math.floor(clamp(t, 0, 1) * 16 * 60);
    return String(Math.floor(m / 60)).padStart(2, '0') + '.' + String(m % 60).padStart(2, '0');
  },
  pct(v) { return Math.round(v * 100) + '%'; },
  timer(s) {
    s = Math.max(0, Math.ceil(s));
    return String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0');
  },
  duration(s) {
    return s >= 3600 ? Math.floor(s / 3600) + ' jam ' + Math.floor((s % 3600) / 60) + ' mnt' : Math.floor(s / 60) + ' mnt';
  }
};

/* ---------- STATE & SaveManager ---------- */
let S = null;
const newToday = () => ({ revenue: 0, expense: 0, orders: 0, sat: 0, combo: 0, bestCombo: 0 });
const defaultState = () => ({
  version: 2, shopName: 'FOTOCOPY JAYA', cash: CONFIG.startCash, invested: 0, xp: 0, rep: 50,
  day: 1, clock: 0, speed: 1, branch: 0, unlocked: [true, false, false, false],
  machines: { copier: 1, binder: 1, kasir: 1 }, staff: { kasir: 0, operator: 0, jilid: 0 },
  stock: { a4_70: 300, a4_80: 100, f4: 100, foto: 20, buffalo: 30 }, toner: { k: 100, c: 100, m: 100, y: 100 },
  totals: { orders: 0, revenue: 0 }, today: newToday(), bills: 0, tax: 0, debt: 0, pending: 0,
  missions: [], milestone: 0, best: { wealth: 0, orders: 0, day: 1 }, log: [],
  settings: { mute: false, lite: false }, hintStep: 0, lastSeen: 0
});

function deepMerge(base, saved) {
  for (const key in saved) {
    const isObj = (v) => v && typeof v === 'object' && !Array.isArray(v);
    base[key] = isObj(base[key]) && isObj(saved[key]) ? deepMerge(base[key], saved[key]) : saved[key];
  }
  return base;
}

const SaveManager = {
  timer: 0, errors: 0, disabled: false,
  load() {
    try {
      const raw = localStorage.getItem(CONFIG.saveKey);
      if (raw) { S = deepMerge(defaultState(), JSON.parse(raw)); S.version = 2; return true; }
    } catch (err) { /* penyimpanan tidak tersedia */ }
    S = defaultState();
    return false;
  },
  save() {
    if (this.disabled || !S) return;
    try { S.lastSeen = Date.now(); localStorage.setItem(CONFIG.saveKey, JSON.stringify(S)); }
    catch (err) { if (!this.errors++) UI.toast('Gagal menyimpan (penyimpanan penuh atau mode privat)'); }
  },
  mark() { clearTimeout(this.timer); this.timer = setTimeout(() => this.save(), 1500); },
  flush() { clearTimeout(this.timer); this.save(); },
  exportJSON() { return JSON.stringify(S); },
  importJSON(text) {
    try {
      const data = JSON.parse(text);
      if (!data || typeof data.cash !== 'number') throw new Error('bad');
      S = deepMerge(defaultState(), data);
      this.flush();
      location.reload();
    } catch (err) { UI.toast('Data save tidak valid'); }
  },
  reset() {
    try { localStorage.removeItem(CONFIG.saveKey); } catch (err) { /* abaikan */ }
    this.disabled = true;
    location.reload();
  }
};

/* ---------- AudioManager (Web Audio, aktif setelah gestur pertama) ---------- */
const AudioManager = {
  ctx: null,
  init() {
    try {
      if (!this.ctx) this.ctx = new (window.AudioContext || window.webkitAudioContext)();
      if (this.ctx.state === 'suspended') this.ctx.resume();
    } catch (err) { this.ctx = null; }
  },
  tone(freq, dur, type = 'sine', vol = 0.06, delay = 0) {
    if (!this.ctx || (S && S.settings.mute)) return;
    try {
      const osc = this.ctx.createOscillator(), gain = this.ctx.createGain(), t = this.ctx.currentTime + delay;
      osc.type = type;
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(vol, t);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      osc.connect(gain); gain.connect(this.ctx.destination);
      osc.start(t); osc.stop(t + dur);
    } catch (err) { /* abaikan */ }
  },
  play(name) {
    const sounds = {
      click: () => this.tone(620, 0.05, 'triangle'),
      coin: () => { this.tone(988, 0.1, 'square', 0.04); this.tone(1319, 0.2, 'square', 0.04, 0.08); },
      alert: () => this.tone(440, 0.25, 'sawtooth', 0.05),
      jam: () => this.tone(110, 0.3, 'sawtooth', 0.08),
      hum: () => this.tone(90, 0.4, 'sine', 0.05),
      up: () => [523, 659, 784, 1047].forEach((f, i) => this.tone(f, 0.3, 'triangle', 0.07, i * 0.08))
    };
    if (sounds[name]) sounds[name]();
  }
};
['pointerdown', 'keydown'].forEach((evt) => addEventListener(evt, () => AudioManager.init(), { passive: true }));
