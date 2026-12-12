import { AppStore } from './store';
import { buatXlsxBanyak, KolomEkspor, Sel } from './eksporXlsx';
import { bacaXlsx } from './bacaXlsx';
import { koordinatValid } from './geo';
import { normalisasiHp } from './telepon';
import { Kontak, Produk, ZoneOngkir, JenisWadah } from './types';

// ===== Backup pilihan (JSON) =====

export interface GrupBackup { id: string; nama: string; ket: string; kunci: string[]; berat?: boolean }

export const GRUP_BACKUP: GrupBackup[] = [
  { id: 'pelanggan', nama: 'Pelanggan dan reseller', ket: 'Nama, HP, alamat, peta, hutang, harga khusus, tautan pesan pribadi', kunci: ['depo_kontak', 'depo_tautan'] },
  { id: 'produk', nama: 'Produk, harga, dan wadah', ket: 'Daftar produk, harga, jenis wadah, stok produk', kunci: ['depo_produk'] },
  { id: 'zona', nama: 'Zona ongkir', ket: 'Zona dan tarif per galon', kunci: ['depo_zona'] },
  { id: 'pengaturan', nama: 'Pengaturan toko dan karyawan', ket: 'Nama depo, target, printer, gaji karyawan, stok air baku, servis mesin (tanpa password)', kunci: ['depo_pengaturan'] },
  { id: 'penjualan', nama: 'Riwayat penjualan', ket: 'Semua nota dan pesanan online yang masuk', kunci: ['depo_pesanan', 'depo_pesanan_masuk'] },
  { id: 'pengeluaran', nama: 'Pengeluaran dan hutang toko', ket: 'Pengeluaran kasir/owner, hutang toko, permintaan pengeluaran', kunci: ['depo_pengeluaran', 'depo_hutang_toko', 'depo_permintaan_pengeluaran'] },
  { id: 'shift', nama: 'Shift kasir', ket: 'Buka dan tutup shift, selisih kas', kunci: ['depo_shift'] },
  { id: 'setoran', nama: 'Setoran kurir dan setoran ke owner', ket: 'Uang yang diserahkan kurir dan kasir', kunci: ['depo_setoran_kurir', 'depo_setoran_owner'] },
  { id: 'keuangan', nama: 'Keuangan owner', ket: 'Rekening, mutasi kas besar, uang pegangan kasir', kunci: ['depo_rekening', 'depo_mutasi_keuangan', 'depo_uang_pegangan'] },
  { id: 'foto', nama: 'Foto meteran', ket: 'Foto meteran yang masih tersimpan di HP ini (foto yang sudah di server tidak ikut)', kunci: ['depo_foto_meter'], berat: true },
];

function bacaKunci(key: string): unknown | undefined {
  if (typeof window === 'undefined') return undefined;
  const raw = localStorage.getItem(key);
  if (raw === null) return undefined;
  try { return JSON.parse(raw); } catch { return undefined; }
}

function hitung(v: unknown): number {
  return Array.isArray(v) ? v.length : v && typeof v === 'object' ? 1 : 0;
}

export function jumlahGrup(g: GrupBackup): number {
  return g.kunci.reduce((a, k) => a + hitung(bacaKunci(k)), 0);
}

function tanpaPassword(key: string, v: unknown): unknown {
  if (key !== 'depo_pengaturan' || !v || typeof v !== 'object') return v;
  return AppStore.tanpaPasswordLama(v as ReturnType<typeof AppStore.getPengaturan>);
}

export function buatBackup(idGrup: string[]): { teks: string; nama: string; jumlahGrup: number } {
  const data: Record<string, unknown> = {};
  const grupDipilih = GRUP_BACKUP.filter(g => idGrup.includes(g.id));
  grupDipilih.forEach(g => g.kunci.forEach(k => {
    const v = bacaKunci(k);
    if (v !== undefined) data[k] = tanpaPassword(k, v);
  }));
  const isi = {
    aplikasi: 'Depo Air',
    jenis: 'backup-depo',
    versi: 2,
    dibuat: new Date().toISOString(),
    grup: grupDipilih.map(g => g.id),
    data,
  };
  return { teks: JSON.stringify(isi), nama: `backup-depo-${AppStore.tanggalHariIni()}.json`, jumlahGrup: grupDipilih.length };
}

