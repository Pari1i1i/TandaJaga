# Design System & UI Direction: TandaJaga

**Versi:** 1.0  
**Kiblat Inspirasi:** TrustDitto (tampilan terang, editorial, bersih, tipografi serif + sans, ilustrasi geometris datar, animasi fluid di landing page)  
**Catatan Orisinalitas:** TrustDitto dijadikan referensi bahasa visual, bukan untuk dikloning. Seluruh struktur halaman, komponen Studio, dan motif visual dibangun khusus untuk konteks perlindungan e-KTP dan dokumen identitas di Indonesia.  

---

## 1. Identitas Visual, Kepribadian & Motif Utama

- **Kepribadian Brand:** Tenang, terpercaya, tegas tanpa menakut-nakuti. Berbeda dari aplikasi keamanan siber klise yang memakai layar hitam dan teks neon, **TandaJaga** memilih latar kertas hangat dan tipografi editorial agar pengguna umum (pencari kos, pelamar kerja, pendaftar beasiswa) langsung merasa aman dan mudah memahami cara melindungi dokumennya.
- **Identity Motif ("Layered Document Seal"):**
  1. Rasio kartu identitas standar ISO 7810 (`85.6 : 53.98`, mendekati `1.586 : 1`) dipakai konsisten pada simulator landing page, kanvas studio, dan kartu pratinjau.
  2. Sudut penanda kalibrasi (*corner crop ticks*) serta cap diagonal tipis bernomor `Tracking ID` menjadi ciri visual khas TandaJaga di seluruh halaman.
  3. Garis pemisah tipis (`1px solid #E4E0D4`) menggantikan penggunaan bayangan tebal agar antarmuka terasa seperti dokumen resmi yang rapi.

---

## 2. Design Dials & Liveliness Specification

Sesuai karakter dua area utama aplikasi:

- **Landing Page (`/`)**  
  `Dial: ENERGY 2 / RHYTHM 3 / MOTION 2`  
  *Alasan:* Pengunjung pertama perlu langsung menangkap masalah dan solusi Dual-Mode lewat komposisi antar bagian yang bervariasi (`RHYTHM 3`), satu titik fokus jelas per layar, serta transisi *fluid* dan simulator interaktif (`MOTION 2`) tanpa terasa berlebihan.

- **App Workspace (`/studio`, `/dashboard`, `/tracer`, `/s/:token`, `/admin`)**  
  `Dial: ENERGY 1 / RHYTHM 2 / MOTION 1`  
  *Alasan:* Saat bekerja menyensor KTP, mengelola Kill Switch, atau memeriksa log keamanan, antarmuka harus tenang, cepat dipindai, dan bebas distraksi gerak.

### Aturan Komposisi & Whitespace
- **Satu Fokus per Layar:** Setiap layar memiliki tepat satu area utama (mis. Interactive Slider pada Hero Landing, Kanvas Redaction pada Studio, Tabel + Live SSE Feed pada Dashboard).
- **Whitespace Struktural:** Jarak antar section Landing Page minimum `96px` (`py-24` desktop) dan `64px` (`py-16` mobile) untuk memberi ruang bernapas antar konsep, bukan sekadar ruang kosong sisa.

---

## 3. Sistem Warna (WCAG AA+, Terkendali)

Seluruh pasangan teks dan latar wajib memenuhi rasio kontras minimum **4.5:1** untuk teks normal dan **3:1** untuk teks besar (18px+ atau 14px bold).

