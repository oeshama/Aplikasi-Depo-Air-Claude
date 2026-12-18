// Tetes air yang sama dengan ikon aplikasi (public/icon-*.png), digambar sebagai SVG supaya tajam di semua ukuran
export default function LogoTetes() {
  return (
    <svg viewBox="0 0 100 100" width="100%" height="100%" aria-hidden="true">
      <defs>
        <linearGradient id="logo-tetes" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#0ea5e9" />
          <stop offset="1" stopColor="#03548a" />
        </linearGradient>
      </defs>
      <rect width="100" height="100" rx="22" fill="url(#logo-tetes)" />
      <path d="M50 17C57 30 72 43 72 60C72 73.5 62 82.5 50 82.5C38 82.5 28 73.5 28 60C28 43 43 30 50 17Z" fill="#ffffff" />
      <path d="M47.4 74.3A14.55 14.55 0 0 1 35.7 62.8" fill="none" stroke="#7dc8f0" strokeWidth="3.5" strokeLinecap="round" />
    </svg>
  );
}
