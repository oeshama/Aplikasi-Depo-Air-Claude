'use client';

import React, { useEffect, useState } from 'react';
import { konfirmasi } from '@/lib/dialog';
import { AppStore } from '@/lib/store';
import { FotoMeter, PengaturanDepo, Pesanan, Produk, ShiftKasir } from '@/lib/types';
import { KeadaanServis, MeterShift, batasBulan, bisaBatalServis, hanyaDicuci, hitungMeterShift, keadaanServis, literPerHari, literTerjualSemua, tambahBulan, tanggalMulai, teksHari, teksSisaWaktu } from '@/lib/mesin';
import { ChevronDown, X } from 'lucide-react';

// Isi tab "Mesin dan servis": air di tangki, servis mesin, lalu meteran air per shift.

const angka = (n: number) => (Math.round(n * 10) / 10).toLocaleString('id-ID');
const tanggal = (iso: string) => new Date(iso).toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' });
const jam = (iso: string) => new Date(iso).toLocaleString('id-ID', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
const WARNA = { lewat: 'var(--c-red)', dekat: 'var(--c-amber)', aman: 'var(--c-green)' } as const;
const GALON = 19;

interface Props {
  pengaturan: PengaturanDepo;
  pesananList: Pesanan[];
  produkList: Produk[];
  shiftList: ShiftKasir[];
  fotoMeterList: FotoMeter[];
  pemilik: boolean;
  onLihatFoto: (id: string, isi: { judul: string; gambar: string; info: string }) => void;
  onBerubah: () => void;
}

function Lembar({ id, judul, onClose, children }: { id: string; judul: string; onClose: () => void; children: React.ReactNode }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    <div className="sheet-overlay" onClick={onClose} style={{ zIndex: 1300 }}>
      <div className="sheet" role="dialog" aria-modal="true" aria-labelledby={id} onClick={(e) => e.stopPropagation()}>
        <div className="sheet-header">
          <h2 id={id} className="sheet-title">{judul}</h2>
          <button type="button" className="icon-btn" aria-label="Tutup" onClick={onClose}><X size={20} aria-hidden="true" /></button>
        </div>
        {children}
      </div>
    </div>
  );
}

export default function MesinServis({ pengaturan, pesananList, produkList, shiftList, fotoMeterList, pemilik, onLihatFoto, onBerubah }: Props) {
  const [koreksiStok, setKoreksiStok] = useState(false);
  const [koreksiMeter, setKoreksiMeter] = useState<ShiftKasir | null>(null);
  const [tampilShift, setTampilShift] = useState(5);

  const stok = pengaturan.stok_air_baku_saat_ini ?? 0;
  const minimum = pengaturan.min_stok_air_baku_liter ?? 2000;
  const menipis = stok <= minimum;
  const liter = literTerjualSemua(pesananList, produkList);
  const perHari = literPerHari(pesananList, produkList);
  const servis = keadaanServis(pengaturan.komponen_servis_list, liter);
  const shiftMeter = shiftList.filter(s => s.status === 'buka' || s.meter_akhir !== undefined);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
      <section className="glass-card" aria-labelledby="judul-tangki" style={{ padding: '16px 18px' }}>
        <h2 id="judul-tangki" className="angka-judul">Sisa air di tangki</h2>
        <div className="keu-total" style={{ color: menipis ? 'var(--c-red)' : undefined }}>{angka(stok)} liter</div>
        <p style={{ margin: 0, fontSize: '0.95rem', color: 'var(--text-2)' }}>
          {menipis ? <strong style={{ color: 'var(--c-red)' }}>Sudah mencapai batas, segera pesan air. </strong> : null}
          {perHari > 0 && stok > 0 ? `Cukup untuk ${teksHari(stok, perHari)}, dengan penjualan rata-rata ${angka(Math.round(perHari))} liter per hari.` : null}
        </p>
        <p style={{ margin: '4px 0 0', fontSize: '0.85rem', color: 'var(--text-muted)' }}>Peringatan muncul saat tinggal {angka(minimum)} liter.</p>
        {pemilik && (
          <div className="tombol-tangki">
            <a className={`btn ${menipis ? 'btn-primary' : 'btn-secondary'}`} href="/owner/keuangan">Catat pembelian air</a>
            <button type="button" className="btn btn-secondary" onClick={() => setKoreksiStok(true)}>Koreksi stok</button>
          </div>
        )}
      </section>

      <section className="glass-card" aria-labelledby="judul-servis" style={{ padding: '16px 18px' }}>
        <h2 id="judul-servis" className="judul-ringkasan">Servis mesin</h2>
        {servis.length === 0 ? (
          <p className="keu-kosong">Belum ada komponen. Tambahkan di Pengaturan Toko, bagian Operasional depo.</p>
        ) : (
          <div className="daftar-staf">
            {servis.map(k => <KartuServis key={k.komp.id} k={k} liter={liter} perHari={perHari} onBerubah={onBerubah} />)}
          </div>
        )}
      </section>

      {pemilik && (
        <section className="glass-card" aria-labelledby="judul-meteran" style={{ padding: '16px 18px' }}>
          <h2 id="judul-meteran" className="judul-ringkasan">Meteran air per shift</h2>
          <p style={{ margin: '0 0 6px', fontSize: '0.85rem', color: 'var(--text-muted)' }}>Membandingkan air yang keluar menurut meteran dengan air yang tercatat terjual.</p>
          {shiftMeter.length === 0 ? (
            <p className="keu-kosong">Belum ada shift dengan angka meteran.</p>
          ) : (
            <div className="daftar-shift">
              {shiftMeter.slice(0, tampilShift).map(s => (
                <BarisMeter key={s.id} s={s} m={hitungMeterShift(s, pesananList, produkList)} foto={fotoMeterList.filter(f => f.shift_id === s.id)} onLihatFoto={onLihatFoto} onPerbaiki={() => setKoreksiMeter(s)} />
              ))}
            </div>
          )}
          {shiftMeter.length > tampilShift && (
            <button type="button" className="btn btn-secondary" style={{ width: '100%', marginTop: '10px' }} onClick={() => setTampilShift(n => n + 10)}>
              Tampilkan lebih banyak ({tampilShift} dari {shiftMeter.length})
            </button>
          )}
        </section>
      )}

      {koreksiStok && <KoreksiStokSheet stok={stok} onClose={() => setKoreksiStok(false)} onSimpan={() => { setKoreksiStok(false); onBerubah(); }} />}
      {koreksiMeter && <KoreksiMeterSheet s={koreksiMeter} onClose={() => setKoreksiMeter(null)} onSimpan={() => { setKoreksiMeter(null); onBerubah(); }} />}
    </div>
  );
}

