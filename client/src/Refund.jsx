import { useEffect, useState } from 'react';
import { api, rupiah } from './api.js';

export default function Refund({ token }) {
  const [list, setList] = useState(null);
  const [error, setError] = useState('');

  const load = () => api('/bookings', null, token).then(setList).catch((e) => setError(e.message));
  useEffect(() => { load(); }, [token]);

  async function cancel(e, id) {
    e.preventDefault();
    setError('');
    try {
      const result = await api(`/bookings/${id}/cancel`, {}, token);
      if (result.refundError) setError('Booking dibatalkan, tetapi refund gagal: ' + result.refundError);
    } catch (err) {
      setError(err.message);
    }
    load();
  }

  const items = list?.filter((b) => b.cancelled || b.canCancel);

  return (
    <section className="list">
      <h2>Pembatalan dan refund</h2>
      <p>Batal kurang dari 7 hari sejak pesan: 100%. Setelah itu: 70%. Dana masuk ke Wallet; biaya maintenance tidak dikembalikan.</p>
      {error && <p role="alert">{error}</p>}
      {items && !items.length && <p>Tidak ada booking yang bisa dibatalkan.</p>}
      {items?.map((b) => {
        const failed = b.cancelled && b.refundAmount > 0 && b.refundStatus !== 'refunded';
        return (
          <form className="panel" key={b.id} onSubmit={(e) => cancel(e, b.id)}>
            <h3>{b.mcName}, {b.date}</h3>
            <p>Sudah dibayar: {rupiah(b.paidAmount)}</p>
            <strong>Refund {b.refundPercent}%: {rupiah(b.refundAmount)}</strong>
            {b.cancelled && (
              <p>{b.refundStatus === 'refunded' ? `Status: REFUND (${b.refundTransactionIds})`
                : failed ? 'Dibatalkan, refund belum berhasil.' : 'Dibatalkan, tidak ada dana yang dikembalikan.'}</p>
            )}
            {!b.cancelled && <label className="check"><input type="checkbox" required /> Saya yakin membatalkan booking ini</label>}
            {(!b.cancelled || failed) && <button>{failed ? 'Coba refund lagi' : 'Batalkan booking'}</button>}
          </form>
        );
      })}
    </section>
  );
}
