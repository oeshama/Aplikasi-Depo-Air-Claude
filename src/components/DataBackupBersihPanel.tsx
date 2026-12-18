'use client';

import React, { useState } from 'react';
import { DatabaseBackup, Upload, Download, FileSpreadsheet, Eraser, AlertTriangle } from 'lucide-react';
import { AppStore } from '@/lib/store';
import {
  GRUP_BACKUP, jumlahGrup, buatBackup, bacaBackup, pulihkanBackup, IsiBackup,
  buatTemplateXlsx, siapkanImporExcel, RingkasanImpor,
} from '@/lib/backupData';

function unduh(nama: string, isi: BlobPart, jenis: string) {
  const url = URL.createObjectURL(new Blob([isi], { type: jenis }));
  const a = document.createElement('a');
  a.href = url; a.download = nama;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}

const kartu: React.CSSProperties = { padding: '20px', borderLeft: '4px solid var(--c-sky)' };
const kotak: React.CSSProperties = { display: 'flex', gap: '10px', alignItems: 'flex-start', padding: '10px 12px', border: '1px solid var(--glass-border)', borderRadius: '10px', background: 'var(--inset-60)', cursor: 'pointer' };

// Bagian "Data dan reset": backup pilihan, impor backup, template dan impor Excel, serta pembersihan data uji
export default function DataBackupBersihPanel() {
  const [pilihEkspor, setPilihEkspor] = useState<string[]>(() => GRUP_BACKUP.filter(g => !g.berat).map(g => g.id));
  const [jumlah, setJumlah] = useState<Record<string, number>>({});
  const [pesan, setPesan] = useState('');
  const [isiBackup, setIsiBackup] = useState<IsiBackup | null>(null);
  const [pilihImpor, setPilihImpor] = useState<string[]>([]);
  const [konfImpor, setKonfImpor] = useState('');
  const [excel, setExcel] = useState<{ ringkasan: RingkasanImpor; terapkan: () => void } | null>(null);
  const [konfBersih, setKonfBersih] = useState('');

  React.useEffect(() => {
    const j: Record<string, number> = {};
    GRUP_BACKUP.forEach(g => { j[g.id] = jumlahGrup(g); });
    setJumlah(j);
  }, []);

  const toggle = (arr: string[], set: (v: string[]) => void, id: string) => set(arr.includes(id) ? arr.filter(x => x !== id) : [...arr, id]);

  const unduhBackup = () => {
    if (pilihEkspor.length === 0) { setPesan('Centang minimal satu data yang mau dicadangkan.'); return; }
    const b = buatBackup(pilihEkspor);
    unduh(b.nama, b.teks, 'application/json');
    setPesan(`Backup berisi ${b.jumlahGrup} kelompok data diunduh (${b.nama}). Simpan berkasnya di tempat aman, misalnya Google Drive.`);
  };

  const pilihBerkasBackup = async (f: File | undefined) => {
    setIsiBackup(null); setKonfImpor('');
    if (!f) return;
    try {
      const isi = bacaBackup(await f.text());
      setIsiBackup(isi);
      setPilihImpor(isi.grupAda.map(x => x.grup.id));
      setPesan('');
    } catch (e: any) { setPesan(e?.message || 'Berkas tidak bisa dibaca.'); }
  };

  const jalankanImpor = () => {
    if (!isiBackup) return;
    if (pilihImpor.length === 0) { setPesan('Centang minimal satu data yang mau dipulihkan.'); return; }
    if (konfImpor.trim().toUpperCase() !== 'IMPOR') { setPesan('Ketik kata IMPOR untuk mengonfirmasi.'); return; }
    try {
      const n = pulihkanBackup(isiBackup, pilihImpor);
      setPesan(`Selesai. ${n} bagian data dipulihkan. Halaman akan dimuat ulang.`);
      setTimeout(() => window.location.reload(), 1200);
    } catch (e: any) { setPesan(e?.message || 'Gagal memulihkan data.'); }
  };

  const pilihBerkasExcel = async (f: File | undefined) => {
    setExcel(null);
    if (!f) return;
    try {
      const buf = new Uint8Array(await f.arrayBuffer());
      setExcel(siapkanImporExcel(buf));
      setPesan('');
    } catch (e: any) { setPesan(e?.message || 'Berkas Excel tidak bisa dibaca.'); }
  };

  const terapkanExcel = () => {
    if (!excel) return;
    excel.terapkan();
    setExcel(null);
    setPesan('Impor Excel selesai. Data pelanggan, produk, dan zona sudah diperbarui.');
  };

  const bersihkan = () => {
    if (konfBersih.trim().toUpperCase() !== 'BERSIH') { setPesan('Ketik kata BERSIH untuk mengonfirmasi.'); return; }
    AppStore.bersihkanDataUji();
    setKonfBersih('');
    setPesan('Data uji sudah dibersihkan. Pelanggan, produk, zona, dan karyawan tetap ada. Halaman akan dimuat ulang.');
    setTimeout(() => window.location.reload(), 1200);
  };

  const rExcel = excel?.ringkasan;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
      {pesan && (
        <div role="status" className="glass-card" style={{ padding: '12px 16px', fontWeight: 600, border: '1px solid var(--c-sky)' }}>{pesan}</div>
      )}

      <div className="glass-card" style={kartu}>
        <h3 style={{ fontSize: '1.1rem', fontWeight: 800, display: 'flex', alignItems: 'center', gap: '8px' }}>
          <DatabaseBackup size={20} aria-hidden="true" /> Backup data (pilih sendiri)
        </h3>
        <p style={{ color: 'var(--text-muted)', fontSize: '0.85rem', margin: '4px 0 12px' }}>
          Centang data yang mau dicadangkan, lalu unduh. Password tidak ikut tersimpan di backup.
        </p>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: '8px' }}>
          {GRUP_BACKUP.map(g => (
            <label key={g.id} style={kotak}>
              <input type="checkbox" checked={pilihEkspor.includes(g.id)} onChange={() => toggle(pilihEkspor, setPilihEkspor, g.id)} style={{ marginTop: '3px' }} />
              <span>
                <strong>{g.nama}</strong> <span style={{ color: 'var(--text-muted)', fontSize: '0.85rem' }}>({jumlah[g.id] ?? 0} data)</span>
                <span style={{ display: 'block', color: 'var(--text-muted)', fontSize: '0.85rem' }}>{g.ket}</span>
              </span>
            </label>
          ))}
        </div>
        <div style={{ display: 'flex', gap: '8px', marginTop: '12px', flexWrap: 'wrap' }}>
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => setPilihEkspor(GRUP_BACKUP.map(g => g.id))}>Centang semua</button>
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => setPilihEkspor([])}>Kosongkan</button>
          <button type="button" className="btn btn-primary btn-sm" onClick={unduhBackup}><Download size={16} aria-hidden="true" /> Unduh backup</button>
        </div>
      </div>

      <div className="glass-card" style={kartu}>
        <h3 style={{ fontSize: '1.1rem', fontWeight: 800, display: 'flex', alignItems: 'center', gap: '8px' }}>
          <Upload size={20} aria-hidden="true" /> Impor dari backup
        </h3>
        <p style={{ color: 'var(--text-muted)', fontSize: '0.85rem', margin: '4px 0 12px' }}>
          Pilih berkas backup (.json). Data yang dicentang akan MENGGANTIKAN data yang ada sekarang. Unduh backup dulu kalau data sekarang masih diperlukan.
        </p>
        <input type="file" accept=".json,application/json" onChange={(e) => pilihBerkasBackup(e.target.files?.[0])} aria-label="Pilih berkas backup" />
        {isiBackup && (
          <div style={{ marginTop: '12px' }}>
            {isiBackup.dibuat && <p style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>Backup dibuat {new Date(isiBackup.dibuat).toLocaleString('id-ID')}</p>}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: '8px', marginTop: '6px' }}>
              {isiBackup.grupAda.map(x => (
                <label key={x.grup.id} style={kotak}>
                  <input type="checkbox" checked={pilihImpor.includes(x.grup.id)} onChange={() => toggle(pilihImpor, setPilihImpor, x.grup.id)} style={{ marginTop: '3px' }} />
                  <span><strong>{x.grup.nama}</strong> <span style={{ color: 'var(--text-muted)', fontSize: '0.85rem' }}>({x.jumlah} data di backup, {jumlah[x.grup.id] ?? 0} sekarang)</span></span>
                </label>
              ))}
            </div>
            <div style={{ display: 'flex', gap: '8px', marginTop: '12px', flexWrap: 'wrap', alignItems: 'center' }}>
              <input className="form-input" style={{ maxWidth: '200px' }} placeholder="Ketik IMPOR" aria-label="Ketik IMPOR untuk konfirmasi" value={konfImpor} onChange={(e) => setKonfImpor(e.target.value)} />
              <button type="button" className="btn btn-danger btn-sm" onClick={jalankanImpor}>Pulihkan data terpilih</button>
            </div>
          </div>
        )}
      </div>

      <div className="glass-card" style={kartu}>
        <h3 style={{ fontSize: '1.1rem', fontWeight: 800, display: 'flex', alignItems: 'center', gap: '8px' }}>
          <FileSpreadsheet size={20} aria-hidden="true" /> Template dan impor Excel
        </h3>
        <p style={{ color: 'var(--text-muted)', fontSize: '0.85rem', margin: '4px 0 12px' }}>
          Untuk memasukkan banyak pelanggan, produk, dan zona ongkir sekaligus. Unduh template, isi, lalu impor. Impor hanya menambah atau memperbarui, tidak menghapus. Berkas Excel pelanggan dari menu Pelanggan juga bisa diimpor kembali.
        </p>
        <button type="button" className="btn btn-secondary btn-sm" onClick={() => unduh('template-impor-depo.xlsx', buatTemplateXlsx() as unknown as BlobPart, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')}>
          <Download size={16} aria-hidden="true" /> Unduh template Excel
        </button>
        <div style={{ marginTop: '12px' }}>
          <input type="file" accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" onChange={(e) => pilihBerkasExcel(e.target.files?.[0])} aria-label="Pilih berkas Excel untuk diimpor" />
        </div>
        {rExcel && (
          <div style={{ marginTop: '12px' }}>
            <ul style={{ margin: '0 0 8px 18px', fontSize: '0.95rem' }}>
              {rExcel.lembarDitemukan.includes('Pelanggan') && <li>Pelanggan: {rExcel.pelanggan.baru} baru, {rExcel.pelanggan.diperbarui} diperbarui</li>}
              {rExcel.lembarDitemukan.includes('Produk') && <li>Produk: {rExcel.produk.baru} baru, {rExcel.produk.diperbarui} diperbarui</li>}
              {rExcel.lembarDitemukan.includes('Zona Ongkir') && <li>Zona ongkir: {rExcel.zona.baru} baru, {rExcel.zona.diperbarui} diperbarui</li>}
            </ul>
            {rExcel.peringatan.length > 0 && (
              <div style={{ fontSize: '0.85rem', color: 'var(--c-amber)', marginBottom: '8px' }}>
                <strong>Perhatian ({rExcel.peringatan.length}):</strong>
                <ul style={{ margin: '2px 0 0 18px' }}>
                  {rExcel.peringatan.slice(0, 10).map((p, i) => <li key={i}>{p}</li>)}
                  {rExcel.peringatan.length > 10 && <li>dan {rExcel.peringatan.length - 10} lainnya</li>}
                </ul>
              </div>
            )}
            <button type="button" className="btn btn-primary btn-sm" onClick={terapkanExcel}>Terapkan impor</button>
          </div>
        )}
      </div>

      <div className="glass-card" style={{ ...kartu, borderLeftColor: 'var(--c-red-strong)' }}>
        <h3 style={{ fontSize: '1.1rem', fontWeight: 800, display: 'flex', alignItems: 'center', gap: '8px', color: 'var(--c-red-soft)' }}>
          <Eraser size={20} aria-hidden="true" /> Bersihkan data uji
        </h3>
        <p style={{ fontSize: '0.85rem', margin: '6px 0' }}>
          Menghapus semua riwayat transaksi: nota penjualan, pesanan online, pengeluaran, hutang toko, shift dan foto meteran, setoran, notifikasi, serta keuangan owner (rekening, mutasi, uang pegangan).
        </p>
        <p style={{ fontSize: '0.85rem', margin: '6px 0' }}>
          <strong>Tetap disimpan:</strong> pelanggan dan reseller (hutang dan pinjaman galon mereka jadi 0), produk dan wadah, zona ongkir, karyawan dan akun login, pengaturan toko, serta stok air baku dan meteran.
        </p>
        <p style={{ fontSize: '0.85rem', color: 'var(--c-amber)', margin: '6px 0 10px', display: 'flex', gap: '6px', alignItems: 'flex-start' }}>
          <AlertTriangle size={16} aria-hidden="true" style={{ flexShrink: 0, marginTop: '2px' }} />
          Berlaku di semua perangkat dan tidak bisa dibatalkan. Unduh backup lebih dulu (di atas) kalau ada yang mau disimpan.
        </p>
        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center' }}>
          <input className="form-input" style={{ maxWidth: '200px' }} placeholder="Ketik BERSIH" aria-label="Ketik BERSIH untuk konfirmasi" value={konfBersih} onChange={(e) => setKonfBersih(e.target.value)} />
          <button type="button" className="btn btn-danger btn-sm" onClick={bersihkan}>Bersihkan data uji</button>
        </div>
      </div>
    </div>
  );
}
