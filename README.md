# kitaManggung
Butuh Node.js 20.6+, Python 3.10+, dan PostgreSQL 13+.

## 1. Database
    createdb -U postgres panggungkita_db
    createdb -U postgres payment_gateway_db

## 2. Payment gateway (port 8020)
Gateway adalah proyek terpisah (folder mock-payment-gateway). Jalankan sesuai README di sana.

## 3. Backend (port 4000)
    cd server
    cp .env.example .env             # isi password PostgreSQL dan JWT_SECRET
    npm install && npm start

## 4. Frontend (port 5173)
    cd client && npm install && npm run dev

## Rekening uji
- Sukses: BCA 1234567890, MANDIRI 0987654321, BNI 1122334455
- Gagal: BRI 5566778899 (nonaktif), atau nomor yang tidak terdaftar

Gateway ini hanya simulator untuk pengujian, tidak memindahkan uang.