function KartuServis({ k, liter, perHari, onBerubah }: { k: KeadaanServis; liter: number; perHari: number; onBerubah: () => void }) {
  const { komp, terpakai, sisa, persen, status } = k;
  const cuci = hanyaDicuci(komp);
  const kerja = cuci ? 'dicuci' : 'diganti';
  const cadangan = komp.stok_komponen ?? 0;
  const riwayat = komp.riwayat_servis || [];
  const terakhir = riwayat[0];
  const bisaBatal = bisaBatalServis(komp);
  const mulai = tanggalMulai(komp);
  const bulan = batasBulan(komp);
  const lama = (hari: number) => hari >= 45 ? `${Math.round(hari / 30.4)} bulan` : `${Math.round(hari)} hari`;

  const tandai = async () => {
    const isi = [k.waktu
      ? `Pengingat berikutnya ${tanggal(tambahBulan(new Date().toISOString(), bulan).toISOString())}, ${bulan} bulan dari hari ini.`
      : `Hitungan ${komp.nama_komponen} mulai lagi dari 0 liter (sekarang ${angka(terpakai)} liter).`];
    if (!cuci) isi.push(cadangan > 0 ? `Stok cadangan berkurang dari ${cadangan} menjadi ${cadangan - 1}.` : 'Stok cadangan di aplikasi sudah 0, jadi tidak dikurangi.');
    if (!(await konfirmasi({ judul: `${komp.nama_komponen} sudah ${kerja}?`, isi: isi.join('\n'), tombol: `Ya, sudah ${kerja}` }))) return;
    AppStore.catatServis(komp.id, liter, !cuci);
    onBerubah();
    alert(`${komp.nama_komponen} dicatat sudah ${kerja} hari ini.`);
  };
  const batalkan = async () => {
    if (!terakhir) return;
    if (!(await konfirmasi({ judul: 'Batalkan catatan terakhir?', isi: `Catatan ${komp.nama_komponen} tanggal ${tanggal(terakhir.waktu)} dihapus, dan hitungannya kembali seperti sebelumnya.`, tombol: 'Batalkan catatan', bahaya: true }))) return;
    AppStore.batalkanServisTerakhir(komp.id);
    onBerubah();
  };

  return (
    <article aria-label={komp.nama_komponen}>
      <strong style={{ fontSize: '1rem', color: 'var(--text-main)', overflowWrap: 'anywhere' }}>{komp.nama_komponen}</strong>
      {komp.keterangan && <small>{komp.keterangan}</small>}
      <p style={{ margin: '8px 0 6px', fontSize: '0.95rem', fontWeight: 600, color: status === 'aman' ? 'var(--text-main)' : WARNA[status] }}>
        {k.tanggalBelumAda ? 'Tanggal pemasangan belum dicatat'
          : k.waktu ? (status === 'lewat' ? `Waktunya ${kerja}${sisa <= -1 ? `, sudah lewat ${lama(-sisa)}` : ''}` : `${kerja === 'dicuci' ? 'Dicuci' : 'Diganti'} ${teksSisaWaktu(sisa)}`)
          : k.angkaAwalKebesaran ? 'Pemakaian belum terhitung' : status === 'lewat' ? `Waktunya ${kerja}${sisa < 0 ? `, sudah lewat ${angka(-sisa)} liter` : ''}` : `Sisa ${angka(sisa)} liter${perHari > 0 ? `, ${teksHari(sisa, perHari)} lagi` : ''}`}
      </p>
      {!k.tanggalBelumAda && (
        <div className="bar-servis" role="progressbar" aria-label={`Pemakaian ${komp.nama_komponen}`} aria-valuenow={persen} aria-valuemin={0} aria-valuemax={100}>
          <div style={{ width: `${persen}%`, background: WARNA[status] }} />
        </div>
      )}
      {k.tanggalBelumAda
        ? <small style={{ marginTop: '4px', color: 'var(--c-amber)' }}>Diingatkan tiap {bulan} bulan. Tekan &quot;Sudah {kerja}&quot; saat memasang yang baru, atau isi tanggal pemasangan terakhir di Pengaturan Toko, bagian Operasional depo.</small>
        : k.waktu
          ? <small style={{ marginTop: '4px' }}>Dipasang {tanggal(mulai!)}, {kerja} tiap {bulan} bulan. Jadwal ganti {tanggal(k.jatuhTempo!)}.</small>
          : <small style={{ marginTop: '4px' }}>Terpakai {angka(terpakai)} dari {angka(komp.batas_liter)} liter</small>}
      {k.angkaAwalKebesaran && <small style={{ color: 'var(--c-red)' }}>&quot;Liter Terakhir Diganti&quot; ({angka(komp.liter_terakhir_ganti)}) lebih besar dari total air terjual ({angka(liter)}). Perbaiki di Pengaturan Toko, bagian Operasional depo.</small>}
      {!k.waktu && <small>{terakhir ? `Terakhir ${kerja} ${tanggal(terakhir.waktu)}` : `Tanggal terakhir ${kerja} belum tercatat`}</small>}
      {!cuci && <small style={{ color: cadangan <= 0 ? 'var(--c-red)' : undefined }}>{cadangan > 0 ? `Stok cadangan ${cadangan}` : 'Stok cadangan habis'}</small>}
      {!komp.aktif && <small>Pengingatnya dimatikan di Pengaturan Toko</small>}
      {riwayat.length > 0 && (
        <div className="daftar-shift">
          <details>
            <summary><span className="shift-nama">Riwayat ({riwayat.length})</span><ChevronDown size={18} aria-hidden="true" /></summary>
            <ul className="rincian-shift">
              {riwayat.map(r => <li key={r.waktu}><span>{tanggal(r.waktu)}, {r.oleh}</span><strong>{k.waktu ? (r.terpakai > 0 ? `dipakai ${lama(r.terpakai)}` : '') : `${angka(r.terpakai)} liter`}</strong></li>)}
            </ul>
            {bisaBatal && <button type="button" className="btn btn-secondary btn-sm" style={{ marginBottom: '10px' }} onClick={batalkan}>Batalkan catatan terakhir</button>}
          </details>
        </div>
      )}
      <div style={{ marginTop: 'auto', paddingTop: '12px' }}>
        <button type="button" className={`btn ${status === 'aman' ? 'btn-secondary' : 'btn-primary'}`} style={{ width: '100%' }} aria-label={`Sudah ${kerja}: ${komp.nama_komponen}`} onClick={tandai}>Sudah {kerja}</button>
      </div>
    </article>
  );
}

