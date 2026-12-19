'use client';

import React, { useRef, useState } from 'react';

// Angka di antara tombol - dan +: bisa diketuk lalu diketik, supaya pembelian banyak tidak perlu menekan + berkali-kali.
export default function AngkaJumlah({ nilai, nama, onUbah }: { nilai: number; nama: string; onUbah: (n: number) => void }) {
  const [ketik, setKetik] = useState<string | null>(null); // null = sedang tidak diketik
  const diubah = useRef(false); // hanya diketuk tanpa mengetik: jumlahnya tidak berubah

  return (
    <input
      type="text"
      inputMode="numeric"
      enterKeyHint="done"
      autoComplete="off"
      className="qty"
      aria-label={`Jumlah ${nama}, bisa diketik`}
      value={ketik ?? String(nilai)}
      placeholder={String(nilai)}
      // Dimulai dari kosong (angka lama tampil samar), supaya angka baru menggantikan, bukan menyambung, angka lama
      onFocus={() => { diubah.current = false; setKetik(''); }}
      onChange={(e) => {
        const teks = e.target.value.replace(/\D/g, '').slice(0, 3);
        diubah.current = true;
        setKetik(teks);
        if (Number(teks) > 0) onUbah(Number(teks));
      }}
      onBlur={() => {
        // Angkanya dihapus atau diisi 0: produk batal dibeli. Baru berlaku setelah selesai mengetik.
        if (diubah.current && Number(ketik) === 0 && nilai !== 0) onUbah(0);
        setKetik(null);
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter') { e.preventDefault(); e.currentTarget.blur(); }
        if (e.key === 'Backspace' || e.key === 'Delete') diubah.current = true; // kotaknya sudah kosong, jadi onChange tidak terpanggil
      }}
    />
  );
}
