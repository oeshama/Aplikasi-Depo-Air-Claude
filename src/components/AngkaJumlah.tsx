'use client';

import React, { useState } from 'react';

// Angka di antara tombol - dan +: bisa diketuk lalu diketik, supaya pembelian banyak tidak perlu menekan + berkali-kali.
export default function AngkaJumlah({ nilai, nama, onUbah }: { nilai: number; nama: string; onUbah: (n: number) => void }) {
  const [ketik, setKetik] = useState<string | null>(null); // null = sedang tidak diketik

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
      onFocus={() => setKetik('')}
      onChange={(e) => {
        const teks = e.target.value.replace(/\D/g, '').slice(0, 3);
        setKetik(teks);
        if (Number(teks) > 0) onUbah(Number(teks));
      }}
      onBlur={() => {
        // Dikosongkan: jumlah sebelumnya tetap dipakai. Angka 0 baru berlaku setelah selesai mengetik.
        if (ketik !== null && ketik !== '' && Number(ketik) === 0 && nilai !== 0) onUbah(0);
        setKetik(null);
      }}
      onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); e.currentTarget.blur(); } }}
    />
  );
}
