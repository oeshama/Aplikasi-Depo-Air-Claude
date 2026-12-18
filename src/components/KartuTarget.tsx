'use client';

import React from 'react';

interface KartuTargetProps {
  judul: string;
  capaianTeks: string;      // mis. "Rp 120.000" atau "38 galon"
  targetTeks: string;       // mis. "Rp 500.000"
  persen: number;           // boleh lebih dari 100
  adaTarget: boolean;
}

// Satu target penjualan: nama, persen apa adanya, batang, lalu angka tercapai dan targetnya.
export default function KartuTarget({ judul, capaianTeks, targetTeks, persen, adaTarget }: KartuTargetProps) {
  const tercapai = adaTarget && persen >= 100;
  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: '8px' }}>
        <span style={{ fontSize: '0.95rem', color: 'var(--text-muted)', fontWeight: 600 }}>{judul}</span>
        {adaTarget && (
          <span style={{ fontSize: '0.95rem', fontWeight: 800, color: tercapai ? 'var(--c-green)' : 'var(--text-main)' }}>
            {tercapai ? `Tercapai, ${persen}%` : `${persen}%`}
          </span>
        )}
      </div>
      <div
        role="progressbar"
        aria-label={`Target ${judul}`}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.min(100, persen)}
        style={{ height: '8px', background: 'var(--w-10)', borderRadius: '4px', overflow: 'hidden', margin: '8px 0' }}
      >
        <div style={{ width: `${Math.min(100, persen)}%`, height: '100%', borderRadius: '4px', background: tercapai ? 'var(--c-green-strong)' : 'var(--c-sky)', transition: 'width 0.4s ease' }} />
      </div>
      <div style={{ fontSize: '1.1rem', fontWeight: 800, color: 'var(--text-main)' }}>{capaianTeks}</div>
      <div style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>{adaTarget ? `dari ${targetTeks}` : 'Target belum diisi'}</div>
    </div>
  );
}