### A. Permukaan & Teks Netral
| Token CSS | Nilai Hex | Penggunaan | Alasan Satu Baris |
|---|---|---|---|
| `--bg-paper` | `#FDFCF8` | Latar utama halaman | Memberi nuansa kertas hangat yang lebih nyaman dibaca daripada putih silau murni. |
| `--bg-surface` | `#FFFFFF` | Panel Studio, kartu tabel, modal | Membedakan area kerja interaktif dari latar halaman secara bersih. |
| `--bg-muted` | `#F4F1E8` | Latar sekunder, header tabel, slot dummy | Memisahkan zona kontrol dan metadata tanpa menambah border berat. |
| `--border-hairline` | `#E4E0D4` | Garis tepi panel, pemisah baris, input default | Menjaga struktur editorial yang tajam tanpa mengandalkan drop-shadow. |
| `--ink-primary` | `#13233A` | Teks utama, judul, border fokus gelap | Navy pekat menjaga kontras > 12:1 di atas kertas hangat sekaligus memberi otoritas. |
| `--ink-secondary` | `#475569` | Paragraf penjelas, label kolom | Abu-slate terbaca jelas (> 7:1) untuk membedakan isi dari judul utama. |
| `--ink-muted` | `#526072` | Caption, timestamp, petunjuk input | Tetap memenuhi batas >= 4.5:1 di atas `#FDFCF8` dan `#FFFFFF` (dilarang teks abu pucat). |

### B. Warna Brand & Aksen Semantik
Tidak lebih dari 1 aksen dominan dipakai pada satu elemen; warna semantik hanya dipakai sesuai fungsinya.

| Token CSS | Nilai Hex | Tint / Hover | Penggunaan Khusus | Alasan Satu Baris |
|---|---|---|---|---|
| `--brand-navy` | `#13233A` | Hover `#1E3454` | Navbar, struktur primer, tombol aksi gelap | Menjadi jangkar visual yang tenang dan konsisten dengan teks utama. |
| `--accent-yellow` | `#F5C438` | Hover `#E5B324` | CTA utama ("Buka Protection Studio"), sorotan editorial, highlight key | Warna kuning hangat memandu mata ke aksi primer dengan kontras teks `#13233A` > 9:1. |
| `--sem-blue` | `#2563EB` | Tint `#EFF6FF` | Mode Controlled Link, tautan navigasi aktif, focus ring | Membedakan jalur berbagi tautan hidup dari jalur ekspor file statis. |
| `--sem-green` | `#15803D` | Tint `#ECFDF3` | Status Aman, Zero-Retention aktif, EXIF bersih, koneksi SSE terhubung | Memberi konfirmasi visual jelas bahwa risiko metadata dan penyimpanan telah dibersihkan. |
| `--sem-purple` | `#6D28D9` | Tint `#F5F3FF` | Penanda Mode Blind Admin, badge `Tracking ID` forensik | Memisahkan peran audit privasi dan pelacakan dari alur dokumen reguler. |
| `--sem-red` | `#DC2626` | Tint `#FEF2F2` | Tombol Kill Switch (Revoke), status `locked` (salah PIN), error state | Menandai tindakan destruktif dan peringatan keamanan agar tidak tertekan tanpa sengaja. |

### Kebijakan Tema (Light vs Dark Mode)
Sesuai kiblat TrustDitto, identitas utama TandaJaga adalah **Light Mode**. Pada Fase 1 disarankan berfokus penuh pada satu tema Light Mode yang sempurna dan lolos audit kontras di seluruh layar (tidak memasang toggle tema palsu). Apabila pemilik proyek memutuskan menambahkan Dark Mode toggle, kedua tema wajib dibangun penuh dan diverifikasi kontrasnya pada setiap komponen.

---

## 4. Sistem Tipografi

| Peran | Font Family | Fallback | Alasan Karakter Brand |
|---|---|---|---|
| **Display / Editorial Heading** | `Hedvig Letters Serif` | `Georgia, serif` | Memberi karakter manusiawi dan bobot editorial tepercaya, menjauhkan produk dari kesan alat teknis kaku. |
| **UI / Body / Forms / Tables** | `Inter` | `system-ui, -apple-system, sans-serif` | Menjamin keterbacaan angka, label formulir, dan tabel log pada layar ponsel maupun desktop. |
| **Forensic Data (Terbatas)** | `JetBrains Mono` | `ui-monospace, monospace` | Hanya dipakai untuk `Tracking ID`, hash `SHA-256`, dan masker IP agar setiap karakter mudah diperiksa tanpa salah baca (`0` vs `O`). Dilarang dipakai untuk judul halaman. |