// Selisih sampai 5% penjualan (paling sedikit 2 galon) dianggap kecil: biasanya air untuk bilas
const kecil = (m: MeterShift) => Math.abs(m.selisih) <= Math.max(2 * GALON, m.terjual * 0.05);

function artiSelisih(m: MeterShift): { singkat: string; arti: string; warna: string } {
  if (m.keluar < 0) return { singkat: 'Periksa angka', arti: 'Angka saat tutup lebih kecil dari angka saat buka. Kemungkinan ada angka yang salah ketik.', warna: 'var(--c-red)' };
  if (m.keluar === 0 && m.terjual > 0) return { singkat: 'Periksa angka', arti: 'Angka saat buka dan tutup sama, padahal ada penjualan. Kemungkinan kasir belum mengetik angka yang baru.', warna: 'var(--c-red)' };
  if (m.selisih === 0) return { singkat: 'Cocok', arti: 'Air yang keluar sama dengan yang tercatat terjual.', warna: 'var(--c-green)' };
  const besar = `${angka(Math.abs(m.selisih))} liter`;
  if (kecil(m)) return { singkat: `Selisih ${besar}`, arti: 'Selisihnya kecil, biasanya dari air untuk bilas galon atau pembulatan angka.', warna: 'var(--c-green)' };
  if (m.selisih > 0) return { singkat: `Lebih ${besar}`, arti: `Air yang keluar lebih banyak dari yang terjual, setara ${angka(Math.round(m.selisih / GALON))} galon 19 liter. Bisa karena penjualan belum dicatat, cuci filter, atau ada yang bocor.`, warna: 'var(--c-red)' };
  return { singkat: `Kurang ${besar}`, arti: 'Yang terjual lebih banyak dari air yang keluar. Periksa angka meterannya, atau ada penjualan yang airnya diisi di shift lain.', warna: 'var(--c-amber)' };
}

