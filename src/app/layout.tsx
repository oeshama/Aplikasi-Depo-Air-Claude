import type { Metadata, Viewport } from 'next';
import './globals.css';
import ClientShell from '@/components/ClientShell';

export const metadata: Metadata = {
  title: 'Depo Air Isi Ulang - Kasir dan Manajemen',
  description: 'Aplikasi depo air isi ulang untuk penjualan, pengiriman, galon, karyawan, dan keuangan.',
  manifest: '/manifest.json',
  icons: {
    icon: '/favicon.ico',
    apple: '/apple-icon-180.png',
  }
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  themeColor: '#0369a1',
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    // data-theme diatur oleh skrip di <head> sebelum halaman tampil (mencegah layar berkedip)
    <html lang="id" data-theme="light" suppressHydrationWarning>
      <head>
        <script
          dangerouslySetInnerHTML={{
            __html: "try{document.documentElement.setAttribute('data-theme',localStorage.getItem('depo_theme')==='dark'?'dark':'light')}catch(e){}"
          }}
        />
      </head>
      <body>
        <ClientShell>{children}</ClientShell>
      </body>
    </html>
  );
}
