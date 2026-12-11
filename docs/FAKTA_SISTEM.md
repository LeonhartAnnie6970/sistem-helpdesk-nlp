# Fakta Sistem Helpdesk NLP

Dokumen ini mencatat kondisi **kode dan database apa adanya** per 4 Oktober 2026 (commit `84558e62` + perubahan teks tombol "Nonaktifkan"). Isinya **tidak** disesuaikan dengan dokumen skripsi. Kalau ada perbedaan, yang benar adalah yang tertulis di sini.

**Cara data dikumpulkan**

- Skema database diambil dengan `SHOW CREATE TABLE` dari MySQL lokal (`sistem_helpdesk_nlp`, MySQL 8.0.46).
- Hasil uji NLP diperoleh dengan **menjalankan `lib/nlp-classifier.ts` yang asli** (dikompilasi dengan `tsc`, lalu dijalankan dengan Node). Divisi tujuan diambil dengan query yang sama persis dengan `getTargetDivisionsByCategory()` ke database lokal.
- Perilaku fitur dibaca langsung dari kode sumber. Lokasi kode ditulis di setiap bagian.

**Catatan penomoran tabel.** File skripsi tidak ada di repo. Acuan nomor tabel adalah [docs/HASIL_PENGUJIAN_BAB_IV.md](HASIL_PENGUJIAN_BAB_IV.md). Di skripsi, nomornya tampaknya bergeser +1 (contoh: tabel routing multi-divisi adalah Tabel 4.18 di dokumen ini dan Tabel 4.19 di skripsi). Supaya semua tercakup, **semua tabel 4.1–4.19 di dokumen dicek**. Nomor yang dipakai di bawah adalah nomor di `HASIL_PENGUJIAN_BAB_IV.md`.

---

## 1. Database

- **DBMS lokal:** MySQL 8.0.46 (Ubuntu, WSL2), database `sistem_helpdesk_nlp`
- **Engine/charset:** InnoDB, `utf8mb4_unicode_ci`
- **Jumlah tabel:** 7: `category_division_mapping`, `notifications`, `super_admin_notifications`, `ticket_comments`, `tickets`, `user_notifications`, `users`

### 1.1 Ringkasan tabel

| Tabel | Primary key | Foreign key | Kolom ENUM |
|---|---|---|---|
| `users` | `id` | — | `role` ('super_admin','admin','user'), default 'user' |
| `tickets` | `id` | `id_user` → users.id (CASCADE), `approved_by` → users.id (SET NULL), `overridden_by` → users.id (SET NULL) | `status` ('new','in_progress','resolved','closed'), default 'new'; `approval_status` ('not_required','pending','approved','rejected'), default 'not_required'; `urgency` ('low','medium','high','critical'), default 'medium' |
| `ticket_comments` | `id` | `ticket_id` → tickets.id (CASCADE), `user_id` → users.id (CASCADE) | `comment_type` ('comment','status_change','response'), default 'comment' |
| `notifications` (notifikasi admin & super admin) | `id` | `id_admin`, `id_user` → users.id; `id_ticket` → tickets.id (semua CASCADE) | `notification_reason` ('user_division','nlp_category','super_admin','approval_pending') |
| `user_notifications` (notifikasi user) | `id` | `id_user` → users.id, `id_ticket` → tickets.id (CASCADE) | `type` ('status_update','admin_note','admin_image','ticket_resolved','new_ticket','ticket_approved','ticket_rejected') |
| `super_admin_notifications` | `id` | `id_super_admin`, `id_user` → users.id; `id_ticket` → tickets.id (CASCADE) | — |
| `category_division_mapping` | `id` | — (UNIQUE `nlp_category`+`target_division`) | — |

**Kolom yang ada di database tetapi tidak dipakai kode aplikasi:**

- Tabel `super_admin_notifications` tidak pernah dibaca atau ditulis. Notifikasi super admin disimpan di tabel `notifications`.
- `tickets.is_nlp_overridden`, `original_nlp_division`, `override_reason`, `overridden_by`, `overridden_at`: fitur override NLP tidak diimplementasikan.
- `users.notification_email` tidak dipakai, dan email tidak pernah dikirim.
- `users.last_login` hanya ditampilkan di User Management. Login **tidak** memperbaruinya.
- `tickets.category` hanya bisa diisi lewat `PATCH /api/tickets/[id]` (field `category`), tetapi tidak ada UI yang memanggilnya. Klasifikasi NLP disimpan di `nlp_category`.
- `tickets.target_divisions` bertipe `longtext` dengan `CHECK (json_valid(...))`, berisi array JSON, contoh `["SALES","IT"]`.

**Isi database lokal saat dicek:** 14 user aktif (2 super_admin, 6 admin, 6 user) dan 11 tiket. Tidak ada user di divisi `GENERAL`.

### 1.2 Hasil `SHOW CREATE TABLE`

```sql
CREATE TABLE `category_division_mapping` (
  `id` int NOT NULL AUTO_INCREMENT,
  `nlp_category` varchar(100) COLLATE utf8mb4_unicode_ci NOT NULL,
  `target_division` varchar(100) COLLATE utf8mb4_unicode_ci NOT NULL,
  `is_active` tinyint(1) DEFAULT '1',
  `priority` int DEFAULT '1',
  `created_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `unique_mapping` (`nlp_category`,`target_division`),
  KEY `idx_category` (`nlp_category`),
  KEY `idx_division` (`target_division`)
) ENGINE=InnoDB AUTO_INCREMENT=9 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
;

