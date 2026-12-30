# triase-sandbox-shop

Jalankan `bun run dev` dan buka [Lereng Kopi](http://localhost:4100/). Tambahkan satu Aceh Gayo seharga Rp100.000, pilih kupon di keranjang, lalu lanjut ke checkout. HEMAT60 menghasilkan Rp40.000. Tambahkan HEMAT50 untuk memicu bug harga melalui checkout biasa selama perbaikannya belum diterapkan. Periksa Inbox TRIASE untuk laporan checkout-api. Setelah gagal, lepas HEMAT50 untuk mencoba lagi.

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
| `GET` | `/debug/scenarios` | Daftar 7 skenario error beserta service slug, method, path, dan ringkasan. |
| `POST` | `/debug/trigger-gateway-timeout` | Timeout upstream (`504 GATEWAY_TIMEOUT`), `edge-gateway`. |
| `POST` | `/debug/trigger-auth-crash` | Payload bearer token rusak (`500 AUTH_TOKEN_CRASH`), `edge-gateway`. |
| `POST` | `/debug/trigger-settlement-crash` | Metadata merchant kosong (`500 SETTLEMENT_CRASH`), `payments-worker`. |
| `POST` | `/debug/trigger-pricing-bug` | Total negatif akibat diskon bertumpuk (`500 NEGATIVE_CHECKOUT_TOTAL`), `checkout-api`. |
| `POST` | `/debug/trigger-db-deadlock` | Simulasi deadlock transfer ledger (`503 LEDGER_DEADLOCK`), `db-primary`. |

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

# 5. Skenario tambahan
curl http://localhost:4100/debug/scenarios
curl -X POST http://localhost:4100/debug/trigger-gateway-timeout
curl -X POST http://localhost:4100/debug/trigger-auth-crash
curl -X POST http://localhost:4100/debug/trigger-settlement-crash
curl -X POST http://localhost:4100/debug/trigger-pricing-bug
curl -X POST http://localhost:4100/debug/trigger-db-deadlock
```

## Integrasi Webhook Opsional ke TRIASE

Salin `.env.example` menjadi `.env` lalu isi `TRIASE_API_URL` dan `TRIASE_WEBHOOK_KEY`:

```env
PORT=4100
TRIASE_API_URL=http://localhost:4000
TRIASE_WEBHOOK_KEY=your_sandbox_webhook_key
SANDBOX_DEMO_MODE=false
SANDBOX_DEBUG_KEY=""
```

Ketika kedua variabel webhook terisi, setiap kegagalan dari tujuh trigger debug yang sesuai dan `TimeoutError` dari `/api/checkout` serta `/api/notify` akan otomatis dikirim ke `POST ${TRIASE_API_URL}/api/incidents/report` dengan header `x-webhook-key` (timeout `3000ms`). Jika belum dikonfigurasi atau backend TRIASE tidak aktif, server sandbox tetap berjalan normal dan hanya menampilkan hasil webhook dalam mode demo.

## Checkout lewat webhook

Mode standar menerima pesanan melalui `POST /api/checkout`. Nilai kupon ditentukan server. Gunakan satu kupon HEMAT60 untuk mendapatkan total 40000 dari harga 100000. Dua kupon berikut memicu bug harga di versi yang belum diperbaiki.

```powershell
$body = @{ orderId="ORD-101"; customerRef="shop-101"; amount=100000; couponCodes=@("HEMAT60","HEMAT50") } | ConvertTo-Json
Invoke-RestMethod http://localhost:4100/api/checkout -Method Post -ContentType application/json -Body $body
```

Jika fungsi pricing melempar RangeError, checkout membalas HTTP 500 dan mengirim stack trace ke TRIASE dengan slug `checkout-api`. Setelah perbaikan yang membatasi total minimum ke nol, pesanan yang sama seharusnya berhasil tanpa membuat insiden baru. Kupon tidak dikenal, ganda, atau salah format ditolak dengan HTTP 400.

## Kontrol debug

Secara default `SANDBOX_DEMO_MODE=false`. Semua rute debug membalas 404, parameter latensi buatan diabaikan, dan respons checkout tidak memuat stack trace maupun hasil webhook. Contoh perintah debug hanya berlaku saat `SANDBOX_DEMO_MODE=true` di lingkungan terpisah. Gunakan backend dan kunci webhook khusus demo. Pada NODE_ENV=production, mode demo juga mewajibkan SANDBOX_DEBUG_KEY.

Jika `SANDBOX_DEBUG_KEY` diisi, seluruh endpoint `/debug/*` memerlukan header `x-debug-key`. Akses tanpa key atau dengan key salah menghasilkan HTTP 401. Gunakan key sintetis saat konfigurasi demo, dan isi key yang kuat pada deployment. Saat key kosong, trigger tersedia langsung untuk demo lokal.

```bash
curl -H "x-debug-key: YOUR_DEBUG_KEY" http://localhost:4100/debug/scenarios
curl -X POST -H "x-debug-key: YOUR_DEBUG_KEY" http://localhost:4100/debug/trigger-gateway-timeout
```

Lima skenario baru memiliki stack trace asli dari modul sumber masing-masing. Ketika perbaikan kode membuat fungsi berhasil, trigger baru dapat mengembalikan HTTP 200 tanpa mengirim laporan error tambahan. `GET /health` tetap tersedia saat skenario gagal; probe kesehatan ini menguji keterjangkauan server dan perlu dilengkapi pengujian trigger untuk membuktikan perbaikan bug.

> Catatan: Seluruh data transaksi, koneksi, dan relay pada repositori ini bersifat sintetis serta tidak memuat kredensial maupun data pribadi nyata.

## Regression test Checkout Pricing di Draft PR

Workflow `TRIASE Checkout Pricing` berjalan saat PR dari branch `fix/triase-*` di
repository ini dibuka, dibuka kembali, atau menerima commit baru yang membuat
diff PR mencakup `src/services/pricing.ts`. Draft PR bisa langsung diuji.
Pasang workflow dan script di branch tujuan sebelum membuat PR agent.

PR perlu menambahkan satu file `tests/regression-<kode-insiden>.test.ts` dengan
`bun:test`. Gunakan impor relatif ke `../src/services/pricing` dan data sintetis.
Contoh kasus: diskon 60.000 dan 50.000 pada subtotal 100.000 harus menghasilkan
total 0. Sertakan juga kasus diskon normal dan diskon tepat sebesar subtotal.

1. Runner menyalin test yang sama ke dua direktori sementara. Tiap direktori
   hanya berisi test dan file pricing dari commit terkait.
2. Kode awal harus memicu `RangeError` dari pricing saat diskon berlebih.
   Hasil hijau pada kode awal, test kosong, test yang dilewati atau kegagalan
   lain membuat verifikasi gagal.
3. Seluruh kasus harus lulus pada patch. Suite sandbox kemudian dijalankan
   dengan `TRIASE_EXPECT_PRICING_RECOVERY=1` agar trigger pricing wajib
   merespons HTTP 200, total 0, dan tanpa webhook insiden baru.
4. Buka ringkasan run di GitHub Actions untuk hasil tiap tahap dan log Bun.

Untuk verifikasi lokal, siapkan dua salinan sandbox yang terpisah (base dan
patch) dengan struktur di atas. Jalankan dari root sandbox dengan Python 3.10+
dan Bun 1.4.0. Runner memakai pustaka standar Python untuk membaca laporan JUnit.

```bash
python -I .github/scripts/verify-pricing.py /path/to/base /path/to/patch
```
