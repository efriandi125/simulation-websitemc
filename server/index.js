import express from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { randomBytes } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import pg from 'pg';
import { charge, findSuccess, refund, disburse } from './gateway.js';

const app = express();
app.use(express.json());
const SECRET = process.env.JWT_SECRET || randomBytes(32).toString('hex');

const db = new pg.Pool({ connectionString: process.env.DATABASE_URL });
await db.query(await readFile(new URL('schema.sql', import.meta.url), 'utf8'));
const one = async (sql, params) => (await db.query(sql, params)).rows[0];
const fail = (res, code, error) => res.status(code).json({ error });
const session = (u) => ({ name: u.name, token: jwt.sign({ uid: u.id }, SECRET, { expiresIn: '1d' }) });

app.get('/api/mcs', async (req, res) => {
  const { city, event } = req.query;
  const { rows } = await db.query(
    `SELECT * FROM mcs WHERE ($1 = '' OR city = $1) AND ($2 = '' OR $2 = ANY(events)) ORDER BY id`,
    [city || '', event || '']);
  res.json(rows);
});

app.post('/api/auth/register', async (req, res) => {
  const { name, email, password } = req.body ?? {};
  if (![name, email, password].every((v) => typeof v === 'string' && v.trim()))
    return fail(res, 400, 'Nama, email, dan password wajib diisi');
  if (password.length < 8) return fail(res, 400, 'Password minimal 8 karakter');
  const mail = email.trim().toLowerCase();
  const user = await one(
    'INSERT INTO users (name, email, hash) VALUES ($1, $2, $3) ON CONFLICT (email) DO NOTHING RETURNING id, name',
    [name.trim(), mail, bcrypt.hashSync(password, 10)]);
  if (!user) return fail(res, 409, 'Email sudah terdaftar');
  res.status(201).json(session(user));
});

app.post('/api/auth/login', async (req, res) => {
  const { email, password } = req.body ?? {};
  const user = await one('SELECT * FROM users WHERE email = $1', [String(email).trim().toLowerCase()]);
  if (!user || !bcrypt.compareSync(String(password), user.hash))
    return fail(res, 401, 'Email atau password salah');
  res.json(session(user));
});

function auth(req, res, next) {
  try {
    req.uid = jwt.verify((req.headers.authorization || '').replace('Bearer ', ''), SECRET).uid;
    next();
  } catch {
    fail(res, 401, 'Silakan login dulu');
  }
}

// Aturan refund: batal kurang dari 7 hari sejak pesan 100%, setelah itu 70%
const TODAY = `(now() AT TIME ZONE 'Asia/Jakarta')::date`;
const PAID = `(CASE WHEN b.status = 'paid' THEN b.dp ELSE 0 END
  + CASE WHEN b.settle_status = 'paid' THEN b.price - b.dp ELSE 0 END)`;
const PERCENT = `(CASE WHEN ${TODAY} - (b.created_at AT TIME ZONE 'Asia/Jakarta')::date < 7 THEN 100 ELSE 70 END)`;
const FEE = 4000; // biaya maintenance, hanya saat DP, tidak ikut di-refund
const SELECT = `SELECT b.id, m.name AS "mcName", m.city, to_char(b.date, 'YYYY-MM-DD') AS date,
  b.price, b.dp, b.price - b.dp AS remaining, b.status, b.transaction_id AS "transactionId",
  b.settle_status AS "settleStatus", b.settle_transaction_id AS "settleTransactionId",
  CASE WHEN b.status = 'paid' THEN b.dp_fee ELSE ${FEE} END AS "dpFee",
  CASE WHEN b.settle_status = 'paid' THEN b.settle_fee ELSE 0 END AS "settleFee",
  b.cancelled_at IS NOT NULL AS cancelled, b.cancelled_at IS NULL AND b.date >= ${TODAY} AS "canCancel", b.refund_status AS "refundStatus", b.refund_transaction_ids AS "refundTransactionIds",
  ${PAID} AS "paidAmount", COALESCE(b.refund_percent, ${PERCENT}) AS "refundPercent",
  COALESCE(b.refund_amount, ${PAID} * ${PERCENT} / 100) AS "refundAmount"
  FROM bookings b JOIN mcs m ON m.id = b.mc_id`;
