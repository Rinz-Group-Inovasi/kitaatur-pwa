# Catatan Pembaruan - KitaAtur

Halaman ini berisi catatan pembaruan dan peningkatan fitur yang hadir di aplikasi KitaAtur.

---

## [v3.0.0] - 12 Desember 2026

### Fitur Baru
- **Skema Freemium & Pay-As-You-Go Add-ons**:
  - Semua fitur inti organisasi (Presensi QR/GPS/NFC, Keuangan & Iuran Kas, Inventaris Barang, Laporan Kegiatan, dan Arsip Surat) kini **gratis Rp 0 selamanya**.
  - Kuota dasar per workspace: maksimal **30 Member** (daftar siswa/tamu QR tidak dihitung), **50 MB Penyimpanan** (media CDN + data catatan), dan **3 Fam Link** (organisasi cabang berbagi penyimpanan dengan induk). Maksimal **2 workspace gratis** per akun sebagai Ketua/Pembuat.
  - Ekspansi kapasitas via KitaPay QRIS: **Ekstra Member** (Rp 20.000 / +10 slot permanen), **Ekstra Penyimpanan** (Rp 20.000 / +250 MB permanen), **Ekstra Fam Link** (Rp 20.000 / +3 cabang permanen), dan **In-Bio Link Khusus** (Rp 10.000 / bulan + 7 hari masa tenggang).
- **Bayar Kas In-App via QRIS KitaPay & Tarik Dana Bendahara**:
  - Anggota bisa membayar tagihan kas langsung dari aplikasi menggunakan QRIS KitaPay (100% nominal kas masuk utuh dan otomatis tercatat ke buku kas).
  - **Aktivasi & Log Persetujuan Bendahara**: Fitur Bayar Kas QRIS diaktifkan/dinonaktifkan oleh Bendahara melalui halaman penuh Syarat & Ketentuan beserta catatan log persetujuan digital.
  - **Pemisahan Sumber Dana (QRIS vs Catat Manual)**: Ringkasan keuangan, riwayat kas, dan filter sumber dana memisahkan transaksi terverifikasi QRIS KitaPay dari pencatatan manual Bendahara (transaksi QRIS tidak bisa dihapus manual).
  - **Penarikan Dana Bendahara Rp 0 (Gratis)**: Mendukung Bank Jago, SeaBank, DANA, dan GoPay sesuai aturan KitaPay (settlement H+1 pukul 12.00 WIB, minimal Rp 10.000, jam operasional Senin–Jumat 09.00–20.00 WIB) dengan mapping `[Nama Workspace] Nama Pemilik Rekening`.

### Peningkatan
- **Landing Page, Copywriting & Social Proof**:
  - Pembaruan landing page & aplikasi dengan copywriting bergaya Gojek yang lebih santai dan mudah dipahami.
  - Animasi counting pada statistik nyata (`30+` organisasi/ekskul, `680+` anggota, `1.300+` presensi, `380+` mutasi kas) dan marquee logo workspace SMAN 2 Babelan.
- **SEO, Google Sitelinks & Preview Link**:
  - Penambahan `sitemap.ts`, `robots.ts`, JSON-LD (`WebSite` & `SoftwareApplication`), metadata per rute publik, serta banner OpenGraph `1200×630` untuk preview WhatsApp/sosial media yang rapi.
- **Format Ekspor Excel Presensi Matriks**:
  - Ekspor rekap presensi `.xlsx` kini menyusun agenda ke samping secara kronologis, baris tanggal agenda di bawah header biru, serta status hadir dan waktu kehadiran tersusun rapi per anggota.

### Perbaikan Sistem
- Perbaikan otomatis scroll ke atas (*scroll-to-top*) saat berpindah halaman di dalam dasbor dan panel admin.

---

## [v2.5.1] - 4 November 2026

### Perbaikan Sistem
- **Stabilitas Login Google & Pemulihan Sesi Otomatis**:
  - Menyelesaikan kendala pengguna yang terpental kembali ke halaman login saat masuk menggunakan akun Google akibat konflik cookie lama (*shadow cookie*).
  - Sistem kini otomatis membersihkan sisa cookie lama dari peramban pengguna tanpa perlu menghapus data situs atau cache secara manual.
  - Memastikan token autentikasi Google OAuth langsung tersinkronisasi ke dasbor utama aplikasi.
  - Menambahkan dialog pemilihan akun Google (*account picker*) agar proses login lebih fleksibel dan transparan.