### Skala Tipografi
| Level | Desktop | Mobile | Weight | Line Height | Tracking |
|---|---|---|---|---|---|
| **Hero H1 (`Hedvig Letters Serif`)** | `48px` (`3rem`) | `32px` (`2rem`) | `400` | `1.12` | `-0.02em` |
| **Section H2 (`Hedvig Letters Serif`)** | `34px` (`2.125rem`) | `26px` (`1.625rem`) | `400` | `1.18` | `-0.015em` |
| **Page Title Workspace (`Hedvig Letters Serif`)** | `28px` (`1.75rem`) | `22px` (`1.375rem`) | `400` | `1.22` | `-0.01em` |
| **Card / Panel H3 (`Inter`)** | `18px` (`1.125rem`) | `17px` (`1.0625rem`) | `600` | `1.35` | `-0.01em` |
| **Body Default (`Inter`)** | `16px` (`1rem`) | `15px` (`0.9375rem`) | `400` | `1.6` | `0` |
| **UI Label / Table (`Inter`)** | `14px` (`0.875rem`) | `14px` (`0.875rem`) | `500` | `1.45` | `0` |
| **Caption / Helper (`Inter`)** | `13px` (`0.8125rem`) | `13px` (`0.8125rem`) | `400` | `1.4` | `0` |
| **Forensic Code (`JetBrains Mono`)** | `13px` (`0.8125rem`) | `12px` (`0.75rem`) | `500` | `1.4` | `0.02em` |

---

## 5. Layout, Radius, Elevation & Struktur Halaman

### Container & Grid
- **Landing Page:** `max-width: 1152px` (`max-w-6xl`), padding horizontal `24px` desktop / `16px` mobile.
- **Workspace (Studio, Dashboard, Tracer, Admin):** `max-width: 1280px` (`max-w-7xl`), padding horizontal `24px` desktop / `16px` mobile.
- **Variasi Ritme Landing Page (Wajib untuk `RHYTHM 3`):** Dilarang menggunakan pola berulang "judul tengah + 3 kartu identik" di setiap bagian, dilarang membuat bento-grid generik, dan dilarang memasang bar logo perusahaan palsu. Setiap section pada Landing Page harus berganti komposisi:
  - *Section 1 (Hero):* Split asimetris 55/45 (kiri narasi editorial + CTA utama; kanan **Interactive Before/After KTP Protection Slider**).
  - *Section 2 (Masalah & 2 Jalur Solusi):* Komposisi tab interaktif atau dua kolom kontras (jalur WhatsApp via Controlled Link vs jalur Google Form via Protected Export) dengan diagram alur visual datar.
  - *Section 3 (Anatomi Proteksi Piksel):* Tata letak editorial sticky di kiri dan demonstrasi 3 mekanisme proteksi (EXIF Strip, Selective Redaction, Context-Aware Safe Zone) di kanan.
  - *Section 4 (Privasi & Blind Admin):* Blok dua lajur berlatar `--bg-muted` yang menjelaskan batas akses Owner, Guest, dan Blind Admin secara jujur.
  - *Section 5 (Final CTA & Footer):* Ajakan fokus membuka Protection Studio + footer ringkas 2 grup tautan nyata (bukan template footer 4 kolom).

### Hierarki Radius & Elevation
- **Radius:**
  - Panel utama & kartu simulator: `16px`
  - Tombol, input, select, dan preview kotak KTP: `10px`
  - Badge status fungsional (`active`, `locked`, `revoked`, `zero_retention`): `6px` (tidak semua komponen berbentuk pill).
- **Elevation (Tanpa Glow Berlebihan):**
  - Default seluruh kartu dan panel: datar (`box-shadow: none`) dengan `1px solid #E4E0D4`.
  - Shadow terukur (`0 12px 32px -8px rgba(19, 35, 58, 0.08)`) hanya dipakai pada kartu simulator Hero, modal QR/detail, popover dropdown, dan notifikasi toast SSE agar hierarki fokus jelas.
  - Efek glassmorphism (`backdrop-filter`) dibatasi maksimal pada sticky navbar atas (`rgba(253, 252, 248, 0.9)` + `blur(8px)`); dilarang dipasang di kartu, modal, dan sidebar.

