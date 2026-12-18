import { StatusPesanan } from './types';

const STATUS: Record<StatusPesanan, string> = {
  pending: 'Menunggu',
  dijadwalkan: 'Dijadwalkan',
  dalam_perjalanan: 'Dalam perjalanan',
  terkirim: 'Terkirim',
  selesai: 'Selesai',
  batal: 'Dibatalkan',
};

// Tulisan status pesanan untuk layar (datanya sendiri tidak berubah)
export const labelStatus = (s: StatusPesanan): string => STATUS[s] || s;
