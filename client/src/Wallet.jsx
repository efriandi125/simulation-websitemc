import { useEffect, useState } from 'react';
import { api, rupiah } from './api.js';

export default function Wallet({ token }) {
  const [wallet, setWallet] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    api('/wallet', null, token).then(setWallet).catch((e) => setError(e.message));
  }, [token]);

  if (error) return <p role="alert">{error}</p>;
  if (!wallet) return <p>Memuat wallet…</p>;

  return (
    <section className="list">
      <h2>Wallet</h2>
      <article className="balance">
        <p>Saldo refund</p>
        <h3>{rupiah(wallet.balance)}</h3>
      </article>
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
