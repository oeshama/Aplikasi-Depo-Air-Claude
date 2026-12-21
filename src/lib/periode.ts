import { rentangMingguDari, kunciTanggal } from './laporan';
import { PeriodeTarget } from './target';

// Satu-satunya aturan rentang tanggal untuk Dashboard. Penjualan, pengeluaran, setoran, shift, grafik,
// dan pembanding semuanya memakai rentang dari sini supaya tidak ada angka yang beda rentang.
// Minggu dihitung Senin sampai Minggu, sama dengan Rekap Penjualan dan Laporan PDF.

export type PeriodeFilter = 'harian' | 'mingguan' | 'bulanan' | 'tahunan' | 'semua' | 'kustom';

export const PILIHAN_PERIODE: { id: PeriodeFilter; label: string }[] = [
  { id: 'harian', label: 'Hari ini' },
  { id: 'mingguan', label: 'Minggu ini' },
  { id: 'bulanan', label: 'Bulan ini' },
  { id: 'tahunan', label: 'Tahun ini' },
  { id: 'semua', label: 'Semua' },
  { id: 'kustom', label: 'Pilih tanggal' },
];

export interface Rentang { mulai: Date; akhir: Date } // akhir = 23:59:59.999 hari terakhir

const BULAN_PENDEK = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
const HARI_PENDEK = ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'];

const awalHari = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
const akhirHari = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate(), 23, 59, 59, 999);
const geserHari = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);

function dariKunci(teks: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(teks || '');
  if (!m || Number(m[1]) < 2000) return null; // tahun yang belum selesai diketik
  return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
}

export function jumlahHari(r: Rentang): number {
  return Math.round((awalHari(r.akhir).getTime() - awalHari(r.mulai).getTime()) / 86400000) + 1;
}

// Rentang periode yang dipilih; null berarti semua waktu.
// Tanggal kustom yang terbalik ditukar; bila hanya satu yang diisi, dipakai sebagai satu hari itu saja.
export function rentangPeriode(periode: PeriodeFilter, dari = '', sampai = '', sekarang: Date = new Date()): Rentang | null {
  if (periode === 'semua') return null;
  if (periode === 'mingguan') { const r = rentangMingguDari(sekarang); return { mulai: r.mulai, akhir: r.akhir }; }
  if (periode === 'bulanan') return { mulai: new Date(sekarang.getFullYear(), sekarang.getMonth(), 1), akhir: akhirHari(new Date(sekarang.getFullYear(), sekarang.getMonth() + 1, 0)) };
  if (periode === 'tahunan') return { mulai: new Date(sekarang.getFullYear(), 0, 1), akhir: akhirHari(new Date(sekarang.getFullYear(), 11, 31)) };
  if (periode === 'kustom') {
    const a = dariKunci(dari), b = dariKunci(sampai);
    const x = a || b || sekarang, y = b || a || sekarang;
    return x.getTime() <= y.getTime() ? { mulai: awalHari(x), akhir: akhirHari(y) } : { mulai: awalHari(y), akhir: akhirHari(x) };
  }
  return { mulai: awalHari(sekarang), akhir: akhirHari(sekarang) };
}

export function dalamRentang(iso: string | undefined | null, r: Rentang | null): boolean {
  if (!iso) return false;
  if (!r) return true;
  const t = new Date(iso).getTime();
  return t >= r.mulai.getTime() && t <= r.akhir.getTime();
}

function teksRentang(r: Rentang): string {
  const a = r.mulai, b = r.akhir;
  const tgl = (d: Date, tahun: boolean) => `${d.getDate()} ${BULAN_PENDEK[d.getMonth()]}${tahun ? ` ${d.getFullYear()}` : ''}`;
  if (kunciTanggal(a) === kunciTanggal(b)) return tgl(a, true);
  if (a.getFullYear() !== b.getFullYear()) return `${tgl(a, true)} - ${tgl(b, true)}`;
  if (a.getMonth() !== b.getMonth()) return `${tgl(a, false)} - ${tgl(b, true)}`;
  return `${a.getDate()} - ${tgl(b, true)}`;
}

