'use client';

import { mintaTeks } from '@/lib/dialog';
import React, { useState } from 'react';
import { AppStore } from '@/lib/store';
import { LABEL_KATEGORI } from '@/lib/laporan';
import { HasilLabaRugi, adalahBiaya } from '@/lib/labaRugi';
import { FotoMeter, Pengeluaran, ShiftKasir } from '@/lib/types';
import { ChevronDown } from 'lucide-react';
import UangKeluarTerakhir from './UangKeluarTerakhir';

// Isi tab "Kas dan pengeluaran" di dashboard: untung rugi, tunai masuk, uang keluar per jenis, shift kasir, dan daftar pengeluaran.
// Semua mengikuti periode yang dipilih di atas halaman. Uang yang ada sekarang dilihat di Keuangan Owner, bukan di sini.

export interface HitunganShift {
  isShiftBuka: boolean;
  tunaiMasukShift: number;
  kasbonKembaliShift: number;
  kasKeluarShift: number;
  diserahkanOwnerShift: number;
  ekspektasiKasShift: number;
  kasFisikAktualShift: number;
  selisihShift: number;
}

interface Props {
  namaPeriode: string;
  laba: HasilLabaRugi | null; // null = tidak ditampilkan (admin)
  hppPerLiter: number;
  hppPerkiraan: boolean;
  tunaiLangsung: number;
  setoranKurir: number;
  pengeluaran: Pengeluaran[];
  shiftList: ShiftKasir[];
  hitungShift: (s: ShiftKasir) => HitunganShift;
  fotoMeterList: FotoMeter[];
  onLihatFoto: (id: string, isi: { judul: string; gambar: string; info: string }) => void;
  grafik?: React.ReactNode; // grafik penjualan dan uang keluar, paling atas
  semuaPengeluaran?: Pengeluaran[]; // untuk keterangan uang keluar terakhir saat periode kosong
}

const PER_HALAMAN = 10;
const masukBiaya: (p: Pengeluaran) => boolean = adalahBiaya;
const uangMasuk = (p: Pengeluaran) => p.tipe_arus_kas === 'masuk' || p.kategori === 'pengembalian_kasbon';
export const namaSumberKas = (p: Pengeluaran): string => p.sumber_kas === 'kas_besar' ? 'kas besar'
  : p.sumber_kas === 'rekening' ? (p.rekening_id ? AppStore.namaAkun(p.rekening_id) : 'rekening')
    : p.sumber_kas === 'pegangan' ? 'uang pegangan' : 'laci kasir';
const jenisDari = (p: Pengeluaran) => p.kategori || 'lain_lain';
const namaJenis = (k: string) => LABEL_KATEGORI[k] || k.replace(/_/g, ' ');

