'use client';

import { mintaTeks } from '@/lib/dialog';
import React, { useCallback, useEffect, useState } from 'react';
import { AppStore } from '@/lib/store';
import { SetoranOwner, Pengeluaran } from '@/lib/types';
import PeganganOwnerSection, { RiwayatPegangan } from '@/components/PeganganOwnerSection';
import PengeluaranOwnerSheet from '@/components/PengeluaranOwnerSheet';
import HutangTokoOwnerSheet from '@/components/HutangTokoOwnerSheet';
import KoreksiKeuanganSection from '@/components/KoreksiKeuanganSection';
import ExpenseReceiptModal from '@/components/ExpenseReceiptModal';
import LaporanSelisihKasir from '@/components/LaporanSelisihKasir';
import { Wallet, Receipt, HandCoins, Check, Store, Landmark, X, Plus, MoreHorizontal, History, Settings2, NotebookPen } from 'lucide-react';

const EVENTS = [
  'depo_setoran_owner_updated', 'depo_pesanan_updated', 'depo_pengeluaran_updated', 'depo_setoran_kurir_updated',
  'depo_shift_updated', 'depo_rekening_updated', 'depo_mutasi_keuangan_updated', 'depo_pengaturan_updated',
  'depo_uang_pegangan_updated', 'depo_hutang_toko_updated'
];

type JenisAksi = 'tambah_modal' | 'prive' | 'setor_bank' | 'tarik_bank' | 'transfer' | 'modal_laci' | 'koreksi';

const AKSI: { id: JenisAksi; judul: string; desk: string }[] = [
  { id: 'modal_laci', judul: 'Modal untuk laci', desk: 'Kas besar ke laci, muncul otomatis saat buka shift' },
  { id: 'tambah_modal', judul: 'Tambah modal', desk: 'Uang pribadi owner masuk ke usaha' },
  { id: 'prive', judul: 'Prive', desk: 'Uang usaha diambil untuk pribadi' },
  { id: 'setor_bank', judul: 'Setor tunai ke bank', desk: 'Kas besar turun, rekening naik' },
  { id: 'tarik_bank', judul: 'Tarik tunai dari bank', desk: 'Rekening turun, kas besar naik' },
  { id: 'transfer', judul: 'Transfer antar rekening', desk: 'Pindah saldo antar rekening' },
  { id: 'koreksi', judul: 'Koreksi saldo', desk: 'Samakan dengan saldo sebenarnya (mutasi bank)' },
];

type Tab = 'uang' | 'riwayat' | 'atur';
type IsiRiwayat = 'buku' | 'setoran' | 'selisih';
const PER_HALAMAN = 40;

