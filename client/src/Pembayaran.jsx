import { useState } from 'react';
import { api, rupiah, statusText } from './api.js';

export default function Pembayaran({ booking, token, onPaid, onDone }) {
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const stage = booking.status === 'paid' ? 'pelunasan' : 'dp';
  const amount = stage === 'dp' ? booking.dp : booking.remaining;
  const fee = stage === 'dp' ? booking.dpFee : booking.settleFee;

  async function pay(e) {
    e.preventDefault();
    const form = Object.fromEntries(new FormData(e.target));
    setError('');
    setBusy(true);
    try {
      onPaid(await api(`/bookings/${booking.id}/pay`, { ...form, stage }, token));
    } catch (err) {
      setError(err.message);
    }
    setBusy(false);
  }

  return (
    <form className="panel" onSubmit={pay}>
      <h2>Pembayaran</h2>
      <p>{booking.mcName}, {booking.date}</p>
      <p>Status: {statusText(booking)}</p>
      {error && <p role="alert">{error}</p>}
      {booking.settleStatus !== 'paid' && (
        <>
          <p>{stage === 'dp' ? 'DP 30%' : 'Pelunasan'}: {rupiah(amount)}</p>
          <p>Biaya maintenance: {fee ? rupiah(fee) : 'gratis'}</p>
          <strong>Total bayar: {rupiah(amount + fee)}</strong>
          <label>Bank
            <select name="bankCode">
              {['BCA', 'MANDIRI', 'BNI', 'BRI'].map((b) => <option key={b}>{b}</option>)}
            </select>
          </label>
          <label>Nomor rekening
            <input name="accountNumber" inputMode="numeric" pattern="[0-9]{6,30}" required />
          </label>
          <button disabled={busy}>{stage === 'dp' ? 'Bayar DP' : 'Bayar pelunasan'}</button>
        </>
      )}
      <button type="button" className="ghost" onClick={onDone}>Lihat transaksi</button>
    </form>
  );
}
