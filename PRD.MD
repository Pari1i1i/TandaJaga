# Product Requirements Document (PRD): TandaJaga

**Versi:** 1.0 (Baseline Fase 1 / Penyisihan)  
**Tanggal:** 9 Desember 2026  
**Target Deadline:** 30 Desember 2026  
**Ajang:** Traspac Competition (Kategori Web/Mobile Apps)  

---

## 1. Identitas Produk & Konteks Lomba

| Atribut | Detail |
|---|---|
| **Nama Aplikasi** | **TandaJaga** |
| **Kategori Lomba** | Web / Mobile Apps (Web App responsif untuk ponsel dan desktop) |
| **Pilihan Tema** | Kehidupan Sehari-hari / Sosial (Perlindungan Privasi & Dokumen Identitas) |
| **Alur Lomba** | Penyisihan (10 terbaik ke Semifinal) -> Semifinal (5 terbaik ke Final) -> Final (konsep boleh diperbarui/diperbaiki) |
| **Deliverables Lomba** | Software Sistem (Source Code), Video Demo, Pitch Deck (menyertakan link GitHub) |
| **Tech Stack Utama** | Backend: **Go 1.27** (Pure Go, tanpa CGO) \| Frontend: **React + TypeScript** \| Database: **PostgreSQL 16** \| Packaging: **Docker Compose** |

### Pemetaan Strategi terhadap Rubrik Penilaian Traspac

| Aspek Penilaian | Bobot | Strategi Implementasi TandaJaga |
|---|---|---|
| **Logika Code** | 15 | Mesin olah gambar Pure Go (inspeksi & strip EXIF, sensor piksel permanen, dynamic watermark, merge multi-dokumen ke PDF), transaksi database atomic (`SELECT ... FOR UPDATE`), serta SSE EventBroker berbasis goroutine dan channel. |
| **User Interface** | 15 | Tampilan terang editorial berkiblat TrustDitto (`Hedvig Letters Serif` + `Inter`), Protection Studio interaktif dengan kanvas redaction & live preview, serta tata letak responsif ponsel dan desktop. |
| **Keamanan Aplikasi / Session** | 10 | Enkripsi AES-256-GCM (Envelope DEK per dokumen), cookie session `HttpOnly; SameSite=Lax` + validasi header `X-CSRF-Token`, hashing `argon2id` untuk password & PIN, rate limiter, validasi magic bytes, dan isolasi RBAC Blind Admin. |
| **Easy Development** | 10 | Eksekusi 1 perintah `docker compose up --build`, zero CGO, migrasi SQL otomatis saat startup, seeder akun demo (Owner + Blind Admin), serta `Makefile` dan `.env.example`. |
| **Kreativitas Ide** | 10 | Dual-Mode (`Controlled Link` vs `Protected Export`), Context-Aware Protection (`Ramah OCR` vs `Anti-Pinjol`, `e-KTP Datar` vs `Selfie Pegang KTP`), Zero-Retention, Anti-Bot Preview Gate, Blind Admin, dan Leak Tracer. |
| **Performa Sistem** | 10 | Smart resize otomatis sebelum olah piksel, streaming olah gambar di RAM tanpa I/O disk berlebih, SSE ringan tanpa Redis, dan pemuatan aset frontend teroptimasi. |
| **Pengetahuan Dasar Code** | 10 | Arsitektur berlapis yang eksplisit (`handler -> service -> repository`), pemakaian `chi` dan `pgx/v5` tanpa magic ORM berat, sehingga alur kode mudah dijelaskan saat sesi tanya jawab. |
| **Penggunaan Database / Query** | 10 | 6 tabel PostgreSQL ternormalisasi, index khusus pencarian Tracking ID & SHA-256, partial unique index token tautan, transaksi atomic kuota, serta query agregat CTE pada console Blind Admin. |
| **Kerapihan Code** | 10 | Standar `gofmt`, `go vet`, ESLint, Prettier, struktur modul rapi, serta komentar yang menjelaskan alasan desain dan batasan teknis. |

---

## 2. Masalah, Solusi Dual-Mode & Kartu As Fase 1

### Latar Belakang Masalah
Masyarakat Indonesia sering diminta mengirimkan foto e-KTP atau swafoto memegang e-KTP untuk kebutuhan sehari-hari seperti mendaftar kos, sewa kendaraan/barang, melamar kerja (HRD), hingga mengisi Google Form pendaftaran acara atau beasiswa. Foto mentah yang dikirim melalui WhatsApp atau diunggah ke formulir web rentan bocor dan disalahgunakan untuk pengajuan pinjaman online (pinjol) ilegal atau penipuan identitas, sementara pemilik dokumen kehilangan kendali atas siapa yang melihat file tersebut dan dari mana kebocoran berasal.

### Solusi Dual-Mode
1. **Mode 1: Controlled Link** (untuk WhatsApp, kos, sewa barang, HRD)  
   Mengubah pengiriman file mentah menjadi tautan terkendali dengan **dynamic watermark + Tracking ID unik** per penerima, batas kuota buka (`max_views`), batas waktu (`expires_at`), PIN opsional, QR Code, auto-lock otomatis setelah 3 kali salah PIN, proteksi anti-bot link preview (kuota hanya berkurang setelah interaksi manusia), dan tombol **Kill Switch (Revoke)** untuk mencabut akses kapan saja.
