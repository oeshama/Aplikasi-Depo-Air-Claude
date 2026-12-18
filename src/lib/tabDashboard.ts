import { useSyncExternalStore } from 'react';
import { DollarSign, FileText, LayoutDashboard, LucideIcon, Users, Wrench } from 'lucide-react';

// Bagian dashboard yang sedang dibuka. Dipakai bersama oleh halaman dashboard (deretan tab di HP)
// dan menu samping (anak menu di layar lebar), supaya keduanya selalu menunjuk bagian yang sama.
export type TabDashboard = 'overview' | 'keuangan' | 'karyawan_piutang' | 'pemeliharaan' | 'riwayat';

export const TAB_DASHBOARD: { id: TabDashboard; nama: string; Ikon: LucideIcon; ketJumlah?: string }[] = [
  { id: 'overview', nama: 'Ringkasan', Ikon: LayoutDashboard, ketJumlah: 'antaran terlambat' },
  { id: 'keuangan', nama: 'Kas dan pengeluaran', Ikon: DollarSign },
  { id: 'karyawan_piutang', nama: 'Staf dan piutang', Ikon: Users, ketJumlah: 'pelanggan berhutang' },
  { id: 'pemeliharaan', nama: 'Mesin dan servis', Ikon: Wrench },
  { id: 'riwayat', nama: 'Riwayat', Ikon: FileText },
];

type Keadaan = { tab: TabDashboard; jumlah: Partial<Record<TabDashboard, number>> };
const AWAL: Keadaan = { tab: 'overview', jumlah: {} };
let keadaan = AWAL;
const pendengar = new Set<() => void>();
const ganti = (baru: Keadaan) => { keadaan = baru; pendengar.forEach(f => f()); };

export const bukaTabDashboard = (tab: TabDashboard) => { if (tab !== keadaan.tab) ganti({ ...keadaan, tab }); };

export const aturJumlahTab = (overview: number, karyawan_piutang: number) => {
  if (keadaan.jumlah.overview !== overview || keadaan.jumlah.karyawan_piutang !== karyawan_piutang) {
    ganti({ ...keadaan, jumlah: { overview, karyawan_piutang } });
  }
};

export function useTabDashboard(): Keadaan {
  return useSyncExternalStore(f => { pendengar.add(f); return () => { pendengar.delete(f); }; }, () => keadaan, () => AWAL);
}
