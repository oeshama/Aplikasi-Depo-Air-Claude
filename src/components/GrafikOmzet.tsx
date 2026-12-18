'use client';

import React, { useState } from 'react';
import { BatangOmzet } from '@/lib/periode';

interface Props {
  judul: string;
  batang: BatangOmzet[];
  kunciSekarang: string; // batang hari ini / bulan ini, dipilih lebih dulu
  formatRupiah: (n: number) => string;
}

// Angka ringkas di atas batang, mis. 620 rb atau 1,2 jt
function ringkas(n: number): string {
  if (n >= 1000000) return `${(n / 1000000).toLocaleString('id-ID', { maximumFractionDigits: 1 })} jt`;
  if (n >= 1000) return `${Math.round(n / 1000).toLocaleString('id-ID')} rb`;
  return n > 0 ? String(n) : '0';
}

// Grafik batang omzet satu warna. Tekan (atau arahkan ke) batang untuk melihat angkanya.
export default function GrafikOmzet({ judul, batang, kunciSekarang, formatRupiah }: Props) {
  const [pilih, setPilih] = useState<string | null>(null);
  const maks = Math.max(1, ...batang.map(b => b.omzet));
  const kosong = batang.every(b => b.omzet === 0);
  const aktif = batang.find(b => b.kunci === pilih) || batang.find(b => b.kunci === kunciSekarang) || batang[batang.length - 1];
  const tampilAngka = batang.length <= 7;
  const langkah = batang.length <= 12 ? 1 : 5;

  return (
    <section className="glass-card" aria-labelledby="judul-grafik-omzet" style={{ padding: '18px' }}>
      <h2 id="judul-grafik-omzet" className="judul-ringkasan">{judul}</h2>
      {kosong || !aktif ? (
        <p style={{ margin: 0, color: 'var(--text-muted)', fontSize: '0.95rem' }}>Belum ada penjualan pada rentang ini.</p>
      ) : (
        <>
          <p role="status" style={{ margin: '0 0 12px', fontSize: '0.95rem', color: 'var(--text-2)' }}>
            {aktif.judul}: <strong style={{ color: 'var(--text-main)' }}>{formatRupiah(aktif.omzet)}</strong> ({aktif.transaksi} transaksi)
          </p>
          <div className="grafik-omzet" style={{ '--sela': batang.length > 12 ? '1px' : '3px' } as React.CSSProperties}>
            {batang.map((b, i) => (
              <button
                key={b.kunci}
                type="button"
                aria-pressed={b.kunci === aktif.kunci}
                aria-label={`${b.judul}: ${formatRupiah(b.omzet)}, ${b.transaksi} transaksi`}
                onClick={() => setPilih(b.kunci)}
                onMouseEnter={() => setPilih(b.kunci)}
                onFocus={() => setPilih(b.kunci)}
              >
                <span className="grafik-ruang">
                  {tampilAngka && <span className="grafik-angka">{ringkas(b.omzet)}</span>}
                  <span className="grafik-batang" style={{ height: b.omzet > 0 ? `${Math.max(2, (b.omzet / maks) * 82)}%` : '2px' }} />
                </span>
                <span className="grafik-label">{i % langkah === 0 ? b.label : ''}</span>
              </button>
            ))}
          </div>
        </>
      )}
    </section>
  );
}
