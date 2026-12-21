import {
  UserApp, Produk, ZoneOngkir, Kontak, Pesanan, TitipGalon,
  PengaturanDepo, ShiftKasir, UserRole, Pengeluaran, HutangToko, SumberKas,
  SetoranKurir, SetoranOwner, UangPegangan, PesananMasuk, Etalase, TautanPesan, PesananItem, FotoMeter, ModeFotoMeter, Rekening, MutasiKeuangan, JenisMutasi, NotifikasiOwner, SaldoKurir, MetodePembayaran, PermintaanPengeluaran
} from './types';
import { normalisasiHp, hpLokal } from './telepon';
import { berdasarkanWaktu, bisaBatalServis, tanggalMulai } from './mesin';
import { AUTH_AKTIF, adaSesiAkun, keluarAkun } from './auth';
import { 
  DEMO_USERS, INITIAL_PRODUK, INITIAL_ZONA, INITIAL_KONTAK, 
  INITIAL_PESANAN, INITIAL_PENGATURAN 
} from './mockData';
import { recordLocalChange, simpanAman } from './sync';

// Helper to interact with LocalStorage for offline-first speed
export class AppStore {
  // Simpan ke cache lokal lalu antrekan perubahan untuk dikirim ke Supabase
  private static persist(key: string, value: unknown) {
    const oldRaw = localStorage.getItem(key);
    simpanAman(key, JSON.stringify(value));
    recordLocalChange(key, oldRaw, value);
  }

  static getPengaturan(): PengaturanDepo {
    if (typeof window === 'undefined') return INITIAL_PENGATURAN;
    const stored = localStorage.getItem('depo_pengaturan');
    return stored ? JSON.parse(stored) : INITIAL_PENGATURAN;
  }

  // Menghapus password lama (teks biasa) dari data pengaturan. Dipakai di mode login akun, karena password kini
  // dikelola Supabase dan tidak boleh lagi tersimpan di data aplikasi.
  static tanpaPasswordLama(data: PengaturanDepo): PengaturanDepo {
    const bersih: PengaturanDepo = { ...data };
    delete bersih.password_owner;
    if (Array.isArray(bersih.karyawan_list)) {
      bersih.karyawan_list = bersih.karyawan_list.map(k => { const { password, ...sisa } = k; void password; return sisa as typeof k; });
    }
    return bersih;
  }

  static adaPasswordLama(data: PengaturanDepo): boolean {
    return !!data.password_owner || (data.karyawan_list || []).some(k => !!k.password);
  }

  static savePengaturan(data: PengaturanDepo) {
    if (AUTH_AKTIF) data = this.tanpaPasswordLama(data);
    this.persist('depo_pengaturan', data);

    if (data.nama_owner && typeof window !== 'undefined') {
      const users = this.getUsers();
      const ownerIdx = users.findIndex(u => u.role === 'owner');
      if (ownerIdx !== -1) {
        users[ownerIdx].nama = data.nama_owner;
        this.saveUsers(users);
      }

      const currentUser = this.getCurrentUser();
      if (currentUser && currentUser.role === 'owner') {
        currentUser.nama = data.nama_owner;
        this.setCurrentUser(currentUser);
      }
    }

    if (typeof window !== 'undefined') {
      window.dispatchEvent(new Event('depo_pengaturan_updated'));
      this.perbaruiEtalase();
    }
  }

