import { KomponenServis, Pesanan, ShiftKasir } from './types';
import { adalahPenjualan, literPesanan, penjualanTerealisasi } from './labaRugi';

// Hitungan untuk tab "Mesin dan servis". Dipakai juga oleh "Perlu tindakan" di Ringkasan,
// supaya peringatan dan isi tab selalu memakai angka yang sama.

type ProdukVolume = { id: string; volume_liter?: number };
const HARI = 86400000;

// Semua air yang pernah terjual dan sudah diterima pelanggan
export const literTerjualSemua = (pesanan: Pesanan[], produk: ProdukVolume[]): number =>
  (pesanan || []).filter(penjualanTerealisasi).reduce((a, p) => a + literPesanan(p, produk), 0);

// Rata-rata air terjual per hari dari 14 hari terakhir (depo yang baru buka dihitung sejak penjualan pertamanya)
export function literPerHari(pesanan: Pesanan[], produk: ProdukVolume[], sekarang = Date.now()): number {
  const jual = (pesanan || []).filter(p => penjualanTerealisasi(p) && p.created_at);
  if (jual.length === 0) return 0;
  const waktu = (p: Pesanan) => new Date(p.created_at).getTime();
  const pertama = jual.reduce((a, p) => Math.min(a, waktu(p)), sekarang);
  const mulai = Math.max(pertama, sekarang - 14 * HARI);
  const liter = jual.filter(p => waktu(p) >= mulai).reduce((a, p) => a + literPesanan(p, produk), 0);
  return liter / Math.max(1, (sekarang - mulai) / HARI);
}

export function teksHari(liter: number, perHari: number): string {
  if (perHari <= 0 || liter <= 0) return '';
  const hari = liter / perHari;
  if (hari < 1) return 'kurang dari 1 hari';
  if (hari > 365) return 'lebih dari setahun';
  return hari >= 60 ? `kira-kira ${Math.round(hari / 30)} bulan` : `kira-kira ${Math.round(hari)} hari`;
}

// Komponen yang hanya dicuci (mis. backwash) tidak memakai stok cadangan
export const hanyaDicuci = (k: KomponenServis): boolean =>
  k.jenis_perawatan ? k.jenis_perawatan === 'cuci' : /back\s*-?wash|cuci|bilas/i.test(`${k.nama_komponen} ${k.keterangan || ''}`);

// Lampu UV melemah karena lamanya menyala, bukan karena banyaknya air, jadi diingatkan berdasarkan waktu
export const berdasarkanWaktu = (k: KomponenServis): boolean =>
  k.hitung ? k.hitung === 'waktu' : /\buv\b|ultra\s*-?violet/i.test(k.nama_komponen || '');
export const batasBulan = (k: KomponenServis): number => Math.max(1, k.batas_bulan || 12);

// Tanggal mulai hitungan: tanggal yang diisi owner, atau catatan "sudah diganti" terakhir
export const tanggalMulai = (k: KomponenServis): string | undefined => k.tanggal_terakhir_ganti || k.riwayat_servis?.[0]?.waktu;

export const tambahBulan = (iso: string, bulan: number): Date => {
  const d = new Date(iso);
  const hari = d.getDate();
  d.setDate(1);
  d.setMonth(d.getMonth() + bulan);
  d.setDate(Math.min(hari, new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate()));
  return d;
};

// Catatan terakhir masih bisa dibatalkan selama belum ada perubahan lain sesudahnya
export const bisaBatalServis = (k: KomponenServis): boolean => {
  const c = k.riwayat_servis?.[0];
  if (!c) return false;
  return berdasarkanWaktu(k) ? c.waktu === k.tanggal_terakhir_ganti : c.liter === k.liter_terakhir_ganti;
};

export interface KeadaanServis {
  komp: KomponenServis;
  waktu: boolean;     // true: dihitung per bulan (terpakai dan sisa dalam hari)
  terpakai: number;
  sisa: number;
  persen: number;
  status: 'lewat' | 'dekat' | 'aman';
  angkaAwalKebesaran: boolean; // "liter terakhir diganti" melebihi air yang pernah terjual, jadi pemakaian tidak terhitung
  tanggalBelumAda: boolean;    // komponen berdasarkan waktu yang tanggal pasangnya belum diketahui
  jatuhTempo?: string;         // tanggal waktunya diganti (komponen berdasarkan waktu)
}