const view = (id) => one(`${SELECT} WHERE b.id = $1`, [id]);

app.get('/api/bookings', auth, async (req, res) => {
  res.json((await db.query(`${SELECT} WHERE b.user_id = $1 ORDER BY b.id DESC`, [req.uid])).rows);
});

const BOOKED = `status <> 'pending' AND cancelled_at IS NULL`;

app.get('/api/mcs/:id/booked', async (req, res) => {
  const { rows } = await db.query(
    `SELECT to_char(date, 'YYYY-MM-DD') AS date FROM bookings WHERE mc_id = $1 AND ${BOOKED}`,
    [Number.parseInt(req.params.id, 10) || 0]);
  res.json(rows.map((r) => r.date));
});

app.post('/api/bookings', auth, async (req, res) => {
  const { mcId, date } = req.body ?? {};
  const mc = Number.isInteger(mcId) && await one('SELECT * FROM mcs WHERE id = $1', [mcId]);
  const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Jakarta' });
  if (!mc) return fail(res, 404, 'MC tidak ditemukan');
  const valid = /^\d{4}-\d{2}-\d{2}$/.test(date) && !Number.isNaN(Date.parse(date))
    && new Date(date).toISOString().startsWith(date);
  if (!valid || date < today) return fail(res, 400, 'Pilih tanggal yang valid');
  if (await one(`SELECT 1 FROM bookings WHERE mc_id = $1 AND date = $2 AND ${BOOKED}`, [mcId, date]))
    return fail(res, 409, 'MC sudah dibooking pada tanggal itu');
  const { id } = await one(
    'INSERT INTO bookings (user_id, mc_id, date, price, dp) VALUES ($1, $2, $3, $4, $5) RETURNING id',
    [req.uid, mcId, date, mc.price, Math.round(mc.price * 0.3)]);
  res.status(201).json(await view(id));
});

const STAGES = {
  dp: { status: 'status', ref: 'reference_id', trx: 'transaction_id', fee: 'dp_fee', at: 'updated_at' },
  pelunasan: { status: 'settle_status', ref: 'settle_reference_id', trx: 'settle_transaction_id', fee: 'settle_fee', at: 'settle_updated_at' },
};
const setStatus = (col, id, status, trx = null) => db.query(
  `UPDATE bookings SET ${col.status} = $2, ${col.trx} = $3, ${col.at} = now() WHERE id = $1`, [id, status, trx]);

