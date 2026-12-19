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

export interface KeadaanServis {
  komp: KomponenServis;
  terpakai: number;
  sisa: number;
  persen: number;
  status: 'lewat' | 'dekat' | 'aman';
  angkaAwalKebesaran: boolean; // "liter terakhir diganti" melebihi air yang pernah terjual, jadi pemakaian tidak terhitung
}

export function keadaanServis(daftar: KomponenServis[] | undefined, liter: number): KeadaanServis[] {
  return (daftar || []).map(komp => {
    const batas = Math.max(1, komp.batas_liter || 0);
    const terpakai = Math.max(0, liter - (komp.liter_terakhir_ganti || 0));
    const sisa = batas - terpakai;
    const status: KeadaanServis['status'] = sisa <= 0 ? 'lewat' : sisa <= batas * 0.2 ? 'dekat' : 'aman';
    return { komp, terpakai, sisa, persen: Math.min(100, Math.round((terpakai / batas) * 100)), status, angkaAwalKebesaran: (komp.liter_terakhir_ganti || 0) > liter };
  }).sort((a, b) => Number(b.komp.aktif) - Number(a.komp.aktif) || b.terpakai / Math.max(1, b.komp.batas_liter) - a.terpakai / Math.max(1, a.komp.batas_liter));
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