2. **Mode 2: Protected Export** (untuk Google Form & website pendaftaran)  
   Menghasilkan file siap unggah berformat **JPG atau PDF** (termasuk penggabungan beberapa dokumen ke 1 file PDF) yang sudah dibersihkan seluruh metadata EXIF-nya, dipasangi sensor parsial permanen langsung pada piksel, dicetak dynamic watermark + Tracking ID, dicatat hash **SHA-256** untuk audit, serta mendukung opsi **Zero-Retention** (default aktif: diproses murni di RAM tanpa pernah menyimpan file ke server).

### Kartu As Fase 1: Live Access & Security Feed (SSE)
Fitur **Live Access & Security Feed via Server-Sent Events (SSE)** ditarik dari rencana Fase 2 menjadi unggulan langsung di Fase 1 (Penyisihan):
- **Dampak Demonstrasi:** Saat demo langsung atau video presentasi, Guest membuka tautan dari ponsel atau jendela penyamaran (termasuk skenario salah PIN 3 kali atau membuka dokumen). Dashboard Owner di layar utama langsung menampilkan notifikasi real-time tanpa refresh halaman, misalnya: *"Tautan dibuka oleh HRD PT Maju, sisa kuota 0/1"* atau *"Peringatan: 3x salah PIN, tautan terkunci otomatis"*.
- **Keunggulan Teknis:** Memanfaatkan konkurensi asli Go (`goroutines`, `channels`, `sync.RWMutex`, `context.Done()`) di dalam server aplikasi, tanpa memerlukan Redis atau message broker tambahan sehingga instalasi 1 perintah tetap terjaga.

---

## 3. Role Pengguna & Hak Akses (RBAC)

| Role | Deskripsi | Hak Akses Utama | Batasan Akses |
|---|---|---|---|
| **User (`owner`)** | Pemilik penuh dokumen identitas | Register/login, akses Protection Studio, kelola vault pribadi, buat Protected Export & Controlled Link, aktifkan Kill Switch, lihat Live SSE Feed, akses Leak Tracer & log distribusi pribadi. | Tidak bisa mengakses dokumen, distribusi, atau log milik Owner lain, serta tidak bisa membuka endpoint `/admin/*`. |
| **Guest (`recipient`)** | Penerima tautan dokumen sementara tanpa akun | Membuka halaman preview aman `/s/:token`, melakukan verifikasi manusia (+ input PIN jika aktif), melihat dokumen ber-watermark dinamis sesuai sisa kuota dan masa berlaku. | Tidak memiliki akun/dashboard, tidak bisa mengunduh ulang di luar jatah kuota atau setelah tautan di-revoke/terkunci/kedaluwarsa. |
| **Security Admin (`security_admin`)** | Pengawas keamanan berprinsip *Blind Admin / Privacy-First* | Memantau statistik agregat sistem (berbasis CTE PostgreSQL), melihat daftar akun dan mengubah status (`active` / `suspended`), serta memantau `security_audit_logs`. | **Diblokir secara arsitektural** dari endpoint `/studio/*`, `/documents/*`, `/distributions/*`, `/public/shares/*/view`, dan tidak pernah memiliki akses ke blob ciphertext maupun DEK dokumen user (`403 Forbidden` + tercatat sebagai alert audit). |

---

## 4. Spesifikasi Fungsional Fase 1

### F1. Autentikasi & Manajemen Sesi
- Registrasi dan login untuk `owner`, serta login untuk `security_admin` (akun admin dan akun demo di-seed otomatis saat startup).
- Password di-hash menggunakan **Argon2id** dengan salt acak unik per pengguna.
- Sesi dikelola via tabel `sessions` di PostgreSQL menggunakan token acak 256-bit yang disimpan dalam bentuk hash SHA-256 di database, dikirim ke browser melalui cookie `HttpOnly; SameSite=Lax` (flag `Secure` aktif bila HTTPS).
- Seluruh request mutasi (`POST`, `PUT`, `PATCH`, `DELETE`) dari sesi terautentikasi wajib menyertakan header `X-CSRF-Token` yang cocok dengan token sesi.
- Rate limiter berbasis IP/rute diterapkan pada endpoint login, registrasi, dan percobaan PIN tautan Guest.

### F2. Protection Studio & Media Engine (Pure Go)
- **Validasi File Ketat:** Menerima JPEG/PNG maksimal 10 MB per file dengan validasi *magic bytes* (`http.DetectContentType` + decoder resmi `image/jpeg` dan `image/png`), bukan mengandalkan ekstensi nama file.
- **Inspeksi & Penghapusan Total EXIF:**
  - Membaca metadata EXIF (merek/model perangkat, tanggal pengambilan, koordinat GPS) menggunakan `rwcarlsen/goexif` untuk ditampilkan kepada user sebagai bukti risiko privasi sebelum diproses.
  - Menerapkan auto-orientasi sesuai tag EXIF `Orientation` agar foto dari kamera ponsel tidak miring.
  - Melakukan decode ke `image.RGBA` lalu re-encode bersih agar seluruh segmen EXIF, IPTC, XMP, dan thumbnail tersembunyi terhapus total.
