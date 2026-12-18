'use client';

import React, { useEffect, useState } from 'react';
import { konfirmasi } from '@/lib/dialog';
import { AppStore } from '@/lib/store';
import { Pengeluaran } from '@/lib/types';
import { namaSumberKas } from '@/components/KasPengeluaran';
import { ChevronDown, X } from 'lucide-react';

// Isi tab "Staf" di dashboard. Atas: yang perlu dibayar depo ke staf (gaji, ongkir, uang makan).
// Bawah: piutang staf (kasbon), sengaja dicatat terpisah dari gaji supaya pembayarannya bebas.

type JenisBayar = 'gaji' | 'ongkir' | 'konsumsi' | 'kasbon' | 'pengembalian_kasbon';

export interface RekapStaf {
  kary: { id: string; nama: string; jabatan: string; gaji_basic?: number; uang_makan_per_hari?: number };
  dueDay: number;
  isSudahJatuhTempo: boolean;
  sisaKasbonAktif: number;
  sisaHutangTokoKeKary: number;
  totalOngkirOrderTerjadi: number;
  sisaOngkirBelumTerbayar: number;
  totalGalonDiantar: number;
  totalOngkirKasKeluar: number;
  totalKonsumsiKasKeluar: number;
  totalGajiPaid: number;
  sisaGajiBelumDibayar: number;
  sisaGajiTerhitung: number;
  totalHakKeuangan: number;
  pengeluaranKary: Pengeluaran[];
}

const fmt = (n: number) => AppStore.formatRupiah(n);
const tanggal = (iso: string) => new Date(iso).toLocaleDateString('id-ID', { day: '2-digit', month: 'short', year: 'numeric' });
const gajiPokok = (r: RekapStaf) => r.kary.gaji_basic || 0;

function teksGaji(r: RekapStaf): string {
  if (gajiPokok(r) <= 0) return 'Belum diatur';
  if (r.sisaGajiBelumDibayar <= 0) return 'Lunas bulan ini';
  return r.isSudahJatuhTempo ? `Jatuh tempo tanggal ${r.dueDay}, belum lunas` : `Jatuh tempo tanggal ${r.dueDay}`;
}

function RiwayatKasbon({ catatan }: { catatan: Pengeluaran[] }) {
  const [semua, setSemua] = useState(false);
  const tampil = semua ? catatan : catatan.slice(0, 4);
  return (
    <>
      <ul className="rincian-shift" style={{ marginTop: '8px' }}>
        {tampil.map(p => {
          const kembali = p.kategori === 'pengembalian_kasbon';
          return (
            <li key={p.id}>
              <span>{tanggal(p.tanggal)}, {kembali ? 'dikembalikan ke' : 'kasbon dari'} {namaSumberKas(p)}{p.catatan ? ` (${p.catatan})` : ''}</span>
              <strong style={{ color: kembali ? 'var(--c-green)' : 'var(--c-red)' }}>{kembali ? '-' : '+'}{fmt(p.nominal)}</strong>
            </li>
          );
        })}
      </ul>
      {catatan.length > 4 && (
        <button type="button" className="btn btn-secondary btn-sm" style={{ marginBottom: '10px' }} onClick={() => setSemua(s => !s)}>
          {semua ? 'Tampilkan 4 terakhir' : `Lihat semua (${catatan.length})`}
        </button>
      )}
    </>
  );
}