app.post('/api/bookings/:id/pay', auth, async (req, res) => {
  const { accountNumber, bankCode, stage } = req.body ?? {};
  if (!['dp', 'pelunasan'].includes(stage)) return fail(res, 400, 'Jenis pembayaran tidak dikenal');
  const col = STAGES[stage];
  if (!/^\d{6,30}$/.test(accountNumber) || !bankCode) return fail(res, 400, 'Isi bank dan nomor rekening');
  const id = Number.parseInt(req.params.id, 10) || 0;
  const booking = await one('SELECT * FROM bookings WHERE id = $1 AND user_id = $2', [id, req.uid]);
  if (!booking) return fail(res, 404, 'Booking tidak ditemukan');
  if (booking.cancelled_at) return fail(res, 409, 'Booking sudah dibatalkan');
  if (stage === 'pelunasan' && booking.status !== 'paid') return fail(res, 409, 'Bayar DP terlebih dahulu');
  if (booking[col.status] === 'paid') return res.json(await view(id));

  // Hasil sebelumnya tidak pasti (timeout/crash): cek ke gateway, jangan tagih dua kali
  if (booking[col.status] === 'processing') {
    if (Date.now() - booking[col.at] < 30000) return fail(res, 409, 'Pembayaran masih diproses');
    const trx = await findSuccess(booking[col.ref]);
    await setStatus(col, id, trx ? 'paid' : 'pending', trx?.transaction_id);
    if (trx) return res.json(await view(id));
  }

  // Kunci slot secara atomik sebelum memanggil gateway
  try {
    const claimed = await one(
      `UPDATE bookings SET ${col.status} = 'processing', ${col.at} = now(), ${col.fee} = $2
       WHERE id = $1 AND ${col.status} = 'pending' AND cancelled_at IS NULL RETURNING id`, [id, stage === 'dp' ? FEE : 0]);
    if (!claimed) return fail(res, 409, 'Pembayaran masih diproses');
  } catch (err) {
    if (err.code === '23505') return fail(res, 409, 'Tanggal ini sudah diambil pemesan lain');
    throw err;
  }

  let result;
  try {
    result = await charge({
      account_number: accountNumber, bank_code: bankCode, amount: stage === 'dp' ? booking.dp + FEE : booking.price - booking.dp,
      reference_id: booking[col.ref], description: `${stage} booking #${id}`,
    });
  } catch (err) {
    if (err.cause?.code === 'ECONNREFUSED') {
      await setStatus(col, id, 'pending');
      return fail(res, 502, 'Payment gateway tidak aktif');
    }
    return fail(res, 504, 'Status pembayaran belum pasti, coba lagi dalam 30 detik');
  }
  if (result.status !== 'success') {
    await setStatus(col, id, 'pending');
    return fail(res, 402, result.message);
  }
  await setStatus(col, id, 'paid', result.data.transaction_id);
  res.json(await view(id));
});

// Refund tiap transaksi lunas lewat gateway, lalu tampung di wallet. Aman diulang.
async function sendRefund(id) {
  const b = await one('SELECT * FROM bookings WHERE id = $1', [id]);
  const legs = [
    [b.status === 'paid' && b.transaction_id, b.dp],
    [b.settle_status === 'paid' && b.settle_transaction_id, b.price - b.dp],
  ].filter(([trx]) => trx);
  const ids = [];
  for (const [trx, base] of legs) {
    ids.push(await refund(trx, {
      amount: Math.floor(base * b.refund_percent / 100), bank_code: 'WALLET', account_number: `WALLET-${b.user_id}`,
    }));
  }
  // Satu statement: status dan saldo berubah bersama, saldo tidak bisa dobel
  await db.query(
    `WITH done AS (
       UPDATE bookings SET refund_status = 'refunded', refund_transaction_ids = $2
       WHERE id = $1 AND refund_status IS DISTINCT FROM 'refunded'
       RETURNING id, user_id, refund_amount)
     INSERT INTO wallet_entries (user_id, booking_id, amount)
     SELECT user_id, id, refund_amount FROM done ON CONFLICT (booking_id) DO NOTHING`,
    [id, ids.join(', ')]);
}

app.post('/api/bookings/:id/cancel', auth, async (req, res) => {
  const id = Number.parseInt(req.params.id, 10) || 0;
  // Satu query agar tidak bisa bentrok dengan pembayaran yang sedang berjalan
  await db.query(
    `UPDATE bookings b SET cancelled_at = now(), refund_percent = ${PERCENT},
       refund_amount = ${PAID} * ${PERCENT} / 100
     WHERE b.id = $1 AND b.user_id = $2 AND b.cancelled_at IS NULL AND b.date >= ${TODAY}
       AND b.status <> 'processing' AND b.settle_status <> 'processing'`, [id, req.uid]);
  const booking = await one('SELECT * FROM bookings WHERE id = $1 AND user_id = $2', [id, req.uid]);
  if (!booking?.cancelled_at)
    return fail(res, 409, 'Tidak bisa dibatalkan. Cek tanggal acara atau pembayaran yang masih diproses');
  let refundError;
  if (booking.refund_amount > 0 && booking.refund_status !== 'refunded') {
    try {
      await sendRefund(id);
    } catch (err) {
      refundError = err.message;
    }
  }
  res.json({ ...(await view(id)), refundError });
});