---

## 6. Motion & Fluid Animation Choreography

- **Kurva Easing Standar:** `cubic-bezier(0.22, 1, 0.36, 1)` untuk transisi halus ala TrustDitto.
- **Aturan Motion di Landing Page (`MOTION 2`):**
  1. Hero masuk dalam 1 rangkaian terkoordinasi (durasi `450ms`), tanpa efek memantul (*bounce*) atau melayang terus-menerus (*infinite floating*).
  2. Interactive Before/After Slider merespons drag mouse, sentuhan jari di HP, dan tombol panah keyboard secara mulus.
  3. Perpindahan tab Dual-Mode menggunakan animasi *shared layout indicator* (`layoutId`) dari Framer Motion.
- **Aturan Motion di Workspace (`MOTION 1`):**
  1. Animasi dibatasi pada transisi masuk/keluar toast **Live SSE Feed** (`200ms`), perubahan status badge saat **Kill Switch** ditekan, dan umpan balik interaksi kanvas redaction.
  2. Tidak ada animasi scroll-reveal yang menunda pengguna saat bekerja di Dashboard atau Studio.
- **Aksesibilitas Gerak:** Wajib menghormati `@media (prefers-reduced-motion: reduce)` dengan mematikan transisi pergeseran dan menggantinya menjadi perubahan opasitas instan atau non-animasi.

---

## 7. Aset Visual: Logo, Ilustrasi & Ikon

### A. App Icon & Maskot "Jaga" (Disetujui)
- **Nama Maskot:** **Jaga** (diambil dari kata kedua TandaJaga, tegas dan akrab untuk storytelling di Pitch Deck serta pesan antarmuka).
- **Wujud Dasar & Gaya Visual:** Karakter **Stempel / Segel Geometris** murni tanpa tangan atau kaki (*flat geometric* ala TrustDitto). Terdiri dari gagang bulat kuning (`#F5C438`), badan stempel navy (`#13233A`), dan alas cap tipis, sehingga langsung terasosiasi dengan cap watermark dan segel privasi.
- **Hubungan App Icon & Maskot (Satu Keluarga Bentuk):**
  - **App Icon & Favicon (`16px` hingga `64px`):** Menggunakan siluet simpel stempel tanpa detail wajah (gagang bulat kuning `#F5C438`, badan navy `#13233A`, alas cap terang) agar tetap tajam di ukuran tab browser/navbar dan dipasangkan dengan wordmark `TandaJaga` (`Hedvig Letters Serif`).
  - **Maskot "Jaga" (Ilustrasi & State Halaman):** Menggunakan siluet stempel yang sama ditambah sepasang mata geometris ekspresif (lingkaran putih dengan pupil navy `#13233A`) yang bereaksi melalui arah tatapan, bentuk mata, kemiringan badan, dan gerak mengecap.
- **5 Ekspresi Kontekstual Jaga (Inline React SVG + Framer Motion, patuh `prefers-reduced-motion`):**
  1. `idle` (**Siaga**): Mata jeli terbuka dan badan sedikit miring siap mengecap (dipakai di Landing Page dan Empty State).
  2. `stamping` (**Mengecap / Loading**): Animasi mengecap singkat saat backend memproses strip EXIF, sensor piksel, dan watermark di Protection Studio.
  3. `safe` (**Tersenyum Aman**): Mata melengkung tenang dengan alas cap aksen hijau `#15803D` (saat Protected Export selesai atau mode Zero-Retention aktif).
  4. `locked` (**Tegas / Terkunci**): Mata menyipit tegas atau bertanda silang dengan alas cap aksen merah `#DC2626` (pada layar Guest Viewer berstatus `locked`, `revoked`, `expired`, `exhausted`, atau error state).
  5. `blind_admin` (**Blind Admin**): Jaga mengenakan penutup mata geometris ungu `#6D28D9` di konsol `/admin` untuk menegaskan secara visual bahwa Security Admin tidak dapat melihat isi dokumen pengguna.

