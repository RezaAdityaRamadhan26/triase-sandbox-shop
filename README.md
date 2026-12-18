# triase-sandbox-shop

Repositori sandbox layanan commerce sintetis yang dapat dijalankan langsung melalui Bun untuk pengujian investigasi insiden otomatis, inspeksi kode via GitHub API, dan pembuatan GitHub Issue oleh aplikasi **TRIASE**.

## Komponen Layanan

- **`edge-gateway`** (`src/gateway/edge.ts`, `src/index.ts`) — Menangani HTTP entrypoint pada port `4100`, pelacakan `requestId`, pengukuran durasi, metrik in-memory, serta pemetaan error ke status HTTP.
- **`checkout-api`** (`src/checkout.ts`, `src/server.ts`) — Menangani validasi dan pemrosesan transaksi order pelanggan pada endpoint `/api/checkout`.
- **`payments-worker`** (`src/workers/payments.ts`) — Memproses batch settlement pembayaran secara paralel menggunakan koneksi dari pool database utama.
- **`db-primary`** (`src/db/pool.ts`) — Pengelola connection pool database utama dengan batas koneksi aktif (`poolLimit: 12`) dan batas waktu akuisisi koneksi (`5000ms`).
- **`notification-service`** (`src/services/notification.ts`) — Mengirim email transaksional konfirmasi order melalui relay SMTP dengan mekanisme retry.

## Menjalankan Layanan & Pengujian

```bash
# Mode development (auto-reload)
bun run dev

# Mode produksi lokal
bun run start

# Menjalankan pengujian otomatis
bun test

# Pemeriksaan build bundle
bun run check
```

Server berjalan secara default di `http://localhost:4100` (dapat diubah melalui variabel `PORT` di `.env`, lihat `.env.example`).

## Daftar Endpoint (`http://localhost:4100`)

| Method | Path | Deskripsi |
| --- | --- | --- |
| `GET` | `/health` | Status layanan, statistik DB pool, concurrency worker, konfigurasi retry notifikasi, dan metrik `edge-gateway`. |
| `POST` | `/api/checkout` | Memproses order sintetis (`{ orderId, amount, customerRef }`). |
| `POST` | `/api/notify` | Mengirim notifikasi email transaksional (`{ recipient, orderId, simulatedRelayLatencyMs? }`). |
| `POST` | `/internal/settlements` | Menjalankan batch settlement paralel (`{ batchIds: string[] }`). |
| `POST` | `/debug/trigger-pool-exhaustion` | Memicu saturasi DB pool `12/12` dari deploy `dpl_771` secara deterministik (`500 POOL_EXHAUSTED`). |
| `POST` | `/debug/trigger-notify-storm` | Memicu retry storm tanpa backoff hingga timeout handshake SMTP (`500 SMTP_RELAY_TIMEOUT`). |

## Contoh `curl` untuk Menguji & Memicu Bug Simulasi

```bash
# 1. Cek kesehatan layanan
curl http://localhost:4100/health

# 2. Checkout normal
curl -X POST http://localhost:4100/api/checkout \
  -H "Content-Type: application/json" \
  -d '{"orderId":"ORD-1001","amount":150000,"customerRef":"CUST-001"}'

# 3. Memicu bug dpl_771: DB pool exhaustion (500 POOL_EXHAUSTED)
curl -X POST http://localhost:4100/debug/trigger-pool-exhaustion

# 4. Memicu bug dpl_771: SMTP retry storm timeout (500 SMTP_RELAY_TIMEOUT)
curl -X POST http://localhost:4100/debug/trigger-notify-storm
```

## Integrasi Webhook Opsional ke TRIASE

Salin `.env.example` menjadi `.env` lalu isi `TRIASE_API_URL` dan `TRIASE_WEBHOOK_KEY`:

```env
PORT=4100
TRIASE_API_URL=http://localhost:4000
TRIASE_WEBHOOK_KEY=your_sandbox_webhook_key
```

Ketika kedua variabel terisi, setiap `TimeoutError` (`500`) dari `/api/checkout`, `/api/notify`, `/debug/trigger-pool-exhaustion`, dan `/debug/trigger-notify-storm` akan otomatis dikirim ke `POST ${TRIASE_API_URL}/api/incidents/report` dengan header `x-webhook-key` (timeout `3000ms`). Jika belum dikonfigurasi atau backend TRIASE tidak aktif, server sandbox tetap berjalan normal dan mengembalikan `{ forwarded: false, reason }` pada field `webhook`.

> Catatan: Seluruh data transaksi, koneksi, dan relay pada repositori ini bersifat sintetis serta tidak memuat kredensial maupun data pribadi nyata.
