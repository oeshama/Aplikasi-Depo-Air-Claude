import { GalonPinjamanPelanggan, Kontak, Pesanan, ZoneOngkir } from './types';
import { adalahPenjualan } from './labaRugi';
import { koordinatValid } from './geo';
import { normalisasiHp } from './telepon';

// Aturan kecil untuk data pelanggan, dipakai halaman Pelanggan & Reseller dan formulir pelanggan baru di kasir.

export const ID_UMUM = 'kt-1'; // "Pelanggan Umum", bukan orang sungguhan

const isiAtauKosong = (t?: string) => (t && t.trim() !== '-' ? t.trim() : '');
export const hpPelanggan = (k: { no_hp?: string }) => isiAtauKosong(k.no_hp);
export const alamatPelanggan = (k: { alamat?: string }) => isiAtauKosong(k.alamat);

// Pencarian yang tidak terganggu spasi lebih, urutan kata, tanda strip, atau awalan +62
export function cocokCari(cari: string, isi: { nama?: string; alamat?: string; no_hp?: string }): boolean {
  const kata = cari.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (kata.length === 0) return true;
  const teks = `${isi.nama || ''} ${isi.alamat || ''}`.toLowerCase();
  if (kata.every(k => teks.includes(k))) return true;
  if (!/^[\d\s+().-]+$/.test(cari)) return false;
  const angka = cari.replace(/\D/g, '');
  const hp = (isi.no_hp || '').replace(/\D/g, '');
  if (angka.length < 3 || !hp) return false;
  const inti = hp.replace(/^(620|62|0)/, '');
  return hp.includes(angka) || `0${inti}`.includes(angka) || `62${inti}`.includes(angka);
}

// Pelanggan lain yang sudah memakai nomor ini
export function pemakaiNomor(daftar: Kontak[], hp: string, kecualiId?: string): Kontak[] {
  const nomor = normalisasiHp(hp || '');
  if (!nomor) return [];
  return daftar.filter(k => k.id !== ID_UMUM && k.id !== kecualiId && normalisasiHp(k.no_hp || '') === nomor);
}

export const sebutNama = (daftar: Kontak[]) => daftar.map(k => k.nama).join(' dan ');

export function galonDipinjam(k: Kontak, pinjaman: GalonPinjamanPelanggan[] | undefined): number {
  const nama = k.nama.trim().toLowerCase();
  return (pinjaman || [])
    .filter(g => g.kontak_id ? g.kontak_id === k.id : (g.nama_pelanggan || '').trim().toLowerCase() === nama)
    .reduce((a, g) => a + (g.jumlah_galon || 0), 0);
}

export function dataKurang(k: Kontak, zona: ZoneOngkir[]): string[] {
  const kurang: string[] = [];
  if (!normalisasiHp(hpPelanggan(k))) kurang.push('nomor HP');
  if (!zona.some(z => z.id === k.zona_id && z.aktif)) kurang.push('zona');
  if (!koordinatValid(k.lat, k.lng)) kurang.push('lokasi');
  return kurang;
}

// Pembelian pelanggan, terbaru di depan. Pelunasan hutang dan pesanan batal bukan pembelian.
export const pembelianDari = (pesanan: Pesanan[], ids: string[]): Pesanan[] =>
  pesanan.filter(p => adalahPenjualan(p) && !!p.kontak_id && ids.includes(p.kontak_id) && !!p.created_at)
    .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());

export function teksTerakhirBeli(iso?: string, sekarang = new Date()): string {
  if (!iso) return 'Belum ada pembelian tercatat';
  const t = new Date(iso);
  const awalHari = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const hari = Math.round((awalHari(sekarang) - awalHari(t)) / 86400000);
  if (hari <= 0) return 'Terakhir beli hari ini';
  if (hari === 1) return 'Terakhir beli kemarin';
  if (hari <= 60) return `Terakhir beli ${hari} hari lalu`;
  return `Terakhir beli ${t.toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' })}`;
}
