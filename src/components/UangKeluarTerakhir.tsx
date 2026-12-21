'use client';

import React from 'react';
import { LABEL_KATEGORI } from '@/lib/laporan';
import { Pengeluaran } from '@/lib/types';

const awalHari = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();

// Uang keluar paling akhir yang sudah terjadi (bukan uang masuk kembali seperti kasbon dikembalikan)
export function cariUangKeluarTerakhir(semua: Pengeluaran[], sekarang: Date = new Date()): Pengeluaran | null {
  let hasil: Pengeluaran | null = null;
  for (const p of semua) {
    if (!p || p.tipe_arus_kas === 'masuk' || p.kategori === 'pengembalian_kasbon') continue;
    const t = new Date(p.tanggal).getTime();
    if (isNaN(t) || t > sekarang.getTime()) continue;
    if (!hasil || t > new Date(hasil.tanggal).getTime()) hasil = p;
  }
  return hasil;
}

// Dipakai saat periode yang dipilih belum punya uang keluar, supaya tidak dikira datanya hilang
export default function UangKeluarTerakhir({ semua, formatRupiah }: { semua: Pengeluaran[]; formatRupiah: (n: number) => string }) {
  const sekarang = new Date();
  const p = cariUangKeluarTerakhir(semua, sekarang);
  if (!p) return <p style={{ margin: 0, color: 'var(--text-muted)', fontSize: '0.95rem' }}>Belum ada uang keluar yang tercatat.</p>;
  const tgl = new Date(p.tanggal);
  const selisih = Math.round((awalHari(sekarang) - awalHari(tgl)) / 86400000);
  const kapan = selisih === 0 ? 'hari ini' : selisih === 1 ? 'kemarin' : `${selisih} hari lalu`;
  const teksTgl = tgl.toLocaleDateString('id-ID', { weekday: 'long', day: 'numeric', month: 'long', ...(tgl.getFullYear() !== sekarang.getFullYear() ? { year: 'numeric' } : {}) });
  const jenis = LABEL_KATEGORI[p.kategori || 'lain_lain'] || (p.kategori || 'lain lain').replace(/_/g, ' ');
  const untuk = (p.peruntukan || '').trim();
  return (
    <div className="keluar-terakhir">
      <p style={{ margin: '0 0 8px', color: 'var(--text-muted)', fontSize: '0.95rem' }}>Belum ada uang keluar pada periode ini.</p>
      <p style={{ margin: 0, fontSize: '0.95rem' }}>
        <span style={{ color: 'var(--text-2)' }}>Uang keluar terakhir: </span>
        <strong>{jenis} {formatRupiah(p.nominal || 0)}</strong>
        {untuk && untuk.toLowerCase() !== jenis.toLowerCase() && <span style={{ color: 'var(--text-2)' }}> ({untuk})</span>}
        <span style={{ display: 'block', color: 'var(--text-muted)', fontSize: '0.85rem', marginTop: '2px' }}>{teksTgl}, {kapan}</span>
      </p>
    </div>
  );
}
