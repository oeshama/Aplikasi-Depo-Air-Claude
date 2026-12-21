'use client';

import React, { useState } from 'react';
import { BatangMasukKeluar } from '@/lib/periode';

interface Props {
  judul: string;
  batang: BatangMasukKeluar[];
  kunciSekarang: string;
  formatRupiah: (n: number) => string;
}

const ringkas = (n: number): string =>
  n >= 1000000 ? `${(n / 1000000).toLocaleString('id-ID', { maximumFractionDigits: 1 })} jt`
    : n >= 1000 ? `${Math.round(n / 1000).toLocaleString('id-ID')} rb` : n > 0 ? String(n) : '0';

// Dua batang per hari (atau per bulan): penjualan dan uang keluar. Tekan atau arahkan ke batang untuk melihat angkanya.
export default function GrafikMasukKeluar({ judul, batang, kunciSekarang, formatRupiah }: Props) {
  const [pilih, setPilih] = useState<string | null>(null);
  const maks = Math.max(1, ...batang.map(b => Math.max(b.masuk, b.keluar)));
  const kosong = batang.every(b => b.masuk === 0 && b.keluar === 0);
  const aktif = batang.find(b => b.kunci === pilih) || batang.find(b => b.kunci === kunciSekarang) || batang[batang.length - 1];
  const langkah = batang.length <= 12 ? 1 : 5;
  const tinggi = (n: number) => (n > 0 ? `${Math.max(2, (n / maks) * 88)}%` : '2px');
  const sisa = aktif ? aktif.masuk - aktif.keluar : 0;

  return (
    <section className="glass-card" aria-labelledby="judul-masuk-keluar" style={{ padding: '18px' }}>
      <h2 id="judul-masuk-keluar" className="judul-ringkasan">{judul}</h2>
      {kosong || !aktif ? (
        <p style={{ margin: 0, color: 'var(--text-muted)', fontSize: '0.95rem' }}>Belum ada penjualan atau uang keluar pada rentang ini.</p>
      ) : (
        <>
          <div className="mk-legenda" aria-hidden="true">
            <span><i className="mk-masuk" />Penjualan</span>
            <span><i className="mk-keluar" />Uang keluar</span>
          </div>
          <p role="status" style={{ margin: '0 0 12px', fontSize: '0.95rem', color: 'var(--text-2)' }}>
            {aktif.judul}: penjualan <strong style={{ color: 'var(--text-main)' }}>{formatRupiah(aktif.masuk)}</strong>, uang keluar <strong style={{ color: 'var(--text-main)' }}>{formatRupiah(aktif.keluar)}</strong>
            {' '}<span style={{ color: sisa < 0 ? 'var(--c-red)' : 'var(--text-muted)' }}>(selisih {sisa < 0 ? '-' : ''}{formatRupiah(Math.abs(sisa))})</span>
          </p>
          <div className="grafik-omzet grafik-mk" style={{ '--sela': batang.length > 12 ? '1px' : '4px' } as React.CSSProperties}>
            {batang.map((b, i) => (
              <button
                key={b.kunci}
                type="button"
                aria-pressed={b.kunci === aktif.kunci}
                aria-label={`${b.judul}: penjualan ${formatRupiah(b.masuk)}, uang keluar ${formatRupiah(b.keluar)}`}
                onClick={() => setPilih(b.kunci)}
                onMouseEnter={() => setPilih(b.kunci)}
                onFocus={() => setPilih(b.kunci)}
              >
                <span className="grafik-ruang mk-ruang">
                  <span className="mk-batang mk-masuk" style={{ height: tinggi(b.masuk) }} />
                  <span className="mk-batang mk-keluar" style={{ height: tinggi(b.keluar) }} />
                </span>
                <span className="grafik-label">{i % langkah === 0 ? b.label : ''}</span>
              </button>
            ))}
          </div>
          {batang.length <= 7 && (
            <p style={{ margin: '8px 0 0', fontSize: '0.8rem', color: 'var(--text-muted)' }}>
              Paling besar: penjualan {ringkas(Math.max(...batang.map(b => b.masuk)))}, uang keluar {ringkas(Math.max(...batang.map(b => b.keluar)))}.
            </p>
          )}
        </>
      )}
    </section>
  );
}
