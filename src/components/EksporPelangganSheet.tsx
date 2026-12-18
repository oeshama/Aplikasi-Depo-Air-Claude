'use client';

import React, { useEffect, useState } from 'react';
import { FileSpreadsheet, FileText, DatabaseBackup, X } from 'lucide-react';
import { siapkanTabelPelanggan, unduhExcelPelanggan, unduhCsvPelanggan, unduhBackupPelanggan } from '@/lib/eksporPelanggan';

// Lembar ekspor dan backup data pelanggan (Excel, CSV untuk Google Sheets, backup lengkap JSON)
export default function EksporPelangganSheet({ isOpen, onClose }: { isOpen: boolean; onClose: () => void }) {
  const [info, setInfo] = useState<{ jumlah: number; adaKoordinat: number }>({ jumlah: 0, adaKoordinat: 0 });
  const [pesan, setPesan] = useState<string>('');

  useEffect(() => {
    if (!isOpen) return;
    const t = siapkanTabelPelanggan();
    setInfo({ jumlah: t.jumlah, adaKoordinat: t.adaKoordinat });
    setPesan('');
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const jalankan = (fn: () => number, nama: string) => {
    try {
      const n = fn();
      setPesan(`${nama} diunduh (${n} pelanggan). Cek folder Unduhan di HP atau komputer.`);
    } catch (e: any) {
      setPesan(`Gagal mengunduh: ${e?.message || 'terjadi kesalahan'}`);
    }
  };

  const baris = (ikon: React.ReactNode, judul: string, desk: string, tombol: string, aksi: () => void) => (
    <div style={{ border: '1px solid var(--glass-border)', borderRadius: '12px', padding: '12px', display: 'flex', gap: '12px', alignItems: 'center', flexWrap: 'wrap' }}>
      <div style={{ flex: '1 1 220px' }}>
        <div style={{ fontWeight: 800, display: 'flex', alignItems: 'center', gap: '8px' }}>{ikon} {judul}</div>
        <div style={{ fontSize: '0.85rem', color: 'var(--text-muted)', marginTop: '2px' }}>{desk}</div>
      </div>
      <button type="button" className="btn btn-primary btn-sm" onClick={aksi}>{tombol}</button>
    </div>
  );

  return (
    <div className="sheet-overlay" onClick={onClose} style={{ zIndex: 1300 }}>
      <div className="sheet" role="dialog" aria-modal="true" aria-labelledby="judul-ekspor" onClick={(e) => e.stopPropagation()}>
        <div className="sheet-header">
          <h2 id="judul-ekspor" className="sheet-title">Ekspor dan backup pelanggan</h2>
          <button type="button" className="icon-btn" aria-label="Tutup" onClick={onClose}><X size={20} aria-hidden="true" /></button>
        </div>
        <p style={{ fontSize: '0.85rem', margin: '0 0 12px' }}>
          {info.jumlah} pelanggan, {info.adaKoordinat} di antaranya punya koordinat peta.
          Berkas memuat nama, nomor HP, alamat, zona, latitude dan longitude, tautan Google Maps, hutang, harga khusus, dan ringkasan pembelian.
        </p>
        <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
          {baris(<FileSpreadsheet size={18} aria-hidden="true" />, 'Excel (.xlsx)', 'Untuk dibuka di Excel atau diunggah ke Google Sheets. Judul kolom terkunci dan ada filter.', 'Unduh Excel', () => jalankan(unduhExcelPelanggan, 'Berkas Excel'))}
          {baris(<FileText size={18} aria-hidden="true" />, 'CSV', 'Teks sederhana. Cocok untuk impor ke Google Sheets (File, Import).', 'Unduh CSV', () => jalankan(unduhCsvPelanggan, 'Berkas CSV'))}
          {baris(<DatabaseBackup size={18} aria-hidden="true" />, 'Backup lengkap (JSON)', 'Semua data pelanggan apa adanya, termasuk harga khusus dan kode tautan pesan pribadi. Untuk disimpan sebagai cadangan.', 'Unduh backup', () => jalankan(unduhBackupPelanggan, 'Berkas backup'))}
        </div>
        {pesan && <p role="status" style={{ margin: '12px 0 0', fontSize: '0.85rem', fontWeight: 600 }}>{pesan}</p>}
        <p style={{ margin: '12px 0 0', fontSize: '0.85rem', color: 'var(--text-muted)' }}>
          Berkas berisi data pribadi pelanggan. Simpan di tempat aman dan jangan dibagikan sembarangan. Pelanggan umum (walk-in) tidak ikut diekspor.
        </p>
      </div>
    </div>
  );
}
