'use client';

import React, { useEffect } from 'react';
import { Kontak, PengaturanDepo, Pesanan, Produk, ZoneOngkir } from '@/lib/types';
import { AppStore } from '@/lib/store';
import { konfirmasi } from '@/lib/dialog';
import { koordinatValid, urlGoogleMaps } from '@/lib/geo';
import { linkWa, normalisasiHp } from '@/lib/telepon';
import { AMBANG_BELI, Frekuensi, INFO_KATEGORI } from '@/lib/sebaran';
import { alamatPelanggan, galonDipinjam, hpPelanggan, pembelianDari, pemakaiNomor, sebutNama, teksTerakhirBeli } from '@/lib/pelanggan';
import { Edit3, MapPin, MessageCircle, X } from 'lucide-react';

// Rincian satu pelanggan, dibuka dengan mengetuk namanya di halaman Pelanggan & Reseller.

interface Props {
  kontak: Kontak;
  kontakList: Kontak[];
  pesananList: Pesanan[];
  zonaList: ZoneOngkir[];
  produkList: Produk[];
  pengaturan: PengaturanDepo;
  frekuensi?: Frekuensi;
  onUbah: () => void;
  onClose: () => void;
}

export default function RincianPelanggan({ kontak: k, kontakList, pesananList, zonaList, produkList, pengaturan, frekuensi: f, onUbah, onClose }: Props) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const rp = (n: number) => AppStore.formatRupiah(n);
  const hutang = k.hutang_saat_ini || 0;
  const batas = k.limit_hutang || 0;
  const galon = galonDipinjam(k, pengaturan.galon_pinjaman_pelanggan);
  const nomor = normalisasiHp(hpPelanggan(k));
  const zona = zonaList.find(z => z.id === k.zona_id);
  const senomor = pemakaiNomor(kontakList, k.no_hp, k.id);
  const beli = pembelianDari(pesananList, [k.id, ...senomor.map(x => x.id)]);
  const ikutBeli = senomor.filter(x => beli.some(p => p.kontak_id === x.id));
  const khusus = Object.entries(k.harga_khusus || {}).filter(([, h]) => h > 0);
  const adaLokasi = koordinatValid(k.lat, k.lng);
  const kategori = f?.kategori || 'belum';
  const penghalang = [hutang > 0 ? `masih berhutang ${rp(hutang)}` : '', galon > 0 ? `masih membawa ${galon} galon depo` : ''].filter(Boolean).join(' dan ');
  const sapaan = kategori === 'lama'
    ? `Halo Kak ${k.nama}, dari ${pengaturan.nama_depo}. Sudah lama tidak pesan air, mau kami antar lagi?`
    : `Halo Kak ${k.nama}, dari ${pengaturan.nama_depo}.`;

  const hapus = async () => {
    const antar = pesananList.filter(p => p.kontak_id === k.id && !['terkirim', 'selesai', 'batal'].includes(p.status_pesanan)).length;
    const isi = `Data pelanggan ini dihapus permanen. Riwayat pesanannya tetap ada.${antar > 0 ? `\n\nPerhatian: ada ${antar} pesanan yang belum diantar. Kurir bisa kehilangan alamatnya.` : ''}`;
    if (!(await konfirmasi({ judul: `Hapus ${k.nama}?`, isi, tombol: 'Hapus', bahaya: true }))) return;
    // Dicek lagi dengan data terbaru: kasir bisa saja baru mencatat hutang atau pinjaman galon
    const terbaru = AppStore.getKontak();
    const kini = terbaru.find(x => x.id === k.id);
    if (kini && ((kini.hutang_saat_ini || 0) > 0 || galonDipinjam(kini, AppStore.getPengaturan().galon_pinjaman_pelanggan) > 0)) {
      alert(`${k.nama} belum bisa dihapus, masih ada hutang atau galon yang dipinjam.`);
      return;
    }
    AppStore.saveKontak(terbaru.filter(x => x.id !== k.id));
    onClose();
    alert(`${k.nama} sudah dihapus.`);
  };

  return (
    <div className="sheet-overlay" onClick={onClose} style={{ zIndex: 1300 }}>
      <div className="sheet" role="dialog" aria-modal="true" aria-labelledby="judul-rincian-pelanggan" onClick={(e) => e.stopPropagation()}>
        <div className="sheet-header">
          <h2 id="judul-rincian-pelanggan" className="sheet-title" style={{ overflowWrap: 'anywhere' }}>{k.nama}</h2>
          <button type="button" className="icon-btn" aria-label="Tutup" onClick={onClose}><X size={20} aria-hidden="true" /></button>
        </div>

        <p style={{ margin: '0 0 12px', fontSize: '0.95rem', color: 'var(--text-2)', overflowWrap: 'anywhere' }}>
          {k.tipe === 'reseller' ? 'Reseller' : 'Pelanggan'}, {hpPelanggan(k) || 'nomor HP belum ada'}
          <br />{alamatPelanggan(k) || 'Alamat belum ada'}
          <br />{zona ? zona.nama_zona : 'Zona belum ada'}{adaLokasi ? '' : ', lokasi di peta belum ada'}
        </p>

        <div className="aksi-pelanggan">
          {nomor && <a className="btn btn-secondary" href={linkWa(nomor, sapaan)} target="_blank" rel="noopener noreferrer"><MessageCircle size={18} aria-hidden="true" /> WhatsApp</a>}
          {adaLokasi && <a className="btn btn-secondary" href={urlGoogleMaps(k.lat as number, k.lng as number)} target="_blank" rel="noopener noreferrer"><MapPin size={18} aria-hidden="true" /> Peta</a>}
          <button type="button" className="btn btn-secondary" onClick={onUbah}><Edit3 size={18} aria-hidden="true" /> Ubah</button>
        </div>

        <ul className="rincian-shift">
          <li><span>Hutang{batas > 0 ? ` (batas ${rp(batas)})` : ''}</span><strong style={{ color: hutang > 0 ? 'var(--c-red)' : undefined }}>{hutang > 0 ? rp(hutang) : batas > 0 ? 'Tidak ada' : 'Tidak boleh berhutang'}</strong></li>
          <li><span>Galon depo yang dipinjam</span><strong>{galon > 0 ? `${galon} galon` : 'Tidak ada'}</strong></li>
          {khusus.length === 0
            ? <li><span>Harga khusus</span><strong>Ikut harga umum</strong></li>
            : khusus.map(([id, h]) => <li key={id}><span>Harga khusus {produkList.find(p => p.id === id)?.nama_produk || 'produk lama'}</span><strong>{rp(h)}</strong></li>)}
        </ul>

        <h3 className="judul-ringkasan" style={{ margin: '16px 0 4px' }}>Pembelian terakhir</h3>
        <p style={{ margin: '0 0 4px', fontSize: '0.85rem', color: 'var(--text-muted)' }}>
          {kategori === 'belum'
            ? 'Belum ada pembelian tercatat. Bisa jadi kasir belum memilih namanya saat transaksi.'
            : `${INFO_KATEGORI[kategori].label}: ${f?.pesananJendela || 0} pesanan dalam ${AMBANG_BELI.jendelaHari} hari terakhir, ${f?.totalPesanan || 0} sejak awal. ${teksTerakhirBeli(f?.terakhir)}.`}
          {ikutBeli.length > 0 ? ` Termasuk pembelian ${sebutNama(ikutBeli)}, karena nomor HP-nya sama.` : ''}
        </p>
        {beli.length > 0 && (
          <ul className="keu-daftar">
            {beli.slice(0, 5).map(p => (
              <li key={p.id}>
                <div>
                  {(p.items || []).filter(Boolean).map(i => `${i.jumlah} ${i.nama_produk}`).join(', ') || 'Pesanan'}
                  <small>{new Date(p.created_at).toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' })}{['terkirim', 'selesai'].includes(p.status_pesanan) ? '' : ', belum diantar'}</small>
                </div>
                <div><strong>{rp(p.total_akhir || 0)}</strong></div>
              </li>
            ))}
          </ul>
        )}

        <div style={{ borderTop: '1px solid var(--glass-border)', marginTop: '16px', paddingTop: '14px' }}>
          {penghalang
            ? <p style={{ margin: 0, fontSize: '0.85rem', color: 'var(--text-muted)' }}>Belum bisa dihapus, karena {penghalang}.</p>
            : <button type="button" className="btn btn-secondary" style={{ width: '100%', color: 'var(--c-red)' }} onClick={hapus}>Hapus pelanggan</button>}
        </div>
      </div>
    </div>
  );
}
