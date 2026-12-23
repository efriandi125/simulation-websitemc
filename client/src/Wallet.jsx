import { useEffect, useState } from 'react';
import { api, rupiah } from './api.js';

export default function Wallet({ token }) {
  const [wallet, setWallet] = useState(null);
  const [error, setError] = useState('');

  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');

  const load = () => api('/wallet', null, token).then(setWallet).catch((e) => setError(e.message));
  useEffect(() => { load(); }, [token]);

  async function send(path, body) {
    setBusy(true);
    setNotice('');
    try {
      await api('/wallet/' + path, body, token);
      setNotice('Penarikan berhasil.');
    } catch (err) {
      setNotice(err.message);
    }
    await load();
    setBusy(false);
  }

  function withdraw(e) {
    e.preventDefault();
    const form = Object.fromEntries(new FormData(e.target));
    send('withdrawals', { ...form, amount: Number(form.amount) });
  }

  if (error) return <p role="alert">{error}</p>;
  if (!wallet) return <p>Memuat wallet…</p>;

  return (
    <section className="list">
      <h2>Wallet</h2>
      <article className="balance">
        <p>Saldo refund</p>
        <h3>{rupiah(wallet.balance)}</h3>
      </article>
      <form className="panel" onSubmit={withdraw}>
        <h3>Tarik dana</h3>
        <label>Nominal<input name="amount" type="number" min="1" max={wallet.balance} step="1" required /></label>
        <label>Bank tujuan
          <select name="bankCode">
            {['BCA', 'MANDIRI', 'BNI', 'BRI'].map((x) => <option key={x}>{x}</option>)}
          </select>
        </label>
        <label>Nomor rekening<input name="accountNumber" inputMode="numeric" pattern="[0-9]{6,30}" required /></label>
        <button disabled={busy || wallet.balance <= 0}>{busy ? 'Memproses…' : 'Tarik dana'}</button>
        {notice && <p role="status">{notice}</p>}
      </form>

      {wallet.withdrawals.length > 0 && <h3>Riwayat penarikan</h3>}
      {wallet.withdrawals.map((w) => (
        <article key={w.id}>
          <strong>- {rupiah(w.amount)} ke {w.bankCode} {w.accountNumber}</strong>
          <p className="muted">{{ success: `Berhasil (${w.transactionId})`, failed: 'Gagal, saldo dikembalikan', pending: 'Diproses' }[w.status]}</p>
          {w.status === 'pending' && <button className="ghost" disabled={busy} onClick={() => send(`withdrawals/${w.id}/retry`, {})}>Cek lagi</button>}
        </article>
      ))}

      <h3>Riwayat dana refund</h3>
      {!wallet.entries.length && <p>Belum ada dana refund.</p>}
      {wallet.entries.map((w) => (
        <article key={w.id}>
          <strong>+ {rupiah(w.amount)}</strong>
          <p className="muted">Refund booking {w.mcName}, {w.time} WIB</p>
        </article>
      ))}
    </section>
  );
}
