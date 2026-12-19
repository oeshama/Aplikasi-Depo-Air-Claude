import { useSyncExternalStore } from 'react';
import { Pesanan, Produk } from '@/lib/types';
import { adalahPenjualan } from '@/lib/labaRugi';

// Tugas kasir yang dibuka dari menu samping. Menu menitipkan permintaannya di sini,
// lalu halaman kasir membuka lembar yang sesuai (juga kalau menunya ditekan dari halaman lain).
export type TugasKasir = 'antaran' | 'setoran_kurir' | 'bayar_utang' | 'serah_owner' | 'pengeluaran' | 'hutang_toko' | 'pelanggan_baru' | 'cetak_ulang';

let titipan: TugasKasir | null = null;
const pendengar = new Set<() => void>();
const ganti = (t: TugasKasir | null) => { titipan = t; pendengar.forEach(f => f()); };

export const mintaTugasKasir = (t: TugasKasir) => ganti(t);

// Mengambil titipan sekaligus mengosongkannya, jadi satu ketukan hanya dijalankan sekali
export const ambilTugasKasir = (): TugasKasir | null => {
  const t = titipan;
  if (t) ganti(null);
  return t;
};

export function useTugasKasir(): TugasKasir | null {
  return useSyncExternalStore(f => { pendengar.add(f); return () => { pendengar.delete(f); }; }, () => titipan, () => null);
}

export const antaranBelumTerkirim = (daftar: Pesanan[]) =>
  daftar.filter(p => !!p && (p.status_pesanan === 'pending' || p.status_pesanan === 'dijadwalkan' || p.status_pesanan === 'dalam_perjalanan'));

export const stokAirMenipis = (p: { stok_air_baku_saat_ini?: number; min_stok_air_baku_liter?: number }) =>
  (p.stok_air_baku_saat_ini ?? 5000) <= (p.min_stok_air_baku_liter ?? 2000);

// Jumlah unit terjual tiap produk dalam 30 hari terakhir
export function hitungTerjual(pesanan: Pesanan[], sekarang: number = Date.now()): Map<string, number> {
  const batas = sekarang - 30 * 24 * 60 * 60 * 1000;
  const terjual = new Map<string, number>();
  pesanan.forEach(p => {
    if (!adalahPenjualan(p) || !(new Date(p.created_at).getTime() >= batas)) return;
    (p.items || []).forEach(i => terjual.set(i.produk_id, (terjual.get(i.produk_id) || 0) + (i.jumlah || 0)));
  });
  return terjual;
}

// Terlaris di atas; yang sama banyak atau belum terjual tetap memakai urutan di Produk & Harga
export const urutTerlaris = (produk: Produk[], terjual: Map<string, number>) =>
  [...produk].sort((a, b) => (terjual.get(b.id) || 0) - (terjual.get(a.id) || 0));