// Nama periode untuk judul, mis. "hari ini", "minggu ini", "1 - 7 Des 2026"
export function labelPeriode(periode: PeriodeFilter, r: Rentang | null): string {
  switch (periode) {
    case 'harian': return 'hari ini';
    case 'mingguan': return 'minggu ini';
    case 'bulanan': return 'bulan ini';
    case 'tahunan': return 'tahun ini';
    case 'semua': return 'seluruh waktu';
    default: return r ? teksRentang(r) : 'tanggal pilihan';
  }
}

// Tanggal yang dicakup, untuk keterangan kecil di bawah judul
export function teksTanggalPeriode(r: Rentang | null): string {
  if (!r) return 'Semua catatan sejak awal';
  if (jumlahHari(r) === 1) return r.mulai.toLocaleDateString('id-ID', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  return teksRentang(r);
}

// Periode sebelumnya untuk perbandingan. Bila periode ini masih berjalan, periode sebelumnya hanya dihitung
// sampai titik yang sama (mis. kemarin sampai jam ini), supaya pagi hari tidak selalu terlihat turun.
export function rentangPembanding(periode: PeriodeFilter, r: Rentang | null, sekarang: Date = new Date()): (Rentang & { label: string }) | null {
  if (!r || sekarang.getTime() < r.mulai.getTime()) return null;
  let mulai: Date, batas: Date, label: string;
  if (periode === 'bulanan') {
    mulai = new Date(r.mulai.getFullYear(), r.mulai.getMonth() - 1, 1); label = 'bulan lalu';
    batas = akhirHari(geserHari(r.mulai, -1));
  } else if (periode === 'tahunan') {
    mulai = new Date(r.mulai.getFullYear() - 1, 0, 1); label = 'tahun lalu';
    batas = akhirHari(geserHari(r.mulai, -1));
  } else {
    const n = jumlahHari(r);
    mulai = geserHari(r.mulai, -n);
    batas = akhirHari(geserHari(r.mulai, -1));
    label = periode === 'harian' ? 'kemarin' : periode === 'mingguan' ? 'minggu lalu' : n === 1 ? 'sehari sebelumnya' : `${n} hari sebelumnya`;
  }
  if (sekarang.getTime() > r.akhir.getTime()) return { mulai, akhir: batas, label };
  const titik = new Date(mulai.getTime() + (sekarang.getTime() - r.mulai.getTime()));
  return { mulai, akhir: titik.getTime() < batas.getTime() ? titik : batas, label: `${label} di waktu yang sama` };
}

// Target memakai target harian/mingguan/bulanan/tahunan. Untuk tanggal pilihan: target harian dikali jumlah hari.
export function dasarTarget(periode: PeriodeFilter, r: Rentang | null): { periode: PeriodeTarget; kali: number } | null {
  if (periode === 'semua') return null;
  if (periode === 'kustom') return r ? { periode: 'harian', kali: jumlahHari(r) } : null;
  return { periode, kali: 1 };
}

// ---------------------------------------------------------------------
// Grafik omzet

export interface BatangOmzet { kunci: string; label: string; judul: string; omzet: number; transaksi: number }

// Hari ini: 7 hari terakhir. Periode sampai 31 hari: per hari. Lebih panjang: per bulan (12 bulan terakhir dari rentang itu).
export function deretOmzet(penjualan: { created_at: string; total_akhir?: number }[], periode: PeriodeFilter, r: Rentang | null, sekarang: Date = new Date()): { judul: string; batang: BatangOmzet[] } {
  const batang: BatangOmzet[] = [];
  const peta = new Map<string, BatangOmzet>();
  const tambah = (b: BatangOmzet) => { batang.push(b); peta.set(b.kunci, b); };
  const satuHari = r !== null && jumlahHari(r) === 1;
  const perHari = r !== null && jumlahHari(r) <= 31;
  let judul: string;

  if (perHari && r) {
    const n = satuHari ? 7 : jumlahHari(r);
    const mulai = satuHari ? geserHari(r.mulai, -6) : r.mulai;
    for (let i = 0; i < n; i++) {
      const d = geserHari(mulai, i);
      tambah({
        kunci: kunciTanggal(d), omzet: 0, transaksi: 0,
        label: n <= 7 ? HARI_PENDEK[d.getDay()] : String(d.getDate()),
        judul: d.toLocaleDateString('id-ID', { weekday: 'long', day: 'numeric', month: 'long' }),
      });
    }
    judul = periode === 'harian' ? 'Omzet 7 hari terakhir' : satuHari ? `Omzet 7 hari sampai ${labelPeriode('kustom', r)}` : `Omzet per hari, ${labelPeriode(periode, r)}`;
  } else {
    const akhir = r ? r.akhir : sekarang;
    const awal = r ? r.mulai : new Date(sekarang.getFullYear(), sekarang.getMonth() - 11, 1);
    const jumlahBulan = (akhir.getFullYear() - awal.getFullYear()) * 12 + akhir.getMonth() - awal.getMonth() + 1;
    const n = Math.min(12, jumlahBulan);
    for (let i = n - 1; i >= 0; i--) {
      const d = new Date(akhir.getFullYear(), akhir.getMonth() - i, 1);
      tambah({
        kunci: kunciTanggal(d).slice(0, 7), omzet: 0, transaksi: 0,
        label: BULAN_PENDEK[d.getMonth()],
        judul: d.toLocaleDateString('id-ID', { month: 'long', year: 'numeric' }),
      });
    }
    judul = !r || jumlahBulan > 12 ? 'Omzet per bulan, 12 bulan terakhir' : `Omzet per bulan, ${labelPeriode(periode, r)}`;
  }

  const batas = r && !satuHari ? r : null; // batang bulan pertama/terakhir hanya menghitung tanggal yang dipilih
  penjualan.forEach(p => {
    if (!p.created_at || (batas && !dalamRentang(p.created_at, batas))) return;
    const k = kunciTanggal(new Date(p.created_at));
    const b = peta.get(perHari ? k : k.slice(0, 7));
    if (b) { b.omzet += p.total_akhir || 0; b.transaksi += 1; }
  });
  return { judul, batang };
}

// ---------------------------------------------------------------------
// Grafik penjualan dan uang keluar (bagian "Kas dan pengeluaran"). Pembagian waktunya sama dengan grafik omzet.

export interface BatangMasukKeluar { kunci: string; label: string; judul: string; masuk: number; keluar: number }

export function deretMasukKeluar(
  penjualan: { created_at: string; total_akhir?: number }[],
  keluar: { tanggal: string; nominal?: number }[],
  periode: PeriodeFilter, r: Rentang | null, sekarang: Date = new Date()
): { judul: string; batang: BatangMasukKeluar[] } {
  const o = deretOmzet(penjualan, periode, r, sekarang);
  const batang: BatangMasukKeluar[] = o.batang.map(b => ({ kunci: b.kunci, label: b.label, judul: b.judul, masuk: b.omzet, keluar: 0 }));
  const peta = new Map(batang.map(b => [b.kunci, b]));
  const perHari = batang.length > 0 && batang[0].kunci.length === 10;
  const batas = r && jumlahHari(r) > 1 ? r : null;
  keluar.forEach(p => {
    if (!p.tanggal || (batas && !dalamRentang(p.tanggal, batas))) return;
    const k = kunciTanggal(new Date(p.tanggal));
    const b = peta.get(perHari ? k : k.slice(0, 7));
    if (b) b.keluar += p.nominal || 0;
  });
  return { judul: o.judul.replace(/^Omzet/, 'Penjualan dan uang keluar'), batang };
}
