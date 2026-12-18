'use client';

import React, { useEffect, useRef, useState } from 'react';
import { pasangPenampil, PermintaanDialog } from '@/lib/dialog';

// Menggambar kotak tanya dari lib/dialog (konfirmasi dan isian alasan/nominal).
export default function DialogHost() {
  const [p, setP] = useState<PermintaanDialog | null>(null);
  const [isi, setIsi] = useState('');
  const [salah, setSalah] = useState('');
  const kolom = useRef<HTMLTextAreaElement & HTMLInputElement>(null);
  const tombolKembali = useRef<HTMLButtonElement>(null);
  const asal = useRef<HTMLElement | null>(null);

  useEffect(() => {
    pasangPenampil(baru => {
      asal.current = document.activeElement as HTMLElement | null;
      setIsi(baru.data.awal || '');
      setSalah('');
      setP(baru);
    });
    return () => pasangPenampil(null);
  }, []);

  const tutup = (jawab: string | null) => {
    if (!p) return;
    p.selesai(jawab);
    setP(null);
    asal.current?.focus?.({ preventScroll: true });
  };
  const tutupRef = useRef(tutup);
  tutupRef.current = tutup;

  useEffect(() => {
    if (!p) return;
    (p.jenis === 'teks' ? kolom.current : tombolKembali.current)?.focus();
    // Ditangkap lebih dulu supaya Esc hanya menutup kotak ini, bukan lembar di belakangnya
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.stopImmediatePropagation();
      tutupRef.current(null);
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [p]);

  if (!p) return null;
  const { judul, isi: penjelasan, label, tombol, bahaya, wajib, contoh, angka } = p.data;

  const kirim = (e: React.FormEvent) => {
    e.preventDefault();
    if (p.jenis === 'teks' && wajib && !isi.trim()) {
      setSalah(wajib);
      kolom.current?.focus();
      return;
    }
    tutup(p.jenis === 'teks' ? isi : 'ya');
  };
  const propKolom = {
    id: 'isian-dialog', ref: kolom, className: 'form-input', value: isi, placeholder: contoh,
    'aria-invalid': !!salah, 'aria-describedby': salah ? 'salah-dialog' : undefined,
    onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => { setIsi(e.target.value); setSalah(''); },
  };

  return (
    <div className="sheet-overlay no-print" style={{ zIndex: 20000 }}>
      <form className="sheet" role="alertdialog" aria-modal="true" aria-labelledby="judul-dialog" aria-describedby={penjelasan ? 'isi-dialog' : undefined} onSubmit={kirim} style={{ maxWidth: '460px' }}>
        <h2 id="judul-dialog" className="sheet-title">{judul}</h2>
        {penjelasan && <p id="isi-dialog" style={{ margin: '8px 0 0', whiteSpace: 'pre-line', color: 'var(--text-muted)', fontSize: '0.95rem', lineHeight: 1.5 }}>{penjelasan}</p>}
        {p.jenis === 'teks' && (
          <div className="form-group" style={{ margin: '14px 0 0' }}>
            <label className="form-label" htmlFor="isian-dialog">{label}</label>
            {angka
              ? <input {...propKolom} inputMode="numeric" autoComplete="off" />
              : <textarea {...propKolom} rows={2} />}
            {salah && <div id="salah-dialog" role="alert" style={{ color: 'var(--c-red)', fontSize: '0.85rem', fontWeight: 600 }}>{salah}</div>}
          </div>
        )}
        <div style={{ display: 'flex', gap: '10px', marginTop: '18px' }}>
          <button ref={tombolKembali} type="button" data-tutup className="btn btn-secondary" style={{ flex: 1 }} onClick={() => tutup(null)}>Kembali</button>
          <button type="submit" className={`btn ${bahaya ? 'btn-danger' : 'btn-primary'}`} style={{ flex: 1.4 }}>{tombol || 'Lanjutkan'}</button>
        </div>
      </form>
    </div>
  );
}
