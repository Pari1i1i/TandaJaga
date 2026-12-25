# TandaJaga

**TandaJaga** adalah aplikasi web perlindungan dokumen identitas (e-KTP dan dokumen sensitif) untuk **Traspac Competition 2026 (Kategori Web / Mobile Apps)**. Aplikasi ini menggantikan kebiasaan mengirim foto identitas mentah dengan dua mode proteksi utama: **Controlled Link** (tautan terkendali dengan kuota buka, PIN, watermark dinamis, dan Kill Switch) serta **Protected Export** (ekspor JPG/PDF bersih EXIF dengan sensor piksel permanen yang diproses murni di RAM tanpa disimpan di server).

## Akses Live (Production)

| Layanan | URL |
|---|---|
| **Aplikasi Web** | https://tandajaga.vercel.app |

---

## Panduan Pengujian untuk Dewan Juri

### Opsi 1: Uji Langsung di Web Live

Buka https://tandajaga.vercel.app (responsif untuk desktop dan ponsel), klik **Masuk / Daftar**, lalu buat akun **Owner** baru (langsung masuk otomatis ke ruang kerja).

#### Skenario 1: Protection Studio - Protected Export (Zero-Retention JPG & PDF Gabungan)
1. Buka menu **Protection Studio**, lalu unggah 1 atau beberapa foto dokumen (JPG/PNG, maksimal 10 MB per berkas).
2. Lihat strip **Inspeksi Berkas** di bawah kanvas untuk melihat dimensi dan metadata EXIF (kamera, waktu pemotretan, GPS, orientasi) yang terdeteksi sebelum dibersihkan.
3. Buat kotak sensor permanen dengan klik dan seret pada area sensitif (misalnya tanda tangan atau alamat). Kotak sensor bisa digeser ulang dengan drag, atau dihapus lewat tombol `X` maupun tombol `Backspace`. Jika mengunggah lebih dari 1 foto, kotak sensor setiap foto tersimpan secara independen.
4. Pilih tab **Protected Export**, pilih gaya tanda air (**Ramah Verifikasi** agar NIK dan nama tetap terbaca, atau **Proteksi Penuh**), isi **Nama Penerima / Formulir** dan **Keperluan Pengiriman**, lalu klik **Unduh JPG** atau **Unduh PDF**.
5. Verifikasi hasil:
   - File diproses di memori RAM tanpa pernah disimpan ke server (**Zero-Retention**).
   - Seluruh metadata EXIF terhapus, kotak sensor terbakar langsung ke piksel, dan tanda air + **Tracking ID** unik tercetak di berkas.
   - Workspace otomatis kembali bersih sambil menampilkan **Tracking ID** dan hash **SHA-256** untuk pelacakan.

#### Skenario 2: Controlled Link, Anti-Bot Gate, Live SSE Feed & Kill Switch
1. Di **Protection Studio**, unggah foto dokumen lalu pilih tab **Controlled Link**.
2. Isi penerima dan keperluan, atur **Batas Kuota Buka** (misalnya `1` atau `2`), **Masa Berlaku**, serta **PIN Akses (Opsional)** (contoh `4821`), lalu klik **Buat Tautan**.
3. Salin URL tautan (`/s/:token`) atau pindai QR Code yang muncul.
4. Buka menu **Dashboard** di tab utama, lalu buka URL `/s/:token` di **jendela Incognito** atau perangkat lain:
   - **Anti-Bot Gate:** halaman penerima tidak langsung menghabiskan kuota sebelum pengguna mencentang konfirmasi manusia.
   - **PIN & Auto-Lock:** coba masukkan PIN salah 3 kali untuk menguji penguncian otomatis (`auto_locked`), atau masukkan PIN yang benar untuk melihat dokumen dengan watermark dinamis.
   - **Live Activity Feed (SSE):** perhatikan panel aktivitas di **Dashboard Owner** yang langsung memperbarui log secara real-time via Server-Sent Events tanpa perlu refresh halaman.
5. Klik **Cabut Akses (Kill Switch)** pada kartu tautan di Dashboard. Blob terenkripsi langsung dihapus permanen dari vault dan akses Guest langsung diblokir.

#### Skenario 3: Leak Tracer (Pelacakan Kebocoran)
1. Buka menu **Leak Tracer**.
2. Uji dua mode pencarian:
   - **Cari lewat Tracking ID:** masukkan kode pelacakan (`TJ-XXXX-XXXX`) yang tertera pada dokumen untuk melihat penerima, keperluan, dan riwayat aksesnya.
   - **Unggah File Bocor (SHA-256):** unggah kembali file JPG/PDF hasil **Protected Export** untuk mencocokkan sidik jari kriptografi SHA-256 dengan catatan distribusi milik Owner.

#### Skenario 4: Konsol Security Admin (Blind Admin / Privacy-First)
1. Masuk menggunakan akun ber-role `security_admin` (tersedia otomatis pada **Opsi 2: Docker Lokal** di bawah, atau gunakan kredensial admin pada lembar pengumpulan lomba).
2. Di konsol `/admin`, tinjau:
   - Statistik agregat dan grafik tren aktivitas 14 hari berbasis CTE PostgreSQL.
   - Manajemen akun pengguna (ubah status `active` / `suspended`; akun yang ditangguhkan langsung dicabut seluruh sesinya).
   - Daftar `security_audit_logs` lintas sistem.
3. **Verifikasi Isolasi Blind Admin:** akun `security_admin` diblokir secara arsitektural (`403 Forbidden`) jika mencoba mengakses endpoint dokumen pengguna (`/api/v1/studio/*`, `/api/v1/distributions/*`, atau `/api/v1/public/shares/*/view`), dan percobaan tersebut otomatis dicatat sebagai insiden `admin_doc_access_blocked` di audit log.