- **Smart Resize Otomatis:** Jika dimensi terpanjang gambar melebihi `1600px`, sistem otomatis melakukan downscale proporsional menggunakan interpolasi `draw.CatmullRom` (`golang.org/x/image/draw`) agar teks KTP tetap terbaca tajam namun ukuran file efisien untuk unggah dan streaming.
- **Selective Redaction Permanen:**
  - Frontend menyediakan kanvas interaktif untuk menggambar/menggeser/mengubah ukuran kotak sensor serta preset 1-klik untuk area umum e-KTP (misalnya *Tanda Tangan*, *Alamat*).
  - Frontend mengirim koordinat terstandardisasi `[0.0 .. 1.0]` (`x, y, w, h`) beserta gaya (`solid` hitam pekat atau `pixelate` blok mosaik 14x14).
  - Backend Go membakar sensor tersebut **langsung ke piksel gambar** sebelum disimpan atau diekspor (bukan layer CSS/SVG overlay yang mudah dilepas).
- **Context-Aware Protection:**
  - Pilihan tipe dokumen: `ektp_flat` (e-KTP Datar), `ektp_selfie` (Selfie Pegang KTP), dan `general` (Dokumen Umum).
  - Pilihan mode watermark:
    - `ocr_safe` (**Ramah OCR / Safe Zone**): Menempatkan watermark terukur di zona tepi/strip aman sehingga field krusial seperti NIK dan Nama pada e-KTP tetap terbaca jelas oleh sistem verifikasi otomatis maupun petugas.
    - `anti_pinjol` (**Anti-Pinjol / Manual**): Menempatkan watermark diagonal berulang + informasi penerima, tujuan, tanggal, dan `Tracking ID` menyilang area kartu dan (khusus `ektp_selfie`) memotong batas wajah serta kartu agar tidak bisa di-crop untuk pemalsuan liveness/e-KYC.
- **Sample Dummy e-KTP Sintetik:** Tersedia tombol 1-klik di Studio untuk memuat gambar dummy e-KTP fiktif (disertai metadata EXIF simulasi seperti model ponsel dan GPS fiktif) agar presenter maupun juri dapat menguji fitur tanpa menggunakan KTP asli.

### F3. Mode Protected Export & Zero-Retention
- Mendukung 1 hingga 5 file gambar dalam satu kali ekspor.
- Pilihan format keluaran:
  - `image_jpeg` (khusus 1 dokumen).
  - `pdf_single` atau `pdf_merged` (menggabungkan 1 hingga 5 dokumen terproteksi ke dalam 1 file PDF ukuran A4 menggunakan `go-pdf/fpdf`, lengkap dengan footer `Tracking ID` dan timestamp per halaman).
- **Zero-Retention (Default Aktif pada Export):** Seluruh proses decode, strip EXIF, redaction, watermark, dan penyusunan PDF dilakukan di memori (`bytes.Buffer`). File tidak pernah ditulis ke disk atau tabel vault; database hanya menyimpan record `distributions` dan `documents` dengan `storage_mode = 'zero_retention'` serta `encrypted_blob_path = NULL`.
- Mencatat `tracking_id` unik (format mudah dibaca seperti `TJ-XXXX-XXXX`) dan hash `sha256_hash` dari file keluaran akhir ke PostgreSQL.

### F4. Mode Controlled Link, Anti-Bot Gate & Dynamic Watermark
- **Enkripsi at Rest (Envelope AES-256-GCM):** Gambar yang telah dibersihkan EXIF-nya dan disensor permanen dienkripsi menggunakan 32-byte *Data Encryption Key* (DEK) acak per dokumen (`AES-256-GCM`), lalu DEK dibungkus dengan Master Key (`TANDAJAGA_MASTER_KEY`) sebelum disimpan di PostgreSQL, sedangkan ciphertext disimpan di volume terenkripsi (`/data/vault`).
- **Konfigurasi Tautan:** Penerima (`recipient_name`), Tujuan (`purpose`), Tipe/Mode Context-Aware, batas kuota buka (`max_views`, default 1 sampai 20), masa berlaku (`expires_at`), dan PIN opsional (4 sampai 8 digit, di-hash dengan `argon2id`).
- **Output Tautan & QR Code:** Menghasilkan URL `/s/:token`, `tracking_id` unik, serta QR Code dalam format siap tampil/unduh (`skip2/go-qrcode`).
- **Anti-Bot Link Preview Gate:**
  - Halaman publik `/s/:token` hanya memanggil `GET /api/v1/public/shares/:token/meta` dan menyajikan meta tag Open Graph generik (*"Dokumen Terlindungi - TandaJaga"*). Bot crawler WhatsApp, Telegram, atau Discord tidak pernah memicu endpoint `unlock` dan **tidak mengurangi kuota buka**.
  - Kuota buka baru berkurang saat manusia menekan tombol **"Buka Dokumen"** (dan memasukkan PIN jika diaktifkan) yang memanggil `POST /api/v1/public/shares/:token/unlock`.