CREATE TABLE `notifications` (
  `id` int NOT NULL AUTO_INCREMENT,
  `id_admin` int NOT NULL,
  `id_ticket` int NOT NULL,
  `id_user` int NOT NULL,
  `title` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
  `message` text COLLATE utf8mb4_unicode_ci NOT NULL,
  `notification_reason` enum('user_division','nlp_category','super_admin','approval_pending') COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `is_read` tinyint(1) DEFAULT '0',
  `created_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `id_ticket` (`id_ticket`),
  KEY `id_user` (`id_user`),
  KEY `idx_admin_read` (`id_admin`,`is_read`),
  KEY `idx_created_at` (`created_at`),
  CONSTRAINT `notifications_ibfk_1` FOREIGN KEY (`id_admin`) REFERENCES `users` (`id`) ON DELETE CASCADE,
  CONSTRAINT `notifications_ibfk_2` FOREIGN KEY (`id_ticket`) REFERENCES `tickets` (`id`) ON DELETE CASCADE,
  CONSTRAINT `notifications_ibfk_3` FOREIGN KEY (`id_user`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB AUTO_INCREMENT=73 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
;

CREATE TABLE `super_admin_notifications` (
  `id` int NOT NULL AUTO_INCREMENT,
  `id_super_admin` int NOT NULL,
  `id_ticket` int NOT NULL,
  `id_user` int NOT NULL,
  `title` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
  `message` text COLLATE utf8mb4_unicode_ci NOT NULL,
  `is_read` tinyint(1) DEFAULT '0',
  `created_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `id_ticket` (`id_ticket`),
  KEY `id_user` (`id_user`),
  KEY `idx_super_admin_read` (`id_super_admin`,`is_read`),
  KEY `idx_created_at` (`created_at`),
  CONSTRAINT `super_admin_notifications_ibfk_1` FOREIGN KEY (`id_super_admin`) REFERENCES `users` (`id`) ON DELETE CASCADE,
  CONSTRAINT `super_admin_notifications_ibfk_2` FOREIGN KEY (`id_ticket`) REFERENCES `tickets` (`id`) ON DELETE CASCADE,
  CONSTRAINT `super_admin_notifications_ibfk_3` FOREIGN KEY (`id_user`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
;

CREATE TABLE `ticket_comments` (
  `id` int NOT NULL AUTO_INCREMENT,
  `ticket_id` int NOT NULL,
  `user_id` int NOT NULL,
  `comment` text COLLATE utf8mb4_unicode_ci NOT NULL,
  `comment_type` enum('comment','status_change','response') COLLATE utf8mb4_unicode_ci DEFAULT 'comment',
  `old_status` varchar(50) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `new_status` varchar(50) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `attachment_path` varchar(500) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `created_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `user_id` (`user_id`),
  KEY `idx_ticket_id` (`ticket_id`),
  KEY `idx_created_at` (`created_at`),
  CONSTRAINT `ticket_comments_ibfk_1` FOREIGN KEY (`ticket_id`) REFERENCES `tickets` (`id`) ON DELETE CASCADE,
  CONSTRAINT `ticket_comments_ibfk_2` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB AUTO_INCREMENT=2 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
;

CREATE TABLE `tickets` (
  `id` int NOT NULL AUTO_INCREMENT,
  `id_user` int NOT NULL,
  `title` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
  `description` text COLLATE utf8mb4_unicode_ci NOT NULL,
  `category` varchar(100) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `status` enum('new','in_progress','resolved','closed') COLLATE utf8mb4_unicode_ci DEFAULT 'new',
  `approval_status` enum('not_required','pending','approved','rejected') COLLATE utf8mb4_unicode_ci DEFAULT 'not_required',
  `approved_by` int DEFAULT NULL,
  `approved_at` timestamp NULL DEFAULT NULL,
  `rejection_reason` text COLLATE utf8mb4_unicode_ci,
  `image_user_url` varchar(500) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `image_admin_url` varchar(500) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `image_admin_uploaded_at` timestamp NULL DEFAULT NULL,
  `admin_notes` text COLLATE utf8mb4_unicode_ci,
  `user_division` varchar(100) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `target_divisions` longtext CHARACTER SET utf8mb4 COLLATE utf8mb4_bin,
  `nlp_category` varchar(100) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `nlp_confidence` decimal(5,2) DEFAULT '0.00',
  `nlp_keywords` text COLLATE utf8mb4_unicode_ci,
  `urgency` enum('low','medium','high','critical') COLLATE utf8mb4_unicode_ci DEFAULT 'medium',
  `deadline_at` timestamp NULL DEFAULT NULL,
  `is_nlp_overridden` tinyint(1) DEFAULT '0',
  `original_nlp_division` varchar(100) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `override_reason` text COLLATE utf8mb4_unicode_ci,
  `overridden_by` int DEFAULT NULL,
  `overridden_at` timestamp NULL DEFAULT NULL,
  `created_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `overridden_by` (`overridden_by`),
  KEY `idx_status` (`status`),
  KEY `idx_user_division` (`user_division`),
  KEY `idx_nlp_category` (`nlp_category`),
  KEY `idx_created_at` (`created_at`),
  KEY `idx_id_user` (`id_user`),
  KEY `fk_tickets_approved_by` (`approved_by`),
  KEY `idx_approval_status` (`approval_status`),
  KEY `idx_urgency` (`urgency`),
  KEY `idx_deadline_at` (`deadline_at`),
  CONSTRAINT `fk_tickets_approved_by` FOREIGN KEY (`approved_by`) REFERENCES `users` (`id`) ON DELETE SET NULL,
  CONSTRAINT `tickets_ibfk_1` FOREIGN KEY (`id_user`) REFERENCES `users` (`id`) ON DELETE CASCADE,
  CONSTRAINT `tickets_ibfk_2` FOREIGN KEY (`overridden_by`) REFERENCES `users` (`id`) ON DELETE SET NULL,
  CONSTRAINT `tickets_chk_1` CHECK (json_valid(`target_divisions`))
) ENGINE=InnoDB AUTO_INCREMENT=19 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
;

CREATE TABLE `user_notifications` (
  `id` int NOT NULL AUTO_INCREMENT,
  `id_user` int NOT NULL,
  `id_ticket` int NOT NULL,
  `ticket_title` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
  `message` text COLLATE utf8mb4_unicode_ci NOT NULL,
  `type` enum('status_update','admin_note','admin_image','ticket_resolved','new_ticket','ticket_approved','ticket_rejected') COLLATE utf8mb4_unicode_ci DEFAULT 'status_update',
  `is_read` tinyint(1) DEFAULT '0',
  `created_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `id_ticket` (`id_ticket`),
  KEY `idx_user_read` (`id_user`,`is_read`),
  KEY `idx_created_at` (`created_at`),
  CONSTRAINT `user_notifications_ibfk_1` FOREIGN KEY (`id_user`) REFERENCES `users` (`id`) ON DELETE CASCADE,
  CONSTRAINT `user_notifications_ibfk_2` FOREIGN KEY (`id_ticket`) REFERENCES `tickets` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB AUTO_INCREMENT=23 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
;

CREATE TABLE `users` (
  `id` int NOT NULL AUTO_INCREMENT,
  `name` varchar(100) COLLATE utf8mb4_unicode_ci NOT NULL,
  `email` varchar(100) COLLATE utf8mb4_unicode_ci NOT NULL,
  `password` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
  `role` enum('super_admin','admin','user') COLLATE utf8mb4_unicode_ci DEFAULT 'user',
  `division` varchar(100) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `notification_email` varchar(100) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `profile_image_url` varchar(500) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `is_active` tinyint(1) DEFAULT '1',
  `created_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  `last_login` timestamp NULL DEFAULT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `email` (`email`),
  KEY `idx_role` (`role`),
  KEY `idx_division` (`division`),
  KEY `idx_is_active` (`is_active`)
) ENGINE=InnoDB AUTO_INCREMENT=15 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
;
```

### 1.3 Isi tabel `category_division_mapping`

| id | nlp_category | target_division | is_active | priority | created_at | updated_at |
|---|---|---|---|---|---|---|
| 1 | IT | IT | 1 | 1 | 2026-01-29 16:33:02 | 2026-01-29 16:33:02 |
| 2 | ACC/FINANCE | ACC/FINANCE | 1 | 1 | 2026-01-29 16:33:02 | 2026-01-29 16:33:02 |
| 3 | OPERASIONAL | OPERASIONAL | 1 | 1 | 2026-01-29 16:33:02 | 2026-01-29 16:33:02 |
| 4 | SALES | SALES | 1 | 1 | 2026-01-29 16:33:02 | 2026-01-29 16:33:02 |
| 5 | CUSTOMER SERVICE | CUSTOMER SERVICE | 1 | 1 | 2026-01-29 16:33:02 | 2026-01-29 16:33:02 |
| 6 | HR | HR | 1 | 1 | 2026-01-29 16:33:02 | 2026-01-29 16:33:02 |
| 7 | DIREKSI/DIREKTUR | DIREKSI/DIREKTUR | 1 | 1 | 2026-01-29 16:33:02 | 2026-01-29 16:33:02 |
| 8 | General | GENERAL | 1 | 1 | 2026-01-29 16:33:02 | 2026-01-29 16:33:02 |

Pemetaannya **1:1**: satu kategori NLP hanya mengarah ke satu divisi. Kategori `General` dipetakan ke divisi `GENERAL`, tetapi `GENERAL` tidak ada di daftar divisi registrasi ([lib/divisions.ts](../lib/divisions.ts)), dan saat ini tidak ada user maupun admin di divisi itu.

---

## 2. NLP

### 2.1 Mana yang dipakai

- **Yang dipakai aplikasi** adalah `lib/nlp-classifier.ts`: klasifikasi **berbasis kata kunci (keyword matching / rule-based)**, berjalan di dalam proses Next.js. Tidak ada machine learning dan tidak ada data latih.
- `classify()` dipanggil di dua tempat:
  - `POST /api/tickets` (saat tiket disimpan), dengan teks `` `${title} ${description}` ``
  - `POST /api/nlp/classify` (saran kategori dan urgensi di form, *debounce* 500 ms, hanya kalau gabungan judul+deskripsi ≥ 10 karakter)
- **Folder `nlp_api/` (Flask, Python) tidak dipanggil** oleh Next.js. Tidak ada kode yang merujuk ke `NLP_API_URL` atau `localhost:8000`. Isinya:
  - `app.py`: Flask dengan `KeywordClassifier`, juga berbasis kata kunci
  - `train_model.py` + `utils/classifier_refactor.py`: TF-IDF (`max_features=1000`, `ngram_range=(1,2)`) + `MultinomialNB` (scikit-learn 1.2.2, joblib). Data latihnya 107 kalimat yang ditulis manual di skrip itu: IT 36, ACC/FINANCE 13, OPERASIONAL 13, HR 13, SALES 11, CUSTOMER SERVICE 11, DIREKSI/DIREKTUR 10. Hasilnya (`model.pkl`, `vectorizer.pkl`) hanya dimuat oleh `app_refactor.py`, dan file itu juga tidak dipanggil aplikasi.

### 2.2 Preprocessing (`preprocessText`)

1. Ubah ke huruf kecil (`toLowerCase`).
2. Ganti semua karakter selain `a-z`, `0-9`, spasi, `/`, dan `-` dengan spasi.
3. Rapatkan spasi berulang menjadi satu, lalu `trim`.
4. Pecah teks per spasi menjadi himpunan kata.

**Yang tidak dilakukan:** stemming, penghapusan stopword, koreksi typo, deteksi bahasa, terjemahan, maupun TF-IDF.

### 2.3 Cara hitung skor dan confidence

Untuk setiap kategori, setiap kata kunci dicek terhadap teks yang sudah diproses:

| Jenis kata kunci | Syarat | Tambahan skor |
|---|---|---|
| Frasa (lebih dari 1 kata), contoh "blue screen" | teks mengandung frasa itu | `3 × bobot` |
| Satu kata | ada kata di teks yang **sama persis** | `2 × bobot` |
| Satu kata | tidak ada yang sama persis, tetapi ada kata di teks yang **mengandung** kata kunci itu sebagai substring | `1 × bobot` (ditandai `~` di daftar kata kunci cocok) |

- **Bobot:** 1.0 untuk 7 divisi, 0.3 untuk `General`.
- **Kategori terpilih:** skor tertinggi. Kalau skornya **seri, kategori yang lebih dulu di urutan `CATEGORIES` yang menang** (IT → ACC/FINANCE → OPERASIONAL → SALES → CUSTOMER SERVICE → HR → DIREKSI/DIREKTUR → General), karena `reduce` hanya mengganti kalau skornya lebih besar (`>`).
- Kalau skor tertinggi = 0, hasilnya `General` dengan confidence 0 dan `method: "no_match_found"`.
- **Confidence** = `round(min(skor / 10, 1), 2)`. Ini skor yang dinormalisasi, **bukan probabilitas**. Skor 2 (satu kata cocok) menghasilkan 0.20, skor ≥ 10 menghasilkan 1.00.
- Yang disimpan ke tiket: `nlp_category`, `nlp_confidence` (DECIMAL 5,2), dan `nlp_keywords` (JSON, maksimal 10 kata kunci).
- Kalau `classify()` melempar error, tiket tetap dibuat dengan kategori `General` dan confidence 0.

Karena ada pencocokan substring, kata kunci pendek bisa ikut cocok tanpa disengaja. Contoh: kata kunci IT `wan` cocok dengan "kary**awan**", dan `ip` cocok dengan kata apa pun yang mengandung "ip".

### 2.4 Cara menebak urgensi (`classifyUrgency`)

- Rumus skornya sama (`calculateScore`), tetapi memakai daftar `URGENCY_KEYWORDS`.
- **Urutan saat seri:** critical → high → low → medium.
- Kalau semua skor 0, hasilnya `medium`.
- **Confidence** = `min(skor / 6, 1)`.
- Di form, urgensi hasil tebakan otomatis mengisi pilihan **selama user belum mengubahnya sendiri**. Saat disimpan ([app/api/tickets/route.ts](../app/api/tickets/route.ts)), pilihan user dipakai kalau valid. Kalau tidak valid, server menebak ulang dari `title + description`.

### 2.5 SLA dan deadline (`lib/urgency.ts`)

| Urgensi | Label | SLA |
|---|---|---|
| critical | Kritis | 4 jam |
| high | Tinggi | 24 jam |
| medium | Sedang | 72 jam (3 hari) |
| low | Rendah | 168 jam (7 hari) |

- `deadline_at` dihitung di SQL dengan `DATE_ADD(NOW(), INTERVAL <SLA> HOUR)`:
  - saat tiket dibuat, kalau `approval_status = 'not_required'`
  - saat tiket disetujui, kalau sebelumnya `pending`. Selama `pending`, `deadline_at = NULL`.
- Kalau admin atau super admin mengubah urgensi, deadline dihitung ulang dengan `DATE_ADD(COALESCE(approved_at, created_at), INTERVAL <SLA baru> HOUR)`.
- Label "x jam lagi" atau "Terlambat x" dihitung di browser (`getDeadlineInfo`) dan tidak ditampilkan untuk tiket berstatus `resolved` atau `closed`. Tidak ada cron, jadi tidak ada eskalasi otomatis.

### 2.6 Kata kunci per divisi

| Divisi | Bobot | Jumlah | Kata kunci |
|---|---|---|---|
| IT | 1 | 98 | internet, network, jaringan, wifi, wi-fi, koneksi, connection, connect, konek, vpn, bandwidth, server, dns, ip, lan, wan, router, modem, lemot, slow, lambat, lag, komputer, computer, laptop, pc, desktop, hardware, mouse, keyboard, monitor, layar, display, screen, cpu, ram, hardisk, ssd, printer, scanner, rusak, broken, error, tidak berfungsi, mati, tidak nyala, software, aplikasi, application, app, program, sistem, system, windows, linux, mac, install, instalasi, update, upgrade, patch, bug, crash, hang, freeze, restart, blue screen, bsod, not responding, tidak merespon, email, outlook, gmail, mail, password, kata sandi, login, akses, access, account, akun, username, terkunci, locked, lupa password, forgot password, reset password, database, db, sql, data, backup, restore, permission, denied, ditolak, folder, file |
| ACC/FINANCE | 1 | 54 | pembayaran, bayar, dibayar, membayar, payment, pay, paid, tagihan, bill, invoice, faktur, reimbursement, reimburse, reimburs, klaim, claim, transfer, dana, uang, money, cash, tunai, keuangan, finance, financial, budget, anggaran, biaya, cost, expense, pengeluaran, hutang, debt, piutang, receivable, accounting, akuntansi, akunting, transaksi, transaction, refund, pengembalian, bonus, insentif, incentive, komisi, commission, bank, rekening, rekonsiliasi, reconciliation, laporan keuangan, financial report, cash flow |
| OPERASIONAL | 1 | 65 | pengiriman, delivery, kirim, ship, shipping, barang, goods, cargo, paket, package, terlambat, delay, late, telat, stok, stock, inventory, persediaan, gudang, warehouse, storage, habis, out of stock, kosong, empty, supply chain, logistik, logistics, vendor, supplier, pemasok, procurement, pengadaan, produksi, production, manufacture, mesin, machine, equipment, peralatan, maintenance, pemeliharaan, perbaikan, quality, kualitas, quality control, qc, defect, cacat, reject, retur, operasional, operational, operation, proses, process, workflow, ruangan, room, parkir, parking, ac, air conditioner, lift, elevator |
| SALES | 1 | 51 | penjualan, sales, sell, jual, target, quota, kuota, deal, closing, close, marketing, promosi, promotion, promo, campaign, kampanye, iklan, advertising, branding, brand, lead, prospek, prospect, customer, pelanggan, klien, client, order, pesanan, purchase, harga, price, pricing, diskon, discount, potongan, quotation, penawaran, quote, produk, product, katalog, catalog, sales report, laporan penjualan, revenue, pendapatan, omzet, distributor, reseller, retailer |
| CUSTOMER SERVICE | 1 | 41 | komplain, complaint, keluhan, complain, tidak puas, dissatisfied, kecewa, customer service, layanan pelanggan, cs, pelayanan, service, dukungan, support, return, retur, pengembalian, refund, uang kembali, tukar, exchange, ganti, respon, response, tidak ada jawaban, no response, pelanggan marah, angry customer, customer feedback, feedback pelanggan, testimoni, testimonial, review, after sales, purna jual, garansi, warranty, claim garansi, handle, menangani, penanganan |
| HR | 1 | 84 | cuti, leave, izin, sakit, sick, absen, absensi, attendance, hadir, kehadiran, alpha, mangkir, terlambat, lembur, overtime, ot, shift, kontrak, contract, perjanjian kerja, resign, pengunduran diri, berhenti, keluar, recruitment, rekrutmen, hiring, perekrutan, karyawan, employee, staff, pegawai, pekerja, training, pelatihan, workshop, seminar, onboarding, orientasi, promosi, kenaikan jabatan, mutasi, rotasi, rotation, penilaian, evaluation, performance, kinerja, appraisal, performance review, tunjangan, allowance, benefit, asuransi, insurance, bpjs, jaminan, kesehatan, health, medical, gaji, salary, slip gaji, payslip, pay slip, upah, wage, pembayaran gaji, salary payment, payroll, take home pay, thp, gaji bersih, net salary, potongan gaji, salary deduction, penggajian, hr, human resources, sdm, sumber daya manusia, konflik, conflict, masalah karyawan |
| DIREKSI/DIREKTUR | 1 | 52 | strategi, strategic, strategy, planning, perencanaan, rencana, bisnis, business, development, direksi, direktur, director, executive, board, dewan, komisaris, ceo, cfo, coo, cto, rapat direksi, board meeting, rapat pimpinan, management meeting, keputusan, decision, approval, persetujuan, otorisasi, authorization, korporat, corporate, perusahaan, company, merger, akuisisi, acquisition, ekspansi, expansion, kebijakan, policy, peraturan, regulasi, regulation, laporan ke direksi, executive report, presentasi direksi, board presentation, investasi, investment, modal, capital |
| General | 0.3 | 13 | lainnya, other, umum, general, pertanyaan, question, tanya, informasi, information, info, bantuan, help, support |

### 2.7 Kata kunci urgensi

| Tingkat | Bobot | Kata kunci |
|---|---|---|
| critical | 1.2 | down, mati total, tidak bisa diakses sama sekali, seluruh kantor, semua user, semua karyawan, kebakaran, kebocoran data, data hilang, data loss, diretas, hacked, security breach, kritis, critical, darurat, emergency, fatal, lumpuh |
| high | 1 | urgent, mendesak, segera, asap, penting, tidak bisa kerja, blocking, menghambat pekerjaan, stuck, terhambat, high priority, prioritas tinggi, deadline, besok, hari ini |
| low | 1 | tanya, pertanyaan, info, informasi, request, permintaan, kapan-kapan, tidak mendesak, santai, low priority, prioritas rendah, sekedar, usul, saran |
| medium | 0.3 | tolong, mohon, bantuan, perlu, butuh |

### 2.8 Isi lengkap `lib/nlp-classifier.ts`

```typescript
import type { Urgency } from "./urgency"

type CategoryConfig = {
  keywords: string[]
  weight: number
}

export type ClassifyResult = {
  category: string
  confidence: number
  matched_keywords: string[]
  all_scores: Record<string, number>
  method: string
}

const CATEGORIES: Record<string, CategoryConfig> = {
  IT: {
    keywords: [
      "internet", "network", "jaringan", "wifi", "wi-fi", "koneksi", "connection", "connect", "konek",
      "vpn", "bandwidth", "server", "dns", "ip", "lan", "wan", "router", "modem",
      "lemot", "slow", "lambat", "lag",
      "komputer", "computer", "laptop", "pc", "desktop", "hardware", "mouse", "keyboard",
      "monitor", "layar", "display", "screen", "cpu", "ram", "hardisk", "ssd", "printer", "scanner",
      "rusak", "broken", "error", "tidak berfungsi", "mati", "tidak nyala",
      "software", "aplikasi", "application", "app", "program", "sistem", "system",
      "windows", "linux", "mac", "install", "instalasi", "update", "upgrade", "patch",
      "bug", "crash", "hang", "freeze", "restart", "blue screen", "bsod", "not responding", "tidak merespon",
      "email", "outlook", "gmail", "mail", "password", "kata sandi", "login", "akses", "access",
      "account", "akun", "username", "terkunci", "locked", "lupa password", "forgot password", "reset password",
      "database", "db", "sql", "data", "backup", "restore", "permission", "denied", "ditolak", "folder", "file",
    ],
    weight: 1.0,
  },
  "ACC/FINANCE": {
    keywords: [
      "pembayaran", "bayar", "dibayar", "membayar", "payment", "pay", "paid",
      "tagihan", "bill", "invoice", "faktur",
      "reimbursement", "reimburse", "reimburs", "klaim", "claim",
      "transfer", "dana", "uang", "money", "cash", "tunai",
      "keuangan", "finance", "financial", "budget", "anggaran", "biaya", "cost", "expense", "pengeluaran",
      "hutang", "debt", "piutang", "receivable", "accounting", "akuntansi", "akunting",
      "transaksi", "transaction", "refund", "pengembalian",
      "bonus", "insentif", "incentive", "komisi", "commission",
      "bank", "rekening", "rekonsiliasi", "reconciliation",
      "laporan keuangan", "financial report", "cash flow",
    ],
    weight: 1.0,
  },
  OPERASIONAL: {
    keywords: [
      "pengiriman", "delivery", "kirim", "ship", "shipping",
      "barang", "goods", "cargo", "paket", "package",
      "terlambat", "delay", "late", "telat",
      "stok", "stock", "inventory", "persediaan", "gudang", "warehouse", "storage",
      "habis", "out of stock", "kosong", "empty",
      "supply chain", "logistik", "logistics", "vendor", "supplier", "pemasok",
      "procurement", "pengadaan", "produksi", "production", "manufacture",
      "mesin", "machine", "equipment", "peralatan", "maintenance", "pemeliharaan", "perbaikan",
      "quality", "kualitas", "quality control", "qc", "defect", "cacat", "reject", "retur",
      "operasional", "operational", "operation", "proses", "process", "workflow",
      "ruangan", "room", "parkir", "parking", "ac", "air conditioner", "lift", "elevator",
    ],
    weight: 1.0,
  },
  SALES: {
    keywords: [
      "penjualan", "sales", "sell", "jual", "target", "quota", "kuota",
      "deal", "closing", "close",
      "marketing", "promosi", "promotion", "promo", "campaign", "kampanye", "iklan", "advertising",
      "branding", "brand", "lead", "prospek", "prospect",
      "customer", "pelanggan", "klien", "client", "order", "pesanan", "purchase",
      "harga", "price", "pricing", "diskon", "discount", "potongan",
      "quotation", "penawaran", "quote",
      "produk", "product", "katalog", "catalog",
      "sales report", "laporan penjualan", "revenue", "pendapatan", "omzet",
      "distributor", "reseller", "retailer",
    ],
    weight: 1.0,
  },
  "CUSTOMER SERVICE": {
    keywords: [
      "komplain", "complaint", "keluhan", "complain", "tidak puas", "dissatisfied", "kecewa",
      "customer service", "layanan pelanggan", "cs", "pelayanan", "service", "dukungan", "support",
      "return", "retur", "pengembalian", "refund", "uang kembali", "tukar", "exchange", "ganti",
      "respon", "response", "tidak ada jawaban", "no response",
      "pelanggan marah", "angry customer", "customer feedback", "feedback pelanggan",
      "testimoni", "testimonial", "review",
      "after sales", "purna jual", "garansi", "warranty", "claim garansi",
      "handle", "menangani", "penanganan",
    ],
    weight: 1.0,
  },
  HR: {
    keywords: [
      "cuti", "leave", "izin", "sakit", "sick",
      "absen", "absensi", "attendance", "hadir", "kehadiran",
      "alpha", "mangkir", "terlambat", "lembur", "overtime", "ot", "shift",
      "kontrak", "contract", "perjanjian kerja",
      "resign", "pengunduran diri", "berhenti", "keluar",
      "recruitment", "rekrutmen", "hiring", "perekrutan",
      "karyawan", "employee", "staff", "pegawai", "pekerja",
      "training", "pelatihan", "workshop", "seminar", "onboarding", "orientasi",
      "promosi", "kenaikan jabatan", "mutasi", "rotasi", "rotation",
      "penilaian", "evaluation", "performance", "kinerja", "appraisal", "performance review",
      "tunjangan", "allowance", "benefit", "asuransi", "insurance", "bpjs", "jaminan",
      "kesehatan", "health", "medical",
      "gaji", "salary", "slip gaji", "payslip", "pay slip", "upah", "wage",
      "pembayaran gaji", "salary payment", "payroll", "take home pay", "thp",
      "gaji bersih", "net salary", "potongan gaji", "salary deduction", "penggajian",
      "hr", "human resources", "sdm", "sumber daya manusia",
      "konflik", "conflict", "masalah karyawan",
    ],
    weight: 1.0,
  },
  "DIREKSI/DIREKTUR": {
    keywords: [
      "strategi", "strategic", "strategy", "planning", "perencanaan", "rencana",
      "bisnis", "business", "development",
      "direksi", "direktur", "director", "executive", "board", "dewan", "komisaris",
      "ceo", "cfo", "coo", "cto",
      "rapat direksi", "board meeting", "rapat pimpinan", "management meeting",
      "keputusan", "decision", "approval", "persetujuan", "otorisasi", "authorization",
      "korporat", "corporate", "perusahaan", "company",
      "merger", "akuisisi", "acquisition", "ekspansi", "expansion",
      "kebijakan", "policy", "peraturan", "regulasi", "regulation",
      "laporan ke direksi", "executive report", "presentasi direksi", "board presentation",
      "investasi", "investment", "modal", "capital",
    ],
    weight: 1.0,
  },
  General: {
    keywords: [
      "lainnya", "other", "umum", "general",
      "pertanyaan", "question", "tanya",
      "informasi", "information", "info",
      "bantuan", "help", "support",
    ],
    weight: 0.3,
  },
}

function preprocessText(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s/-]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
}

function calculateScore(text: string, keywords: string[], weight: number): [number, string[]] {
  const processed = preprocessText(text)
  const words = new Set(processed.split(" "))
  let score = 0
  const matched: string[] = []

  for (const keyword of keywords) {
    const kw = preprocessText(keyword)
    const kwWords = kw.split(" ")

    if (kwWords.length > 1) {
      if (processed.includes(kw)) {
        score += 3.0 * weight
        matched.push(keyword)
      }
    } else {
      if (words.has(kw)) {
        score += 2.0 * weight
        matched.push(keyword)
      } else if ([...words].some((w) => w.includes(kw))) {
        score += 1.0 * weight
        matched.push(`~${keyword}`)
      }
    }
  }

  return [score, [...new Set(matched)]]
}

export function classify(text: string): ClassifyResult {
  if (!text?.trim()) {
    return {
      category: "General",
      confidence: 0,
      matched_keywords: [],
      all_scores: {},
      method: "empty_input",
    }
  }

  const results: Record<string, { score: number; matched: string[] }> = {}

  for (const [category, config] of Object.entries(CATEGORIES)) {
    const [score, matched] = calculateScore(text, config.keywords, config.weight)
    results[category] = { score, matched }
  }

  const [bestCategory, bestData] = Object.entries(results).reduce((a, b) =>
    b[1].score > a[1].score ? b : a
  )

  const allScores = Object.fromEntries(
    Object.entries(results).map(([k, v]) => [k, Math.round(v.score * 100) / 100])
  )

  if (bestData.score === 0) {
    return {
      category: "General",
      confidence: 0,
      matched_keywords: [],
      all_scores: allScores,
      method: "no_match_found",
    }
  }

  return {
    category: bestCategory,
    confidence: Math.round(Math.min(bestData.score / 10, 1) * 100) / 100,
    matched_keywords: bestData.matched.slice(0, 10),
    all_scores: allScores,
    method: "keyword_matching",
  }
}

// ============================================================
// Klasifikasi urgensi tiket - keyword-scoring dengan pola yang sama
// seperti klasifikasi kategori di atas.
// ============================================================

const URGENCY_KEYWORDS: Record<Urgency, CategoryConfig> = {
  critical: {
    keywords: [
      "down", "mati total", "tidak bisa diakses sama sekali", "seluruh kantor", "semua user", "semua karyawan",
      "kebakaran", "kebocoran data", "data hilang", "data loss", "diretas", "hacked", "security breach",
      "kritis", "critical", "darurat", "emergency", "fatal", "lumpuh",
    ],
    weight: 1.2,
  },
  high: {
    keywords: [
      "urgent", "mendesak", "segera", "asap", "penting", "tidak bisa kerja",
      "blocking", "menghambat pekerjaan", "stuck", "terhambat", "high priority", "prioritas tinggi",
      "deadline", "besok", "hari ini",
    ],
    weight: 1.0,
  },
  low: {
    keywords: [
      "tanya", "pertanyaan", "info", "informasi", "request", "permintaan", "kapan-kapan",
      "tidak mendesak", "santai", "low priority", "prioritas rendah", "sekedar", "usul", "saran",
    ],
    weight: 1.0,
  },
  medium: {
    keywords: ["tolong", "mohon", "bantuan", "perlu", "butuh"],
    weight: 0.3,
  },
}

export type UrgencyClassifyResult = {
  urgency: Urgency
  confidence: number
  matched_keywords: string[]
}

export function classifyUrgency(text: string): UrgencyClassifyResult {
  if (!text?.trim()) {
    return { urgency: "medium", confidence: 0, matched_keywords: [] }
  }

  const results: Record<string, { score: number; matched: string[] }> = {}
  for (const [level, config] of Object.entries(URGENCY_KEYWORDS)) {
    const [score, matched] = calculateScore(text, config.keywords, config.weight)
    results[level] = { score, matched }
  }

  const [bestLevel, bestData] = Object.entries(results).reduce((a, b) =>
    b[1].score > a[1].score ? b : a
  )

  if (bestData.score === 0) {
    return { urgency: "medium", confidence: 0, matched_keywords: [] }
  }

  return {
    urgency: bestLevel as Urgency,
    confidence: Math.round(Math.min(bestData.score / 6, 1) * 100) / 100,
    matched_keywords: bestData.matched.slice(0, 10),
  }
}

export function getSuggestions(text: string, limit = 3) {
  const result = classify(text)
  return Object.entries(result.all_scores)
    .filter(([, score]) => score > 0)
    .sort(([, a], [, b]) => b - a)
    .slice(0, limit)
    .map(([category, score]) => ({
      category,
      score,
      confidence: Math.round(Math.min(score / 10, 1) * 100) / 100,
    }))
}
```

### 2.9 Isi lengkap `lib/urgency.ts`

```typescript
// Konfigurasi tingkat urgensi tiket dan SLA (batas waktu proses) per level.
// Sengaja konstanta di kode (bukan tabel DB) - belum ada kebutuhan UI admin
// untuk mengedit ini secara dinamis. Gampang dipindah ke DB nanti kalau perlu.

export const URGENCY_LEVELS = ["low", "medium", "high", "critical"] as const
export type Urgency = (typeof URGENCY_LEVELS)[number]

export function isValidUrgency(value: string): value is Urgency {
  return (URGENCY_LEVELS as readonly string[]).includes(value)
}

export const URGENCY_SLA_HOURS: Record<Urgency, number> = {
  critical: 4,
  high: 24,
  medium: 24 * 3,
  low: 24 * 7,
}

export const URGENCY_META: Record<Urgency, { label: string; color: string; order: number }> = {
  critical: { label: "Kritis", color: "bg-red-600 text-white", order: 3 },
  high: { label: "Tinggi", color: "bg-orange-500 text-white", order: 2 },
  medium: { label: "Sedang", color: "bg-yellow-500 text-white", order: 1 },
  low: { label: "Rendah", color: "bg-green-600 text-white", order: 0 },
}

export function getSlaHours(urgency: string): number {
  return isValidUrgency(urgency) ? URGENCY_SLA_HOURS[urgency] : URGENCY_SLA_HOURS.medium
}

// PENTING: deadline_at SELALU dihitung di SQL - `DATE_ADD(NOW(), INTERVAL ? HOUR)`
// atau `DATE_ADD(COALESCE(approved_at, created_at), INTERVAL ? HOUR)` - bukan di
// JS lalu di-insert sebagai string. Kalau dihitung di JS (new Date() + toISOString)
// lalu ditulis sebagai literal string, MySQL/TiDB akan menafsirkannya sesuai
// timezone SESSION, sedangkan approved_at/created_at pakai NOW() (timezone server
// DB) - selisihnya jadi sama dengan offset timezone server, salah tapi diam-diam
// (silent bug). Hitung sepenuhnya di SQL supaya satu sumber waktu yang sama.

/**
 * Info sisa waktu / keterlambatan tiket relatif terhadap deadline-nya,
 * dihitung on-the-fly (client-side) - tidak butuh cron/scheduled job.
 * Return null kalau tidak relevan (belum ada deadline, atau tiket sudah selesai).
 */
export function getDeadlineInfo(
  deadlineAt: string | Date | null | undefined,
  status: string
): { label: string; overdue: boolean } | null {
  if (!deadlineAt) return null
  if (status === "resolved" || status === "closed") return null

  const deadline = typeof deadlineAt === "string" ? new Date(deadlineAt) : deadlineAt
  const diffMs = deadline.getTime() - Date.now()
  const overdue = diffMs < 0
  const absMs = Math.abs(diffMs)

  const hours = Math.floor(absMs / (60 * 60 * 1000))
  const days = Math.floor(hours / 24)

  let timeLabel: string
  if (days >= 1) {
    timeLabel = `${days} hari`
  } else if (hours >= 1) {
    timeLabel = `${hours} jam`
  } else {
    const minutes = Math.max(1, Math.floor(absMs / (60 * 1000)))
    timeLabel = `${minutes} menit`
  }

  return {
    label: overdue ? `Terlambat ${timeLabel}` : `${timeLabel} lagi`,
    overdue,
  }
}
```

---

## 3. Uji NLP (hasil menjalankan classifier asli)

Setiap kalimat dimasukkan apa adanya ke `classify()` dan `classifyUrgency()`, tanpa judul. Di aplikasi sebenarnya, teks yang diklasifikasi adalah `judul + " " + deskripsi`, jadi hasilnya bisa berbeda tergantung judul yang diketik. Kata kunci berawalan `~` artinya cocok sebagian (substring, +1).

### 3.1 Tabel 4.4 baris 6–8 (Buat Tiket, klasifikasi NLP)

| No | Kalimat | Diharapkan dokumen | Kategori sebenarnya | Skor | Confidence | Kata kunci cocok | Skor kategori lain | Cocok? |
|---|---|---|---|---|---|---|---|---|
| 6 | "Komputer saya tidak bisa menyala" | IT | **IT** | 2 | 0.20 | `komputer` | — | ✅ sesuai |
| 7 | "Gaji bulan ini belum masuk" | ACC/FINANCE | **HR** | 2 | 0.20 | `gaji` | IT 1 | ❌ beda |
| 8 | "Saya ingin mengajukan cuti" | HR | **HR** | 2 | 0.20 | `cuti` | — | ✅ sesuai |

### 3.2 Tabel 4.17: Akurasi klasifikasi NLP

| No | Kalimat | Diharapkan | Kategori sebenarnya | Skor | Confidence (dokumen → sebenarnya) | Kata kunci cocok | Skor kategori lain | Cocok? |
|---|---|---|---|---|---|---|---|---|
| 1 | "Komputer saya tidak bisa menyala sejak tadi pagi" | IT | **IT** | 2 | 0.92 → **0.20** | `komputer` | — | ✅ sesuai |
| 2 | "Printer di ruangan tidak bisa print" | IT | **IT** | 2 | 0.89 → **0.20** | `printer` | OPERASIONAL 2, ACC/FINANCE 1 | ✅ sesuai |
| 3 | "Internet kantor sangat lambat dan sering disconnect" | IT | **IT** | 5 | 0.87 → **0.50** | `internet`, `~connect`, `lambat` | — | ✅ sesuai |
| 4 | "Laptop error blue screen saat digunakan" | IT | **IT** | 9 | 0.91 → **0.90** | `laptop`, `screen`, `error`, `blue screen` | — | ✅ sesuai |
| 5 | "Gaji bulan ini belum masuk ke rekening" | ACC/FINANCE | **ACC/FINANCE** | 2 | 0.94 → **0.20** | `rekening` | HR 2, IT 1 | ✅ sesuai |
| 6 | "Saya ingin klaim reimbursement perjalanan dinas" | ACC/FINANCE | **ACC/FINANCE** | 6 | 0.88 → **0.60** | `reimbursement`, `~reimburse`, `~reimburs`, `klaim` | IT 1 | ✅ sesuai |
| 7 | "Invoice dari vendor belum dibayar" | ACC/FINANCE | **ACC/FINANCE** | 5 | 0.85 → **0.50** | `~bayar`, `dibayar`, `invoice` | OPERASIONAL 2 | ✅ sesuai |
| 8 | "Saya ingin mengajukan cuti tahunan" | HR | **HR** | 2 | 0.93 → **0.20** | `cuti` | — | ✅ sesuai |
| 9 | "Bagaimana cara mengajukan izin sakit?" | HR | **HR** | 4 | 0.86 → **0.40** | `izin`, `sakit` | — | ✅ sesuai |
| 10 | "Perlu update data karyawan baru" | HR | **IT** | 5 | 0.84 → **0.50** | `~wan`, `update`, `data` | HR 2 | ❌ beda |
| 11 | "Ada barang customer yang hilang saat pengiriman" | OPERASIONAL | **OPERASIONAL** | 4 | 0.79 → **0.40** | `pengiriman`, `barang` | SALES 2, IT 1 | ✅ sesuai |
| 12 | "Pengiriman terlambat sampai ke customer" | OPERASIONAL | **OPERASIONAL** | 4 | 0.84 → **0.40** | `pengiriman`, `terlambat` | SALES 2, HR 2, IT 1 | ✅ sesuai |
| 13 | "Stok barang di gudang habis" | OPERASIONAL | **OPERASIONAL** | 8 | 0.81 → **0.80** | `barang`, `stok`, `gudang`, `habis` | — | ✅ sesuai |
| 14 | "Saya butuh informasi produk terbaru untuk presentasi" | SALES | **SALES** | 2 | 0.82 → **0.20** | `produk` | General 0.9 | ✅ sesuai |
| 15 | "Perlu bantuan untuk follow up client potensial" | SALES | **SALES** | 2 | 0.78 → **0.20** | `client` | HR 1, General 0.6 | ✅ sesuai |
| 16 | "Butuh update price list terbaru" | SALES | **IT** | 2 | 0.80 → **0.20** | `update` | SALES 2 | ❌ beda |
| 17 | "Ada komplain dari pelanggan tentang layanan" | CUSTOMER SERVICE | **SALES** | 2 | 0.88 → **0.20** | `pelanggan` | CUSTOMER SERVICE 2, IT 1 | ❌ beda |
| 18 | "Customer menanyakan status pesanan mereka" | CUSTOMER SERVICE | **SALES** | 4 | 0.85 → **0.40** | `customer`, `pesanan` | — | ❌ beda |
| 19 | "Pelanggan minta refund produk yang rusak" | CUSTOMER SERVICE | **SALES** | 4 | 0.83 → **0.40** | `pelanggan`, `produk` | IT 3, ACC/FINANCE 2, CUSTOMER SERVICE 2 | ❌ beda |
| 20 | "Butuh persetujuan dari direktur untuk proposal" | DIREKSI/DIREKTUR | **DIREKSI/DIREKTUR** | 4 | 0.76 → **0.40** | `direktur`, `persetujuan` | — | ✅ sesuai |
| 21 | "Perlu tanda tangan direksi untuk kontrak baru" | DIREKSI/DIREKTUR | **HR** | 2 | 0.74 → **0.20** | `kontrak` | DIREKSI/DIREKTUR 2 | ❌ beda |
| 22 | "Minta jadwal meeting dengan direktur" | DIREKSI/DIREKTUR | **DIREKSI/DIREKTUR** | 2 | 0.72 → **0.20** | `direktur` | — | ✅ sesuai |

**Ringkasan:** 16 dari 22 kalimat terklasifikasi sesuai harapan (akurasi 72.7%). Rata-rata confidence sebenarnya **0.37**, bukan 0.83 seperti di dokumen.

Penyebab 6 kalimat yang meleset (dilihat dari kolom skor):

- **Skor seri, lalu urutan kategori yang menentukan:**
  - "Ada komplain dari pelanggan…": SALES 2 = CUSTOMER SERVICE 2, dimenangkan SALES
  - "Perlu tanda tangan direksi…": HR 2 = DIREKSI/DIREKTUR 2, dimenangkan HR
  - "Butuh update price list…": IT 2 = SALES 2, dimenangkan IT
  - Dua kalimat yang dianggap sesuai juga sebenarnya seri, dan hanya menang karena urutan: no. 2 (IT 2 = OPERASIONAL 2) dan no. 5 (ACC/FINANCE 2 = HR 2).
- **Kata kunci ada di divisi yang tidak terduga:** "customer", "pelanggan", dan "produk" ada di daftar SALES, sehingga "Customer menanyakan status pesanan" dan "Pelanggan minta refund produk" masuk SALES. Begitu juga "gaji" yang ada di daftar HR (lihat Tabel 4.4 no. 7).
- **Pencocokan substring:** kata kunci IT `wan` cocok dengan "karyawan" (+1), ditambah "update" dan "data" (+2 masing-masing). Akibatnya, "Perlu update data karyawan baru" mendapat IT 5 dan HR hanya 2.

### 3.3 Tabel 4.18: Routing multi-divisi

**Hasil klasifikasi:**

| No | Kalimat | Dokumen (utama + tambahan) | Kategori NLP | Skor | Confidence | Kata kunci cocok | Skor kategori lain | Divisi hasil mapping DB |
|---|---|---|---|---|---|---|---|---|
| 1 | "Komputer keuangan error, tidak bisa akses sistem accounting" | IT + ACC/FINANCE | **IT** | 9 | 0.90 | `komputer`, `error`, `sistem`, `akses`, `~account` | ACC/FINANCE 5, OPERASIONAL 1 | IT |
| 2 | "Laptop sales rusak, tidak bisa presentasi ke client" | IT + SALES | **IT** | 4 | 0.40 | `laptop`, `rusak` | SALES 4 | IT |
| 3 | "Customer komplain pengiriman terlambat dan barang rusak" | CUSTOMER SERVICE + OPERASIONAL | **OPERASIONAL** | 6 | 0.60 | `pengiriman`, `barang`, `terlambat` | IT 3, SALES 2, CUSTOMER SERVICE 2, HR 2 | OPERASIONAL |
| 4 | "Butuh approval direktur untuk budget IT baru" | DIREKSI/DIREKTUR + IT, ACC/FINANCE | **DIREKSI/DIREKTUR** | 4 | 0.40 | `direktur`, `approval` | ACC/FINANCE 2, IT 1 | DIREKSI/DIREKTUR |
| 5 | "Karyawan baru butuh laptop dan akses sistem HR" | HR + IT | **IT** | 7 | 0.70 | `~wan`, `laptop`, `sistem`, `akses` | HR 4 | IT |

**Cara `target_divisions` terbentuk** ([lib/ticket-routing.ts](../lib/ticket-routing.ts)): `target_divisions = unik([divisi_pembuat, ...divisi_hasil_mapping(kategori_NLP)])`. NLP hanya menghasilkan **satu** kategori, dan mapping-nya 1:1. Jadi isinya paling banyak **2 divisi**, dan "divisi tambahan" selalu berarti **divisi pembuat tiket**, bukan topik kedua yang terdeteksi dari teks. Tabel di dokumen tidak mencantumkan divisi pembuat, jadi semua kemungkinannya ditulis di bawah:

| No | Divisi NLP | Pembuat dari divisi yang sama | Pembuat dari divisi lain *D* | Divisi pembuat yang dibutuhkan agar hasil = dokumen | Bisa sama dengan dokumen? |
|---|---|---|---|---|---|
| 1 | IT | `["IT"]` (tanpa approval) | `["D", "IT"]` (role user → approval `pending`) | ACC/FINANCE | Ya, kalau pembuatnya dari ACC/FINANCE |
| 2 | IT | `["IT"]` (tanpa approval) | `["D", "IT"]` (role user → approval `pending`) | SALES | Ya, kalau pembuatnya dari SALES |
| 3 | OPERASIONAL | `["OPERASIONAL"]` (tanpa approval) | `["D", "OPERASIONAL"]` (role user → approval `pending`) | CUSTOMER SERVICE | Sebagian: isi `target_divisions` bisa sama, tetapi kategori NLP-nya OPERASIONAL, bukan CUSTOMER SERVICE |
| 4 | DIREKSI/DIREKTUR | `["DIREKSI/DIREKTUR"]` (tanpa approval) | `["D", "DIREKSI/DIREKTUR"]` (role user → approval `pending`) | — | **Tidak mungkin**: `target_divisions` paling banyak berisi 2 divisi (pembuat + 1 hasil NLP) |
| 5 | IT | `["IT"]` (tanpa approval) | `["D", "IT"]` (role user → approval `pending`) | HR | Ya, kalau pembuatnya dari HR |

Kalau pembuatnya ber-role `user` dan divisinya berbeda dari divisi NLP, tiket berstatus `approval_status = 'pending'` dan **belum** diteruskan ke divisi NLP sampai disetujui admin divisi asal atau super admin. Tiket yang dibuat admin atau super admin langsung `not_required`.

### 3.4 Tabel 4.19: Edge cases

| No | Input | Hasil di dokumen | Kategori sebenarnya | Skor | Confidence | method | Kata kunci cocok | Divisi hasil mapping DB |
|---|---|---|---|---|---|---|---|---|
| 1 | "laptop rusak" | IT (0.65) | **IT** | 4 | 0.40 | `keyword_matching` | `laptop`, `rusak` | IT |
| 2 | "butuh bantuan" | UMUM (0.45) | **General** | 0.6 | 0.06 | `keyword_matching` | `bantuan` | GENERAL |
| 3 | "printer not working, tolong dibantu" | IT (0.78) | **IT** | 2 | 0.20 | `keyword_matching` | `printer` | IT |
| 4 | "komputr sya eror" | IT (0.71) | **General** | 0 | 0.00 | `no_match_found` | — | GENERAL |
| 5 | Deskripsi 500+ karakter | Sesuai konteks (0.85) | *tidak diuji* | — | — | — | — | — |

- Baris 2: hasil `General` didapat dari kata kunci General "bantuan" (2 × 0.3 = 0.6), bukan dari aturan fallback. Labelnya `General`/`GENERAL`. Kata "UMUM" tidak ada di sistem.
- Baris 4: tidak ada penanganan typo. "komputr" dan "eror" tidak cocok dengan kata kunci apa pun, jadi hasilnya `General` dengan `no_match_found`, bukan IT.
- Baris 5: dokumen tidak mencantumkan teks 500+ karakter yang dipakai, jadi tidak bisa diuji ulang. Tidak ada batas panjang teks di kode. Kolom `description` bertipe TEXT.

---

## 4. Kode White Box

Kode di bawah adalah kode asli yang diringkas: log `console.log` dan komentar dibuang, logika tidak diubah.

### 4.1 Login: [app/api/auth/login/route.ts](../app/api/auth/login/route.ts)

```typescript
export async function POST(request: NextRequest) {
  try {
    const { email, password } = await request.json()
    if (!email || !password)
      return NextResponse.json({ error: "Email and password required" }, { status: 400 })

    const users = await query(
      "SELECT id, name, password, role, division, is_active FROM users WHERE email = ?", [email])
    if (!Array.isArray(users) || users.length === 0)
      return NextResponse.json({ error: "Invalid credentials" }, { status: 401 })

    const user = users[0] as any
    if (!user.is_active || user.is_active === 0 || user.is_active === false)
      return NextResponse.json(
        { error: "Akun Anda telah dinonaktifkan. Silakan hubungi administrator." }, { status: 403 })

    const passwordMatch = await verifyPassword(password, user.password)   // bcryptjs.compare
    if (!passwordMatch)
      return NextResponse.json({ error: "Invalid credentials" }, { status: 401 })

    const token = generateToken(user.id, user.role)   // jwt.sign({ userId, role }, JWT_SECRET, { expiresIn: "7d" })
    return NextResponse.json({ message: "Login successful", token, userId: user.id,
      role: user.role, userName: user.name, division: user.division }, { status: 200 })
  } catch (error) {
    return NextResponse.json({ error: "Internal server error" }, { status: 500 })
  }
}
```

Status akun diperiksa **sebelum** password. Akun nonaktif mendapat pesan "dinonaktifkan" walaupun password-nya salah.

### 4.2 POST tiket: [app/api/tickets/route.ts](../app/api/tickets/route.ts)

```typescript
export async function POST(request: NextRequest) {
  try {
    const token = request.headers.get("authorization")?.replace("Bearer ", "")
    if (!token) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
    const decoded = verifyToken(token)
    if (!decoded) return NextResponse.json({ error: "Invalid token" }, { status: 401 })

    // body JSON atau multipart: title, description, imageUserUrl, urgency
    if (!title || !description)
      return NextResponse.json({ error: "Title and description required" }, { status: 400 })

    const userInfo = await query("SELECT name, division, role FROM users WHERE id = ?", [decoded.userId])
    if (!userInfo || userInfo.length === 0)
      return NextResponse.json({ error: "User not found" }, { status: 404 })
    const userDivision = user.division || 'GENERAL'

    let nlpCategory = 'General', nlpConfidence = 0, nlpKeywords = null
    try {
      const nlpResult = classify(`${title} ${description}`)
      nlpCategory = nlpResult.category || 'General'
      nlpConfidence = typeof nlpResult.confidence === "number" ? nlpResult.confidence : 0
      if (Array.isArray(nlpResult.matched_keywords)) nlpKeywords = JSON.stringify(nlpResult.matched_keywords)
    } catch (nlpError) { /* tetap lanjut dengan General */ }

    let urgency = 'medium'
    try {
      urgency = (requestedUrgency && isValidUrgency(requestedUrgency))
        ? requestedUrgency
        : classifyUrgency(`${title} ${description}`).urgency
    } catch {}

    const routing = await getTicketRoutingDivisions(userDivision, nlpCategory)
    const crossDivisionTargets = routing.nlpDivisions.filter(d => d !== userDivision)
    const approvalStatus = creatorRole === 'user' && crossDivisionTargets.length > 0 ? 'pending' : 'not_required'
    const isImmediate = approvalStatus === 'not_required'
    const slaHours = getSlaHours(urgency)

    const result = await query(
      `INSERT INTO tickets (id_user, title, description, image_user_url, user_division, nlp_category,
         target_divisions, nlp_confidence, nlp_keywords, urgency, deadline_at, status, approval_status)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ${isImmediate ? 'DATE_ADD(NOW(), INTERVAL ? HOUR)' : 'NULL'}, 'new', ?)`,
      [decoded.userId, title, description, imageUserUrl, userDivision, nlpCategory,
       JSON.stringify(routing.allDivisions), nlpConfidence, nlpKeywords, urgency,
       ...(isImmediate ? [slaHours] : []), approvalStatus])
    const ticketId = result.insertId

    try {
      approvalStatus === 'pending'
        ? await createOriginApprovalRequestNotifications(ticketId, decoded.userId, userDivision,
            nlpCategory, title, userName, crossDivisionTargets)
        : await createTicketNotifications(ticketId, decoded.userId, userDivision, nlpCategory, title, userName)
    } catch { /* gagal notifikasi tidak membatalkan tiket */ }

    return NextResponse.json({ message: "Ticket created", ticketId,
      routing: { userDivision, nlpCategory, targetDivisions: routing.allDivisions },
      approvalStatus, urgency, deadlineAt }, { status: 201 })
  } catch (error) {
    return NextResponse.json({ error: "Internal server error" }, { status: 500 })
  }
}
```

### 4.3 Classify: [lib/nlp-classifier.ts](../lib/nlp-classifier.ts)

```typescript
function calculateScore(text, keywords, weight): [number, string[]] {
  const processed = preprocessText(text)
  const words = new Set(processed.split(" "))
  let score = 0; const matched = []
  for (const keyword of keywords) {
    const kw = preprocessText(keyword)
    if (kw.split(" ").length > 1) {
      if (processed.includes(kw)) { score += 3.0 * weight; matched.push(keyword) }
    } else if (words.has(kw)) { score += 2.0 * weight; matched.push(keyword) }
    else if ([...words].some(w => w.includes(kw))) { score += 1.0 * weight; matched.push(`~${keyword}`) }
  }
  return [score, [...new Set(matched)]]
}

export function classify(text) {
  if (!text?.trim()) return { category: "General", confidence: 0, matched_keywords: [], all_scores: {}, method: "empty_input" }
  const results = {}
  for (const [category, config] of Object.entries(CATEGORIES)) {
    const [score, matched] = calculateScore(text, config.keywords, config.weight)
    results[category] = { score, matched }
  }
  const [bestCategory, bestData] = Object.entries(results).reduce((a, b) => b[1].score > a[1].score ? b : a)
  const allScores = /* skor tiap kategori, dibulatkan 2 desimal */
  if (bestData.score === 0)
    return { category: "General", confidence: 0, matched_keywords: [], all_scores: allScores, method: "no_match_found" }
  return { category: bestCategory, confidence: Math.round(Math.min(bestData.score / 10, 1) * 100) / 100,
           matched_keywords: bestData.matched.slice(0, 10), all_scores: allScores, method: "keyword_matching" }
}
```

Isi lengkap file ada di bagian 2.8.

### 4.4 Routing divisi: [lib/ticket-routing.ts](../lib/ticket-routing.ts)

```typescript
export async function getTargetDivisionsByCategory(nlpCategory: string): Promise<string[]> {
  try {
    const mappings = await query(
      `SELECT target_division FROM category_division_mapping WHERE nlp_category = ? AND is_active = TRUE`, [nlpCategory])
    if (mappings.length === 0) {
      const divisionCheck = await query(
        `SELECT DISTINCT division FROM users WHERE division = ? AND is_active = TRUE`, [nlpCategory])
      if (divisionCheck.length > 0) return [nlpCategory]   // fallback 1: kategori = nama divisi
      return ['GENERAL']                                   // fallback 2
    }
    return mappings.map(m => m.target_division)
  } catch (error) {
    return ['GENERAL']
  }
}

export async function getTicketRoutingDivisions(userDivision: string, nlpCategory: string) {
  const nlpDivisions = await getTargetDivisionsByCategory(nlpCategory)
  const allDivisions = Array.from(new Set([userDivision, ...nlpDivisions]))
  return { userDivision, nlpDivisions, allDivisions }
}
```

Karena isi `category_division_mapping` lengkap untuk 8 kategori (bagian 1.3), kedua fallback tidak pernah terpakai pada data sekarang.

### 4.5 Pembuatan notifikasi: [lib/ticket-routing.ts](../lib/ticket-routing.ts)

```typescript
export async function getAdminsForTicket(userDivision, nlpCategory) {
  const routing = await getTicketRoutingDivisions(userDivision, nlpCategory)
  const admins = []
  // 1. admin divisi pembuat
  for (const a of await query(`SELECT id, name, email, division, role FROM users
      WHERE role = 'admin' AND division = ? AND is_active = TRUE`, [userDivision]))
    admins.push({ ...a, notification_reason: 'user_division' })
  // 2. admin divisi hasil NLP (kecuali divisi pembuat, tanpa duplikat)
  for (const division of routing.nlpDivisions) {
    if (division === userDivision) continue
    for (const a of await query(`... WHERE role = 'admin' AND division = ? AND is_active = TRUE`, [division]))
      if (!admins.find(x => x.id === a.id)) admins.push({ ...a, notification_reason: 'nlp_category' })
  }
  // 3. semua super admin aktif
  for (const a of await query(`... WHERE role = 'super_admin' AND is_active = TRUE`))
    if (!admins.find(x => x.id === a.id)) admins.push({ ...a, notification_reason: 'super_admin' })
  return admins
}

export async function getUsersForTicket(userDivision, nlpCategory, ticketCreatorId) {
  const routing = await getTicketRoutingDivisions(userDivision, nlpCategory)
  const users = []
  for (const division of routing.nlpDivisions)
    for (const u of await query(`SELECT id, name, email, division, role FROM users
        WHERE role = 'user' AND division = ? AND is_active = TRUE AND id != ?`, [division, ticketCreatorId]))
      if (!users.find(x => x.id === u.id)) users.push({ ...u, notification_reason: 'target_division' })
  return users
}

export async function createTicketNotifications(ticketId, userId, userDivision, nlpCategory, title, userName) {
  try {
    const admins = await getAdminsForTicket(userDivision, nlpCategory)
    const users = await getUsersForTicket(userDivision, nlpCategory, userId)
    let notificationCount = 0
    for (const admin of admins) {
      let message = `Tiket baru dari ${userName} (${userDivision})`
      if (admin.notification_reason === 'nlp_category') message += ` - Kategori: ${nlpCategory}`
      else if (admin.notification_reason === 'user_division') message += ` - User dari divisi Anda`
      else if (admin.notification_reason === 'super_admin') message += ` - Kategori: ${nlpCategory}`
      await query(`INSERT INTO notifications (id_admin, id_ticket, id_user, title, message, notification_reason, is_read)
                   VALUES (?, ?, ?, ?, ?, ?, ?)`, [admin.id, ticketId, userId, title, message, admin.notification_reason, false])
      notificationCount++
    }
    for (const user of users) {
      await query(`INSERT INTO user_notifications (id_user, id_ticket, ticket_title, message, type, is_read)
                   VALUES (?, ?, ?, ?, ?, ?)`, [user.id, ticketId, title,
        `Tiket baru untuk divisi ${user.division} dari ${userName} (${userDivision}) - Kategori: ${nlpCategory}`,
        'new_ticket', false])
      notificationCount++
    }
    return notificationCount
  } catch (error) {
    return 0
  }
}

export async function createOriginApprovalRequestNotifications(ticketId, userId, userDivision, nlpCategory,
                                                               title, userName, targetDivisions) {
  try {
    const originAdmins = await query(`SELECT id, name FROM users WHERE role = 'admin' AND division = ? AND is_active = TRUE`, [userDivision])
    const superAdmins  = await query(`SELECT id, name FROM users WHERE role = 'super_admin' AND is_active = TRUE`)
    const message = `Tiket baru dari ${userName} menunggu persetujuan Anda untuk diteruskan ke divisi ${targetDivisions.join(', ')} (Kategori: ${nlpCategory})`
    let notificationCount = 0
    for (const admin of [...originAdmins, ...superAdmins]) {
      await query(`INSERT INTO notifications (id_admin, id_ticket, id_user, title, message, notification_reason, is_read)
                   VALUES (?, ?, ?, ?, ?, 'approval_pending', FALSE)`, [admin.id, ticketId, userId, title, message])
      notificationCount++
    }
    return notificationCount
  } catch (error) {
    return 0
  }
}
```

---

## 5. Cek Black Box (Tabel 4.1–4.16)

Keterangan kolom **Ada?**: **Ya** = fitur dan perilakunya ada. **Beda** = fiturnya ada, tetapi pesan atau perilakunya berbeda dari dokumen. **Tidak** = fiturnya tidak ada.

Validasi "required" dan `type="email"` di form login/registrasi ditangani **browser**. Teks pesannya mengikuti bahasa browser (contoh Chrome berbahasa Inggris: "Please fill out this field."), bukan teks dari aplikasi.

### Tabel 4.1 Login ([app/login/page.tsx](../app/login/page.tsx), [app/api/auth/login/route.ts](../app/api/auth/login/route.ts))

| No | Skenario | Ada? | Perilaku / pesan sebenarnya |
|---|---|---|---|
| 1 | Login data valid | Ya | Token dan data sesi disimpan di `localStorage`. Redirect sesuai role: user → `/dashboard`, admin → `/admin/dashboard` (diteruskan ke `/admin/dashboard/analytics`), super_admin → `/super-admin/dashboard` (diteruskan ke `/super-admin/dashboard/monitoring`). |
| 2 | Email kosong | Beda | Input `required`, jadi request tidak terkirim dan browser menampilkan pesan bawaannya. Kalau API dipanggil langsung: `"Email and password required"`. Teks "Email harus diisi" tidak ada di kode. |
| 3 | Password kosong | Beda | Sama dengan no. 2. Teks "Password harus diisi" tidak ada di kode. |
| 4 | Email tidak terdaftar | Beda | `"Invalid credentials"` (HTTP 401). |
| 5 | Password salah | Beda | `"Invalid credentials"` (HTTP 401). |
| 6 | Akun nonaktif | Beda | `"Akun Anda telah dinonaktifkan. Silakan hubungi administrator."` (HTTP 403). |
| 7 | Format email tidak valid | Beda | Input `type="email"`, jadi browser yang menolak dengan pesan bawaannya. Server tidak memvalidasi format email saat login. Teks "Format email tidak valid" tidak ada di kode. |

Pesan lain: kalau request gagal di sisi browser, muncul `"An error occurred. Please try again."`. Kalau server tidak mengirim pesan error, muncul `"Login failed"`.

### Tabel 4.2 Registrasi ([app/register/page.tsx](../app/register/page.tsx), [app/api/auth/register/route.ts](../app/api/auth/register/route.ts))

| No | Skenario | Ada? | Perilaku / pesan sebenarnya |
|---|---|---|---|
| 1 | Data lengkap | Beda | Akun dibuat dengan role `user`, **langsung login otomatis** (token disimpan), lalu redirect ke `/dashboard`. Tidak ada pesan sukses yang ditampilkan. |
| 2 | Email sudah terdaftar | Beda | `"Email already registered"` (HTTP 400). |
| 3 | Password < 6 karakter | **Tidak** | Registrasi tidak memeriksa panjang password, baik di form maupun di API. Password "12345" diterima. Validasi minimal 6 karakter hanya ada di ganti password dan di tambah/edit user oleh super admin. |
| 4 | Tanpa pilih divisi | Beda | Form: `"Please select a division"`. API: `"Missing required fields"`. Kalau divisinya tidak ada di daftar: `"Invalid division selected"`. |
| 5 | Nama kosong | Beda | Input `required`, jadi browser yang menolak. API: `"Missing required fields"`. |

Validasi tambahan: kalau password dan konfirmasi password berbeda, muncul `"Passwords do not match"`.

### Tabel 4.3 Logout ([hooks/useSession.ts](../hooks/useSession.ts))

| No | Skenario | Ada? | Perilaku / pesan sebenarnya |
|---|---|---|---|
| 1 | Klik Logout | Ya | Semua kunci sesi dihapus dari `localStorage`, lalu `router.push("/login")`. Tidak ada pesan. Token JWT tidak dicabut di server (tidak ada blacklist), dan tidak ada endpoint logout. |
| 2 | Akses dashboard setelah logout | Ya | Layout dashboard memeriksa sesi di browser, lalu `router.replace("/login")`. Tidak ada `middleware.ts`, jadi perlindungan halaman hanya ada di sisi client. API tetap memeriksa token. |
| 3 | Timeout 30 menit | Ya | `SESSION_TIMEOUT = 30 menit` tanpa aktivitas (`mousedown`, `keydown`, `scroll`, `touchstart`). Logout otomatis dengan pesan di halaman login: `"Sesi Anda telah berakhir karena tidak ada aktivitas."`. Kalau kedaluwarsa terdeteksi saat pengecekan berkala tiap 60 detik atau saat tab aktif lagi: `"Sesi Anda telah berakhir. Silakan login kembali."`. Masa berlaku JWT sendiri 7 hari. |

### Tabel 4.4 Buat Tiket (User) ([components/ticket-form.tsx](../components/ticket-form.tsx))

| No | Skenario | Ada? | Perilaku / pesan sebenarnya |
|---|---|---|---|
| 1 | Data lengkap | Ya | Tiket dibuat, kategori diklasifikasi dari judul+deskripsi, dan urgensi ikut ditentukan. Pesan: `"Tiket berhasil dibuat!"`. Kalau tiket lintas divisi dari role user, statusnya `pending` approval (lihat bagian 6). |
| 2 | Tanpa judul | Beda | Input `required`, jadi browser yang menolak. API: `"Title and description required"`. |
| 3 | Tanpa deskripsi | Beda | Sama dengan no. 2. |
| 4 | Upload JPG/PNG | Ya | Lewat `POST /api/upload` (`type=user_report`). Harus gambar, maksimal 5 MB. Lokasi simpan: lokal `public/uploads` atau Vercel Blob. Ada pratinjau. |
| 5 | Upload PDF | Beda | Pesan: `"File harus berupa gambar"` (dicek di browser dan di API). Input file memakai `accept="image/*"`. |
| 6–8 | Klasifikasi NLP | Sebagian | Lihat bagian 3.1: "Gaji bulan ini belum masuk" diklasifikasi **HR**, bukan ACC/FINANCE. |

### Tabel 4.5 Lihat Tiket (User) ([app/dashboard/my-tickets/page.tsx](../app/dashboard/my-tickets/page.tsx))

| No | Skenario | Ada? | Perilaku / pesan sebenarnya |
|---|---|---|---|
| 1 | Daftar tiket keluar | Ya | Menu "Tiket Saya", tab "Tiket Keluar": tiket yang dibuat user sendiri. |
| 2 | Daftar tiket masuk | Ya | Tab "Tiket Masuk" berisi tiket buatan orang lain yang `target_divisions`-nya memuat divisi user. Karena divisi pembuat selalu masuk `target_divisions`, **semua tiket rekan sedivisi** ikut muncul di sini, termasuk yang masih `pending`. Tiket dari divisi lain baru muncul setelah `approved`/`not_required`. |
| 3 | Detail tiket | Ya | Modal detail: info tiket, badge approval/urgensi/deadline, riwayat tanggapan. |
| 4 | Filter status | **Tidak** | Tidak ada filter status maupun pencarian di halaman user. |

### Tabel 4.6 Komentar Tiket (User) ([components/ticket-detail-modal.tsx](../components/ticket-detail-modal.tsx), [app/api/tickets/[id]/comments/route.ts](../app/api/tickets/[id]/comments/route.ts))

| No | Skenario | Ada? | Perilaku / pesan sebenarnya |
|---|---|---|---|
| 1 | Tambah komentar | Ya | Bagian "Tambah Tanggapan" (pilih status + komentar + foto opsional). |
| 2 | Komentar kosong | Beda | Kalau komentar kosong **dan** tidak ada foto, muncul alert `"Mohon isi komentar atau upload bukti foto"`. Kalau ada foto tanpa teks, komentar tersimpan dengan teks `"Mengirim bukti foto"`. |
| 3 | Komentar + gambar | Ya | `accept="image/*"` di browser. Server tidak memeriksa tipe atau ukuran file lampiran komentar. |

Batasan: komentar ditolak kalau tiket `closed` (`"Tiket sudah ditutup dan tidak dapat menerima tanggapan lagi"`), `pending` (`"Tiket masih menunggu persetujuan admin divisi asal"`), atau `rejected` (`"Tiket ini telah ditolak dan tidak dapat menerima tanggapan lagi"`).

### Tabel 4.7 Profil User ([components/user-profile-modal.tsx](../components/user-profile-modal.tsx))

| No | Skenario | Ada? | Perilaku / pesan sebenarnya |
|---|---|---|---|
| 1 | Lihat profil | Ya | Tombol "Profil" di sidebar membuka modal (bukan halaman terpisah). Isinya nama, divisi, email, tanggal bergabung, dan foto. |
| 2 | Update nama | Ya | Field "Nama Pengguna", minimal 3 karakter (`"Username harus minimal 3 karakter"`). **Divisi juga bisa diubah sendiri** oleh pengguna di modal ini. |
| 3 | Update foto | Ya | Ada crop (react-easy-crop). Harus gambar (`"File harus berupa gambar"`), maksimal 5 MB (`"Ukuran file maksimal 5MB"`). |
| 4 | Ganti password | Ya | Password baru minimal 6 karakter (`"Password baru harus minimal 6 karakter"`). Konfirmasi harus sama (`"Password tidak cocok"`). Semua field wajib (`"Semua field harus diisi"`). |
| 5 | Password lama salah | Ya | `"Password saat ini tidak valid"`. |

### Tabel 4.8 Notifikasi User ([components/user-notifications-panel.tsx](../components/user-notifications-panel.tsx))

| No | Skenario | Ada? | Perilaku / pesan sebenarnya |
|---|---|---|---|
| 1 | Lihat notifikasi | Ya | Tombol "Notifikasi" di sidebar membuka panel, maksimal 50 notifikasi terbaru. |
| 2 | Badge tiket baru | Ya | Jumlah belum dibaca diperbarui tiap 30 detik. Badge menampilkan angka **maksimal "9"**: kalau lebih dari 9, tetap tertulis "9", bukan "9+". |
| 3 | Tandai dibaca | Ya | Klik notifikasi menandainya dibaca. Ada juga tombol tandai semua dibaca. |
| 4 | Klik → detail tiket | Ya | Panel ditutup dan detail tiket dibuka. |

### Tabel 4.9 Dashboard Admin ([components/admin-stats.tsx](../components/admin-stats.tsx))

| No | Skenario | Ada? | Perilaku / pesan sebenarnya |
|---|---|---|---|
| 1 | Statistik Total/Baru/Diproses/Selesai | Beda | Kartu yang ada hanya **"Total Tiket"** dan **"Total User"**. Jumlah per status hanya terlihat di grafik pie "Tiket per Status". |
| 2 | Grafik | Ya | Halaman Analytics (halaman awal admin): pie "Tiket per Status" dan bar "Tiket per Kategori". |
| 3 | Filter periode | **Tidak** | Tidak ada filter tanggal atau periode. |

### Tabel 4.10 Kelola Tiket (Admin) ([app/admin/dashboard/tickets/page.tsx](../app/admin/dashboard/tickets/page.tsx))

| No | Skenario | Ada? | Perilaku / pesan sebenarnya |
|---|---|---|---|
| 1 | Lihat tiket divisi | Ya | Menu "Kelola Tiket", tab "Tiket Keluar"/"Tiket Masuk". Isinya tiket dari divisi admin dan tiket yang ditujukan ke divisinya (yang lintas divisi hanya setelah disetujui). |
| 2 | Ubah ke "Diproses" | Ya | Lewat "Tambah Tanggapan" → Status "In Progress". Pembuat mendapat notifikasi `Status tiket diubah menjadi "Sedang Diproses" oleh <nama>`. |
| 3 | Ubah ke "Selesai" + balasan | Ya | Status "Resolved" + komentar. Notifikasi: `"Tiket Anda telah diselesaikan oleh <nama>"`. |
| 4 | Ubah ke "Ditutup" | **Tidak** | Admin tidak bisa menutup tiket orang lain. Opsi "Closed" hanya muncul untuk pembuat tiket. API menolak dengan `"Hanya pembuat ticket yang dapat menutup ticket ini"` (403). |
| 5 | Tambah balasan | Ya | Notifikasi ke pembuat: `"<nama> merespons tiket Anda"`. |
| 6 | Upload gambar bukti | Ya | Sebagai lampiran tanggapan. Kolom `image_admin_url` lewat PATCH tidak dipakai UI. |
| 7 | Filter status | **Tidak** | Tidak ada filter di halaman admin. |
| 8 | Cari tiket | **Tidak** | Tidak ada pencarian di halaman admin. |

Fitur admin yang ada tetapi tidak tercantum di tabel: approve/reject tiket lintas divisi dari divisinya, dan ubah urgensi tiket.

### Tabel 4.11 Buat Tiket (Admin)

| No | Skenario | Ada? | Perilaku / pesan sebenarnya |
|---|---|---|---|
| 1 | Admin membuat tiket | Ya | Menu "Buat Tiket", memakai form yang sama dengan user. |
| 2 | Tiket ke divisi lain | Ya | Ditentukan NLP. Tiket dari admin **tidak perlu approval** dan langsung diteruskan. |

### Tabel 4.12 Export Laporan (Admin) ([components/admin-report.tsx](../components/admin-report.tsx))

| No | Skenario | Ada? | Perilaku / pesan sebenarnya |
|---|---|---|---|
| 1 | Export Excel | Ya | Kartu "Export Laporan Tiket" di Analytics. File `.xlsx` dibuat di server dengan ExcelJS. Isinya tiket dari atau untuk divisi admin. |
| 2 | Export PDF | Ya | Server mengirim JSON, lalu PDF dibuat **di browser** dengan jsPDF + jspdf-autotable. |
| 3 | Filter tanggal | **Tidak** | Tidak ada filter tanggal untuk admin. |
| 4 | Filter status | Ya | Pilihan: Semua Tiket / Tiket Baru / Tiket Proses / Tiket Selesai. Tidak ada pilihan "Ditutup". |

### Tabel 4.13 Division Monitoring (Super Admin) ([components/division-monitoring-dashboard.tsx](../components/division-monitoring-dashboard.tsx))

| No | Skenario | Ada? | Perilaku / pesan sebenarnya |
|---|---|---|---|
| 1 | Statistik semua divisi | Ya | Kartu: Total Tiket, Baru, Dalam Proses, Selesai, Ditutup. Ada juga kartu "Statistik per Divisi". |
| 2 | Grafik per divisi | Ya | Bar "Tiket per Divisi" (berdasarkan divisi asal). |
| 3 | Grafik per kategori NLP | **Tidak** | Grafik yang ada hanya pie "Distribusi Status Tiket" dan bar "Tiket per Divisi". |
| 4 | Filter divisi | Ya | Klik kartu divisi, atau pilih di dropdown "10 Tiket Terbaru". |

### Tabel 4.14 All Tickets (Super Admin) ([components/super-admin-tickets-panel.tsx](../components/super-admin-tickets-panel.tsx))

| No | Skenario | Ada? | Perilaku / pesan sebenarnya |
|---|---|---|---|
| 1 | Lihat semua tiket | Ya | Kartu: Total Tickets, New, In Progress, Resolved. Daftar "All Tickets (n)". |
| 2 | Filter divisi | Ya | Dropdown Division. |
| 3 | Filter kategori NLP | Ya | Dropdown Category. |
| 4 | Filter status | Ya | Dropdown Status (termasuk Closed). Ada juga Search dan rentang tanggal. |
| 5 | Hapus tiket | Ya | **Hapus permanen**: komentar, notifikasi, dan tiketnya dihapus. Pesan API: `"Tiket berhasil dihapus"`. Hanya super admin (`"Hanya Super Admin yang dapat menghapus tiket"`). |
| 6 | Detail tiket | Ya | Modal detail. |
| 7 | Galeri gambar | Ya | Galeri gambar di bagian bawah halaman. |

### Tabel 4.15 User Management (Super Admin) ([components/super-admin-user-management.tsx](../components/super-admin-user-management.tsx))

| No | Skenario | Ada? | Perilaku / pesan sebenarnya |
|---|---|---|---|
| 1 | Daftar user + statistik | Ya | Kartu: Total Users, Active, Inactive, Super Admins, Admins, Users. |
| 2 | Tambah user | Ya | Field: Name, Email, Password (min 6), Division, Role. Toast `"User created successfully"`. |
| 3 | Email duplikat | Ya | `"Email already exists"` (409). |
| 4 | Edit user | Ya | Name, Email, Division, Role, New Password (opsional). |
| 5 | Ubah role | Ya | Lewat dialog edit. |
| 6 | Nonaktifkan user | Ya | Tombol "Nonaktifkan" (ikon `UserX`) → `DELETE /api/super-admin/users` → `is_active = FALSE`. Toast `"User berhasil dinonaktifkan"`. User itu tidak bisa login (pesan di 4.1 no. 6). Super admin terakhir tidak bisa dinonaktifkan (`"Cannot delete the last super admin"`). |
| 7 | Aktifkan kembali | **Tidak** | Tidak ada tombol, dan API `PATCH` tidak menerima `is_active`. |
| 8 | Hapus user | **Tidak** | Tidak ada hapus permanen. Satu-satunya aksi adalah nonaktifkan (no. 6). |
| 9 | Filter role | Ya | All Roles / Super Admin / Admin / User. |
| 10 | Filter divisi | Ya | All Divisions + daftar divisi. |
| 11 | Filter status | Ya | All Status / Active / Inactive. |
| 12 | Cari user | Ya | Search berdasarkan nama atau email. |

### Tabel 4.16 Export Super Admin ([app/api/tickets/export/route.ts](../app/api/tickets/export/route.ts))

| No | Skenario | Ada? | Perilaku / pesan sebenarnya |
|---|---|---|---|
| 1 | Excel tanpa filter | Ya | Semua tiket, ExcelJS di server. |
| 2 | PDF tanpa filter | Ya | Server mengirim JSON, PDF dibuat di browser dengan jsPDF. |
| 3 | Multiple filter | Ya | Filter yang dikirim: kategori NLP, divisi (divisi **pembuat**), status, tanggal mulai, dan tanggal akhir (`DATE(created_at)`). Search tidak ikut ke export. |

---

## 6. Hak Akses

| Aksi | User | Admin | Super Admin |
|---|---|---|---|
| Buat tiket | Ya. Lintas divisi → `pending` approval | Ya, langsung diteruskan | Ya, langsung diteruskan |
| Lihat tiket | Tiket sendiri, tiket dari divisinya, tiket ke divisinya (setelah approved/not_required) | Tiket dari divisinya, tiket ke divisinya (setelah approved/not_required) | Semua |
| Ubah status (new / in_progress / resolved) | **Ya**, lewat "Tambah Tanggapan" pada tiket yang bisa diaksesnya, termasuk tiket sendiri dan tiket masuk ke divisinya | Ya, tiket dari/ke divisinya | Ya, semua |
| Tutup tiket (closed) | Hanya kalau ia **pembuat** tiket | Hanya tiket buatannya sendiri | Hanya tiket buatannya sendiri |
| Override kategori NLP | Tidak | **Tidak ada fiturnya** | **Tidak ada fiturnya** |
| Ubah urgensi | Tidak (hanya memilih saat membuat tiket) | Ya, tiket dari/ke divisinya | Ya |
| Approve / reject tiket lintas divisi | Tidak | Hanya tiket dari **divisi asalnya** | Semua tiket `pending` |
| Komentar / tanggapan | Ya (kecuali tiket closed/pending/rejected) | Ya | Ya |
| Export | Tidak | Excel/PDF tiket divisinya, filter status | Excel/PDF semua tiket, filter kategori/divisi/status/tanggal |
| Hapus tiket | Tidak | Tidak | Ya (permanen) |
| Kelola user (tambah/edit/role/nonaktifkan) | Tidak | Tidak | Ya (tidak bisa mengaktifkan kembali) |
| Ubah profil sendiri (nama, divisi, foto, password) | Ya | Ya | Ya |

Catatan:

- Fungsi `canOverrideNLP` di [lib/rbac.ts](../lib/rbac.ts) ada, tetapi tidak dipanggil di mana pun.
- `PATCH /api/tickets/[id]` hanya untuk admin/super admin. Dari UI, endpoint ini hanya dipakai untuk mengubah urgensi. Perubahan status di UI selalu lewat `POST /api/tickets/[id]/comments`.

---

## 7. API

### 7.1 Daftar endpoint

| Endpoint | Method | Akses | Fungsi |
|---|---|---|---|
| `/api/auth/login` | POST | publik | Login, mengembalikan JWT |
| `/api/auth/register` | POST | publik | Registrasi (role `user`), mengembalikan JWT |
| `/api/tickets` | GET | semua role | Daftar tiket sesuai role |
| `/api/tickets` | POST | semua role | Buat tiket + NLP + routing + notifikasi |
| `/api/tickets/[id]` | GET | sesuai akses | Detail tiket |
| `/api/tickets/[id]` | PATCH | admin, super_admin | Ubah status/category/admin_notes/imageAdminUrl/urgency |
| `/api/tickets/[id]` | DELETE | super_admin | Hapus tiket permanen |
| `/api/tickets/[id]/comments` | GET, POST | sesuai akses | Riwayat dan tambah tanggapan (+ ubah status, lampiran) |
| `/api/tickets/[id]/approval` | PATCH | admin divisi asal, super_admin | `{action: "approve" \| "reject", reason}` |
| `/api/tickets/export` | GET | super_admin | Export (`format=excel\|pdf`, filter) |
| `/api/nlp/classify` | POST | login | Saran kategori + urgensi |
| `/api/upload` | POST | login | Upload gambar (`user_report` / `admin_resolution`) |
| `/api/user/profile` | GET, PATCH | login | Profil sendiri (nama, divisi) |
| `/api/user/profile-image` | POST | login | Foto profil |
| `/api/user/change-password` | POST | login | Ganti password |
| `/api/user/notifications` | GET, PATCH | login | Notifikasi user (50 terbaru), tandai dibaca |
| `/api/user/notifications/mark-all-read` | PATCH | login | Tandai semua dibaca |
| `/api/admin/notifications` | GET, PATCH | admin, super_admin | Notifikasi admin (10 terbaru + jumlah belum dibaca) |
| `/api/admin/notifications/mark-all-read` | PATCH | admin, super_admin | Tandai semua dibaca |
| `/api/admin/stats` | GET | admin | Statistik divisi admin |
| `/api/admin/reports/excel` | POST | admin | Export Excel divisi admin |
| `/api/admin/reports/pdf` | POST | admin | Data JSON untuk PDF divisi admin |
| `/api/admin/tickets-images` | GET | admin | Galeri gambar divisi |
| `/api/super-admin/tickets-images` | GET | super_admin | Galeri gambar semua tiket |
| `/api/super-admin/users` | GET, POST, PATCH, DELETE | super_admin | Kelola user (DELETE = nonaktifkan) |

### 7.2 JWT dan penyimpanan token

- **Library:** `jsonwebtoken`, algoritma default HS256, secret dari `JWT_SECRET`.
- **Isi payload:** `{ userId, role }` (+ `iat`, `exp`). Masa berlaku **7 hari**.
- **Penyimpanan di browser:** `localStorage`, dengan kunci `token`, `role`, `userId`, `userName`, `division`, `lastActivity`, `sessionStart`. Tidak memakai cookie.
- **Pengiriman:** header `Authorization: Bearer <token>` di setiap request API.
- Divisi pengguna **tidak** ada di token, jadi API selalu membaca divisi dari tabel `users`.

### 7.3 Interval polling

| Yang di-polling | Interval | Lokasi |
|---|---|---|
| Jumlah notifikasi belum dibaca (badge sidebar), semua role | 30 detik | `app/*/layout.tsx` |
| Isi panel notifikasi user (saat panel terbuka) | 15 detik | `components/user-notifications-panel.tsx` |
| Isi panel notifikasi admin/super admin (saat panel terbuka) | 10 detik | `components/admin-notifications-panel.tsx` |
| Cek kedaluwarsa sesi | 60 detik | `hooks/useSession.ts` |

Tidak ada WebSocket atau Server-Sent Events.

### 7.4 Tabel notifikasi yang diisi pada tiap kejadian

`notifications` = notifikasi admin dan super admin. `user_notifications` = notifikasi role user (termasuk pembuat tiket, apa pun role-nya). `super_admin_notifications` **tidak pernah diisi**.

| Kejadian | `notifications` (reason) | `user_notifications` (type) |
|---|---|---|
| Tiket dibuat, tanpa approval | Admin divisi pembuat (`user_division`), admin divisi NLP kalau berbeda (`nlp_category`), semua super admin (`super_admin`) | User (role `user`) di divisi NLP, kecuali pembuat (`new_ticket`) |
| Tiket dibuat, perlu approval | Admin divisi pembuat + semua super admin (`approval_pending`) | — |
| Tiket disetujui | Admin divisi tujuan (`nlp_category`) | User divisi tujuan (`new_ticket`) + pembuat (`ticket_approved`) |
| Tiket ditolak | — | Pembuat (`ticket_rejected`) |
| Admin/super admin menanggapi atau mengubah status (bukan tiket miliknya) | — | Pembuat (`status_update` / `ticket_resolved` / `admin_note`) |
| User menanggapi atau mengubah status | Admin semua divisi di `target_divisions` + semua super admin (`nlp_category`) | Pembuat, kalau yang menanggapi bukan dirinya (`status_update` / `ticket_resolved` / `admin_note`) |
| `PATCH` status / admin_notes / imageAdminUrl | — | Pembuat (`status_update` / `ticket_resolved` / `admin_note` / `admin_image`) |
| `PATCH` urgensi | — | — |
| Tiket dihapus | Baris terkait dihapus | Baris terkait dihapus |

Ada temuan di notifikasi tiket disetujui: route approval mengirim **nama approver** ke parameter `userName`. Akibatnya, pesan ke divisi tujuan berbunyi "Tiket baru dari *<nama approver>* (divisi pembuat) telah disetujui…", bukan nama pembuat tiket.

---

## 8. Teknologi

| Komponen | Versi | Keterangan |
|---|---|---|
| Next.js | 15.5.9 (`^15.0.0` di package.json) | App Router, API Routes |
| React / React DOM | 19.2.3 | |
| TypeScript | 5.9.3 | |
| Node.js | v20.20.2 | Versi di mesin pengembangan. Tidak ada `engines` maupun `.nvmrc`. |
| MySQL | 8.0.46 (lokal) | Driver `mysql2` 3.16.0. Production: TiDB Cloud (kompatibel MySQL) dan Vercel, menurut komentar di `.env.example`. Koneksi production memakai SSL. |
| Tailwind CSS | 3.4.19 | + tailwindcss-animate 1.0.7, Radix UI (shadcn/ui) |
| bcryptjs | 2.4.3 | Hash password, cost 10. **Bukan** paket `bcrypt`. |
| jsonwebtoken | 9.0.3 | |
| ExcelJS | 4.4.0 | Export Excel (di server) |
| jsPDF / jspdf-autotable | 4.2.1 / 5.0.8 | Export PDF (**di browser**) |
| PDFKit | 0.17.2 | Terpasang, tetapi **tidak dipakai** di kode |
| Recharts | 3.3.0 | Grafik pie dan bar |
| @vercel/blob | 2.0.0 | Penyimpanan gambar di production (`UPLOAD_DRIVER=blob`). Di lokal, gambar disimpan ke `public/uploads`. |
| lucide-react | 0.408.0 | Ikon |
| framer-motion | 12.29.2 | Animasi |
| sonner | 2.0.7 | Toast |
| next-themes | 0.4.6 | Mode gelap/terang |
| react-easy-crop | 5.5.7 | Crop foto profil |
| date-fns | 3.6.0 | Format tanggal |
| nodemailer, @neondatabase/serverless | 7.0.11, 1.0.2 | Terpasang, tetapi **tidak dipakai** |

**XAMPP:** kode tidak bergantung pada XAMPP. Aplikasi terhubung ke MySQL mana pun lewat variabel `DB_HOST`, `DB_PORT`, dan seterusnya. XAMPP hanya disebut di [scripts/README.md](../scripts/README.md) sebagai salah satu cara menjalankan MySQL di Windows. Lingkungan pengembangan yang sekarang memakai MySQL 8 bawaan Ubuntu (WSL2), bukan XAMPP.

**Python/Flask** (`nlp_api/`, Flask 3.0.0, scikit-learn 1.2.2) ada di repo, tetapi tidak dipakai aplikasi (lihat bagian 2.1).

---

## 9. Tampilan

### 9.1 Menu tiap peran ([components/dashboard-sidebar.tsx](../components/dashboard-sidebar.tsx))

Semua peran punya bagian bawah sidebar yang sama: **Notifikasi** (dengan badge), **Profil**, dan **Logout**. Sidebar bisa diciutkan.

| Peran | Menu | Halaman awal setelah login |
|---|---|---|
| User | Dashboard, Tiket Saya | `/dashboard` |
| Admin | Analytics, Kelola Tiket, Buat Tiket | `/admin/dashboard/analytics` |
| Super Admin | Division Monitoring, All Tickets, User Management, Buat Tiket | `/super-admin/dashboard/monitoring` |

### 9.2 Form registrasi ([app/register/page.tsx](../app/register/page.tsx))

Field: **Nama**, **Email**, **Divisi** (dropdown), **Password**, **Konfirmasi Password**.

Daftar divisi ([lib/divisions.ts](../lib/divisions.ts)): IT, ACC/FINANCE, OPERASIONAL, SALES, CUSTOMER SERVICE, HR, DIREKSI/DIREKTUR. `GENERAL` tidak ada di daftar ini, dan role tidak bisa dipilih (selalu `user`).

### 9.3 Form buat tiket ([components/ticket-form.tsx](../components/ticket-form.tsx))

| Field | Keterangan |
|---|---|
| Judul | wajib |
| Deskripsi | wajib |
| Kategori yang diprediksi | badge, muncul otomatis saat mengetik (≥ 10 karakter, debounce 500 ms). Hanya informasi, tidak bisa diubah. |
| Tingkat Urgensi | dropdown Rendah / Sedang / Tinggi / Kritis, default Sedang, terisi otomatis dengan keterangan "(saran otomatis, bisa diubah)" |
| Bukti Laporan | upload gambar opsional, maksimal 5 MB |
| Tombol | "Buat Tiket" |

### 9.4 Isi dashboard

**User: Dashboard** ([app/dashboard/page.tsx](../app/dashboard/page.tsx))

- Kartu "Selamat Datang! 👋" dengan dua tombol: **Buat Tiket Baru** dan **Lihat Tiket Saya**
- Kartu "Tiket Keluar Terbaru"
- Kartu "Tiket Masuk Terbaru"
- Tidak ada grafik.

**User: Tiket Saya**

- Tombol "Buat Tiket Baru" (membuka form)
- Kartu "Tiket" dengan tab **Tiket Keluar** dan **Tiket Masuk**

**Admin: Analytics** ([components/admin-stats.tsx](../components/admin-stats.tsx))

- Kartu angka: **Total Tiket**, **Total User**
- Kartu **Export Laporan Tiket** (filter status, tombol Export PDF dan Export Excel)
- Grafik: **Tiket per Status** (pie), **Tiket per Kategori** (bar, kategori NLP)
- Daftar **Tiket Terbaru**
- Galeri gambar tiket

**Admin: Kelola Tiket**

- Kartu "Kelola Tiket" dengan tab **Tiket Keluar** dan **Tiket Masuk**
- Tanpa filter dan tanpa pencarian

**Super Admin: Division Monitoring** ([components/division-monitoring-dashboard.tsx](../components/division-monitoring-dashboard.tsx))

- Kartu angka: **Total Tiket**, **Baru**, **Dalam Proses**, **Selesai**, **Ditutup**
- Grafik: **Distribusi Status Tiket** (pie), **Tiket per Divisi** (bar, berdasarkan divisi asal)
- Kartu **Statistik per Divisi** (bisa diklik untuk filter)
- Daftar **10 Tiket Terbaru** dengan dropdown divisi

**Super Admin: All Tickets** ([components/super-admin-tickets-panel.tsx](../components/super-admin-tickets-panel.tsx))

- Kartu angka: **Total Tickets**, **New**, **In Progress**, **Resolved**
- Kartu **Filter & Export**: Search, Status, Division, Category, Dari/Sampai Tanggal, Export Excel, Export PDF
- Daftar **All Tickets (n)** dengan tombol hapus
- Galeri gambar

**Super Admin: User Management** ([components/super-admin-user-management.tsx](../components/super-admin-user-management.tsx))

- Kartu angka: **Total Users**, **Active**, **Inactive**, **Super Admins**, **Admins**, **Users**
- Filter: Search, Role, Division, Status
- Daftar user dengan tombol edit dan **Nonaktifkan**
- Dialog tambah dan edit user

Modal detail tiket (semua peran) berisi:

- badge status, approval, urgensi, dan sisa waktu/terlambat
- tombol **Setujui/Tolak** untuk yang berhak
- ubah urgensi (admin/super admin)
- riwayat tanggapan
- form **Tambah Tanggapan** (Status, Komentar/Tanggapan, Upload Bukti Foto)
