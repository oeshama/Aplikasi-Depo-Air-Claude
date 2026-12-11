import { AppStore } from './store';
import { koordinatValid, urlGoogleMaps } from './geo';
import { buatXlsx, buatCsv, KolomEkspor, Sel } from './eksporXlsx';

// Ekspor dan backup data pelanggan: Excel (.xlsx), CSV (Google Sheets), dan backup lengkap (JSON).
// Pelanggan umum (walk-in) tidak ikut karena hanya penampung transaksi tanpa nama.

const KOLOM: KolomEkspor[] = [
  { judul: 'No', lebar: 5, gaya: 'angka' },
  { judul: 'Nama', lebar: 28 },
  { judul: 'Tipe', lebar: 11 },
  { judul: 'No HP / WA', lebar: 16, gaya: 'teks' },
  { judul: 'Alamat', lebar: 40 },
  { judul: 'Zona ongkir', lebar: 22 },
  { judul: 'Latitude', lebar: 13, gaya: 'koordinat' },
  { judul: 'Longitude', lebar: 13, gaya: 'koordinat' },
  { judul: 'Tautan peta', lebar: 14 },
  { judul: 'Status', lebar: 10 },
  { judul: 'Limit hutang (Rp)', lebar: 16, gaya: 'angka' },
  { judul: 'Hutang saat ini (Rp)', lebar: 18, gaya: 'angka' },
  { judul: 'Galon dipinjam', lebar: 14, gaya: 'angka' },
  { judul: 'Harga khusus', lebar: 34 },
  { judul: 'Jumlah pesanan', lebar: 14, gaya: 'angka' },
  { judul: 'Total belanja (Rp)', lebar: 18, gaya: 'angka' },
  { judul: 'Terakhir beli', lebar: 14, gaya: 'teks' },
];

function tanggalLokal(iso: string): string {
  const d = new Date(iso);
  if (isNaN(d.getTime())) return '';
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function siapkanTabelPelanggan(): { kolom: KolomEkspor[]; baris: Sel[][]; jumlah: number; adaKoordinat: number } {
  const zona = new Map(AppStore.getZona().map(z => [z.id, z.nama_zona]));
  const produk = new Map(AppStore.getProduk().map(p => [p.id, p.nama_produk]));

  // Ringkasan pembelian per pelanggan (pesanan batal dan pelunasan hutang tidak dihitung)
  const ringkas = new Map<string, { n: number; total: number; terakhir: string }>();
  AppStore.getPesanan().forEach(p => {
    if (!p || !p.kontak_id || p.status_pesanan === 'batal' || p.tipe_transaksi === 'pelunasan_hutang') return;
    const r = ringkas.get(p.kontak_id) || { n: 0, total: 0, terakhir: '' };
    r.n += 1; r.total += p.total_akhir || 0;
    if (!r.terakhir || p.created_at > r.terakhir) r.terakhir = p.created_at;
    ringkas.set(p.kontak_id, r);
  });

  const daftar = AppStore.getKontak().filter(k => k && k.id !== 'kt-1').sort((a, b) => a.nama.localeCompare(b.nama, 'id'));
  let adaKoordinat = 0;
  const baris: Sel[][] = daftar.map((k, i) => {
    const punya = koordinatValid(k.lat, k.lng);
    if (punya) adaKoordinat += 1;
    const khusus = Object.entries(k.harga_khusus || {})
      .map(([id, harga]) => `${produk.get(id) || id}: ${AppStore.formatRupiah(harga)}`.replace(/ /g, ' ')).join('; ');
    const r = ringkas.get(k.id);
    return [
      i + 1,
      k.nama,
      k.tipe === 'reseller' ? 'Reseller' : 'Pelanggan',
      k.no_hp || '',
      k.alamat || '',
      k.zona_id ? (zona.get(k.zona_id) || '') : '',
      punya ? (k.lat as number) : null,
      punya ? (k.lng as number) : null,
      punya ? { tautan: urlGoogleMaps(k.lat as number, k.lng as number), teks: 'Buka peta' } : null,
      k.aktif === false ? 'Nonaktif' : 'Aktif',
      k.limit_hutang || 0,
      k.hutang_saat_ini || 0,
      k.galon_dipinjam || 0,
      khusus,
      r ? r.n : 0,
      r ? r.total : 0,
      r ? tanggalLokal(r.terakhir) : '',
    ];
  });
  return { kolom: KOLOM, baris, jumlah: daftar.length, adaKoordinat };
}

function unduhBerkas(nama: string, isi: BlobPart, jenis: string) {
  const blob = new Blob([isi], { type: jenis });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = nama;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}

const stempel = () => AppStore.tanggalHariIni();

export function unduhExcelPelanggan(): number {
  const t = siapkanTabelPelanggan();
  const data = buatXlsx('Pelanggan', t.kolom, t.baris);
  unduhBerkas(`pelanggan-depo-${stempel()}.xlsx`, data as unknown as BlobPart, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  return t.jumlah;
}

export function unduhCsvPelanggan(): number {
  const t = siapkanTabelPelanggan();
  unduhBerkas(`pelanggan-depo-${stempel()}.csv`, buatCsv(t.kolom, t.baris), 'text/csv;charset=utf-8');
  return t.jumlah;
}

// Backup lengkap: semua kolom data pelanggan apa adanya (termasuk harga khusus dan kode tautan pesan pribadi),
// ditambah daftar zona dan produk sebagai rujukan nama.
export function unduhBackupPelanggan(): number {
  const kontak = AppStore.getKontak();
  const isi = {
    aplikasi: 'Depo Air',
    jenis: 'backup-pelanggan',
    versi: 1,
    dibuat: new Date().toISOString(),
    jumlah_kontak: kontak.length,
    kontak,
    rujukan: {
      zona: AppStore.getZona().map(z => ({ id: z.id, nama_zona: z.nama_zona })),
      produk: AppStore.getProduk().map(p => ({ id: p.id, nama_produk: p.nama_produk })),
    },
  };
  unduhBerkas(`backup-pelanggan-depo-${stempel()}.json`, JSON.stringify(isi, null, 2), 'application/json');
  return kontak.length;
}
