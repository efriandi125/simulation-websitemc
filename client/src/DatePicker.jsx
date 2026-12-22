import { useState } from 'react';

const iso = (y, m, d) => new Date(Date.UTC(y, m, d)).toISOString().slice(0, 10);

export default function DatePicker({ value, onChange, booked, min }) {
  const [[year, month], setView] = useState(() => [Number(min.slice(0, 4)), Number(min.slice(5, 7)) - 1]);
  const move = (n) => {
    const d = new Date(Date.UTC(year, month + n, 1));
    setView([d.getUTCFullYear(), d.getUTCMonth()]);
  };
  const title = new Date(Date.UTC(year, month, 1)).toLocaleDateString('id-ID', { month: 'long', year: 'numeric', timeZone: 'UTC' });
  const offset = new Date(Date.UTC(year, month, 1)).getUTCDay();
  const days = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();

  return (
    <div className="calendar">
      <div className="cal-head">
        <button type="button" className="ghost" aria-label="Bulan sebelumnya" disabled={iso(year, month, 1) <= min} onClick={() => move(-1)}>‹</button>
        <strong>{title}</strong>
        <button type="button" className="ghost" aria-label="Bulan berikutnya" onClick={() => move(1)}>›</button>
      </div>
      <div className="cal-grid">
        {['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'].map((d) => <small key={d}>{d}</small>)}
        {Array.from({ length: offset }, (_, i) => <span key={'x' + i} />)}
        {Array.from({ length: days }, (_, i) => {
          const date = iso(year, month, i + 1);
          const taken = booked.includes(date);
          return (
            <button type="button" key={date} data-date={date} disabled={taken || date < min}
              className={taken ? 'taken' : value === date ? 'active' : 'ghost'}
              title={taken ? 'Sudah dibooking' : undefined} onClick={() => onChange(date)}>
              {i + 1}
            </button>
          );
        })}
      </div>
      <small>🔒 Tanggal merah sudah dibooking</small>
    </div>
  );
}
