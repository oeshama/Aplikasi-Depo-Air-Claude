'use client';

import React, { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { AppStore } from '@/lib/store';
import { namaCetak } from '@/lib/cetak';
import { UserRole, UserApp } from '@/lib/types';
import { AUTH_AKTIF, masukDenganAkun } from '@/lib/auth';
import LogoTetes from '@/components/LogoTetes';
import { Eye, EyeOff } from 'lucide-react';

// Kolom password dengan tombol mata untuk melihat isinya (memudahkan memeriksa salah ketik di HP)
function IsianSandi({ id, value, onChange, autoComplete, placeholder }: { id: string; value: string; onChange: (v: string) => void; autoComplete?: string; placeholder: string }) {
  const [lihat, setLihat] = useState(false);
  return (
    <div className="isian-sandi">
      <input
        id={id}
        type={lihat ? 'text' : 'password'}
        className="form-input"
        autoComplete={autoComplete}
        autoCapitalize="none"
        autoCorrect="off"
        spellCheck={false}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        required
      />
      <button type="button" aria-label={lihat ? 'Sembunyikan password' : 'Tampilkan password'} aria-pressed={lihat} onClick={() => setLihat(!lihat)}>
        {lihat ? <EyeOff size={20} aria-hidden="true" /> : <Eye size={20} aria-hidden="true" />}
      </button>
    </div>
  );
}

export default function LoginPage() {
  const router = useRouter();
  const availableUsers = AppStore.getUsers();
  const kasirUser = availableUsers.find(u => u.role === 'kasir');
  const defaultUsername = kasirUser ? kasirUser.username : (availableUsers[0]?.username || 'kasir');

  const [selectedUsername, setSelectedUsername] = useState(defaultUsername);
  const [customUsername, setCustomUsername] = useState('');
  const [isCustomMode, setIsCustomMode] = useState(false);
  const [password, setPassword] = useState('');
  const [pengaturan] = useState(AppStore.getPengaturan());
  // HP atau laptop yang belum pernah dipakai belum punya data toko. Nama depo diambil dari ringkasan toko
  // yang juga dipakai halaman pesan pelanggan, supaya tidak tampil nama contoh.
  const [adaDataToko] = useState<boolean>(() => { try { return !!localStorage.getItem('depo_pengaturan'); } catch { return false; } });
  const [namaDepo, setNamaDepo] = useState<string>(() => {
    if (adaDataToko) return namaCetak(pengaturan);
    try { return localStorage.getItem('depo_nama_login') || ''; } catch { return ''; }
  });
  useEffect(() => {
    if (adaDataToko) return;
    fetch('/api/etalase', { cache: 'no-store' })
      .then(r => r.json())
      .then((e: { nama?: string }) => {
        if (!e?.nama) return;
        setNamaDepo(e.nama);
        try { localStorage.setItem('depo_nama_login', e.nama); } catch { /* abaikan */ }
      })
      .catch(() => { /* tanpa internet: tetap memakai tulisan umum */ });
  }, [adaDataToko]);

  // Sesi login habis (12 jam): jelaskan kenapa diminta login lagi
  const [sesiBerakhir] = useState<boolean>(() => {
    try {
      return localStorage.getItem('depo_session_expired') === '1';
    } catch {
      return false;
    }
  });
  useEffect(() => {
    if (sesiBerakhir) localStorage.removeItem('depo_session_expired');
  }, [sesiBerakhir]);

  // Mode login akun: email atau nama pengguna + password, diperiksa oleh Supabase
  const [masukan, setMasukan] = useState('');
  const [sibuk, setSibuk] = useState(false);
  const [galat, setGalat] = useState('');

  useEffect(() => {
    // Sudah punya sesi akun yang masih berlaku: langsung ke halaman utama
    if (AUTH_AKTIF) {
      const u = AppStore.getSessionUser();
      if (u) redirectUser(u.role);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleLoginAkun = async (e: React.FormEvent) => {
    e.preventDefault();
    setGalat('');
    setSibuk(true);
    const hasil = await masukDenganAkun(masukan, password);
    if (!hasil.ok) { setGalat(hasil.pesan); setSibuk(false); return; }
    AppStore.setCurrentUser(hasil.user);
    AppStore.startSession();
    redirectUser(hasil.user.role);
  };

  const handleLogin = (e: React.FormEvent) => {
    e.preventDefault();
    const targetUsername = (isCustomMode ? customUsername : selectedUsername).toLowerCase().trim();

    if (!targetUsername) {
      alert('Pilih atau masukkan Nama User / Karyawan!');
      return;
    }

    if (!password || password.trim() === '') {
      alert('Password wajib diisi!');
      return;
    }

    const foundUser = availableUsers.find(u => u.username === targetUsername || u.nama.toLowerCase() === targetUsername);

    if (foundUser) {
      const expectedPassword = foundUser.password || '123456';
      if (password.trim() !== expectedPassword.trim()) {
        alert(`Password / PIN untuk user "${foundUser.nama}" salah! Silakan periksa kembali.`);
        return;
      }

      const fullUser: UserApp = {
        id: foundUser.id,
        nama: foundUser.nama,
        username: foundUser.username,
        role: (foundUser.role as UserRole) || 'kasir',
        password: expectedPassword,
        aktif: true
      };
      AppStore.setCurrentUser(fullUser);
      AppStore.startSession();
      redirectUser(fullUser.role);
    } else {
      alert(`User "${targetUsername}" tidak terdaftar. Tambahkan karyawan lewat Pengaturan Toko terlebih dahulu.`);
    }
  };

  const redirectUser = (role: UserRole) => {
    let dest = '/kasir';
    if (role === 'owner' || role === 'admin') dest = '/owner/dashboard';
    else if (role === 'pengantar') dest = '/pengantar';
    else dest = '/kasir';
    
    if (typeof window !== 'undefined') {
      window.location.href = dest;
    } else {
      router.push(dest);
    }
  };

  return (
    <div className="halaman-login">
      <div className="glass-card animate-fade-in kartu-login">
        <div className="kepala-login">
          <span className="logo-login"><LogoTetes /></span>
          <h1>{namaDepo || 'Aplikasi Depo Air'}</h1>
          {adaDataToko && pengaturan.tagline && <p>{pengaturan.tagline}</p>}
        </div>

        {sesiBerakhir && (
          <div role="alert" style={{
            marginBottom: '16px', padding: '12px 14px', borderRadius: '12px', fontSize: '0.95rem',
            background: 'rgba(245, 158, 11, 0.14)', border: '1px solid rgba(180, 83, 9, 0.4)', color: 'var(--c-amber)'
          }}>
            Sesi login sudah berakhir (batas 12 jam). Silakan login lagi.
          </div>
        )}

        {AUTH_AKTIF ? (
          <form onSubmit={handleLoginAkun} noValidate>
            <div className="form-group">
              <label className="form-label" htmlFor="login-akun">Nama pengguna atau email</label>
              <input
                id="login-akun"
                type="text"
                className="form-input"
                autoComplete="username"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                autoFocus
                value={masukan}
                onChange={(e) => setMasukan(e.target.value)}
                placeholder="Contoh: andi"
                aria-describedby="petunjuk-akun"
                required
              />
              <p id="petunjuk-akun" className="petunjuk-login">Ketik nama pengguna yang diberikan owner.</p>
            </div>
            <div className="form-group">
              <label className="form-label" htmlFor="login-password-input">Password</label>
              <IsianSandi id="login-password-input" value={password} onChange={setPassword} autoComplete="current-password" placeholder="Masukkan password" />
            </div>
            {galat && <p role="alert" className="galat-login">{galat}</p>}
            <button type="submit" disabled={sibuk} className="btn btn-primary btn-lg tombol-login">
              {sibuk ? 'Memeriksa...' : 'Masuk'}
            </button>
          </form>
        ) : (
          <form onSubmit={handleLogin} noValidate>
            <div className="form-group">
              <div className="baris-label-login">
                <label className="form-label" htmlFor="login-nama">Nama karyawan</label>
                <button type="button" className="tautan-login" onClick={() => setIsCustomMode(!isCustomMode)}>
                  {isCustomMode ? 'Pilih dari daftar' : 'Ketik nama'}
                </button>
              </div>
              {!isCustomMode ? (
                <select id="login-nama" className="form-input" value={selectedUsername} onChange={(e) => setSelectedUsername(e.target.value)}>
                  {availableUsers.map(u => (
                    <option key={u.id} value={u.username}>{u.nama} ({u.role})</option>
                  ))}
                </select>
              ) : (
                <input
                  id="login-nama"
                  type="text"
                  className="form-input"
                  autoComplete="username"
                  autoCapitalize="none"
                  autoFocus
                  value={customUsername}
                  onChange={(e) => setCustomUsername(e.target.value)}
                  placeholder="Ketik nama karyawan"
                  required
                />
              )}
            </div>
            <div className="form-group">
              <label className="form-label" htmlFor="login-password-input">Password / PIN</label>
              <IsianSandi id="login-password-input" value={password} onChange={setPassword} autoComplete="current-password" placeholder="Masukkan password / PIN" />
            </div>
            <button type="submit" className="btn btn-primary btn-lg tombol-login">Masuk</button>
          </form>
        )}

        <p className="lupa-login">Lupa password? Minta owner menggantinya.</p>
      </div>
    </div>
  );
}
