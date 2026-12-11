# Final Cek: Perbaikan, Jawaban dari Kode, dan Screenshot

Dikerjakan 5 Oktober 2026 pada aplikasi yang dijalankan lokal (`next dev`, Next.js 15.5.9, Node.js v20.20.2, MySQL 8.0.46).

Semua hasil uji di bawah berasal dari request ke server yang sedang berjalan dan dari isi database saat itu, bukan dari membaca kode saja.

---

## 1. Perbaikan bug export admin

### Masalah

Export Excel dan PDF admin memakai syarat `u.division = ? OR JSON_CONTAINS(t.target_divisions, ?)`. Akibatnya, tiket lintas divisi yang masih `pending` atau sudah `rejected` ikut terekspor ke admin divisi tujuan, padahal tiket itu tidak tampil di daftar tiketnya (`GET /api/tickets`).

### Perubahan

Syarat di kedua route sekarang sama dengan `GET /api/tickets` untuk role admin:

```sql
WHERE (
  t.user_division = ?
  OR (JSON_CONTAINS(t.target_divisions, JSON_QUOTE(?)) AND t.approval_status IN ('not_required', 'approved'))
)
```

- [app/api/admin/reports/excel/route.ts:40-43](../app/api/admin/reports/excel/route.ts#L40-L43)
- [app/api/admin/reports/pdf/route.ts:39-42](../app/api/admin/reports/pdf/route.ts#L39-L42)

Syarat divisi asal juga diganti dari `u.division` (divisi pembuat saat ini, ikut berubah kalau pembuat pindah divisi) menjadi `t.user_division` (divisi asal yang tersimpan di tiket), seperti di daftar tiket.

### Uji ulang

**Data:** data contoh di bagian 4, yaitu 15 tiket, termasuk #8 (SALES → IT, `pending`) dan #10 (CUSTOMER SERVICE → IT, `rejected`).

**Cara:** untuk setiap admin dari ketujuh divisi, skrip:
1. login;
2. mengambil daftar tiket (`GET /api/tickets`);
3. memanggil export PDF (`POST /api/admin/reports/pdf`) dan Excel (`POST /api/admin/reports/excel`) dengan status `all`.

ID di export PDF dibaca dari JSON. ID di Excel dicocokkan dari judul tiket yang tertulis di file `.xlsx`. Kolom "Aturan lama" adalah hasil query lama yang dijalankan langsung ke database yang sama, sebagai pembanding.

| Admin | Daftar tiket (`GET /api/tickets`) | Export PDF | Export Excel | Aturan lama (sebelum perbaikan) | Sama dengan daftar? |
|---|---|---|---|---|---|
| Andi Wijaya (IT) | 1, 7, 13, 14 | 1, 7, 13, 14 | 1, 7, 13, 14 | 1, 7, **8**, **10**, 13, 14: bocor #8 (`pending`) dan #10 (`rejected`) | ✅ |
| Sari Lestari (ACC/FINANCE) | 3, 9 | 3, 9 | 3, 9 | 3, 9 | ✅ |
| Budi Santoso (OPERASIONAL) | 4, 7 | 4, 7 | 4, 7 | 4, 7 | ✅ |
| Maya Putri (SALES) | 2, 8, 13, 15 | 2, 8, 13, 15 | 2, 8, 13, 15 | 2, 8, 13, 15 | ✅ |
| Rizky Hidayat (CUSTOMER SERVICE) | 5, 10 | 5, 10 | 5, 10 | 5, 10 | ✅ |
| Lina Marlina (HR) | 6, 11 | 6, 11 | 6, 11 | 6, 11 | ✅ |
| Hendra Gunawan (DIREKSI/DIREKTUR) | 12 | 12 | 12 | 12 | ✅ |

- Semua request export mengembalikan HTTP 200. Excel ber-`Content-Type` `application/vnd.openxmlformats-officedocument.spreadsheetml.sheet`.
- **Filter status juga diuji.** Export PDF dengan status `new` menghasilkan ID yang sama dengan daftar tiket ber-status `new` untuk ketujuh admin. Contoh: IT → #7, SALES → #2, #8, #15, CS → #5, #10.
- **Tiket pending/rejected masih terekspor ke divisi asalnya, dan memang seharusnya begitu.** #8 (`pending`) tetap ada di export admin SALES, dan #10 (`rejected`) tetap ada di export admin CUSTOMER SERVICE. Keduanya juga tampil di daftar tiket masing-masing, karena admin divisi asal perlu melihatnya untuk menyetujui atau menolak.

**Hasil: sesuai.** Isi export kini sama persis dengan daftar tiket admin di ketujuh divisi.

### Masalah sejenis yang belum diperbaiki (di luar permintaan)

Dua endpoint admin lain masih memakai syarat lama, sehingga ikut menghitung atau menampilkan tiket `pending`/`rejected` dari divisi lain:

| Endpoint | Bukti pada data contoh (admin IT) | Terlihat di |
|---|---|---|
| `GET /api/admin/stats` ([route.ts:37](../app/api/admin/stats/route.ts#L37), 48, 59, 70) | `totalTickets` = **6** dan `recentTickets` = 14, 13, **10**, **8**, 7, 1, padahal daftar tiket hanya 1, 7, 13, 14 | Screenshot 4_08 ("Total Tiket 6") dan 4_10 (tiket #10 "Aplikasi CRM error" ada di "Tiket Terbaru", grafik menghitung 6 tiket) |
| `GET /api/admin/tickets-images` ([route.ts:49](../app/api/admin/tickets-images/route.ts#L49)) | Syarat sama di kode. Tidak diuji karena data contoh tidak memiliki gambar | Galeri gambar di halaman Analytics |

Perbaikannya sama dengan perbaikan export. Kalau endpoint ini diperbaiki, screenshot 4_08, 4_10, dan 4_14 perlu diambil ulang karena angkanya akan berubah.

---

## 2. Perbaikan notifikasi persetujuan

### Masalah

Route approval mengirim **nama admin yang menyetujui** ke parameter `userName` milik `createApprovalGrantedNotifications()`. Akibatnya, pesan ke divisi tujuan berbunyi "Tiket baru dari *<nama approver>* …".

### Perubahan

[app/api/tickets/[id]/approval/route.ts:42-47](../app/api/tickets/[id]/approval/route.ts#L42-L47) sekarang ikut mengambil nama pembuat tiket (`JOIN users`, `u.name AS creator_name`), dan [baris 97](../app/api/tickets/[id]/approval/route.ts#L97) mengirim `ticket.creator_name`. Notifikasi untuk pembuat tiket ("Tiket Anda telah disetujui oleh …") tetap menyebut approver, dan itu memang benar.

### Uji ulang

Persetujuan dijalankan lewat `PATCH /api/tickets/[id]/approval` saat mengisi data contoh. Isi pesan diambil dari tabel `notifications` dan `user_notifications`.

| Tiket | Pembuat | Disetujui oleh | Penerima | Pesan tersimpan | Hasil |
|---|---|---|---|---|---|
| #7 Wifi gudang sering putus | Wulan Sari (OPERASIONAL) | Budi Santoso | Andi Wijaya (admin IT) | Tiket baru dari **Wulan Sari** (OPERASIONAL) telah disetujui dan diteruskan ke divisi Anda - Kategori: IT | ✅ |
| #7 | Wulan Sari | Budi Santoso | Fajar Nugroho, Tika Ramadhani (user IT) | Tiket baru untuk divisi IT dari **Wulan Sari** (OPERASIONAL) - Kategori: IT | ✅ |
| #7 | Wulan Sari | Budi Santoso | Wulan Sari (pembuat) | Tiket Anda telah disetujui oleh Budi Santoso dan diteruskan ke divisi terkait. | ✅ (pesan untuk pembuat) |
| #13 Printer ruang sales error | Reza Firmansyah (SALES) | Maya Putri | Andi Wijaya (admin IT) | Tiket baru dari **Reza Firmansyah** (SALES) telah disetujui dan diteruskan ke divisi Anda - Kategori: IT | ✅ |
| #13 | Reza Firmansyah | Maya Putri | Fajar Nugroho, Tika Ramadhani (user IT) | Tiket baru untuk divisi IT dari **Reza Firmansyah** (SALES) - Kategori: IT | ✅ |
| #13 | Reza Firmansyah | Maya Putri | Reza Firmansyah (pembuat) | Tiket Anda telah disetujui oleh Maya Putri dan diteruskan ke divisi terkait. | ✅ (pesan untuk pembuat) |

**Hasil: sesuai.** Pada uji sebelum perbaikan ([HASIL_UJI_ASLI.md](HASIL_UJI_ASLI.md), Approval no. 4), pesan yang sama berbunyi "Tiket baru dari **Uji Admin Sales** (SALES)…", yaitu nama approver.

Kedua perubahan lolos `tsc --noEmit` tanpa error di file yang diubah. Belum di-commit.

---

## 3. Jawaban dari kode

### a. Apakah hapus tiket memakai transaksi database dengan rollback?

**Tidak.**

- `DELETE /api/tickets/[id]` menjalankan empat query terpisah secara berurutan:
  - [baris 432](../app/api/tickets/[id]/route.ts#L432): `DELETE FROM ticket_comments`
  - [baris 435](../app/api/tickets/[id]/route.ts#L435): `DELETE FROM user_notifications`
  - [baris 436](../app/api/tickets/[id]/route.ts#L436): `DELETE FROM notifications`
  - [baris 439](../app/api/tickets/[id]/route.ts#L439): `DELETE FROM tickets`
- Setiap pemanggilan `query()` di [lib/db.ts:19-24](../lib/db.ts#L19-L24) mengambil koneksi baru dari pool, menjalankan satu `execute`, lalu melepas koneksinya, dalam mode autocommit.
- Pencarian `beginTransaction`, `START TRANSACTION`, `rollback`, dan `commit` di folder `app/` dan `lib/` tidak menemukan apa pun.

Kalau satu query gagal di tengah jalan, query yang sudah berjalan sebelumnya **tidak dibatalkan**.

### b. Setelah tiket dibuat, apakah tampil kode tiket seperti "IT-001"?

**Tidak langsung.** Setelah tiket dibuat, form hanya menampilkan pesan **"Tiket berhasil dibuat!"** ([components/ticket-form.tsx:135](../components/ticket-form.tsx#L135)). Respons API pun hanya berisi `ticketId` numerik.

Kode tiket memang ada, tetapi baru tampil **di daftar tiket dan di judul modal detail**. Contohnya "Detail Tiket SLS-013" ([components/ticket-detail-modal.tsx:345](../components/ticket-detail-modal.tsx#L345)), serta kartu di [outgoing-tickets.tsx:185](../components/outgoing-tickets.tsx#L185) dan [incoming-tickets.tsx:233](../components/incoming-tickets.tsx#L233).

Format diatur oleh `formatTicketId()` di [lib/utils.ts:85](../lib/utils.ts#L85): **`<PREFIX>-<nomor 3 digit>`**.

- **PREFIX** diambil dari divisi asal tiket (`user_division`):

  | Divisi | Prefix |
  |---|---|
  | IT | IT |
  | ACC/FINANCE | ACC |
  | OPERASIONAL | OPR |
  | SALES | SLS |
  | CUSTOMER SERVICE | CS |
  | HR | HR |
  | DIREKSI/DIREKTUR | DIR |
  | GENERAL | GEN |

  Tanpa divisi, prefix-nya `TKT`.
- **Nomor** = `ticket_sequence`, yaitu `(SELECT COUNT(*) FROM tickets t2 WHERE t2.id <= t.id)` ([app/api/tickets/route.ts:34](../app/api/tickets/route.ts#L34)), diberi nol di depan sampai 3 digit.
- **Nomor ini urutan global untuk semua divisi, bukan per divisi.** Pada data contoh, tiket ke-13 dari SALES menjadi **SLS-013**, tiket ke-7 dari OPERASIONAL menjadi **OPR-007**, dan tiket ke-14 dari IT menjadi **IT-014** (terlihat di screenshot 4_05, 4_09, dan 4_16).
- Karena nomornya dihitung ulang dari jumlah tiket, **kode tiket bisa berubah kalau ada tiket lebih lama yang dihapus**.
- Export super admin memakai fungsi serupa di [app/api/tickets/export/route.ts:50](../app/api/tickets/export/route.ts#L50), dengan format yang sama.

### c. Setelah login berhasil, apakah tampil notifikasi "login berhasil"?

**Tidak.** Setelah login sukses, [app/login/page.tsx:63-77](../app/login/page.tsx#L63-L77) menyimpan sesi (`setSession`) lalu langsung `router.replace()` ke dashboard sesuai role. Halaman login tidak memakai toast dan tidak punya teks sukses. Yang ditampilkan hanya pesan error.

API memang mengirim `"message": "Login successful"`, tetapi pesan itu tidak ditampilkan ke pengguna.

### d. Apakah proyek ini membutuhkan XAMPP untuk dijalankan?

**Tidak.**

- Aplikasi terhubung ke MySQL lewat `mysql2` dengan alamat dari variabel lingkungan `DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD`, dan `DB_NAME` ([lib/db.ts:5-11](../lib/db.ts#L5-L11)). Server MySQL apa pun yang kompatibel bisa dipakai.
- Seluruh pengujian di dokumen ini dan di [HASIL_UJI_ASLI.md](HASIL_UJI_ASLI.md) berjalan dengan MySQL 8.0.46 bawaan Ubuntu (WSL2), tanpa XAMPP.
- Komentar di `.env.example` menyebut production memakai TiDB Cloud.
- XAMPP hanya disebut di dokumentasi setup sebagai salah satu cara menyalakan MySQL di Windows: [scripts/README.md](../scripts/README.md) (baris 41, 47, 61, 131), komentar di [scripts/00-full-setup.sql:7](../scripts/00-full-setup.sql#L7), dan pesan error di [scripts/03-setup-passwords.js:84](../scripts/03-setup-passwords.js#L84).

---

## 4. Screenshot

### 4.1 Data contoh

Database lokal di-backup (`mysqldump`), tabel datanya dikosongkan (tabel `category_division_mapping` dibiarkan), lalu diisi data contoh. Kecuali satu akun super admin awal, **semua data dibuat lewat API aplikasi**, sehingga klasifikasi NLP, routing, approval, deadline, dan notifikasi dihasilkan oleh sistem itu sendiri. Setelah itu, waktu pembuatan disebar ke 6–300 jam ke belakang lewat SQL, dan deadline dihitung ulang dengan rumus aplikasi supaya data terlihat wajar.

| Isi | Jumlah |
|---|---|
| Akun | 21: 1 super admin (Dimas Pratama), 7 admin (satu per divisi), 13 user (1–2 per divisi). Semua berdomain `@helpdesk.test`. |
| Tiket | 15 dari 7 divisi |
| Status | `new` 7, `in_progress` 4, `resolved` 2, `closed` 2 |
| Urgensi | `critical` 1, `high` 3, `medium` 9, `low` 2 |
| Approval | `not_required` 11, `approved` 2 (#7, #13), **`pending` 1 (#8)**, `rejected` 1 (#10) |
| Tanggapan | 14, termasuk perubahan status dan penutupan oleh pembuat |
| Notifikasi | 37 (`notifications`) + 29 (`user_notifications`). Notifikasi yang lebih lama dari 72 jam ditandai sudah dibaca. |

### 4.2 Daftar file (`docs/screenshots/`, PNG 1366×768)

| File | Isi | Akun / URL |
|---|---|---|
| 4_01_halaman_utama.png | Landing page | publik, `/` |
| 4_02_login.png | Form login | publik, `/login` |
| 4_03_dashboard_user.png | Kartu "Selamat Datang!", tombol Buat/Lihat Tiket, Tiket Keluar Terbaru | Reza Firmansyah (user SALES), `/dashboard` |
| 4_04_notifikasi.png | Panel notifikasi (4 belum dibaca): disetujui, status diubah, direspons, tiket baru | Reza, `/dashboard` |
| 4_05_tiket_saya.png | Tab Tiket Keluar: SLS-013 (Diproses, Disetujui) dan SLS-008 (Menunggu Persetujuan) | Reza, `/dashboard/my-tickets` |
| 4_06_profil.png | Modal Profil Pengguna | Reza |
| 4_07_daftar.png | Form registrasi | publik, `/register` |
| 4_08_dashboard_admin.png | Bagian atas Analytics: Total Tiket, Total User, Export Laporan Tiket | Andi Wijaya (admin IT), `/admin/dashboard` → `/admin/dashboard/analytics` |
| 4_09_kelola_tiket.png | Kelola Tiket, tab Tiket Masuk: SLS-013, OPR-007 (Terlambat 1 hari) | Andi, `/admin/dashboard/tickets` |
| 4_10_analytics_admin.png | Grafik Tiket per Status, Tiket per Kategori, Tiket Terbaru | Andi, halaman Analytics di-scroll ke grafik |
| 4_11_division_monitoring.png | 5 kartu status, pie Distribusi Status, bar Tiket per Divisi | Dimas Pratama (super admin) |
| 4_12_all_tickets.png | Kartu status, Filter & Export, daftar All Tickets (15) | Dimas |
| 4_13_user_management.png | 6 kartu statistik, filter, daftar user dengan tombol edit/Nonaktifkan | Dimas |
| 4_14_reports.png | Kartu Export Laporan Tiket (filter status, Export PDF/Excel) | Andi, halaman Analytics di-scroll ke kartu export |
| 4_15_buat_tiket.png | Form terisi "Proyektor ruang meeting mati…". Kategori yang diprediksi: **IT**. Tingkat Urgensi: **Tinggi** (saran otomatis) | Reza, `/dashboard/my-tickets?new=1` |
| 4_16_detail_tiket.png | Detail Tiket SLS-013: badge Diproses/Disetujui/**Sedang**, **Deadline 07 Oct 2026, 06:58 (1 hari lagi)**, Riwayat & Tanggapan (3) | Andi, `/admin/dashboard/tickets?ticketId=13` |
| 4_16b_detail_tiket_pending.png | Detail SLS-008 "Akun email terkunci": kotak Menunggu Persetujuan dengan tombol **Setujui Tiket** dan **Tolak Tiket** | Maya Putri (admin SALES, divisi asal), `?ticketId=8` |

### 4.3 Catatan screenshot

- **4_08 dan 4_10 adalah halaman yang sama.** Admin tidak punya halaman "dashboard" terpisah: `/admin/dashboard` langsung diarahkan ke Analytics. Karena itu, 4_08 adalah bagian atas halaman, dan 4_10 adalah halaman yang sama setelah di-scroll ke grafik.
- **Tidak ada halaman "Reports" tersendiri.** Fitur laporan admin berupa kartu "Export Laporan Tiket" di halaman Analytics, dan itulah yang ada di 4_14. Super admin punya fitur export sendiri di kartu "Filter & Export" pada All Tickets (terlihat di 4_12).
- **4_08 dan 4_10 masih memuat bug stats** yang dijelaskan di bagian 1: Total Tiket 6, dan tiket "Aplikasi CRM error" yang ditolak ikut muncul.
- **Format tanggal tidak seragam di aplikasi.** Modal detail memakai bahasa Inggris ("04 Oct 2026"), sedangkan daftar memakai bahasa Indonesia ("4 Okt 2026").
- **Pengaturan teknis:**
  - Screenshot diambil dengan Playwright (Chromium headless) pada viewport 1366×768.
  - Indikator mode dev Next.js (tombol "N") disembunyikan lewat CSS yang disuntikkan di browser. Kode aplikasi tidak diubah.
  - Font emoji (Noto Color Emoji) dipasang hanya untuk browser uji, supaya "👋" di dashboard user tidak tampil sebagai kotak.

### 4.4 Pengembalian database

Setelah screenshot selesai, server dev dihentikan dan database dikembalikan dari backup yang dibuat sebelum seeding. Hasil pengecekan setelah restore: 14 user, 11 tiket, 47 `notifications`, 13 `user_notifications`, 0 `ticket_comments`, 8 baris `category_division_mapping`, dan 0 akun `@helpdesk.test`. Angka ini sama dengan kondisi sebelum seeding. Tidak ada file upload baru di `public/uploads/`.