---

### Opsi 2: Jalankan Lokal dalam 1 Perintah (Docker Compose)

Prasyarat: **Docker** dan **Docker Compose**.

```bash
git clone https://github.com/Pari1i1i/TandaJaga.git
cd TandaJaga
docker compose up --build
```

Setelah container berjalan:
- **Frontend:** http://localhost:5173
- **Backend API Health:** http://localhost:8080/api/v1/health
- **Swagger UI:** http://localhost:8080/swagger/index.html
- **PostgreSQL:** `localhost:5433`

#### Akun Demo Otomatis (Mode Lokal Docker)
`docker-compose.yml` mengaktifkan `SEED_DEMO=true`, sehingga migrasi skema dan akun demo langsung terisi otomatis saat pertama kali dijalankan:

| Role | Email | Kata Sandi |
|---|---|---|
| **Admin** | `admin@tandajaga.demo` | `DemoAdmin#2026` |

---

## Arsitektur & Tech Stack

| Lapisan | Teknologi & Implementasi |
|---|---|
| **Frontend** | React 19, TypeScript, Tailwind CSS v4, Vite, React Router v7, Framer Motion, Lenis, Vitest + Testing Library |
| **Backend** | Go 1.26 (Pure Go, tanpa CGO), `chi/v5`, `pgx/v5`, `fogleman/gg`, `go-pdf/fpdf`, `rwcarlsen/goexif`, `skip2/go-qrcode`, `swaggo/http-swagger` |
| **Database** | PostgreSQL 16 dengan skema 3NF ternormalisasi, migrasi SQL ter-embed (`//go:embed`), transaksi atomic `SELECT ... FOR UPDATE`, dan CTE agregasi |
| **Keamanan** | Enkripsi AES-256-GCM Envelope (DEK unik per dokumen dibungkus `MASTER_KEK`), hashing Argon2id (password & PIN), cookie sesi `HttpOnly; SameSite=Lax`, validasi header `X-CSRF-Token`, rate limiter, validasi magic bytes gambar, dan RBAC Blind Admin |
| **Real-Time** | Server-Sent Events (SSE) berbasis goroutine dan channel Go (`sse.Broker`) tanpa ketergantungan Redis |
| **Deployment** | Production gratis menggunakan **Vercel** (Frontend + `/api/*` rewrite) + **Railway** (Go Docker Backend) + **Neon** (Serverless PostgreSQL dengan `VAULT_STORAGE=postgres`). Tersedia pula konfigurasi self-hosted VPS di `docker-compose.prod.yml` + `deploy/Caddyfile` (auto-HTTPS Let's Encrypt) |

---

## Struktur Repository

```text
tandajaga/
├── backend/
│   ├── cmd/server/            # Entrypoint HTTP server & graceful shutdown
│   ├── docs/                  # Spesifikasi OpenAPI / Swagger ter-generate
│   ├── internal/
│   │   ├── config/            # Loader konfigurasi environment
│   │   ├── crypto/            # AES-256-GCM envelope, Argon2id, SHA-256, IP masking
│   │   ├── database/          # Koneksi pgxpool, migrator, seeder, bootstrap admin, testdb
│   │   ├── httpapi/           # Router chi, CORS, healthcheck
│   │   ├── media/             # EXIF inspect/strip, resize, redaction, watermark, merge PDF
│   │   ├── middleware/        # Auth cookie, CSRF, RBAC Blind Admin, rate limiter
│   │   ├── modules/           # auth, studio, distributions, shares, tracer, admin
│   │   ├── sse/               # EventBroker real-time berbasis goroutine/channel
│   │   └── vault/             # Penyimpanan blob terenkripsi lokal (opsional selain Postgres)
│   ├── migrations/            # Skema SQL ter-embed (0001..0003)
│   └── Dockerfile
├── frontend/
│   ├── src/
│   │   ├── assets/figma/      # Aset SVG lokal hasil desain Figma
│   │   ├── components/        # Navbar, RedactionCanvas, EktpSimulator, ConfirmDialog, dll.
│   │   ├── context/           # AuthContext
│   │   ├── lib/               # API client dengan injeksi CSRF & handler error terstruktur
│   │   └── pages/             # Landing, Auth, Studio, Dashboard, LeakTracer, GuestViewer, Admin
│   ├── nginx.conf             # Reverse proxy Nginx untuk Docker
│   ├── vercel.json            # Rewrite SPA & proxy API untuk Vercel
│   └── Dockerfile
├── deploy/Caddyfile           # Konfigurasi reverse proxy HTTPS (self-hosted VPS)
├── docker-compose.yml         # Stack lokal 1 perintah (Postgres + Backend + Frontend)
├── docker-compose.prod.yml    # Stack production self-hosted dengan Caddy HTTPS
├── render.yaml                # Blueprint alternatif untuk Render
├── PRD.MD                     # Product Requirements Document
└── DESIGN.MD                  # Panduan desain UI/UX
```

---

## Menjalankan Pengujian Otomatis

### Backend (Go)
Pastikan PostgreSQL lokal berjalan (misalnya lewat `docker compose up -d postgres`). Seluruh tes integrasi otomatis memakai database terisolasi `tandajaga_test` sehingga tidak menghapus data development:

```bash
cd backend
go vet ./...
go test -race -p 1 ./...
```

### Frontend (TypeScript & Vitest)

```bash
cd frontend
npm run typecheck
npm test
npm run build
```

---


