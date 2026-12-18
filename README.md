# triase-sandbox-shop

Repositori sandbox layanan commerce sintetis yang digunakan khusus untuk pengujian investigasi insiden otomatis, inspeksi kode via GitHub API, dan pembuatan GitHub Issue oleh aplikasi **TRIASE**.

## Komponen Layanan

- **`checkout-api`** (`src/checkout.ts`, `src/server.ts`) — Menangani validasi dan pemrosesan transaksi order pelanggan pada endpoint `/api/checkout`.
- **`payments-worker`** (`src/workers/payments.ts`) — Memproses batch settlement pembayaran secara paralel menggunakan koneksi dari pool database utama.
- **`db-primary`** (`src/db/pool.ts`) — Pengelola connection pool database utama dengan batas koneksi aktif dan batas waktu akuisisi koneksi.
- **`notification-service`** (`src/services/notification.ts`) — Mengirim email transaksional konfirmasi order melalui relay SMTP dengan mekanisme retry.

## Pemeriksaan Build

```bash
bun run check
```

> Catatan: Seluruh data transaksi, koneksi, dan relay pada repositori ini bersifat sintetis serta tidak memuat kredensial maupun data pribadi nyata.
