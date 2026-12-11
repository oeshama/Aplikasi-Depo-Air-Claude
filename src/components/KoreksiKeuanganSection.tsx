'use client';

import React, { useEffect, useState } from 'react';
import { AppStore } from '@/lib/store';
import { ChevronDown, ChevronUp, Wrench } from 'lucide-react';

// Koreksi owner untuk setoran yang sudah terjadi: batalkan yang dobel atau salah catat.
// Mencakup setoran kasir ke owner (yang sudah diterima) dan setoran kurir ke kasir.
interface Butir {
  id: string;
  jenis: 'kasir' | 'ambil' | 'kurir' | 'keluar';
  waktu: string;
  siapa: string;
  nominal: number;
  catatan?: string;
  dobel: boolean;
  saatTutup?: boolean;
}

const EVENTS = ['depo_setoran_owner_updated', 'depo_setoran_kurir_updated', 'depo_shift_updated', 'depo_pengeluaran_updated'];
const HARI = 14;

export default function KoreksiKeuanganSection() {
  const [, setTick] = useState(0);
  const [buka, setBuka] = useState<boolean>(false);

  useEffect(() => {
    const f = () => setTick(t => t + 1);
    EVENTS.forEach(e => window.addEventListener(e, f));
    return () => EVENTS.forEach(e => window.removeEventListener(e, f));
  }, []);

  const fmt = (n: number) => AppStore.formatRupiah(n);
  const waktu = (iso: string) => new Date(iso).toLocaleString('id-ID', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });

  const batas = Date.now() - HARI * 24 * 3600 * 1000;
  const mentah: Omit<Butir, 'dobel'>[] = [];
  AppStore.getSetoranOwner().forEach(s => {
    if (s.status !== 'diterima' || new Date(s.waktu).getTime() < batas) return;
    mentah.push({
      id: s.id, jenis: s.jenis === 'ambil_owner' ? 'ambil' : 'kasir', waktu: s.waktu,
      siapa: s.jenis === 'ambil_owner' ? 'Diambil owner dari laci' : `Setoran kasir ${s.kasir_nama}`,
      nominal: s.nominal_diterima ?? s.nominal, catatan: s.catatan, saatTutup: s.saat_tutup
    });
  });
  AppStore.getSetoranKurir().forEach(s => {
    if (s.dibatalkan || new Date(s.tanggal).getTime() < batas) return;
    mentah.push({ id: s.id, jenis: 'kurir', waktu: s.tanggal, siapa: `Setoran kurir ${s.kurir_nama}`, nominal: s.nominal, catatan: s.catatan });
  });

  AppStore.getPengeluaran().forEach(p => {
    if (new Date(p.tanggal).getTime() < batas) return;
    const masuk = p.tipe_arus_kas === 'masuk' || p.kategori === 'pengembalian_kasbon';
    mentah.push({
      id: p.id, jenis: 'keluar', waktu: p.tanggal,
      siapa: `${masuk ? 'Uang masuk' : 'Pengeluaran'}: ${p.peruntukan} (${p.kasir_nama})`,
      nominal: p.nominal, catatan: p.catatan
    });
  });

  // Kemungkinan dobel: jenis, orang, jumlah, dan hari yang sama muncul lebih dari satu kali
  const hitung = new Map<string, number>();
  const kunci = (b: Omit<Butir, 'dobel'>) => `${b.jenis}|${b.siapa}|${b.nominal}|${AppStore.tanggalDariIso(b.waktu)}`;
  mentah.forEach(b => hitung.set(kunci(b), (hitung.get(kunci(b)) || 0) + 1));
  const daftar: Butir[] = mentah
    .map(b => ({ ...b, dobel: (hitung.get(kunci(b)) || 0) > 1 }))
    .sort((a, b) => b.waktu.localeCompare(a.waktu))
    .slice(0, 60);
  const jumlahDobel = daftar.filter(b => b.dobel).length;

  const batalkan = (b: Butir) => {
    const peringatan = b.jenis === 'keluar'
      ? `Batalkan "${b.siapa}" sebesar ${fmt(b.nominal)}? Uangnya kembali dihitung di kas dan catatan ini tidak ikut laba atau laporan lagi.`
      : b.jenis === 'kurir'
      ? `Batalkan ${b.siapa} sebesar ${fmt(b.nominal)}? Uangnya kembali tercatat dibawa kurir dan keluar dari kas laci.`
      : `Batalkan ${b.siapa.toLowerCase()} sebesar ${fmt(b.nominal)}? Uangnya kembali dihitung di laci kasir dan keluar dari kas besar.${b.saatTutup ? '\n\nSetoran ini dibuat saat tutup shift. Rekap shift yang sudah ditutup tidak berubah.' : ''}`;
    const alasan = window.prompt(peringatan + '\n\nTulis alasan koreksi (mis. dobel atau salah catat):', '');
    if (alasan === null) return;
    if (!alasan.trim()) { alert('Alasan koreksi wajib diisi.'); return; }
    try {
      if (b.jenis === 'keluar') AppStore.batalkanPengeluaran(b.id, alasan);
      else if (b.jenis === 'kurir') AppStore.koreksiSetoran(b.id, 0, alasan);
      else AppStore.batalkanSetoranDiterima(b.id, alasan);
      alert(b.jenis === 'keluar' ? 'Koreksi tersimpan. Pengeluaran dibatalkan.' : 'Koreksi tersimpan. Setoran dibatalkan.');
    } catch (e: any) {
      alert(e?.message || 'Gagal menyimpan koreksi.');
    }
  };

  const ubahKurir = (b: Butir) => {
    const baru = window.prompt(`Nominal baru untuk ${b.siapa} (sekarang ${fmt(b.nominal)}):`, String(b.nominal));
    if (baru === null) return;
    const n = Number(baru.replace(/[^0-9]/g, ''));
    if (!(n > 0)) { alert('Isi nominal baru yang lebih besar dari Rp 0. Untuk membatalkan, pakai tombol Batalkan.'); return; }
    const alasan = window.prompt('Tulis alasan koreksi:', '');
    if (alasan === null) return;
    if (!alasan.trim()) { alert('Alasan koreksi wajib diisi.'); return; }
    try {
      AppStore.koreksiSetoran(b.id, n, alasan);
      alert('Koreksi tersimpan.');
    } catch (e: any) {
      alert(e?.message || 'Gagal menyimpan koreksi.');
    }
  };

  return (
    <section aria-labelledby="judul-koreksi" style={{ marginBottom: '24px' }}>
      <h2 id="judul-koreksi" style={{ fontSize: '1.05rem', fontWeight: 800, color: 'var(--text-main)', margin: '0 0 8px', display: 'flex', alignItems: 'center', gap: '8px' }}>
        <Wrench size={18} aria-hidden="true" /> Koreksi setoran dan pengeluaran (dobel atau salah catat)
      </h2>
      <div className="glass-card" style={{ padding: '14px' }}>
        <p style={{ fontSize: '0.85rem', color: 'var(--text-muted)', margin: '0 0 10px' }}>
          Untuk membatalkan setoran atau pengeluaran yang sudah tercatat, misalnya karena dobel. Catatan {HARI} hari terakhir.
          {jumlahDobel > 0 && <strong style={{ color: 'var(--c-red)' }}> Ada {jumlahDobel} catatan yang kemungkinan dobel.</strong>}
        </p>
        <button type="button" className="btn btn-secondary" onClick={() => setBuka(v => !v)} aria-expanded={buka} style={{ width: '100%' }}>
          {buka ? <ChevronUp size={18} aria-hidden="true" /> : <ChevronDown size={18} aria-hidden="true" />} {buka ? 'Tutup daftar' : `Buka daftar koreksi (${daftar.length})`}
        </button>
        {buka && (
          <div style={{ marginTop: '12px' }}>
            {daftar.length === 0 ? (
              <p style={{ fontSize: '0.88rem', color: 'var(--text-muted)', margin: 0 }}>Tidak ada catatan dalam {HARI} hari terakhir.</p>
            ) : (
              <ul style={{ margin: 0, padding: 0, listStyle: 'none', display: 'flex', flexDirection: 'column', gap: '8px' }}>
                {daftar.map(b => (
                  <li key={b.id} style={{ border: `1px solid ${b.dobel ? 'var(--c-red)' : 'var(--glass-border)'}`, borderRadius: '12px', padding: '10px 12px', background: b.dobel ? 'rgba(239, 68, 68, 0.08)' : undefined }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', gap: '8px', flexWrap: 'wrap' }}>
                      <strong>{b.siapa}</strong>
                      <strong>{fmt(b.nominal)}</strong>
                    </div>
                    <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>{waktu(b.waktu)}{b.saatTutup ? ' - saat tutup shift' : ''}{b.catatan && !b.saatTutup ? ` - ${b.catatan}` : ''}</div>
                    {b.dobel && <div role="status" style={{ fontSize: '0.78rem', fontWeight: 700, color: 'var(--c-red)', marginTop: '2px' }}>Kemungkinan dobel: ada catatan lain dengan orang, jumlah, dan hari yang sama.</div>}
                    <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', marginTop: '8px' }}>
                      <button type="button" className="btn btn-secondary btn-sm" style={{ color: 'var(--c-red)' }} onClick={() => batalkan(b)}>Batalkan</button>
                      {b.jenis === 'kurir' && <button type="button" className="btn btn-secondary btn-sm" onClick={() => ubahKurir(b)}>Ubah nominal</button>}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