function BarisMeter({ s, m, foto, onLihatFoto, onPerbaiki }: { s: ShiftKasir; m: MeterShift | null; foto: FotoMeter[]; onLihatFoto: Props['onLihatFoto']; onPerbaiki: () => void }) {
  const a = m ? artiSelisih(m) : null;
  const semula = s.meter_sebelum_koreksi;
  return (
    <details>
      <summary>
        <span className="shift-nama">
          <strong>{s.kasir_nama || 'Kasir'}</strong>
          <small>{jam(s.waktu_buka)}</small>
        </span>
        <strong style={{ color: a ? a.warna : 'var(--c-sky)', textAlign: 'right' }}>{a ? a.singkat : s.status === 'buka' ? 'Berjalan' : 'Tidak lengkap'}</strong>
        <ChevronDown size={18} aria-hidden="true" />
      </summary>
      <ul className="rincian-shift">
        <li><span>Angka meteran saat buka</span><strong>{s.meter_awal !== undefined ? angka(s.meter_awal) : '-'}</strong></li>
        {s.status === 'tutup' && <li><span>Angka meteran saat tutup</span><strong>{s.meter_akhir !== undefined ? angka(s.meter_akhir) : '-'}</strong></li>}
        {m && <li><span>Air keluar menurut meteran</span><strong>{angka(m.keluar)} liter</strong></li>}
        {m && <li><span>Air tercatat terjual</span><strong>{angka(m.terjual)} liter</strong></li>}
        {m && <li><span>Selisih</span><strong style={{ color: a?.warna }}>{m.selisih > 0 ? '+' : ''}{angka(m.selisih)} liter</strong></li>}
      </ul>
      <p style={{ margin: '0 0 10px', fontSize: '0.85rem', color: 'var(--text-2)' }}>{a ? a.arti : s.status === 'buka' ? 'Selisihnya dihitung setelah kasir tutup shift.' : 'Angka saat buka tidak tercatat, jadi selisihnya tidak bisa dihitung.'}</p>
      {semula && <p style={{ margin: '0 0 10px', fontSize: '0.85rem', color: 'var(--text-muted)' }}>Dikoreksi {semula.oleh}, {tanggal(semula.waktu)}. Angka dari kasir: {semula.awal !== undefined ? angka(semula.awal) : '-'}{s.status === 'tutup' && semula.akhir !== undefined ? ` sampai ${angka(semula.akhir)}` : ''}.</p>}
      <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', paddingBottom: '12px' }}>
        {(['awal', 'akhir'] as const).map(j => {
          const f = foto.find(x => x.jenis === j);
          return f ? <button key={j} type="button" className="btn btn-secondary btn-sm" onClick={() => onLihatFoto(f.id, { judul: `Meteran ${j === 'awal' ? 'saat buka' : 'saat tutup'} - ${s.kasir_nama || 'Kasir'}`, gambar: f.gambar, info: jam(f.waktu) })}>Foto saat {j === 'awal' ? 'buka' : 'tutup'}</button> : null;
        })}
        <button type="button" className="btn btn-secondary btn-sm" onClick={onPerbaiki}>Perbaiki angka</button>
      </div>
    </details>
  );
}

