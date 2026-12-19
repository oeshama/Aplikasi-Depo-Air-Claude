'use client';

import React from 'react';
import { AppStore } from '@/lib/store';
import { GalonPinjamanPelanggan, Kontak } from '@/lib/types';
import { linkWa, normalisasiHp } from '@/lib/telepon';
import { cocokCari } from '@/lib/pelanggan';
import { MessageCircle } from 'lucide-react';

// Dua daftar di halaman Pelanggan & Reseller: pelanggan yang berhutang dan galon depo yang sedang dipinjam.

function TombolWa({ hp, teks, label, nama }: { hp?: string; teks: string; label: string; nama: string }) {
  const nomor = normalisasiHp(hp || '');
  if (!nomor) return <small>Nomor HP belum ada</small>;
  return (
    <a className="btn btn-secondary btn-sm" href={linkWa(nomor, teks)} target="_blank" rel="noopener noreferrer" aria-label={`${label} ${nama} lewat WhatsApp`}>
      <MessageCircle size={16} aria-hidden="true" /> {label}
    </a>
  );
}

// Nama yang bisa diketuk untuk membuka rincian pelanggan
function Nama({ nama, onKlik }: { nama: string; onKlik?: () => void }) {
  return onKlik ? <button type="button" className="nama-tombol" onClick={onKlik}>{nama}</button> : <strong style={{ whiteSpace: 'normal' }}>{nama}</strong>;
}

export function DaftarBerhutang({ kontak, cari, onBuka }: { kontak: Kontak[]; cari: string; onBuka?: (id: string) => void }) {
  const fmt = (n: number) => AppStore.formatRupiah(n);
  const semua = kontak.filter(k => (k.hutang_saat_ini || 0) > 0).sort((a, b) => (b.hutang_saat_ini || 0) - (a.hutang_saat_ini || 0));
  const tampil = semua.filter(k => cocokCari(cari, k));
  return (
    <section className="glass-card animate-fade-in" aria-labelledby="judul-berhutang" style={{ padding: '16px 18px' }}>
      <h2 id="judul-berhutang" className="angka-judul">Total hutang pelanggan</h2>
      <div className="keu-total">{fmt(semua.reduce((a, k) => a + (k.hutang_saat_ini || 0), 0))}</div>
      {semua.length > 0 && <p style={{ fontSize: '0.85rem', margin: '0 0 6px' }}>Pelunasan dicatat kasir di POS Kasir.</p>}
      {tampil.length === 0 ? (
        <p className="keu-kosong">{semua.length === 0 ? 'Tidak ada pelanggan yang berhutang.' : 'Tidak ada yang cocok dengan pencarian.'}</p>
      ) : (
        <ul className="keu-daftar">
          {tampil.map(k => {
            const hutang = k.hutang_saat_ini || 0;
            const batas = k.limit_hutang || 0;
            return (
              <li key={k.id}>
                <div>
                  <Nama nama={k.nama} onKlik={onBuka && (() => onBuka(k.id))} />
                  <small>{k.tipe === 'reseller' ? 'Reseller' : 'Pelanggan'}{k.alamat ? `, ${k.alamat}` : ''}</small>
                  {hutang > batas && <small style={{ color: 'var(--c-red)', fontWeight: 600 }}>{batas > 0 ? `Melebihi batas ${fmt(batas)}` : 'Batas hutangnya Rp 0'}</small>}
                </div>
                <div className="keluar-kanan">
                  <strong style={{ color: 'var(--c-red)' }}>{fmt(hutang)}</strong>
                  <TombolWa hp={k.no_hp} nama={k.nama} label="Tagih" teks={`Halo Kak ${k.nama}, mengingatkan tagihan air minum depo sebesar ${fmt(hutang)}. Terima kasih.`} />
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

export function DaftarGalonDipinjam({ pinjaman, kontak, cari, onBuka }: { pinjaman: GalonPinjamanPelanggan[]; kontak: Kontak[]; cari: string; onBuka?: (id: string) => void }) {
  const kontakDari = (g: GalonPinjamanPelanggan) => kontak.find(k => g.kontak_id ? k.id === g.kontak_id : k.nama.trim().toLowerCase() === g.nama_pelanggan.trim().toLowerCase());
  const sejak = (t?: string) => {
    if (!t) return '';
    const d = new Date(t);
    return isNaN(d.getTime()) ? t : d.toLocaleDateString('id-ID', { day: '2-digit', month: 'short', year: 'numeric' });
  };
  const tampil = pinjaman.filter(g => cocokCari(cari, { nama: g.nama_pelanggan, no_hp: kontakDari(g)?.no_hp, alamat: g.catatan })).sort((a, b) => b.jumlah_galon - a.jumlah_galon);
  return (
    <section className="glass-card animate-fade-in" aria-labelledby="judul-galon-pinjam" style={{ padding: '16px 18px' }}>
      <h2 id="judul-galon-pinjam" className="angka-judul">Total galon dipinjam</h2>
      <div className="keu-total">{pinjaman.reduce((a, g) => a + (g.jumlah_galon || 0), 0).toLocaleString('id-ID')} galon</div>
      {tampil.length === 0 ? (
        <p className="keu-kosong">{pinjaman.length === 0 ? 'Tidak ada galon yang sedang dipinjam.' : 'Tidak ada yang cocok dengan pencarian.'}</p>
      ) : (
        <ul className="keu-daftar">
          {tampil.map((g, i) => (
            <li key={g.id || i}>
              <div>
                <Nama nama={g.nama_pelanggan} onKlik={onBuka && kontakDari(g) ? () => onBuka(kontakDari(g)!.id) : undefined} />
                {g.tanggal_pinjam && <small>Sejak {sejak(g.tanggal_pinjam)}</small>}
                {g.catatan && <small>{g.catatan}</small>}
              </div>
              <div className="keluar-kanan">
                <strong>{g.jumlah_galon} galon</strong>
                <TombolWa hp={kontakDari(g)?.no_hp} nama={g.nama_pelanggan} label="Ingatkan" teks={`Halo Kak ${g.nama_pelanggan}, mengingatkan ada ${g.jumlah_galon} galon depo yang masih dipinjam. Mohon dikembalikan bila sudah tidak dipakai. Terima kasih.`} />
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
