import type { Pesanan, Pengeluaran } from './types';

// Satu-satunya rumus laba rugi. Dipakai Dashboard Owner dan Laporan PDF supaya angkanya selalu sama.
//
// Penjualan yang dihitung:
//  - bukan pesanan batal, dan bukan nota pelunasan hutang (pelunasan hanya menagih penjualan yang sudah dihitung saat belanja)
//  - untuk LABA: hanya yang sudah terkirim atau selesai (pesanan yang masih menunggu antar belum jadi pendapatan)
// Biaya yang dihitung: pengeluaran uang, kecuali yang bukan biaya usaha:
//  - pembelian air baku (sudah masuk HPP), kasbon karyawan (piutang), pengembalian kasbon, koreksi pembatalan,
//    pembelian aset/peralatan, dan pelunasan hutang yang asalnya pinjaman uang
// Laba boleh minus (rugi).

export const KATEGORI_BUKAN_BIAYA = ['pembelian_air_baku', 'kasbon', 'pengembalian_kasbon', 'koreksi_batal', 'pembelian_aset'];

export function adalahPenjualan(p: Pesanan | undefined | null): p is Pesanan {
  return !!p && p.status_pesanan !== 'batal' && p.tipe_transaksi !== 'pelunasan_hutang';
}

export function penjualanTerealisasi(p: Pesanan | undefined | null): p is Pesanan {
  return adalahPenjualan(p) && (p.status_pesanan === 'terkirim' || p.status_pesanan === 'selesai');
}

export function adalahBiaya(p: Pengeluaran | undefined | null): p is Pengeluaran {
  if (!p) return false;
  if (p.tipe_arus_kas === 'masuk') return false;
  if (p.bukan_biaya) return false;
  return !KATEGORI_BUKAN_BIAYA.includes(p.kategori || '');
}

type ProdukVolume = { id: string; volume_liter?: number };

export function literPesanan(p: Pesanan, produk: ProdukVolume[]): number {
  return (p.items || []).reduce((sum, it) => {
    if (!it) return sum;
    const prod = (produk || []).find(pr => pr && pr.id === it.produk_id);
    const nama = it.nama_produk || '';
    const vol = prod ? (prod.volume_liter || 19) : nama.includes('19L') ? 19 : nama.includes('15L') ? 15 : 10;
    return sum + vol * (it.jumlah || 0);
  }, 0);
}

export function galonPesanan(p: Pesanan): number {
  return (p.items || []).filter(it => it && (it.nama_produk || '').includes('Galon')).reduce((s, it) => s + (it.jumlah || 0), 0);
}

export interface HasilLabaRugi {
  omzet: number;               // semua penjualan berlaku (tanpa batal dan pelunasan), termasuk yang masih menunggu antar
  transaksi: number;
  galon: number;
  liter: number;
  omzetLaba: number;           // penjualan terkirim/selesai: dasar laba
  omzetMenunggu: number;       // penjualan yang belum terkirim (belum dihitung ke laba)
  piutangDalamLaba: number;    // bagian penjualan terkirim/selesai yang belum dibayar pelanggan
  literLaba: number;
  hpp: number;
  biayaOperasional: number;
  pembelianAset: number;       // tidak masuk biaya, ditampilkan terpisah
  labaKotor: number;
  labaBersih: number;          // boleh negatif
  marginPersen: number;
}

export function hitungLabaRugi(pesanan: Pesanan[], pengeluaran: Pengeluaran[], produk: ProdukVolume[], hppPerLiter: number): HasilLabaRugi {
  const jual = (pesanan || []).filter(adalahPenjualan);
  const real = jual.filter(penjualanTerealisasi);
  const sum = (l: Pesanan[], f: (p: Pesanan) => number) => l.reduce((a, p) => a + f(p), 0);

  const omzet = sum(jual, p => p.total_akhir || 0);
  const omzetLaba = sum(real, p => p.total_akhir || 0);
  const literLaba = sum(real, p => literPesanan(p, produk));
  const hpp = Math.round(literLaba * hppPerLiter);
  const list = pengeluaran || [];
  const biayaOperasional = list.filter(adalahBiaya).reduce((a, p) => a + (p.nominal || 0), 0);
  const pembelianAset = list.filter(p => p && p.kategori === 'pembelian_aset' && p.tipe_arus_kas !== 'masuk').reduce((a, p) => a + (p.nominal || 0), 0);
  const labaKotor = omzetLaba - hpp;
  const labaBersih = omzetLaba - hpp - biayaOperasional;
  return {
    omzet,
    transaksi: jual.length,
    galon: sum(jual, galonPesanan),
    liter: sum(jual, p => literPesanan(p, produk)),
    omzetLaba,
    omzetMenunggu: omzet - omzetLaba,
    piutangDalamLaba: sum(real, p => p.sisa_hutang || 0),
    literLaba,
    hpp,
    biayaOperasional,
    pembelianAset,
    labaKotor,
    labaBersih,
    marginPersen: omzetLaba > 0 ? Math.round((labaBersih / omzetLaba) * 100) : 0
  };
}
