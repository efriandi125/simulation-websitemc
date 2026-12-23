CREATE TABLE IF NOT EXISTS users (
  id SERIAL PRIMARY KEY, name TEXT NOT NULL, email TEXT UNIQUE NOT NULL, hash TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS mcs (
  id INT PRIMARY KEY, name TEXT NOT NULL, city TEXT NOT NULL, events TEXT[] NOT NULL,
  style TEXT NOT NULL, price INT NOT NULL);
CREATE TABLE IF NOT EXISTS bookings (
  id SERIAL PRIMARY KEY, user_id INT NOT NULL REFERENCES users, mc_id INT NOT NULL REFERENCES mcs,
  date DATE NOT NULL, price INT NOT NULL, dp INT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','processing','paid')),
  reference_id UUID NOT NULL DEFAULT gen_random_uuid(), transaction_id TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now());
INSERT INTO mcs VALUES
 (1,'Raka Pratama','Surabaya','{Wedding,"Ulang tahun"}','Hangat dan interaktif',1500000),
 (2,'Dinda Ayu','Surabaya','{Wedding}','Elegan, formal, bilingual',2000000),
 (3,'Bimo Santoso','Malang','{"Ulang tahun"}','Ceria, jago games anak',900000),
 (4,'Sekar Lestari','Malang','{Wedding}','Lembut, bisa adat Jawa',1400000),
 (5,'Kevin Wijaya','Jakarta','{Wedding,"Ulang tahun"}','Modern dan humoris',2500000),
 (6,'Nadia Putri','Bandung','{Wedding,"Ulang tahun"}','Santai dan akrab',1300000)
ON CONFLICT (id) DO NOTHING;
-- pelunasan (status/transaction_id di atas dipakai untuk DP)
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS settle_status TEXT NOT NULL DEFAULT 'pending'
  CHECK (settle_status IN ('pending','processing','paid'));
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS settle_reference_id UUID NOT NULL DEFAULT gen_random_uuid();
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS settle_transaction_id TEXT;
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS settle_updated_at TIMESTAMPTZ NOT NULL DEFAULT now();
-- pembatalan dan refund
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS cancelled_at TIMESTAMPTZ;
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS refund_percent INT;
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS refund_amount INT;
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS refund_bank TEXT;
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS refund_account TEXT;
-- satu MC hanya satu booking aktif (dibayar/diproses) per tanggal
DROP INDEX IF EXISTS one_slot;
CREATE UNIQUE INDEX IF NOT EXISTS one_active_slot ON bookings (mc_id, date)
  WHERE status <> 'pending' AND cancelled_at IS NULL;
-- biaya maintenance yang ditagih saat DP (pelunasan gratis)
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS dp_fee INT NOT NULL DEFAULT 0;
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS settle_fee INT NOT NULL DEFAULT 0;
-- status refund dari payment gateway
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS refund_status TEXT;
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS refund_transaction_ids TEXT;
-- tanggal pesan (dasar aturan refund) dan wallet
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ;
UPDATE bookings SET created_at = updated_at WHERE created_at IS NULL;
ALTER TABLE bookings ALTER COLUMN created_at SET DEFAULT now();
CREATE TABLE IF NOT EXISTS wallet_entries (
  id SERIAL PRIMARY KEY, user_id INT NOT NULL REFERENCES users,
  booking_id INT UNIQUE NOT NULL REFERENCES bookings ON DELETE CASCADE,
  amount INT NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT now());
-- penarikan saldo wallet
CREATE TABLE IF NOT EXISTS wallet_withdrawals (
  id SERIAL PRIMARY KEY, user_id INT NOT NULL REFERENCES users, amount INT NOT NULL CHECK (amount > 0),
  bank_code TEXT NOT NULL, account_number TEXT NOT NULL,
  reference_id UUID NOT NULL DEFAULT gen_random_uuid(),
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','success','failed')),
  transaction_id TEXT, created_at TIMESTAMPTZ NOT NULL DEFAULT now());