### B. Ilustrasi & Sample Dummy e-KTP
- **Ilustrasi Landing Page:** Menggunakan **custom flat geometric SVG** yang menggambarkan langsung mekanisme produk:
  1. Kartu e-KTP abstrak dengan lapisan strip EXIF yang terkelupas.
  2. Tautan bersegel dengan indikator kuota (`1/1`) dan ikon gembok PIN.
  3. Pembatas dua ruang antara vault terenkripsi dan konsol Blind Admin.
  - *Larangan:* Tidak memakai ilustrasi generik pihak ketiga (Undraw, Storyset, atau 3D blob) yang tidak terhubung dengan produk.
- **Sample Dummy e-KTP:** Gambar e-KTP fiktif berformat JPEG (nama fiktif, NIK dummy berpola non-valid, foto siluet/geometris non-wajah asli) yang disiapkan khusus untuk tombol **"Pakai Dummy e-KTP"** di Studio dan Hero Simulator.

### C. Ikonografi
- Memakai ikon fungsional yang relevan langsung dengan aksi (`ShieldCheck`, `Link2`, `FileOutput`, `EyeOff`, `QrCode`, `Activity`, `Search`, `Ban` / Kill Switch).
- Dilarang memakai ikon klise AI (`Sparkles`, `Wand`, `Bot`, `Atom`) maupun panah dekoratif (`->`) di setiap tombol.
- Ikon dekoratif di dalam tombol berlabel teks wajib memiliki `aria-hidden="true"`; tombol ikon saja wajib memiliki `aria-label` jelas.

---

## 8. Blueprint Layar per Layar & 3 State Wajib

Setiap halaman yang menampilkan atau memproses data wajib mengimplementasikan **Loading State**, **Empty State**, dan **Error State** yang jelas.

### 1. Landing Page (`/`)
- **Focal Point:** Hero editorial + **Interactive Before/After Protection Slider** di sisi kanan/bawah (pengguna bisa menggeser untuk melihat perubahan e-KTP dummy mentah menjadi e-KTP dengan sensor tanda tangan, EXIF bersih, dan watermark TandaJaga).
- **Navigasi Nyata:** Logo -> `/`, Fitur -> `/#dual-mode`, Privasi -> `/#arsitektur-privasi`, Buka Studio -> `/studio` (atau `/login`), Daftar/Masuk -> `/login`. Nol tautan kosong.
- **CTA Spesifik:** `"Lindungi Dokumen Sekarang"` (kuning `#F5C438`), `"Lihat Cara Kerja Dual-Mode"` (scroll ke `#dual-mode`).

### 2. Auth Page (`/login`, `/register`)
- **Focal Point:** Formulir terpusat berbingkai bersih dengan label terlihat jelas pada setiap input (`Email`, `Kata Sandi`, `Nama Lengkap`).
- **Kemudahan Uji Juri:** Panel khusus **"Akses Cepat Akun Demo"** berisi 2 tombol eksplisit (*"Isi Akun Demo Owner"* dan *"Isi Akun Demo Blind Admin"*) dengan keterangan peran masing-masing.
- **States:** Loading spinner pada tombol submit, Error inline di bawah input atau banner atas yang mudah dibaca, validasi form sebelum submit.

