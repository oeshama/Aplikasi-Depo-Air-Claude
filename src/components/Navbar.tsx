'use client';

import React, { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import LogoTetes from '@/components/LogoTetes';
import { TAB_DASHBOARD, TabDashboard, bukaTabDashboard, useTabDashboard } from '@/lib/tabDashboard';
import { keadaanServis, literTerjualSemua } from '@/lib/mesin';
import { TugasKasir, antaranBelumTerkirim, mintaTugasKasir, stokAirMenipis } from '@/lib/kasir';
import KasLaciSheet from '@/components/KasLaciSheet';
import { usePathname, useRouter } from 'next/navigation';
import { AppStore } from '@/lib/store';
import { namaCetak } from '@/lib/cetak';
import { UserApp, UserRole, ShiftKasir, NotifikasiOwner } from '@/lib/types';
import { bunyiNotifikasi } from '@/lib/audioAndTimer';
import { AUTH_AKTIF } from '@/lib/auth';
import GantiPasswordModal from '@/components/GantiPasswordModal';
import NotifikasiPushTombol from '@/components/NotifikasiPushTombol';
import NotifikasiPanel from '@/components/NotifikasiPanel';
import { 
  ShoppingCart, Users, Package, MapPin, CreditCard, HandCoins, TrendingDown, UserPlus, Printer,
  LayoutDashboard, Truck, LogOut, Receipt, ChevronDown, ChevronUp, LucideIcon, Settings, Menu, X, Sun, Moon, Bell, Wallet, Map, FileText, Inbox, BookOpen, KeyRound, BarChart3, PanelLeftClose, PanelLeftOpen, History, UserCog
} from 'lucide-react';
import { getTheme, setTheme, Theme } from '@/lib/theme';

import TutupShiftModal from '@/components/TutupShiftModal';
import { getSyncStatus, SyncStatus } from '@/lib/sync';

const DASHBOARD = '/owner/dashboard';

export default function Navbar() {
  const pathname = usePathname();
  const router = useRouter();
  const tabDashboard = useTabDashboard();
  const [currentUser, setCurrentUser] = useState<UserApp | null>(null);
  const [depoName, setDepoName] = useState('');
  const [showTutupShiftModal, setShowTutupShiftModal] = useState<boolean>(false);
  const [pendingNextAction, setPendingNextAction] = useState<(() => void) | null>(null);
  // Shift yang sedang ditutup ditahan di sini: setelah ditutup tidak lagi "aktif", tapi struknya harus tetap tampil
  const [shiftDitutup, setShiftDitutup] = useState<ShiftKasir | null>(null);

  const loadSettings = () => {
    const p = AppStore.getPengaturan();
    setDepoName(namaCetak(p));
  };

  const [kasNav, setKasNav] = useState<ReturnType<typeof AppStore.hitungKasLaci> | null>(null);
  const [showKas, setShowKas] = useState<boolean>(false);
  const tutupKas = useCallback(() => setShowKas(false), []);
  const [perluDiantar, setPerluDiantar] = useState<number>(0); // antaran belum terkirim, ditambah satu kalau stok air menipis
  const [kurirBawaUang, setKurirBawaUang] = useState<number>(0);
  const [notifCount, setNotifCount] = useState<number>(0);
  const [notifList, setNotifList] = useState<NotifikasiOwner[]>([]);
  const [showNotif, setShowNotif] = useState<boolean>(false);
  const [menungguSetoran, setMenungguSetoran] = useState<number>(0);
  const [berhutang, setBerhutang] = useState<number>(0);
  const [servisPerlu, setServisPerlu] = useState<number>(0); // komponen mesin yang sudah atau hampir waktunya diservis
  const [showGantiPassword, setShowGantiPassword] = useState<boolean>(false);
  const [pesananMasukBaru, setPesananMasukBaru] = useState<number>(0);
  const [onlineAntaran, setOnlineAntaran] = useState<number>(0);
  const [tampilPesananMasuk, setTampilPesananMasuk] = useState<boolean>(false);
  const pesananMasukSebelumnya = React.useRef<number | null>(null);

  const calculateKasDiTangan = () => {
    // Tanpa shift tidak ada modal awal, jadi angkanya tidak bermakna dan tidak ditampilkan
    setKasNav(AppStore.getKasLaciAktif());
    setPerluDiantar(antaranBelumTerkirim(AppStore.getPesanan()).length + (stokAirMenipis(AppStore.getPengaturan()) ? 1 : 0));
    setKurirBawaUang(AppStore.getSaldoKurirList().filter(k => k.saldo > 0).length);
    const peranNotif = AppStore.getCurrentUser().role;
    if (peranNotif === 'owner' || peranNotif === 'admin') AppStore.rapikanNotifikasi();
    setNotifCount(AppStore.jumlahNotifikasiBelumDibaca() + AppStore.jumlahPermintaanMenunggu());
    setNotifList(AppStore.getNotifikasi());
    const baru = AppStore.jumlahPesananMasukBaru();
    const antaran = AppStore.pesananMasukDalamAntaran().length;
    // Kasir/owner/admin diberi tahu saat ada pesanan baru; pengantar saat ada pesanan online baru untuk diantar
    const perana = AppStore.getCurrentUser().role;
    const hitungBunyi = perana === 'pengantar' ? antaran : baru;
    if (pesananMasukSebelumnya.current !== null && hitungBunyi > pesananMasukSebelumnya.current) bunyiNotifikasi();
    pesananMasukSebelumnya.current = hitungBunyi;
    setPesananMasukBaru(baru);
    setOnlineAntaran(antaran);
    setBerhutang(AppStore.getKontak().filter(k => (k.hutang_saat_ini || 0) > 0).length);
    if (peranNotif === 'owner' || peranNotif === 'admin') {
      setServisPerlu(keadaanServis(AppStore.getPengaturan().komponen_servis_list, literTerjualSemua(AppStore.getPesanan(), AppStore.getProduk()))
        .filter(k => k.komp.aktif && k.status !== 'aman').length);
    }
    setTampilPesananMasuk(!!AppStore.getPengaturan().pesan_online_aktif || AppStore.getPesananMasuk().length > 0);
    setMenungguSetoran(AppStore.getSetoranOwner().filter(s => s.status === 'menunggu').length + AppStore.getUangPegangan().filter(x => x.jenis === 'kembali' && x.status === 'menunggu').length);
  };

  const [syncStatus, setSyncStatus] = useState<SyncStatus>({ mode: 'local', pending: 0 });
  const [menuOpen, setMenuOpen] = useState<boolean>(false);
  const [akunOpen, setAkunOpen] = useState<boolean>(false); // pilihan akun (tema, password, keluar) dibuka lewat nama di bawah menu
  const [theme, setThemeState] = useState<Theme>('light');
  // Menu samping di layar lebar bisa disembunyikan; pilihan diingat di perangkat ini
  const [menuTersembunyi, setMenuTersembunyi] = useState<boolean>(false);
  useEffect(() => {
    try { setMenuTersembunyi(localStorage.getItem('depo_menu_tersembunyi') === '1'); } catch { /* abaikan */ }
  }, []);
  useEffect(() => {
    document.documentElement.setAttribute('data-menu', menuTersembunyi ? 'tutup' : 'buka');
  }, [menuTersembunyi]);
  const ubahMenuSamping = (sembunyi: boolean) => {
    setMenuTersembunyi(sembunyi);
    if (sembunyi) setAkunOpen(false);
    try { localStorage.setItem('depo_menu_tersembunyi', sembunyi ? '1' : '0'); } catch { /* abaikan */ }
  };

  useEffect(() => {
    setThemeState(getTheme());
    const onTheme = () => setThemeState(getTheme());
    window.addEventListener('depo_theme_updated', onTheme);
    return () => window.removeEventListener('depo_theme_updated', onTheme);
  }, []);

  // Menu HP menutup sendiri setelah pindah halaman.
  // Di luar dashboard, bagian dashboard kembali ke Ringkasan; menu yang membuka bagian lain mengaturnya tepat sebelum pindah.
  useEffect(() => {
    setMenuOpen(false);
    if (pathname !== DASHBOARD) bukaTabDashboard('overview');
  }, [pathname]);

  useEffect(() => {
    setSyncStatus(getSyncStatus());
    const handleSync = (e: Event) => setSyncStatus((e as CustomEvent<SyncStatus>).detail);
    window.addEventListener('depo_sync_status', handleSync);
    return () => window.removeEventListener('depo_sync_status', handleSync);
  }, []);

  useEffect(() => {
    setCurrentUser(AppStore.getCurrentUser());
    loadSettings();
    calculateKasDiTangan();

    const handleUpdate = () => {
      loadSettings();
      setCurrentUser(AppStore.getCurrentUser());
      calculateKasDiTangan();
    };

    window.addEventListener('depo_pengaturan_updated', handleUpdate);
    window.addEventListener('depo_user_updated', handleUpdate);
    window.addEventListener('depo_pesanan_updated', handleUpdate);
    window.addEventListener('depo_pengeluaran_updated', handleUpdate);
    window.addEventListener('depo_shift_updated', handleUpdate);
    window.addEventListener('depo_setoran_kurir_updated', handleUpdate);
    window.addEventListener('depo_setoran_owner_updated', handleUpdate);
    window.addEventListener('depo_uang_pegangan_updated', handleUpdate);
    window.addEventListener('depo_pesanan_masuk_updated', handleUpdate);
    window.addEventListener('depo_notifikasi_updated', handleUpdate);
    window.addEventListener('depo_permintaan_pengeluaran_updated', handleUpdate);

    return () => {
      window.removeEventListener('depo_pengaturan_updated', handleUpdate);
      window.removeEventListener('depo_user_updated', handleUpdate);
      window.removeEventListener('depo_pesanan_updated', handleUpdate);
      window.removeEventListener('depo_pengeluaran_updated', handleUpdate);
      window.removeEventListener('depo_shift_updated', handleUpdate);
      window.removeEventListener('depo_setoran_kurir_updated', handleUpdate);
      window.removeEventListener('depo_setoran_owner_updated', handleUpdate);
      window.removeEventListener('depo_uang_pegangan_updated', handleUpdate);
      window.removeEventListener('depo_pesanan_masuk_updated', handleUpdate);
      window.removeEventListener('depo_notifikasi_updated', handleUpdate);
      window.removeEventListener('depo_permintaan_pengeluaran_updated', handleUpdate);
    };
  }, []);

  const performRoleSwitch = (role: UserRole) => {
    const users = AppStore.getUsers();
    let found = users.find(u => u.role === role);
    if (!found) {
      found = users[0];
    }
    if (found) {
      const switchedUser: UserApp = {
        ...found,
        role: role
      };
      AppStore.setCurrentUser(switchedUser);
      setCurrentUser(switchedUser);

      let dest = '/kasir';
      if (role === 'kasir') dest = '/kasir';
      else if (role === 'owner' || role === 'admin') dest = '/owner/dashboard';
      else if (role === 'pengantar') dest = '/pengantar';

      if (typeof window !== 'undefined') {
        window.location.href = dest;
      } else {
        router.push(dest);
      }
    }
  };

  const handleRoleSwitch = (targetRole: UserRole) => {
    if (currentUser?.role === 'kasir' && targetRole !== 'kasir') {
      const shiftAktif = AppStore.getShiftAktif(currentUser.id);
      if (shiftAktif) {
        setPendingNextAction(() => () => performRoleSwitch(targetRole));
        setShiftDitutup(shiftAktif);
        setShowTutupShiftModal(true);
        return;
      }
    }
    performRoleSwitch(targetRole);
  };

  const handleLogoutClick = (e: React.MouseEvent) => {
    e.preventDefault();
    if (currentUser?.role === 'kasir') {
      const shiftAktif = AppStore.getShiftAktif(currentUser.id);
      if (shiftAktif) {
        setPendingNextAction(() => doLogout);
        setShiftDitutup(shiftAktif);
        setShowTutupShiftModal(true);
        return;
      }
    }
    doLogout();
  };

  const doLogout = () => {
    AppStore.logout();
    window.location.href = '/login';
  };

  if (pathname === '/login') return null;

  const role = currentUser?.role;
  const ownerAdmin = role === 'owner' || role === 'admin';
  const syncOk = syncStatus.mode === 'online' && syncStatus.pending === 0;
  const syncText = syncStatus.mode === 'online'
    ? (syncStatus.pending > 0 ? `Mengirim ${syncStatus.pending} data` : 'Tersinkron')
    : `Offline${syncStatus.pending > 0 ? ` (${syncStatus.pending} antre)` : ''}`;

  // Halaman kasir dibuka owner lewat tautan: menunya ikut tampil, karena semua tugas kasir ada di menu
  const layarKasir = role === 'kasir' || (role === 'owner' && pathname === '/kasir');
  const bukaTugas = (t: TugasKasir) => {
    setMenuOpen(false);
    mintaTugasKasir(t);
    if (pathname !== '/kasir') router.push('/kasir');
  };

  // bagian: membuka bagian tertentu di halaman dashboard
  type ItemMenu = { href: string; tugas?: TugasKasir; bagian?: TabDashboard; nama: string; Ikon: LucideIcon; jumlah?: number; ketJumlah?: string };
  const bagian = (id: TabDashboard, nama?: string, Ikon?: LucideIcon, jumlah?: number, ketJumlah?: string): ItemMenu => {
    const t = TAB_DASHBOARD.find(x => x.id === id)!;
    return { href: DASHBOARD, bagian: id, nama: nama || t.nama, Ikon: Ikon || t.Ikon, jumlah, ketJumlah: ketJumlah || t.ketJumlah };
  };
  const dasbor = (nama: string) => bagian('overview', nama, LayoutDashboard, pathname === DASHBOARD ? tabDashboard.jumlah.overview : 0);
  const mesin = bagian('pemeliharaan', undefined, undefined, servisPerlu);
  const riwayat = bagian('riwayat', 'Riwayat transaksi', History);
  const online: ItemMenu = { href: '/kasir/pesanan-masuk', nama: 'Pesanan Online', Ikon: Inbox, jumlah: pesananMasukBaru, ketJumlah: 'pesanan online baru' };
  const peta: ItemMenu = { href: '/peta', nama: 'Peta Pelanggan', Ikon: Map };
  const pelanggan: ItemMenu = { href: '/admin/kontak', nama: 'Pelanggan & Reseller', Ikon: Users, jumlah: berhutang, ketJumlah: 'pelanggan berhutang' };
  const rekap: ItemMenu = { href: '/rekap', nama: 'Rekap Penjualan', Ikon: BarChart3 };
  const panduan: ItemMenu = { href: '/panduan', nama: 'Panduan', Ikon: BookOpen };

  const tugas = (t: TugasKasir, nama: string, Ikon: LucideIcon, jumlah?: number, ketJumlah?: string): ItemMenu => ({ href: `tugas-${t}`, tugas: t, nama, Ikon, jumlah, ketJumlah });
  const menuKasir: { judul?: string; isi: ItemMenu[] }[] = [
    { isi: [{ href: '/kasir', nama: 'POS Kasir', Ikon: ShoppingCart, jumlah: tampilPesananMasuk ? 0 : pesananMasukBaru, ketJumlah: 'pesanan online baru' }] },
    { judul: 'Antaran', isi: [
      tugas('antaran', 'Antaran dan peringatan', Bell, perluDiantar, 'antaran dan peringatan'),
      ...(tampilPesananMasuk ? [online] : []),
      tugas('setoran_kurir', 'Setoran kurir', Truck, kurirBawaUang, 'kurir membawa uang'),
    ] },
    { judul: 'Uang kas', isi: [
      tugas('bayar_utang', 'Bayar utang pelanggan', CreditCard),
      tugas('serah_owner', 'Serahkan uang ke owner', HandCoins),
      tugas('pengeluaran', 'Catat pengeluaran kas', TrendingDown),
      tugas('hutang_toko', 'Catat hutang toko', FileText),
    ] },
    { judul: 'Pelanggan', isi: [tugas('pelanggan_baru', 'Tambah pelanggan baru', UserPlus), peta] },
    { judul: 'Laporan dan bantuan', isi: [
      { href: '/kasir/shift', nama: 'Rekap Shift', Ikon: Receipt }, rekap,
      tugas('cetak_ulang', 'Cetak ulang struk terakhir', Printer), panduan,
    ] },
  ];
  // Angka merah di tombol menu HP: hal yang perlu ditindaklanjuti di dalam menu
  const angkaMenuKasir = layarKasir ? perluDiantar + kurirBawaUang + pesananMasukBaru
    : role === 'owner' ? servisPerlu + menungguSetoran + (tampilPesananMasuk ? pesananMasukBaru : 0)
    : role === 'admin' ? servisPerlu : 0;

  // Menu tiap peran. Owner dan kasir menunya cukup panjang untuk dikelompokkan.
  const menu: { judul?: string; isi: ItemMenu[] }[] =
    role === 'owner' && layarKasir ? [{ isi: [dasbor('Dashboard Owner')] }, ...menuKasir]
    : role === 'owner' ? [
      { isi: [dasbor('Dashboard Owner')] },
      { judul: 'Keuangan', isi: [
        { href: '/owner/keuangan', nama: 'Keuangan Owner', Ikon: Wallet, jumlah: menungguSetoran, ketJumlah: 'setoran menunggu' },
        bagian('keuangan'),
        ...(tampilPesananMasuk ? [online] : []),
        { href: '/owner/laporan', nama: 'Laporan PDF', Ikon: FileText },
      ] },
      { judul: 'Pelanggan', isi: [pelanggan, peta] },
      { judul: 'Toko', isi: [
        bagian('karyawan_piutang', undefined, UserCog),
        mesin,
        { href: '/admin/produk', nama: 'Produk & Harga', Ikon: Package },
        { href: '/admin/zona', nama: 'Zona Ongkir', Ikon: MapPin },
        { href: '/admin/pengaturan', nama: 'Pengaturan Toko', Ikon: Settings },
        panduan,
      ] },
      { judul: 'Riwayat', isi: [riwayat] },
    ]
    : role === 'admin' ? [
      { isi: [dasbor('Dashboard Admin')] },
      { judul: 'Keuangan', isi: [bagian('keuangan'), rekap] },
      { judul: 'Pelanggan', isi: [pelanggan, peta] },
      { judul: 'Toko', isi: [bagian('karyawan_piutang', undefined, UserCog), mesin, panduan] },
      { judul: 'Riwayat', isi: [riwayat] },
    ]
    : role === 'pengantar' ? [{ isi: [{ href: '/pengantar', nama: 'Antaran Lapangan', Ikon: Truck, jumlah: onlineAntaran, ketJumlah: 'pesanan online untuk diantar' }, rekap, panduan] }]
    : role === 'kasir' ? menuKasir
    : [{ isi: [panduan] }];

  return (
    <>
    <nav className="glass-card app-nav no-print" aria-label="Menu utama">
      <div className="nav-top">
        <Link href="/" className="nav-brand">
          <span className="nav-logo">
            <LogoTetes />
          </span>
          <span style={{ minWidth: 0 }}>
            <span className="nav-brand-name">{depoName}</span>
            {syncStatus.mode !== 'local' && (
              <span
                role="status"
                className="nav-sync"
                title={syncStatus.mode === 'online'
                  ? 'Data tersinkron dengan perangkat lain'
                  : 'Tidak terhubung ke server. Data disimpan di perangkat ini dan dikirim otomatis saat online.'}
                style={{ color: syncOk ? 'var(--c-green)' : 'var(--c-amber)' }}
              >
                <span aria-hidden="true" className="nav-sync-titik" /> {syncText}
              </span>
            )}
          </span>
        </Link>

        <div className="nav-actions">
          {ownerAdmin && (
            <button
              type="button"
              className="icon-btn"
              onClick={() => setShowNotif(true)}
              aria-haspopup="dialog"
              aria-label={notifCount > 0 ? `${notifCount} pemberitahuan baru, buka daftar` : 'Pemberitahuan'}
              style={{ position: 'relative' }}
            >
              <Bell size={20} aria-hidden="true" />
              {notifCount > 0 && <span aria-hidden="true" className="nav-angka nav-angka-lonceng">{notifCount}</span>}
            </button>
          )}

          <button
            type="button"
            className="icon-btn nav-tutup-samping"
            aria-label={menuTersembunyi ? 'Lebarkan menu samping' : 'Perkecil menu samping'}
            title={menuTersembunyi ? 'Lebarkan menu' : 'Perkecil menu'}
            aria-expanded={!menuTersembunyi}
            onClick={() => ubahMenuSamping(!menuTersembunyi)}
          >
            {menuTersembunyi ? <PanelLeftOpen size={20} aria-hidden="true" /> : <PanelLeftClose size={20} aria-hidden="true" />}
          </button>

          <button
            type="button"
            className="icon-btn nav-menu-btn"
            style={{ position: 'relative' }}
            aria-label={menuOpen ? 'Tutup menu' : angkaMenuKasir > 0 ? `Buka menu, ${angkaMenuKasir} perlu dilihat` : 'Buka menu'}
            aria-expanded={menuOpen}
            aria-controls="nav-panel"
            onClick={() => setMenuOpen(open => !open)}
          >
            {menuOpen ? <X size={22} aria-hidden="true" /> : <Menu size={22} aria-hidden="true" />}
            {!menuOpen && angkaMenuKasir > 0 && <span aria-hidden="true" className="nav-angka nav-angka-lonceng">{angkaMenuKasir}</span>}
          </button>
        </div>

        {layarKasir && kasNav && (
          <button type="button" className={`nav-kas${kasNav.ekspektasi < 0 ? ' minus' : ''}`} aria-haspopup="dialog" onClick={() => setShowKas(true)}>
            <span className="nav-kas-label">Kas di tangan</span>
            <strong>{AppStore.formatRupiah(kasNav.ekspektasi)}</strong>
          </button>
        )}
      </div>

      {/* Penanda untuk KembaliTutupLapis: tombol Kembali di HP menutup menu ini dulu */}
      {menuOpen && <span data-lapis hidden><button type="button" data-tutup onClick={() => setMenuOpen(false)} /></span>}

      <div id="nav-panel" className={`nav-panel ${menuOpen ? 'open' : ''}`}>
        <div className="nav-links">
          {menu.map((kelompok, i) => (
            <div key={i} className="nav-kelompok" role="group" aria-label={kelompok.judul}>
              {kelompok.judul && <div className="nav-judul" aria-hidden="true">{kelompok.judul}</div>}
              {kelompok.isi.map(({ href, tugas: t, bagian: b, nama, Ikon, jumlah, ketJumlah }) => t ? (
                <button key={href} type="button" className="nav-item" title={nama} aria-haspopup="dialog" onClick={() => bukaTugas(t)}>
                  <Ikon size={18} aria-hidden="true" /> <span className="nav-item-nama">{nama}</span>
                  {!!jumlah && <span className="nav-angka" aria-label={`${jumlah} ${ketJumlah}`}>{jumlah}</span>}
                </button>
              ) : (
                <Link key={b || href} href={href} className="nav-item" title={nama}
                  aria-current={b ? (pathname === DASHBOARD && tabDashboard.tab === b ? 'page' : undefined) : pathname === href ? 'page' : undefined}
                  onClick={b ? () => { bukaTabDashboard(b); setMenuOpen(false); window.scrollTo(0, 0); } : undefined}>
                  <Ikon size={18} aria-hidden="true" /> <span className="nav-item-nama">{nama}</span>
                  {!!jumlah && <span className="nav-angka" aria-label={`${jumlah} ${ketJumlah}`}>{jumlah}</span>}
                </Link>
              ))}
            </div>
          ))}
        </div>

        <div className="nav-user">
          <button type="button" className="nav-akun" aria-expanded={akunOpen} aria-controls="nav-akun-isi" title={currentUser?.nama}
            onClick={() => {
              // Di lajur ikon pilihan akun tidak muat, jadi menu dilebarkan dulu
              if (menuTersembunyi && window.matchMedia('(min-width: 1024px)').matches) { ubahMenuSamping(false); setAkunOpen(true); return; }
              setAkunOpen(o => !o);
            }}>
            <span className="nav-inisial" aria-hidden="true">{(currentUser?.nama || '?').trim().charAt(0).toUpperCase()}</span>
            <span style={{ flex: 1, minWidth: 0 }}>
              <span className="nav-akun-nama">{currentUser?.nama}</span>
              <span className="nav-akun-peran">{role}</span>
            </span>
            {akunOpen ? <ChevronUp size={18} aria-hidden="true" /> : <ChevronDown size={18} aria-hidden="true" />}
          </button>

          {akunOpen && (
            <div id="nav-akun-isi" className="nav-kelompok">
              {/* Pindah peran tanpa password hanya boleh untuk Owner */}
              {role === 'owner' && (
                <select
                  aria-label="Pindah tampilan peran"
                  value={role}
                  onChange={(e) => handleRoleSwitch(e.target.value as UserRole)}
                  className="form-select"
                  style={{ padding: '8px 12px', marginBottom: '4px' }}
                >
                  <option value="kasir">Tampilan: Kasir</option>
                  <option value="owner">Tampilan: Owner</option>
                  <option value="admin">Tampilan: Admin</option>
                  <option value="pengantar">Tampilan: Pengantar</option>
                </select>
              )}
              <button type="button" className="nav-item" onClick={() => setTheme(theme === 'light' ? 'dark' : 'light')}>
                {theme === 'light' ? <Moon size={18} aria-hidden="true" /> : <Sun size={18} aria-hidden="true" />}
                {theme === 'light' ? 'Mode gelap' : 'Mode terang'}
              </button>
              {AUTH_AKTIF && <NotifikasiPushTombol />}
              {AUTH_AKTIF && (
                <button type="button" className="nav-item" onClick={() => setShowGantiPassword(true)}>
                  <KeyRound size={18} aria-hidden="true" /> Ganti password
                </button>
              )}
              <button type="button" className="nav-item nav-keluar" onClick={handleLogoutClick}>
                <LogOut size={18} aria-hidden="true" /> Keluar
              </button>
            </div>
          )}
        </div>
      </div>

      {showKas && kasNav && <KasLaciSheet kas={kasNav} onClose={tutupKas} />}
      <GantiPasswordModal isOpen={showGantiPassword} onClose={() => setShowGantiPassword(false)} />
      <NotifikasiPanel isOpen={showNotif} onClose={() => setShowNotif(false)} daftar={notifList} />

      <TutupShiftModal
        isOpen={showTutupShiftModal}
        shiftAktif={shiftDitutup}
        onClose={() => { setShowTutupShiftModal(false); setShiftDitutup(null); }}
        onShiftClosed={() => {
          setShowTutupShiftModal(false);
          setShiftDitutup(null);
          if (pendingNextAction) {
            pendingNextAction();
            setPendingNextAction(null);
          } else {
            doLogout();
          }
        }}
      />
    </nav>
    </>
  );
}