- **Transaksi Atomic & Auto-Lock:**
  - Endpoint `unlock` mengunci baris distribusi dengan `SELECT ... FOR UPDATE` di PostgreSQL.
  - Memeriksa status (`revoked`, `locked`, `expired`, `exhausted`).
  - Jika PIN salah: menaikkan `failed_pin_attempts`, mencatat `access_logs` (`pin_failed`), dan mem-publish event SSE. Jika mencapai `max_pin_attempts` (default 3), status otomatis berubah menjadi `locked` dan mencatat event `auto_locked`.
  - Jika valid: menaikkan `views_used`, mengubah status menjadi `exhausted` jika `views_used == max_views`, mencatat `access_logs` (`unlocked`), mem-publish event SSE ke Owner, dan menerbitkan `view_ticket` sekali pakai di memori (TTL 60 detik).
- **Dynamic Watermark On-The-Fly:**
  - Endpoint `GET /api/v1/public/shares/:token/view?ticket=...` memvalidasi dan langsung menghanguskan `view_ticket`.
  - Mendekripsi ciphertext di RAM, merender dynamic watermark yang memuat Nama Penerima, Tujuan, `Tracking ID`, dan Timestamp Akses aktual, lalu mengirim byte gambar dengan header `Cache-Control: no-store, no-cache`, `Pragma: no-cache`, dan `X-Content-Type-Options: nosniff`.

### F5. Owner Dashboard, Kill Switch & Live SSE Feed
- Menampilkan ringkasan dokumen & tautan aktif, panel **Live Activity Feed (SSE)** lengkap dengan indikator status koneksi (`Terhubung` / `Menghubungkan ulang`) serta notifikasi toast instan saat event tiba.
- Tabel riwayat sebaran untuk kedua mode (`Controlled Link` dan `Protected Export`) dengan filter status (`active`, `exhausted`, `expired`, `locked`, `revoked`, `exported`).
- Tombol **Kill Switch (Revoke)** 1-klik untuk mencabut akses Controlled Link secara instan dan mengirim event SSE `revoked`.
- Modal QR Code + salin tautan cepat dan drawer riwayat detail `access_logs` (waktu, tipe event, IP termasking, user agent).

### F6. Audit Log & Leak Tracer
- Antarmuka pelacakan kebocoran 2 lapis bagi Owner:
  1. **Pencarian Tracking ID:** Cocok untuk foto bocor yang sudah di-screenshot, di-crop, atau dikompres WhatsApp selama teks/kode Tracking ID pada watermark masih terbaca.
  2. **Upload File Bocor (SHA-256):** Backend menghitung hash SHA-256 file di memori tanpa menyimpannya, lalu mencocokkan dengan kolom `sha256_hash` milik Owner di tabel `distributions`.
- Menampilkan kartu hasil pelacakan berisi identitas penerima, tujuan pengiriman, mode proteksi, waktu pembuatan, dan kronologi lengkap `access_logs`.

### F7. Blind Security Admin Console
- Statistik agregat sistem berbasis CTE PostgreSQL: jumlah proteksi harian (14 hari terakhir), rasio `zero_retention` vs `vault`, jumlah tautan aktif/terkunci/dicabut, dan deteksi percobaan PIN gagal.
- Manajemen akun pengguna: melihat daftar akun (`email`, `full_name`, `role`, `status`, jumlah distribusi tanpa judul/isi dokumen) dan aksi `Suspend` / `Aktifkan` akun (tercatat ke `security_audit_logs`).
- Tabel `security_audit_logs` untuk memantau login gagal, auto-lock tautan, dan percobaan akses lintas-role (termasuk bukti pemblokiran akses dokumen oleh Blind Admin).

### F8. Easy Development Package
- `docker-compose.yml` menjalankan `postgres` (PostgreSQL 16 Alpine + healthcheck), `backend` (Go binary multi-stage), dan `frontend` (Nginx static + reverse proxy `/api` & SSE tanpa buffering).
- Auto-migration SQL berjalan otomatis saat backend boot sehingga tidak membutuhkan tool CLI eksternal di host.
- Seeder otomatis mengisi akun demo siap pakai (`owner@tandajaga.demo` dan `admin@tandajaga.demo`) dengan password terdokumentasi di `README.md` serta form login cepat di UI.

---

## 5. User Flows Utama

### Flow A: Protected Export (untuk Google Form / Website)
1. Owner masuk ke **Protection Studio** dan mengunggah foto e-KTP (atau klik **Pakai Dummy e-KTP**).
2. Backend `/studio/inspect` membaca magic bytes serta menampilkan daftar EXIF yang terdeteksi (mis. model ponsel, waktu, GPS).
3. Owner menandai area sensitif (mis. Tanda Tangan) lewat kanvas interaktif atau preset 1-klik.
4. Owner memilih **Mode Protected Export**, mengisi Penerima & Tujuan (mis. `"Panitia Beasiswa X"`), memilih mode `Ramah OCR` atau `Anti-Pinjol`, memastikan **Zero-Retention** aktif, dan memilih format `JPG` atau `PDF`.
5. Backend memproses seluruh transformasi di RAM, menghapus EXIF, membakar redaction & watermark, mencatat `tracking_id` + `sha256_hash`, dan langsung mengunduhkan file bersih ke browser.