### 3. Protection Studio (`/studio`)
- **Layout:** 2 kolom di desktop (`60%` Kanvas & Upload di kiri, `40%` Panel Konfigurasi di kanan); bertumpuk vertikal rapi di ponsel (`< 768px`) dengan tombol aksi tetap mudah dijangkau.
- **Komponen Kiri:** Dropzone upload JPEG/PNG + tombol **"Pakai Dummy e-KTP"**, panel **EXIF Terdeteksi** (menampilkan kamera/GPS yang akan dihapus), dan **Kanvas Interactive Redaction** (tambah kotak manual via drag/touch, hapus kotak, pilih gaya `Solid` / `Pixelate`, serta tombol preset 1-klik `Sensor Tanda Tangan` dan `Sensor Alamat`).
- **Komponen Kanan:** Switch besar **Mode Protected Export** vs **Mode Controlled Link**, pilihan Tipe Dokumen (`e-KTP Datar`, `Selfie Pegang KTP`, `Dokumen Umum`), pilihan Mode Watermark (`Ramah OCR` vs `Anti-Pinjol`), input `Penerima` & `Tujuan`, serta konfigurasi spesifik mode (format `JPG/PDF` + multi-dokumen + `Zero-Retention` untuk Export; `Max Views`, `Masa Berlaku`, `PIN Opsional` untuk Controlled Link).
- **States:**
  - *Empty:* Area dropzone dengan panduan format (JPEG/PNG maks 10MB) + tombol `Pakai Dummy e-KTP`.
  - *Loading:* Indikator proses inspeksi EXIF / pemrosesan gambar di server dengan tombol nonaktif aman.
  - *Error:* Pesan jelas bila file bukan JPEG/PNG valid (magic bytes ditolak) atau ukuran melebihi 10 MB.

### 4. Owner Dashboard & Live SSE Feed (`/dashboard`)
- **Focal Point:** Kartu status ringkas + panel **Live Activity Feed (SSE)** di atas/samping tabel riwayat distribusi.
- **Live SSE Indicator:** Pill status fungsional bertitik hijau (`Live Terhubung`) atau kuning (`Menyambung ulang...`). Saat Guest membuka link atau salah memasukkan PIN, baris baru langsung masuk ke bagian atas feed disertai toast notifikasi yang dapat ditutup dengan `Escape` atau tombol tutup.
- **Tabel / Kartu Riwayat:** Di desktop berupa tabel bersih (`Tracking ID`, `Penerima & Tujuan`, `Mode`, `Kuota / Format`, `Status`, `Aksi`); di mobile otomatis berubah menjadi daftar kartu bertumpuk agar nol horizontal overflow.
- **Aksi Langsung:** Tombol **Revoke (Kill Switch)** berkonfirmasi cepat, tombol **QR & Link**, dan drawer **Detail Log Akses**.
- **States:**
  - *Empty:* Ajakan jelas *"Belum ada dokumen yang dibagikan"* beserta tombol langsung ke `/studio`.
  - *Loading:* Skeleton baris terstruktur berdimensi tetap (tanpa layout shift).
  - *Error:* Banner gagal memuat riwayat dengan tombol *"Muat Ulang"*.

### 5. Leak Tracer (`/tracer`)
- **Focal Point:** Kotak pencarian 2 tab atau 2 jalur sejajar: cari lewat **Tracking ID** (mis. `TJ-8K2M-9P1Q`) atau **Unggah File Bocor** untuk pencocokan hash `SHA-256`.
- **Hasil Pelacakan:** Kartu bukti berisi nama penerima, tujuan pengiriman, mode yang dipakai, waktu pembuatan, dan linimasa `access_logs`.
- **States:** Empty awal berisi petunjuk kapan memakai Tracking ID (foto hasil screenshot/WA) vs Upload File (file asli GForm); Loading saat menghitung hash; Empty-result yang jujur bila tidak ditemukan kecocokan pada akun Owner.

### 6. Guest Safe Viewer (`/s/:token`)
- **Focal Point:** Satu kartu terpusat tanpa navbar kompleks (menghindari distraksi, fokus di ponsel maupun laptop).
- **Alur Tampilan:**
  1. *Gerbang Anti-Bot:* Menampilkan nama pengirim (terbatas), status tautan, sisa kuota, dan tombol utama **"Buka Dokumen"** (+ input PIN jika wajib). Mengakses halaman ini belum mengurangi kuota.
  2. *Tampilan Dokumen:* Menampilkan gambar hasil render dynamic watermark dengan `onContextMenu` dicegah secukupnya dan `draggable={false}` serta banner info `Tracking ID` dan sisa kuota saat ini.
