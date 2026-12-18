// Kotak tanya di dalam aplikasi, pengganti window.confirm dan window.prompt.
// Tampilannya digambar oleh komponen DialogHost (dipasang sekali di ClientShell).

export interface IsiDialog {
  judul: string;
  isi?: string;          // penjelasan; baris baru dipertahankan
  tombol?: string;       // tulisan tombol untuk melanjutkan
  bahaya?: boolean;      // tombol merah untuk hapus/batalkan
}

export interface IsiTanya extends IsiDialog {
  label: string;         // keterangan kolom isian
  awal?: string;
  contoh?: string;
  wajib?: string;        // diisi pesan kesalahan kalau isian tidak boleh kosong
  angka?: boolean;       // papan tik angka di HP
}

export interface PermintaanDialog {
  jenis: 'konfirmasi' | 'teks';
  data: IsiTanya;
  selesai: (jawab: string | null) => void;
}

let penampil: ((p: PermintaanDialog) => void) | null = null;
let terbuka = false;

export function pasangPenampil(f: ((p: PermintaanDialog) => void) | null) {
  penampil = f;
  if (!f) terbuka = false;
}

function buka(jenis: PermintaanDialog['jenis'], data: IsiTanya): Promise<string | null> {
  // Satu pertanyaan sekali waktu: ketukan ganda dianggap tidak jadi, supaya tidak ada tindakan yang jalan dua kali
  if (terbuka || !penampil) return Promise.resolve(null);
  terbuka = true;
  const tampil = penampil;
  return new Promise(resolve => {
    tampil({ jenis, data, selesai: jawab => { terbuka = false; resolve(jawab); } });
  });
}

// true kalau pengguna menekan tombol lanjut
export async function konfirmasi(data: IsiDialog): Promise<boolean> {
  return (await buka('konfirmasi', { ...data, label: '' })) !== null;
}

// Isian pengguna, atau null kalau tidak jadi
export function mintaTeks(data: IsiTanya): Promise<string | null> {
  return buka('teks', data);
}
