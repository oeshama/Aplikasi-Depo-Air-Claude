'use client';

import React, { useEffect } from 'react';

const KUNCI_MUAT_ULANG = 'depo_muat_ulang_error';

// Layar pengganti saat aplikasi gagal tampil: pesan aslinya kelihatan (bisa difoto) dan ada tombol muat ulang.
export default function LayarError({ error }: { error: Error }) {
  const pesan = `${error?.name || 'Error'}: ${error?.message || 'tanpa keterangan'}`;

  useEffect(() => {
    // Berkas versi lama yang sudah tidak ada setelah aplikasi diperbarui: cukup muat ulang sekali
    if (!/ChunkLoadError|Loading chunk|dynamically imported module/i.test(pesan)) return;
    try {
      const terakhir = Number(sessionStorage.getItem(KUNCI_MUAT_ULANG) || 0);
      if (Date.now() - terakhir < 60000) return;
      sessionStorage.setItem(KUNCI_MUAT_ULANG, String(Date.now()));
      window.location.reload();
    } catch { /* biarkan tombol muat ulang dipakai */ }
  }, [pesan]);

  return (
    <div style={{ minHeight: '80vh', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: '14px', padding: '24px', textAlign: 'center', fontFamily: 'sans-serif' }}>
      <strong style={{ fontSize: '1.15rem' }}>Halaman ini gagal dibuka</strong>
      <span>Data Anda tidak dihapus. Tekan tombol di bawah. Kalau masih muncul, foto layar ini dan kirim ke pengelola aplikasi.</span>
      <button type="button" onClick={() => window.location.reload()} style={{ minHeight: '48px', padding: '0 28px', borderRadius: '12px', border: 0, background: '#0369a1', color: '#ffffff', fontWeight: 800, fontSize: '1rem' }}>
        Muat ulang
      </button>
      <code style={{ fontSize: '0.75rem', wordBreak: 'break-word', opacity: 0.8 }}>{pesan.slice(0, 300)}</code>
    </div>
  );
}
