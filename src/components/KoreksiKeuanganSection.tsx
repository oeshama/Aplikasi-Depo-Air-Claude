'use client';

import { mintaTeks } from '@/lib/dialog';
import React, { useEffect, useState } from 'react';
import { AppStore } from '@/lib/store';
import { ChevronDown, ChevronUp, Wrench } from 'lucide-react';

// Koreksi owner untuk catatan uang yang sudah terjadi: batalkan yang dobel atau salah catat.
// Mencakup setoran kasir/kurir, pengeluaran, serta catatan kas besar dan rekening
// (modal untuk laci, uang pegangan kasir, setor/tarik bank, transfer antar rekening, tambah modal, prive, koreksi saldo).
type Jenis = 'kasir' | 'ambil' | 'kurir' | 'keluar' | 'mutasi' | 'pegangan';

interface Butir {
  id: string;
  jenis: Jenis;
  waktu: string;
  siapa: string;
  nominal: number;
  catatan?: string;
  dobel: boolean;
  saatTutup?: boolean;
  terkunci?: string; // alasan tidak bisa dibatalkan di sini
}

const EVENTS = ['depo_setoran_owner_updated', 'depo_setoran_kurir_updated', 'depo_shift_updated', 'depo_pengeluaran_updated',
  'depo_mutasi_keuangan_updated', 'depo_uang_pegangan_updated'];
const PRESET = [14, 30, 90, 365];
const PER_HALAMAN = 40;

const LABEL_MUTASI: Record<string, string> = {
  tambah_modal: 'Tambah modal', prive: 'Prive (diambil pribadi)', setor_bank: 'Setor tunai ke bank', tarik_bank: 'Tarik tunai dari bank',
  transfer_rekening: 'Transfer antar rekening', modal_laci: 'Modal untuk laci kasir', koreksi: 'Koreksi saldo'
};