  static saveUsers(users: UserApp[]) {
    localStorage.setItem('depo_users', JSON.stringify(users));
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new Event('depo_user_updated'));
    }
  }

  static getProduk(): Produk[] {
    if (typeof window === 'undefined') return INITIAL_PRODUK;
    const stored = localStorage.getItem('depo_produk');
    return stored ? JSON.parse(stored) : INITIAL_PRODUK;
  }

  static saveProduk(data: Produk[]) {
    this.persist('depo_produk', data);
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new Event('depo_produk_updated'));
      this.perbaruiEtalase();
    }
  }

  static getZona(): ZoneOngkir[] {
    if (typeof window === 'undefined') return INITIAL_ZONA;
    const stored = localStorage.getItem('depo_zona');
    return stored ? JSON.parse(stored) : INITIAL_ZONA;
  }

  static saveZona(data: ZoneOngkir[]) {
    this.persist('depo_zona', data);
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new Event('depo_zona_updated'));
    }
  }

  // Urutan tampilan pelanggan: Pelanggan Umum (kt-1) paling atas, sisanya A sampai Z (huruf besar/kecil tidak berpengaruh)
  static urutkanKontak<T extends { id: string; nama: string }>(list: T[]): T[] {
    return [...list].sort((a, b) => {
      if (a.id === 'kt-1') return b.id === 'kt-1' ? 0 : -1;
      if (b.id === 'kt-1') return 1;
      return (a.nama || '').trim().localeCompare((b.nama || '').trim(), 'id', { sensitivity: 'base', numeric: true });
    });
  }

  static getKontak(): Kontak[] {
    if (typeof window === 'undefined') return INITIAL_KONTAK;
    const stored = localStorage.getItem('depo_kontak');
    return stored ? JSON.parse(stored) : INITIAL_KONTAK;
  }

  static saveKontak(data: Kontak[]) {
    this.persist('depo_kontak', data);
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new Event('depo_kontak_updated'));
      this.sinkronTautan();
    }
  }

  static bayarHutangPelanggan(kontakId: string, jumlahBayar: number, metode: any, catatan?: string): Pesanan {
    const kontakList = this.getKontak();
    const idx = kontakList.findIndex(k => k.id === kontakId);
    if (idx === -1) {
      throw new Error('Pelanggan tidak ditemukan!');
    }

    const hutangAwal = kontakList[idx].hutang_saat_ini || 0;
    const sisaHutangBaru = Math.max(0, hutangAwal - jumlahBayar);
    kontakList[idx].hutang_saat_ini = sisaHutangBaru;
    this.saveKontak(kontakList);

    const currentUser = this.getCurrentUser();
    const newNotaNo = `PAY-HTG-${this.tanggalHariIni().replace(/-/g,'')}-${Math.floor(100 + Math.random() * 900)}`;

    const newPesanan: Pesanan = {
      id: `psn-pay-${Date.now()}`,
      no_nota: newNotaNo,
      kontak_id: kontakId,
      nama_pelanggan: kontakList[idx].nama,
      tipe_transaksi: 'pelunasan_hutang',
      items: [{
        id: `item-pay-${Date.now()}`,
        produk_id: 'prod-pay',
        nama_produk: `Pelunasan Utang (Sisa: ${this.formatRupiah(sisaHutangBaru)})`,
        jumlah: 1,
        harga_satuan: jumlahBayar,
        subtotal: jumlahBayar,
        dihitung_ongkir: false
      }],
      subtotal_produk: jumlahBayar,
      tarif_ongkir_per_unit: 0,
      total_unit_ongkir: 0,
      total_ongkir: 0,
      diskon: 0,
      total_akhir: jumlahBayar,
      status_pesanan: 'selesai',
      status_pembayaran: 'lunas',
      pembayaran_details: [{ metode: metode, jumlah: jumlahBayar }],
      total_dibayar: jumlahBayar,
      sisa_hutang: sisaHutangBaru,
      kasir_id: currentUser.id,
      catatan: catatan || `Pelunasan hutang oleh ${kontakList[idx].nama}`,
      created_at: new Date().toISOString()
    };

    this.addPesanan(newPesanan);
    return newPesanan;
  }

  static getPesanan(): Pesanan[] {
    if (typeof window === 'undefined') return INITIAL_PESANAN;
    const stored = localStorage.getItem('depo_pesanan');
    if (stored === null) {
      if (AUTH_AKTIF) return []; // mode akun: tidak membuat pesanan contoh (bisa terunggah ke server asli)
      localStorage.setItem('depo_pesanan', JSON.stringify(INITIAL_PESANAN));
      return INITIAL_PESANAN;
    }
    return JSON.parse(stored);
  }

  static savePesanan(data: Pesanan[]) {
    this.persist('depo_pesanan', data);
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new Event('depo_pesanan_updated'));
      this.sinkronStatusPesananMasuk();
      this.sinkronTautan();
    }
  }

  static addPesanan(pesanan: Pesanan) {
    const list = this.getPesanan();
    list.unshift(pesanan);
    this.savePesanan(list);
  }

  static updatePesananStatus(id: string, status: Pesanan['status_pesanan'], statusBayar?: Pesanan['status_pembayaran']) {
    const list = this.getPesanan();
    const idx = list.findIndex(p => p.id === id);
    if (idx !== -1) {
      list[idx].status_pesanan = status;
      // Pesanan hutang tetap berstatus hutang sampai dilunasi lewat menu Bayar Hutang
      if (statusBayar && list[idx].status_pembayaran !== 'hutang') list[idx].status_pembayaran = statusBayar;
      if (status === 'terkirim' || status === 'selesai') {
        if (!list[idx].terkirim_at) {
          list[idx].terkirim_at = new Date().toISOString();
        }
      } else {
        delete list[idx].terkirim_at;
      }
      this.savePesanan(list);
    }
  }

  // ---------------------------------------------------------------------
  // Uang antar (kurir) dan kas laci
  //
  // Pesanan antar bayar tunai: uangnya diterima KURIR dulu (bukan langsung masuk laci).
  // Uang baru masuk laci saat kasir mencatat SETORAN dari kurir, kapan saja dan berapa saja.
  //   saldo kurir = tunai yang diterima kurir - total setoran yang sudah diterima kasir
  // ---------------------------------------------------------------------

  // Tunai yang langsung masuk laci dari satu pesanan (pesanan antar tunai tidak dihitung: lewat kurir)
  static tunaiLangsung(p: Pesanan): number {
    if (!p || p.bayar_ke_kurir) return 0;
    const adaTunai = Array.isArray(p.pembayaran_details) && p.pembayaran_details.some(d => d && d.metode === 'tunai');
    const nilai = p.batal_info?.kas_dipertahankan ? (p.batal_info.total_asli || 0) : (p.total_akhir || 0);
    return adaTunai ? nilai : 0;
  }

  static totalTunaiLangsung(list: Pesanan[]): number {
    return (list || []).reduce((acc, p) => acc + this.tunaiLangsung(p), 0);
  }

  static getSetoranKurir(): SetoranKurir[] {
    if (typeof window === 'undefined') return [];
    const stored = localStorage.getItem('depo_setoran_kurir');
    return stored ? JSON.parse(stored) : [];
  }

  static saveSetoranKurir(data: SetoranKurir[]) {
    this.persist('depo_setoran_kurir', data);
    window.dispatchEvent(new Event('depo_setoran_kurir_updated'));
  }

  // Total setoran kurir yang diterima kasir sejak waktu tertentu (setoran yang dibatalkan tidak dihitung)
  static totalSetoranSejak(sinceMs: number): number {
    return this.getSetoranKurir()
      .filter(s => !s.dibatalkan && new Date(s.tanggal).getTime() >= sinceMs)
      .reduce((acc, s) => acc + (s.nominal || 0), 0);
  }

  static getSetoranOwner(): SetoranOwner[] {
    if (typeof window === 'undefined') return [];
    const stored = localStorage.getItem('depo_setoran_owner');
    return stored ? JSON.parse(stored) : [];
  }

  static saveSetoranOwner(data: SetoranOwner[]) {
    this.persist('depo_setoran_owner', data);
    window.dispatchEvent(new Event('depo_setoran_owner_updated'));
  }

  // Hitungan kas laci kasir di satu rentang waktu (satu-satunya rumus; dipakai semua halaman).
  // Hanya pengeluaran bersumber laci yang mengurangi laci; uang yang diserahkan/diambil owner juga keluar dari laci.
  static hitungKasLaci(saldoAwal: number, sinceMs: number, untilMs: number = Infinity) {
    const dalam = (iso: string) => {
      const t = new Date(iso).getTime();
      return t >= sinceMs && t <= untilMs;
    };
    const pesanan = this.getPesanan().filter(p => p && dalam(p.created_at));
    const tunaiLangsung = this.totalTunaiLangsung(pesanan);
    const setoranKurir = this.getSetoranKurir()
      .filter(s => !s.dibatalkan && dalam(s.tanggal))
      .reduce((acc, s) => acc + (s.nominal || 0), 0);
    const pengeluaranLaci = this.getPengeluaran().filter(p => dalam(p.tanggal) && (!p.sumber_kas || p.sumber_kas === 'laci'));
    const adaMasuk = (p: Pengeluaran) => p.tipe_arus_kas === 'masuk' || p.kategori === 'pengembalian_kasbon';
    const kasbonKembali = pengeluaranLaci.filter(adaMasuk).reduce((acc, p) => acc + (p.nominal || 0), 0);
    const keluar = pengeluaranLaci.filter(p => !adaMasuk(p)).reduce((acc, p) => acc + (p.nominal || 0), 0);
    const diserahkanOwner = this.getSetoranOwner()
      .filter(s => s.status !== 'dibatalkan' && (
        (!s.saat_tutup && dalam(s.waktu)) ||
        // setoran tutup shift yang masih dipegang kasir saat shift baru dibuka: keluar dari laci begitu owner menerimanya
        (s.saat_tutup && s.dibawa_ke_shift_baru && s.status === 'diterima' && dalam(s.diterima_at || s.waktu))
      ))
      .reduce((acc, s) => acc + (s.nominal || 0), 0);
    return {
      saldoAwal,
      tunaiLangsung,
      setoranKurir,
      tunaiMasuk: tunaiLangsung + setoranKurir,
      kasbonKembali,
      keluar,
      diserahkanOwner,
      ekspektasi: saldoAwal + tunaiLangsung + setoranKurir + kasbonKembali - keluar - diserahkanOwner
    };
  }

  // Kas laci shift yang sedang berjalan (null jika tidak ada shift aktif)
  static getKasLaciAktif(): ReturnType<typeof AppStore.hitungKasLaci> | null {
    const shift = this.getShiftAktif();
    return shift ? this.hitungKasLaci(shift.saldo_awal, new Date(shift.waktu_buka).getTime()) : null;
  }

  // Sisa uang di laci saat shift terakhir ditutup (petunjuk untuk modal awal shift berikutnya)
  static getSisaLaciShiftTerakhir(): number {
    const terakhir = this.getShiftList().find(s => s.status === 'tutup');
    if (!terakhir) return 0;
    const dasar = terakhir.sisa_laci_saat_tutup !== undefined ? terakhir.sisa_laci_saat_tutup : (terakhir.saldo_akhir_aktual || 0);
    return dasar + this.getSetoranTutupTertunda().reduce((a, s) => a + (s.nominal || 0), 0);
  }

  // Setoran yang dibuat saat tutup shift terakhir dan belum diterima owner: uangnya masih dipegang kasir,
  // jadi ikut menjadi saldo awal shift berikutnya.
  static getSetoranTutupTertunda(): SetoranOwner[] {
    const terakhir = this.getShiftList().find(s => s.status === 'tutup');
    if (!terakhir) return [];
    return this.getSetoranOwner().filter(s => s.saat_tutup && s.status === 'menunggu' && s.shift_id === terakhir.id);
  }

  // Kasir menyerahkan uang dari laci ke owner (owner menerima dan memeriksa jumlahnya belakangan)
  static serahkanKeOwner(nominal: number, catatan?: string, opsi?: { abaikanSerupa?: boolean }): SetoranOwner {
    const shift = this.getShiftAktif();
    if (!shift) throw new Error('Belum ada shift yang dibuka.');
    const jumlah = Math.round(nominal);
    if (!(jumlah > 0)) throw new Error('Nominal harus lebih besar dari Rp 0!');
    const laci = this.getKasLaciAktif();
    if (laci && jumlah > laci.ekspektasi) {
      throw new Error(`Uang di laci hanya ${this.formatRupiah(laci.ekspektasi)}, tidak cukup untuk menyerahkan ${this.formatRupiah(jumlah)}.`);
    }
    // Penjaga dobel: jumlah yang sama dari kasir yang sama di hari yang sama (yang sudah dibatalkan tidak dihitung)
    const hariIni = this.tanggalHariIni();
    const serupa = this.getSetoranOwner().find(x => x.jenis === 'serah_kasir' && x.kasir_id === shift.kasir_id && x.status !== 'dibatalkan'
      && x.nominal === jumlah && this.tanggalDariIso(x.waktu) === hariIni);
    if (serupa) this.tolakDobel(serupa.waktu, jumlah, 'Penyerahan ke owner', opsi);

    const user = this.getCurrentUser();
    const s: SetoranOwner = {
      id: `sto-${Date.now()}`,
      waktu: new Date().toISOString(),
      jenis: 'serah_kasir',
      kasir_id: shift.kasir_id,
      kasir_nama: shift.kasir_nama || user.nama,
      shift_id: shift.id,
      nominal: jumlah,
      status: 'menunggu',
      catatan: catatan?.trim() || undefined
    };
    const list = this.getSetoranOwner();
    list.unshift(s);
    this.saveSetoranOwner(list);
    this.addNotifikasi({
      jenis: 'setoran_owner',
      judul: 'Setoran kasir menunggu diterima',
      pesan: `${s.kasir_nama} menyerahkan ${this.formatRupiah(jumlah)} dari laci. Buka Keuangan Owner untuk menerimanya.`,
      dibuat_oleh: user.nama,
      rujukan_id: s.id
    });
    return s;
  }

  // Owner mengambil uang langsung dari laci (langsung sah, tanpa menunggu kasir)
  static ambilDariLaciOlehOwner(nominal: number, catatan?: string): SetoranOwner {
    const shift = this.getShiftAktif();
    if (!shift) throw new Error('Belum ada shift yang dibuka, jadi tidak ada laci yang bisa diambil.');
    const jumlah = Math.round(nominal);
    if (!(jumlah > 0)) throw new Error('Nominal harus lebih besar dari Rp 0!');
    const laci = this.getKasLaciAktif();
    if (laci && jumlah > laci.ekspektasi) {
      throw new Error(`Uang di laci hanya ${this.formatRupiah(laci.ekspektasi)}, tidak cukup untuk mengambil ${this.formatRupiah(jumlah)}.`);
    }
    const user = this.getCurrentUser();
    const s: SetoranOwner = {
      id: `sto-${Date.now()}`,
      waktu: new Date().toISOString(),
      jenis: 'ambil_owner',
      kasir_id: shift.kasir_id,
      kasir_nama: shift.kasir_nama || '',
      shift_id: shift.id,
      nominal: jumlah,
      status: 'diterima',
      nominal_diterima: jumlah,
      selisih: 0,
      diterima_oleh: user.nama,
      diterima_at: new Date().toISOString(),
      catatan: catatan?.trim() || undefined
    };
    const list = this.getSetoranOwner();
    list.unshift(s);
    this.saveSetoranOwner(list);
    return s;
  }

  // Owner menerima setoran kasir dan mengisi uang yang benar-benar diterima; kurangnya tercatat sebagai selisih kasir
  static terimaSetoranOwner(id: string, nominalDiterima: number): SetoranOwner {
    const list = this.getSetoranOwner();
    const s = list.find(x => x.id === id);
    if (!s) throw new Error('Data setoran tidak ditemukan!');
    if (s.status !== 'menunggu') throw new Error('Setoran ini sudah diproses.');
    const diterima = Math.round(nominalDiterima);
    if (!(diterima >= 0)) throw new Error('Nominal diterima tidak valid.');
    const user = this.getCurrentUser();
    s.status = 'diterima';
    s.nominal_diterima = diterima;
    s.selisih = diterima - s.nominal;
    s.diterima_oleh = user.nama;
    s.diterima_at = new Date().toISOString();
    this.saveSetoranOwner(list);
    return s;
  }

  // Setoran yang masih menunggu boleh dibatalkan, oleh kasir pengirimnya (mis. salah ketik) atau oleh owner/admin
  // (mis. salah setor atau dobel): uangnya kembali ke hitungan laci
  static batalkanSetoranOwner(id: string, alasan?: string): SetoranOwner {
    const list = this.getSetoranOwner();
    const s = list.find(x => x.id === id);
    if (!s) throw new Error('Data setoran tidak ditemukan!');
    if (s.status !== 'menunggu') throw new Error('Hanya setoran yang masih menunggu yang bisa dibatalkan.');
    s.status = 'dibatalkan';
    s.dibatalkan_oleh = this.getCurrentUser()?.nama;
    if (alasan && alasan.trim()) s.alasan_batal = alasan.trim();
    this.saveSetoranOwner(list);
    return s;
  }

  // ===== Pesanan online dari halaman publik /pesan =====

  static getPesananMasuk(): PesananMasuk[] {
    if (typeof window === 'undefined') return [];
    const stored = localStorage.getItem('depo_pesanan_masuk');
    return stored ? JSON.parse(stored) : [];
  }

  static savePesananMasuk(data: PesananMasuk[]) {
    this.persist('depo_pesanan_masuk', data);
    window.dispatchEvent(new Event('depo_pesanan_masuk_updated'));
  }

  static jumlahPesananMasukBaru(): number {
    return this.getPesananMasuk().filter(p => p.status === 'baru').length;
  }

  // Pesanan online yang sudah dikonfirmasi dan belum sampai (menjadi tugas antar kurir)
  static pesananMasukDalamAntaran(): PesananMasuk[] {
    const psn = this.getPesanan();
    return this.getPesananMasuk().filter(pm => {
      if (pm.status !== 'dikonfirmasi' || !pm.pesanan_id || pm.tahap === 'terkirim' || pm.tahap === 'batal') return false;
      const p = psn.find(x => x.id === pm.pesanan_id);
      return !p || (p.status_pesanan !== 'terkirim' && p.status_pesanan !== 'selesai' && p.status_pesanan !== 'batal');
    });
  }

  static getEtalase(): Etalase | null {
    if (typeof window === 'undefined') return null;
    const stored = localStorage.getItem('depo_etalase');
    return stored ? JSON.parse(stored) : null;
  }

  // Ringkasan toko untuk halaman publik. Hanya perangkat owner/admin yang menulis, dan hanya kalau isinya berubah.
  static perbaruiEtalase() {
    if (typeof window === 'undefined') return;
    const role = this.getCurrentUser().role;
    if (role !== 'owner' && role !== 'admin') return;
    const p = this.getPengaturan();
    const wa = normalisasiHp(p.wa_business || '');
    const baru: Etalase = {
      aktif: !!p.pesan_online_aktif && !!wa,
      nama: ((p.header_struk || '').split('\n').map(s => s.trim()).find(Boolean)) || p.nama_depo || 'Depo Air',
      wa: wa || '',
      produk: this.getProduk().filter(x => x && x.aktif).map(x => ({ id: x.id, nama: x.nama_produk, volume_liter: x.volume_liter, harga: x.harga_tempat }))
    };
    if (JSON.stringify(baru) === JSON.stringify(this.getEtalase())) return;
    this.persist('depo_etalase', baru);
    window.dispatchEvent(new Event('depo_etalase_updated'));
  }

  static cariKontakByHp(hp: string): Kontak | undefined {
    return this.getKontak().find(k => k.id !== 'kt-1' && normalisasiHp(k.no_hp || '') === hp);
  }

  // Saran estimasi antar (menit) dari rata-rata pesanan antar terakhir yang sudah terkirim
  static saranEstimasiMenit(): number {
    const lama = this.getPesanan()
      .filter(p => p && p.zone_ongkir_id && p.terkirim_at)
      .slice(0, 30)
      .map(p => (new Date(p.terkirim_at as string).getTime() - new Date(p.created_at).getTime()) / 60000)
      .filter(m => m >= 5 && m <= 360);
    if (lama.length < 3) return 45;
    const rata = lama.reduce((a, b) => a + b, 0) / lama.length;
    return Math.min(120, Math.max(20, Math.round(rata / 5) * 5));
  }

  // Rincian harga pesanan online: harga khusus pelanggan bila ada, selain itu harga umum; ongkir sesuai zona
  static hitungPesananMasuk(pm: PesananMasuk, kontak?: Kontak, zonaId?: string) {
    const produk = this.getProduk();
    const items: PesananItem[] = pm.items.map(it => {
      const prod = produk.find(x => x.id === it.produk_id);
      const hk = kontak?.harga_khusus?.[it.produk_id];
      const harga = prod ? (typeof hk === 'number' && hk > 0 ? hk : prod.harga_tempat) : 0;
      return {
        id: `item-${it.produk_id}`, produk_id: it.produk_id, nama_produk: prod?.nama_produk || it.nama_produk, jumlah: it.jumlah,
        harga_satuan: harga, subtotal: harga * it.jumlah, dihitung_ongkir: !!prod?.kena_ongkir,
        harga_khusus: prod && typeof hk === 'number' && hk > 0 && hk !== prod.harga_tempat ? true : undefined
      };
    });
    const zona = this.getZona().find(z => z.id === zonaId);
    const subtotal = items.reduce((a, i) => a + i.subtotal, 0);
    const unit = items.filter(i => i.dihitung_ongkir).reduce((a, i) => a + i.jumlah, 0);
    const tarif = zona ? zona.tarif_per_galon : 0;
    return { items, subtotal, unitOngkir: unit, tarif, ongkir: unit * tarif, total: subtotal + unit * tarif };
  }

  // Kasir mengonfirmasi pesanan online: pelanggan dicocokkan/dibuat, lalu dibuatkan pesanan antar biasa
  // (uang diterima kurir, cara bayar dicatat kurir saat sampai).
  static konfirmasiPesananMasuk(id: string, opsi: { zonaId: string; estimasiMenit: number; pengantarId?: string }): { pesanan: Pesanan; kontak: Kontak; pm: PesananMasuk } {
    const daftar = this.getPesananMasuk();
    const pm = daftar.find(x => x.id === id);
    if (!pm) throw new Error('Pesanan masuk tidak ditemukan!');
    if (pm.status !== 'baru') throw new Error('Pesanan ini sudah diproses.');
    if (!opsi.zonaId) throw new Error('Pilih zona ongkir dulu.');
    if (!(opsi.estimasiMenit > 0)) throw new Error('Isi estimasi waktu tiba.');

    const kontakList = this.getKontak();
    let kontak = kontakList.find(k => k.id !== 'kt-1' && normalisasiHp(k.no_hp || '') === pm.no_hp);
    if (!kontak) {
      kontak = {
        id: `kt-${Date.now()}`, nama: pm.nama, tipe: 'pelanggan', no_hp: hpLokal(pm.no_hp), alamat: pm.alamat,
        lat: pm.lat, lng: pm.lng, zona_id: opsi.zonaId, aktif: true, limit_hutang: 0, hutang_saat_ini: 0, galon_dipinjam: 0
      };
      kontakList.push(kontak);
    } else {
      const k = kontak;
      if (!k.zona_id) k.zona_id = opsi.zonaId;
      if (k.lat == null && pm.lat != null) { k.lat = pm.lat; k.lng = pm.lng; }
      if (!k.alamat) k.alamat = pm.alamat;
    }
    this.saveKontak(kontakList);

    const h = this.hitungPesananMasuk(pm, kontak, opsi.zonaId);
    const user = this.getCurrentUser();
    const sekarang = new Date();
    const tgl = `${sekarang.getFullYear()}${String(sekarang.getMonth() + 1).padStart(2, '0')}${String(sekarang.getDate()).padStart(2, '0')}`;
    const adaNota = new Set(this.getPesanan().map(p => p.no_nota));
    let nota = '';
    do { nota = `INV-${tgl}-${Math.floor(100 + Math.random() * 900)}`; } while (adaNota.has(nota));

    const catatan = [
      `Pesanan online ${pm.no}`, pm.waktu_antar && pm.waktu_antar !== 'secepatnya' ? `Antar: ${pm.waktu_antar}` : '',
      `Pelanggan memilih bayar ${pm.bayar}`, pm.alamat, pm.catatan || ''
    ].filter(Boolean).join(' | ');
    const pesanan: Pesanan = {
      id: `psn-${Date.now()}`, no_nota: nota, kontak_id: kontak.id, nama_pelanggan: kontak.nama, tipe_transaksi: 'isi_langsung',
      items: h.items, subtotal_produk: h.subtotal, zone_ongkir_id: opsi.zonaId, tarif_ongkir_per_unit: h.tarif,
      total_unit_ongkir: h.unitOngkir, total_ongkir: h.ongkir, diskon: 0, total_akhir: h.total,
      status_pesanan: 'dijadwalkan', status_pembayaran: 'belum_bayar',
      pembayaran_details: [{ metode: 'tunai', jumlah: h.total }], total_dibayar: 0, sisa_hutang: 0,
      kasir_id: user.id, pengantar_id: opsi.pengantarId || undefined, catatan, bayar_ke_kurir: true, stok_air_dipotong: false, created_at: sekarang.toISOString()
    };
    this.addPesanan(pesanan);

    pm.status = 'dikonfirmasi';
    pm.diproses_at = sekarang.toISOString();
    pm.diproses_oleh = user.nama;
    pm.estimasi_tiba = new Date(sekarang.getTime() + opsi.estimasiMenit * 60000).toISOString();
    pm.pesanan_id = pesanan.id;
    pm.kontak_id = kontak.id;
    this.savePesananMasuk(daftar);
    return { pesanan, kontak, pm };
  }

  static tolakPesananMasuk(id: string, alasan: string): PesananMasuk {
    const daftar = this.getPesananMasuk();
    const pm = daftar.find(x => x.id === id);
    if (!pm) throw new Error('Pesanan masuk tidak ditemukan!');
    if (pm.status !== 'baru') throw new Error('Pesanan ini sudah diproses.');
    pm.status = 'ditolak';
    pm.diproses_at = new Date().toISOString();
    pm.diproses_oleh = this.getCurrentUser().nama;
    pm.alasan_tolak = alasan.trim() || undefined;
    this.savePesananMasuk(daftar);
    return pm;
  }

  // ===== Tautan pesan pribadi pelanggan langganan dan pelacakan pesanan online =====

  static getTautan(): TautanPesan[] {
    if (typeof window === 'undefined') return [];
    const stored = localStorage.getItem('depo_tautan');
    return stored ? JSON.parse(stored) : [];
  }

  // Menyamakan data tautan publik dengan data pelanggan terbaru (hanya menulis kalau ada yang berubah)
  static sinkronTautan() {
    if (typeof window === 'undefined') return;
    if (this.getCurrentUser().role === 'pengantar') return;
    const pesanan = this.getPesanan();
    const lama = this.getTautan();
    const baru: TautanPesan[] = this.getKontak().filter(k => k.token_pesan && k.id !== 'kt-1').map(k => {
      const hp = normalisasiHp(k.no_hp || '') || '';
      const terakhir = pesanan.find(p => p && p.kontak_id === k.id && p.status_pesanan !== 'batal' && (p.items || []).some(i => i && !(i.nama_produk || '').startsWith('Pelunasan')));
      const sebelumnya = lama.find(t => t.id === k.token_pesan);
      return {
        id: k.token_pesan as string, kontak_id: k.id, nama: k.nama, hp, alamat: k.alamat || '', lat: k.lat, lng: k.lng,
        items: terakhir ? terakhir.items.filter(i => i && !(i.nama_produk || '').startsWith('Pelunasan')).map(i => ({ produk_id: i.produk_id, jumlah: i.jumlah })) : (sebelumnya?.items || []),
        aktif: k.aktif !== false && (sebelumnya ? sebelumnya.aktif : true)
      };
    });
    // Tautan yang sudah ada tetapi pelanggannya tidak lagi punya token dibiarkan (dinonaktifkan lewat matikanTautan)
    const gabung = [...baru, ...lama.filter(t => !baru.some(b => b.id === t.id))];
    if (JSON.stringify(gabung) === JSON.stringify(lama)) return;
    this.persist('depo_tautan', gabung);
    window.dispatchEvent(new Event('depo_tautan_updated'));
  }

  static buatTokenPesan(kontakId: string): string {
    const list = this.getKontak();
    const k = list.find(x => x.id === kontakId);
    if (!k) throw new Error('Pelanggan tidak ditemukan!');
    if (k.token_pesan) return k.token_pesan;
    const huruf = 'abcdefghjkmnpqrstuvwxyz23456789';
    let t = '';
    for (let i = 0; i < 10; i++) t += huruf[Math.floor(Math.random() * huruf.length)];
    k.token_pesan = t;
    this.saveKontak(list);
    return t;
  }

  static matikanTautan(kontakId: string) {
    const k = this.getKontak().find(x => x.id === kontakId);
    if (!k || !k.token_pesan) return;
    const lama = this.getTautan();
    const t = lama.find(x => x.id === k.token_pesan);
    if (!t) return;
    t.aktif = false;
    this.persist('depo_tautan', lama);
    window.dispatchEvent(new Event('depo_tautan_updated'));
  }

  // Mengikuti perkembangan pesanan antar supaya pelanggan bisa melihat statusnya di halaman lacak
  static sinkronStatusPesananMasuk() {
    if (typeof window === 'undefined') return;
    const daftar = this.getPesananMasuk();
    const berjalan = daftar.filter(pm => pm.status === 'dikonfirmasi' && pm.pesanan_id && pm.tahap !== 'terkirim' && pm.tahap !== 'batal');
    if (berjalan.length === 0) return;
    const pesanan = this.getPesanan();
    let berubah = false;
    berjalan.forEach(pm => {
      const p = pesanan.find(x => x.id === pm.pesanan_id);
      if (!p) return;
      const tahap: NonNullable<PesananMasuk['tahap']> =
        p.status_pesanan === 'batal' ? 'batal'
          : (p.status_pesanan === 'terkirim' || p.status_pesanan === 'selesai') ? 'terkirim'
            : p.status_pesanan === 'dalam_perjalanan' ? 'diantar' : 'dikonfirmasi';
      if (tahap !== (pm.tahap || 'dikonfirmasi')) {
        pm.tahap = tahap;
        if (tahap === 'terkirim') pm.terkirim_at = p.terkirim_at || new Date().toISOString();
        berubah = true;
      }
    });
    if (berubah) this.savePesananMasuk(daftar);
  }

  // Pesanan masuk yang sudah dikonfirmasi tetapi melewati estimasi dan belum terkirim
  static pesananMasukTerlambat(): PesananMasuk[] {
    const sekarang = Date.now();
    return this.getPesananMasuk().filter(pm => pm.status === 'dikonfirmasi' && pm.estimasi_tiba && pm.tahap !== 'terkirim' && pm.tahap !== 'batal' && new Date(pm.estimasi_tiba).getTime() < sekarang);
  }

  // Kasir mengabari pelanggan bahwa pesanan terlambat dan menetapkan perkiraan tiba yang baru
  static perbaruiEstimasiPesananMasuk(id: string, menitDariSekarang: number, estimasiIso?: string): PesananMasuk {
    const daftar = this.getPesananMasuk();
    const pm = daftar.find(x => x.id === id);
    if (!pm) throw new Error('Pesanan masuk tidak ditemukan!');
    if (!(menitDariSekarang > 0)) throw new Error('Isi perkiraan waktu tiba yang baru.');
    pm.estimasi_tiba = estimasiIso || new Date(Date.now() + menitDariSekarang * 60000).toISOString();
    this.savePesananMasuk(daftar);
    return pm;
  }

  // ===== Uang pegangan kasir: uang dari kas besar yang dipegang kasir di luar laci =====

  static getUangPegangan(): UangPegangan[] {
    if (typeof window === 'undefined') return [];
    const stored = localStorage.getItem('depo_uang_pegangan');
    return stored ? JSON.parse(stored) : [];
  }

  static saveUangPegangan(data: UangPegangan[]) {
    this.persist('depo_uang_pegangan', data);
    window.dispatchEvent(new Event('depo_uang_pegangan_updated'));
  }

  // Saldo uang pegangan seorang kasir: yang sudah diterima, dikurangi yang dikembalikan dan yang sudah dibelanjakan
  static getSaldoPegangan(kasirId: string): number {
    const list = this.getUangPegangan().filter(x => x.kasir_id === kasirId && x.status !== 'dibatalkan');
    const diterima = list.filter(x => x.jenis === 'beri' && x.status === 'diterima').reduce((a, x) => a + x.nominal, 0);
    const kembali = list.filter(x => x.jenis === 'kembali').reduce((a, x) => a + x.nominal, 0);
    const dipakai = this.getPengeluaran()
      .filter(p => p.sumber_kas === 'pegangan' && p.kasir_id === kasirId && p.tipe_arus_kas !== 'masuk')
      .reduce((a, p) => a + (p.nominal || 0), 0);
    return diterima - kembali - dipakai;
  }

  // Owner memberi uang pegangan ke seorang kasir (boleh walau kasir belum buka shift). Kas besar langsung berkurang.
  static beriUangPegangan(kasir: { id: string; nama: string }, nominal: number, tujuan?: string): UangPegangan {
    if (!this.keuanganSudahMulai()) throw new Error('Mulai pencatatan Keuangan Owner dulu.');
    const n = this.cekNominal(nominal);
    this.cekSaldoCukup('kas_besar', n);
    const x: UangPegangan = {
      id: `pgg-${Date.now()}`, waktu: new Date().toISOString(), jenis: 'beri',
      kasir_id: kasir.id, kasir_nama: kasir.nama, nominal: n, tujuan: tujuan?.trim() || undefined,
      status: 'menunggu', oleh: this.getCurrentUser().nama
    };
    const list = this.getUangPegangan();
    list.unshift(x);
    this.saveUangPegangan(list);
    return x;
  }

  // Kasir menerima uang pegangan dari owner
  static terimaUangPegangan(id: string): UangPegangan {
    const list = this.getUangPegangan();
    const x = list.find(i => i.id === id);
    if (!x) throw new Error('Data uang pegangan tidak ditemukan!');
    if (x.jenis !== 'beri' || x.status !== 'menunggu') throw new Error('Uang pegangan ini sudah diproses.');
    const user = this.getCurrentUser();
    if (user.id !== x.kasir_id && user.role !== 'owner') throw new Error('Uang pegangan ini untuk kasir lain.');
    x.status = 'diterima';
    x.diterima_at = new Date().toISOString();
    this.saveUangPegangan(list);
    return x;
  }

  // Kasir mengembalikan sisa uang pegangan ke owner (menunggu diterima owner)
  static kembalikanUangPegangan(nominal: number, kasir?: { id: string; nama: string }): UangPegangan {
    const user = this.getCurrentUser();
    const pemegang = kasir || { id: user.id, nama: user.nama };
    const n = this.cekNominal(nominal);
    const saldo = this.getSaldoPegangan(pemegang.id);
    if (n > saldo) throw new Error(`Uang pegangan yang tersisa hanya ${this.formatRupiah(saldo)}.`);
    const x: UangPegangan = {
      id: `pgg-${Date.now()}`, waktu: new Date().toISOString(), jenis: 'kembali',
      kasir_id: pemegang.id, kasir_nama: pemegang.nama, nominal: n, status: 'menunggu', oleh: user.nama
    };
    const list = this.getUangPegangan();
    list.unshift(x);
    this.saveUangPegangan(list);
    this.addNotifikasi({
      jenis: 'setoran_owner', judul: 'Sisa uang pegangan menunggu diterima',
      pesan: `${pemegang.nama} mengembalikan sisa uang pegangan ${this.formatRupiah(n)}. Buka Keuangan Owner untuk menerimanya.`,
      dibuat_oleh: user.nama,
      rujukan_id: x.id
    });
    return x;
  }

  // Owner menerima sisa uang pegangan: uangnya masuk kembali ke kas besar
  static terimaPengembalianPegangan(id: string): UangPegangan {
    const list = this.getUangPegangan();
    const x = list.find(i => i.id === id);
    if (!x) throw new Error('Data uang pegangan tidak ditemukan!');
    if (x.jenis !== 'kembali' || x.status !== 'menunggu') throw new Error('Pengembalian ini sudah diproses.');
    x.status = 'diterima';
    x.diterima_at = new Date().toISOString();
    this.saveUangPegangan(list);
    return x;
  }

  // Yang masih menunggu boleh dibatalkan (mis. salah ketik): uangnya kembali ke posisi semula
  static batalkanUangPegangan(id: string): UangPegangan {
    const list = this.getUangPegangan();
    const x = list.find(i => i.id === id);
    if (!x) throw new Error('Data uang pegangan tidak ditemukan!');
    if (x.status !== 'menunggu') throw new Error('Hanya yang masih menunggu yang bisa dibatalkan.');
    x.status = 'dibatalkan';
    this.saveUangPegangan(list);
    return x;
  }

  // ===== Keuangan Owner: kas besar (tunai) dan rekening =====

  static getRekening(): Rekening[] {
    if (typeof window === 'undefined') return [];
    const stored = localStorage.getItem('depo_rekening');
    return stored ? JSON.parse(stored) : [];
  }

  static saveRekening(data: Rekening[]) {
    this.persist('depo_rekening', data);
    window.dispatchEvent(new Event('depo_rekening_updated'));
  }

  // Semua catatan mutasi, termasuk yang dibatalkan (untuk menyimpan dan menampilkan koreksi)
  static getMutasiSemua(): MutasiKeuangan[] {
    if (typeof window === 'undefined') return [];
    const stored = localStorage.getItem('depo_mutasi_keuangan');
    return stored ? JSON.parse(stored) : [];
  }

  // Mutasi yang berlaku: yang dibatalkan tidak ikut saldo kas besar dan rekening
  static getMutasiKeuangan(): MutasiKeuangan[] {
    return this.getMutasiSemua().filter(m => !m.dibatalkan);
  }

  static saveMutasiKeuangan(data: MutasiKeuangan[]) {
    this.persist('depo_mutasi_keuangan', data);
    window.dispatchEvent(new Event('depo_mutasi_keuangan_updated'));
  }

  static keuanganSudahMulai(): boolean {
    return !!this.getPengaturan().keuangan_mulai;
  }

  // Rekening tujuan uang dari metode non-tunai (bawaan: rekening aktif pertama)
  static getRekeningUntukMetode(metode: 'transfer' | 'qris' | 'edc'): string | undefined {
    const aktif = this.getRekening().filter(r => r.aktif);
    const dipilih = this.getPengaturan().rekening_metode?.[metode];
    if (dipilih && aktif.some(r => r.id === dipilih)) return dipilih;
    return aktif[0]?.id;
  }

  static namaAkun(akun: string): string {
    if (akun === 'kas_besar') return 'Kas besar (tunai)';
    return this.getRekening().find(r => r.id === akun)?.nama || 'Rekening';
  }

  // Buku kas satu akun ('kas_besar' atau id rekening), urut dari yang terlama, lengkap dengan saldo berjalan.
  // Uang yang masuk otomatis (setoran diterima, penjualan non-tunai, pengeluaran) dihitung langsung dari datanya.
  static getBukuKas(akun: string): { id: string; waktu: string; keterangan: string; masuk: number; keluar: number; saldo: number }[] {
    const mulaiIso = this.getPengaturan().keuangan_mulai;
    if (!mulaiIso) return [];
    const mulai = new Date(mulaiIso).getTime();
    const baris: { id: string; waktu: string; keterangan: string; masuk: number; keluar: number }[] = [];
    const label: Record<JenisMutasi, string> = {
      saldo_awal: 'Saldo awal', tambah_modal: 'Tambah modal', prive: 'Prive (diambil pribadi)', setor_bank: 'Setor tunai ke bank',
      tarik_bank: 'Tarik tunai dari bank', transfer_rekening: 'Transfer antar rekening', modal_laci: 'Modal untuk laci kasir', koreksi: 'Koreksi saldo'
    };

    this.getMutasiKeuangan().filter(m => m.akun === akun).forEach(m => {
      baris.push({
        id: m.id, waktu: m.waktu,
        keterangan: label[m.jenis] + (m.keterangan ? ` - ${m.keterangan}` : ''),
        masuk: m.arah === 'masuk' ? m.nominal : 0, keluar: m.arah === 'keluar' ? m.nominal : 0
      });
    });

    if (akun === 'kas_besar') {
      this.getUangPegangan().forEach(x => {
        if (x.status === 'dibatalkan') return;
        if (x.jenis === 'beri' && new Date(x.waktu).getTime() >= mulai) {
          baris.push({ id: x.id, waktu: x.waktu, keterangan: `Uang pegangan ke ${x.kasir_nama}` + (x.tujuan ? ` - ${x.tujuan}` : '') + (x.status === 'menunggu' ? ' (belum diterima kasir)' : ''), masuk: 0, keluar: x.nominal });
        } else if (x.jenis === 'kembali' && x.status === 'diterima' && x.diterima_at && new Date(x.diterima_at).getTime() >= mulai) {
          baris.push({ id: x.id, waktu: x.diterima_at, keterangan: `Sisa uang pegangan dari ${x.kasir_nama}`, masuk: x.nominal, keluar: 0 });
        }
      });
      this.getSetoranOwner().filter(s => s.status === 'diterima' && s.diterima_at && new Date(s.diterima_at).getTime() >= mulai).forEach(s => {
        baris.push({
          id: s.id, waktu: s.diterima_at as string,
          keterangan: s.jenis === 'ambil_owner' ? 'Diambil dari laci kasir' : `Setoran kasir ${s.kasir_nama}`,
          masuk: s.nominal_diterima ?? s.nominal, keluar: 0
        });
      });
    }

    this.getPengeluaran().filter(p => new Date(p.tanggal).getTime() >= mulai).forEach(p => {
      const dariAkun = p.sumber_kas === 'kas_besar' ? 'kas_besar' : p.sumber_kas === 'rekening' ? p.rekening_id : undefined;
      if (dariAkun !== akun) return;
      const masuk = p.tipe_arus_kas === 'masuk' || p.kategori === 'pengembalian_kasbon';
      baris.push({ id: p.id, waktu: p.tanggal, keterangan: p.peruntukan, masuk: masuk ? p.nominal : 0, keluar: masuk ? 0 : p.nominal });
    });

    if (akun !== 'kas_besar') {
      const metodeUntukAkun = (['transfer', 'qris', 'edc'] as const).filter(m => this.getRekeningUntukMetode(m) === akun);
      if (metodeUntukAkun.length > 0) {
        this.getPesanan().filter(p => p && (p.status_pesanan !== 'batal' || p.batal_info?.kas_dipertahankan) && new Date(p.created_at).getTime() >= mulai).forEach(p => {
          (p.pembayaran_details || []).forEach(d => {
            if (d && (metodeUntukAkun as string[]).includes(d.metode) && d.jumlah > 0) {
              baris.push({ id: `${p.id}-${d.metode}`, waktu: p.created_at, keterangan: `Penjualan ${String(d.metode).toUpperCase()} ${p.no_nota || ''}`.trim(), masuk: d.jumlah, keluar: 0 });
            }
          });
        });
      }
    }

    baris.sort((a, b) => new Date(a.waktu).getTime() - new Date(b.waktu).getTime());
    let saldo = 0;
    return baris.map(b => { saldo += b.masuk - b.keluar; return { ...b, saldo }; });
  }

  static getSaldoAkun(akun: string): number {
    const buku = this.getBukuKas(akun);
    return buku.length ? buku[buku.length - 1].saldo : 0;
  }

  // Total uang usaha di kas besar dan semua rekening aktif
  static getTotalUangOwner(): number {
    return this.getSaldoAkun('kas_besar') + this.getRekening().filter(r => r.aktif).reduce((acc, r) => acc + this.getSaldoAkun(r.id), 0);
  }

  private static tambahMutasi(item: Omit<MutasiKeuangan, 'id' | 'waktu' | 'oleh'> & { waktu?: string }, idSuffix = ''): MutasiKeuangan {
    const user = this.getCurrentUser();
    const m: MutasiKeuangan = { ...item, id: `mut-${Date.now()}${idSuffix}`, waktu: item.waktu || new Date().toISOString(), oleh: user.nama };
    const list = this.getMutasiSemua();
    list.unshift(m);
    this.saveMutasiKeuangan(list);
    return m;
  }

  // Mulai pencatatan: isi saldo awal kas besar dan rekening. Riwayat sebelum saat ini tidak dihitung ulang.
  static mulaiKeuangan(saldoKasBesar: number, rekening: { nama: string; saldo: number }[]) {
    if (this.keuanganSudahMulai()) throw new Error('Pencatatan keuangan sudah dimulai.');
    const kasBesar = Math.max(0, Math.round(saldoKasBesar || 0));
    const daftar = rekening.filter(r => r.nama.trim());
    const p = this.getPengaturan();
    const mulai = new Date().toISOString();
    const rekeningBaru: Rekening[] = daftar.map((r, i) => ({ id: `rek-${Date.now()}-${i}`, nama: r.nama.trim(), aktif: true }));
    this.saveRekening(rekeningBaru);
    p.keuangan_mulai = mulai;
    this.savePengaturan(p);
    if (kasBesar > 0) this.tambahMutasi({ akun: 'kas_besar', arah: 'masuk', nominal: kasBesar, jenis: 'saldo_awal', waktu: mulai }, '-kb');
    rekeningBaru.forEach((r, i) => {
      const saldo = Math.max(0, Math.round(daftar[i].saldo || 0));
      if (saldo > 0) this.tambahMutasi({ akun: r.id, arah: 'masuk', nominal: saldo, jenis: 'saldo_awal', waktu: mulai }, `-r${i}`);
    });
  }

  static tambahRekening(nama: string, saldoAwal: number): Rekening {
    if (!nama.trim()) throw new Error('Nama rekening wajib diisi.');
    const r: Rekening = { id: `rek-${Date.now()}`, nama: nama.trim(), aktif: true };
    const list = this.getRekening();
    list.push(r);
    this.saveRekening(list);
    const saldo = Math.max(0, Math.round(saldoAwal || 0));
    if (saldo > 0) this.tambahMutasi({ akun: r.id, arah: 'masuk', nominal: saldo, jenis: 'saldo_awal' });
    return r;
  }

  static setRekeningMetode(metode: 'transfer' | 'qris' | 'edc', rekeningId: string) {
    const p = this.getPengaturan();
    p.rekening_metode = { ...(p.rekening_metode || {}), [metode]: rekeningId };
    this.savePengaturan(p);
  }

  private static cekNominal(nominal: number): number {
    const n = Math.round(nominal);
    if (!(n > 0)) throw new Error('Nominal harus lebih besar dari Rp 0!');
    return n;
  }

  private static cekSaldoCukup(akun: string, nominal: number) {
    const saldo = this.getSaldoAkun(akun);
    if (nominal > saldo) throw new Error(`Saldo ${this.namaAkun(akun)} hanya ${this.formatRupiah(saldo)}, tidak cukup untuk ${this.formatRupiah(nominal)}.`);
  }

  static tambahModal(akun: string, nominal: number, keterangan?: string) {
    const n = this.cekNominal(nominal);
    this.tambahMutasi({ akun, arah: 'masuk', nominal: n, jenis: 'tambah_modal', keterangan: keterangan?.trim() || undefined });
  }

  static catatPrive(akun: string, nominal: number, keterangan?: string) {
    const n = this.cekNominal(nominal);
    this.cekSaldoCukup(akun, n);
    this.tambahMutasi({ akun, arah: 'keluar', nominal: n, jenis: 'prive', keterangan: keterangan?.trim() || undefined });
  }

  // Pindah uang antar akun: setor tunai ke bank, tarik tunai, atau transfer antar rekening
  static pindahDana(dari: string, ke: string, nominal: number, keterangan?: string) {
    if (dari === ke) throw new Error('Akun asal dan tujuan tidak boleh sama.');
    const n = this.cekNominal(nominal);
    this.cekSaldoCukup(dari, n);
    const jenis: JenisMutasi = dari === 'kas_besar' ? 'setor_bank' : ke === 'kas_besar' ? 'tarik_bank' : 'transfer_rekening';
    const ket = keterangan?.trim() || undefined;
    const pasangan = `psg-${Date.now()}`;
    this.tambahMutasi({ akun: dari, arah: 'keluar', nominal: n, jenis, keterangan: ket, pasangan_id: pasangan }, '-a');
    this.tambahMutasi({ akun: ke, arah: 'masuk', nominal: n, jenis, keterangan: ket, pasangan_id: pasangan }, '-b');
  }

  // Modal untuk laci kasir: keluar dari kas besar, otomatis muncul sebagai modal awal shift berikutnya
  static modalUntukLaci(nominal: number, keterangan?: string) {
    const n = this.cekNominal(nominal);
    this.cekSaldoCukup('kas_besar', n);
    this.tambahMutasi({ akun: 'kas_besar', arah: 'keluar', nominal: n, jenis: 'modal_laci', keterangan: keterangan?.trim() || undefined, dipakai: false });
  }

  static getModalLaciTersedia(): number {
    return this.getMutasiKeuangan().filter(m => m.jenis === 'modal_laci' && !m.dipakai).reduce((acc, m) => acc + m.nominal, 0);
  }

  static tandaiModalLaciDipakai() {
    const list = this.getMutasiSemua();
    if (!list.some(m => m.jenis === 'modal_laci' && !m.dipakai && !m.dibatalkan)) return;
    this.saveMutasiKeuangan(list.map(m => (m.jenis === 'modal_laci' && !m.dipakai && !m.dibatalkan ? { ...m, dipakai: true } : m)));
  }

  // Koreksi owner/admin atas catatan kas besar/rekening yang salah: tambah modal, prive, setor/tarik bank, transfer antar
  // rekening, modal untuk laci, atau koreksi saldo. Catatan tetap tersimpan dengan alasan, tetapi tidak dihitung lagi.
  // Transaksi dua sisi (setor, tarik, transfer) dibatalkan sekaligus. Ditolak bila saldo jadi minus.
  static batalkanMutasi(id: string, alasan: string): MutasiKeuangan[] {
    const user = this.getCurrentUser();
    if (!user || (user.role !== 'owner' && user.role !== 'admin')) throw new Error('Hanya owner atau admin yang bisa mengoreksi catatan keuangan.');
    if (!alasan || !alasan.trim()) throw new Error('Alasan koreksi wajib diisi.');
    const semua = this.getMutasiSemua();
    const m = semua.find(x => x.id === id);
    if (!m) throw new Error('Catatan tidak ditemukan!');
    if (m.dibatalkan) throw new Error('Catatan ini sudah dibatalkan.');
    if (m.jenis === 'saldo_awal') throw new Error('Saldo awal tidak bisa dibatalkan. Kalau angkanya salah, pakai "Koreksi saldo".');
    if (m.jenis === 'modal_laci' && m.dipakai) throw new Error('Modal ini sudah dipakai sebagai modal awal shift kasir, jadi tidak bisa dibatalkan di sini.');
    const kelompok = m.pasangan_id ? semua.filter(x => x.pasangan_id === m.pasangan_id && !x.dibatalkan) : [m];
    // Membatalkan sisi yang uangnya masuk akan mengurangi saldo akun itu: pastikan tidak jadi minus
    kelompok.filter(x => x.arah === 'masuk').forEach(x => {
      const saldo = this.getSaldoAkun(x.akun);
      if (saldo < x.nominal) throw new Error(`Tidak bisa dibatalkan: saldo ${this.namaAkun(x.akun)} sekarang hanya ${this.formatRupiah(saldo)}, kurang dari ${this.formatRupiah(x.nominal)} yang akan ditarik kembali. Uangnya sudah terpakai.`);
    });
    const info = { oleh: user.nama, waktu: new Date().toISOString(), alasan: alasan.trim() };
    kelompok.forEach(x => { x.dibatalkan = info; });
    this.saveMutasiKeuangan(semua);
    return kelompok;
  }

  // Koreksi owner/admin atas uang pegangan kasir yang sudah diterima (salah jumlah atau dobel).
  // 'beri': uang kembali ke kas besar, hanya bila kasir belum memakainya. 'kembali': uang pegangan kembali ke kasir.
  static batalkanUangPeganganDiterima(id: string, alasan: string): UangPegangan {
    const user = this.getCurrentUser();
    if (!user || (user.role !== 'owner' && user.role !== 'admin')) throw new Error('Hanya owner atau admin yang bisa mengoreksi uang pegangan.');
    if (!alasan || !alasan.trim()) throw new Error('Alasan koreksi wajib diisi.');
    const list = this.getUangPegangan();
    const x = list.find(i => i.id === id);
    if (!x) throw new Error('Data uang pegangan tidak ditemukan!');
    if (x.status !== 'diterima') throw new Error('Hanya uang pegangan yang sudah diterima yang bisa dikoreksi di sini.');
    if (x.jenis === 'beri') {
      const sisa = this.getSaldoPegangan(x.kasir_id);
      if (sisa < x.nominal) throw new Error(`Tidak bisa dibatalkan: ${x.kasir_nama} sudah memakai sebagian uang pegangan ini (sisa pegangan ${this.formatRupiah(sisa)}, sedangkan yang dibatalkan ${this.formatRupiah(x.nominal)}). Batalkan dulu pengeluaran yang memakainya.`);
    } else {
      const kas = this.getSaldoAkun('kas_besar');
      if (kas < x.nominal) throw new Error(`Tidak bisa dibatalkan: saldo kas besar hanya ${this.formatRupiah(kas)}, kurang dari ${this.formatRupiah(x.nominal)}.`);
    }
    x.status = 'dibatalkan';
    x.dibatalkan_oleh = user.nama;
    x.alasan_batal = alasan.trim();
    x.dibatalkan_setelah_diterima = true;
    this.saveUangPegangan(list);
    return x;
  }

  // Samakan saldo di aplikasi dengan saldo sebenarnya (mis. mutasi bank); selisihnya dicatat dengan alasan
  static koreksiSaldo(akun: string, saldoSebenarnya: number, alasan: string) {
    if (!alasan.trim()) throw new Error('Alasan koreksi wajib diisi.');
    const target = Math.round(saldoSebenarnya);
    if (!(target >= 0)) throw new Error('Saldo sebenarnya tidak valid.');
    const selisih = target - this.getSaldoAkun(akun);
    if (selisih === 0) throw new Error('Saldonya sudah sama, tidak ada yang dikoreksi.');
    this.tambahMutasi({ akun, arah: selisih > 0 ? 'masuk' : 'keluar', nominal: Math.abs(selisih), jenis: 'koreksi', keterangan: alasan.trim() });
  }

  // Sisa kasbon aktif seorang karyawan (kasbon diberikan dikurangi pengembalian)
  static getSisaKasbon(karyawanId: string): number {
    const list = this.getPengeluaran().filter(p => p.karyawan_id === karyawanId);
    const kasbon = list.filter(p => p.kategori === 'kasbon').reduce((a, p) => a + (p.nominal || 0), 0);
    const kembali = list.filter(p => p.kategori === 'pengembalian_kasbon').reduce((a, p) => a + (p.nominal || 0), 0);
    return Math.max(0, kasbon - kembali);
  }

  // Gaji yang sudah dibayarkan ke karyawan pada bulan berjalan
  static getGajiDibayarBulanIni(karyawanId: string): number {
    const now = new Date();
    return this.getPengeluaran()
      .filter(p => p.karyawan_id === karyawanId && p.kategori === 'gaji')
      .filter(p => { const d = new Date(p.tanggal); return d.getMonth() === now.getMonth() && d.getFullYear() === now.getFullYear(); })
      .reduce((a, p) => a + (p.nominal || 0), 0);
  }

  // Atur ulang Keuangan Owner: kosongkan rekening, mutasi, dan setoran ke owner, lalu minta isi saldo awal lagi.
  // Penjualan, shift, dan pengeluaran tidak disentuh.
  static resetKeuangan() {
    this.persist('depo_rekening', []);
    this.persist('depo_mutasi_keuangan', []);
    this.persist('depo_setoran_owner', []);
    const p = this.getPengaturan();
    delete p.keuangan_mulai;
    delete p.rekening_metode;
    this.savePengaturan(p);
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new Event('depo_rekening_updated'));
      window.dispatchEvent(new Event('depo_mutasi_keuangan_updated'));
      window.dispatchEvent(new Event('depo_setoran_owner_updated'));
    }
  }

  // Laporan selisih per kasir sejak waktu tertentu: selisih hitung laci saat tutup shift + selisih setoran ke owner
  static laporanSelisihKasir(sinceMs: number) {
    type Baris = {
      kasir_id: string; kasir_nama: string;
      jumlah_shift: number; selisih_shift: number; shift_bermasalah: number;
      total_diserahkan: number; selisih_setoran: number; setoran_bermasalah: number;
    };
    const peta = new Map<string, Baris>();
    const ambil = (id: string, nama: string): Baris => {
      const kunci = (nama || id).trim().toLowerCase();
      let b = peta.get(kunci);
      if (!b) {
        b = { kasir_id: id, kasir_nama: nama || 'Kasir', jumlah_shift: 0, selisih_shift: 0, shift_bermasalah: 0, total_diserahkan: 0, selisih_setoran: 0, setoran_bermasalah: 0 };
        peta.set(kunci, b);
      }
      return b;
    };
    const rincian: { waktu: string; kasir_nama: string; jenis: 'shift' | 'setoran'; selisih: number; keterangan: string }[] = [];

    this.getShiftList().filter(s => s.status === 'tutup' && s.waktu_tutup && new Date(s.waktu_tutup).getTime() >= sinceMs).forEach(s => {
      const b = ambil(s.kasir_id, s.kasir_nama || '');
      const selisih = s.selisih || 0;
      b.jumlah_shift += 1;
      b.selisih_shift += selisih;
      if (selisih !== 0) {
        b.shift_bermasalah += 1;
        rincian.push({ waktu: s.waktu_tutup as string, kasir_nama: b.kasir_nama, jenis: 'shift', selisih, keterangan: 'Hitung uang laci saat tutup shift' });
      }
    });

    this.getSetoranOwner().filter(s => s.status === 'diterima' && s.jenis === 'serah_kasir' && s.diterima_at && new Date(s.diterima_at).getTime() >= sinceMs).forEach(s => {
      const b = ambil(s.kasir_id, s.kasir_nama);
      const selisih = s.selisih || 0;
      b.total_diserahkan += s.nominal;
      b.selisih_setoran += selisih;
      if (selisih !== 0) {
        b.setoran_bermasalah += 1;
        rincian.push({ waktu: s.diterima_at as string, kasir_nama: b.kasir_nama, jenis: 'setoran', selisih, keterangan: `Setoran ${this.formatRupiah(s.nominal)}, diterima ${this.formatRupiah(s.nominal_diterima ?? 0)}` });
      }
    });

    const baris = Array.from(peta.values()).sort((a, b) => Math.abs(b.selisih_shift + b.selisih_setoran) - Math.abs(a.selisih_shift + a.selisih_setoran));
    rincian.sort((a, b) => new Date(b.waktu).getTime() - new Date(a.waktu).getTime());
    return { baris, rincian };
  }

  // Saldo tunai yang sedang dibawa tiap kurir
  static getSaldoKurirList(): SaldoKurir[] {
    const map = new Map<string, SaldoKurir>();
    const ensure = (id: string, nama: string) => {
      if (!map.has(id)) map.set(id, { kurir_id: id, kurir_nama: nama, uang_diterima: 0, disetor: 0, saldo: 0 });
      return map.get(id)!;
    };

    this.getUsers().filter(u => u.role === 'pengantar').forEach(u => ensure(u.id, u.nama));

    this.getPesanan().forEach(p => {
      if (p.bayar_ke_kurir && p.pengantar_id && (p.kurir_uang_diterima || 0) > 0) {
        const nama = map.get(p.pengantar_id)?.kurir_nama || this.getUsers().find(u => u.id === p.pengantar_id)?.nama || 'Kurir';
        ensure(p.pengantar_id, nama).uang_diterima += p.kurir_uang_diterima || 0;
      }
    });

    this.getSetoranKurir().filter(s => !s.dibatalkan).forEach(s => {
      ensure(s.kurir_id, s.kurir_nama).disetor += s.nominal || 0;
    });

    map.forEach(k => { k.saldo = k.uang_diterima - k.disetor; });
    return Array.from(map.values());
  }

  static getSaldoKurir(kurirId: string): number {
    return this.getSaldoKurirList().find(k => k.kurir_id === kurirId)?.saldo || 0;
  }

  static getTotalUangDiKurir(): number {
    return this.getSaldoKurirList().reduce((acc, k) => acc + Math.max(0, k.saldo), 0);
  }

  // Pesanan antar tunai yang uangnya sudah diterima kurir (untuk rincian di layar setoran)
  static getPesananTunaiKurir(kurirId: string): Pesanan[] {
    return this.getPesanan()
      .filter(p => p.bayar_ke_kurir && p.pengantar_id === kurirId && (p.kurir_uang_diterima || 0) > 0)
      .sort((a, b) => (b.kurir_diterima_at || b.created_at).localeCompare(a.kurir_diterima_at || a.created_at));
  }

  // ---------------------------------------------------------------------
  // Deteksi pesanan kembar (dobel input): pelanggan terdaftar yang sama dengan isi persis sama
  // ---------------------------------------------------------------------

  // Tanda isi pesanan: produk dan jumlahnya (urutan tidak berpengaruh, baris pelunasan hutang diabaikan)
  static tandaIsi(items: { produk_id?: string; nama_produk?: string; jumlah: number }[]): string {
    return (items || [])
      .filter(i => i && !(i.nama_produk || '').startsWith('Pelunasan'))
      .map(i => `${i.produk_id || i.nama_produk}:${i.jumlah}`)
      .sort()
      .join('|');
  }

  // Awal rentang pengecekan kembar: sejak shift yang sedang berjalan dibuka (bila tidak ada shift, sejak awal hari ini)
  static mulaiPengecekanKembarMs(): number {
    const shift = this.getShiftAktif();
    return shift ? new Date(shift.waktu_buka).getTime() : new Date(new Date().toDateString()).getTime();
  }

  // Pesanan lain milik pelanggan yang sama dengan isi sama: dibuat selama shift yang sama, atau masih menunggu dikirim.
  // Pelanggan umum (walk-in) tidak dicek karena banyak orang berbeda memakai nama itu.
  static cariPesananKembar(kontakId: string | undefined, items: { produk_id?: string; nama_produk?: string; jumlah: number }[], sejakMs: number = this.mulaiPengecekanKembarMs()): Pesanan | undefined {
    if (!kontakId || kontakId === 'kt-1') return undefined;
    const tanda = this.tandaIsi(items);
    if (!tanda) return undefined;
    const batas = sejakMs;
    return this.getPesanan().find(p => p && p.kontak_id === kontakId && p.status_pesanan !== 'batal'
      && this.tandaIsi(p.items || []) === tanda
      && (new Date(p.created_at).getTime() >= batas || p.status_pesanan === 'pending' || p.status_pesanan === 'dijadwalkan' || p.status_pesanan === 'dalam_perjalanan'));
  }

  // Untuk pesanan online yang masih baru: keterangan singkat bila mirip pesanan online lain atau pesanan yang sudah dibuat kasir
  static cariKembarPesananMasuk(pm: PesananMasuk): string | undefined {
    const tanda = this.tandaIsi(pm.items);
    if (!tanda) return undefined;
    const lain = this.getPesananMasuk().find(x => x.id !== pm.id && x.no_hp === pm.no_hp && x.status !== 'ditolak'
      && this.tandaIsi(x.items) === tanda && new Date(x.waktu).getTime() >= this.mulaiPengecekanKembarMs());
    if (lain) return `pesanan online ${lain.no}`;
    const k = this.cariKontakByHp(pm.no_hp);
    const p = k ? this.cariPesananKembar(k.id, pm.items) : undefined;
    return p ? `nota ${p.no_nota}` : undefined;
  }

  // Batalkan penjualan + pengiriman yang belum terkirim. Membalikkan hutang pelanggan, pinjaman galon dan stok air,
  // lalu menolkan nilai uangnya (nilai asli disimpan di batal_info). Dipakai kasir/owner/admin dari daftar "menunggu dikirim".
  static batalkanPesanan(id: string, alasan: string): { pesanan: Pesanan; perluKembalikan: number } {
    const list = this.getPesanan();
    const idx = list.findIndex(p => p.id === id);
    if (idx === -1) throw new Error('Pesanan tidak ditemukan!');
    const p = list[idx];
    if (p.status_pesanan === 'batal') throw new Error('Pesanan ini sudah dibatalkan.');
    if (p.tipe_transaksi === 'pelunasan_hutang') throw new Error('Pelunasan hutang tidak bisa dibatalkan dari sini.');
    const sudahTerkirim = p.status_pesanan === 'terkirim' || p.status_pesanan === 'selesai';
    const user = this.getCurrentUser();
    if (sudahTerkirim && (!user || (user.role !== 'owner' && user.role !== 'admin'))) throw new Error('Pesanan yang sudah terkirim hanya bisa dibatalkan oleh owner atau admin.');
    if (!alasan || !alasan.trim()) throw new Error('Isi alasan pembatalan dulu.');
    const totalAsli = p.total_akhir || 0;
    const metode = (p.pembayaran_details || []).map(d => d && d.metode).filter(Boolean) as string[];
    const adaHutang = metode.includes('hutang');
    // Uang non-tunai yang sudah masuk (QRIS/transfer/EDC) harus dikembalikan; tunai antar belum diterima siapa pun
    const nonTunaiMasuk = !p.bayar_ke_kurir && !adaHutang
      ? (p.pembayaran_details || []).filter(d => d && d.metode !== 'tunai' && d.metode !== 'hutang').reduce((a, d) => a + (d.jumlah || 0), 0)
      : 0;
    const tunaiMasukLaci = !p.bayar_ke_kurir && !adaHutang && metode.includes('tunai') ? totalAsli : 0;
    const uangDiKurir = p.bayar_ke_kurir ? (p.kurir_uang_diterima || 0) : 0;
    const shiftTutup = sudahTerkirim ? this.shiftSudahDitutup(p) : undefined;

    // 1) Hutang pelanggan
    if (adaHutang && p.kontak_id && (p.sisa_hutang || 0) > 0) {
      const kontak = this.getKontak();
      const k = kontak.findIndex(x => x.id === p.kontak_id);
      if (k !== -1) {
        kontak[k].hutang_saat_ini = Math.max(0, (kontak[k].hutang_saat_ini || 0) - (p.sisa_hutang || 0));
        this.saveKontak(kontak);
      }
    }

    const peng = this.getPengaturan();
    const produk = this.getProduk();
    let pengBerubah = false;

    // 2) Pinjaman galon (stok galon di depo kembali, catatan pinjaman pelanggan berkurang)
    if (p.tipe_transaksi === 'pinjam_galon' && p.kontak_id && p.kontak_id !== 'kt-1') {
      const galon = (p.items || []).filter(i => i && (i.nama_produk || '').toLowerCase().includes('galon')).reduce((a, i) => a + (i.jumlah || 0), 0);
      if (galon > 0) {
        const daftar = [...(peng.galon_pinjaman_pelanggan || [])];
        const gi = daftar.findIndex(x => x.kontak_id === p.kontak_id);
        if (gi !== -1) {
          daftar[gi] = { ...daftar[gi], jumlah_galon: Math.max(0, (daftar[gi].jumlah_galon || 0) - galon) };
          if (daftar[gi].jumlah_galon <= 0) daftar.splice(gi, 1);
        }
        peng.galon_pinjaman_pelanggan = daftar;
        peng.stok_galon_di_depo = (peng.stok_galon_di_depo ?? 360) + galon;
        pengBerubah = true;
      }
    }

    // 3) Stok air baku (liter) yang sudah dipotong saat penjualan dikembalikan
    const liter = (p.items || []).reduce((a, i) => {
      if (!i) return a;
      const pr = produk.find(x => x.id === i.produk_id);
      const vol = pr ? pr.volume_liter : (i.nama_produk || '').includes('19L') ? 19 : (i.nama_produk || '').includes('15L') ? 15 : 10;
      return a + vol * (i.jumlah || 0);
    }, 0);
    // Antaran yang belum terkirim belum pernah memotong stok, jadi tidak ada yang dikembalikan
    if (liter > 0 && p.stok_air_dipotong !== false) {
      peng.stok_air_baku_saat_ini = (peng.stok_air_baku_saat_ini ?? 5000) + liter;
      pengBerubah = true;
    }
    if (pengBerubah) {
      this.savePengaturan(peng);
      if (typeof window !== 'undefined') window.dispatchEvent(new Event('depo_pengaturan_updated'));
    }

    // 4) Tandai batal dan nolkan nilai uangnya
    const perluKembalikan = nonTunaiMasuk + tunaiMasukLaci + uangDiKurir;
    // Mode koreksi manual: uang pesanan (tunai, kurir, rekening) tidak diubah otomatis supaya owner yang mencatat koreksinya
    const kasDipertahankan = !!this.getPengaturan().koreksi_batal_manual && perluKembalikan > 0;
    p.batal_info = {
      waktu: new Date().toISOString(),
      oleh: user?.nama || '-',
      alasan: alasan.trim(),
      total_asli: totalAsli,
      metode_asli: p.bayar_ke_kurir ? 'tunai (ke kurir)' : (metode.join(' + ') || '-'),
      perlu_kembalikan: perluKembalikan,
      sudah_terkirim: sudahTerkirim || undefined,
      shift_tertutup: !!shiftTutup || undefined,
      kas_dipertahankan: kasDipertahankan || undefined,
    };
    p.status_pesanan = 'batal';
    p.subtotal_produk = 0;
    p.total_ongkir = 0;
    p.diskon = 0;
    p.total_akhir = 0;
    p.total_dibayar = 0;
    p.sisa_hutang = 0;
    if (!kasDipertahankan) {
      p.pembayaran_details = [];
      if (p.kurir_uang_diterima) p.kurir_uang_diterima = 0;
    }
    if (!sudahTerkirim) delete p.terkirim_at;
    list[idx] = p;
    this.savePesanan(list);
    return { pesanan: p, perluKembalikan };
  }

  // ---------------------------------------------------------------------
  // Penugasan pengantar: kasir menentukan siapa yang mengantar, dan boleh menggantinya sebelum pesanan terkirim.
  // Pesanan tanpa pengantar ("belum ditugaskan") terlihat oleh semua pengantar.
  // ---------------------------------------------------------------------

  static pengantarAktif(): UserApp[] {
    return this.getUsers().filter(u => u.role === 'pengantar');
  }

  static namaPengantar(id?: string): string {
    if (!id) return 'Belum ditugaskan';
    const u = this.getUsers().find(x => x.id === id);
    return u ? u.nama : 'Pengantar sudah tidak aktif';
  }

  // ===== Kurir bertugas =====
  // Kurir menekan "Saya bertugas" di HP-nya. Status berlaku 12 jam, jadi kalau lupa menekan selesai tidak terbawa ke besok.
  private static bacaTugasKurir(): { id: string; bertugas: boolean; sejak: string }[] {
    if (typeof window === 'undefined') return [];
    try { return JSON.parse(localStorage.getItem('depo_tugas_kurir') || '[]'); } catch { return []; }
  }

  static kurirBertugas(): string[] {
    const aktif = new Set(this.pengantarAktif().map(u => u.id));
    return this.bacaTugasKurir()
      .filter(t => t.bertugas && aktif.has(t.id) && Date.now() - new Date(t.sejak).getTime() < this.SESSION_MS)
      .map(t => t.id);
  }

  static setBertugas(kurirId: string, bertugas: boolean) {
    const lain = this.bacaTugasKurir().filter(t => t.id !== kurirId);
    this.persist('depo_tugas_kurir', [...lain, { id: kurirId, bertugas, sejak: new Date().toISOString() }]);
    window.dispatchEvent(new Event('depo_tugas_kurir_updated'));
  }

  // Pengantar yang otomatis dipilih untuk pesanan antar baru, beserta alasannya.
  // Urutan: kurir tunggal dari Pengaturan, satu-satunya kurir yang bertugas, lalu pengantar terakhir pelanggan itu.
  static pengantarOtomatis(kontakId?: string): { id: string; alasan: string } {
    const aktif = new Set(this.pengantarAktif().map(u => u.id));
    const tunggal = this.getPengaturan().pengantar_tunggal_id;
    if (tunggal && aktif.has(tunggal)) return { id: tunggal, alasan: 'satu kurir, diatur owner' };
    const bertugas = this.kurirBertugas();
    if (bertugas.length === 1) return { id: bertugas[0], alasan: 'satu-satunya kurir yang bertugas' };
    const terakhir = this.pengantarTerakhir(kontakId);
    // Dua kurir atau lebih bertugas: pengantar terakhir hanya dipakai kalau dia sedang bertugas
    if (terakhir && (bertugas.length === 0 || bertugas.includes(terakhir))) return { id: terakhir, alasan: 'pengantar terakhir pelanggan ini' };
    return { id: '', alasan: '' };
  }

  // Pengantar yang terakhir mengantar ke pelanggan ini (untuk mengisi pilihan otomatis); kosong bila belum ada
  static pengantarTerakhir(kontakId?: string): string {
    if (!kontakId || kontakId === 'kt-1') return '';
    const aktif = new Set(this.pengantarAktif().map(u => u.id));
    const p = this.getPesanan()
      .filter(x => x && x.kontak_id === kontakId && x.status_pesanan !== 'batal' && x.pengantar_id && aktif.has(x.pengantar_id))
      .sort((a, b) => (b.created_at || '').localeCompare(a.created_at || ''))[0];
    return p?.pengantar_id || '';
  }

  static gantiPengantar(id: string, pengantarId: string): { pesanan: Pesanan; lama: string; baru: string } {
    const user = this.getCurrentUser();
    if (!user || user.role === 'pengantar') throw new Error('Hanya kasir, owner, atau admin yang bisa mengganti pengantar.');
    const list = this.getPesanan();
    const i = list.findIndex(x => x.id === id);
    if (i === -1) throw new Error('Pesanan tidak ditemukan!');
    const p = list[i];
    if (p.status_pesanan !== 'pending' && p.status_pesanan !== 'dijadwalkan' && p.status_pesanan !== 'dalam_perjalanan') throw new Error('Pengantar hanya bisa diganti selama pesanan belum terkirim.');
    if (pengantarId && !this.pengantarAktif().some(u => u.id === pengantarId)) throw new Error('Pengantar tidak ditemukan.');
    const lama = p.pengantar_id || '';
    if (lama === pengantarId) throw new Error('Pengantarnya sama, tidak ada yang diganti.');
    p.pengantar_id = pengantarId || undefined;
    p.riwayat_pengantar = [...(p.riwayat_pengantar || []), { waktu: new Date().toISOString(), dari: lama || undefined, ke: pengantarId || undefined, oleh: user.nama }];
    list[i] = p;
    this.savePesanan(list);
    return { pesanan: p, lama, baru: pengantarId };
  }

  // Shift yang sudah ditutup dan memuat waktu pembuatan pesanan ini (untuk peringatan sebelum membatalkan)
  static shiftSudahDitutup(p: Pesanan): ShiftKasir | undefined {
    const t = new Date(p.created_at).getTime();
    return this.getShiftList().find(s => s.status === 'tutup' && s.waktu_tutup && new Date(s.waktu_buka).getTime() <= t && t <= new Date(s.waktu_tutup).getTime());
  }

  // Koreksi manual (hanya bila mode koreksi manual aktif): owner/admin mencatat uang yang keluar karena pesanan dibatalkan.
  // Dicatat sebagai pengeluaran kategori koreksi_batal (tidak ikut biaya/laba, hanya mengurangi uang).
  static catatKoreksiBatal(pesananId: string, nominal: number, sumber: 'laci' | 'kas_besar' | 'rekening', rekeningId?: string, catatan?: string): Pengeluaran {
    const user = this.getCurrentUser();
    if (!user || (user.role !== 'owner' && user.role !== 'admin')) throw new Error('Hanya owner atau admin yang bisa mencatat koreksi.');
    const list = this.getPesanan();
    const i = list.findIndex(x => x.id === pesananId);
    if (i === -1) throw new Error('Pesanan tidak ditemukan!');
    const p = list[i];
    if (p.status_pesanan !== 'batal' || !p.batal_info?.kas_dipertahankan) throw new Error('Pesanan ini tidak memerlukan koreksi manual.');
    const jumlah = Math.round(nominal);
    if (!(jumlah > 0)) throw new Error('Nominal harus lebih besar dari Rp 0!');
    if (sumber !== 'laci') {
      if (!this.keuanganSudahMulai()) throw new Error('Mulai pencatatan Keuangan Owner dulu untuk memakai kas besar atau rekening.');
      const akun = sumber === 'kas_besar' ? 'kas_besar' : (rekeningId || '');
      if (!akun) throw new Error('Pilih rekening.');
      this.cekSaldoCukup(akun, jumlah);
    }
    const x: Pengeluaran = {
      id: `exp-${Date.now()}`,
      tanggal: new Date().toISOString(),
      nominal: jumlah,
      peruntukan: `Koreksi kas pesanan batal ${p.no_nota} (${p.nama_pelanggan})`,
      kategori: 'koreksi_batal',
      tipe_arus_kas: 'keluar',
      sumber_kas: sumber,
      rekening_id: sumber === 'rekening' ? rekeningId : undefined,
      kasir_id: user.id,
      kasir_nama: user.nama,
      catatan: catatan?.trim() || undefined,
    };
    this.addPengeluaran(x);
    p.batal_info = { ...p.batal_info, koreksi_dicatat: (p.batal_info.koreksi_dicatat || 0) + jumlah };
    list[i] = p;
    this.savePesanan(list);
    return x;
  }

  // Kurir/kasir menandai pesanan antar sudah sampai, sekaligus mencatat cara bayar dari pelanggan
  static konfirmasiTerkirim(
    pesananId: string,
    opsi: { metode?: MetodePembayaran; jumlahDiterima?: number; kurirId?: string }
  ): Pesanan {
    const list = this.getPesanan();
    const idx = list.findIndex(p => p.id === pesananId);
    if (idx === -1) throw new Error('Pesanan tidak ditemukan!');
    const p = list[idx];

    if ((p.status_pesanan === 'terkirim' || p.status_pesanan === 'selesai') && p.kurir_diterima_at) {
      throw new Error('Pesanan ini sudah dikonfirmasi terkirim sebelumnya.');
    }

    const pelaku = this.getCurrentUser();
    if (pelaku && pelaku.role === 'pengantar' && p.pengantar_id && p.pengantar_id !== pelaku.id) {
      throw new Error(`Pesanan ini ditugaskan ke ${this.namaPengantar(p.pengantar_id)}. Minta kasir mengganti pengantarnya dulu.`);
    }
    if (opsi.kurirId) p.pengantar_id = opsi.kurirId;
    p.status_pesanan = 'terkirim';
    if (!p.terkirim_at) p.terkirim_at = new Date().toISOString();

    // Pesanan yang uangnya masih menunggu kurir: catat cara bayar yang sebenarnya
    if (p.bayar_ke_kurir) {
      const metode = opsi.metode || 'tunai';
      const total = p.total_akhir || 0;

      if (metode === 'tunai') {
        if (!p.pengantar_id) throw new Error('Pilih kurir yang mengantar dulu.');
        const diterima = Math.max(0, Math.round(opsi.jumlahDiterima ?? total));
        const sisa = Math.max(0, total - diterima);
        p.kurir_uang_diterima = diterima;
        p.kurir_diterima_at = new Date().toISOString();
        p.total_dibayar = diterima;
        p.sisa_hutang = sisa;
        p.status_pembayaran = sisa === 0 ? 'lunas' : (diterima > 0 ? 'dp' : 'hutang');
        p.pembayaran_details = [
          ...(diterima > 0 ? [{ metode: 'tunai' as MetodePembayaran, jumlah: diterima }] : []),
          ...(sisa > 0 ? [{ metode: 'hutang' as MetodePembayaran, jumlah: sisa }] : [])
        ];
        if (sisa > 0 && p.kontak_id) this.tambahHutangPelanggan(p.kontak_id, sisa);
      } else if (metode === 'hutang') {
        p.bayar_ke_kurir = false;
        p.total_dibayar = 0;
        p.sisa_hutang = total;
        p.status_pembayaran = 'hutang';
        p.pembayaran_details = [{ metode: 'hutang', jumlah: total }];
        if (p.kontak_id) this.tambahHutangPelanggan(p.kontak_id, total);
      } else {
        // Transfer / QRIS / EDC: uang tidak lewat kurir
        p.bayar_ke_kurir = false;
        p.total_dibayar = total;
        p.sisa_hutang = 0;
        p.status_pembayaran = 'lunas';
        p.pembayaran_details = [{ metode, jumlah: total }];
      }
    } else if (p.status_pembayaran === 'belum_bayar') {
      p.status_pembayaran = 'lunas';
    }

    // Stok air baku baru berkurang saat pesanan benar-benar terkirim
    if (p.stok_air_dipotong === false) {
      const prodDaftar = this.getProduk();
      const liter = (p.items || []).reduce((a, i) => {
        if (!i) return a;
        const pr = prodDaftar.find(x => x.id === i.produk_id);
        const vol = pr ? pr.volume_liter : (i.nama_produk || '').includes('19L') ? 19 : (i.nama_produk || '').includes('15L') ? 15 : 10;
        return a + vol * (i.jumlah || 0);
      }, 0);
      if (liter > 0) {
        const pg = this.getPengaturan();
        this.savePengaturan({ ...pg, stok_air_baku_saat_ini: Math.max(0, (pg.stok_air_baku_saat_ini ?? 5000) - liter) });
        if (typeof window !== 'undefined') window.dispatchEvent(new Event('depo_pengaturan_updated'));
      }
      p.stok_air_dipotong = true;
    }

    this.savePesanan(list);
    return p;
  }

  // Kasir menerima setoran uang dari kurir
  static tambahSetoran(kurirId: string, nominal: number, catatan?: string, opsi?: { abaikanSerupa?: boolean }): SetoranKurir {
    const kurir = this.getSaldoKurirList().find(k => k.kurir_id === kurirId);
    if (!kurir) throw new Error('Kurir tidak ditemukan!');
    const jumlah = Math.round(nominal);
    if (!(jumlah > 0)) throw new Error('Nominal setoran harus lebih besar dari Rp 0!');
    if (jumlah > kurir.saldo) {
      throw new Error(`Setoran (${this.formatRupiah(jumlah)}) melebihi uang yang dibawa kurir (${this.formatRupiah(kurir.saldo)}).`);
    }

    // Penjaga dobel: jumlah yang sama dari kurir yang sama di hari yang sama (yang sudah dibatalkan tidak dihitung)
    const hariIni = this.tanggalHariIni();
    const serupa = this.getSetoranKurir().find(x => x.kurir_id === kurir.kurir_id && !x.dibatalkan && x.nominal === jumlah && this.tanggalDariIso(x.tanggal) === hariIni);
    if (serupa) this.tolakDobel(serupa.tanggal, jumlah, `Setoran ${kurir.kurir_nama}`, opsi);

    const user = this.getCurrentUser();
    const setoran: SetoranKurir = {
      id: `stor-${Date.now()}`,
      tanggal: new Date().toISOString(),
      kurir_id: kurir.kurir_id,
      kurir_nama: kurir.kurir_nama,
      nominal: jumlah,
      kasir_id: user.id,
      kasir_nama: user.nama,
      catatan: catatan?.trim() || undefined
    };
    const list = this.getSetoranKurir();
    list.unshift(setoran);
    this.saveSetoranKurir(list);
    return setoran;
  }

  // Tanggal lokal (YYYY-MM-DD) dari waktu ISO
  static tanggalDariIso(iso: string): string {
    const d = new Date(iso);
    if (isNaN(d.getTime())) return '';
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }

  // Menolak catatan yang tampak dobel. Kurang dari 30 menit: ditolak mutlak. Lebih lama di hari yang sama: ditolak kecuali
  // pemanggil mengizinkan (layar bertanya dulu ke pengguna). Kode galat dipakai layar untuk memutuskan.
  private static tolakDobel(waktuIso: string, nominal: number, apa: string, opsi?: { abaikanSerupa?: boolean }): void {
    const menit = Math.max(0, Math.floor((Date.now() - new Date(waktuIso).getTime()) / 60000));
    if (menit >= 30 && opsi?.abaikanSerupa) return;
    const jam = new Date(waktuIso).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });
    const dasar = `${apa} sebesar ${this.formatRupiah(nominal)} sudah tercatat hari ini pukul ${jam}`;
    const galat: any = new Error(menit < 30
      ? `${dasar} (${menit} menit lalu). Tidak dicatat lagi supaya tidak dobel. Kalau yang tadi salah, batalkan dulu yang lama.`
      : `${dasar}. Lanjutkan hanya kalau ini memang setoran yang berbeda.`);
    galat.kode = menit < 30 ? 'dobel_baru' : 'dobel_hari_ini';
    throw galat;
  }

  // Koreksi owner/admin: batalkan setoran kasir ke owner yang SUDAH diterima (dobel atau salah catat).
  // Uangnya kembali dihitung di laci kasir dan keluar dari kas besar; alasan dan nama pembatal tersimpan.
  static batalkanSetoranDiterima(id: string, alasan: string): SetoranOwner {
    const user = this.getCurrentUser();
    if (!user || (user.role !== 'owner' && user.role !== 'admin')) throw new Error('Hanya owner atau admin yang bisa mengoreksi setoran yang sudah diterima.');
    if (!alasan || !alasan.trim()) throw new Error('Isi alasan koreksi dulu.');
    const list = this.getSetoranOwner();
    const s = list.find(x => x.id === id);
    if (!s) throw new Error('Data setoran tidak ditemukan!');
    if (s.status !== 'diterima') throw new Error('Hanya setoran yang sudah diterima yang bisa dikoreksi dengan cara ini.');
    s.status = 'dibatalkan';
    s.dibatalkan_oleh = user.nama;
    s.alasan_batal = alasan.trim();
    s.dibatalkan_setelah_diterima = true;
    this.saveSetoranOwner(list);
    return s;
  }

  // Koreksi setoran (nominal baru 0 = batalkan). Owner otomatis mendapat pemberitahuan.
  static koreksiSetoran(setoranId: string, nominalBaru: number, alasan: string): SetoranKurir {
    if (!alasan.trim()) throw new Error('Alasan koreksi wajib diisi supaya owner tahu sebabnya.');
    const list = this.getSetoranKurir();
    const idx = list.findIndex(s => s.id === setoranId);
    if (idx === -1) throw new Error('Data setoran tidak ditemukan!');
    const s = list[idx];
    if (s.dibatalkan) throw new Error('Setoran ini sudah dibatalkan.');

    const baru = Math.max(0, Math.round(nominalBaru));
    if (baru === s.nominal) throw new Error('Nominalnya sama dengan yang tercatat, tidak ada yang dikoreksi.');

    // Saldo kurir setelah koreksi tidak boleh minus
    const saldoSekarang = this.getSaldoKurir(s.kurir_id);
    if (saldoSekarang + s.nominal - baru < 0) {
      throw new Error('Nominal baru melebihi uang yang seharusnya dibawa kurir.');
    }

    const user = this.getCurrentUser();
    const dari = s.nominal;
    s.riwayat_koreksi = [...(s.riwayat_koreksi || []), {
      waktu: new Date().toISOString(), dari, ke: baru, oleh: user.nama, alasan: alasan.trim()
    }];
    if (baru === 0) {
      s.dibatalkan = true;
    } else {
      s.nominal = baru;
    }
    this.saveSetoranKurir(list);

    const batal = baru === 0;
    this.addNotifikasi({
      jenis: batal ? 'pembatalan_setoran' : 'koreksi_setoran',
      judul: batal ? 'Setoran kurir dibatalkan' : 'Setoran kurir dikoreksi',
      pesan: batal
        ? `${user.nama} membatalkan setoran ${s.kurir_nama} sebesar ${this.formatRupiah(dari)}. Alasan: ${alasan.trim()}`
        : `${user.nama} mengoreksi setoran ${s.kurir_nama} dari ${this.formatRupiah(dari)} menjadi ${this.formatRupiah(baru)}. Alasan: ${alasan.trim()}`,
      dibuat_oleh: user.nama
    });
    return s;
  }

  // ---------------------------------------------------------------------
  // Izin dan batas pengeluaran kasir
  //
  // - Izin bayar gaji/ongkir/uang makan diatur owner per kasir (Karyawan.izin_bayar). Kosong = boleh.
  // - Pengeluaran lain-lain (di luar gaji, ongkir, uang makan, air baku, dan kas masuk) dibatasi totalnya per shift.
  //   Yang melewati batas tidak langsung dicatat: menunggu persetujuan owner/admin.
  // ---------------------------------------------------------------------

  static kasirBolehBayar(kunci: 'gaji' | 'ongkir' | 'makan'): boolean {
    const user = this.getCurrentUser();
    if (!user || user.role !== 'kasir') return true;
    const kary = (this.getPengaturan().karyawan_list || []).find(k => k.id === user.id);
    return !kary || !kary.izin_bayar || kary.izin_bayar[kunci] !== false;
  }

  static kategoriKenaBatas(kategori?: string): boolean {
    return !['gaji', 'ongkir', 'konsumsi', 'pembelian_air_baku', 'pengembalian_kasbon'].includes(kategori || 'operasional');
  }

  static getPermintaanPengeluaran(): PermintaanPengeluaran[] {
    if (typeof window === 'undefined') return [];
    const stored = localStorage.getItem('depo_permintaan_pengeluaran');
    return stored ? JSON.parse(stored) : [];
  }

  static savePermintaanPengeluaran(data: PermintaanPengeluaran[]) {
    this.persist('depo_permintaan_pengeluaran', data);
    window.dispatchEvent(new Event('depo_permintaan_pengeluaran_updated'));
  }

  static jumlahPermintaanMenunggu(): number {
    return this.getPermintaanPengeluaran().filter(x => x.status === 'menunggu').length;
  }

  // Total pengeluaran lain-lain kasir pada shift yang sedang berjalan (atau hari ini bila tidak ada shift),
  // termasuk yang masih menunggu persetujuan supaya tidak bisa dipecah-pecah.
  static totalLainShift(kasirId: string): number {
    const shift = this.getShiftAktif(kasirId);
    const mulai = shift ? new Date(shift.waktu_buka).getTime() : new Date(new Date().toDateString()).getTime();
    const dicatat = this.getPengeluaran()
      .filter(p => p.kasir_id === kasirId && p.tipe_arus_kas !== 'masuk' && new Date(p.tanggal).getTime() >= mulai && this.kategoriKenaBatas(p.kategori))
      .reduce((a, p) => a + (p.nominal || 0), 0);
    const menunggu = this.getPermintaanPengeluaran()
      .filter(x => x.kasir_id === kasirId && x.status === 'menunggu' && new Date(x.waktu).getTime() >= mulai)
      .reduce((a, x) => a + (x.nominal || 0), 0);
    return dicatat + menunggu;
  }

  static perluPersetujuan(kategori: string, nominal: number): { perlu: boolean; batas: number; terpakai: number } {
    const user = this.getCurrentUser();
    const batas = this.getPengaturan().batas_lain_per_shift || 0;
    if (!user || user.role !== 'kasir' || batas <= 0 || !this.kategoriKenaBatas(kategori)) return { perlu: false, batas, terpakai: 0 };
    const terpakai = this.totalLainShift(user.id);
    return { perlu: terpakai + nominal > batas, batas, terpakai };
  }

  static ajukanPengeluaran(p: Pengeluaran): PermintaanPengeluaran {
    const user = this.getCurrentUser();
    const x: PermintaanPengeluaran = {
      id: `req-${Date.now()}`, waktu: new Date().toISOString(),
      kasir_id: user.id, kasir_nama: user.nama,
      nominal: p.nominal, kategori: p.kategori || 'operasional', peruntukan: p.peruntukan,
      pengeluaran: p, status: 'menunggu'
    };
    const list = this.getPermintaanPengeluaran();
    list.unshift(x);
    this.savePermintaanPengeluaran(list);
    return x;
  }

  // Owner/admin menyetujui (pengeluaran dicatat sekarang) atau menolak
  static putuskanPermintaan(id: string, setuju: boolean, alasanTolak?: string): PermintaanPengeluaran {
    const user = this.getCurrentUser();
    if (!user || (user.role !== 'owner' && user.role !== 'admin')) throw new Error('Hanya owner atau admin yang bisa memutuskan.');
    const list = this.getPermintaanPengeluaran();
    const i = list.findIndex(x => x.id === id);
    if (i === -1) throw new Error('Permintaan tidak ditemukan.');
    const x = list[i];
    if (x.status !== 'menunggu') throw new Error('Permintaan ini sudah diputuskan.');
    if (setuju) {
      if (x.pengeluaran.sumber_kas === 'pegangan') {
        const saldo = this.getSaldoPegangan(x.kasir_id);
        if (x.nominal > saldo) throw new Error(`Uang pegangan ${x.kasir_nama} tinggal ${this.formatRupiah(saldo)}, tidak cukup untuk ${this.formatRupiah(x.nominal)}.`);
      }
      const catatan = `Disetujui ${user.nama}${x.pengeluaran.catatan ? ' | ' + x.pengeluaran.catatan : ''}`;
      this.addPengeluaran({ ...x.pengeluaran, id: `exp-${Date.now()}`, tanggal: new Date().toISOString(), catatan });
    }
    x.status = setuju ? 'disetujui' : 'ditolak';
    x.diputus_oleh = user.nama;
    x.diputus_waktu = new Date().toISOString();
    if (!setuju && alasanTolak && alasanTolak.trim()) x.alasan_tolak = alasanTolak.trim();
    list[i] = x;
    this.savePermintaanPengeluaran(list);
    return x;
  }

  static getNotifikasi(): NotifikasiOwner[] {
    if (typeof window === 'undefined') return [];
    const stored = localStorage.getItem('depo_notifikasi');
    return stored ? JSON.parse(stored) : [];
  }

  static saveNotifikasi(data: NotifikasiOwner[]) {
    this.persist('depo_notifikasi', data);
    window.dispatchEvent(new Event('depo_notifikasi_updated'));
  }

  static addNotifikasi(n: Omit<NotifikasiOwner, 'id' | 'waktu' | 'dibaca'>) {
    const list = this.getNotifikasi();
    list.unshift({ ...n, id: `ntf-${Date.now()}`, waktu: new Date().toISOString(), dibaca: false });
    this.saveNotifikasi(list);
  }

  static tandaiNotifikasiDibaca(id?: string) {
    const list = this.getNotifikasi().map(n => (!id || n.id === id) ? { ...n, dibaca: true } : n);
    this.saveNotifikasi(list);
  }

  // Pemberitahuan "menunggu diterima" otomatis dianggap dibaca begitu setoran/uang pegangannya sudah diterima atau dibatalkan.
  // Pemberitahuan lama yang belum punya rujukan: yang tersisa belum dibaca hanya sebanyak urusan yang masih menunggu (yang terbaru).
  static rapikanNotifikasi(): void {
    const list = this.getNotifikasi();
    if (!list.some(n => !n.dibaca && n.jenis === 'setoran_owner')) return;
    const menunggu = new Set<string>([
      ...this.getSetoranOwner().filter(s => s.status === 'menunggu').map(s => s.id),
      ...this.getUangPegangan().filter(x => x.jenis === 'kembali' && x.status === 'menunggu').map(x => x.id),
    ]);
    let berubah = false;
    const tertutup = new Set<string>();
    list.forEach(n => {
      if (n.dibaca || n.jenis !== 'setoran_owner' || !n.rujukan_id) return;
      if (menunggu.has(n.rujukan_id)) tertutup.add(n.rujukan_id);
      else { n.dibaca = true; berubah = true; }
    });
    let jatah = Math.max(0, menunggu.size - tertutup.size);
    list.forEach(n => {
      if (n.dibaca || n.jenis !== 'setoran_owner' || n.rujukan_id) return;
      if (jatah > 0) jatah--;
      else { n.dibaca = true; berubah = true; }
    });
    if (berubah) this.saveNotifikasi(list);
  }

  static jumlahNotifikasiBelumDibaca(): number {
    return this.getNotifikasi().filter(n => !n.dibaca).length;
  }

  static getCurrentUser(): UserApp {
    const users = this.getUsers();
    const defaultUser = users[0] || {
      id: 'usr-owner',
      nama: 'Owner Toko',
      username: 'owner',
      role: 'owner',
      aktif: true
    };

    if (typeof window === 'undefined') return defaultUser;
    const stored = localStorage.getItem('depo_current_user');
    if (!stored) return defaultUser;

    try {
      const parsed: UserApp = JSON.parse(stored);
      // Peran berasal dari akun login. Akun kurir yang belum tersambung ke data karyawannya disambungkan di sini,
      // supaya tombol bertugas, daftar tugas, dan uang yang dibawa cocok dengan kurir yang dipilih kasir.
      if (AUTH_AKTIF) {
        if (parsed.role !== 'pengantar') return parsed;
        const kurir = users.filter(u => u.role === 'pengantar');
        if (kurir.some(u => u.id === parsed.id)) return parsed;
        const rapi = (n: string) => (n || '').toLowerCase().replace(/[^a-z0-9]/g, '');
        const cocok = kurir.find(u => rapi(u.nama) === rapi(parsed.nama)) || (kurir.length === 1 ? kurir[0] : undefined);
        return cocok ? { ...parsed, id: cocok.id, nama: cocok.nama } : parsed;
      }
      const found = users.find(u => u.id === parsed.id || u.username === parsed.username || u.nama.toLowerCase() === parsed.nama.toLowerCase());
      if (found) {
        return found;
      }
      return parsed;
    } catch {
      return defaultUser;
    }
  }

  // Login berlaku 12 jam sejak masuk, lalu harus login ulang
  static readonly SESSION_MS = 12 * 60 * 60 * 1000;

  // Catat waktu mulai login (dipanggil saat login dengan password berhasil)
  static startSession() {
    localStorage.setItem('depo_session_at', String(Date.now()));
    localStorage.removeItem('depo_session_expired');
  }

  // User yang benar-benar sudah login (null jika belum login, sudah logout, atau sesi berakhir)
  static getSessionUser(): UserApp | null {
    if (typeof window === 'undefined') return null;
    if (!localStorage.getItem('depo_current_user')) return null;
    if (AUTH_AKTIF && !adaSesiAkun()) return null;

    const startedAt = Number(localStorage.getItem('depo_session_at'));
    if (!startedAt) {
      // Login lama (dari sebelum ada batas waktu): 12 jam dihitung mulai sekarang
      this.startSession();
    } else if (Date.now() - startedAt > this.SESSION_MS) {
      localStorage.removeItem('depo_current_user');
      localStorage.removeItem('depo_session_at');
      localStorage.setItem('depo_session_expired', '1'); // supaya halaman login menjelaskan alasannya
      keluarAkun();
      return null;
    }

    return this.getCurrentUser();
  }

  static logout() {
    localStorage.removeItem('depo_current_user');
    localStorage.removeItem('depo_session_at');
    keluarAkun();
    window.dispatchEvent(new Event('depo_user_updated'));
  }

  static tambahHutangPelanggan(kontakId: string, jumlah: number) {
    const kontakList = this.getKontak();
    const idx = kontakList.findIndex(k => k.id === kontakId);
    if (idx === -1) return;
    kontakList[idx].hutang_saat_ini = (kontakList[idx].hutang_saat_ini || 0) + jumlah;
    this.saveKontak(kontakList);
  }

  static setCurrentUser(user: UserApp) {
    localStorage.setItem('depo_current_user', JSON.stringify(user));
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new Event('depo_user_updated'));
    }
  }

  // Tanggal hari ini menurut waktu setempat (YYYY-MM-DD). toISOString() memakai UTC sehingga di WIB
  // tanggalnya mundur sehari untuk jam 00.00-07.00.
  static tanggalHariIni(): string {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }

  static formatRupiah(amount: number): string {
    return new Intl.NumberFormat('id-ID', {
      style: 'currency',
      currency: 'IDR',
      maximumFractionDigits: 0
    }).format(amount);
  }

  // Semua catatan pengeluaran, termasuk yang sudah dibatalkan (untuk menyimpan dan menampilkan koreksi)
  static getPengeluaranSemua(): Pengeluaran[] {
    if (typeof window === 'undefined') return [];
    const stored = localStorage.getItem('depo_pengeluaran');
    return stored ? JSON.parse(stored) : [];
  }

  // Pengeluaran yang berlaku: yang dibatalkan otomatis tidak ikut kas, laba, laporan, maupun batas harian
  static getPengeluaran(): Pengeluaran[] {
    return this.getPengeluaranSemua().filter(p => !p.dibatalkan);
  }

  static savePengeluaran(data: Pengeluaran[]) {
    this.persist('depo_pengeluaran', data);
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new Event('depo_pengeluaran_updated'));
    }
  }

  // Penerima pengeluaran yang bukan karyawan (termasuk data lama yang ID-nya diawali "penerima-")
  static penerimaSaja(k: { id?: string; penerima_saja?: boolean }): boolean {
    return !!k && (!!k.penerima_saja || (k.id || '').startsWith('penerima-'));
  }

  static getUsers(): UserApp[] {
    const pengaturan = this.getPengaturan();
    const ownerName = pengaturan.nama_owner || 'Owner Toko';

    const ownerUser: UserApp = {
      id: 'usr-owner',
      nama: ownerName,
      username: 'owner',
      role: 'owner',
      no_hp: pengaturan.no_wa || '',
      password: pengaturan.password_owner || '123456',
      aktif: true
    };

    const list: UserApp[] = [ownerUser];

    const karyawanList = pengaturan.karyawan_list || [];
    karyawanList.forEach(k => {
      if (k.aktif !== false && !this.penerimaSaja(k)) {
        let role: UserRole = 'kasir';
        const jab = (k.jabatan || '').toLowerCase();
        if (jab.includes('admin') || jab.includes('pemilik') || jab.includes('owner')) {
          role = 'admin';
        } else if (jab.includes('pengantar') || jab.includes('driver') || jab.includes('kurir')) {
          role = 'pengantar';
        }

        if (k.nama.toLowerCase() !== ownerName.toLowerCase()) {
          list.push({
            id: k.id,
            nama: k.nama,
            username: k.nama.toLowerCase().replace(/[^a-z0-9]/g, '') || k.id,
            role: role,
            no_hp: k.no_hp || '',
            password: k.password || '123456',
            aktif: true
          });
        }
      }
    });

    const hasKasir = list.some(u => u.role === 'kasir');
    if (!hasKasir) {
      list.push({
        id: 'usr-kasir-default',
        nama: 'Kasir Depo (POS)',
        username: 'kasir',
        role: 'kasir',
        password: '123456',
        aktif: true
      });
    }

    if (AUTH_AKTIF) return list.map(u => { const { password, ...sisa } = u; void password; return sisa as UserApp; });
    return list;
  }

  static addPengeluaran(item: Pengeluaran) {
    const list = this.getPengeluaranSemua();
    list.unshift(item);
    this.savePengeluaran(list);
  }

  // Membatalkan catatan pengeluaran yang dobel atau salah. Catatan tetap tersimpan (dengan alasan dan nama pembatal),
  // tetapi tidak dihitung lagi. Pembelian air baku mengurangi stok kembali; pelunasan hutang toko mengembalikan hutangnya.
  // Owner/admin bisa membatalkan apa saja; kasir hanya pengeluaran buatannya sendiri pada shift yang masih terbuka.
  static batalkanPengeluaran(id: string, alasan: string): Pengeluaran {
    const user = this.getCurrentUser();
    if (!user) throw new Error('Silakan masuk dulu.');
    if (!alasan || !alasan.trim()) throw new Error('Alasan pembatalan wajib diisi.');
    const list = this.getPengeluaranSemua();
    const p = list.find(x => x.id === id);
    if (!p) throw new Error('Catatan pengeluaran tidak ditemukan!');
    if (p.dibatalkan) throw new Error('Pengeluaran ini sudah dibatalkan.');
    const pemilik = user.role === 'owner' || user.role === 'admin';
    if (!pemilik) {
      if (p.kasir_id !== user.id) throw new Error('Kasir hanya bisa membatalkan pengeluaran yang dicatatnya sendiri.');
      const shift = this.getShiftAktif(user.id);
      if (!shift || new Date(p.tanggal).getTime() < new Date(shift.waktu_buka).getTime()) {
        throw new Error('Pengeluaran dari shift yang sudah ditutup hanya bisa dibatalkan owner.');
      }
    }

    // Pelunasan hutang toko: hutangnya kembali seperti sebelum dibayar
    if (p.kategori === 'bayar_hutang_toko') {
      const hutang = this.getHutangToko();
      const h = p.hutang_id ? hutang.find(x => x.id === p.hutang_id) : undefined;
      if (!h) throw new Error('Pelunasan hutang toko lama ini tidak bisa dibatalkan otomatis. Minta bantuan admin aplikasi.');
      h.total_dibayar = Math.max(0, (h.total_dibayar || 0) - (p.nominal || 0));
      h.sisa_hutang = Math.min(h.nominal_hutang, (h.sisa_hutang || 0) + (p.nominal || 0));
      h.status = h.sisa_hutang > 0 ? 'belum_lunas' : 'lunas';
      this.saveHutangToko(hutang);
    }

    // Pembelian air baku: stok dan meteran yang tadi bertambah dikurangi lagi
    if (p.kategori === 'pembelian_air_baku' && (p.volume_air_masuk_liter || 0) > 0) {
      const peng = this.getPengaturan();
      const vol = Number(p.volume_air_masuk_liter);
      this.savePengaturan({
        ...peng,
        stok_air_baku_saat_ini: Math.max(0, (peng.stok_air_baku_saat_ini || 0) - vol),
        // Meteran dikembalikan sebesar perubahan yang dulu dicatat. Catatan lama dari layar kasir (angka meteran diketik langsung)
        // tidak menyimpan perubahannya, jadi meterannya dibiarkan.
        meteran_air_awal_liter: Math.max(0, (peng.meteran_air_awal_liter ?? 0) - (p.meteran_delta_liter !== undefined ? p.meteran_delta_liter : (p.meteran_waktu_diisi_liter !== undefined ? 0 : vol)))
      });
      if (typeof window !== 'undefined') window.dispatchEvent(new Event('depo_pengaturan_updated'));
    }

    p.dibatalkan = { oleh: user.nama, waktu: new Date().toISOString(), alasan: alasan.trim() };
    this.savePengeluaran(list);

    if (!pemilik) {
      this.addNotifikasi({
        jenis: 'pembatalan_setoran',
        judul: 'Pengeluaran dibatalkan kasir',
        pesan: `${user.nama} membatalkan pengeluaran "${p.peruntukan}" sebesar ${this.formatRupiah(p.nominal)}. Alasan: ${alasan.trim()}`,
        dibuat_oleh: user.nama
      });
    }
    return p;
  }

  // Penjelasan dampak pembatalan pengeluaran untuk ditampilkan sebelum owner/kasir memastikan (stok air, hutang toko).
  static infoBatalPengeluaran(id: string): string {
    const p = this.getPengeluaran().find(x => x.id === id);
    if (!p) return '';
    const baris: string[] = [];
    if (p.kategori === 'pembelian_air_baku' && (p.volume_air_masuk_liter || 0) > 0) {
      const vol = Number(p.volume_air_masuk_liter);
      const stok = this.getPengaturan().stok_air_baku_saat_ini ?? 0;
      baris.push(`Stok air baku berkurang ${vol.toLocaleString('id-ID')} liter (sekarang ${stok.toLocaleString('id-ID')} liter).`);
      if (stok < vol) baris.push('PERHATIAN: stok sekarang lebih kecil dari itu, jadi stok akan menjadi 0. Periksa dan sesuaikan stok air baku setelahnya.');
      baris.push('Harga pokok air (HPP) ikut dihitung ulang.');
    }
    if (p.kategori === 'bayar_hutang_toko') baris.push('Hutang toko yang tadi dilunasi kembali menjadi belum lunas.');
    return baris.join('\n');
  }

  // Dipertahankan agar kode lama tetap jalan; sekarang berarti membatalkan, bukan menghapus.
  static deletePengeluaran(id: string) {
    this.batalkanPengeluaran(id, 'Dihapus dari daftar');
  }

  static getHutangToko(): HutangToko[] {
    if (typeof window === 'undefined') return [];
    const stored = localStorage.getItem('depo_hutang_toko');
    return stored ? JSON.parse(stored) : [];
  }

  static saveHutangToko(data: HutangToko[]) {
    this.persist('depo_hutang_toko', data);
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new Event('depo_hutang_toko_updated'));
    }
  }

  static addHutangToko(item: HutangToko) {
    const list = this.getHutangToko();
    list.unshift(item);
    this.saveHutangToko(list);
  }

  // sumber: bawaan laci (dari layar kasir); owner bisa membayar dari kas besar atau rekening
  static bayarHutangToko(id: string, jumlahBayar: number, catatan?: string, sumber?: { sumber_kas: SumberKas; rekening_id?: string }): Pengeluaran {
    const list = this.getHutangToko();
    const idx = list.findIndex(h => h.id === id);
    if (idx === -1) throw new Error('Catatan hutang toko tidak ditemukan!');

    const target = list[idx];
    const sisa = target.sisa_hutang || 0;
    if (sisa <= 0) throw new Error('Hutang toko ini sudah lunas!');

    const bayar = Math.min(sisa, jumlahBayar);
    if (sumber && (sumber.sumber_kas === 'kas_besar' || sumber.sumber_kas === 'rekening')) {
      const akun = sumber.sumber_kas === 'kas_besar' ? 'kas_besar' : (sumber.rekening_id || '');
      if (!akun) throw new Error('Pilih rekening yang dipakai membayar.');
      this.cekSaldoCukup(akun, bayar);
    }
    target.total_dibayar = (target.total_dibayar || 0) + bayar;
    target.sisa_hutang = Math.max(0, sisa - bayar);
    if (target.sisa_hutang === 0) {
      target.status = 'lunas';
    }

    this.saveHutangToko(list);

    // Record cash out expense for paying store debt
    const currentUser = this.getCurrentUser();
    const newExpense: Pengeluaran = {
      id: `exp-htg-${Date.now()}`,
      tanggal: new Date().toISOString(),
      nominal: bayar,
      peruntukan: `Pelunasan Hutang Toko - ${target.nama_pihak} (${target.peruntukan})`,
      kategori: 'bayar_hutang_toko',
      hutang_id: target.id,
      bukan_biaya: target.sifat === 'pinjaman' ? true : undefined,
      karyawan_id: target.karyawan_id,
      karyawan_nama: target.tipe_pihak === 'karyawan' ? target.nama_pihak : undefined,
      tipe_arus_kas: 'keluar',
      ...(sumber ? { sumber_kas: sumber.sumber_kas, rekening_id: sumber.sumber_kas === 'rekening' ? sumber.rekening_id : undefined } : {}),
      kasir_id: currentUser.id,
      kasir_nama: currentUser.nama,
      catatan: catatan || `Pembayaran hutang toko ke ${target.nama_pihak}`
    };
    this.addPengeluaran(newExpense);
    return newExpense;
  }

  // Owner mencatat pengeluaran yang dibayar dari kas besar atau rekening (mis. kasir sedang tidak ada).
  // Pembelian air baku ikut menambah stok air baku, sama seperti saat dicatat dari layar kasir.
  static catatPengeluaranOwner(i: {
    sumber: 'kas_besar' | 'rekening'; rekening_id?: string; kategori: string; peruntukan: string; nominal: number; catatan?: string;
    karyawan?: { id: string; nama: string };
    air?: { vendor: string; volume: number; harga: number; tips: number };
  }): Pengeluaran {
    if (!this.keuanganSudahMulai()) throw new Error('Mulai pencatatan Keuangan Owner dulu.');
    const akun = i.sumber === 'kas_besar' ? 'kas_besar' : (i.rekening_id || '');
    if (!akun) throw new Error('Pilih rekening yang dipakai membayar.');
    let nominal = Math.round(i.nominal);
    let peruntukan = i.peruntukan.trim();
    if (i.kategori === 'pembelian_air_baku') {
      if (!i.air || !i.air.vendor.trim()) throw new Error('Nama vendor/sopir pengirim wajib diisi!');
      if (!(i.air.volume > 0)) throw new Error('Volume air masuk harus lebih besar dari 0 Liter!');
      nominal = Math.round((i.air.harga || 0) + (i.air.tips || 0));
      if (!peruntukan) peruntukan = `Pembelian Air Baku Tangki ${i.air.volume} Liter - ${i.air.vendor.trim()}`;
    }
    if (!(nominal > 0)) throw new Error('Nominal pengeluaran harus lebih besar dari Rp 0!');
    if (!peruntukan) throw new Error('Isi dulu untuk apa uang ini dipakai.');
    if (i.kategori === 'ongkir' && !i.karyawan) throw new Error('Pilih kurir yang dibayar ongkirnya.');
    this.cekSaldoCukup(akun, nominal);
    const user = this.getCurrentUser();
    const p: Pengeluaran = {
      id: `exp-${Date.now()}`, tanggal: new Date().toISOString(), nominal, peruntukan,
      kategori: i.kategori,
      karyawan_id: i.karyawan?.id, karyawan_nama: i.karyawan?.nama,
      tipe_arus_kas: 'keluar', sumber_kas: i.sumber, rekening_id: i.sumber === 'rekening' ? i.rekening_id : undefined,
      kasir_id: user.id, kasir_nama: user.nama, catatan: i.catatan?.trim() || undefined,
      nama_vendor_pengirim: i.air ? i.air.vendor.trim() : undefined,
      volume_air_masuk_liter: i.air ? Number(i.air.volume) : undefined,
      meteran_delta_liter: i.air ? 0 : undefined,
      harga_perolehan_air: i.air ? Number(i.air.harga) : undefined,
      tips_sopir_pengirim: i.air ? Number(i.air.tips) : undefined
    };
    this.addPengeluaran(p);
    if (i.kategori === 'pembelian_air_baku' && i.air) {
      const peng = this.getPengaturan();
      this.savePengaturan({
        ...peng,
        stok_air_baku_saat_ini: (peng.stok_air_baku_saat_ini || 0) + Number(i.air.volume)
      });
      window.dispatchEvent(new Event('depo_pengaturan_updated'));
    }
    return p;
  }

  static deleteHutangToko(id: string) {
    const list = this.getHutangToko().filter(h => h.id !== id);
    this.saveHutangToko(list);
  }

  // Shift Kasir Management
  static getShiftList(): ShiftKasir[] {
    if (typeof window === 'undefined') return [];
    const stored = localStorage.getItem('depo_shift');
    return stored ? JSON.parse(stored) : [];
  }

  static saveShiftList(data: ShiftKasir[]) {
    this.persist('depo_shift', data);
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new Event('depo_shift_updated'));
    }
  }

  // ===== Foto meteran air depo per shift =====
  static getModeFotoMeter(): ModeFotoMeter {
    return this.getPengaturan().foto_meter_mode || 'opsional';
  }

  static getFotoMeter(): FotoMeter[] {
    if (typeof window === 'undefined') return [];
    const stored = localStorage.getItem('depo_foto_meter');
    return stored ? JSON.parse(stored) : [];
  }

  static getFotoMeterShift(shiftId: string, jenis: 'awal' | 'akhir'): FotoMeter | undefined {
    return this.getFotoMeter().find(f => f.shift_id === shiftId && f.jenis === jenis);
  }

  // Simpan foto meter. Foto lebih lama dari 60 hari dibuang supaya penyimpanan perangkat tidak penuh.
  // Mengembalikan false bila gagal (mis. penyimpanan penuh); shift tetap berjalan tanpa foto.
  static simpanFotoMeter(shiftId: string, jenis: 'awal' | 'akhir', gambar: string): boolean {
    try {
      const user = this.getCurrentUser();
      const batas = Date.now() - 60 * 24 * 60 * 60 * 1000;
      const list = this.getFotoMeter().filter(f => !(f.shift_id === shiftId && f.jenis === jenis) && new Date(f.waktu).getTime() >= batas);
      list.unshift({ id: `${shiftId}-${jenis}`, shift_id: shiftId, jenis, gambar, waktu: new Date().toISOString(), oleh: user.nama });
      this.persist('depo_foto_meter', list);
      window.dispatchEvent(new Event('depo_foto_meter_updated'));
      return true;
    } catch {
      return false;
    }
  }

  static getShiftAktif(kasirId?: string): ShiftKasir | null {
    const list = this.getShiftList();
    return list.find(s => (kasirId ? s.kasir_id === kasirId : true) && s.status === 'buka') || null;
  }

  static bukaShift(saldoAwal: number, meterAwal: number, kasirId?: string, kasirNama?: string): ShiftKasir {
    const user = this.getCurrentUser();
    const kid = kasirId || user.id;
    const knama = kasirNama || user.nama;
    const list = this.getShiftList();

    const newShift: ShiftKasir = {
      id: `shift-${Date.now()}`,
      kasir_id: kid,
      kasir_nama: knama,
      waktu_buka: new Date().toISOString(),
      saldo_awal: saldoAwal,
      meter_awal: meterAwal,
      total_tunai_masuk: 0,
      total_non_tunai: 0,
      status: 'buka'
    };

    // Setoran tutup shift yang belum diterima ikut dibawa ke shift baru (uangnya masih dipegang kasir)
    const tertunda = this.getSetoranTutupTertunda();
    if (tertunda.length > 0) {
      const ids = new Set(tertunda.map(s => s.id));
      this.saveSetoranOwner(this.getSetoranOwner().map(s => (ids.has(s.id) ? { ...s, dibawa_ke_shift_baru: true } : s)));
    }

    list.unshift(newShift);
    this.saveShiftList(list);
    this.tandaiModalLaciDipakai();

    const p = this.getPengaturan();
    p.meteran_air_awal_liter = meterAwal;
    this.savePengaturan(p);

    return newShift;
  }

  // diserahkanSaatTutup = uang laci yang langsung diserahkan ke owner saat tutup (menunggu diterima owner)
  static tutupShift(shiftId: string, saldoAkhirAktual: number, meterAkhir: number, diserahkanSaatTutup: number = 0): ShiftKasir {
    const list = this.getShiftList();
    const idx = list.findIndex(s => s.id === shiftId);
    if (idx === -1) throw new Error('Shift tidak ditemukan!');

    const target = list[idx];
    const shiftBukaTime = new Date(target.waktu_buka).getTime();
    const serahTutup = Math.max(0, Math.round(diserahkanSaatTutup || 0));
    if (serahTutup > saldoAkhirAktual) throw new Error('Uang yang diserahkan ke owner melebihi uang di laci.');

    // Filter pesanan & pengeluaran yang terjadi SEJAK SHIFT DIBUKA (bukan seluruh pesanan hari ini)
    const allPesanan = this.getPesanan().filter(p => new Date(p.created_at).getTime() >= shiftBukaTime);
    // Tunai langsung masuk laci + setoran kurir yang diterima selama shift ini
    const totalTunai = this.totalTunaiLangsung(allPesanan) + this.totalSetoranSejak(shiftBukaTime);
    const totalSetoranKurir = this.totalSetoranSejak(shiftBukaTime);
    const totalNonTunai = allPesanan
      .filter(p => p && p.pembayaran_details && Array.isArray(p.pembayaran_details) && p.pembayaran_details.some(d => d && d.metode !== 'tunai' && d.metode !== 'hutang'))
      .reduce((acc, p) => acc + (p.batal_info?.kas_dipertahankan ? (p.batal_info.total_asli || 0) : (p.total_akhir || 0)), 0);

    const kasLaci = this.hitungKasLaci(target.saldo_awal, shiftBukaTime);
    const ekspektasiKas = kasLaci.ekspektasi;
    const selisihKas = saldoAkhirAktual - ekspektasiKas;
    const totalPemakaianAir = Math.max(0, meterAkhir - (target.meter_awal || 0));

    target.waktu_tutup = new Date().toISOString();
    target.saldo_akhir_aktual = saldoAkhirAktual;
    target.meter_akhir = meterAkhir;
    target.total_pemakaian_air_liter = totalPemakaianAir;
    target.total_tunai_masuk = totalTunai;
    target.total_setoran_kurir = totalSetoranKurir;
    target.uang_di_kurir_saat_tutup = this.getTotalUangDiKurir();
    target.total_non_tunai = totalNonTunai;
    target.selisih = selisihKas;
    target.total_diserahkan_owner = kasLaci.diserahkanOwner + serahTutup;
    target.sisa_laci_saat_tutup = saldoAkhirAktual - serahTutup;
    target.status = 'tutup';

    this.saveShiftList(list);

    if (serahTutup > 0) {
      const user = this.getCurrentUser();
      const setoran: SetoranOwner = {
        id: `sto-${Date.now()}`,
        waktu: target.waktu_tutup,
        jenis: 'serah_kasir',
        kasir_id: target.kasir_id,
        kasir_nama: target.kasir_nama || user.nama,
        shift_id: target.id,
        saat_tutup: true,
        nominal: serahTutup,
        status: 'menunggu',
        catatan: 'Diserahkan saat tutup shift'
      };
      const so = this.getSetoranOwner();
      so.unshift(setoran);
      this.saveSetoranOwner(so);
      this.addNotifikasi({
        jenis: 'setoran_owner',
        judul: 'Setoran kasir menunggu diterima',
        pesan: `${setoran.kasir_nama} menyerahkan ${this.formatRupiah(serahTutup)} saat tutup shift. Buka Keuangan Owner untuk menerimanya.`,
        dibuat_oleh: user.nama,
        rujukan_id: setoran.id
      });
    }

    const p = this.getPengaturan();
    p.meteran_air_awal_liter = meterAkhir;
    this.savePengaturan(p);

    return target;
  }

  // Koreksi isi tangki oleh owner. Angka meteran dari kasir tidak disentuh, supaya selisih airnya tetap terlihat.
  static koreksiStokAir(liter: number) {
    this.savePengaturan({ ...this.getPengaturan(), stok_air_baku_saat_ini: liter });
    if (typeof window !== 'undefined') window.dispatchEvent(new Event('depo_pengaturan_updated'));
  }

  // Memperbaiki angka meteran yang salah ketik. Angka asli dari kasir disimpan sekali dan tidak pernah tertimpa.
  static koreksiMeterShift(shiftId: string, awal: number, akhir?: number) {
    const list = this.getShiftList();
    const s = list.find(x => x.id === shiftId);
    if (!s) return;
    if (!s.meter_sebelum_koreksi) {
      s.meter_sebelum_koreksi = { awal: s.meter_awal, akhir: s.meter_akhir, oleh: this.getCurrentUser().nama, waktu: new Date().toISOString() };
    }
    s.meter_awal = awal;
    if (s.status === 'tutup' && akhir !== undefined) {
      s.meter_akhir = akhir;
      s.total_pemakaian_air_liter = Math.max(0, akhir - awal);
    }
    this.saveShiftList(list);
    // Angka akhir shift terbaru menjadi angka awal yang disarankan untuk shift berikutnya
    if (akhir !== undefined && list[0]?.id === shiftId) {
      this.savePengaturan({ ...this.getPengaturan(), meteran_air_awal_liter: akhir });
      if (typeof window !== 'undefined') window.dispatchEvent(new Event('depo_pengaturan_updated'));
    }
  }

  // Komponen mesin sudah diganti atau dicuci: hitungan mulai lagi dari total air terjual saat ini
  static catatServis(kompId: string, literSekarang: number, pakaiCadangan: boolean) {
    const p = this.getPengaturan();
    const oleh = this.getCurrentUser().nama;
    this.savePengaturan({
      ...p,
      komponen_servis_list: (p.komponen_servis_list || []).map(k => {
        if (k.id !== kompId) return k;
        const cadangan = k.stok_komponen ?? 0;
        const dipakai = pakaiCadangan && cadangan > 0;
        const kini = new Date().toISOString();
        const waktu = berdasarkanWaktu(k);
        const mulai = tanggalMulai(k);
        const catatan = {
          waktu: kini, oleh,
          // komponen berdasarkan waktu: lama pemakaian dalam hari
          terpakai: waktu ? (mulai ? Math.max(0, Math.round((Date.now() - new Date(mulai).getTime()) / 86400000)) : 0) : Math.max(0, literSekarang - (k.liter_terakhir_ganti || 0)),
          liter: literSekarang, liter_sebelum: k.liter_terakhir_ganti || 0, pakai_cadangan: dipakai,
          ...(waktu ? { tanggal_sebelum: k.tanggal_terakhir_ganti || '' } : {})
        };
        return {
          ...k, liter_terakhir_ganti: literSekarang, stok_komponen: dipakai ? cadangan - 1 : k.stok_komponen,
          ...(waktu ? { tanggal_terakhir_ganti: kini } : {}),
          riwayat_servis: [catatan, ...(k.riwayat_servis || [])].slice(0, 20)
        };
      })
    });
    if (typeof window !== 'undefined') window.dispatchEvent(new Event('depo_pengaturan_updated'));
  }

  static batalkanServisTerakhir(kompId: string) {
    const p = this.getPengaturan();
    this.savePengaturan({
      ...p,
      komponen_servis_list: (p.komponen_servis_list || []).map(k => {
        const [c, ...sisanya] = k.riwayat_servis || [];
        if (k.id !== kompId || !bisaBatalServis(k)) return k;
        return {
          ...k, liter_terakhir_ganti: c.liter_sebelum, stok_komponen: c.pakai_cadangan ? (k.stok_komponen ?? 0) + 1 : k.stok_komponen,
          ...(c.tanggal_sebelum !== undefined ? { tanggal_terakhir_ganti: c.tanggal_sebelum || undefined } : {}),
          riwayat_servis: sisanya
        };
      })
    });
    if (typeof window !== 'undefined') window.dispatchEvent(new Event('depo_pengaturan_updated'));
  }

  // Membersihkan semua data uji/transaksi tetapi menyimpan data induk:
  // pelanggan (hutang dan pinjaman galon jadi 0), produk dan wadah, zona ongkir, karyawan, serta pengaturan toko.
  // Stok air baku dan meteran tidak diubah (itu kondisi nyata di depo).
  static bersihkanDataUji() {
    if (typeof window === 'undefined') return;
    const kosong = [
      'depo_pesanan', 'depo_pesanan_masuk', 'depo_setoran_kurir', 'depo_setoran_owner', 'depo_notifikasi',
      'depo_pengeluaran', 'depo_permintaan_pengeluaran', 'depo_hutang_toko', 'depo_shift', 'depo_foto_meter',
      'depo_rekening', 'depo_mutasi_keuangan', 'depo_uang_pegangan'
    ];
    kosong.forEach(k => this.persist(k, []));
    this.persist('depo_kontak', this.getKontak().map(k => ({ ...k, hutang_saat_ini: 0, galon_dipinjam: 0 })));
    const p = this.getPengaturan();
    p.galon_pinjaman_pelanggan = [];
    delete p.keuangan_mulai;
    delete p.rekening_metode;
    // Hitungan air terjual mulai dari nol lagi, jadi penanda "terakhir ganti" komponen mesin ikut nol
    if (p.komponen_servis_list) p.komponen_servis_list = p.komponen_servis_list.map(c => ({ ...c, liter_terakhir_ganti: 0 }));
    this.savePengaturan(p);
    [...kosong, 'depo_kontak'].forEach(k => window.dispatchEvent(new Event(`${k}_updated`)));
    window.dispatchEvent(new Event('depo_pengaturan_updated'));
  }

  // Kunci data yang boleh dipulihkan dari berkas backup
  static readonly KUNCI_BACKUP = [
    'depo_kontak', 'depo_tautan', 'depo_produk', 'depo_zona', 'depo_pengaturan', 'depo_pesanan', 'depo_pesanan_masuk',
    'depo_pengeluaran', 'depo_hutang_toko', 'depo_permintaan_pengeluaran', 'depo_shift', 'depo_foto_meter',
    'depo_setoran_kurir', 'depo_setoran_owner', 'depo_rekening', 'depo_mutasi_keuangan', 'depo_uang_pegangan'
  ];

  // Menggantikan isi satu kelompok data dengan isi dari backup (ikut tersinkron ke perangkat lain)
  static pulihkanKunci(key: string, value: unknown) {
    if (typeof window === 'undefined') return;
    if (!this.KUNCI_BACKUP.includes(key)) throw new Error('Kunci data tidak dikenal: ' + key);
    if (key === 'depo_pengaturan') {
      const baru = { ...(value as PengaturanDepo) };
      const lama = this.getPengaturan();
      // Backup tidak memuat password; password yang sudah ada di perangkat ini dipertahankan
      if (!baru.password_owner && lama.password_owner) baru.password_owner = lama.password_owner;
      if (Array.isArray(baru.karyawan_list)) {
        baru.karyawan_list = baru.karyawan_list.map(k => {
          const ada = (lama.karyawan_list || []).find(x => x.id === k.id);
          return !k.password && ada?.password ? { ...k, password: ada.password } : k;
        });
      }
      this.savePengaturan(baru);
    } else {
      this.persist(key, value);
    }
    if (key === 'depo_produk') this.perbaruiEtalase();
    if (key === 'depo_kontak') this.sinkronTautan();
    window.dispatchEvent(new Event(`${key}_updated`));
  }

  static resetSelectedData(options: {
    pesanan?: boolean;
    kontak?: boolean;
    produk?: boolean;
    zona?: boolean;
    servis?: boolean;
    karyawan?: boolean;
    pengeluaran?: boolean;
    keuangan?: boolean;
    factoryAll?: boolean;
  }) {
    if (typeof window === 'undefined') return;

    if (options.keuangan && !options.factoryAll) {
      this.resetKeuangan();
    }

    if (options.factoryAll) {
      // Ditulis ulang ke nilai awal (bukan dihapus) supaya reset ikut tersinkron ke perangkat lain
      this.persist('depo_pesanan', INITIAL_PESANAN);
      this.persist('depo_setoran_kurir', []);
      this.persist('depo_setoran_owner', []);
      this.persist('depo_rekening', []);
      this.persist('depo_mutasi_keuangan', []);
      this.persist('depo_notifikasi', []);
      this.persist('depo_produk', INITIAL_PRODUK);
      this.persist('depo_zona', INITIAL_ZONA);
      this.persist('depo_pengeluaran', []);
      this.persist('depo_hutang_toko', []);
      this.persist('depo_shift', []); this.persist('depo_foto_meter', []);

      const cleanKontak = INITIAL_KONTAK.map(k => ({ ...k, hutang_saat_ini: 0, galon_dipinjam: 0 }));
      this.persist('depo_kontak', cleanKontak);

      this.persist('depo_pengaturan', { ...INITIAL_PENGATURAN, galon_pinjaman_pelanggan: [] });

      window.dispatchEvent(new Event('depo_pesanan_updated'));
      window.dispatchEvent(new Event('depo_setoran_kurir_updated'));
      window.dispatchEvent(new Event('depo_setoran_owner_updated'));
      window.dispatchEvent(new Event('depo_rekening_updated'));
      window.dispatchEvent(new Event('depo_mutasi_keuangan_updated'));
      window.dispatchEvent(new Event('depo_notifikasi_updated'));
      window.dispatchEvent(new Event('depo_kontak_updated'));
      window.dispatchEvent(new Event('depo_produk_updated'));
      window.dispatchEvent(new Event('depo_zona_updated'));
      window.dispatchEvent(new Event('depo_pengaturan_updated'));
      window.dispatchEvent(new Event('depo_pengeluaran_updated'));
      window.dispatchEvent(new Event('depo_hutang_toko_updated'));
      window.dispatchEvent(new Event('depo_shift_updated'));
      return;
    }

    if (options.pengeluaran) {
      this.persist('depo_pengeluaran', []);
      window.dispatchEvent(new Event('depo_pengeluaran_updated'));
    }

    if (options.pesanan) {
      this.persist('depo_pesanan', []);
      this.persist('depo_setoran_kurir', []);
      this.persist('depo_setoran_owner', []);
      this.persist('depo_notifikasi', []);
      this.persist('depo_pengeluaran', []);
      this.persist('depo_hutang_toko', []);
      this.persist('depo_shift', []); this.persist('depo_foto_meter', []);

      // Reset all contact debts & borrowed galons
      const currentKontak = this.getKontak();
      const cleanKontak = currentKontak.map(k => ({ ...k, hutang_saat_ini: 0, galon_dipinjam: 0 }));
      this.persist('depo_kontak', cleanKontak);

      // Clear borrowed galons
      const p = this.getPengaturan();
      p.galon_pinjaman_pelanggan = [];
      this.savePengaturan(p);

      window.dispatchEvent(new Event('depo_pesanan_updated'));
      window.dispatchEvent(new Event('depo_setoran_kurir_updated'));
      window.dispatchEvent(new Event('depo_setoran_owner_updated'));
      window.dispatchEvent(new Event('depo_notifikasi_updated'));
      window.dispatchEvent(new Event('depo_pengeluaran_updated'));
      window.dispatchEvent(new Event('depo_hutang_toko_updated'));
      window.dispatchEvent(new Event('depo_shift_updated'));
      window.dispatchEvent(new Event('depo_kontak_updated'));
      window.dispatchEvent(new Event('depo_pengaturan_updated'));
    }

    if (options.kontak) {
      const cleanKontak = INITIAL_KONTAK.map(k => ({ ...k, hutang_saat_ini: 0, galon_dipinjam: 0 }));
      this.persist('depo_kontak', cleanKontak);

      const p = this.getPengaturan();
      p.galon_pinjaman_pelanggan = [];
      this.savePengaturan(p);

      window.dispatchEvent(new Event('depo_kontak_updated'));
      window.dispatchEvent(new Event('depo_pengaturan_updated'));
    }

    if (options.produk) {
      this.persist('depo_produk', INITIAL_PRODUK);
      window.dispatchEvent(new Event('depo_produk_updated'));
    }

    if (options.zona) {
      this.persist('depo_zona', INITIAL_ZONA);
      window.dispatchEvent(new Event('depo_zona_updated'));
    }

    if (options.servis || options.karyawan) {
      const p = this.getPengaturan();
      if (options.servis) {
        p.stok_air_baku_saat_ini = 5000;
        p.meteran_air_awal_liter = 0;
        this.persist('depo_shift', []); this.persist('depo_foto_meter', []);
        window.dispatchEvent(new Event('depo_shift_updated'));
        if (p.komponen_servis_list) {
          p.komponen_servis_list = p.komponen_servis_list.map(c => ({ ...c, liter_terakhir_ganti: 0 }));
        }
      }
      if (options.karyawan) {
        p.karyawan_list = [];
      }
      this.savePengaturan(p);
    }
  }
}