---

## [v2.5.0] - 1 November 2026

### Fitur Baru
- **Voucher Diskon Langganan**:
  - Masukkan kode voucher saat ingin bayar langganan untuk mendapatkan potongan harga langsung.
  - Mendukung potongan diskon persen (%) maupun potongan harga tetap (Rp).
  - Jika voucher memberikan diskon 100%, langganan langsung aktif gratis tanpa perlu transfer pembayaran.
  - Rincian voucher dan potongan harga tercatat jelas pada struk tagihan pembayaran.
- **Kelola Voucher untuk Admin**:
  - Admin dapat menambah voucher baru, menentukan batas kuota pemakaian, masa berlaku, dan memilih paket yang berlaku.
  - Fitur salin kode voucher sekali klik dan tombol aktifkan/nonaktifkan voucher secara instan.
- **Pesan Siaran (Broadcast) Masuk ke Notifikasi**:
  - Setiap pengumuman baru dari Admin kini otomatis masuk ke kotak notifikasi semua anggota.
  - Pengguna yang mengaktifkan notifikasi perangkat juga akan menerima pemberitahuan langsung di layar ponsel atau laptop.

### Peningkatan
- **Pemberitahuan Pengumuman Lebih Nyaman**:
  - Spanduk pengumuman di dalam aplikasi kini hanya muncul satu kali agar tidak mengganggu saat membuka menu lain. Jika ingin dibaca kembali, pengguna cukup membuka menu Notifikasi.
- **Halaman Catatan Pembaruan**:
  - Hadir halaman khusus pembaruan yang bisa diakses langsung lewat menu di halaman utama.

### Perbaikan Sistem
- Memperbaiki ketidaksesuaian tampilan teks nama organisasi pada menu samping agar selalu konsisten.
- Merapikan sapaan nama pengguna di bagian atas layar agar terlihat lebih bersih.
- Memperbaiki akses menu voucher di panel admin.

---

## [v2.4.0] - 28 Oktober 2026

### Fitur Baru
- **Dasbor Khusus Sekolah**:
  - Ruang pantau khusus sekolah untuk melihat rekap kehadiran siswa dan guru, serta laporan kas dalam satu layar.
- **Paket Keluarga Organisasi**:
  - Hubungkan cabang organisasi tanpa biaya tambahan menggunakan Kode Keluarga.
  - Presensi gabungan otomatis dan tombol cepat untuk berpindah antar cabang.

### Peningkatan
- **Panduan Kilat Pengurus Baru**:
  - Panduan 1 menit untuk membantu organisasi baru langsung siap pakai mengatur uang kas dan jadwal presensi.
- **Menu Navigasi Bawah Lebih Rapi**:
  - Tampilan navigasi bawah di ponsel kini lebih minimalis, nyaman disentuh, dan tidak menghalangi konten.

---

## [v2.3.0] - 15 Oktober 2026

### Fitur Baru
- **Pemeriksaan Foto Presensi dengan AI**:
  - Teknologi kecerdasan buatan untuk memeriksa foto kehadiran anggota secara otomatis guna mencegah kecurangan.
- **Ekspor Laporan ke Excel**:
  - Unduh rekapitulasi uang kas, pembayaran iuran, dan kehadiran anggota ke dalam format lembar kerja Excel siap cetak.

### Peningkatan
- Peningkatan akurasi titik lokasi GPS saat anggota melakukan presensi.
- Pengaturan hak akses yang lebih aman dan teratur untuk Bendahara, Sekretaris, dan Anggota.

---

## [v2.0.0] - 1 Oktober 2026

### Rilis Utama
- **Aplikasi Generasi Baru**:
  - Tampilan baru yang lebih cepat, ringan, dan bisa langsung dipasang di layar utama ponsel Android maupun iPhone.
- **Presensi Kode QR Cerdas**:
  - Kode QR presensi yang otomatis berganti secara berkala agar tidak bisa difoto atau dibagikan ke orang lain.
- **Pencatatan Keuangan Lengkap**:
  - Catat kas tunai, rekening bank, dan dompet digital organisasi dalam satu tempat yang transparan.
