'use client';

import React, { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { AppStore } from '@/lib/store';
import { AlertTriangle, X } from 'lucide-react';

// Rincian "Kas di tangan" yang dibuka dari bar atas. Digambar di luar menu supaya tidak terpotong panel menu.
export default function KasLaciSheet({ kas, onClose }: { kas: ReturnType<typeof AppStore.hitungKasLaci>; onClose: () => void }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const rp = AppStore.formatRupiah;
  const uangDiKurir = AppStore.getTotalUangDiKurir();
  const baris: [string, number][] = [
    ['Modal awal', kas.saldoAwal],
    ['Penjualan tunai', kas.tunaiLangsung],
    ['Setoran kurir', kas.setoranKurir],
    ['Pengembalian kasbon', kas.kasbonKembali],
    ['Pengeluaran', -kas.keluar],
    ['Diserahkan ke owner', -kas.diserahkanOwner],
  ];

  return createPortal(
    <div className="sheet-overlay" onClick={onClose}>
      <div className="sheet" role="dialog" aria-modal="true" aria-labelledby="judul-kas-laci" onClick={(e) => e.stopPropagation()}>
        <div className="sheet-header">
          <h2 id="judul-kas-laci" className="sheet-title">Kas di tangan</h2>
          <button type="button" className="icon-btn" aria-label="Tutup rincian kas" onClick={onClose}><X size={20} aria-hidden="true" /></button>
        </div>
        <dl className="rincian-kas">
          {baris.filter(([nama, n], i) => i === 0 || nama === 'Penjualan tunai' || n !== 0).map(([nama, n]) => (
            <div key={nama}><dt>{nama}</dt><dd style={{ color: n < 0 ? 'var(--c-red)' : undefined }}>{rp(n)}</dd></div>
          ))}
          <div className="jumlah"><dt>Seharusnya ada di laci</dt><dd style={{ color: kas.ekspektasi < 0 ? 'var(--c-red)' : 'var(--c-green)' }}>{rp(kas.ekspektasi)}</dd></div>
        </dl>
        {kas.ekspektasi < 0 && (
          <div role="alert" className="peringatan-kas">
            <AlertTriangle size={20} aria-hidden="true" />
            <span>
              <strong>Uang keluar tercatat lebih banyak daripada uang masuk.</strong> Laci tidak mungkin berisi minus, jadi ada catatan yang perlu diperiksa:
              modal awal salah isi, penjualan tunai belum dicatat, atau pengeluaran tercatat dobel. Pengeluarannya bisa dilihat di Rekap Shift.
            </span>
          </div>
        )}
        {uangDiKurir > 0 && (
          <p style={{ margin: '12px 0 0', fontSize: '0.85rem', color: 'var(--text-muted)' }}>
            Masih dibawa kurir: <strong style={{ color: 'var(--c-amber)' }}>{rp(uangDiKurir)}</strong>. Uang ini belum masuk laci.
          </p>
        )}
      </div>
    </div>,
    document.body
  );
}
