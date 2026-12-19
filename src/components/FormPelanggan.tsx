'use client';

import React, { useEffect, useState } from 'react';
import { Kontak, PengaturanDepo, Produk, TipeKontak, ZoneOngkir } from '@/lib/types';
import { AppStore } from '@/lib/store';
import { konfirmasi } from '@/lib/dialog';
import { koordinatValid } from '@/lib/geo';
import { normalisasiHp } from '@/lib/telepon';
import { alamatPelanggan, hpPelanggan, pemakaiNomor, sebutNama } from '@/lib/pelanggan';
import ZonaSelect from '@/components/ZonaSelect';
import LokasiField from '@/components/LokasiField';
import { X } from 'lucide-react';

// Formulir tambah dan ubah pelanggan. Yang selalu tampil hanya nama, nomor HP, alamat, dan zona.

interface Props {
  kontak?: Kontak;            // kosong = pelanggan baru
  kontakList: Kontak[];
  produkList: Produk[];       // produk yang aktif
  zonaList: ZoneOngkir[];
  pengaturan: PengaturanDepo;
  onClose: () => void;
  onTersimpan: (id: string) => void;
}

export default function FormPelanggan({ kontak, kontakList, produkList, zonaList, pengaturan, onClose, onTersimpan }: Props) {
  const [awal] = useState(() => ({
    nama: kontak?.nama || '',
    no_hp: kontak ? hpPelanggan(kontak) : '',
    alamat: kontak ? alamatPelanggan(kontak) : '',
    zona_id: kontak?.zona_id || '',
    tipe: (kontak?.tipe || 'pelanggan') as TipeKontak,
    limit: kontak?.limit_hutang ? String(kontak.limit_hutang) : '',
    lat: kontak?.lat, lng: kontak?.lng, alamat_maps: kontak?.alamat_maps || '',
    // Isian harga dimulai dari harga umum; hanya yang berbeda disimpan sebagai harga khusus
    harga: Object.fromEntries(produkList.map(p => [p.id, String((kontak?.harga_khusus?.[p.id] || 0) > 0 ? kontak!.harga_khusus![p.id] : p.harga_tempat)])) as Record<string, string>
  }));
  const [f, setF] = useState(awal);
  const [sibuk, setSibuk] = useState(false);
  const isi = (x: Partial<typeof awal>) => setF(s => ({ ...s, ...x }));
  const baru = !kontak;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const senomor = pemakaiNomor(kontakList, f.no_hp, kontak?.id);
  const nomorGanjil = f.no_hp.trim() !== '' && !normalisasiHp(f.no_hp);
  const khusus = produkList.filter(p => Number(f.harga[p.id]) > 0 && Number(f.harga[p.id]) !== p.harga_tempat);
  const limit = Math.max(0, Number(f.limit) || 0);
  const ringkas = [
    f.tipe === 'reseller' ? 'Reseller' : 'Pelanggan',
    koordinatValid(f.lat, f.lng) ? 'lokasi sudah ada' : 'belum ada lokasi',
    khusus.length > 0 ? `${khusus.length} harga khusus` : 'harga umum',
    limit > 0 ? `batas hutang ${AppStore.formatRupiah(limit)}` : 'tidak boleh berhutang'
  ].join(', ');

  const simpan = async (e: React.FormEvent) => {
    e.preventDefault();
    if (sibuk) return;
    const nama = f.nama.trim();
    if (!nama) { alert('Isi nama pelanggan dulu.'); return; }
    if (!zonaList.some(z => z.id === f.zona_id && z.aktif)) { alert('Pilih zona ongkir pelanggan dulu.'); return; }
    if (senomor.length > 0 && f.no_hp !== awal.no_hp) {
      setSibuk(true);
      const lanjut = await konfirmasi({ judul: `Nomor ini sudah dipakai ${sebutNama(senomor)}`, isi: 'Kalau orangnya sama, tidak perlu didaftarkan lagi.\nKalau memang satu nomor dipakai bersama, misalnya sekeluarga, boleh disimpan.', tombol: 'Tetap simpan' });
      setSibuk(false);
      if (!lanjut) return;
    }

    const hargaKhusus = () => {
      // Harga khusus produk yang sedang tidak aktif tidak tampil di formulir, jadi dipertahankan
      const hasil: Record<string, number> = {};
      Object.entries(kontak?.harga_khusus || {}).forEach(([id, h]) => { if (!produkList.some(p => p.id === id)) hasil[id] = h; });
      khusus.forEach(p => { hasil[p.id] = Number(f.harga[p.id]); });
      return Object.keys(hasil).length > 0 ? hasil : undefined;
    };
    // Hanya yang diubah di formulir ini yang ditulis, supaya lokasi dari kurir atau hutang dari kasir
    // yang masuk selama formulir terbuka tidak tertimpa data lama
    const ubahan: Partial<Kontak> = {};
    if (baru || nama !== awal.nama) ubahan.nama = nama;
    if (baru || f.tipe !== awal.tipe) ubahan.tipe = f.tipe;
    if (baru || f.no_hp !== awal.no_hp) ubahan.no_hp = f.no_hp.trim() || '-';
    if (baru || f.alamat !== awal.alamat) ubahan.alamat = f.alamat.trim() || '-';
    if (baru || f.zona_id !== awal.zona_id) ubahan.zona_id = f.zona_id;
    if (baru || f.limit !== awal.limit) ubahan.limit_hutang = limit;
    if (baru || f.lat !== awal.lat || f.lng !== awal.lng || f.alamat_maps !== awal.alamat_maps) {
      ubahan.lat = f.lat; ubahan.lng = f.lng; ubahan.alamat_maps = f.alamat_maps || undefined;
    }
    if (baru || JSON.stringify(f.harga) !== JSON.stringify(awal.harga)) ubahan.harga_khusus = hargaKhusus();

    const terbaru = AppStore.getKontak();
    const id = kontak?.id || `kt-${Date.now()}`;
    if (kontak && !terbaru.some(k => k.id === id)) { alert('Pelanggan ini sudah dihapus dari perangkat lain.'); onClose(); return; }
    AppStore.saveKontak(kontak
      ? terbaru.map(k => k.id === id ? { ...k, ...ubahan } : k)
      : [{ ...(ubahan as Kontak), id, hutang_saat_ini: 0, aktif: true }, ...terbaru]);
    onTersimpan(id);
    alert(baru ? `${nama} sudah ditambahkan.` : `Data ${nama} sudah disimpan.`);
  };

  return (
    <div className="sheet-overlay" style={{ zIndex: 1300 }}>
      <div className="sheet" role="dialog" aria-modal="true" aria-labelledby="judul-form-pelanggan">
        <div className="sheet-header">
          <h2 id="judul-form-pelanggan" className="sheet-title">{baru ? 'Pelanggan baru' : 'Ubah data pelanggan'}</h2>
          <button type="button" className="icon-btn" aria-label="Tutup" onClick={onClose}><X size={20} aria-hidden="true" /></button>
        </div>

        <form onSubmit={simpan} style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
          <div className="form-group">
            <label className="form-label" htmlFor="fp-nama">Nama orang atau toko</label>
            <input id="fp-nama" type="text" className="form-input" value={f.nama} onChange={(e) => isi({ nama: e.target.value })} placeholder="Contoh: Pak Hendra" required />
          </div>

          <div className="form-group">
            <label className="form-label" htmlFor="fp-hp">Nomor HP / WhatsApp</label>
            <input id="fp-hp" type="tel" className="form-input" value={f.no_hp} onChange={(e) => isi({ no_hp: e.target.value })} placeholder="08..." required={baru || awal.no_hp !== ''} aria-describedby="fp-hp-ket" />
            <span id="fp-hp-ket" role="status" style={{ fontSize: '0.85rem', color: 'var(--c-amber)' }}>
              {senomor.length > 0 ? `Nomor ini sudah dipakai ${sebutNama(senomor)}.` : nomorGanjil ? 'Nomornya belum lengkap atau salah ketik.' : ''}
            </span>
          </div>

          <div className="form-group">
            <label className="form-label" htmlFor="fp-alamat">Alamat</label>
            <textarea id="fp-alamat" className="form-textarea" rows={2} value={f.alamat} onChange={(e) => isi({ alamat: e.target.value })} placeholder="Jl. Merpati No..." required={baru || awal.alamat !== ''} />
          </div>

          <ZonaSelect value={f.zona_id} onChange={(zona_id) => isi({ zona_id })} id="fp-zona" wajib />

          <details className="opsi-lain">
            <summary>
              <span>Pengaturan lain<small>{ringkas}</small></span>
            </summary>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '14px', paddingBottom: '14px' }}>
              <div className="form-group">
                <label className="form-label" htmlFor="fp-tipe">Jenis</label>
                <select id="fp-tipe" value={f.tipe} onChange={(e) => isi({ tipe: e.target.value as TipeKontak })} className="form-select">
                  <option value="pelanggan">Pelanggan rumah tangga</option>
                  <option value="reseller">Reseller / toko</option>
                </select>
              </div>

              <div className="form-group">
                <div className="form-label">Lokasi di peta</div>
                <LokasiField
                  idDasar="lokasi-kontak" lat={f.lat} lng={f.lng}
                  depoLat={pengaturan.lokasi_depo_lat} depoLng={pengaturan.lokasi_depo_lng}
                  onChange={(lat, lng) => isi(lat === undefined ? { lat, lng, alamat_maps: '' } : { lat, lng })}
                  onTautan={(alamat_maps) => isi({ alamat_maps })}
                />
              </div>

              <div className="form-group">
                <label className="form-label" htmlFor="fp-limit">Batas hutang (Rp)</label>
                <input id="fp-limit" type="number" inputMode="numeric" min="0" className="form-input" value={f.limit} onChange={(e) => isi({ limit: e.target.value })} placeholder="0" />
                <span style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>Kosong atau 0 artinya tidak boleh berhutang.</span>
              </div>

              <fieldset style={{ border: 0, margin: 0, padding: 0, minWidth: 0 }}>
                <legend className="form-label" style={{ padding: 0 }}>Harga khusus</legend>
                <p style={{ fontSize: '0.85rem', color: 'var(--text-muted)', margin: '0 0 10px' }}>Ganti hanya yang berbeda dari harga umum. Kasir memakainya otomatis saat pelanggan ini dipilih.</p>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                  {produkList.map(p => {
                    const beda = khusus.some(x => x.id === p.id);
                    return (
                      <div key={p.id} style={{ display: 'flex', alignItems: 'center', gap: '10px', justifyContent: 'space-between' }}>
                        <label htmlFor={`harga-${p.id}`} style={{ flex: 1, minWidth: 0, fontSize: '0.95rem' }}>
                          <span style={{ display: 'block', fontWeight: 600 }}>{p.nama_produk}</span>
                          <span style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>Harga umum {AppStore.formatRupiah(p.harga_tempat)}</span>
                        </label>
                        <input id={`harga-${p.id}`} type="number" inputMode="numeric" min="0" className="form-input" value={f.harga[p.id] ?? ''}
                          onChange={(e) => isi({ harga: { ...f.harga, [p.id]: e.target.value } })}
                          style={{ width: '120px', flexShrink: 0, borderColor: beda ? 'var(--c-primary)' : undefined, fontWeight: beda ? 700 : undefined }} />
                      </div>
                    );
                  })}
                  {khusus.length > 0 && (
                    <button type="button" className="btn btn-secondary btn-sm" style={{ alignSelf: 'flex-start' }} onClick={() => isi({ harga: Object.fromEntries(produkList.map(p => [p.id, String(p.harga_tempat)])) })}>
                      Kembalikan semua ke harga umum
                    </button>
                  )}
                </div>
              </fieldset>
            </div>
          </details>

          <div style={{ display: 'flex', gap: '8px' }}>
            <button type="button" onClick={onClose} className="btn btn-secondary" style={{ flex: 1 }}>Batal</button>
            <button type="submit" className="btn btn-success" style={{ flex: 2 }} disabled={sibuk}>{baru ? 'Tambah pelanggan' : 'Simpan'}</button>
          </div>
        </form>
      </div>
    </div>
  );
}
