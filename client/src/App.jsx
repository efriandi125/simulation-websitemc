import { useEffect, useState } from 'react';
import { api, rupiah } from './api.js';
import Transaksi from './Transaksi.jsx';
import Pembayaran from './Pembayaran.jsx';
import Refund from './Refund.jsx';
import Wallet from './Wallet.jsx';
import DatePicker from './DatePicker.jsx';

export default function App() {
  const [city, setCity] = useState('');
  const [event, setEvent] = useState('');
  const [mcs, setMcs] = useState([]);
  const [mc, setMc] = useState(null);
  const [user, setUser] = useState(null);
  const [mode, setMode] = useState(null); // 'login' | 'register'
  const [booking, setBooking] = useState(null);
  const [error, setError] = useState('');
  const [page, setPage] = useState('home');
  const openPayment = (b) => { setError(''); setBooking(b); setPage('pembayaran'); };

  useEffect(() => {
    let active = true;
    api('/mcs?' + new URLSearchParams({ city, event }))
      .then((d) => active && setMcs(d))
      .catch((e) => active && setError(e.message));
    return () => { active = false; };
  }, [city, event]);

  const [date, setDate] = useState('');
  const [booked, setBooked] = useState([]);
  useEffect(() => {
    let active = true;
    setDate('');
    setBooked([]);
    if (mc) api(`/mcs/${mc.id}/booked`).then((d) => active && setBooked(d)).catch((e) => active && setError(e.message));
    return () => { active = false; };
  }, [mc]);

  const submit = (fn) => async (e) => {
    e.preventDefault();
    setError('');
    try { await fn(Object.fromEntries(new FormData(e.target))); }
    catch (err) { setError(err.message); }
  };

  const doAuth = submit(async (form) => {
    setUser(await api('/auth/' + mode, form));
    setMode(null);
  });
  const book = submit(async () => {
    if (!user) return setMode('login');
    openPayment(await api('/bookings', { mcId: mc.id, date }, user.token));
    setMc(null);
  });
  const go = (p) => { setPage(p); setMc(null); setError(''); };
  const openAuth = (m) => { setError(''); setMode(m); };
  const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Jakarta' });
  const tab = (p, label) => <button className={page === p ? 'active' : 'ghost'} onClick={() => go(p)}>{label}</button>;

  return (
    <>
      <nav>
        <strong className="logo">kita<em>Manggung</em></strong>
        {user ? (
          <div className="menu">
            <span>Halo, {user.name}</span>
            {tab('home', 'Beranda')}{tab('transaksi', 'Transaksi')}{tab('refund', 'Refund')}{tab('wallet', 'Wallet')}
            <button className="ghost" onClick={() => { setUser(null); setBooking(null); go('home'); }}>Logout</button>
          </div>
        ) : (
          <div className="menu">
            <button className="ghost" onClick={() => openAuth('login')}>Login</button>
            <button onClick={() => openAuth('register')}>Register</button>
          </div>
        )}
      </nav>

      {page === 'home' && (
        <header>
          <h1>Acara seru dimulai dari <span>MC yang tepat</span></h1>
          <p>MC untuk wedding dan ulang tahun. Pilih kota, pilih gaya, lalu booking.</p>
        </header>
      )}

      <main className={page === 'home' ? 'home' : ''}>
        {error && !mode && !mc && <p role="alert">{error}</p>}
        {page === 'transaksi' && <Transaksi token={user.token} onPay={openPayment} onRefund={() => go('refund')} />}
        {page === 'refund' && <Refund token={user.token} />}
        {page === 'wallet' && <Wallet token={user.token} />}
        {page === 'pembayaran' && (
          <Pembayaran key={booking.id} booking={booking} token={user.token}
            onPaid={setBooking} onDone={() => go('transaksi')} />
        )}

        {page === 'home' && <>
          <div className="filters">
            <label>Lokasi
              <select value={city} onChange={(e) => setCity(e.target.value)}>
                <option value="">Semua kota</option>
                {['Surabaya', 'Malang', 'Jakarta', 'Bandung'].map((c) => <option key={c}>{c}</option>)}
              </select>
            </label>
            <div className="chips" role="group" aria-label="Jenis acara">
              {[['', 'Semua acara'], ['Wedding', 'Wedding'], ['Ulang tahun', 'Ulang tahun']].map(([value, label]) => (
                <button key={label} className={event === value ? 'active' : 'ghost'} aria-pressed={event === value}
                  onClick={() => setEvent(value)}>{label}</button>
              ))}
            </div>
          </div>

          <div className="grid">
            {mcs.map((m) => (
              <article key={m.id} className={mc?.id === m.id ? 'mc selected' : 'mc'}>
                <div className={'avatar tone' + (m.id % 3)} aria-hidden="true">
                  {m.name.split(' ').map((w) => w[0]).join('')}
                </div>
                <h2>{m.name}</h2>
                <p className="muted">{m.style}</p>
                <div className="tags">{[m.city, ...m.events].map((t) => <span key={t}>{t}</span>)}</div>
                <p className="muted">Mulai <strong>{rupiah(m.price)}</strong></p>
                <button onClick={() => { setMc(m); setError(''); }}>{mc?.id === m.id ? 'Terpilih' : 'Pilih MC'}</button>
              </article>
            ))}
          </div>
          {!mcs.length && <p>Belum ada MC untuk filter ini. Coba kota atau acara lain.</p>}

        </>}
      </main>

      {mc && !mode && (
        <div className="overlay">
          <form className="panel" onSubmit={book}>
            <h2>Booking {mc.name}</h2>
            {error && <p role="alert">{error}</p>}
            <DatePicker value={date} onChange={setDate} booked={booked} min={today} />
            <p>{date ? `Tanggal dipilih: ${date}` : 'Pilih tanggal acara.'}</p>
            <button disabled={!date}>{user ? 'Booking' : 'Login untuk booking'}</button>
            <button type="button" className="ghost" onClick={() => { setMc(null); setError(''); }}>Batal</button>
          </form>
        </div>
      )}

      {mode && (
        <div className="overlay">
          <form className="panel" onSubmit={doAuth} key={mode}>
            <h2>{mode === 'login' ? 'Selamat datang kembali' : 'Buat akun'}</h2>
            {error && <p role="alert">{error}</p>}
            {mode === 'register' && <label>Nama<input name="name" autoFocus required /></label>}
            <label>Email<input name="email" type="email" required /></label>
            <label>Password<input name="password" type="password" minLength={8} required /></label>
            <button>{mode === 'login' ? 'Login' : 'Register'}</button>
            <button type="button" className="ghost" onClick={() => openAuth(null)}>Tutup</button>
          </form>
        </div>
      )}
    </>
  );
}