### Flow B: Controlled Link + Anti-Bot + Live SSE + Kill Switch (untuk WhatsApp / HRD)
1. Owner mengunggah dokumen di **Protection Studio**, mengatur kotak sensor, lalu memilih **Mode Controlled Link**.
2. Owner mengisi Penerima (`"HRD PT Nusantara"`), Tujuan (`"Rekrutmen"`), Kuota (`1`), Masa Berlaku (`24 jam`), dan PIN opsional (`4821`).
3. Backend menyimpan ciphertext terenkripsi AES-256-GCM ke vault, membuat distribusi berstatus `active`, dan mengembalikan URL `/s/:token`, `Tracking ID`, serta QR Code.
4. Bot preview WhatsApp atau user membuka URL `/s/:token` -> `/meta` merespons status aman tanpa mengurangi kuota.
5. Guest menekan **"Buka Dokumen"** dan memasukkan PIN:
   - Jika PIN salah -> kuota tidak berkurang, `failed_pin_attempts` bertambah, Owner menerima alert SSE real-time; salah 3x -> status menjadi `locked`.
   - Jika PIN benar -> transaksi atomic menaikkan `views_used` menjadi `1/1`, menerbitkan `view_ticket` sekali pakai, Owner menerima notifikasi SSE real-time, dan Guest melihat dokumen ber-watermark dinamis dengan timestamp akses.
6. Jika Owner merasa pengiriman selesai atau mencurigakan sebelum kuota habis, Owner menekan **Kill Switch (Revoke)** di Dashboard -> akses Guest berikutnya langsung ditolak (`blocked_revoked`)

### Flow C: Leak Tracer
1. Owner menemukan foto KTP-nya beredar di internet atau aplikasi pinjol.
2. Owner membuka halaman **Leak Tracer**, lalu memasukkan `Tracking ID` yang terbaca di watermark atau mengunggah file bocor untuk dicek hash `SHA-256`-nya.
3. Sistem menampilkan hasil penerima awal, tujuan, tanggal distribusi, dan seluruh riwayat akses tautan terkait.

### Flow D: Blind Security Admin
1. Admin login menggunakan akun ber-role `security_admin` dan diarahkan ke `/admin`.
2. Admin memantau metrik agregat CTE, daftar user, dan `security_audit_logs` (mis. lonjakan `auto_locked`).
3. Jika ada percobaan akses endpoint dokumen atau studio oleh Admin, middleware menolak dengan `403 Forbidden` dan menulis log pelanggaran di `security_audit_logs`.

---

## 6. Arsitektur Teknis, Skema Database & Kontrak API

### Diagram Arsitektur Sistem
```mermaid
flowchart LR
    subgraph Client["Frontend (React + TypeScript + Vite)"]
        LP["Landing Page (TrustDitto Style)"]
        ST["Protection Studio (Canvas Redaction + Preview)"]
        OW["Owner Dashboard + Leak Tracer + Live SSE"]
        GS["Guest Safe Viewer (/s/:token)"]
        AD["Blind Security Admin Console"]
    end

    subgraph API["Backend (Go 1.27 + chi/v5)"]
        MW["Middleware: Auth Cookie, CSRF, Rate Limit, RBAC"]
        IMG["Media Engine (Pure Go): EXIF Strip, Redaction, Watermark, PDF Merge"]
        CRY["Crypto Service: AES-256-GCM Envelope DEK + Argon2id"]
        SSE["SSE Event Broker (Go Channels + RWMutex)"]
        SVC["Domain Services: Auth, Document, Share, Export, Tracer, Admin"]
    end

    subgraph Storage["Persistence"]
        PG[("PostgreSQL 16 (Metadata, Logs, Hashes, Atomic Quota)")]
        VL[("Encrypted Vault Volume (/data/vault Ciphertext Only)")]
    end

    Client -->|REST JSON / Multipart| MW
    OW -.->|EventSource /api/v1/events/stream| SSE
    MW --> SVC
    SVC --> IMG
    SVC --> CRY
    SVC --> SSE
    SVC --> PG
    CRY --> VL
```

