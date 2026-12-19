'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { Kontak, Pesanan } from '@/lib/types';
import { AppStore } from '@/lib/store';
import { adalahPenjualan } from '@/lib/labaRugi';
import { ID_UMUM, alamatPelanggan, cocokCari, hpPelanggan } from '@/lib/pelanggan';
import { Check, Search, UserPlus, X } from 'lucide-react';

// Memilih pelanggan di kasir dengan mengetik nama, nomor HP, atau alamat.

const MAKS = 30;

interface Props {
  judul: string;
  kontakList: Kontak[];
  pesananList?: Pesanan[];          // kalau diisi, pelanggan yang baru-baru ini membeli tampil di atas
  terpilihId: string;
  hanyaBerhutang?: boolean;         // untuk pembayaran hutang: hanya yang punya hutang
  onPilih: (id: string) => void;
  onBaru?: (ketikan: string) => void;
  onClose: () => void;
}

export default function PilihPelangganSheet({ judul, kontakList, pesananList, terpilihId, hanyaBerhutang, onPilih, onBaru, onClose }: Props) {
  const [cari, setCari] = useState('');

  useEffect(() => {
    // Ditangkap lebih dulu supaya Esc hanya menutup lembar ini, bukan lembar pembayaran di belakangnya
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopImmediatePropagation(); onClose(); } };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [onClose]);

  const umum = hanyaBerhutang ? undefined : kontakList.find(k => k.id === ID_UMUM);
  const orang = useMemo(() => {
    const daftar = kontakList.filter(k => hanyaBerhutang ? (k.hutang_saat_ini || 0) > 0 : k.id !== ID_UMUM);
    return AppStore.urutkanKontak(daftar);
  }, [kontakList, hanyaBerhutang]);

  const terakhir = useMemo(() => {
    const waktu = new Map<string, number>();
    (pesananList || []).forEach(p => {
      if (!adalahPenjualan(p) || !p.kontak_id || p.kontak_id === ID_UMUM) return;
      const t = new Date(p.created_at).getTime();
      if (t > (waktu.get(p.kontak_id) || 0)) waktu.set(p.kontak_id, t);
    });
    return orang.filter(k => waktu.has(k.id)).sort((a, b) => (waktu.get(b.id) || 0) - (waktu.get(a.id) || 0)).slice(0, 5);
  }, [pesananList, orang]);

  const ketik = cari.trim();
  const hasil = useMemo(() => {
    if (!ketik) return orang;
    const awal = ketik.toLowerCase();
    // Nama yang diawali ketikan ditaruh di atas
    const cocok = orang.filter(k => cocokCari(cari, k));
    const depan = cocok.filter(k => k.nama.toLowerCase().startsWith(awal));
    return [...depan, ...cocok.filter(k => !depan.includes(k))];
  }, [orang, cari, ketik]);

  const baris = (k: Kontak) => {
    const hutang = k.hutang_saat_ini || 0;
    const ket = k.id === ID_UMUM ? 'Tanpa nama, tidak tercatat atas nama siapa pun' : [alamatPelanggan(k), hpPelanggan(k)].filter(Boolean).join(', ');
    return (
      <li key={k.id}>
        <button type="button" aria-pressed={k.id === terpilihId} onClick={() => onPilih(k.id)}>
          <span className="isi">
            <strong>{k.nama} {k.tipe === 'reseller' && <span className="tanda">Reseller</span>}</strong>
            {ket && <small>{ket}</small>}
          </span>
          {hutang > 0 && <span className="hutang">Hutang<br />{AppStore.formatRupiah(hutang)}</span>}
          {k.id === terpilihId && <Check size={20} aria-hidden="true" style={{ color: 'var(--c-green)' }} />}
        </button>
      </li>
    );
  };

  return (
    <div className="sheet-overlay" onClick={onClose} style={{ zIndex: 10000 }}>
      <div className="sheet lembar-pilih" role="dialog" aria-modal="true" aria-labelledby="judul-pilih-pelanggan" onClick={(e) => e.stopPropagation()}>
        <div className="sheet-header">
          <h2 id="judul-pilih-pelanggan" className="sheet-title">{judul}</h2>
          <button type="button" className="icon-btn" aria-label="Tutup pilihan pelanggan" onClick={onClose}><X size={20} aria-hidden="true" /></button>
        </div>
        <div style={{ position: 'relative' }}>
          <Search size={18} aria-hidden="true" style={{ position: 'absolute', left: '14px', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} />
          <input type="search" autoFocus autoComplete="off" className="form-input" aria-label="Cari pelanggan" placeholder="Ketik nama, nomor HP, atau alamat" value={cari}
            onChange={(e) => setCari(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); if (ketik && hasil.length === 1) onPilih(hasil[0].id); } }}
            style={{ marginBottom: 0, paddingLeft: '42px' }} />
        </div>

        <div className="isi-pilih">
          {!ketik && umum && <ul className="daftar-pelanggan">{baris(umum)}</ul>}
          {!ketik && terakhir.length > 0 && (
            <>
              <h3 className="angka-judul">Baru-baru ini membeli</h3>
              <ul className="daftar-pelanggan">{terakhir.map(baris)}</ul>
            </>
          )}
          {!ketik && hasil.length > 0 && !hanyaBerhutang && <h3 className="angka-judul">Semua pelanggan</h3>}
          {hasil.length > 0 && <ul className="daftar-pelanggan">{hasil.slice(0, MAKS).map(baris)}</ul>}
          <p role="status" style={{ margin: '10px 0 0', fontSize: '0.85rem', color: 'var(--text-muted)' }}>
            {hasil.length === 0
              ? (ketik ? `"${ketik}" tidak ditemukan.` : hanyaBerhutang ? 'Tidak ada pelanggan yang berhutang.' : 'Belum ada pelanggan terdaftar.')
              : hasil.length > MAKS ? `${hasil.length - MAKS} nama lagi. Ketik namanya supaya cepat ketemu.` : ''}
          </p>
        </div>

        {onBaru && (
          <button type="button" className="btn btn-secondary" style={{ width: '100%', marginTop: '10px', flexShrink: 0 }} onClick={() => onBaru(ketik)}>
            <UserPlus size={18} aria-hidden="true" /> {ketik && hasil.length === 0 ? `Daftarkan "${ketik}"` : 'Pelanggan baru'}
          </button>
        )}
      </div>
    </div>
  );
}