export interface IsiBackup { grupAda: { grup: GrupBackup; jumlah: number }[]; data: Record<string, unknown>; dibuat?: string }

export function bacaBackup(teks: string): IsiBackup {
  let j: any;
  try { j = JSON.parse(teks); } catch { throw new Error('Berkas ini bukan backup yang benar (isinya tidak terbaca).'); }
  if (!j || j.aplikasi !== 'Depo Air') throw new Error('Berkas ini bukan backup dari aplikasi Depo Air.');
  let data: Record<string, unknown> = {};
  if (j.jenis === 'backup-depo' && j.data && typeof j.data === 'object') {
    data = j.data;
  } else if (j.jenis === 'backup-pelanggan' && Array.isArray(j.kontak)) {
    data = { depo_kontak: j.kontak }; // backup pelanggan lama
  } else {
    throw new Error('Jenis backup tidak dikenal.');
  }
  const grupAda = GRUP_BACKUP
    .map(g => ({ grup: g, jumlah: g.kunci.reduce((a, k) => a + (k in data ? hitung(data[k]) : 0), 0), ada: g.kunci.some(k => k in data) }))
    .filter(x => x.ada)
    .map(x => ({ grup: x.grup, jumlah: x.jumlah }));
  if (grupAda.length === 0) throw new Error('Berkas backup ini kosong.');
  return { grupAda, data, dibuat: j.dibuat };
}

export function pulihkanBackup(isi: IsiBackup, idGrup: string[]): number {
  let n = 0;
  GRUP_BACKUP.filter(g => idGrup.includes(g.id)).forEach(g => g.kunci.forEach(k => {
    if (k in isi.data) { AppStore.pulihkanKunci(k, isi.data[k]); n += 1; }
  }));
  return n;
}

// ===== Template dan impor Excel =====

const KOL_PELANGGAN: KolomEkspor[] = [
  { judul: 'Nama', lebar: 28 },
  { judul: 'Tipe', lebar: 11 },
  { judul: 'No HP / WA', lebar: 16, gaya: 'teks' },
  { judul: 'Alamat', lebar: 40 },
  { judul: 'Zona ongkir', lebar: 22 },
  { judul: 'Latitude', lebar: 13, gaya: 'koordinat' },
  { judul: 'Longitude', lebar: 13, gaya: 'koordinat' },
  { judul: 'Status', lebar: 10 },
  { judul: 'Limit hutang (Rp)', lebar: 16, gaya: 'angka' },
  { judul: 'Hutang saat ini (Rp)', lebar: 18, gaya: 'angka' },
  { judul: 'Galon dipinjam', lebar: 14, gaya: 'angka' },
  { judul: 'Harga khusus', lebar: 34 },
];
const KOL_PRODUK: KolomEkspor[] = [
  { judul: 'Nama produk', lebar: 28 },
  { judul: 'Jenis wadah', lebar: 13 },
  { judul: 'Volume (liter)', lebar: 14, gaya: 'angka' },
  { judul: 'Satuan jual', lebar: 12 },
  { judul: 'Harga di tempat (Rp)', lebar: 18, gaya: 'angka' },
  { judul: 'Harga antar (Rp)', lebar: 16, gaya: 'angka' },
  { judul: 'Stok', lebar: 9, gaya: 'angka' },
  { judul: 'Stok minimum', lebar: 13, gaya: 'angka' },
  { judul: 'Galon', lebar: 9 },
  { judul: 'Bisa tukar galon', lebar: 16 },
  { judul: 'Kena ongkir', lebar: 12 },
  { judul: 'Poin loyalitas', lebar: 14 },
  { judul: 'Status', lebar: 10 },
];
const KOL_ZONA: KolomEkspor[] = [
  { judul: 'Nama zona', lebar: 26 },
  { judul: 'Keterangan', lebar: 36 },
  { judul: 'Tarif per galon (Rp)', lebar: 20, gaya: 'angka' },
  { judul: 'Jarak maksimum (km)', lebar: 20, gaya: 'angka' },
  { judul: 'Urutan', lebar: 9, gaya: 'angka' },
  { judul: 'Status', lebar: 10 },
];