### Entity Relationship Diagram (PostgreSQL 16 - 3NF)
```mermaid
erDiagram
    users ||--o{ sessions : "memiliki"
    users ||--o{ documents : "memiliki"
    documents ||--o| document_vaults : "menyimpan_enkripsi"
    users ||--o{ distributions : "membuat"
    documents |o--o{ distributions : "dipakai_pada"
    distributions ||--o| share_links : "kontrol_tautan"
    distributions ||--o{ distribution_redactions : "area_sensor"
    distributions ||--o{ distribution_stripped_exifs : "exif_dihapus"
    distributions ||--o{ access_logs : "riwayat_akses"
    users |o--o{ security_audit_logs : "memicu"

    users {
        uuid id PK
        varchar email UK
        varchar full_name
        text password_hash "Argon2id"
        varchar role "owner | security_admin"
        boolean is_suspended
        timestamptz created_at
    }

    sessions {
        uuid id PK
        uuid user_id FK
        char token_hash UK
        varchar csrf_token
        varchar ip_masked
        text user_agent
        timestamptz expires_at
        timestamptz revoked_at
        timestamptz created_at
    }

    documents {
        uuid id PK
        uuid owner_id FK
        varchar title
        varchar doc_type "ektp_flat | ektp_selfie | general"
        varchar storage_mode "vault | zero_retention"
        varchar original_mime
        bigint original_size_bytes
        int width_px
        int height_px
        timestamptz created_at
        timestamptz deleted_at
    }

    document_vaults {
        uuid document_id PK_FK
        text encrypted_blob_path
        bytea wrapped_dek
        bytea dek_nonce
        bytea content_nonce
        timestamptz created_at
    }

    distributions {
        uuid id PK
        uuid owner_id FK
        uuid document_id FK "Nullable jika multi-file zero-retention"
        varchar mode "controlled_link | protected_export"
        varchar tracking_id UK
        varchar recipient_name
        varchar purpose
        varchar context_mode "formal | full_protection"
        varchar output_format "image_jpeg | pdf_single | pdf_merged | live_stream"
        char sha256_hash "Nullable jika live_stream"
        timestamptz created_at
    }

    share_links {
        uuid distribution_id PK_FK
        char share_token_hash UK
        bytea encrypted_share_token
        bytea token_nonce
        text pin_hash "Nullable jika tanpa PIN"
        int max_views
        int views_used
        int max_pin_attempts
        int failed_pin_attempts
        timestamptz expires_at
        timestamptz revoked_at "Nullable"
    }

    distribution_redactions {
        uuid id PK
        uuid distribution_id FK
        varchar field_label
        numeric norm_x
        numeric norm_y
        numeric norm_w
        numeric norm_h
    }

    distribution_stripped_exifs {
        uuid id PK
        uuid distribution_id FK
        varchar tag_category
    }

    access_logs {
        uuid id PK
        uuid distribution_id FK
        varchar event_type "created | unlocked | pin_failed | auto_locked | revoked | blocked"
        varchar device_label
        varchar ip_masked
        text user_agent
        timestamptz created_at
    }

    security_audit_logs {
        uuid id PK
        uuid actor_user_id FK "Nullable"
        varchar actor_role
        varchar action
        varchar target_type
        varchar target_id
        varchar severity "info | warning | critical | blocked"
        varchar summary_text
        varchar ip_masked
        timestamptz created_at
    }
```

### Ketentuan Normalisasi 3NF, Index & Query Kritis PostgreSQL
1. **Kepatuhan 3NF Murni:**
   - **1NF:** Tidak ada *repeating group* pada kolom tunggal; koordinat sensor dipecah atomik ke `distribution_redactions` dan kategori EXIF ke `distribution_stripped_exifs`.
   - **2NF & Subtype Decomposition:** Kolom kriptografi vault diisolasi ke `document_vaults` (1-ke-0..1 dengan `documents`) dan kontrol kuota/PIN tautan diisolasi ke `share_links` (1-ke-0..1 dengan `distributions`), sehingga bebas dari penumpukan kolom `NULL`.
   - **3NF:** Tidak ada atribut turunan `status` pada `share_links`; status tautan (`active`, `locked`, `revoked`, `expired`, `exhausted`) diturunkan langsung secara konsisten dari `revoked_at`, `failed_pin_attempts >= max_pin_attempts`, `expires_at < NOW()`, dan `views_used >= max_views`.
2. **Index Pencarian & Pagination:**
   - `idx_distributions_tracking_id` (UNIQUE) pada `distributions(tracking_id)`.
   - `idx_distributions_sha256_hash` pada `distributions(sha256_hash)` (`WHERE sha256_hash IS NOT NULL`).
   - `idx_distributions_owner_created` pada `distributions(owner_id, created_at DESC)`.
   - `idx_share_links_token_hash` (UNIQUE) pada `share_links(share_token_hash)`.
   - `idx_access_logs_dist_created` pada `access_logs(distribution_id, created_at DESC)`.
   - `idx_security_audit_created` pada `security_audit_logs(created_at DESC, severity)`.
3. **Transaksi Atomic:** `POST /api/v1/public/shares/:token/unlock` wajib membungkus pembacaan baris `share_links`, verifikasi PIN, increment `failed_pin_attempts` / `views_used`, dan pencatatan `access_logs` ke dalam satu transaksi `BEGIN ... SELECT ... FOR UPDATE ... COMMIT`.
4. **Query CTE Blind Admin:** Endpoint `/admin/stats` menghitung statistik harian 14 hari terakhir menggunakan `generate_series` dan `COUNT(*) FILTER (WHERE ...)` tanpa menyentuh tabel `document_vaults` maupun judul dokumen pengguna.

### Daftar Endpoint API (`/api/v1`) & Swagger (`/swagger/index.html`)

