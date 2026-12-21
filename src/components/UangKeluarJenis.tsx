'use client';

import React from 'react';
import { LABEL_KATEGORI } from '@/lib/laporan';
import { Pengeluaran } from '@/lib/types';
import UangKeluarTerakhir from './UangKeluarTerakhir';

interface Props {
  namaPeriode: string;
  pengeluaran: Pengeluaran[]; // sudah disaring sesuai periode
  semuaPengeluaran: Pengeluaran[]; // untuk keterangan uang keluar terakhir saat periode kosong
  formatRupiah: (n: number) => string;
  onLihat: () => void;        // membuka bagian Kas dan pengeluaran
  batas?: number;
}

// Ringkasan uang keluar per jenis untuk halaman Ringkasan: jenis terbesar saja, daftar lengkapnya di "Kas dan pengeluaran"
export default function UangKeluarJenis({ namaPeriode, pengeluaran, semuaPengeluaran, formatRupiah, onLihat, batas = 5 }: Props) {
  const keluar = pengeluaran.filter(p => p.tipe_arus_kas !== 'masuk' && p.kategori !== 'pengembalian_kasbon');
  const total = keluar.reduce((a, p) => a + (p.nominal || 0), 0);
  const peta = new Map<string, number>();
  keluar.forEach(p => { const k = p.kategori || 'lain_lain'; peta.set(k, (peta.get(k) || 0) + (p.nominal || 0)); });
  const semua = Array.from(peta.entries()).sort((a, b) => b[1] - a[1]);
  const tampil = semua.slice(0, batas);
  const sisaJenis = semua.length - tampil.length;
  const terbesar = tampil[0]?.[1] || 0;
  const nama = (k: string) => LABEL_KATEGORI[k] || k.replace(/_/g, ' ');

  return (
    <section className="glass-card" aria-labelledby="judul-keluar-jenis-ringkas" style={{ padding: '18px' }}>
      <h2 id="judul-keluar-jenis-ringkas" className="judul-ringkasan">Uang keluar per jenis {namaPeriode}</h2>
      {tampil.length === 0 ? (
        <UangKeluarTerakhir semua={semuaPengeluaran} formatRupiah={formatRupiah} />
      ) : (
        <div className="keluar-jenis">
          {tampil.map(([k, n]) => (
            <button key={k} type="button" onClick={onLihat} aria-label={`${nama(k)} ${formatRupiah(n)}, ${Math.round((n / total) * 100)} persen. Buka Kas dan pengeluaran`}>
              <span>{nama(k)}<small>{Math.round((n / total) * 100)}%</small></span><strong>{formatRupiah(n)}</strong>
              <i aria-hidden="true"><b style={{ width: `${terbesar > 0 ? Math.max(2, (n / terbesar) * 100) : 0}%` }} /></i>
            </button>
          ))}
        </div>
      )}
      {sisaJenis > 0 && <p style={{ margin: '6px 0 0', fontSize: '0.85rem', color: 'var(--text-muted)' }}>Dan {sisaJenis} jenis lain.</p>}
      <button type="button" className="btn btn-secondary btn-sm" style={{ marginTop: '12px' }} onClick={onLihat}>Lihat daftar pengeluaran</button>
    </section>
  );
}