export function keadaanServis(daftar: KomponenServis[] | undefined, liter: number, sekarang = Date.now()): KeadaanServis[] {
  return (daftar || []).map((komp): KeadaanServis => {
    if (berdasarkanWaktu(komp)) {
      const mulai = tanggalMulai(komp);
      if (!mulai) return { komp, waktu: true, terpakai: 0, sisa: 0, persen: 0, status: 'dekat', angkaAwalKebesaran: false, tanggalBelumAda: true };
      const tempo = tambahBulan(mulai, batasBulan(komp));
      const total = Math.max(1, (tempo.getTime() - new Date(mulai).getTime()) / HARI);
      const terpakai = Math.max(0, (sekarang - new Date(mulai).getTime()) / HARI);
      const sisa = (tempo.getTime() - sekarang) / HARI;
      // Diingatkan sebulan sebelumnya (atau seperlima jarak gantinya, kalau lebih pendek)
      const status: KeadaanServis['status'] = sisa <= 0 ? 'lewat' : sisa <= Math.min(30, total * 0.2) ? 'dekat' : 'aman';
      return { komp, waktu: true, terpakai, sisa, persen: Math.min(100, Math.round((terpakai / total) * 100)), status, angkaAwalKebesaran: false, tanggalBelumAda: false, jatuhTempo: tempo.toISOString() };
    }
    const batas = Math.max(1, komp.batas_liter || 0);
    const terpakai = Math.max(0, liter - (komp.liter_terakhir_ganti || 0));
    const sisa = batas - terpakai;
    const status: KeadaanServis['status'] = sisa <= 0 ? 'lewat' : sisa <= batas * 0.2 ? 'dekat' : 'aman';
    return { komp, waktu: false, terpakai, sisa, persen: Math.min(100, Math.round((terpakai / batas) * 100)), status, angkaAwalKebesaran: (komp.liter_terakhir_ganti || 0) > liter, tanggalBelumAda: false };
  }).sort((a, b) => Number(b.komp.aktif) - Number(a.komp.aktif) || Number(b.tanggalBelumAda) - Number(a.tanggalBelumAda) || b.persen - a.persen);
}

// Sisa waktu dalam kata-kata, mis. "4 bulan lagi" atau "12 hari lagi"
export function teksSisaWaktu(hari: number): string {
  const h = Math.ceil(hari);
  if (h <= 0) return 'hari ini';
  if (h < 45) return `${h} hari lagi`;
  return `kira-kira ${Math.round(h / 30.4)} bulan lagi`;
}

// Teks singkat untuk "Perlu tindakan" di Ringkasan
export function teksPerluServis(k: KeadaanServis): string {
  const kerja = hanyaDicuci(k.komp) ? 'dicuci' : 'diganti';
  const nama = k.komp.nama_komponen;
  if (k.tanggalBelumAda) return `${nama}: tanggal pemasangan belum dicatat`;
  if (k.status === 'lewat') return `${nama} waktunya ${kerja}`;
  return k.waktu ? `${nama} sebentar lagi ${kerja}, ${teksSisaWaktu(k.sisa)}` : `${nama} sebentar lagi ${kerja}, sisa ${Math.round(k.sisa).toLocaleString('id-ID')} liter`;
}

export interface MeterShift { keluar: number; terjual: number; selisih: number }

// Meteran menghitung air yang keluar saat mengisi galon. Selisih positif = air keluar yang tidak tercatat terjual.
export function hitungMeterShift(s: ShiftKasir, pesanan: Pesanan[], produk: ProdukVolume[]): MeterShift | null {
  if (s.status !== 'tutup' || s.meter_akhir === undefined || s.meter_awal === undefined) return null;
  const buka = new Date(s.waktu_buka).getTime();
  const tutup = s.waktu_tutup ? new Date(s.waktu_tutup).getTime() : Date.now();
  const terjual = (pesanan || []).filter(p => {
    if (!adalahPenjualan(p) || !p.created_at) return false;
    const t = new Date(p.created_at).getTime();
    return t >= buka && t <= tutup;
  }).reduce((a, p) => a + literPesanan(p, produk), 0);
  const keluar = s.meter_akhir - s.meter_awal;
  return { keluar, terjual, selisih: Math.round((keluar - terjual) * 10) / 10 };
}