| Kelompok | Method | Endpoint | Akses | Deskripsi Ringkas |
|---|---|---|---|---|
| **Health** | `GET` | `/health` | Public | Cek status server & konektivitas PostgreSQL. |
| **Auth** | `POST` | `/auth/register` | Public | Daftar akun Owner baru + auto-login sesi (rate-limited). |
| **Auth** | `POST` | `/auth/login` | Public | Login Owner atau Security Admin; set cookie session & kembalikan CSRF token. |
| **Auth** | `POST` | `/auth/logout` | Auth | Cabut session aktif di DB & hapus cookie. |
| **Auth** | `GET` | `/auth/me` | Auth | Kembalikan profil user aktif, role, dan CSRF token. |
| **Studio** | `POST` | `/studio/inspect` | Owner | Validasi magic bytes & ekstrak daftar EXIF terdeteksi tanpa menyimpan file. |
| **Studio** | `POST` | `/studio/export` | Owner | Mode Protected Export (1 atau multi-file JPG/PDF merged, Zero-Retention di RAM, strip EXIF, redaction, watermark, catat Tracking ID + SHA-256). |
| **Studio** | `POST` | `/studio/controlled-link` | Owner | Mode Controlled Link (enkripsi AES-256-GCM ke `document_vaults`, buat `share_links`, kembalikan URL + Tracking ID + QR Base64). |
| **Dashboard** | `GET` | `/distributions` | Owner | Riwayat distribusi milik Owner (`mode`, `page`, `limit`, `include_summary`). |
| **Dashboard** | `GET` | `/distributions/:id` | Owner | Detail lengkap pengiriman, EXIF terhapus, `access_logs`, dan URL + QR aktif (1 request untuk semua pop-up Dashboard). |
| **Dashboard** | `POST` | `/distributions/:id/revoke` | Owner | Kill Switch instan + hapus ciphertext vault + trigger event SSE `revoked`. |
| **Tracer** | `POST` | `/leak-tracer/search` | Owner | Cari kebocoran via `tracking_id` atau upload file bocor (hitung SHA-256 di RAM). |
| **SSE** | `GET` | `/events/stream` | Owner | Stream `text/event-stream` real-time (buka tautan, salah PIN, auto-lock, revoke) + heartbeat. |
| **Guest** | `GET` | `/public/shares/:token/meta` | Public | Gerbang aman anti-bot (tidak mengurangi kuota), hanya info pengirim terbatas, status turunan, kuota, & `requires_pin`. |
| **Guest** | `POST` | `/public/shares/:token/unlock` | Public | Transaksi atomic verifikasi manusia + PIN, kurangi kuota/auto-lock, kirim SSE, terbitkan `view_ticket` 1x pakai (TTL 60 detik). |
| **Guest** | `GET` | `/public/shares/:token/view` | Public | Validasi `ticket`, dekripsi transient di RAM, bakar dynamic watermark, stream image (`Cache-Control: no-store`). |
| **Admin** | `GET` | `/admin/stats` | Admin | Statistik agregat 14 hari harian via CTE PostgreSQL tanpa menyentuh isi/judul dokumen. |
| **Admin** | `GET` | `/admin/users` | Admin | Daftar akun paginated (`search`, `status`, `page`, `limit`) & jumlah distribusi. |
| **Admin** | `PATCH` | `/admin/users/:id/status` | Admin | Tangguhkan / aktifkan akun (`is_suspended`) + cabut sesi aktif + catat audit log. |
| **Admin** | `GET` | `/admin/audit-logs` | Admin | Daftar `security_audit_logs` paginated (`severity`, `search`, `page`, `limit`) + ringkasan hitungan badge. |

### Pemilihan Library Resmi
- **Backend (Pure Go):** `github.com/go-chi/chi/v5`, `github.com/jackc/pgx/v5`, `github.com/golang-migrate/migrate/v4`, `golang.org/x/crypto` (argon2), `golang.org/x/image`, `github.com/fogleman/gg`, `github.com/go-pdf/fpdf`, `github.com/rwcarlsen/goexif`, `github.com/skip2/go-qrcode`, `github.com/google/uuid`.
- **Frontend:** `react`, `react-dom`, `react-router-dom`, `typescript`, `tailwindcss`, `framer-motion`, `lucide-react` (dipakai selektif sesuai aturan desain pada `DESIGN.MD`).

---

## 7. Arsitektur Keamanan & Threat Model

1. **Enkripsi at Rest & Transient RAM Processing:** Dokumen pada Mode Controlled Link dienkripsi menggunakan AES-256-GCM dengan DEK unik per dokumen. Plaintext hanya berada sementara di RAM saat merender dynamic watermark dan tidak pernah ditulis ke disk.
2. **Zero-Retention by Default pada Export:** Dokumen yang diekspor untuk Google Form langsung dibuang dari memori setelah byte dikirim ke response HTTP.
3. **Blind Admin Privacy Boundary:** Role `security_admin` dipisahkan pada layer middleware RBAC dan tidak memiliki endpoint maupun query SQL yang mengakses `wrapped_dek` atau `encrypted_blob_path`.
4. **Session & CSRF Protection:** Cookie `HttpOnly; SameSite=Lax` dipasangkan dengan `X-CSRF-Token` untuk mencegah pencurian token lewat XSS maupun serangan CSRF.
5. **Keterbatasan Realistis (Transparansi untuk Juri):** Untuk Mode Controlled Link di browser, TandaJaga tidak mengklaim mampu mencegah secara teknis 100% tindakan memfoto layar dengan kamera HP lain atau melakukan tangkapan layar tingkat OS. Sebagai gantinya, TandaJaga menerapkan **Forensic Deterrence & Accountability**: setiap tampilan menyertakan watermark identitas penerima, tujuan, timestamp akses, dan `Tracking ID` permanen agar kebocoran tetap dapat ditelusuri ke pihak penerima yang bertanggung jawab.

---

## 8. Non-Functional Requirements & Kriteria Penerimaan

### Target Performa & Operasional
- Proses olah gambar tunggal (EXIF strip + resize + redaction + watermark) selesai di bawah **500 ms** pada ukuran unggah standar ponsel (2 sampai 5 MB).
- Pengiriman notifikasi SSE dari event `unlock` ke browser Owner tiba di bawah **500 ms** pada jaringan lokal/demo.
- Cold-start `docker compose up --build` hingga seluruh service healthy dan siap login membutuhkan waktu maksimal **2 menit**.

