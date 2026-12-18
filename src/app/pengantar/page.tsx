'use client';

import { konfirmasi } from '@/lib/dialog';
import React, { useState, useEffect } from 'react';
import { Pesanan, PengaturanDepo, SaldoKurir, UserApp, Kontak } from '@/lib/types';
import { AppStore } from '@/lib/store';
import KonfirmasiTerkirimSheet from '@/components/KonfirmasiTerkirimSheet';
import RuteAntaran from '@/components/RuteAntaran';
import PesananOnlinePanel from '@/components/PesananOnlinePanel';
import { ambilLokasiSaatIni, koordinatValid, urlNavigasiGoogleMaps } from '@/lib/geo';
import { calculateOrderDuration, alarmSound, formatThresholdText } from '@/lib/audioAndTimer';
import { Truck, MapPin, CheckCircle, Navigation, Clock, BellOff, AlertTriangle, Volume2 } from 'lucide-react';

export default function PengantarPage() {
  const [pesananList, setPesananList] = useState<Pesanan[]>([]);
  const [pengaturan, setPengaturan] = useState<PengaturanDepo>(AppStore.getPengaturan());
  const [mutedIds, setMutedIds] = useState<string[]>([]);
  const [snoozedUntilMap, setSnoozedUntilMap] = useState<Record<string, number>>({});
  const [nowTick, setNowTick] = useState<number>(Date.now());
  const [konfirmasiPesanan, setKonfirmasiPesanan] = useState<Pesanan | null>(null);
  const [saldoKurirList, setSaldoKurirList] = useState<SaldoKurir[]>([]);
  const [pengguna, setPengguna] = useState<UserApp | null>(null);
  const [kontakList, setKontakList] = useState<Kontak[]>([]);
  const [lokasiJobId, setLokasiJobId] = useState<string | null>(null);

  const loadData = () => {
    setPesananList(AppStore.getPesanan());
    setPengaturan(AppStore.getPengaturan());
    setSaldoKurirList(AppStore.getSaldoKurirList());
    setPengguna(AppStore.getCurrentUser());
    setKontakList(AppStore.getKontak());
  };

  useEffect(() => {
    loadData();
    window.addEventListener('depo_pesanan_updated', loadData);
    window.addEventListener('depo_pengaturan_updated', loadData);
    window.addEventListener('depo_setoran_kurir_updated', loadData);
    window.addEventListener('depo_kontak_updated', loadData);
    window.addEventListener('depo_tugas_kurir_updated', loadData);

    // Refresh timer every 10 seconds to update duration
    const interval = setInterval(() => setNowTick(Date.now()), 10000);
    return () => {
      window.removeEventListener('depo_pesanan_updated', loadData);
      window.removeEventListener('depo_pengaturan_updated', loadData);
      window.removeEventListener('depo_setoran_kurir_updated', loadData);
      window.removeEventListener('depo_kontak_updated', loadData);
      window.removeEventListener('depo_tugas_kurir_updated', loadData);
      clearInterval(interval);
    };
  }, []);

  // Pengantar hanya melihat tugasnya sendiri dan yang belum ditugaskan (tugas sendiri di atas). Owner/admin/kasir melihat semua.
  const idSaya = pengguna?.role === 'pengantar' ? pengguna.id : null;
  const idPengantarAktif = new Set(AppStore.pengantarAktif().map(u => u.id));
  const deliveryJobs = pesananList.filter(p => 
    (p.status_pesanan === 'pending' || 
    p.status_pesanan === 'dijadwalkan' || 
    p.status_pesanan === 'dalam_perjalanan') &&
    (!idSaya || !p.pengantar_id || p.pengantar_id === idSaya || !idPengantarAktif.has(p.pengantar_id))
  ).sort((a, b) => (idSaya ? Number(b.pengantar_id === idSaya) - Number(a.pengantar_id === idSaya) : 0));

  // Dynamic Settings Notifikasi Alarm
  const thresholdMins = pengaturan.batas_keterlambatan_menit || 90;
  const snoozeMins = pengaturan.durasi_snooze_menit || 15;
  const isAlarmEnabled = (pengaturan.notifikasi_alarm_aktif !== false) && (pengaturan.mode_suara_alarm !== 'silent');

  // Delayed Pending Orders based on dynamic threshold
  const delayedJobs = deliveryJobs.filter(job => {
    const durInfo = calculateOrderDuration(job.created_at, job.terkirim_at, job.status_pesanan, thresholdMins);
    return durInfo.isTerlambat;
  });

  const isOrderMuted = (id: string) => mutedIds.includes(id);

  const isOrderSnoozed = (id: string) => {
    const until = snoozedUntilMap[id];
    return until ? nowTick < until : false;
  };

  const getSnoozeRemainingMinutes = (id: string) => {
    const until = snoozedUntilMap[id];
    if (!until || nowTick >= until) return 0;
    return Math.max(1, Math.ceil((until - nowTick) / (1000 * 60)));
  };

  const hasActiveAlarm = isAlarmEnabled && delayedJobs.some(job => !isOrderMuted(job.id) && !isOrderSnoozed(job.id));

  useEffect(() => {
    if (hasActiveAlarm) {
      alarmSound.startAlarm();
    } else {
      alarmSound.stopAlarm();
    }
    return () => {
      alarmSound.stopAlarm();
    };
  }, [hasActiveAlarm]);

  const handleMuteJob = (id: string) => {
    setMutedIds(prev => Array.from(new Set([...prev, id])));
  };

  const handleMuteAll = () => {
    const allDelayedIds = delayedJobs.map(j => j.id);
    setMutedIds(prev => Array.from(new Set([...prev, ...allDelayedIds])));
  };

  const handleSnoozeJob = (id: string) => {
    const until = Date.now() + snoozeMins * 60 * 1000;
    setSnoozedUntilMap(prev => ({ ...prev, [id]: until }));
    setMutedIds(prev => prev.filter(mId => mId !== id));
  };

  const handleSnoozeAll = () => {
    const until = Date.now() + snoozeMins * 60 * 1000;
    const newMap = { ...snoozedUntilMap };
    delayedJobs.forEach(job => {
      newMap[job.id] = until;
    });
    setSnoozedUntilMap(newMap);
    const allDelayedIds = delayedJobs.map(j => j.id);
    setMutedIds(prev => prev.filter(mId => !allDelayedIds.includes(mId)));
  };

  // Kurir di depan rumah pelanggan: simpan lokasi GPS-nya ke data pelanggan
  const simpanLokasiPelanggan = async (job: Pesanan) => {
    const kontak = AppStore.getKontak().find(k => k.id === job.kontak_id);
    if (!kontak || kontak.id === 'kt-1') {
      alert('Pesanan ini tidak terhubung ke pelanggan terdaftar, jadi lokasinya tidak bisa disimpan.');
      return;
    }
    if (koordinatValid(kontak.lat, kontak.lng) && !(await konfirmasi({ judul: 'Ganti lokasi ' + kontak.nama + '?', isi: 'Lokasinya sudah tersimpan. Lokasi lama diganti dengan tempat Anda berdiri sekarang.', tombol: 'Ganti lokasi' }))) return;

    setLokasiJobId(job.id);
    try {
      const pos = await ambilLokasiSaatIni();
      if (pos.akurasiM > 100 && !(await konfirmasi({ judul: 'Akurasi lokasi kurang baik', isi: 'Lokasi bisa meleset sekitar ' + pos.akurasiM + ' meter. Tekan Kembali lalu coba lagi di tempat terbuka.', tombol: 'Tetap simpan' }))) return;
      const list = AppStore.getKontak().map(k => (k.id === kontak.id ? { ...k, lat: pos.lat, lng: pos.lng } : k));
      AppStore.saveKontak(list);
      alert('Lokasi ' + kontak.nama + ' tersimpan (akurasi sekitar ' + pos.akurasiM + ' meter).');
    } catch (err: any) {
      alert(err.message || 'Gagal mengambil lokasi.');
    } finally {
      setLokasiJobId(null);
    }
  };

  // Buka lembar konfirmasi: kurir mencatat cara bayar dari pelanggan
  const handleKonfirmasiTerkirim = (id: string) => {
    setKonfirmasiPesanan(pesananList.find(p => p.id === id) || null);
  };

  const selesaiKonfirmasiTerkirim = (hasil: Pesanan) => {
    setSnoozedUntilMap(prev => {
      const copy = { ...prev };
      delete copy[hasil.id];
      return copy;
    });
    setKonfirmasiPesanan(null);
    alert(hasil.kurir_diterima_at
      ? 'Pengiriman dikonfirmasi. Uang tunai tercatat kamu bawa, setorkan ke kasir ya.'
      : 'Pengiriman berhasil dikonfirmasi.');
  };

  // Uang tunai yang sedang dibawa (belum disetor ke kasir)
  const blokUang = (() => {
    const dibawa = pengguna?.role === 'pengantar'
      ? saldoKurirList.filter(k => k.kurir_id === pengguna.id)
      : saldoKurirList.filter(k => k.saldo > 0);
    const total = dibawa.reduce((acc, k) => acc + Math.max(0, k.saldo), 0);
    return (
      <div className="glass-card animate-fade-in" style={{
        padding: '14px 18px', borderLeft: `4px solid ${total > 0 ? 'var(--c-amber)' : 'var(--c-green)'}`
      }}>
        <div style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>
          {pengguna?.role === 'pengantar' ? 'Uang tunai yang kamu bawa' : 'Uang tunai di kurir (belum disetor)'}
        </div>
        <div style={{ fontSize: '1.5rem', fontWeight: 800, color: total > 0 ? 'var(--c-amber)' : 'var(--c-green)' }}>
          {AppStore.formatRupiah(total)}
        </div>
        <div style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>
          {total > 0
            ? (pengguna?.role === 'pengantar' ? 'Setorkan ke kasir kapan saja. Kasir akan mencatat setorannya.' : dibawa.map(k => `${k.kurir_nama} ${AppStore.formatRupiah(k.saldo)}`).join(' - '))
            : 'Tidak ada uang yang perlu disetor.'}
        </div>
      </div>
    );
  })();

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '14px', maxWidth: '950px', margin: '0 auto' }}>
      
      <div>
        <h1 className="page-title" style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <Truck size={22} color="#38bdf8" aria-hidden="true" /> Antaran Lapangan
        </h1>
        <p style={{ color: 'var(--text-muted)', fontSize: '0.85rem', marginTop: '2px' }}>Petugas: {pengguna?.nama || '-'}</p>
      </div>

      {pengguna?.role === 'pengantar' && (() => {
        const bertugas = AppStore.kurirBertugas().includes(pengguna.id);
        return (
          <div className="glass-card animate-fade-in" style={{ padding: '14px 18px', borderLeft: `4px solid ${bertugas ? 'var(--c-green)' : 'var(--c-amber)'}` }}>
            <div style={{ fontWeight: 800, color: 'var(--text-main)' }}>{bertugas ? 'Anda sedang bertugas' : 'Anda belum bertugas'}</div>
            <div style={{ fontSize: '0.85rem', color: 'var(--text-muted)', margin: '2px 0 10px' }}>
              {bertugas
                ? 'Kalau hanya Anda yang bertugas, pesanan antar baru otomatis menjadi tugas Anda. Tekan selesai saat pulang.'
                : 'Tekan tombol ini saat mulai bekerja supaya pesanan antar bisa otomatis ditugaskan ke Anda.'}
            </div>
            <button
              type="button"
              className={`btn ${bertugas ? 'btn-secondary' : 'btn-primary'}`}
              style={{ width: '100%', minHeight: '48px', justifyContent: 'center' }}
              onClick={() => {
                try {
                  AppStore.setBertugas(pengguna.id, !bertugas);
                  loadData();
                  if (!AppStore.pengantarAktif().some(u => u.id === pengguna.id)) alert('Akun ini belum tersambung ke data karyawan kurir. Minta owner memeriksa Pengaturan Toko, bagian Karyawan (jabatan harus Pengantar atau Kurir).');
                } catch (e: any) {
                  alert(e?.message || 'Gagal menyimpan status bertugas.');
                }
              }}
            >
              {bertugas ? 'Selesai bertugas' : 'Saya bertugas'}
            </button>
          </div>
        );
      })()}

      <PesananOnlinePanel mode="pengantar" />

      <KonfirmasiTerkirimSheet
        pesanan={konfirmasiPesanan}
        defaultKurirId={pengguna?.role === 'pengantar' ? pengguna.id : undefined}
        kurirOptions={pengguna?.role === 'pengantar' ? undefined : AppStore.getUsers().filter(u => u.role === 'pengantar').map(u => ({ id: u.id, nama: u.nama }))}
        onClose={() => setKonfirmasiPesanan(null)}
        onDone={selesaiKonfirmasiTerkirim}
      />

      {/* Alarm Sound Alert Banner if Delayed */}
      {delayedJobs.length > 0 && (
        <div className="glass-card animate-fade-in" style={{
          padding: '16px 20px',
          background: hasActiveAlarm 
            ? 'linear-gradient(135deg, rgba(239, 68, 68, 0.35) 0%, rgba(185, 28, 28, 0.45) 100%)' 
            : 'rgba(239, 68, 68, 0.15)',
          border: '2px solid var(--c-red-strong)',
          boxShadow: hasActiveAlarm ? '0 0 20px rgba(239, 68, 68, 0.5)' : 'none'
        }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
              {hasActiveAlarm ? (
                <Volume2 size={28} color="#ef4444" className="animate-pulse" />
              ) : (
                <BellOff size={24} color="#94a3b8" />
              )}
              <div>
                <h3 style={{ fontSize: '1rem', fontWeight: 800, color: 'var(--text-main)', display: 'flex', alignItems: 'center', gap: '6px' }}>
                  <AlertTriangle size={18} color="#ef4444" /> {delayedJobs.length} Pesanan Terlambat (&gt; {formatThresholdText(thresholdMins)})!
                </h3>
                <p style={{ fontSize: '0.85rem', color: 'var(--c-red-soft)', marginTop: '2px' }}>
                  {hasActiveAlarm 
                    ? 'Alarm berbunyi! Pilih aksi di bawah:' 
                    : delayedJobs.every(job => isOrderMuted(job.id))
                      ? 'Alarm telah dimatikan (tidak akan bunyi lagi).'
                      : `Suara alarm ditunda ${snoozeMins} menit.`}
                </p>
              </div>
            </div>

            <div style={{ display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap' }}>
              <button 
                onClick={handleMuteAll}
                className="btn btn-secondary btn-sm"
                style={{ display: 'flex', alignItems: 'center', gap: '6px', fontWeight: 700, background: 'rgba(239, 68, 68, 0.25)', border: '1px solid var(--c-red-strong)', color: 'var(--c-red-soft)', padding: '8px 14px' }}
              >
                <BellOff size={16} aria-hidden="true" /> Matikan semua
              </button>
              <button 
                onClick={handleSnoozeAll}
                className="btn btn-warning btn-sm"
                style={{ display: 'flex', alignItems: 'center', gap: '6px', fontWeight: 700, background: 'var(--c-amber-strong)', color: 'var(--on-accent)', border: 'none', padding: '8px 14px' }}
              >
                <Clock size={16} aria-hidden="true" /> Tunda {snoozeMins} menit
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Tugas antar: yang pertama dilihat kurir */}
      <h2 style={{ fontSize: '1.1rem', fontWeight: 800, color: 'var(--text-main)' }}>
        Tugas antar ({deliveryJobs.length})
      </h2>

      {deliveryJobs.length === 0 ? (
        <div className="glass-card" style={{ padding: '24px', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px', color: 'var(--c-green)', fontWeight: 600 }}>
          <CheckCircle size={20} aria-hidden="true" /> Semua pesanan sudah terkirim
        </div>
      ) : (
        <div className="kartu-tugas">
        {deliveryJobs.map(job => {
          const durInfo = calculateOrderDuration(job.created_at, job.terkirim_at, job.status_pesanan, thresholdMins);
          const isMuted = isOrderMuted(job.id);
          const isSnoozed = isOrderSnoozed(job.id);
          const kontak = job.kontak_id === 'kt-1' ? undefined : kontakList.find(k => k.id === job.kontak_id);
          const adaLokasi = !!kontak && koordinatValid(kontak.lat, kontak.lng);
          const alamat = (kontak?.alamat || kontak?.alamat_maps || '').trim();
          const ditugaskan = !!job.pengantar_id && idPengantarAktif.has(job.pengantar_id);

          return (
            <article
              key={job.id}
              className="glass-card animate-fade-in"
              aria-label={`Antaran ${job.nama_pelanggan}`}
              style={{ padding: '16px', borderLeft: `4px solid ${durInfo.isTerlambat ? 'var(--c-red-strong)' : 'var(--c-amber)'}` }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '10px' }}>
                <h3 style={{ fontSize: '1.1rem', fontWeight: 800, color: 'var(--text-main)', minWidth: 0, overflowWrap: 'anywhere' }}>{job.nama_pelanggan}</h3>
                <span className={`badge ${ditugaskan ? 'badge-success' : 'badge-warning'}`} style={{ flexShrink: 0 }}>
                  {ditugaskan ? (job.pengantar_id === idSaya ? 'Tugas saya' : `Tugas ${AppStore.namaPengantar(job.pengantar_id)}`) : 'Belum ditugaskan'}
                </span>
              </div>
              <div style={{ fontSize: '0.85rem', color: 'var(--text-muted)', marginTop: '2px' }}>
                {job.no_nota} - dipesan {durInfo.jamOrder}
              </div>
              <div style={{ fontSize: '0.85rem', fontWeight: 700, marginTop: '4px', color: durInfo.isTerlambat ? 'var(--c-red)' : 'var(--c-sky)' }}>
                <Clock size={14} style={{ display: 'inline', marginRight: '4px', verticalAlign: '-2px' }} aria-hidden="true" />
                Menunggu {durInfo.formattedDurasi}{durInfo.isTerlambat ? ' - terlambat' : ''}
              </div>

              <div style={{ display: 'flex', gap: '8px', marginTop: '12px', fontSize: '0.95rem', color: 'var(--text-main)' }}>
                <MapPin size={18} color="#34d399" style={{ marginTop: '2px', flexShrink: 0 }} aria-hidden="true" />
                <span style={{ overflowWrap: 'anywhere' }}>{alamat || 'Alamat belum diisi. Tanyakan ke kasir.'}</span>
              </div>
              {job.catatan && <div style={{ fontSize: '0.85rem', color: 'var(--text-muted)', margin: '4px 0 0 26px' }}>Catatan: {job.catatan}</div>}

              <ul style={{ listStyle: 'none', margin: '12px 0 0', padding: '10px 12px', borderRadius: '12px', background: 'var(--inset-50)', display: 'grid', gap: '4px' }}>
                {job.items.map((item, idx) => (
                  <li key={idx} style={{ display: 'flex', justifyContent: 'space-between', gap: '10px', fontSize: '0.95rem' }}>
                    <span>{item.nama_produk}</span>
                    <strong style={{ whiteSpace: 'nowrap' }}>{item.jumlah} unit</strong>
                  </li>
                ))}
              </ul>

              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '10px', margin: '12px 0' }}>
                <span style={{ fontSize: '0.85rem', color: job.bayar_ke_kurir ? 'var(--c-amber)' : 'var(--text-muted)', fontWeight: 600 }}>
                  {job.bayar_ke_kurir ? 'Tagih ke pelanggan' : job.status_pembayaran === 'lunas' ? 'Sudah dibayar' : job.status_pembayaran === 'belum_bayar' ? 'Belum dibayar' : 'Dicatat hutang, tidak perlu ditagih'}
                </span>
                <span style={{ fontSize: '1.25rem', fontWeight: 800, color: job.bayar_ke_kurir ? 'var(--c-amber)' : 'var(--c-green)' }}>
                  {AppStore.formatRupiah(job.total_akhir)}
                </span>
              </div>

              <div style={{ display: 'grid', gap: '8px' }}>
                <button type="button" onClick={() => handleKonfirmasiTerkirim(job.id)} className="btn btn-success" style={{ width: '100%', minHeight: '48px' }}>
                  <CheckCircle size={18} aria-hidden="true" /> Konfirmasi Terkirim & Terima Bayar
                </button>
                <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                  {(adaLokasi || alamat) && (
                    <a
                      className="btn btn-secondary btn-sm"
                      style={{ flex: '1 1 130px' }}
                      href={adaLokasi
                        ? urlNavigasiGoogleMaps(kontak!.lat as number, kontak!.lng as number)
                        : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(alamat)}`}
                      target="_blank" rel="noopener noreferrer"
                    >
                      <Navigation size={16} aria-hidden="true" /> {adaLokasi ? 'Navigasi' : 'Cari alamat'}
                    </a>
                  )}
                  {kontak && (
                    <button type="button" className="btn btn-secondary btn-sm" style={{ flex: '1 1 130px' }} disabled={lokasiJobId === job.id} onClick={() => simpanLokasiPelanggan(job)}>
                      <MapPin size={16} aria-hidden="true" /> {lokasiJobId === job.id ? 'Mencari lokasi...' : adaLokasi ? 'Perbarui lokasi' : 'Simpan lokasi'}
                    </button>
                  )}
                </div>
                {durInfo.isTerlambat && isAlarmEnabled && (
                  <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center' }}>
                    {isSnoozed ? (
                      <span className="badge badge-warning">Alarm ditunda {getSnoozeRemainingMinutes(job.id)} menit</span>
                    ) : !isMuted && (
                      <button type="button" className="btn btn-secondary btn-sm" style={{ flex: '1 1 130px' }} onClick={() => handleSnoozeJob(job.id)}>
                        <Clock size={16} aria-hidden="true" /> Tunda alarm
                      </button>
                    )}
                    {isMuted ? (
                      <span className="badge badge-secondary">Alarm dimatikan</span>
                    ) : (
                      <button type="button" className="btn btn-secondary btn-sm" style={{ flex: '1 1 130px' }} onClick={() => handleMuteJob(job.id)}>
                        <BellOff size={16} aria-hidden="true" /> Matikan alarm
                      </button>
                    )}
                  </div>
                )}
              </div>
            </article>
          );
        })}
        </div>
      )}

      {blokUang}

      <RuteAntaran
        antaran={deliveryJobs}
        kontakList={kontakList}
        depoLat={pengaturan.lokasi_depo_lat}
        depoLng={pengaturan.lokasi_depo_lng}
      />
    </div>
  );
}