export default function KoreksiKeuanganSection({ onJumlahDobel }: { onJumlahDobel?: (n: number) => void }) {
  const [, setTick] = useState(0);
  const [buka, setBuka] = useState<boolean>(false);
  const [hari, setHari] = useState<number>(14);
  const [dari, setDari] = useState<string>('');
  const [sampai, setSampai] = useState<string>('');
  const [tampil, setTampil] = useState<number>(PER_HALAMAN);

  useEffect(() => {
    const f = () => setTick(t => t + 1);
    EVENTS.forEach(e => window.addEventListener(e, f));
    return () => EVENTS.forEach(e => window.removeEventListener(e, f));
  }, []);

  const fmt = (n: number) => AppStore.formatRupiah(n);
  const waktu = (iso: string) => new Date(iso).toLocaleString('id-ID', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });

  // Rentang: tanggal yang dipilih, atau N hari terakhir
  const pilihTanggal = !!(dari || sampai);
  const batasAwal = AppStore.tanggalDariIso(new Date(Date.now() - (hari - 1) * 24 * 3600 * 1000).toISOString());
  const dalamRentang = (iso: string) => {
    const t = AppStore.tanggalDariIso(iso);
    if (pilihTanggal) return (!dari || t >= dari) && (!sampai || t <= sampai);
    return t >= batasAwal;
  };
  const teksRentang = pilihTanggal ? `${dari || 'awal'} s/d ${sampai || 'sekarang'}` : `${hari} hari terakhir`;

  const mentah: Omit<Butir, 'dobel'>[] = [];
  AppStore.getSetoranOwner().forEach(s => {
    if (s.status !== 'diterima' || !dalamRentang(s.waktu)) return;
    mentah.push({
      id: s.id, jenis: s.jenis === 'ambil_owner' ? 'ambil' : 'kasir', waktu: s.waktu,
      siapa: s.jenis === 'ambil_owner' ? 'Diambil owner dari laci' : `Setoran kasir ${s.kasir_nama}`,
      nominal: s.nominal_diterima ?? s.nominal, catatan: s.catatan, saatTutup: s.saat_tutup
    });
  });
  AppStore.getSetoranKurir().forEach(s => {
    if (s.dibatalkan || !dalamRentang(s.tanggal)) return;
    mentah.push({ id: s.id, jenis: 'kurir', waktu: s.tanggal, siapa: `Setoran kurir ${s.kurir_nama}`, nominal: s.nominal, catatan: s.catatan });
  });
  AppStore.getPengeluaran().forEach(p => {
    if (!dalamRentang(p.tanggal)) return;
    const masuk = p.tipe_arus_kas === 'masuk' || p.kategori === 'pengembalian_kasbon';
    mentah.push({
      id: p.id, jenis: 'keluar', waktu: p.tanggal,
      siapa: `${masuk ? 'Uang masuk' : 'Pengeluaran'}: ${p.peruntukan} (${p.kasir_nama})`,
      nominal: p.nominal, catatan: p.catatan
    });
  });
  // Catatan kas besar dan rekening. Transaksi dua sisi tampil satu baris (sisi uang keluar).
  const mutasiAktif = AppStore.getMutasiKeuangan();
  mutasiAktif.forEach(m => {
    if (m.jenis === 'saldo_awal' || !dalamRentang(m.waktu)) return;
    if (m.pasangan_id && m.arah === 'masuk') return;
    let siapa = LABEL_MUTASI[m.jenis] || m.jenis;
    if (m.pasangan_id) {
      const sisi = mutasiAktif.find(x => x.pasangan_id === m.pasangan_id && x.arah === 'masuk');
      siapa += `: ${AppStore.namaAkun(m.akun)} ke ${sisi ? AppStore.namaAkun(sisi.akun) : '?'}`;
    } else if (m.jenis === 'koreksi') {
      siapa += ` ${AppStore.namaAkun(m.akun)} (${m.arah === 'masuk' ? 'menambah' : 'mengurangi'})`;
    } else if (m.jenis !== 'modal_laci') {
      siapa += ` (${AppStore.namaAkun(m.akun)})`;
    }
    mentah.push({
      id: m.id, jenis: 'mutasi', waktu: m.waktu, siapa, nominal: m.nominal, catatan: m.keterangan,
      terkunci: m.jenis === 'modal_laci' && m.dipakai ? 'Sudah dipakai sebagai modal awal shift kasir' : undefined
    });
  });
  AppStore.getUangPegangan().forEach(x => {
    if (x.status !== 'diterima' || !dalamRentang(x.diterima_at || x.waktu)) return;
    mentah.push({
      id: x.id, jenis: 'pegangan', waktu: x.diterima_at || x.waktu,
      siapa: x.jenis === 'beri' ? `Uang pegangan ke ${x.kasir_nama}` : `Sisa uang pegangan dari ${x.kasir_nama}`,
      nominal: x.nominal, catatan: x.tujuan
    });
  });

  // Kemungkinan dobel: jenis, orang, jumlah, dan hari yang sama muncul lebih dari satu kali
  const hitung = new Map<string, number>();
  const kunci = (b: Omit<Butir, 'dobel'>) => `${b.jenis}|${b.siapa}|${b.nominal}|${AppStore.tanggalDariIso(b.waktu)}`;
  mentah.forEach(b => hitung.set(kunci(b), (hitung.get(kunci(b)) || 0) + 1));
  const semua: Butir[] = mentah
    .map(b => ({ ...b, dobel: (hitung.get(kunci(b)) || 0) > 1 }))
    .sort((a, b) => b.waktu.localeCompare(a.waktu));
  const daftar = semua.slice(0, tampil);
  const jumlahDobel = semua.filter(b => b.dobel).length;

  const batalkan = async (b: Butir) => {
    let peringatan: string;
    if (b.jenis === 'keluar') { const dampak = AppStore.infoBatalPengeluaran(b.id); peringatan = `Batalkan "${b.siapa}" sebesar ${fmt(b.nominal)}? Uangnya kembali dihitung di kas dan catatan ini tidak ikut laba atau laporan lagi.${dampak ? '\n\n' + dampak : ''}`; }
    else if (b.jenis === 'kurir') peringatan = `Batalkan ${b.siapa} sebesar ${fmt(b.nominal)}? Uangnya kembali tercatat dibawa kurir dan keluar dari kas laci.`;
    else if (b.jenis === 'mutasi') peringatan = `Batalkan "${b.siapa}" sebesar ${fmt(b.nominal)}? Saldo kas besar atau rekening kembali seperti sebelum catatan ini. Kalau transaksi dua sisi, kedua sisinya dibatalkan.`;
    else if (b.jenis === 'pegangan') peringatan = `Batalkan "${b.siapa}" sebesar ${fmt(b.nominal)}? Saldo kas besar dan uang pegangan kasir kembali seperti sebelum catatan ini.`;
    else peringatan = `Batalkan ${b.siapa.toLowerCase()} sebesar ${fmt(b.nominal)}? Uangnya kembali dihitung di laci kasir dan keluar dari kas besar.${b.saatTutup ? '\n\nSetoran ini dibuat saat tutup shift. Rekap shift yang sudah ditutup tidak berubah.' : ''}`;
    const alasan = await mintaTeks({ judul: 'Batalkan catatan ini?', isi: peringatan, label: 'Alasan koreksi (mis. dobel atau salah catat)', wajib: 'Alasan koreksi wajib diisi.', tombol: 'Batalkan catatan', bahaya: true });
    if (alasan === null) return;
    if (!alasan.trim()) { alert('Alasan koreksi wajib diisi.'); return; }
    try {
      if (b.jenis === 'keluar') AppStore.batalkanPengeluaran(b.id, alasan);
      else if (b.jenis === 'kurir') AppStore.koreksiSetoran(b.id, 0, alasan);
      else if (b.jenis === 'mutasi') AppStore.batalkanMutasi(b.id, alasan);
      else if (b.jenis === 'pegangan') AppStore.batalkanUangPeganganDiterima(b.id, alasan);
      else AppStore.batalkanSetoranDiterima(b.id, alasan);
      alert('Koreksi tersimpan. Catatan dibatalkan.');
    } catch (e: any) {
      alert(e?.message || 'Gagal menyimpan koreksi.');
    }
  };

  const ubahKurir = async (b: Butir) => {
    const baru = await mintaTeks({ judul: 'Ubah nominal setoran', isi: `${b.siapa}, sekarang ${fmt(b.nominal)}.`, label: 'Nominal baru (Rp)', awal: String(b.nominal), angka: true, wajib: 'Isi nominal barunya dulu.', tombol: 'Lanjut' });
    if (baru === null) return;
    const n = Number(baru.replace(/[^0-9]/g, ''));
    if (!(n > 0)) { alert('Isi nominal baru yang lebih besar dari Rp 0. Untuk membatalkan, pakai tombol Batalkan.'); return; }
    const alasan = await mintaTeks({ judul: `Ubah menjadi ${fmt(n)}`, label: 'Alasan koreksi', wajib: 'Alasan koreksi wajib diisi.', tombol: 'Simpan koreksi' });
    if (alasan === null) return;
    if (!alasan.trim()) { alert('Alasan koreksi wajib diisi.'); return; }
    try {
      AppStore.koreksiSetoran(b.id, n, alasan);
      alert('Koreksi tersimpan.');
    } catch (e: any) {
      alert(e?.message || 'Gagal menyimpan koreksi.');
    }
  };

  useEffect(() => { onJumlahDobel?.(jumlahDobel); }, [jumlahDobel, onJumlahDobel]);

  const pilihPreset = (n: number) => { setHari(n); setDari(''); setSampai(''); setTampil(PER_HALAMAN); };

  return (
    <section className="glass-card" aria-labelledby="judul-koreksi" style={{ padding: '16px 18px', marginBottom: '16px' }}>
      <h2 id="judul-koreksi" className="judul-ringkasan">
        <Wrench size={18} aria-hidden="true" /> Koreksi catatan yang dobel atau salah
      </h2>
      <div>
        <p style={{ fontSize: '0.85rem', color: 'var(--text-muted)', margin: '0 0 10px' }}>
          Untuk membatalkan catatan uang yang sudah tercatat, misalnya karena dobel atau salah: setoran, pengeluaran, modal untuk laci, uang pegangan kasir, setor atau tarik bank, transfer antar rekening, dan koreksi saldo. Rentang: {teksRentang}.
          {jumlahDobel > 0 && <strong style={{ color: 'var(--c-red)' }}> Ada {jumlahDobel} catatan yang kemungkinan dobel.</strong>}
        </p>
        <button type="button" className="btn btn-secondary" onClick={() => setBuka(v => !v)} aria-expanded={buka} style={{ width: '100%' }}>
          {buka ? <ChevronUp size={18} aria-hidden="true" /> : <ChevronDown size={18} aria-hidden="true" />} {buka ? 'Tutup daftar' : `Buka daftar koreksi (${semua.length})`}
        </button>
        {buka && (
          <div style={{ marginTop: '12px' }}>
            <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginBottom: '10px' }} role="group" aria-label="Rentang cepat">
              {PRESET.map(n => (
                <button key={n} type="button" className={`btn btn-sm ${!pilihTanggal && hari === n ? 'btn-primary' : 'btn-secondary'}`} onClick={() => pilihPreset(n)}>
                  {n === 365 ? '1 tahun' : `${n} hari`}
                </button>
              ))}
            </div>
            <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', alignItems: 'flex-end', marginBottom: '12px' }}>
              <label style={{ display: 'flex', flexDirection: 'column', gap: '4px', fontSize: '0.85rem', fontWeight: 600, color: 'var(--text-muted)' }}>
                Dari tanggal
                <input type="date" className="form-input" value={dari} max={sampai || undefined} onChange={(e) => { setDari(e.target.value); setTampil(PER_HALAMAN); }} style={{ minHeight: '44px' }} />
              </label>
              <label style={{ display: 'flex', flexDirection: 'column', gap: '4px', fontSize: '0.85rem', fontWeight: 600, color: 'var(--text-muted)' }}>
                Sampai tanggal
                <input type="date" className="form-input" value={sampai} min={dari || undefined} onChange={(e) => { setSampai(e.target.value); setTampil(PER_HALAMAN); }} style={{ minHeight: '44px' }} />
              </label>
              {pilihTanggal && (
                <button type="button" className="btn btn-secondary btn-sm" style={{ minHeight: '44px' }} onClick={() => pilihPreset(14)}>Hapus pilihan tanggal</button>
              )}
            </div>
            {daftar.length === 0 ? (
              <p style={{ fontSize: '0.85rem', color: 'var(--text-muted)', margin: 0 }}>Tidak ada catatan pada rentang {teksRentang}.</p>
            ) : (
              <ul style={{ margin: 0, padding: 0, listStyle: 'none', display: 'flex', flexDirection: 'column', gap: '8px' }}>
                {daftar.map(b => (
                  <li key={b.id} style={{ border: `1px solid ${b.dobel ? 'var(--c-red)' : 'var(--glass-border)'}`, borderRadius: '12px', padding: '10px 12px', background: b.dobel ? 'rgba(239, 68, 68, 0.08)' : undefined }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', gap: '8px', flexWrap: 'wrap' }}>
                      <strong>{b.siapa}</strong>
                      <strong>{fmt(b.nominal)}</strong>
                    </div>
                    <div style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>{waktu(b.waktu)}{b.saatTutup ? ' - saat tutup shift' : ''}{b.catatan && !b.saatTutup ? ` - ${b.catatan}` : ''}</div>
                    {b.dobel && <div role="status" style={{ fontSize: '0.85rem', fontWeight: 700, color: 'var(--c-red)', marginTop: '2px' }}>Kemungkinan dobel: ada catatan lain dengan orang, jumlah, dan hari yang sama.</div>}
                    {b.terkunci ? (
                      <div style={{ fontSize: '0.85rem', color: 'var(--c-amber)', marginTop: '6px' }}>{b.terkunci}, jadi tidak bisa dibatalkan di sini.</div>
                    ) : (
                      <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', marginTop: '8px' }}>
                        <button type="button" className="btn btn-secondary btn-sm" style={{ color: 'var(--c-red)' }} onClick={() => batalkan(b)}>Batalkan</button>
                        {b.jenis === 'kurir' && <button type="button" className="btn btn-secondary btn-sm" onClick={() => ubahKurir(b)}>Ubah nominal</button>}
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            )}
            {semua.length > daftar.length && (
              <button type="button" className="btn btn-secondary" style={{ width: '100%', marginTop: '10px' }} onClick={() => setTampil(t => t + PER_HALAMAN)}>
                Tampilkan lebih banyak ({daftar.length} dari {semua.length})
              </button>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
