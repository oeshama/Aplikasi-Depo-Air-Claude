'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { Kontak, Pesanan, PengaturanDepo, ZoneOngkir, Produk } from '@/lib/types';
import EksporPelangganSheet from '@/components/EksporPelangganSheet';
import FormPelanggan from '@/components/FormPelanggan';
import RincianPelanggan from '@/components/RincianPelanggan';
import { DaftarBerhutang, DaftarGalonDipinjam } from '@/components/TagihanPelanggan';
import { hitungFrekuensiSemua, kelompokHpGanda } from '@/lib/sebaran';
import { ID_UMUM, alamatPelanggan, cocokCari, dataKurang, galonDipinjam, teksTerakhirBeli } from '@/lib/pelanggan';
import { AppStore } from '@/lib/store';
import { ChevronDown, ChevronRight, Download, Search, UserPlus } from 'lucide-react';

const BARIS = 25;
type Saringan = 'semua' | 'reseller' | 'berhutang' | 'galon' | 'lama' | 'kurang';
const SARINGAN: Saringan[] = ['semua', 'reseller', 'berhutang', 'galon', 'lama', 'kurang'];

export default function AdminKontakPage() {
  const [kontakList, setKontakList] = useState<Kontak[]>([]);
  const [pesananList, setPesananList] = useState<Pesanan[]>([]);
  const [pengaturan, setPengaturan] = useState<PengaturanDepo>(AppStore.getPengaturan());
  const [zonaList, setZonaList] = useState<ZoneOngkir[]>([]);
  const [produkList, setProdukList] = useState<Produk[]>([]);
  const [search, setSearch] = useState('');
  const [tampil, setTampil] = useState(BARIS); // daftar ditambah sedikit demi sedikit supaya HP tidak berat
  const [showEkspor, setShowEkspor] = useState(false);
  const [lihat, setLihat] = useState<Saringan>('semua');
  const [rincianId, setRincianId] = useState<string | null>(null);
  const [form, setForm] = useState<{ id?: string } | null>(null);

  const loadData = () => {
    setKontakList(AppStore.getKontak());
    setPesananList(AppStore.getPesanan());
    setPengaturan(AppStore.getPengaturan());
    setZonaList(AppStore.getZona());
    setProdukList(AppStore.getProduk());
  };

  useEffect(() => {
    loadData();
    // Tautan dari Dashboard membuka langsung satu saringan (?lihat=berhutang)
    const q = new URLSearchParams(window.location.search).get('lihat') as Saringan | null;
    if (q && SARINGAN.includes(q)) setLihat(q);
    const acara = ['depo_kontak_updated', 'depo_pesanan_updated', 'depo_pengaturan_updated', 'depo_zona_updated', 'depo_produk_updated'];
    acara.forEach(a => window.addEventListener(a, loadData));
    return () => acara.forEach(a => window.removeEventListener(a, loadData));
  }, []);

  const frekuensi = useMemo(() => hitungFrekuensiSemua(kontakList, pesananList, produkList), [kontakList, pesananList, produkList]);
  // "Pelanggan Umum" bukan orang, jadi tidak ikut daftar
  const orang = useMemo(() => AppStore.urutkanKontak(kontakList.filter(k => k.id !== ID_UMUM)), [kontakList]);
  const pinjaman = (pengaturan.galon_pinjaman_pelanggan || []).filter(g => (g.jumlah_galon || 0) > 0);
  const ganda = useMemo(() => kelompokHpGanda(kontakList), [kontakList]);

  const kelompok: Record<'semua' | 'reseller' | 'lama' | 'kurang', Kontak[]> = {
    semua: orang,
    reseller: orang.filter(k => k.tipe === 'reseller'),
    // Yang paling baru berhenti ada di atas, karena paling mungkin kembali
    lama: orang.filter(k => frekuensi.get(k.id)?.kategori === 'lama')
      .sort((a, b) => (frekuensi.get(b.id)?.terakhir || '').localeCompare(frekuensi.get(a.id)?.terakhir || '')),
    kurang: orang.filter(k => dataKurang(k, zonaList).length > 0)
  };
  const pilihan: [Saringan, string, number][] = [
    ['semua', 'Semua', orang.length],
    ['reseller', 'Reseller', kelompok.reseller.length],
    ['berhutang', 'Berhutang', kontakList.filter(k => (k.hutang_saat_ini || 0) > 0).length],
    ['galon', 'Galon dipinjam', pinjaman.length],
    ['lama', 'Lama tidak beli', kelompok.lama.length],
    ['kurang', 'Data belum lengkap', kelompok.kurang.length]
  ];
  const daftar = lihat === 'berhutang' || lihat === 'galon' ? null : kelompok[lihat].filter(k => cocokCari(search, k));
  const rincian = kontakList.find(k => k.id === rincianId);
  const tutupForm = () => setForm(null);
  const tutupRincian = () => setRincianId(null);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
      <div className="glass-card animate-fade-in" style={{ padding: '16px 18px' }}>
        <div className="kepala-pelanggan">
          <h1 style={{ fontSize: '1.25rem', fontWeight: 800, lineHeight: 1.2, color: 'var(--text-main)', margin: 0 }}>
            Pelanggan & Reseller
          </h1>
          <button type="button" onClick={() => setForm({})} className="btn btn-primary" aria-label="Tambah pelanggan" style={{ padding: '10px 14px' }}><UserPlus size={18} aria-hidden="true" /> Tambah</button>
        </div>
        <div style={{ position: 'relative', margin: '12px 0' }}>
          <Search size={18} aria-hidden="true" style={{ position: 'absolute', left: '14px', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} />
          <input type="search" className="form-input" aria-label="Cari pelanggan" placeholder="Cari nama, nomor HP, atau alamat" value={search}
            onChange={(e) => { setSearch(e.target.value); setTampil(BARIS); }} style={{ marginBottom: 0, paddingLeft: '42px' }} />
        </div>
        <div className="seg-grid seg-tiga" role="radiogroup" aria-label="Tampilkan">
          {pilihan.map(([id, nama, jumlah]) => (
            <button key={id} type="button" role="radio" aria-checked={lihat === id} className="seg-btn" style={{ fontSize: '0.85rem', lineHeight: 1.25 }} onClick={() => { setLihat(id); setTampil(BARIS); }}>
              {nama}{jumlah > 0 ? ` (${jumlah})` : ''}
            </button>
          ))}
        </div>
      </div>

      {lihat === 'berhutang' && <DaftarBerhutang kontak={kontakList} cari={search} onBuka={setRincianId} />}
      {lihat === 'galon' && <DaftarGalonDipinjam pinjaman={pinjaman} kontak={kontakList} cari={search} onBuka={setRincianId} />}

      {lihat === 'semua' && !search.trim() && ganda.length > 0 && (
        <details className="glass-card opsi-lain" style={{ borderLeft: '4px solid var(--c-amber)' }}>
          <summary><span>{ganda.length} nomor HP dipakai lebih dari satu pelanggan</span></summary>
          <p style={{ fontSize: '0.85rem', color: 'var(--text-muted)', margin: '0 0 8px' }}>
            Pembelian mereka dihitung sebagai satu orang. Kalau memang orang yang sama, simpan satu saja. Ketuk namanya untuk memeriksa.
          </p>
          {ganda.map(g => (
            <div key={g.hp} style={{ borderTop: '1px solid var(--glass-border)', padding: '8px 0' }}>
              <strong style={{ fontSize: '0.95rem' }}>{g.anggota[0].no_hp}</strong>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', marginTop: '6px' }}>
                {g.anggota.map(k => <button key={k.id} type="button" className="btn btn-secondary btn-sm" onClick={() => setRincianId(k.id)}>{k.nama}</button>)}
              </div>
            </div>
          ))}
        </details>
      )}

      {daftar && (
        <section className="glass-card animate-fade-in" aria-label="Daftar pelanggan" style={{ padding: '10px 18px 14px' }}>
          <div className="keu-kepala" style={{ minHeight: '44px' }}>
            <span role="status" style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>{daftar.length} pelanggan{lihat === 'lama' ? ', tidak beli 30 hari terakhir' : ''}</span>
            <button type="button" onClick={() => setShowEkspor(true)} className="btn btn-secondary btn-sm" aria-haspopup="dialog"><Download size={16} aria-hidden="true" /> Ekspor</button>
          </div>
          {daftar.length === 0 ? (
            <p className="keu-kosong" style={{ padding: '10px 0' }}>
              {search.trim() ? 'Tidak ada yang cocok dengan pencarian.' : lihat === 'kurang' ? 'Semua data pelanggan sudah lengkap.' : lihat === 'lama' ? 'Tidak ada pelanggan yang lama tidak beli.' : lihat === 'reseller' ? 'Belum ada reseller.' : 'Belum ada pelanggan. Tekan "Tambah" di atas.'}
            </p>
          ) : (
            <ul className="daftar-pelanggan">
              {daftar.slice(0, tampil).map(k => {
                const hutang = k.hutang_saat_ini || 0;
                const galon = galonDipinjam(k, pinjaman);
                return (
                  <li key={k.id}>
                    <button type="button" aria-haspopup="dialog" onClick={() => setRincianId(k.id)}>
                      <span className="isi">
                        <strong>{k.nama} {k.tipe === 'reseller' && lihat !== 'reseller' && <span className="tanda">Reseller</span>}</strong>
                        {lihat === 'kurang'
                          ? <small style={{ color: 'var(--c-amber)' }}>Belum ada {dataKurang(k, zonaList).join(', ')}</small>
                          : <small>{teksTerakhirBeli(frekuensi.get(k.id)?.terakhir)}{galon > 0 ? `, pinjam ${galon} galon` : ''}</small>}
                        <small className="alamat">{alamatPelanggan(k) || 'Alamat belum ada'}</small>
                      </span>
                      {hutang > 0 && <span className="hutang">Hutang<br />{AppStore.formatRupiah(hutang)}</span>}
                      <ChevronRight size={18} aria-hidden="true" />
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
          {daftar.length > tampil && (
            <button type="button" onClick={() => setTampil(t => t + BARIS)} className="btn btn-secondary" style={{ width: '100%', marginTop: '12px' }}>
              <ChevronDown size={18} aria-hidden="true" /> Tampilkan lagi ({daftar.length - tampil} pelanggan tersisa)
            </button>
          )}
        </section>
      )}

      <EksporPelangganSheet isOpen={showEkspor} onClose={() => setShowEkspor(false)} />
      {rincian && !form && (
        <RincianPelanggan
          key={rincian.id} kontak={rincian} kontakList={kontakList} pesananList={pesananList} zonaList={zonaList} produkList={produkList}
          pengaturan={pengaturan} frekuensi={frekuensi.get(rincian.id)} onUbah={() => setForm({ id: rincian.id })} onClose={tutupRincian}
        />
      )}
      {form && (
        <FormPelanggan
          kontak={form.id ? kontakList.find(k => k.id === form.id) : undefined} kontakList={kontakList} produkList={produkList.filter(p => p.aktif)}
          zonaList={zonaList} pengaturan={pengaturan} onClose={tutupForm} onTersimpan={tutupForm}
        />
      )}
    </div>
  );
}