const PETUNJUK = [
  'TEMPLATE IMPOR DEPO AIR',
  'Isi lembar Pelanggan, Produk, dan Zona Ongkir. Baris yang namanya diawali "(contoh)" dilewati. Lembar yang kosong tidak diimpor.',
  'Lalu di aplikasi: Pengaturan, tab Data, Backup dan impor, pilih "Impor dari Excel", pilih berkas ini, periksa ringkasannya, tekan Terapkan.',
  'Impor hanya MENAMBAH data baru atau MEMPERBARUI data yang namanya sama. Tidak ada data yang dihapus.',
  '',
  'LEMBAR PELANGGAN',
  'Nama wajib diisi. Tipe: Pelanggan atau Reseller. Pelanggan yang sudah ada dikenali dari nomor HP, atau dari nama kalau HP kosong.',
  'Zona ongkir harus sama dengan nama zona di lembar Zona Ongkir (atau zona yang sudah ada di aplikasi). Latitude dan Longitude boleh kosong.',
  'Status: Aktif atau Nonaktif. Hutang saat ini dan Galon dipinjam dipakai untuk memindahkan saldo awal dari catatan lama.',
  'Harga khusus: tulis seperti  Galon 19L: 5000; Botol 600ml: 2500  (nama produk harus sama dengan di lembar Produk atau aplikasi).',
  '',
  'LEMBAR PRODUK',
  'Nama produk, Volume, dan Harga di tempat wajib diisi. Jenis wadah: galon, botol, atau jerigen. Kolom Ya/Tidak: Galon, Bisa tukar galon, Kena ongkir, Poin loyalitas.',
  'Produk yang sudah ada (nama sama) harganya diperbarui. Kolom yang dikosongkan tidak mengubah isi lama.',
  '',
  'LEMBAR ZONA ONGKIR',
  'Nama zona dan Tarif per galon wajib diisi. Jarak maksimum (km) boleh kosong. Urutan menentukan susunan daftar.',
  '',
  'KARYAWAN dan akun login dibuat dari Pengaturan, bukan dari Excel, supaya password tersimpan dengan aman.',
];

export function buatTemplateXlsx(): Uint8Array {
  const petunjuk: Sel[][] = PETUNJUK.map(t => [t]);
  return buatXlsxBanyak([
    { nama: 'Petunjuk', kolom: [{ judul: 'Petunjuk pengisian', lebar: 140 }], baris: petunjuk },
    { nama: 'Pelanggan', kolom: KOL_PELANGGAN, baris: [['(contoh) Bu Ani', 'Pelanggan', '081234567890', 'Jl. Melati No. 5', 'Zona 1', null, null, 'Aktif', 100000, 0, 0, 'Galon 19L: 5000']] },
    { nama: 'Produk', kolom: KOL_PRODUK, baris: [['(contoh) Galon 19L isi ulang', 'galon', 19, 'Galon', 6000, 7000, null, null, 'Ya', 'Ya', 'Ya', 'Ya', 'Aktif']] },
    { nama: 'Zona Ongkir', kolom: KOL_ZONA, baris: [['(contoh) Zona 1', 'Radius 0-3 km', 1000, 3, 1, 'Aktif']] },
  ]);
}

const norm = (t: string) => (t || '').trim().toLowerCase().replace(/\s+/g, ' ');

function angka(t: string): number | undefined {
  const s = (t || '').trim();
  if (!s) return undefined;
  if (/^-?\d+(\.\d+)?$/.test(s)) return parseFloat(s);
  if (/^-?\d+,\d+$/.test(s)) return parseFloat(s.replace(',', '.'));
  const d = s.replace(/[^\d-]/g, '');
  return d && d !== '-' ? parseInt(d, 10) : undefined;
}

function yaTidak(t: string): boolean | undefined {
  const s = norm(t);
  if (!s) return undefined;
  if (['ya', 'y', 'yes', 'true', '1', 'aktif', 'ada'].includes(s)) return true;
  if (['tidak', 't', 'no', 'false', '0', 'nonaktif', 'tdk'].includes(s)) return false;
  return undefined;
}

function cariLembar(buku: Record<string, string[][]>, ...nama: string[]): string[][] | undefined {
  const k = Object.keys(buku).find(n => nama.includes(norm(n)));
  return k ? buku[k] : undefined;
}