function KoreksiStokSheet({ stok, onClose, onSimpan }: { stok: number; onClose: () => void; onSimpan: () => void }) {
  const [nilai, setNilai] = useState(String(stok));
  const simpan = (e: React.FormEvent) => {
    e.preventDefault();
    const n = Number(nilai);
    if (nilai.trim() === '' || !(n >= 0)) { alert('Isi sisa air di tangki, boleh 0.'); return; }
    AppStore.koreksiStokAir(n);
    onSimpan();
    alert(`Stok air di tangki sekarang ${angka(n)} liter.`);
  };
  return (
    <Lembar id="judul-koreksi-stok" judul="Koreksi stok air" onClose={onClose}>
      <form onSubmit={simpan} style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
        <div className="form-group">
          <label className="form-label" htmlFor="ks-liter">Sisa air di tangki sekarang (liter)</label>
          <input id="ks-liter" type="number" inputMode="decimal" step="any" min={0} className="form-input" value={nilai} onChange={(e) => setNilai(e.target.value)} required aria-describedby="ks-ket" />
          <span id="ks-ket" style={{ fontSize: '0.85rem', color: 'var(--text-muted)', marginTop: '4px', display: 'block' }}>Di aplikasi tercatat {angka(stok)} liter. Angka meteran tidak ikut berubah. Untuk air yang baru dibeli, pakai &quot;Catat pembelian air&quot;.</span>
        </div>
        <div style={{ display: 'flex', gap: '8px' }}>
          <button type="button" className="btn btn-secondary" style={{ flex: 1 }} onClick={onClose}>Batal</button>
          <button type="submit" className="btn btn-success" style={{ flex: 2 }}>Simpan</button>
        </div>
      </form>
    </Lembar>
  );
}

function KoreksiMeterSheet({ s, onClose, onSimpan }: { s: ShiftKasir; onClose: () => void; onSimpan: () => void }) {
  const tutup = s.status === 'tutup';
  const [awal, setAwal] = useState(s.meter_awal !== undefined ? String(s.meter_awal) : '');
  const [akhir, setAkhir] = useState(s.meter_akhir !== undefined ? String(s.meter_akhir) : '');
  const simpan = (e: React.FormEvent) => {
    e.preventDefault();
    const a = Number(awal), b = Number(akhir);
    if (awal.trim() === '' || !(a >= 0) || (tutup && (akhir.trim() === '' || !(b >= 0)))) { alert('Isi angka meterannya.'); return; }
    if (tutup && b < a) { alert('Angka saat tutup tidak boleh lebih kecil dari angka saat buka.'); return; }
    AppStore.koreksiMeterShift(s.id, a, tutup ? b : undefined);
    onSimpan();
    alert('Angka meteran diperbaiki. Angka asli dari kasir tetap terlihat di rincian shift.');
  };
  return (
    <Lembar id="judul-koreksi-meter" judul="Perbaiki angka meteran" onClose={onClose}>
      <p style={{ fontSize: '0.85rem', margin: '0 0 12px', color: 'var(--text-muted)' }}>Shift {s.kasir_nama || 'Kasir'}, {jam(s.waktu_buka)}. Pakai ini hanya kalau kasir salah ketik. Cocokkan dengan fotonya bila ada.</p>
      <form onSubmit={simpan} style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
        <div className="form-group">
          <label className="form-label" htmlFor="km-awal">Angka saat buka shift</label>
          <input id="km-awal" type="number" inputMode="decimal" step="any" min={0} className="form-input" value={awal} onChange={(e) => setAwal(e.target.value)} required />
        </div>
        {tutup && (
          <div className="form-group">
            <label className="form-label" htmlFor="km-akhir">Angka saat tutup shift</label>
            <input id="km-akhir" type="number" inputMode="decimal" step="any" min={0} className="form-input" value={akhir} onChange={(e) => setAkhir(e.target.value)} required />
          </div>
        )}
        <div style={{ display: 'flex', gap: '8px' }}>
          <button type="button" className="btn btn-secondary" style={{ flex: 1 }} onClick={onClose}>Batal</button>
          <button type="submit" className="btn btn-success" style={{ flex: 2 }}>Simpan</button>
        </div>
      </form>
    </Lembar>
  );
}