export default function KasPengeluaran({ namaPeriode, laba, hppPerLiter, hppPerkiraan, tunaiLangsung, setoranKurir, pengeluaran, shiftList, hitungShift, fotoMeterList, onLihatFoto, grafik, semuaPengeluaran }: Props) {
  const [jenis, setJenis] = useState<string>('semua');
  const [tampilShift, setTampilShift] = useState<number>(PER_HALAMAN);
  const [tampilDaftar, setTampilDaftar] = useState<number>(PER_HALAMAN);

  const fmt = (n: number) => AppStore.formatRupiah(n);
  const kurang = (n: number) => (n > 0 ? `-${fmt(n)}` : fmt(0));
  const waktu = (iso: string) => {
    const d = new Date(iso);
    return `${d.toLocaleDateString('id-ID', { day: '2-digit', month: 'short' })}, ${d.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })}`;
  };
  // Jam tutup saja kalau masih di hari yang sama
  const sampai = (buka: string, tutup: string) => (waktu(buka).split(', ')[0] === waktu(tutup).split(', ')[0] ? waktu(tutup).split(', ')[1] : waktu(tutup));

  // Uang keluar per jenis, dari yang terbesar
  const keluar = pengeluaran.filter(p => !uangMasuk(p));
  const totalKeluar = keluar.reduce((a, p) => a + (p.nominal || 0), 0);
  const kasbonKembali = pengeluaran.filter(uangMasuk).reduce((a, p) => a + (p.nominal || 0), 0);
  const peta = new Map<string, number>();
  keluar.forEach(p => peta.set(jenisDari(p), (peta.get(jenisDari(p)) || 0) + (p.nominal || 0)));
  const perJenis = Array.from(peta.entries()).sort((a, b) => b[1] - a[1]);
  const terbesar = perJenis[0]?.[1] || 0;

  // Yang keluar tapi tidak mengurangi laba (air baku sudah dihitung sebagai modal air, kasbon itu piutang, dan seterusnya)
  const bukanBiaya = keluar.filter(p => !masukBiaya(p));
  const totalBukanBiaya = bukanBiaya.reduce((a, p) => a + (p.nominal || 0), 0);
  const jenisBukanBiaya = Array.from(new Set(bukanBiaya.map(p => namaJenis(jenisDari(p)).toLowerCase()))).join(', ');

  // Saringan daftar. Jenis yang tidak ada di periode ini dianggap "Semua".
  const jenisAda = Array.from(new Set(pengeluaran.map(jenisDari)));
  const urutanJenis = [...perJenis.map(([k]) => k), ...jenisAda.filter(k => !peta.has(k))];
  const jenisAktif = jenisAda.includes(jenis) ? jenis : 'semua';
  const daftar = jenisAktif === 'semua' ? pengeluaran : pengeluaran.filter(p => jenisDari(p) === jenisAktif);
  const pilihJenis = (k: string) => { setJenis(k); setTampilDaftar(PER_HALAMAN); };

  const shiftTutup = shiftList.filter(s => s.status === 'tutup');
  const totalSelisih = shiftTutup.reduce((a, s) => a + (s.selisih || 0), 0);
  const teksSelisih = (n: number) => (n === 0 ? 'Pas' : `${n < 0 ? 'Kurang' : 'Lebih'} ${fmt(Math.abs(n))}`);
  const warnaSelisih = (n: number) => (n === 0 ? 'var(--c-green)' : n < 0 ? 'var(--c-red)' : 'var(--c-sky)');

  const batalkan = async (p: Pengeluaran) => {
    const dampak = AppStore.infoBatalPengeluaran(p.id);
    const alasan = await mintaTeks({
      judul: `Batalkan pengeluaran "${p.peruntukan}"?`,
      isi: `Sebesar ${fmt(p.nominal)}. Uangnya dikembalikan ke hitungan kas.${dampak ? '\n\n' + dampak : ''}`,
      label: 'Alasan (mis. tercatat dobel)', tombol: 'Batalkan pengeluaran', bahaya: true
    });
    if (alasan === null) return;
    try {
      AppStore.batalkanPengeluaran(p.id, alasan);
      alert('Pengeluaran dibatalkan.');
    } catch (e: any) {
      alert(e?.message || 'Gagal membatalkan.');
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
      {grafik}
      <div className="rincian-ringkasan">
        {laba && (
          <section className="glass-card" aria-labelledby="judul-laba">
            <h2 id="judul-laba" className="angka-judul">{laba.labaBersih < 0 ? 'Rugi bersih' : 'Laba bersih'} {namaPeriode}</h2>
            <div className="keu-total" style={{ color: laba.labaBersih < 0 ? 'var(--c-red)' : 'var(--c-green)' }}>{fmt(laba.labaBersih)}</div>
            <ul>
              <li>
                <span>Penjualan
                  {laba.omzetMenunggu > 0 && <small>Belum dihitung: {fmt(laba.omzetMenunggu)} masih menunggu antar</small>}
                  {laba.piutangDalamLaba > 0 && <small>Termasuk {fmt(laba.piutangDalamLaba)} yang belum dibayar pelanggan</small>}
                </span>
                <strong>{fmt(laba.omzetLaba)}</strong>
              </li>
              <li>
                <span>Modal air
                  <small>{laba.literLaba.toLocaleString('id-ID')} liter x Rp {hppPerLiter.toLocaleString('id-ID', { maximumFractionDigits: 1 })}{hppPerkiraan ? ' (perkiraan, belum ada pembelian air baku)' : ''}</small>
                </span>
                <strong>{kurang(laba.hpp)}</strong>
              </li>
              <li><span>Biaya operasional</span><strong>{kurang(laba.biayaOperasional)}</strong></li>
              <li>
                <span><b>{laba.labaBersih < 0 ? 'Rugi bersih' : 'Laba bersih'}</b>{laba.omzetLaba > 0 && <small>{laba.marginPersen}% dari penjualan</small>}</span>
                <strong>{fmt(laba.labaBersih)}</strong>
              </li>
            </ul>
          </section>
        )}

        <section className="glass-card" aria-labelledby="judul-keluar">
          <h2 id="judul-keluar" className="angka-judul">Uang keluar {namaPeriode}</h2>
          <div className="keu-total">{fmt(totalKeluar)}</div>
          {perJenis.length === 0 ? (
            semuaPengeluaran ? <UangKeluarTerakhir semua={semuaPengeluaran} formatRupiah={fmt} /> : <p>Belum ada uang keluar.</p>
          ) : (
            <div className="keluar-jenis">
              {perJenis.map(([k, n]) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => { pilihJenis(k); document.getElementById('daftar-pengeluaran')?.scrollIntoView({ behavior: 'smooth', block: 'start' }); }}
                  aria-label={`${namaJenis(k)} ${fmt(n)}, lihat daftarnya`}
                >
                  <span>{namaJenis(k)}{totalKeluar > 0 && <small>{Math.round((n / totalKeluar) * 100)}%</small>}</span><strong>{fmt(n)}</strong>
                  <i aria-hidden="true"><b style={{ width: `${terbesar > 0 ? Math.max(2, (n / terbesar) * 100) : 0}%` }} /></i>
                </button>
              ))}
            </div>
          )}
          {laba && totalBukanBiaya > 0 && (
            <p style={{ fontSize: '0.85rem', marginTop: '10px' }}>{fmt(totalBukanBiaya)} tidak masuk biaya operasional: {jenisBukanBiaya}.</p>
          )}
        </section>

        <section className="glass-card" aria-labelledby="judul-tunai">
          <h2 id="judul-tunai" className="angka-judul">Tunai masuk {namaPeriode}</h2>
          <div className="keu-total">{fmt(tunaiLangsung + setoranKurir + kasbonKembali)}</div>
          <ul>
            <li><span>Dibayar langsung ke kasir</span><strong>{fmt(tunaiLangsung)}</strong></li>
            <li><span>Disetor kurir ke kasir</span><strong>{fmt(setoranKurir)}</strong></li>
            {kasbonKembali > 0 && <li><span>Kasbon karyawan yang dikembalikan</span><strong>{fmt(kasbonKembali)}</strong></li>}
          </ul>
        </section>
      </div>

      <section className="glass-card" aria-labelledby="judul-shift" style={{ padding: '16px 18px' }}>
        <div className="keu-kepala">
          <h2 id="judul-shift" className="judul-ringkasan">Shift kasir {namaPeriode}</h2>
          {shiftTutup.length > 0 && <strong style={{ fontSize: '0.95rem', color: warnaSelisih(totalSelisih), textAlign: 'right' }}>Total: {teksSelisih(totalSelisih).toLowerCase().replace('rp', 'Rp')}</strong>}
        </div>
        {shiftList.length === 0 ? (
          <p className="keu-kosong">Belum ada shift kasir.</p>
        ) : (
          <div className="daftar-shift">
            {shiftList.slice(0, tampilShift).map(s => {
              const h = hitungShift(s);
              const foto = (['awal', 'akhir'] as const).map(j => ({ j, f: fotoMeterList.find(x => x.shift_id === s.id && x.jenis === j) }));
              return (
                <details key={s.id}>
                  <summary>
                    <span className="shift-nama">
                      <strong>{s.kasir_nama || 'Kasir'}</strong>
                      <small>{waktu(s.waktu_buka)} sampai {s.waktu_tutup ? sampai(s.waktu_buka, s.waktu_tutup) : 'sekarang'}</small>
                    </span>
                    <strong style={{ color: h.isShiftBuka ? 'var(--c-sky)' : warnaSelisih(h.selisihShift), textAlign: 'right' }}>{h.isShiftBuka ? 'Berjalan' : teksSelisih(h.selisihShift)}</strong>
                    <ChevronDown size={18} aria-hidden="true" />
                  </summary>
                  <ul className="rincian-shift">
                    <li><span>Modal awal di laci</span><strong>{fmt(s.saldo_awal)}</strong></li>
                    <li><span>Tunai masuk</span><strong>{fmt(h.tunaiMasukShift)}</strong></li>
                    {h.kasbonKembaliShift > 0 && <li><span>Kasbon dikembalikan</span><strong>{fmt(h.kasbonKembaliShift)}</strong></li>}
                    <li><span>Uang keluar dari laci</span><strong>{kurang(h.kasKeluarShift)}</strong></li>
                    {h.diserahkanOwnerShift > 0 && <li><span>Diserahkan ke owner</span><strong>{kurang(h.diserahkanOwnerShift)}</strong></li>}
                    <li><span>Seharusnya ada di laci</span><strong>{fmt(h.ekspektasiKasShift)}</strong></li>
                    {!h.isShiftBuka && <li><span>Uang yang dihitung kasir</span><strong>{fmt(h.kasFisikAktualShift)}</strong></li>}
                  </ul>
                  {foto.some(x => x.f) && (
                    <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', padding: '0 0 12px' }}>
                      {foto.map(({ j, f }) => {
                        if (!f) return null;
                        const meter = j === 'awal' ? s.meter_awal : s.meter_akhir;
                        return (
                          <button
                            key={j}
                            type="button"
                            className="btn btn-secondary btn-sm"
                            onClick={() => onLihatFoto(f.id, {
                              judul: `Meteran ${j} - ${s.kasir_nama || 'Kasir'}`, gambar: f.gambar,
                              info: `${waktu(f.waktu)}${meter !== undefined ? ` - tercatat ${meter.toLocaleString('id-ID')}` : ''}`
                            })}
                          >
                            Foto meter {j}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </details>
              );
            })}
          </div>
        )}
        {shiftList.length > tampilShift && (
          <button type="button" className="btn btn-secondary" style={{ width: '100%', marginTop: '10px' }} onClick={() => setTampilShift(n => n + PER_HALAMAN)}>
            Tampilkan lebih banyak ({tampilShift} dari {shiftList.length})
          </button>
        )}
      </section>

      <section id="daftar-pengeluaran" className="glass-card" aria-labelledby="judul-daftar" style={{ padding: '16px 18px', scrollMarginTop: '90px' }}>
        <div className="keu-kepala">
          <h2 id="judul-daftar" className="judul-ringkasan">Daftar pengeluaran {namaPeriode}</h2>
          <span role="status" style={{ fontSize: '0.85rem', color: 'var(--text-muted)', textAlign: 'right' }}>{daftar.length} catatan</span>
        </div>
        {urutanJenis.length > 1 && (
          <select className="form-input" aria-label="Saring menurut jenis" value={jenisAktif} onChange={(e) => pilihJenis(e.target.value)} style={{ margin: '8px 0 4px', maxWidth: '360px' }}>
            <option value="semua">Semua jenis</option>
            {urutanJenis.map(k => <option key={k} value={k}>{namaJenis(k)}</option>)}
          </select>
        )}
        {daftar.length === 0 ? (
          <p className="keu-kosong">Tidak ada catatan pengeluaran. Untuk tanggal tertentu, tekan &quot;Pilih tanggal&quot; di atas.</p>
        ) : (
          <ul className="keu-daftar">
            {daftar.slice(0, tampilDaftar).map(p => {
              const masuk = uangMasuk(p);
              const liter = p.volume_air_masuk_liter || 0;
              return (
                <li key={p.id}>
                  <div>
                    <span style={{ fontWeight: 600, color: 'var(--text-main)' }}>{p.peruntukan}</span>
                    <small>{waktu(p.tanggal)} - {namaJenis(jenisDari(p))}{p.karyawan_nama ? ` untuk ${p.karyawan_nama}` : ''}</small>
                    <small>{masuk ? 'Masuk ke' : 'Dari'} {namaSumberKas(p)}, dicatat {p.kasir_nama}</small>
                    {p.kategori === 'pembelian_air_baku' && liter > 0 && (
                      <small>
                        {liter.toLocaleString('id-ID')} liter, Rp {((p.nominal || 0) / liter).toLocaleString('id-ID', { maximumFractionDigits: 1 })} per liter{p.nama_vendor_pengirim ? `, dari ${p.nama_vendor_pengirim}` : ''}
                        {p.tips_sopir_pengirim ? `, termasuk tips sopir ${fmt(p.tips_sopir_pengirim)}` : ''}
                      </small>
                    )}
                    {p.catatan && <small>Catatan: {p.catatan}</small>}
                  </div>
                  <div className="keluar-kanan">
                    <strong style={{ color: masuk ? 'var(--c-green)' : 'var(--c-red)' }}>{masuk ? '+' : '-'}{fmt(p.nominal)}</strong>
                    <button type="button" className="btn btn-secondary btn-sm" aria-label={`Batalkan pengeluaran ${p.peruntukan}`} onClick={() => batalkan(p)}>Batalkan</button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
        {daftar.length > tampilDaftar && (
          <button type="button" className="btn btn-secondary" style={{ width: '100%', marginTop: '10px' }} onClick={() => setTampilDaftar(n => n + PER_HALAMAN)}>
            Tampilkan lebih banyak ({tampilDaftar} dari {daftar.length})
          </button>
        )}
      </section>
    </div>
  );
}
