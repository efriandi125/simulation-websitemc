import { useEffect, useState } from 'react';
import { api, rupiah, statusText } from './api.js';

export default function Transaksi({ token, onPay, onRefund }) {
  const [list, setList] = useState(null);
  const [openId, setOpenId] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    api('/bookings', null, token).then(setList).catch((e) => setError(e.message));
  }, [token]);

  if (error) return <p role="alert">{error}</p>;
  if (!list) return <p>Memuat transaksi…</p>;
  if (!list.length) return <p>Belum ada transaksi. Pilih MC di Beranda untuk mulai booking.</p>;

  return (
    <section className="list">
      <h2>Transaksi</h2>
      {list.map((b) => (
        <article key={b.id}>
          <h3>{b.mcName}, {b.date}</h3>
          <p>{statusText(b)}</p>
          <button className="ghost" onClick={() => setOpenId(openId === b.id ? null : b.id)}>
            {openId === b.id ? 'Tutup detail' : 'Lihat detail'}
          </button>
          {openId === b.id && (
            <>
              <p>Kota: {b.city}</p>
              <p>Total harga: {rupiah(b.price)}</p>
              <p>DP: {rupiah(b.dp)} + biaya {rupiah(b.dpFee)} {b.status === 'paid' && `(dibayar, ${b.transactionId})`}</p>
              <p>Pelunasan (bebas biaya): {rupiah(b.remaining)} {b.settleStatus === 'paid' && `(dibayar, ${b.settleTransactionId})`}</p>
              {!b.cancelled && b.settleStatus !== 'paid' && (
                <button onClick={() => onPay(b)}>{b.status === 'paid' ? 'Pelunasan' : 'Bayar DP'}</button>
              )}
              {b.canCancel && <button onClick={onRefund}>Batalkan booking</button>}
            </>
          )}
        </article>
      ))}
    </section>
  );
}