// Keuangan Owner (khusus owner), tiga tab:
// Uang = yang dilihat dan dicatat sehari-hari, Riwayat = catatan lama, Atur = rekening dan koreksi.
export default function KeuanganOwnerPage() {
  const [, setTick] = useState(0);
  const [tab, setTab] = useState<Tab>('uang');
  const [isiRiwayat, setIsiRiwayat] = useState<IsiRiwayat>('buku');
  const [tampilBuku, setTampilBuku] = useState<number>(PER_HALAMAN);
  const [tampilSetoran, setTampilSetoran] = useState<number>(PER_HALAMAN);
  const [jumlahDobel, setJumlahDobel] = useState<number>(0);
  const [beda, setBeda] = useState<Record<string, boolean>>({});
  const [showAmbil, setShowAmbil] = useState<boolean>(false);
  const [showPegangan, setShowPegangan] = useState<boolean>(false);
  const tutupPegangan = useCallback(() => setShowPegangan(false), []);
  const [diterimaInput, setDiterimaInput] = useState<Record<string, number>>({});
  const [ambil, setAmbil] = useState<number>(0);
  const [catatanAmbil, setCatatanAmbil] = useState<string>('');

  // Pengaturan awal pencatatan
  const [awalKasBesar, setAwalKasBesar] = useState<number>(0);
  const [awalRekening, setAwalRekening] = useState<{ nama: string; saldo: number }[]>([{ nama: 'Rekening Utama', saldo: 0 }]);

  // Lembar transaksi
  const [aksi, setAksi] = useState<JenisAksi | null>(null);
  const [akun, setAkun] = useState<string>('kas_besar');
  const [dari, setDari] = useState<string>('');
  const [ke, setKe] = useState<string>('');
  const [nominal, setNominal] = useState<number>(0);
  const [ket, setKet] = useState<string>('');
  const [showMenuAksi, setShowMenuAksi] = useState<boolean>(false);
  const [showPengeluaran, setShowPengeluaran] = useState<boolean>(false);
  const [showHutang, setShowHutang] = useState<boolean>(false);
  const [struk, setStruk] = useState<Pengeluaran | null>(null);

  const [bukuAkun, setBukuAkun] = useState<string>('kas_besar');
  const [namaRekBaru, setNamaRekBaru] = useState<string>('');
  const [saldoRekBaru, setSaldoRekBaru] = useState<number>(0);

  useEffect(() => {
    const refresh = () => setTick(t => t + 1);
    EVENTS.forEach(e => window.addEventListener(e, refresh));
    return () => EVENTS.forEach(e => window.removeEventListener(e, refresh));
  }, []);

  const fmt = (n: number) => AppStore.formatRupiah(n);
  const waktu = (iso: string) => new Date(iso).toLocaleString('id-ID', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });

  const mulai = AppStore.keuanganSudahMulai();
  const rekening = AppStore.getRekening().filter(r => r.aktif);
  const shift = AppStore.getShiftAktif();
  const laci = AppStore.getKasLaciAktif();
  const saldoLaci = laci ? Math.max(0, laci.ekspektasi) : 0;
  const uangDiKurir = AppStore.getTotalUangDiKurir();
  const semua = AppStore.getSetoranOwner();
  const menunggu = semua.filter(s => s.status === 'menunggu');
  const totalMenunggu = menunggu.reduce((acc, s) => acc + s.nominal, 0);
  const riwayat = semua.filter(s => s.status !== 'menunggu');
  const akunList = [{ id: 'kas_besar', nama: 'Kas besar (tunai)' }, ...rekening.map(r => ({ id: r.id, nama: r.nama }))];
  // Buku kas tiap akun dihitung sekali, lalu dipakai untuk saldo, total, dan catatan terakhir
  const semuaBuku = akunList.map(a => ({ ...a, baris: mulai ? AppStore.getBukuKas(a.id) : [] }));
  const saldoDari = (id: string) => { const b = semuaBuku.find(x => x.id === id)?.baris || []; return b.length ? b[b.length - 1].saldo : 0; };
  const saldoKasBesar = saldoDari('kas_besar');
  const totalUangOwner = semuaBuku.reduce((a, x) => a + saldoDari(x.id), 0);
  const buku = (semuaBuku.find(x => x.id === bukuAkun)?.baris || []).slice().reverse();
  const terakhir = semuaBuku.flatMap(x => x.baris.map((b, i) => ({ ...b, i, akunId: x.id, akunNama: x.nama })))
    .sort((a, b) => new Date(b.waktu).getTime() - new Date(a.waktu).getTime() || b.i - a.i).slice(0, 5);

  // Uang usaha yang belum di tangan owner. Setoran tutup shift yang terbawa ke shift baru sudah termasuk di laci, jadi tidak dijumlah dua kali.
  const sudahDiLaci = shift ? menunggu.filter(s => s.saat_tutup && s.dibawa_ke_shift_baru).reduce((a, s) => a + s.nominal, 0) : 0;
  const daftarPegangan = AppStore.getUangPegangan();
  const uangPegangan = Array.from(new Set(daftarPegangan.map(x => x.kasir_id))).reduce((a, id) => a + Math.max(0, AppStore.getSaldoPegangan(id)), 0)
    + daftarPegangan.filter(x => x.status === 'menunggu').reduce((a, x) => a + x.nominal, 0);
  const totalDiLuar = totalMenunggu - sudahDiLaci + saldoLaci + uangDiKurir + uangPegangan;

  const hutangBuka = AppStore.getHutangToko().filter(h => h.status !== 'lunas' && (h.sisa_hutang || 0) > 0);
  const totalHutang = hutangBuka.reduce((a, h) => a + (h.sisa_hutang || 0), 0);

  const jalankan = (fn: () => void, pesanSukses: string): boolean => {
    try {
      fn();
      alert(pesanSukses);
      return true;
    } catch (err: any) {
      alert(err.message || 'Gagal menyimpan.');
      return false;
    }
  };

  const handleTerima = (s: SetoranOwner) => {
    const diterima = diterimaInput[s.id] ?? s.nominal;
    try {
      const hasil = AppStore.terimaSetoranOwner(s.id, diterima);
      const selisih = hasil.selisih || 0;
      alert(selisih === 0
        ? `Setoran ${fmt(hasil.nominal)} dari ${hasil.kasir_nama} diterima, jumlahnya pas.`
        : `Setoran diterima ${fmt(diterima)} dari ${fmt(hasil.nominal)}. Selisih ${fmt(selisih)} dicatat atas nama ${hasil.kasir_nama}.`);
      setBeda(prev => ({ ...prev, [s.id]: false }));
    } catch (err: any) {
      alert(err.message || 'Gagal menerima setoran.');
    }
  };

  const handleBatalSetoran = async (s: SetoranOwner) => {
    const alasan = await mintaTeks({ judul: `Batalkan setoran ${fmt(s.nominal)} dari ${s.kasir_nama}?`, isi: 'Uangnya kembali dihitung di laci kasir.', label: 'Alasan (mis. salah setor atau dobel)', tombol: 'Batalkan setoran', bahaya: true });
    if (alasan === null) return;
    try {
      AppStore.batalkanSetoranOwner(s.id, alasan);
      alert('Setoran dibatalkan. Uangnya kembali dihitung di laci kasir.');
    } catch (err: any) {
      alert(err.message || 'Gagal membatalkan setoran.');
    }
  };

  const handleAmbil = () => {
    try {
      const hasil = AppStore.ambilDariLaciOlehOwner(ambil, catatanAmbil);
      alert(`${fmt(hasil.nominal)} diambil dari laci dan dicatat.`);
      setAmbil(0);
      setCatatanAmbil('');
      setShowAmbil(false);
    } catch (err: any) {
      alert(err.message || 'Gagal mencatat pengambilan.');
    }
  };

  // Menutup isian "jumlah beda" mengembalikan jumlahnya ke yang diserahkan kasir
  const ubahBeda = (id: string) => {
    if (beda[id]) setDiterimaInput(prev => { const { [id]: _, ...sisa } = prev; void _; return sisa; });
    setBeda(prev => ({ ...prev, [id]: !prev[id] }));
  };

  const gantiTab = (t: Tab, isi?: IsiRiwayat) => {
    setTab(t);
    if (isi) setIsiRiwayat(isi);
    window.scrollTo(0, 0);
  };

  const handleMulai = () => {
    jalankan(() => AppStore.mulaiKeuangan(awalKasBesar, awalRekening), 'Pencatatan keuangan dimulai. Saldo awal sudah tersimpan.');
  };

  const bukaAksi = (id: JenisAksi) => {
    setAksi(id);
    setShowMenuAksi(false);
    setNominal(0);
    setKet('');
    setAkun('kas_besar');
    const rek = rekening[0]?.id || '';
    setDari(id === 'setor_bank' ? 'kas_besar' : rek);
    setKe(id === 'tarik_bank' ? 'kas_besar' : id === 'transfer' ? (rekening[1]?.id || '') : rek);
  };

  const simpanAksi = () => {
    if (!aksi) return;
    let ok = false;
    if (aksi === 'tambah_modal') ok = jalankan(() => AppStore.tambahModal(akun, nominal, ket), 'Tambah modal tercatat.');
    else if (aksi === 'prive') ok = jalankan(() => AppStore.catatPrive(akun, nominal, ket), 'Prive tercatat.');
    else if (aksi === 'setor_bank') ok = jalankan(() => AppStore.pindahDana('kas_besar', ke, nominal, ket), 'Setor tunai ke bank tercatat.');
    else if (aksi === 'tarik_bank') ok = jalankan(() => AppStore.pindahDana(dari, 'kas_besar', nominal, ket), 'Tarik tunai tercatat.');
    else if (aksi === 'transfer') ok = jalankan(() => AppStore.pindahDana(dari, ke, nominal, ket), 'Transfer antar rekening tercatat.');
    else if (aksi === 'modal_laci') ok = jalankan(() => AppStore.modalUntukLaci(nominal, ket), 'Modal untuk laci tercatat. Angkanya muncul otomatis saat buka shift berikutnya.');
    else if (aksi === 'koreksi') ok = jalankan(() => AppStore.koreksiSaldo(akun, nominal, ket), 'Koreksi saldo tercatat.');
    if (ok) setAksi(null);
  };

  const pilihAkun = (id: string, nilai: string, set: (v: string) => void, daftar = akunList, label = 'Akun') => (
    <div className="form-group" style={{ marginBottom: '10px' }}>
      <label className="form-label" htmlFor={id}>{label}</label>
      <select id={id} className="form-input" value={nilai} onChange={(e) => set(e.target.value)}>
        {daftar.map(a => <option key={a.id} value={a.id}>{a.nama} - {fmt(AppStore.getSaldoAkun(a.id))}</option>)}
      </select>
    </div>
  );

  // Satu baris uang masuk atau keluar
  const barisBuku = (b: { waktu: string; keterangan: string; masuk: number; keluar: number }, kunci: string, ketKiri: string, ketKanan?: string) => (
    <li key={kunci}>
      <div>
        <span>{b.keterangan}</span>
        <small>{ketKiri}</small>
      </div>
      <div style={{ textAlign: 'right' }}>
        <strong style={{ color: b.masuk > 0 ? 'var(--c-green)' : 'var(--c-red)' }}>{b.masuk > 0 ? '+' : '-'}{fmt(b.masuk > 0 ? b.masuk : b.keluar)}</strong>
        {ketKanan && <small>{ketKanan}</small>}
      </div>
    </li>
  );

  const tombolTab = (id: Tab, nama: string, Ikon: typeof Wallet, jumlah = 0) => (
    <button type="button" role="tab" id={`tab-${id}`} aria-selected={tab === id} aria-controls={`panel-${id}`} className="tab-tombol" onClick={() => gantiTab(id)}>
      <Ikon size={18} aria-hidden="true" /> {nama}
      {jumlah > 0 && <span className="tab-angka" aria-label={`${jumlah} setoran menunggu`}>{jumlah}</span>}
    </button>
  );

  const tombolAksi = (nama: string, Ikon: typeof Wallet, buka: () => void) => (
    <button type="button" aria-haspopup="dialog" onClick={buka}><Ikon size={20} aria-hidden="true" /> {nama}</button>
  );

  // Kalau ada kasir yang mengembalikan sisa uang pegangan, kartunya naik ke atas karena perlu diterima
  const sisaKembali = daftarPegangan.some(x => x.jenis === 'kembali' && x.status === 'menunggu');
  const kartuPegangan = mulai && <PeganganOwnerSection buka={showPegangan} onTutup={tutupPegangan} />;

  const rupiahMinus = (n: number) => (n < 0 ? 'var(--c-red)' : 'var(--text-main)');

  const aksiInfo = AKSI.find(a => a.id === aksi);
  const perluRekening = aksi && ['setor_bank', 'tarik_bank', 'transfer'].includes(aksi) && rekening.length === 0;

  return (
    <div style={{ padding: '16px', maxWidth: '900px', margin: '0 auto' }}>
      <h1 className="page-title" style={{ margin: '4px 0 12px' }}>Keuangan Owner</h1>

      <div className="glass-card tab-bar" role="tablist" aria-label="Bagian keuangan" style={{ marginBottom: '16px' }}>
        {tombolTab('uang', 'Uang', Wallet, menunggu.length)}
        {tombolTab('riwayat', 'Riwayat', History)}
        {tombolTab('atur', 'Atur', Settings2)}
      </div>

      <div role="tabpanel" id="panel-uang" aria-labelledby="tab-uang" hidden={tab !== 'uang'}>
      {menunggu.length > 0 && (
        <section className="perlu-tindakan" aria-labelledby="judul-menunggu" style={{ marginBottom: '16px' }}>
          <h2 id="judul-menunggu" className="judul-ringkasan" style={{ marginBottom: '4px' }}>Setoran menunggu Anda terima</h2>
          {menunggu.map(s => {
            const nilai = diterimaInput[s.id] ?? s.nominal;
            const selisih = nilai - s.nominal;
            return (
              <div key={s.id} className="setoran-tunggu">
                <div className="setoran-kepala">
                  <div>
                    <strong>{s.kasir_nama}</strong>
                    <small>{waktu(s.waktu)}{s.saat_tutup ? ' - saat tutup shift' : ''}{s.catatan && !s.saat_tutup ? ` - ${s.catatan}` : ''}</small>
                  </div>
                  <strong className="setoran-jumlah">{fmt(s.nominal)}</strong>
                </div>
                {beda[s.id] && (
                  <div>
                    <label className="form-label" htmlFor={`terima-${s.id}`} style={{ display: 'block', marginBottom: '6px' }}>Uang yang benar-benar diterima (Rp)</label>
                    <input
                      id={`terima-${s.id}`}
                      type="number"
                      inputMode="numeric"
                      className="form-input"
                      value={nilai === 0 ? '0' : nilai || ''}
                      onChange={(e) => setDiterimaInput(prev => ({ ...prev, [s.id]: Number(e.target.value) }))}
                    />
                    {selisih !== 0 && (
                      <p role="status" style={{ fontSize: '0.85rem', margin: '6px 0 0', color: selisih < 0 ? 'var(--c-red)' : 'var(--c-sky)' }}>
                        Selisih {fmt(selisih)} akan dicatat atas nama {s.kasir_nama}.
                      </p>
                    )}
                  </div>
                )}
                <div className="setoran-tombol">
                  <button type="button" className="btn btn-success" onClick={() => handleTerima(s)}>
                    <Check size={18} aria-hidden="true" /> Terima {fmt(nilai)}
                  </button>
                  <button type="button" className="btn btn-secondary" aria-expanded={!!beda[s.id]} onClick={() => ubahBeda(s.id)}>
                    {beda[s.id] ? 'Tidak jadi' : 'Jumlah beda atau salah'}
                  </button>
                  {beda[s.id] && (
                    <button type="button" className="btn btn-secondary" onClick={() => handleBatalSetoran(s)} style={{ color: 'var(--c-red)' }}>
                      Batalkan setoran ini
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </section>
      )}

      {!mulai && (
        <section className="glass-card" aria-labelledby="judul-mulai" style={{ padding: '16px', marginBottom: '20px', border: '1px solid var(--c-primary)' }}>
          <h2 id="judul-mulai" className="judul-ringkasan">Mulai catat kas besar dan rekening</h2>
          <p style={{ fontSize: '0.85rem', color: 'var(--text-muted)', margin: '0 0 10px' }}>
            Isi saldo awal sekarang. Pencatatan berjalan mulai saat ini, riwayat sebelumnya tidak dihitung ulang.
          </p>
          <label className="form-label" htmlFor="awal-kas-besar">Uang tunai di kas besar (Rp)</label>
          <input id="awal-kas-besar" type="number" inputMode="numeric" className="form-input" value={awalKasBesar || ''} onChange={(e) => setAwalKasBesar(Number(e.target.value))} placeholder="0" />
          <div className="form-label" style={{ marginTop: '12px' }}>Rekening bank / dompet digital</div>
          {awalRekening.map((r, i) => (
            <div key={i} style={{ display: 'flex', gap: '8px', marginBottom: '8px' }}>
              <input aria-label={`Nama rekening ${i + 1}`} className="form-input" value={r.nama} onChange={(e) => setAwalRekening(list => list.map((x, j) => (j === i ? { ...x, nama: e.target.value } : x)))} placeholder="Nama rekening" />
              <input aria-label={`Saldo awal rekening ${i + 1}`} type="number" inputMode="numeric" className="form-input" value={r.saldo || ''} onChange={(e) => setAwalRekening(list => list.map((x, j) => (j === i ? { ...x, saldo: Number(e.target.value) } : x)))} placeholder="Saldo" />
            </div>
          ))}
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => setAwalRekening(list => [...list, { nama: '', saldo: 0 }])}>
            <Plus size={14} aria-hidden="true" /> Tambah rekening
          </button>
          <button type="button" className="btn btn-primary btn-lg" onClick={handleMulai} style={{ width: '100%', marginTop: '14px' }}>
            Mulai pencatatan
          </button>
        </section>
      )}

      {sisaKembali && kartuPegangan}

      <div className="rincian-ringkasan" style={{ marginBottom: '16px' }}>
        {mulai && (
          <section className="glass-card" aria-labelledby="judul-total">
            <h2 id="judul-total" className="angka-judul">Total uang usaha</h2>
            <div className="keu-total" style={{ color: rupiahMinus(totalUangOwner) }}>{fmt(totalUangOwner)}</div>
            <ul>
              {akunList.map(a => (
                <li key={a.id}><span>{a.nama}</span><strong style={{ color: rupiahMinus(saldoDari(a.id)) }}>{fmt(saldoDari(a.id))}</strong></li>
              ))}
            </ul>
          </section>
        )}
        <section className="glass-card" aria-labelledby="judul-luar">
          <h2 id="judul-luar" className="angka-judul">Belum sampai ke Anda</h2>
          <div className="keu-total">{fmt(totalDiLuar)}</div>
          <ul>
            <li><span>Setoran menunggu diterima{sudahDiLaci > 0 ? <small>{fmt(sudahDiLaci)} masih di laci, dihitung sekali</small> : null}</span><strong>{fmt(totalMenunggu)}</strong></li>
            <li><span>Di laci kasir{shift ? <small>Shift {shift.kasir_nama || ''} berjalan</small> : null}</span><strong>{shift ? fmt(saldoLaci) : 'Tidak ada shift'}</strong></li>
            <li><span>Di kurir</span><strong>{fmt(uangDiKurir)}</strong></li>
            {uangPegangan > 0 && <li><span>Uang pegangan kasir</span><strong>{fmt(uangPegangan)}</strong></li>}
          </ul>
        </section>
      </div>

      <section className="glass-card" aria-labelledby="judul-catat" style={{ padding: '16px 18px', marginBottom: '16px' }}>
        <h2 id="judul-catat" className="judul-ringkasan">Catat transaksi</h2>
        <div className="aksi-keuangan">
          {mulai && tombolAksi('Pengeluaran', Receipt, () => setShowPengeluaran(true))}
          {tombolAksi('Ambil dari laci', Store, () => { setAmbil(0); setCatatanAmbil(''); setShowAmbil(true); })}
          {mulai && tombolAksi('Setor ke bank', Landmark, () => bukaAksi('setor_bank'))}
          {mulai && tombolAksi('Uang pegangan', HandCoins, () => setShowPegangan(true))}
          {tombolAksi('Hutang toko', NotebookPen, () => setShowHutang(true))}
          {mulai && tombolAksi('Lainnya', MoreHorizontal, () => setShowMenuAksi(true))}
        </div>
      </section>

      {!sisaKembali && kartuPegangan}

      {hutangBuka.length > 0 && (
        <section className="glass-card" aria-labelledby="judul-hutang-toko" style={{ padding: '16px 18px', marginBottom: '16px' }}>
          <div className="keu-kepala">
            <h2 id="judul-hutang-toko" className="judul-ringkasan">Hutang toko belum lunas</h2>
            <strong style={{ color: 'var(--c-red)' }}>{fmt(totalHutang)}</strong>
          </div>
          <ul className="keu-daftar">
            {hutangBuka.slice(0, 5).map(h => (
              <li key={h.id}>
                <div>
                  <span>{h.nama_pihak}</span>
                  <small>
                    {new Date(h.tanggal).toLocaleDateString('id-ID', { day: '2-digit', month: 'short', year: 'numeric' })} - {h.peruntukan}
                    {h.total_dibayar > 0 ? ` - sudah dibayar ${fmt(h.total_dibayar)} dari ${fmt(h.nominal_hutang)}` : ''}
                  </small>
                </div>
                <strong>{fmt(h.sisa_hutang)}</strong>
              </li>
            ))}
          </ul>
          <p className="keu-kosong" style={{ marginTop: '8px' }}>
            {hutangBuka.length > 5 ? `Dan ${hutangBuka.length - 5} lainnya. ` : ''}Untuk membayar, tekan &quot;Pengeluaran&quot; lalu pilih &quot;Bayar hutang toko&quot;.
          </p>
        </section>
      )}

      {mulai && (
        <section className="glass-card" aria-labelledby="judul-terakhir" style={{ padding: '16px 18px', marginBottom: '16px' }}>
          <div className="keu-kepala">
            <h2 id="judul-terakhir" className="judul-ringkasan">Uang masuk dan keluar terakhir</h2>
            {terakhir.length > 0 && <button type="button" className="btn btn-secondary btn-sm" onClick={() => gantiTab('riwayat', 'buku')}>Lihat semua</button>}
          </div>
          {terakhir.length === 0 ? (
            <p className="keu-kosong">Belum ada catatan.</p>
          ) : (
            <ul className="keu-daftar">{terakhir.map(b => barisBuku(b, `${b.akunId}-${b.id}`, `${b.akunId === 'kas_besar' ? 'Kas besar' : b.akunNama}, ${waktu(b.waktu)}`))}</ul>
          )}
        </section>
      )}

      {jumlahDobel > 0 && (
        <div className="keu-dobel">
          <span>Ada {jumlahDobel} catatan yang kemungkinan dobel dalam 14 hari terakhir.</span>
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => gantiTab('atur')}>Periksa</button>
        </div>
      )}
      </div>

      <div role="tabpanel" id="panel-riwayat" aria-labelledby="tab-riwayat" hidden={tab !== 'riwayat'}>
        <div className="seg-grid seg-tiga" role="radiogroup" aria-label="Pilih riwayat" style={{ marginBottom: '16px' }}>
          {([['buku', 'Buku kas'], ['setoran', 'Setoran kasir'], ['selisih', 'Selisih kasir']] as [IsiRiwayat, string][]).map(([id, nama]) => (
            <button key={id} type="button" role="radio" aria-checked={isiRiwayat === id} className="seg-btn" onClick={() => setIsiRiwayat(id)}>{nama}</button>
          ))}
        </div>

        {isiRiwayat === 'buku' && (
          <section className="glass-card" aria-labelledby="judul-buku" style={{ padding: '16px 18px' }}>
            <h2 id="judul-buku" className="judul-ringkasan">Buku kas</h2>
            {!mulai ? (
              <p className="keu-kosong">Buku kas terisi setelah Anda menekan &quot;Mulai pencatatan&quot; di tab Uang.</p>
            ) : (
              <>
                {pilihAkun('buku-akun', bukuAkun, (v) => { setBukuAkun(v); setTampilBuku(PER_HALAMAN); }, akunList, 'Kas besar atau rekening')}
                {buku.length === 0 ? (
                  <p className="keu-kosong">Belum ada catatan.</p>
                ) : (
                  <ul className="keu-daftar">{buku.slice(0, tampilBuku).map(b => barisBuku(b, b.id, waktu(b.waktu), `Saldo ${fmt(b.saldo)}`))}</ul>
                )}
                {buku.length > tampilBuku && (
                  <button type="button" className="btn btn-secondary" style={{ width: '100%', marginTop: '10px' }} onClick={() => setTampilBuku(n => n + PER_HALAMAN)}>
                    Tampilkan lebih banyak ({tampilBuku} dari {buku.length})
                  </button>
                )}
              </>
            )}
          </section>
        )}

        {isiRiwayat === 'setoran' && (
          <>
            <section className="glass-card" aria-labelledby="judul-riwayat" style={{ padding: '16px 18px', marginBottom: '16px' }}>
              <h2 id="judul-riwayat" className="judul-ringkasan">Setoran kasir dan uang yang diambil</h2>
              {riwayat.length === 0 ? (
                <p className="keu-kosong">Belum ada riwayat.</p>
              ) : (
                <ul className="keu-daftar">
                  {riwayat.slice(0, tampilSetoran).map(s => {
                    const batal = s.status === 'dibatalkan';
                    return (
                      <li key={s.id} style={{ opacity: batal ? 0.6 : 1 }}>
                        <div>
                          <span>{s.jenis === 'ambil_owner' ? 'Diambil owner dari laci' : `Dari ${s.kasir_nama}`}</span>
                          <small>
                            {waktu(s.waktu)}
                            {batal ? ` - dibatalkan${s.dibatalkan_oleh ? ' oleh ' + s.dibatalkan_oleh : ''}${s.alasan_batal ? ': ' + s.alasan_batal : ''}` : s.diterima_oleh ? ` - diterima ${s.diterima_oleh}` : ''}
                            {s.catatan ? ` - ${s.catatan}` : ''}
                          </small>
                          {!!s.selisih && (
                            <small style={{ fontWeight: 700, color: s.selisih < 0 ? 'var(--c-red)' : 'var(--c-sky)' }}>Selisih {fmt(s.selisih)} (diserahkan {fmt(s.nominal)})</small>
                          )}
                        </div>
                        <strong style={{ textDecoration: batal ? 'line-through' : 'none' }}>{fmt(s.status === 'diterima' ? (s.nominal_diterima ?? s.nominal) : s.nominal)}</strong>
                      </li>
                    );
                  })}
                </ul>
              )}
              {riwayat.length > tampilSetoran && (
                <button type="button" className="btn btn-secondary" style={{ width: '100%', marginTop: '10px' }} onClick={() => setTampilSetoran(n => n + PER_HALAMAN)}>
                  Tampilkan lebih banyak ({tampilSetoran} dari {riwayat.length})
                </button>
              )}
            </section>
            {mulai && (
              <section className="glass-card" aria-labelledby="judul-riwayat-pegangan" style={{ padding: '16px 18px' }}>
                <h2 id="judul-riwayat-pegangan" className="judul-ringkasan">Uang pegangan kasir</h2>
                <RiwayatPegangan />
              </section>
            )}
          </>
        )}

        {isiRiwayat === 'selisih' && (
          <section aria-labelledby="judul-laporan">
            <h2 id="judul-laporan" className="judul-ringkasan">Selisih kasir</h2>
            <LaporanSelisihKasir />
          </section>
        )}
      </div>

      <div role="tabpanel" id="panel-atur" aria-labelledby="tab-atur" hidden={tab !== 'atur'}>
        {mulai && (
          <section className="glass-card" aria-labelledby="judul-rekening" style={{ padding: '16px 18px', marginBottom: '16px' }}>
            <h2 id="judul-rekening" className="judul-ringkasan">Rekening dan penjualan non-tunai</h2>
            {rekening.length === 0 ? (
              <p style={{ fontSize: '0.85rem', color: 'var(--text-muted)', margin: '0 0 10px' }}>Belum ada rekening. Tambahkan dulu supaya penjualan non-tunai tercatat.</p>
            ) : (
              <>
                <p style={{ fontSize: '0.85rem', color: 'var(--text-muted)', margin: '0 0 8px' }}>Uang dari penjualan non-tunai masuk otomatis ke rekening pilihan ini:</p>
                {(['transfer', 'qris', 'edc'] as const).map(m => (
                  <div key={m} className="form-group" style={{ marginBottom: '8px' }}>
                    <label className="form-label" htmlFor={`rek-${m}`}>{m === 'transfer' ? 'Transfer' : m.toUpperCase()}</label>
                    <select
                      id={`rek-${m}`}
                      className="form-input"
                      value={AppStore.getRekeningUntukMetode(m) || ''}
                      onChange={(e) => AppStore.setRekeningMetode(m, e.target.value)}
                    >
                      {rekening.map(r => <option key={r.id} value={r.id}>{r.nama}</option>)}
                    </select>
                  </div>
                ))}
              </>
            )}
            <div className="form-label" style={{ marginTop: '10px' }}>Tambah rekening baru</div>
            <div style={{ display: 'flex', gap: '8px', marginBottom: '8px' }}>
              <input aria-label="Nama rekening baru" className="form-input" value={namaRekBaru} onChange={(e) => setNamaRekBaru(e.target.value)} placeholder="Nama rekening" />
              <input aria-label="Saldo awal rekening baru" type="number" inputMode="numeric" className="form-input" value={saldoRekBaru || ''} onChange={(e) => setSaldoRekBaru(Number(e.target.value))} placeholder="Saldo awal" />
            </div>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => { if (jalankan(() => { AppStore.tambahRekening(namaRekBaru, saldoRekBaru); }, 'Rekening ditambahkan.')) { setNamaRekBaru(''); setSaldoRekBaru(0); } }}
            >
              <Plus size={14} aria-hidden="true" /> Tambah rekening
            </button>
          </section>
        )}
        <KoreksiKeuanganSection onJumlahDobel={setJumlahDobel} />
      </div>

      <HutangTokoOwnerSheet isOpen={showHutang} onClose={() => setShowHutang(false)} />
      <PengeluaranOwnerSheet isOpen={showPengeluaran} onClose={() => setShowPengeluaran(false)} onSaved={(p) => setStruk(p)} />
      <ExpenseReceiptModal pengeluaran={struk} onClose={() => setStruk(null)} />

      {showAmbil && (
        <div className="sheet-overlay" onClick={() => setShowAmbil(false)}>
          <div className="sheet" role="dialog" aria-modal="true" aria-labelledby="judul-ambil" onClick={(e) => e.stopPropagation()}>
            <div className="sheet-header">
              <h2 id="judul-ambil" className="sheet-title">Ambil uang dari laci</h2>
              <button type="button" className="icon-btn" aria-label="Tutup" onClick={() => setShowAmbil(false)}><X size={20} aria-hidden="true" /></button>
            </div>
            {!shift ? (
              <p style={{ color: 'var(--text-muted)', fontSize: '0.95rem' }}>Belum ada shift yang dibuka, jadi belum ada laci yang bisa diambil.</p>
            ) : (
              <>
                <p style={{ fontSize: '0.85rem', color: 'var(--text-muted)', margin: '0 0 12px' }}>
                  Langsung sah tanpa menunggu kasir. Uang laci saat ini sekitar <strong style={{ color: 'var(--text-main)' }}>{fmt(saldoLaci)}</strong>.
                </p>
                <div className="form-group" style={{ marginBottom: '10px' }}>
                  <label className="form-label" htmlFor="ambil-nominal">Uang yang diambil (Rp)</label>
                  <input id="ambil-nominal" type="number" inputMode="numeric" className="form-input" value={ambil || ''} onChange={(e) => setAmbil(Number(e.target.value))} placeholder="0" />
                </div>
                <div className="form-group" style={{ marginBottom: '14px' }}>
                  <label className="form-label" htmlFor="ambil-catatan">Catatan (opsional)</label>
                  <input id="ambil-catatan" type="text" className="form-input" value={catatanAmbil} onChange={(e) => setCatatanAmbil(e.target.value)} placeholder="Contoh: diambil siang" />
                </div>
                <button type="button" className="btn btn-primary btn-lg" onClick={handleAmbil} style={{ width: '100%' }}>
                  <HandCoins size={20} aria-hidden="true" /> Catat pengambilan
                </button>
              </>
            )}
          </div>
        </div>
      )}

      {showMenuAksi && (
        <div className="sheet-overlay" onClick={() => setShowMenuAksi(false)}>
          <div className="sheet" role="dialog" aria-modal="true" aria-labelledby="judul-menu-aksi" onClick={(e) => e.stopPropagation()}>
            <div className="sheet-header">
              <h2 id="judul-menu-aksi" className="sheet-title">Transaksi lainnya</h2>
              <button type="button" className="icon-btn" aria-label="Tutup" onClick={() => setShowMenuAksi(false)}><X size={20} aria-hidden="true" /></button>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
              {AKSI.filter(a => a.id !== 'setor_bank').map(a => (
                <button
                  key={a.id}
                  type="button"
                  onClick={() => bukaAksi(a.id)}
                  style={{ textAlign: 'left', minHeight: '56px', padding: '10px 14px', borderRadius: '12px', border: '1px solid var(--glass-border)', background: 'var(--w-5)', color: 'inherit', cursor: 'pointer' }}
                >
                  <span style={{ display: 'block', fontWeight: 700 }}>{a.judul}</span>
                  <span style={{ display: 'block', fontSize: '0.85rem', color: 'var(--text-muted)' }}>{a.desk}</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {aksi && aksiInfo && (
        <div className="sheet-overlay" onClick={() => setAksi(null)}>
          <div className="sheet" role="dialog" aria-modal="true" aria-labelledby="judul-aksi" onClick={(e) => e.stopPropagation()}>
            <div className="sheet-header">
              <h2 id="judul-aksi" className="sheet-title">{aksiInfo.judul}</h2>
              <button type="button" className="icon-btn" aria-label="Tutup" onClick={() => setAksi(null)}><X size={20} aria-hidden="true" /></button>
            </div>
            <p style={{ fontSize: '0.85rem', color: 'var(--text-muted)', margin: '0 0 12px' }}>{aksiInfo.desk}</p>

            {perluRekening ? (
              <>
                <p style={{ color: 'var(--c-amber)', marginBottom: '12px' }}>Belum ada rekening. Tambahkan dulu di tab Atur.</p>
                <button type="button" className="btn btn-secondary" style={{ width: '100%' }} onClick={() => { setAksi(null); gantiTab('atur'); }}>Buka tab Atur</button>
              </>
            ) : (
              <>
                {['tambah_modal', 'prive', 'koreksi'].includes(aksi) && pilihAkun('aksi-akun', akun, setAkun)}
                {aksi === 'setor_bank' && pilihAkun('aksi-ke', ke, setKe, rekening.map(r => ({ id: r.id, nama: r.nama })), 'Setor ke rekening')}
                {aksi === 'tarik_bank' && pilihAkun('aksi-dari', dari, setDari, rekening.map(r => ({ id: r.id, nama: r.nama })), 'Tarik dari rekening')}
                {aksi === 'transfer' && (
                  <>
                    {pilihAkun('aksi-dari', dari, setDari, rekening.map(r => ({ id: r.id, nama: r.nama })), 'Dari rekening')}
                    {pilihAkun('aksi-ke', ke, setKe, rekening.map(r => ({ id: r.id, nama: r.nama })), 'Ke rekening')}
                  </>
                )}
                {aksi === 'modal_laci' && (
                  <p style={{ fontSize: '0.85rem', margin: '0 0 10px' }}>Saldo kas besar: <strong>{fmt(saldoKasBesar)}</strong></p>
                )}

                <div className="form-group" style={{ marginBottom: '10px' }}>
                  <label className="form-label" htmlFor="aksi-nominal">{aksi === 'koreksi' ? 'Saldo sebenarnya (Rp)' : 'Nominal (Rp)'}</label>
                  <input id="aksi-nominal" type="number" inputMode="numeric" className="form-input" value={nominal || ''} onChange={(e) => setNominal(Number(e.target.value))} placeholder="0" />
                </div>
                <div className="form-group" style={{ marginBottom: '14px' }}>
                  <label className="form-label" htmlFor="aksi-ket">{aksi === 'koreksi' ? 'Alasan koreksi (wajib)' : 'Keterangan (opsional)'}</label>
                  <input id="aksi-ket" type="text" className="form-input" value={ket} onChange={(e) => setKet(e.target.value)} placeholder={aksi === 'koreksi' ? 'Contoh: cocokkan dengan mutasi bank' : ''} />
                </div>
                <button type="button" className="btn btn-primary btn-lg" onClick={simpanAksi} style={{ width: '100%' }}>
                  Simpan
                </button>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