export default function StafKasbon({ rekap, onTersimpan }: { rekap: RekapStaf[]; onTersimpan: (p: Pengeluaran) => void }) {
  const [bayar, setBayar] = useState<{ id: string; jenis: JenisBayar } | null>(null);
  const [rincianId, setRincianId] = useState<string | null>(null);

  const perluDibayar = rekap.reduce((a, r) => a + r.totalHakKeuangan, 0);
  const totalKasbon = rekap.reduce((a, r) => a + r.sisaKasbonAktif, 0);
  const riwayat = (r: RekapStaf) => r.pengeluaranKary
    .filter(p => p.kategori === 'kasbon' || p.kategori === 'pengembalian_kasbon')
    .sort((a, b) => new Date(b.tanggal).getTime() - new Date(a.tanggal).getTime());
  const berkasbon = rekap.filter(r => r.sisaKasbonAktif > 0).sort((a, b) => b.sisaKasbonAktif - a.sisaKasbonAktif);
  const sudahLunas = rekap.filter(r => r.sisaKasbonAktif <= 0 && riwayat(r).length > 0);
  const jenisAwal = (r: RekapStaf): JenisBayar => r.sisaGajiTerhitung > 0 ? 'gaji' : r.sisaOngkirBelumTerbayar > 0 ? 'ongkir' : r.sisaGajiBelumDibayar > 0 ? 'gaji' : 'konsumsi';
  const rincian = rekap.find(r => r.kary.id === rincianId);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
      <section className="glass-card" aria-labelledby="judul-hak-staf" style={{ padding: '16px 18px' }}>
        <h2 id="judul-hak-staf" className="angka-judul">Perlu dibayar ke staf</h2>
        <div className="keu-total">{fmt(perluDibayar)}</div>
        {rekap.length === 0 ? (
          <p className="keu-kosong">Belum ada staf. Tambahkan di Pengaturan Toko.</p>
        ) : (
          <div className="daftar-staf">
            {rekap.map(r => (
              <article key={r.kary.id} aria-label={r.kary.nama}>
                <div className="keu-kepala">
                  <div style={{ minWidth: 0 }}>
                    <strong style={{ fontSize: '1rem', color: 'var(--text-main)', overflowWrap: 'anywhere' }}>{r.kary.nama}</strong>
                    <small>{r.kary.jabatan}</small>
                  </div>
                  <strong style={{ color: r.totalHakKeuangan > 0 ? 'var(--c-amber)' : 'var(--c-green)', textAlign: 'right' }}>
                    {r.totalHakKeuangan > 0 ? fmt(r.totalHakKeuangan) : 'Tidak ada tagihan'}
                  </strong>
                </div>
                <ul>
                  <li><span>Gaji<small>{teksGaji(r)}</small></span><strong>{fmt(r.sisaGajiBelumDibayar > 0 ? r.sisaGajiBelumDibayar : gajiPokok(r))}</strong></li>
                  {r.sisaOngkirBelumTerbayar > 0 && <li><span>Ongkir belum dibayar</span><strong>{fmt(r.sisaOngkirBelumTerbayar)}</strong></li>}
                  {r.sisaHutangTokoKeKary > 0 && <li><span>Uang staf yang dipakai depo<small>Dibayar lewat Keuangan Owner, jenis Bayar hutang toko</small></span><strong>{fmt(r.sisaHutangTokoKeKary)}</strong></li>}
                </ul>
                <div style={{ display: 'flex', gap: '8px', marginTop: 'auto' }}>
                  <button type="button" className={`btn ${r.totalHakKeuangan > 0 ? 'btn-primary' : 'btn-secondary'}`} style={{ flex: 2 }} aria-label={`Bayar ${r.kary.nama}`} onClick={() => setBayar({ id: r.kary.id, jenis: jenisAwal(r) })}>Bayar</button>
                  <button type="button" className="btn btn-secondary" style={{ flex: 1 }} aria-label={`Rincian ${r.kary.nama}`} onClick={() => setRincianId(r.kary.id)}>Rincian</button>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>

      <section className="glass-card" aria-labelledby="judul-kasbon" style={{ padding: '16px 18px' }}>
        <div className="keu-kepala" style={{ alignItems: 'flex-start' }}>
          <div>
            <h2 id="judul-kasbon" className="angka-judul">Piutang staf (kasbon)</h2>
            <div className="keu-total">{fmt(totalKasbon)}</div>
          </div>
          {rekap.length > 0 && (
            <button type="button" className="btn btn-secondary" onClick={() => setBayar({ id: rekap.length === 1 ? rekap[0].kary.id : '', jenis: 'kasbon' })}>Beri kasbon</button>
          )}
        </div>
        {berkasbon.length === 0 ? (
          <p className="keu-kosong">Tidak ada staf yang punya kasbon.</p>
        ) : (
          <div className="daftar-staf">
            {berkasbon.map(r => (
              <article key={r.kary.id} aria-label={`Kasbon ${r.kary.nama}`}>
                <div className="keu-kepala">
                  <strong style={{ fontSize: '1rem', color: 'var(--text-main)', minWidth: 0, overflowWrap: 'anywhere' }}>{r.kary.nama}</strong>
                  <strong style={{ color: 'var(--c-red)', whiteSpace: 'nowrap' }}>Sisa {fmt(r.sisaKasbonAktif)}</strong>
                </div>
                <RiwayatKasbon catatan={riwayat(r)} />
                <button type="button" className="btn btn-primary" style={{ width: '100%', marginTop: 'auto' }} aria-label={`Terima pengembalian kasbon ${r.kary.nama}`} onClick={() => setBayar({ id: r.kary.id, jenis: 'pengembalian_kasbon' })}>Terima pengembalian</button>
              </article>
            ))}
          </div>
        )}
        {sudahLunas.length > 0 && (
          <div className="daftar-shift" style={{ marginTop: '10px' }}>
            {sudahLunas.map(r => (
              <details key={r.kary.id}>
                <summary><span className="shift-nama"><strong>{r.kary.nama}</strong><small>Lihat riwayat kasbon</small></span><strong style={{ color: 'var(--c-green)' }}>Lunas</strong><ChevronDown size={18} aria-hidden="true" /></summary>
                <RiwayatKasbon catatan={riwayat(r)} />
              </details>
            ))}
          </div>
        )}
      </section>

      {bayar && <BayarStafSheet key={`${bayar.id}-${bayar.jenis}`} rekap={rekap} awal={bayar} onClose={() => setBayar(null)} onTersimpan={(p) => { setBayar(null); onTersimpan(p); }} />}
      {rincian && <RincianStafSheet r={rincian} onClose={() => setRincianId(null)} />}
    </div>
  );
}

function useEscape(onClose: () => void) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
}

function RincianStafSheet({ r, onClose }: { r: RekapStaf; onClose: () => void }) {
  useEscape(onClose);
  const baris: [string, string][] = [
    ['Gaji per bulan', fmt(gajiPokok(r))],
    ['Gaji dibayar bulan ini', fmt(r.totalGajiPaid)],
    ['Sisa gaji bulan ini', fmt(r.sisaGajiBelumDibayar)],
    [`Ongkir dari antaran (${r.totalGalonDiantar.toLocaleString('id-ID')} galon)`, fmt(r.totalOngkirOrderTerjadi)],
    ['Ongkir sudah dibayar', fmt(r.totalOngkirKasKeluar)],
    ['Ongkir belum dibayar', fmt(r.sisaOngkirBelumTerbayar)],
    ['Uang makan per hari', fmt(r.kary.uang_makan_per_hari || 0)],
    ['Uang makan yang sudah dibayar', fmt(r.totalKonsumsiKasKeluar)],
    ['Uang staf yang dipakai depo', fmt(r.sisaHutangTokoKeKary)],
    ['Sisa kasbon', fmt(r.sisaKasbonAktif)],
  ];
  return (
    <div className="sheet-overlay" onClick={onClose} style={{ zIndex: 1300 }}>
      <div className="sheet" role="dialog" aria-modal="true" aria-labelledby="judul-rincian-staf" onClick={(e) => e.stopPropagation()}>
        <div className="sheet-header">
          <h2 id="judul-rincian-staf" className="sheet-title">{r.kary.nama}</h2>
          <button type="button" className="icon-btn" aria-label="Tutup" onClick={onClose}><X size={20} aria-hidden="true" /></button>
        </div>
        <p style={{ fontSize: '0.85rem', margin: '0 0 6px', color: 'var(--text-muted)' }}>{r.kary.jabatan}. Gaji jatuh tempo tanggal {r.dueDay} setiap bulan.</p>
        <ul className="keu-daftar">
          {baris.map(([nama, nilai]) => <li key={nama}><div>{nama}</div><div><strong>{nilai}</strong></div></li>)}
        </ul>
        <div className="no-print" style={{ display: 'flex', gap: '8px', marginTop: '14px' }}>
          <button type="button" className="btn btn-secondary" style={{ flex: 1 }} onClick={() => window.print()}>Cetak</button>
          <button type="button" className="btn btn-primary" style={{ flex: 1 }} onClick={onClose}>Tutup</button>
        </div>
      </div>
    </div>
  );
}

function BayarStafSheet({ rekap, awal, onClose, onTersimpan }: { rekap: RekapStaf[]; awal: { id: string; jenis: JenisBayar }; onClose: () => void; onTersimpan: (p: Pengeluaran) => void }) {
  const r0 = rekap.find(x => x.kary.id === awal.id);
  const nominalUntuk = (j: JenisBayar, r?: RekapStaf) => !r ? 0
    : j === 'gaji' ? r.sisaGajiBelumDibayar
      : j === 'ongkir' ? r.sisaOngkirBelumTerbayar
        : j === 'konsumsi' ? (r.kary.uang_makan_per_hari ?? 25000)
          : j === 'pengembalian_kasbon' ? r.sisaKasbonAktif : 0;

  const [jenis, setJenis] = useState<JenisBayar>(awal.jenis);
  const [stafId, setStafId] = useState(awal.id);
  const [nominal, setNominal] = useState<number>(nominalUntuk(awal.jenis, r0));
  const [sumber, setSumber] = useState<'kas_besar' | 'rekening' | 'laci'>('kas_besar');
  const rekening = AppStore.getRekening().filter(x => x.aktif);
  const [rekeningId, setRekeningId] = useState(rekening[0]?.id || '');
  const [catatan, setCatatan] = useState('');
  useEscape(onClose);

  const r = rekap.find(x => x.kary.id === stafId);
  const kasbon = jenis === 'kasbon' || jenis === 'pengembalian_kasbon';
  const kembali = jenis === 'pengembalian_kasbon';
  const judul = jenis === 'kasbon' ? `Beri kasbon${r ? ` ke ${r.kary.nama}` : ''}` : kembali ? `Pengembalian kasbon ${r?.kary.nama || ''}` : `Bayar ${r?.kary.nama || ''}`;
  const pilihJenis = (j: JenisBayar) => { setJenis(j); setNominal(nominalUntuk(j, r)); };

  const keterangan = !r ? ''
    : jenis === 'gaji' ? (gajiPokok(r) <= 0 ? 'Gaji staf ini belum diatur di Pengaturan Toko.' : r.sisaGajiBelumDibayar <= 0 ? 'Gaji bulan ini sudah lunas.' : `Sisa gaji bulan ini ${fmt(r.sisaGajiBelumDibayar)}. Boleh dibayar sebagian.`)
      : jenis === 'ongkir' ? (r.sisaOngkirBelumTerbayar > 0 ? `Ongkir yang belum dibayar ${fmt(r.sisaOngkirBelumTerbayar)}.` : 'Tidak ada ongkir yang belum dibayar.')
        : jenis === 'konsumsi' ? `Uang makan ${fmt(r.kary.uang_makan_per_hari || 0)} per hari.`
          : kembali ? `Sisa kasbon ${fmt(r.sisaKasbonAktif)}. Boleh dikembalikan sebagian.`
            : r.sisaKasbonAktif > 0 ? `Masih punya kasbon ${fmt(r.sisaKasbonAktif)}. Yang baru akan ditambahkan.` : 'Belum punya kasbon.';

  const simpan = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!r) { alert('Pilih stafnya dulu.'); return; }
    if (!(nominal > 0)) { alert('Nominal harus lebih besar dari Rp 0.'); return; }
    if (sumber === 'rekening' && !rekeningId) { alert('Pilih rekeningnya.'); return; }
    if (kembali && nominal > r.sisaKasbonAktif) {
      alert(`Kasbon ${r.kary.nama} tinggal ${fmt(r.sisaKasbonAktif)}. Pengembalian tidak boleh lebih besar dari itu.`);
      return;
    }
    if (jenis === 'gaji') {
      if (nominal > r.sisaGajiBelumDibayar) {
        if (!(await konfirmasi({ judul: 'Nominal melebihi sisa gaji', isi: `Gaji ${r.kary.nama} bulan ini tinggal ${fmt(r.sisaGajiBelumDibayar)}, sedangkan yang dibayar ${fmt(nominal)}. Lanjutkan?`, tombol: 'Tetap bayar' }))) return;
      } else if (!r.isSudahJatuhTempo) {
        if (!(await konfirmasi({ judul: `Bayar gaji ${r.kary.nama} lebih awal?`, isi: `Gaji ini baru jatuh tempo tanggal ${r.dueDay}.`, tombol: 'Bayar sekarang' }))) return;
      }
    }
    const peruntukan = { gaji: 'Gaji bulan ini', ongkir: 'Ongkir antar', konsumsi: 'Uang makan', kasbon: 'Kasbon', pengembalian_kasbon: 'Pengembalian kasbon' }[jenis];
    const user = AppStore.getCurrentUser();
    const p: Pengeluaran = {
      id: `exp-${Date.now()}`,
      tanggal: new Date().toISOString(),
      nominal,
      peruntukan: `${peruntukan} - ${r.kary.nama}`,
      kategori: jenis,
      karyawan_id: r.kary.id,
      karyawan_nama: r.kary.nama,
      tipe_arus_kas: kembali ? 'masuk' : 'keluar',
      sumber_kas: sumber,
      rekening_id: sumber === 'rekening' ? rekeningId : undefined,
      kasir_id: user.id,
      kasir_nama: user.nama,
      catatan: catatan.trim() || undefined
    };
    AppStore.addPengeluaran(p);
    onTersimpan(p);
  };

  return (
    <div className="sheet-overlay" onClick={onClose} style={{ zIndex: 1300 }}>
      <div className="sheet" role="dialog" aria-modal="true" aria-labelledby="judul-bayar-staf" onClick={(e) => e.stopPropagation()}>
        <div className="sheet-header">
          <h2 id="judul-bayar-staf" className="sheet-title">{judul}</h2>
          <button type="button" className="icon-btn" aria-label="Tutup" onClick={onClose}><X size={20} aria-hidden="true" /></button>
        </div>
        <form onSubmit={simpan} style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
          {jenis === 'kasbon' && rekap.length > 1 && (
            <div className="form-group">
              <label className="form-label" htmlFor="bs-staf">Staf</label>
              <select id="bs-staf" className="form-select" value={stafId} onChange={(e) => setStafId(e.target.value)}>
                <option value="">Pilih staf</option>
                {rekap.map(x => <option key={x.kary.id} value={x.kary.id}>{x.kary.nama}</option>)}
              </select>
            </div>
          )}
          {!kasbon && (
            <div className="form-group">
              <div className="form-label" id="bs-jenis" style={{ marginBottom: '6px' }}>Untuk</div>
              <div className="seg-grid seg-tiga" role="radiogroup" aria-labelledby="bs-jenis">
                {([['gaji', 'Gaji'], ['ongkir', 'Ongkir'], ['konsumsi', 'Uang makan']] as const).map(([j, nama]) => (
                  <button key={j} type="button" role="radio" aria-checked={jenis === j} className="seg-btn" onClick={() => pilihJenis(j)}>{nama}</button>
                ))}
              </div>
            </div>
          )}
          <div className="form-group">
            <label className="form-label" htmlFor="bs-nominal">Nominal (Rp)</label>
            <input id="bs-nominal" type="number" inputMode="numeric" className="form-input" value={nominal || ''} onChange={(e) => setNominal(Number(e.target.value))} placeholder="0" min={1} required aria-describedby="bs-ket" />
            <span id="bs-ket" style={{ fontSize: '0.85rem', color: 'var(--text-muted)', marginTop: '4px', display: 'block' }}>{keterangan}</span>
          </div>
          <div className="form-group">
            <div className="form-label" id="bs-sumber" style={{ marginBottom: '6px' }}>{kembali ? 'Uangnya masuk ke' : 'Dibayar dari'}</div>
            <div className="seg-grid" role="radiogroup" aria-labelledby="bs-sumber">
              {([['kas_besar', 'Kas besar'], ['rekening', 'Rekening'], ['laci', 'Laci kasir']] as const)
                .filter(([s]) => s !== 'rekening' || rekening.length > 0)
                .map(([s, nama]) => (
                  <button key={s} type="button" role="radio" aria-checked={sumber === s} className="seg-btn" onClick={() => setSumber(s)}>{nama}</button>
                ))}
            </div>
            {sumber === 'rekening' && (
              <select aria-label="Pilih rekening" className="form-input" value={rekeningId} onChange={(e) => setRekeningId(e.target.value)} style={{ marginTop: '8px' }}>
                {rekening.map(x => <option key={x.id} value={x.id}>{x.nama}</option>)}
              </select>
            )}
            {sumber === 'laci' && <span style={{ fontSize: '0.85rem', color: 'var(--text-muted)', marginTop: '4px', display: 'block' }}>{kembali ? 'Menambah' : 'Mengurangi'} uang di laci kasir.</span>}
          </div>
          <div className="form-group">
            <label className="form-label" htmlFor="bs-catatan">Catatan (opsional)</label>
            <input id="bs-catatan" type="text" className="form-input" value={catatan} onChange={(e) => setCatatan(e.target.value)} />
          </div>
          <div style={{ display: 'flex', gap: '8px' }}>
            <button type="button" className="btn btn-secondary" style={{ flex: 1 }} onClick={onClose}>Batal</button>
            <button type="submit" className="btn btn-success" style={{ flex: 2 }}>Simpan</button>
          </div>
        </form>
      </div>
    </div>
  );
}