### Kriteria Penerimaan & Automated Tests
- **Backend (`go test -v -race ./...`):**
  1. Uji kriptografi AES-256-GCM envelope (enkripsi-dekripsi berhasil; DEK/KEK salah ditolak).
  2. Uji Media Engine: JPEG uji yang membawa data EXIF GPS terdeteksi saat `/inspect` dan bersih 100% dari tag EXIF setelah diproses; piksel pada area kotak redaction berubah permanen; penggabungan multi-gambar menghasilkan header PDF `%PDF-` yang valid.
  3. Uji konkurensi kuota: 10 goroutine memanggil `unlock` serentak pada tautan berkuota `max_views = 1` -> tepat 1 permintaan sukses dan 9 permintaan ditolak dengan `blocked_exhausted`.
  4. Uji auto-lock PIN: 3 kali salah PIN otomatis mengubah status ke `locked`; percobaan ke-4 dengan PIN benar tetap ditolak.
  5. Uji isolasi Blind Admin: request dari akun `security_admin` ke endpoint Owner (`/documents`, `/studio/export`, `/distributions`) mengembalikan `403 Forbidden` dan menulis record ke `security_audit_logs`.
- **Frontend:** `npx tsc --noEmit`, `npm run lint`, dan `npm run build` selesai tanpa error.

---

## 9. Jadwal Pelaksanaan (9 Desember – 30 Desember 2026) & Backlog Fase 2

| Periode | Target Pengerjaan |
|---|---|
| **9 – 11 Des (Hari 1–3)** | Setup struktur monorepo, `docker-compose.yml`, `Makefile`, migrasi SQL 6 tabel, seeder akun demo, koneksi `pgxpool`, dan kerangka server `chi`. |
| **12 – 14 Des (Hari 4–6)** | Modul Auth/Session (`argon2id`, cookie, CSRF, rate limit, RBAC), Crypto Envelope AES-256-GCM, serta Media Engine Pure Go + unit tests (`go test -race`). |
| **15 – 18 Des (Hari 7–10)** | Seluruh endpoint API Dual-Mode, transaksi atomic kuota/auto-lock, Anti-Bot `view_ticket`, **SSE EventBroker**, Leak Tracer API, dan Blind Admin CTE Analytics + integration tests. |
| **19 – 22 Des (Hari 11–14)** | Setup Frontend React + TypeScript + Tailwind + Design Tokens (`DESIGN.MD`); implementasi Landing Page (fluid animation + interactive slider), Auth Page, dan Protection Studio (Canvas Redaction + Dummy e-KTP). |
| **23 – 26 Des (Hari 15–18)** | Implementasi Owner Dashboard (Live SSE Feed + Kill Switch + QR Modal), Guest Safe Viewer (`/s/:token`), Leak Tracer Page, dan Blind Security Admin Console. |
| **27 – 28 Des (Hari 19–20)** | Uji end-to-end desktop & mobile, audit kontras & aksesibilitas, cold-start test Docker Compose, pembersihan kode (`gofmt`, lint), dan penulisan `README.md`. |
| **29 – 30 Des (Hari 21)** | Code freeze (29 Des), perekaman Video Demo (skenario HP ke Laptop dengan SSE live alert), finalisasi Pitch Deck (dengan link GitHub), dan pengumpulan sebelum batas 30 Desember 2026. |

### Backlog Fase 2 (Amunisi Semifinal / Final)
1. **Perceptual Hash (`dHash`) di Leak Tracer:** Pelacakan kemiripan visual di Go tanpa ML untuk mendeteksi gambar KTP bocor yang sudah dikompres WhatsApp atau di-resize.
2. **Forensic Incident Report (PDF):** Ekspor dokumen kronologi bukti sebaran siap lampir untuk pelaporan penyalahgunaan identitas ke OJK atau Komdigi.
3. **Auto-Purge Background Worker:** Goroutine terjadwal di backend untuk menghapus otomatis ciphertext vault dan memusnahkan metadata kunci dokumen yang sudah kedaluwarsa.
4. **Mobile Camera Framing Guide:** Pemotretan langsung dari kamera ponsel dengan bingkai proporsi resmi e-KTP.

---

## 10. Keputusan Terbuka Sebelum Coding

Lokasi root proyek sudah ditetapkan di subfolder `tandajaga/`. Sebelum masuk ke tahap pembuatan kerangka kode, 3 poin berikut perlu dikonfirmasi:
1. **Aset Visual Awal:** App Icon dan Maskot **"Jaga"** sudah disepakati di `DESIGN.MD`. Yang masih menunggu konfirmasi adalah penggunaan **Sample Dummy e-KTP fiktif** untuk kebutuhan demo dan uji juri.
2. **Cakupan Tema UI:** Memfokuskan implementasi Fase 1 pada Light Mode yang tajam dan konsisten sesuai kiblat TrustDitto, atau menambahkan Dark Mode toggle yang diverifikasi penuh pada kedua mode.
3. **Penyimpanan Ciphertext:** Penggunaan volume lokal Docker (`/data/vault`) untuk menyimpan ciphertext Controlled Link agar sistem berjalan mandiri tanpa ketergantungan layanan cloud saat presentasi.
