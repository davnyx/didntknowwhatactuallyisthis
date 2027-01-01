'use strict';

/* ---------- Meja Kerja: nampan, flashdisk, editor file, cetak, jilid, kasir ---------- */
const BENCH_LABELS = { nampan: 'Nampan & Toner', usb: 'Flashdisk', file: 'Edit File', cetak: 'Cetak', finishing: 'Jilid', kasir: 'Kasir' };
const BIND_NAMES = { lakban: 'Lakban', spiral: 'Spiral', softcover: 'Softcover' };
const MARGIN_PRESETS = { sempit: [1, 1, 1, 1], normal: [2, 2, 2, 2], skripsi: [4, 4, 3, 3] }; // kiri, atas, kanan, bawah (cm)
const MARGIN_NAMES = { sempit: 'Sempit 1-1-1-1', normal: 'Normal 2-2-2-2', skripsi: 'Skripsi 4-4-3-3' };
const NOTES = [100000, 50000, 20000, 10000, 5000, 2000, 1000];

const Workbench = {
  job: null, steps: [], index: 0, acc: 1, st: {}, drag: null,

  init() {
    const bench = $('bench'), stage = $('benchStage');
    bench.addEventListener('click', (e) => this.onClick(e));
    stage.addEventListener('input', (e) => this.onInput(e));
    ['pointerdown', 'pointermove', 'pointerup', 'pointercancel'].forEach((t) => stage.addEventListener(t, (e) => this.onPointer(e)));
  },

  open(c) {
    const o = c.order;
    if (S.stock[o.paper] < c.units) {
      UI.toast('Stok ' + Sim.paper(o.paper).name + ' kurang. Isi di Toko atau minta Paket Darurat.');
      return;
    }
    Sim.active = c; Game.setMode('MINIGAME');
    this.job = c; this.acc = 1; this.index = 0; this.drag = null;
    this.steps = ['nampan'].concat(o.usb ? ['usb'] : [], ['file', 'cetak'], o.bind ? ['finishing'] : [], S.staff.kasir > 0 ? [] : ['kasir']);
    const base = Sim.basePrice(c), step = base < 10000 ? 10000 : base < 50000 ? 50000 : 100000;
    const paid = Math.ceil((base + 1) / step) * step;
    const real = shuffle(['Skripsi_Final_FIX2.pdf', 'Lampiran_Asli.docx', 'Revisi_Bab3.pdf', 'Proposal_Final.docx']).slice(0, 3);
    const fake = shuffle(['Skripsi_Final_FIX2.exe', 'DATA_RAHASIA.lnk', 'Lampiran_Asli.bat']);
    this.st = {
      open: false, paper: null, gap: 55, wrong: {},
      files: shuffle(real.map((n) => ({ n, real: true })).concat(fake.map((n) => ({ n, real: false })))), picked: {},
      typos: o.typos.map((t) => ({ ...t, fixed: false, picking: false, alts: shuffle(t.alts) })),
      margin: 'normal', color: false, duplex: false, optsChecked: false,
      printState: 'idle', bindTarget: randInt(25, 80), bindValue: 50, bound: false,
      base, paid, change: paid - base, given: 0, skipChange: false
    };
    $('benchOrder').textContent = o.title + ' · ' + c.units + ' lembar · ' + FORMAT.rp(base);
    $('bench').dataset.open = 'true'; UI.syncBackdrop();
    Game.hint(1); AudioManager.play('click');
    this.render();
  },

  close() {
    $('bench').dataset.open = 'false';
    Sim.active = null; this.job = null;
    Game.setMode('PLAYING'); UI.syncBackdrop();
  },
  pause() { this.close(); UI.toast('Pekerjaan ditunda, pelanggan masih menunggu'); },

  /* ---- Navigasi langkah ---- */
  next() {
    if (!this.validate(this.steps[this.index])) return;
    if (this.index >= this.steps.length - 1) return this.finish();
    this.index++; this.render();
  },
  back() { if (this.index > 0) { this.index--; this.render(); } },

  finish() {
    const unfixed = this.st.typos.filter((t) => !t.fixed).length;
    const acc = clamp(this.acc - unfixed * 0.1, 0, 1);
    const res = Sim.finishJob(this.job, { accuracy: acc, noTip: this.st.skipChange });
    this.close();
    UI.toast(res.line + ' +' + FORMAT.rp(res.pay));
    Game.hint(3);
  },

  validate(step) {
    const o = this.job.order, st = this.st, fail = (msg) => { UI.toast(msg); return false; };
    if (step === 'nampan') {
      const need = o.color ? ['k', 'c', 'm', 'y'] : ['k'];
      const empty = need.find((t) => S.toner[t] < 15);
      if (empty) return fail('Toner ' + empty.toUpperCase() + ' hampir habis, ganti dulu!');
      if (st.paper !== o.paper) return fail('Pilih kertas yang diminta: ' + Sim.paper(o.paper).name);
      if (Math.abs(st.gap - Math.round(Sim.paper(o.paper).ratio * 100)) > 3) return fail('Pemandu lebar belum pas dengan kertas');
      if (st.open) return fail('Dorong nampan sampai tertutup');
    }
    if (step === 'usb' && Object.values(st.picked).filter((v) => v === true).length < 3) return fail('Pilih 3 file asli (.pdf / .docx)');
    if (step === 'file') {
      if (!this.marginOk()) return fail('Margin belum sesuai (garis merah)' + (o.margin ? ': pakai Skripsi 4-4-3-3' : ': minimal 2-2-2-2'));
      if (!st.optsChecked) {
        st.optsChecked = true;
        if (st.color !== o.color) this.acc -= 0.1;
        if (st.duplex !== o.duplex) this.acc -= 0.05;
      }
    }
    if (step === 'cetak' && st.printState !== 'done') return fail('Cetak dulu sampai selesai');
    if (step === 'finishing' && !st.bound) return fail('Tekan Rekatkan dulu');
    if (step === 'kasir' && st.given !== st.change && !st.skipChange) return fail('Kembalian belum pas');
    return true;
  },
  marginOk() {
    const o = this.job.order, m = MARGIN_PRESETS[this.st.margin], req = o.margin || [2, 2, 2, 2];
    return o.margin ? m.every((v, i) => v === req[i]) : m.every((v, i) => v >= req[i]);
  },
  shake() { const b = $('bench'); b.classList.remove('shake'); void b.offsetWidth; b.classList.add('shake'); },

  /* ---- Render ---- */
  render() {
    const step = this.steps[this.index];
    $('benchSteps').innerHTML = this.steps.map((s, i) =>
      '<li class="' + (i < this.index ? 'is-done' : i === this.index ? 'is-current' : '') + '">' + BENCH_LABELS[s] + '</li>').join('');
    $('benchStage').innerHTML = this['view_' + step]();
    $('benchHint').textContent = this.hint(step);
    $('benchBack').disabled = this.index === 0;
    $('benchNext').textContent = this.index === this.steps.length - 1 ? 'Selesai' : 'Lanjut';
  },
  hint(step) {
    const o = this.job.order;
    return {
      nampan: 'Tarik nampan, pilih ' + Sim.paper(o.paper).name + ', rapikan pemandu, ganti toner jika habis.',
      usb: 'Pilih HANYA file .pdf / .docx. Hindari .exe .lnk .bat!',
      file: 'Betulkan typo (ketuk teks bergaris merah), atur margin dan opsi cetak.',
      cetak: 'Tekan Cetak. Kalau macet, tarik kertas ke atas.',
      finishing: 'Geser ke angka target lalu tekan Rekatkan.',
      kasir: 'Berikan kembalian dengan nominal yang pas.'
    }[step];
  },
  paperMini: (id) => Sim.paper(id),

  view_nampan() {
    const o = this.job.order, st = this.st, p = Sim.paper(o.paper), need = o.color ? 'kcmy' : 'k';
    const target = Math.round(p.ratio * 100), aligned = Math.abs(st.gap - target) <= 3;
    const toner = ['k', 'c', 'm', 'y'].map((t) =>
      '<button class="toner toner-' + t + (S.toner[t] < 15 && need.includes(t) ? ' is-empty' : '') + '" data-bw="toner:' + t + '" aria-label="Ganti toner ' + t.toUpperCase() + '">' +
      t.toUpperCase() + '<small>' + Math.round(S.toner[t]) + '%</small></button>').join('');
    const papers = st.open ? '<div class="opt-grid">' + CONFIG.papers.map((x) =>
      '<button class="opt" aria-pressed="' + (st.paper === x.id) + '" data-bw="paper:' + x.id + '">' + x.name + '</button>').join('') + '</div>' +
      '<label>Lebar pemandu (target ±' + target + ')<input class="range" id="gapRange" type="range" min="40" max="90" value="' + st.gap + '"></label>' : '';
    return '<p>Pelanggan minta kertas <b>' + p.name + '</b> · ' + this.job.units + ' lembar. Ganti toner ' + FORMAT.rp(CONFIG.tonerCost) + ' (ketuk kotaknya).</p>' +
      '<div class="toner-bay">' + toner + '</div>' +
      '<div class="tray"><div class="tray-drawer" style="--open:' + (st.open ? 1 : 0) + '">' +
      '<i class="guide' + (aligned ? ' is-aligned' : '') + '" id="gL" style="left:' + (50 - st.gap / 2) + '%"></i>' +
      '<i class="guide' + (aligned ? ' is-aligned' : '') + '" id="gR" style="left:' + (50 + st.gap / 2) + '%"></i>' +
      '<i class="paper-stack" style="width:' + target + '%"></i></div></div>' +
      '<button class="btn" data-bw="tray">' + (st.open ? 'Dorong Nampan Masuk' : 'Tarik Nampan') + '</button>' + papers;
  },
  view_usb() {
    return '<p>Colok flashdisk pelanggan. Mana file yang aman?</p><div class="file-list">' + this.st.files.map((f, i) => {
      const s = this.st.picked[i];
      return '<button class="file' + (s === undefined ? '' : s ? ' is-ok' : ' is-bad') + '" data-bw="usb:' + i + '">📄 ' + f.n + '</button>';
    }).join('') + '</div>';
  },
  view_file() {
    const o = this.job.order, st = this.st, p = Sim.paper(o.paper), m = MARGIN_PRESETS[st.margin];
    const px = (cm) => ((cm / 21) * 100).toFixed(1) + '%', py = (cm) => ((cm / 29.7) * 100).toFixed(1) + '%';
    const body = st.typos.map((t, i) => '<p><button class="typo' + (t.fixed ? ' is-fixed' : '') + '" data-bw="typo:' + i + '">' + (t.fixed ? t.right : t.wrong) + '</button> — hal. ' + (i + 1) + '</p>').join('');
    const picker = st.typos.map((t, i) => t.picking
      ? '<div class="chip-row">' + t.alts.map((a, j) => '<button class="chip" data-bw="fix:' + i + ':' + j + '">' + a + '</button>').join('') + '</div>' : '').join('');
    const opt = (label, cmd, on) => '<button class="opt" aria-pressed="' + on + '" data-bw="' + cmd + '">' + label + '</button>';
    return '<p>Pelanggan minta: <b>' + (o.color ? 'Warna' : 'Hitam-putih') + '</b>, <b>' + (o.duplex ? 'bolak-balik' : '1 sisi') + '</b>, ' + this.job.units + ' salinan.</p>' +
      '<div class="page-wrap"><i class="ruler-x"></i><i class="ruler-y"></i>' +
      '<div class="page' + (this.marginOk() ? '' : ' is-overflow') + '" style="--ar:' + p.ratio + ';--ml:' + px(m[0]) + ';--mt:' + py(m[1]) + ';--mr:' + px(m[2]) + ';--mb:' + py(m[3]) + '">' +
      '<i class="page-margin"></i><p><b>Universitas Nusantara</b></p>' + body + '<p>(copas dari grup WA) Menimbang bahwa menimbang itu penting.</p></div></div>' + picker +
      '<div class="opt-grid">' + Object.keys(MARGIN_PRESETS).map((k) => opt(MARGIN_NAMES[k], 'margin:' + k, st.margin === k)).join('') + '</div>' +
      '<div class="opt-grid">' + opt('Hitam-Putih', 'color:0', !st.color) + opt('Warna', 'color:1', st.color) + opt('1 Sisi', 'duplex:0', !st.duplex) + opt('Bolak-Balik', 'duplex:1', st.duplex) + '</div>';
  },
  view_cetak() {
    const s = this.st.printState;
    if (s === 'idle') return '<button class="btn btn-block" data-bw="print">🖨️ Cetak Sekarang</button>';
    if (s === 'printing') return '<p>Mencetak… 🖨️</p>';
    if (s === 'jam') return '<p><b>Kertas macet!</b> Geser kertas ke atas untuk menariknya.</p><div class="jam-zone"><div class="jam-paper"></div></div>';
    return '<p class="pos">✅ Tercetak rapi. Lanjut!</p>';
  },
  view_finishing() {
    const o = this.job.order, st = this.st;
    return '<p>Jilid <b>' + BIND_NAMES[o.bind] + '</b>: geser ke angka <b>' + st.bindTarget + '</b>, lalu rekatkan.</p>' +
      '<input class="range" id="bindRange" type="range" min="0" max="100" value="' + st.bindValue + '" aria-label="Posisi jilid">' +
      (st.bound ? '<p class="pos">✅ Jilid selesai.</p>' : '<button class="btn btn-block" data-bw="bind">Rekatkan</button>');
  },
  view_kasir() {
    const st = this.st;
    return '<p>Nota <b>' + FORMAT.rp(st.base) + '</b> · dibayar <b>' + FORMAT.rp(st.paid) + '</b> · kembalian <b>' + FORMAT.rp(st.change) + '</b></p>' +
      '<p>Diberikan: <b class="' + (st.given > st.change ? 'neg' : 'pos') + '">' + FORMAT.rp(st.given) + '</b></p>' +
      '<div class="cash-grid">' + NOTES.map((n) => '<button class="note note-' + Math.max(n / 1000, 2) + 'k" data-bw="note:' + n + '">' + FORMAT.rp(n) + '</button>').join('') + '</div>' +
      '<div class="chip-row"><button class="chip" data-bw="reset-change">Ulang</button><button class="chip" data-bw="skip-change">Lewati (tanpa tip)</button></div>';
  },

  /* ---- Input ---- */
  onClick(e) {
    const a = e.target.closest('[data-action]');
    if (a && a.dataset.action.indexOf('bench-') === 0) {
      const n = a.dataset.action;
      if (n === 'bench-next') this.next(); else if (n === 'bench-back') this.back(); else this.pause();
      return;
    }
    const b = e.target.closest('[data-bw]');
    if (b && this.job) { const [cmd, x, y] = b.dataset.bw.split(':'); this.command(cmd, x, y); }
  },
  command(cmd, x, y) {
    const o = this.job.order, st = this.st;
    AudioManager.play('click');
    switch (cmd) {
      case 'tray': st.open = !st.open; break;
      case 'paper':
        if (x !== o.paper && !st.wrong[x]) { st.wrong[x] = true; this.acc -= 0.1; UI.toast('Salah kertas! Cek permintaan pelanggan.'); this.shake(); }
        st.paper = x; break;
      case 'toner':
        if (!Sim.spend(CONFIG.tonerCost, false)) return UI.toast('Kas belum cukup untuk toner');
        S.toner[x] = 100; break;
      case 'usb':
        if (st.picked[+x] !== undefined) return;
        st.picked[+x] = st.files[+x].real;
        if (!st.files[+x].real) { this.acc -= 0.15; UI.toast('🦠 Itu virus! Pelanggan kesal.'); AudioManager.play('jam'); this.shake(); }
        break;
      case 'typo': st.typos.forEach((t, i) => { t.picking = i === +x && !t.fixed ? !t.picking : false; }); break;
      case 'fix': {
        const t = st.typos[+x];
        if (t.alts[+y] === t.right) { t.fixed = true; t.picking = false; } else { this.acc -= 0.05; UI.toast('Bukan itu ejaannya, bang!'); this.shake(); }
        break;
      }
      case 'margin': st.margin = x; break;
      case 'color': st.color = x === '1'; break;
      case 'duplex': st.duplex = x === '1'; break;
      case 'print':
        st.printState = 'printing'; AudioManager.play('hum');
        setTimeout(() => {
          if (this.job !== Sim.active || !this.job || st.printState !== 'printing') return;
          st.printState = Math.random() < 0.18 / (1 + 0.15 * (S.machines.copier - 1)) ? 'jam' : 'done';
          if (st.printState === 'jam') { AudioManager.play('jam'); this.shake(); } else Game.hint(2);
          this.render();
        }, 1200);
        break;
      case 'bind': {
        const err = Math.abs(st.bindValue - st.bindTarget);
        this.acc -= clamp(err / 150, 0, 0.2); st.bound = true;
        UI.toast(err <= 8 ? 'Jilid rapi!' : 'Jilidnya agak miring…'); break;
      }
      case 'note': st.given += +x; break;
      case 'reset-change': st.given = 0; break;
      case 'skip-change': st.skipChange = true; this.acc -= 0.05; return this.next();
    }
    this.render();
  },
  onInput(e) {
    const st = this.st;
    if (e.target.id === 'gapRange') {
      st.gap = +e.target.value;
      const target = Math.round(Sim.paper(this.job.order.paper).ratio * 100), ok = Math.abs(st.gap - target) <= 3;
      $('gL').style.left = 50 - st.gap / 2 + '%'; $('gR').style.left = 50 + st.gap / 2 + '%';
      $('gL').classList.toggle('is-aligned', ok); $('gR').classList.toggle('is-aligned', ok);
    }
    if (e.target.id === 'bindRange') st.bindValue = +e.target.value;
  },
  onPointer(e) {
    if (!this.job || this.st.printState !== 'jam') return;
    const paper = $('benchStage').querySelector('.jam-paper');
    if (!paper) return;
    if (e.type === 'pointerdown' && e.target.closest('.jam-paper')) {
      this.drag = { y: e.clientY };
      try { paper.setPointerCapture(e.pointerId); } catch (err) { /* abaikan */ }
    } else if (e.type === 'pointermove' && this.drag) {
      const pull = clamp(e.clientY - this.drag.y, -140, 0);
      paper.style.setProperty('--pull', pull + 'px'); paper.style.setProperty('--tilt', pull / 20 + 'deg');
      if (pull <= -90) {
        this.drag = null; this.st.printState = 'done';
        Sim.progress('jam'); AudioManager.play('click'); UI.toast('✅ Kertas keluar mulus!'); Game.hint(2);
        this.render();
      }
    } else if (this.drag) {
      paper.style.setProperty('--pull', '0px'); paper.style.setProperty('--tilt', '0deg'); this.drag = null;
    }
  }
};