// Penarikan 'pending' tetap menahan saldo sampai hasilnya pasti
const BALANCE = `SELECT (
  (SELECT COALESCE(SUM(amount), 0) FROM wallet_entries WHERE user_id = $1)
  - (SELECT COALESCE(SUM(amount), 0) FROM wallet_withdrawals WHERE user_id = $1 AND status <> 'failed')
)::int AS balance`;

app.get('/api/wallet', auth, async (req, res) => {
  const { rows: entries } = await db.query(
    `SELECT w.id, w.amount, m.name AS "mcName",
       to_char(w.created_at AT TIME ZONE 'Asia/Jakarta', 'YYYY-MM-DD HH24:MI') AS time
     FROM wallet_entries w JOIN bookings b ON b.id = w.booking_id JOIN mcs m ON m.id = b.mc_id
     WHERE w.user_id = $1 ORDER BY w.id DESC`, [req.uid]);
  const { rows: withdrawals } = await db.query(
    `SELECT id, amount, bank_code AS "bankCode", account_number AS "accountNumber", status,
       transaction_id AS "transactionId"
     FROM wallet_withdrawals WHERE user_id = $1 ORDER BY id DESC`, [req.uid]);
  res.json({ ...(await one(BALANCE, [req.uid])), entries, withdrawals });
});

// Aman diulang: gateway hanya mencairkan sekali untuk reference_id yang sama
async function sendWithdrawal(res, w) {
  const finish = (status, trx = null) => db.query(
    `UPDATE wallet_withdrawals SET status = $2, transaction_id = $3 WHERE id = $1 AND status = 'pending'`,
    [w.id, status, trx]);
  try {
    const trx = await disburse({
      reference_id: `WD-${w.reference_id}`, amount: w.amount,
      bank_code: w.bank_code, account_number: w.account_number,
    });
    await finish('success', trx);
    res.json({ status: 'success' });
  } catch (err) {
    if (err.rejected || err.cause?.code === 'ECONNREFUSED') {
      await finish('failed');
      return fail(res, 400, `Penarikan gagal: ${err.rejected ? err.message : 'gateway tidak aktif'}`);
    }
    fail(res, 504, 'Status penarikan belum pasti. Saldo ditahan, klik Cek lagi.');
  }
}

app.post('/api/wallet/withdrawals', auth, async (req, res) => {
  const { amount, bankCode, accountNumber } = req.body ?? {};
  if (!Number.isInteger(amount) || amount <= 0 || !bankCode || !/^\d{6,30}$/.test(accountNumber))
    return fail(res, 400, 'Isi nominal, bank, dan nomor rekening dengan benar');
  const client = await db.connect();
  let item;
  try {
    await client.query('BEGIN');
    // Kunci user agar dua penarikan bersamaan tidak memakai saldo yang sama
    await client.query('SELECT 1 FROM users WHERE id = $1 FOR UPDATE', [req.uid]);
    const { balance } = (await client.query(BALANCE, [req.uid])).rows[0];
    if (amount <= balance) {
      item = (await client.query(
        `INSERT INTO wallet_withdrawals (user_id, amount, bank_code, account_number)
         VALUES ($1, $2, $3, $4) RETURNING *`, [req.uid, amount, String(bankCode), accountNumber])).rows[0];
    }
    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
  if (!item) return fail(res, 400, 'Saldo tidak cukup');
  await sendWithdrawal(res, item);
});

app.post('/api/wallet/withdrawals/:id/retry', auth, async (req, res) => {
  const item = await one(
    `SELECT * FROM wallet_withdrawals WHERE id = $1 AND user_id = $2 AND status = 'pending'`,
    [Number.parseInt(req.params.id, 10) || 0, req.uid]);
  if (!item) return fail(res, 404, 'Penarikan yang tertunda tidak ditemukan');
  await sendWithdrawal(res, item);
});

app.use((err, req, res, next) => {
  console.error(err);
  fail(res, err.status || 500, 'Terjadi kesalahan di server');
});

app.listen(process.env.PORT || 4000, () => console.log('API siap'));