function petaKolom(baris: string[][]): { idx: Map<string, number>; data: string[][] } {
  const kepala = baris.findIndex(b => b && b.some(x => x && x.trim()));
  const idx = new Map<string, number>();
  if (kepala < 0) return { idx, data: [] };
  baris[kepala].forEach((h, i) => { if (h && h.trim()) idx.set(norm(h), i); });
  return { idx, data: baris.slice(kepala + 1) };
}

const ambil = (idx: Map<string, number>, b: string[], ...nama: string[]): string => {
  for (const n of nama) { const i = idx.get(n); if (i !== undefined && b[i] !== undefined) return String(b[i]).trim(); }
  return '';
};
const barisKosong = (b: string[]) => !b || b.every(x => !x || !String(x).trim());
const contoh = (nama: string) => norm(nama).startsWith('(contoh');

export interface RingkasanImpor {
  pelanggan: { baru: number; diperbarui: number };
  produk: { baru: number; diperbarui: number };
  zona: { baru: number; diperbarui: number };
  peringatan: string[];
  lembarDitemukan: string[];
}

export function siapkanImporExcel(data: Uint8Array): { ringkasan: RingkasanImpor; terapkan: () => void } {
  let buku: Record<string, string[][]>;
  try { buku = bacaXlsx(data); } catch { throw new Error('Berkas Excel tidak bisa dibaca. Pastikan berkas berformat .xlsx (bukan .xls atau .csv).'); }
  const peringatan: string[] = [];
  const lembarDitemukan: string[] = [];

  // --- Zona ---
  const zonaList: ZoneOngkir[] = AppStore.getZona().map(z => ({ ...z }));
  const rz = { baru: 0, diperbarui: 0 };
  const lz = cariLembar(buku, 'zona ongkir', 'zona');
  if (lz) {
    const { idx, data: rows } = petaKolom(lz);
    if (rows.some(b => !barisKosong(b))) lembarDitemukan.push('Zona Ongkir');
    rows.forEach((b, i) => {
      if (barisKosong(b)) return;
      const nama = ambil(idx, b, 'nama zona', 'nama');
      if (!nama || contoh(nama)) return;
      const tarif = angka(ambil(idx, b, 'tarif per galon (rp)', 'tarif per galon', 'tarif'));
      const ada = zonaList.find(z => norm(z.nama_zona) === norm(nama));
      if (tarif === undefined && !ada) { peringatan.push(`Zona "${nama}" dilewati: tarif per galon belum diisi.`); return; }
      const jarakTeks = ambil(idx, b, 'jarak maksimum (km)', 'jarak maks (km)', 'jarak');
      const jarak = angka(jarakTeks);
      const status = yaTidak(ambil(idx, b, 'status'));
      const urutan = angka(ambil(idx, b, 'urutan'));
      const ket = ambil(idx, b, 'keterangan');
      if (ada) {
        if (tarif !== undefined) ada.tarif_per_galon = tarif;
        if (ket) ada.keterangan = ket;
        if (jarak !== undefined) ada.jarak_maks_km = jarak;
        if (status !== undefined) ada.aktif = status;
        if (urutan !== undefined) ada.urutan = urutan;
        rz.diperbarui += 1;
      } else {
        zonaList.push({
          id: `zona-${Date.now()}-${i}`, nama_zona: nama, keterangan: ket, tarif_per_galon: tarif || 0,
          aktif: status !== false, urutan: urutan ?? zonaList.length + 1, ...(jarak !== undefined ? { jarak_maks_km: jarak } : {}),
        });
        rz.baru += 1;
      }
    });
  }

  // --- Produk ---
  const produkList: Produk[] = AppStore.getProduk().map(p => ({ ...p }));
  const rp = { baru: 0, diperbarui: 0 };
  const lp = cariLembar(buku, 'produk');
  if (lp) {
    const { idx, data: rows } = petaKolom(lp);
    if (rows.some(b => !barisKosong(b))) lembarDitemukan.push('Produk');
    rows.forEach((b, i) => {
      if (barisKosong(b)) return;
      const nama = ambil(idx, b, 'nama produk', 'nama');
      if (!nama || contoh(nama)) return;
      const ada = produkList.find(p => norm(p.nama_produk) === norm(nama));
      const jenisTeks = norm(ambil(idx, b, 'jenis wadah'));
      const jenis = (['botol', 'jerigen', 'galon'] as JenisWadah[]).find(j => j === jenisTeks);
      if (jenisTeks && !jenis) peringatan.push(`Produk "${nama}": jenis wadah "${jenisTeks}" tidak dikenal (pilih galon, botol, atau jerigen).`);
      const volume = angka(ambil(idx, b, 'volume (liter)', 'volume'));
      const harga = angka(ambil(idx, b, 'harga di tempat (rp)', 'harga di tempat', 'harga'));
      const hargaAntar = angka(ambil(idx, b, 'harga antar (rp)', 'harga antar'));
      const stok = angka(ambil(idx, b, 'stok'));
      const stokMin = angka(ambil(idx, b, 'stok minimum'));
      const galon = yaTidak(ambil(idx, b, 'galon'));
      const tukar = yaTidak(ambil(idx, b, 'bisa tukar galon', 'tukar galon'));
      const ongkir = yaTidak(ambil(idx, b, 'kena ongkir'));
      const poin = yaTidak(ambil(idx, b, 'poin loyalitas'));
      const status = yaTidak(ambil(idx, b, 'status'));
      const satuan = ambil(idx, b, 'satuan jual');
      if (ada) {
        if (jenis) ada.jenis_wadah = jenis;
        if (volume !== undefined) ada.volume_liter = volume;
        if (satuan) ada.satuan_jual = satuan;
        if (harga !== undefined) ada.harga_tempat = harga;
        if (hargaAntar !== undefined) ada.harga_antar = hargaAntar;
        if (stok !== undefined) ada.stok_saat_ini = stok;
        if (stokMin !== undefined) ada.stok_minimum = stokMin;
        if (galon !== undefined) ada.adalah_galon = galon;
        if (tukar !== undefined) ada.ada_tukar_galon = tukar;
        if (ongkir !== undefined) ada.kena_ongkir = ongkir;
        if (poin !== undefined) ada.dihitung_poin_loyalitas = poin;
        if (status !== undefined) ada.aktif = status;
        rp.diperbarui += 1;
      } else {
        if (harga === undefined || volume === undefined) { peringatan.push(`Produk "${nama}" dilewati: volume atau harga di tempat belum diisi.`); return; }
        const wadah: JenisWadah = jenis || 'galon';
        const isGalon = galon ?? wadah === 'galon';
        produkList.push({
          id: `prod-${Date.now()}-${i}`, nama_produk: nama, jenis_wadah: wadah, volume_liter: volume,
          satuan_jual: satuan || (wadah === 'galon' ? 'Galon' : wadah === 'botol' ? 'Botol' : 'Jerigen'),
          harga_tempat: harga, harga_antar: hargaAntar ?? harga, stok_saat_ini: stok, stok_minimum: stokMin,
          dihitung_poin_loyalitas: poin ?? isGalon, adalah_galon: isGalon, ada_tukar_galon: tukar ?? isGalon,
          kena_ongkir: ongkir ?? true, aktif: status !== false,
        });
        rp.baru += 1;
      }
    });
  }

  // --- Pelanggan ---
  const kontakList: Kontak[] = AppStore.getKontak().map(k => ({ ...k }));
  const rk = { baru: 0, diperbarui: 0 };
  const lk = cariLembar(buku, 'pelanggan');
  if (lk) {
    const { idx, data: rows } = petaKolom(lk);
    if (rows.some(b => !barisKosong(b))) lembarDitemukan.push('Pelanggan');
    rows.forEach((b, i) => {
      if (barisKosong(b)) return;
      const nama = ambil(idx, b, 'nama');
      if (!nama || contoh(nama)) return;
      const hpMentah = ambil(idx, b, 'no hp / wa', 'no hp', 'no wa', 'hp');
      const hp = hpMentah ? (normalisasiHp(hpMentah) || '') : '';
      if (hpMentah && !hp) peringatan.push(`Pelanggan "${nama}": nomor HP "${hpMentah}" tidak dikenali, nomor tidak diisi.`);
      const ada = kontakList.find(k => k.id !== 'kt-1' && ((hp && k.no_hp && normalisasiHp(k.no_hp) === hp) || (!hp && norm(k.nama) === norm(nama))));
      const tipeTeks = norm(ambil(idx, b, 'tipe'));
      const tipe = tipeTeks === 'reseller' ? 'reseller' : tipeTeks === 'pelanggan' ? 'pelanggan' : undefined;
      const alamat = ambil(idx, b, 'alamat');
      const zonaNama = ambil(idx, b, 'zona ongkir', 'zona');
      let zonaId: string | undefined;
      if (zonaNama) {
        zonaId = zonaList.find(z => norm(z.nama_zona) === norm(zonaNama))?.id;
        if (!zonaId) peringatan.push(`Pelanggan "${nama}": zona "${zonaNama}" tidak ditemukan, zona tidak diisi.`);
      }
      const lat = angka(ambil(idx, b, 'latitude'));
      const lng = angka(ambil(idx, b, 'longitude'));
      const punyaKoordinat = lat !== undefined && lng !== undefined && koordinatValid(lat, lng);
      const status = yaTidak(ambil(idx, b, 'status'));
      const limit = angka(ambil(idx, b, 'limit hutang (rp)', 'limit hutang'));
      const hutang = angka(ambil(idx, b, 'hutang saat ini (rp)', 'hutang saat ini', 'hutang'));
      const galon = angka(ambil(idx, b, 'galon dipinjam'));
      const khususTeks = ambil(idx, b, 'harga khusus');
      let khusus: Record<string, number> | undefined;
      if (khususTeks) {
        khusus = {};
        khususTeks.split(';').forEach(bagian => {
          const p = bagian.lastIndexOf(':');
          if (p < 0) return;
          const namaP = bagian.slice(0, p).trim();
          const hargaP = angka(bagian.slice(p + 1));
          const prod = produkList.find(x => norm(x.nama_produk) === norm(namaP));
          if (prod && hargaP !== undefined) (khusus as Record<string, number>)[prod.id] = hargaP;
          else if (namaP) peringatan.push(`Pelanggan "${nama}": harga khusus "${namaP}" dilewati (produk tidak ditemukan atau harga kosong).`);
        });
        if (Object.keys(khusus).length === 0) khusus = undefined;
      }
      if (ada) {
        ada.nama = nama;
        if (hp) ada.no_hp = hp;
        if (tipe) ada.tipe = tipe;
        if (alamat) ada.alamat = alamat;
        if (zonaId) ada.zona_id = zonaId;
        if (punyaKoordinat) { ada.lat = lat; ada.lng = lng; }
        if (status !== undefined) ada.aktif = status;
        if (limit !== undefined) ada.limit_hutang = limit;
        if (hutang !== undefined) ada.hutang_saat_ini = hutang;
        if (galon !== undefined) ada.galon_dipinjam = galon;
        if (khusus) ada.harga_khusus = { ...(ada.harga_khusus || {}), ...khusus };
        rk.diperbarui += 1;
      } else {
        kontakList.push({
          id: `kt-${Date.now()}-${i}`, nama, tipe: tipe || 'pelanggan', no_hp: hp, alamat,
          ...(zonaId ? { zona_id: zonaId } : {}),
          ...(punyaKoordinat ? { lat, lng } : {}),
          aktif: status !== false, limit_hutang: limit ?? 0, hutang_saat_ini: hutang ?? 0, galon_dipinjam: galon ?? 0,
          ...(khusus ? { harga_khusus: khusus } : {}),
        });
        rk.baru += 1;
      }
    });
  }

  if (lembarDitemukan.length === 0) {
    throw new Error('Tidak ada data yang bisa diimpor. Pastikan lembar bernama Pelanggan, Produk, atau Zona Ongkir ada isinya (gunakan template dari aplikasi).');
  }

  return {
    ringkasan: { pelanggan: rk, produk: rp, zona: rz, peringatan, lembarDitemukan },
    terapkan: () => {
      // Urutan: zona dan produk dulu supaya rujukannya sudah ada saat pelanggan disimpan
      if (rz.baru + rz.diperbarui > 0) AppStore.saveZona(zonaList);
      if (rp.baru + rp.diperbarui > 0) AppStore.saveProduk(produkList);
      if (rk.baru + rk.diperbarui > 0) AppStore.saveKontak(kontakList);
    },
  };
}
