'use client';

import { useEffect } from 'react';

const LAPIS = '.sheet-overlay, [data-lapis]';

function lapisTeratas(): HTMLElement | null {
  const z = (el: HTMLElement) => Number(getComputedStyle(el).zIndex) || 0;
  return Array.from(document.querySelectorAll<HTMLElement>(LAPIS))
    .reduce<HTMLElement | null>((atas, el) => (!atas || z(el) >= z(atas) ? el : atas), null);
}

// Menutup lewat tombol tutup milik lembar itu sendiri, jadi akibatnya sama persis dengan menekan X
function tutupLapis(el: HTMLElement) {
  const tombol = el.querySelector<HTMLElement>('[data-tutup]')
    || el.querySelector<HTMLElement>('button[aria-label^="Tutup"]')
    || Array.from(el.querySelectorAll<HTMLElement>('button')).find(b => /^(tutup|batal|kembali)\b/i.test((b.textContent || '').trim()));
  tombol?.click();
}

const diPenanda = () => !!(window.history.state && window.history.state.depoLapis);

// Tombol Kembali di HP menutup lembar/kotak yang sedang terbuka, bukan pindah halaman.
// Saat lembar terbuka, satu "penanda" ditambahkan ke riwayat browser; tombol Kembali memakai penanda itu dulu.
export default function KembaliTutupLapis() {
  useEffect(() => {
    let sebelumnya = diPenanda();
    let terakhir: HTMLElement | null = null;
    let timer: ReturnType<typeof setTimeout> | null = null;

    const periksa = () => {
      timer = null;
      const atas = lapisTeratas();
      if (atas && !diPenanda()) window.history.pushState({ ...window.history.state, depoLapis: true }, '');
      sebelumnya = diPenanda();

      // Lembar baru: fokus dipindah ke dalamnya supaya pembaca layar dan papan tik tidak tertinggal di belakang
      if (atas && atas !== terakhir && !atas.contains(document.activeElement)) {
        const isi = atas.querySelector<HTMLElement>('[role="dialog"]') || (atas.firstElementChild as HTMLElement | null);
        if (isi) {
          if (!isi.hasAttribute('tabindex')) isi.setAttribute('tabindex', '-1');
          isi.focus({ preventScroll: true });
        }
      }
      terakhir = atas;
    };
    const jadwalkan = () => { if (!timer) timer = setTimeout(periksa, 0); };

    const onPop = () => {
      const mundurDariPenanda = sebelumnya && !diPenanda();
      sebelumnya = diPenanda();
      if (!mundurDariPenanda) return;
      const atas = lapisTeratas();
      if (!atas) { window.history.back(); return; } // lembar sudah ditutup lewat tombolnya: penanda dilewati
      tutupLapis(atas);
      setTimeout(periksa, 80); // masih ada lembar lain di bawahnya: pasang penanda lagi
    };

    const pengamat = new MutationObserver(jadwalkan);
    pengamat.observe(document.body, { childList: true, subtree: true });
    window.addEventListener('popstate', onPop);
    jadwalkan();
    return () => {
      pengamat.disconnect();
      window.removeEventListener('popstate', onPop);
      if (timer) clearTimeout(timer);
    };
  }, []);

  return null;
}
