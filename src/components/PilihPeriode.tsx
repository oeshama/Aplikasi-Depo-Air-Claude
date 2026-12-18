'use client';

import React from 'react';
import { PILIHAN_PERIODE, PeriodeFilter } from '@/lib/periode';

interface Props {
  periode: PeriodeFilter;
  dari: string;    // YYYY-MM-DD
  sampai: string;  // YYYY-MM-DD
  hariIni: string; // YYYY-MM-DD, batas paling akhir yang bisa dipilih
  onPilih: (p: PeriodeFilter) => void;
  onTanggal: (dari: string, sampai: string) => void;
}

// Pilihan periode dashboard. "Pilih tanggal" membuka dua kolom tanggal.
export default function PilihPeriode({ periode, dari, sampai, hariIni, onPilih, onTanggal }: Props) {
  return (
    <div className="pilih-periode">
      <div role="group" aria-label="Periode laporan" className="periode-tombol">
        {PILIHAN_PERIODE.map(p => (
          <button key={p.id} type="button" aria-pressed={periode === p.id} onClick={() => onPilih(p.id)}>{p.label}</button>
        ))}
      </div>
      {periode === 'kustom' && (
        <div className="periode-tanggal">
          <label>
            Dari tanggal
            <input type="date" className="form-input" value={dari} max={hariIni} onChange={e => onTanggal(e.target.value, sampai)} />
          </label>
          <label>
            Sampai tanggal
            <input type="date" className="form-input" value={sampai} max={hariIni} onChange={e => onTanggal(dari, e.target.value)} />
          </label>
        </div>
      )}
    </div>
  );
}