- **States:** Tampilan khusus yang jelas dan ramah untuk status `locked` (terkunci setelah 3x salah PIN), `revoked` (akses dicabut pemilik), `expired` (kedaluwarsa), dan `exhausted` (kuota habis).

### 7. Blind Security Admin Console (`/admin`)
- **Focal Point:** Banner informasi permanen di bagian atas (*"Mode Blind Admin Aktif: Konsol ini hanya mengakses agregat statistik, manajemen akun, dan log keamanan. Isi serta kunci dekripsi dokumen pengguna diblokir oleh sistem."*) diikuti metrik agregat CTE PostgreSQL.
- **Konten:** Grafik batang ringkas tren proteksi 14 hari + rasio `Zero-Retention` vs `Vault`, tabel manajemen akun (`Suspend` / `Aktifkan`), dan tabel `security_audit_logs` dengan filter tingkat keparahan (`info`, `warning`, `critical`).
- **States:** Empty, Loading, dan Error konsisten untuk setiap tabel dan grafik.

---

## 9. Panduan Copywriting, Aksesibilitas & Anti-Slop Quality Gate

### Aturan Bahasa & Copywriting
- Bahasa Indonesia yang lugas, manusiawi, dan mudah dipahami non-teknis.
- **DILARANG keras** menggunakan karakter *em dash* (`—`) di mana pun pada UI, label, tooltip, atau copywriting. Gunakan koma (`,`), titik (`.`), titik dua (`:`), atau tanda kurung `()`.
- **DILARANG keras** menggunakan buzzword AI (*"Revolusioner"*, *"Next-Gen"*, *"Seamless"*, *"AI Powered"*, *"Canggih Tanpa Batas"*).
- **DILARANG keras** menampilkan angka/statistik palsu (mis. *"10.000+ KTP terlindungi"*, *"99.9% Aman"*) atau testimoni fiktif. TandaJaga hanya menampilkan angka nyata dari database saat aplikasi berjalan.
- **DILARANG keras** menggunakan CTA generik (*"Mulai Sekarang"*, *"Pelajari Lebih Lanjut"*). Gunakan CTA spesifik:
  - *"Buka Protection Studio"*
  - *"Buat Tautan Terkendali"*
  - *"Ekspor File Bersih (Zero-Retention)"*
  - *"Cabut Akses Sekarang"*
  - *"Lacak Sumber Kebocoran"*

### Checklist Wajib Sebelum Rilis (Aksesibilitas & Kualitas)
1. **Responsif Mobile & Tap Target:** Seluruh tombol, input, tab, dan tombol aksi tabel memiliki tinggi/area sentuh minimal `44px x 44px` (`min-h-[44px]`) dan nol horizontal overflow pada lebar `360px`.
2. **Keyboard & Focus:** Seluruh kontrol dapat dijangkau dengan `Tab` / `Shift+Tab`, diaktifkan dengan `Enter` / `Space`, modal/drawer dapat ditutup dengan `Escape`, dan seluruh elemen terfokus menampilkan focus ring jelas (`focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2563EB]`).
3. **Semantik HTML:** Aksi menggunakan `<button>`, navigasi menggunakan `<a href>` / `<Link>`, tidak ada `div` atau `span` yang diberi `onClick` menggantikan tombol; semua elemen interaktif aktif memiliki `cursor: pointer`, kontrol disabled memiliki `cursor: not-allowed`.
4. **Label & Media:** Setiap `<input>` / `<select>` memiliki `<label>` yang terlihat; setiap `<img>` memiliki atribut `alt` serta dimensi/aspect-ratio eksplisit untuk mencegah *Cumulative Layout Shift* (CLS).
5. **Validasi End-to-End:** Sebelum mengklaim selesai, seluruh rute dan tombol interaktif wajib dijalankan dan diverifikasi di browser serta dicek bebas error console.
