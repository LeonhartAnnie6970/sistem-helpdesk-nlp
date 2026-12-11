# Hasil Uji Asli Sistem Helpdesk NLP

Pengujian dijalankan pada **2026-10-05 11:23:52** terhadap aplikasi yang **benar-benar berjalan** di komputer lokal. Setiap "hasil sebenarnya" di bawah adalah status HTTP dan pesan yang **dikembalikan server saat itu**, dicatat otomatis oleh skrip, bukan disimpulkan dari membaca kode.

## Lingkungan dan cara uji

| Komponen | Nilai |
|---|---|
| Aplikasi | `next dev` (Next.js 15.5.9), `http://localhost:3000`, konfigurasi `.env.local`, `UPLOAD_DRIVER=local` |
| Runtime | Node.js v20.20.2, WSL2 Ubuntu |
| Database | MySQL 8.0.46 lokal, `sistem_helpdesk_nlp` |
| Uji API | Skrip Python 3 + `requests`: mengirim request HTTP, mencatat status dan isi respons, lalu memeriksa isi DB untuk efeknya (status tiket, deadline, notifikasi) |
| Uji form | Chromium headless + `playwright-core`, untuk dua validasi yang hanya ada di browser (konfirmasi password dan komentar kosong) |

**Kriteria "Sesuai".** Hasil yang diharapkan adalah **perilaku**: diterima atau ditolak, status HTTP, dan efek di database. Teks pesan dicatat persis seperti yang dikirim server dan **tidak** dibandingkan dengan teks di skripsi, karena skripsi akan memakai pesan asli ini.

**Persiapan (tidak dihitung sebagai skenario).** Semua akun uji memakai password `Uji12345` dan domain `@test.local`.

- Login super admin uji (dibuat lewat SQL dengan hash bcryptjs): HTTP 200 — `Login successful`
- Buat akun `uji.admin.it@test.local` (admin, IT) lewat `POST /api/super-admin/users`: HTTP 201 — `User created successfully`
- Buat akun `uji.admin.sales@test.local` (admin, SALES) lewat `POST /api/super-admin/users`: HTTP 201 — `User created successfully`
- Buat akun `uji.user.it@test.local` (user, IT) lewat `POST /api/super-admin/users`: HTTP 201 — `User created successfully`
- Buat akun `uji.nonaktif@test.local` (user, HR) lewat `POST /api/super-admin/users`: HTTP 201 — `User created successfully`
- Nonaktifkan `uji.nonaktif@test.local` untuk uji login akun nonaktif: HTTP 200 — `User deleted successfully`
- Tiket pending kedua untuk uji tolak: ticketId=21, approval=pending
- Tiket user IT untuk uji komentar: ticketId=28, approval=not_required
- Tiket user IT untuk uji status: ticketId=29, approval=not_required
- Untuk uji super admin terakhir: role 2 super admin lain (id 1,2) sementara diubah ke `admin` lewat SQL, lalu dikembalikan.
- Akun `uji.user.sales@test.local` (user, SALES) dibuat oleh skenario Registrasi no. 1, lalu dipakai di skenario lain.

Urutan eksekusi berbeda dari urutan nomor di laporan: persiapan → registrasi → login → buat tiket → approval → urgensi → komentar → status → export → super admin → otorisasi → classifier. Data tiket uji dibuat oleh skrip itu sendiri, dan nomor tiket (#) adalah ID di database lokal saat uji.

## 1. Login

| No | Langkah | Hasil yang diharapkan | Hasil sebenarnya | Sesuai? |
|---|---|---|---|---|
| 1 | Login valid sebagai user (`uji.user.sales@test.local`) | 200, token dikembalikan, role `user` | HTTP 200 — `Login successful`<br>role di respons: `user` | ✅ Sesuai |
| 2 | Login valid sebagai admin (`uji.admin.it@test.local`) | 200, token dikembalikan, role `admin` | HTTP 200 — `Login successful`<br>role di respons: `admin` | ✅ Sesuai |
| 3 | Login valid sebagai super_admin (`uji.superadmin@test.local`) | 200, token dikembalikan, role `super_admin` | HTTP 200 — `Login successful`<br>role di respons: `super_admin` | ✅ Sesuai |
| 4 | Email tidak terdaftar | Ditolak (401) | HTTP 401 — `Invalid credentials` | ✅ Sesuai |
| 5 | Password salah | Ditolak (401) | HTTP 401 — `Invalid credentials` | ✅ Sesuai |
| 6 | Akun nonaktif, password benar | Ditolak (403) dengan pesan akun nonaktif | HTTP 403 — `Akun Anda telah dinonaktifkan. Silakan hubungi administrator.` | ✅ Sesuai |
| 7 | Akun nonaktif, password salah | Ditolak | HTTP 403 — `Akun Anda telah dinonaktifkan. Silakan hubungi administrator.`<br>Status akun diperiksa sebelum password | ✅ Sesuai |
| 8 | Email kosong | Ditolak (400) | HTTP 400 — `Email and password required` | ✅ Sesuai |
| 9 | Password kosong | Ditolak (400) | HTTP 400 — `Email and password required` | ✅ Sesuai |

## 2. Registrasi

| No | Langkah | Hasil yang diharapkan | Hasil sebenarnya | Sesuai? |
|---|---|---|---|---|
| 1 | Registrasi data lengkap (nama, email, password, divisi SALES) | Akun dibuat (201), role `user`, token dikembalikan | HTTP 201 — `User registered successfully`<br>Baris DB: role=user, division=SALES | ✅ Sesuai |
| 2 | Registrasi dengan email yang sudah terdaftar | Ditolak (4xx), akun tidak dibuat | HTTP 400 — `Email already registered` | ✅ Sesuai |
| 3 | Registrasi tanpa divisi | Ditolak (4xx), akun tidak dibuat | HTTP 400 — `Missing required fields` | ✅ Sesuai |
| 4 | Password dan konfirmasi berbeda — dikirim langsung ke API (field `confirmPassword` ikut dikirim) | Ditolak, akun tidak dibuat | HTTP 201 — `User registered successfully`<br>Akun di DB setelah request: 1. API tidak menerima field konfirmasi; pemeriksaan ada di form (lihat uji browser). | ❌ Tidak sesuai |
| 5 | Password dan konfirmasi berbeda — diisi di form `/register` (browser headless) | Form menolak, akun tidak dibuat | Form menampilkan `Passwords do not match`; request ke `/api/auth/register`: 0; akun di DB: 0 | ✅ Sesuai |

Konfirmasi password hanya diperiksa di form. API `POST /api/auth/register` tidak menerima field konfirmasi sama sekali, jadi akun tetap dibuat kalau API dipanggil langsung.

## 3. Buat tiket

| No | Langkah | Hasil yang diharapkan | Hasil sebenarnya | Sesuai? |
|---|---|---|---|---|
| 1 | Upload gambar PNG (`POST /api/upload`, type `user_report`) | 200, URL gambar dikembalikan dan bisa dibuka | HTTP 200 — `success: true` + `url`<br>URL: `/uploads/user_report_20_1791174220466_uji_gambar.png`; GET URL → HTTP 200. Isi respons: `{"success": true, "url": "/uploads/user_report_20_1791174220466_uji_gambar.png", "filename": "uji_gambar.png"}` | ✅ Sesuai |
| 2 | Upload file PDF | Ditolak (400) karena bukan gambar | HTTP 400 — `File harus berupa gambar` | ✅ Sesuai |
| 3 | Buat tiket data lengkap (judul, deskripsi, gambar) oleh user SALES | 201, tiket tersimpan dengan kategori NLP | HTTP 201 — `Ticket created`<br>ticketId=19; nlp_category=SALES, confidence=1.00, target_divisions=["SALES"], approval=not_required, urgency=medium | ✅ Sesuai |
| 4 | Buat tiket tanpa judul | Ditolak (400) | HTTP 400 — `Title and description required` | ✅ Sesuai |
| 5 | Buat tiket tanpa deskripsi | Ditolak (400) | HTTP 400 — `Title and description required` | ✅ Sesuai |

## 4. Approval

| No | Langkah | Hasil yang diharapkan | Hasil sebenarnya | Sesuai? |
|---|---|---|---|---|
| 1 | User SALES membuat tiket yang diklasifikasi ke divisi lain (IT) | 201, approval `pending`, deadline belum ada | HTTP 201 — `Ticket created`<br>ticketId=20; nlp_category=IT; target_divisions=["SALES","IT"]; approval_status=pending; deadline_at=NULL | ✅ Sesuai |
| 2 | Cek penerima notifikasi tiket pending | Hanya admin divisi asal (SALES) dan super admin; divisi IT belum menerima | `notifications`: admin SALES (approval_pending); admin SALES (approval_pending); super_admin IT (approval_pending); super_admin DIREKSI/DIREKTUR (approval_pending); super_admin IT (approval_pending) · `user_notifications`: — | ✅ Sesuai |
| 3 | Admin divisi lain (IT) mencoba menyetujui | Ditolak (403) | HTTP 403 — `Hanya admin divisi asal tiket yang dapat menyetujui/menolak tiket ini`<br>approval_status setelahnya: pending | ✅ Sesuai |
| 4 | Admin divisi asal (SALES) menyetujui | 200, approval `approved`, deadline mulai dihitung, divisi IT dinotifikasi | HTTP 200 — `Tiket disetujui dan diteruskan ke divisi tujuan`<br>approval_status=approved; deadline_at=2026-10-08 11:23:41 (SLA 72 jam); notifikasi baru → `notifications`: admin IT (nlp_category); admin IT (nlp_category) · `user_notifications`: user IT (new_ticket); user IT (new_ticket); user SALES (ticket_approved); pesan ke admin IT: "Tiket baru dari Uji Admin Sales (SALES) telah disetujui dan diteruskan ke divisi Anda - Kategori: IT" | ✅ Sesuai |
| 5 | Admin divisi asal menolak tanpa alasan | Ditolak (400), tiket tetap pending | HTTP 400 — `Alasan penolakan wajib diisi` | ✅ Sesuai |
| 6 | Admin divisi asal menolak dengan alasan | 200, approval `rejected`, alasan tersimpan, pembuat dinotifikasi | HTTP 200 — `Tiket ditolak`<br>approval_status=rejected; rejection_reason="Printer sudah diganti minggu lalu"; `user_notifications`: user SALES (ticket_rejected) | ✅ Sesuai |

Penerima notifikasi muncul dua kali per divisi karena database lokal sudah berisi admin, user, dan super admin lain selain akun uji. Setiap baris mewakili satu akun.

## 5. Urgensi & deadline

| No | Langkah | Hasil yang diharapkan | Hasil sebenarnya | Sesuai? |
|---|---|---|---|---|
| 1 | Admin IT membuat tiket urgensi `low` | 201, deadline = created_at + 168 jam | HTTP 201 — `Ticket created`<br>created_at=2026-10-05 11:23:42; deadline_at=2026-10-12 11:23:42; selisih 168 jam | ✅ Sesuai |
| 2 | Admin IT membuat tiket urgensi `medium` | 201, deadline = created_at + 72 jam | HTTP 201 — `Ticket created`<br>created_at=2026-10-05 11:23:42; deadline_at=2026-10-08 11:23:42; selisih 72 jam | ✅ Sesuai |
| 3 | Admin IT membuat tiket urgensi `high` | 201, deadline = created_at + 24 jam | HTTP 201 — `Ticket created`<br>created_at=2026-10-05 11:23:42; deadline_at=2026-10-06 11:23:42; selisih 24 jam | ✅ Sesuai |
| 4 | Admin IT membuat tiket urgensi `critical` | 201, deadline = created_at + 4 jam | HTTP 201 — `Ticket created`<br>created_at=2026-10-05 11:23:42; deadline_at=2026-10-05 15:23:42; selisih 4 jam | ✅ Sesuai |
| 5 | Tiket tanpa memilih urgensi (teks berisi "mendesak", "segera", "tidak bisa kerja") | 201, urgensi ditebak otomatis dari teks (high), deadline sesuai SLA | HTTP 201 — `Ticket created`<br>urgency=high; created_at=2026-10-05 11:23:42; deadline_at=2026-10-06 11:23:42; selisih 24 jam | ✅ Sesuai |
| 6 | Tiket tanpa memilih urgensi, teks tanpa kata kunci urgensi | 201, urgensi default `medium` | HTTP 201 — `Ticket created`<br>urgency=medium; deadline_at=2026-10-08 11:23:42; selisih 72 jam | ✅ Sesuai |
| 7 | Admin IT mengubah urgensi tiket `low` → `critical` | 200, deadline dihitung ulang = created_at + 4 jam | HTTP 200 — `Ticket updated`<br>deadline lama=2026-10-12 11:23:42; deadline baru=2026-10-05 15:23:42; created_at=2026-10-05 11:23:42 | ✅ Sesuai |

## 6. Status tiket

| No | Langkah | Hasil yang diharapkan | Hasil sebenarnya | Sesuai? |
|---|---|---|---|---|
| 1 | Admin IT mengubah status `new` → `in_progress` (lewat tanggapan) | 200, status `in_progress`, pembuat dinotifikasi | HTTP 200 — `Comment added successfully`<br>status DB=in_progress; notifikasi pembuat: "Status tiket diubah menjadi "Sedang Diproses" oleh Uji Admin IT" | ✅ Sesuai |
| 2 | Admin IT mengubah status `in_progress` → `resolved` | 200, status `resolved`, pembuat dinotifikasi | HTTP 200 — `Comment added successfully`<br>status DB=resolved; notifikasi: "Tiket Anda telah diselesaikan oleh Uji Admin IT" (ticket_resolved) | ✅ Sesuai |
| 3 | Admin IT mencoba menutup (`closed`) tiket milik user | Ditolak (403) | HTTP 403 — `Hanya pembuat ticket yang dapat menutup ticket ini`<br>status DB=resolved | ✅ Sesuai |
| 4 | Admin IT mencoba `closed` lewat `PATCH /api/tickets/[id]` | Ditolak (403) | HTTP 403 — `Hanya pembuat ticket yang dapat menutup ticket ini`<br>status DB=resolved | ✅ Sesuai |
| 5 | Pembuat tiket (user IT) menutup tiketnya | 200, status `closed` | HTTP 200 — `Comment added successfully`<br>status DB=closed | ✅ Sesuai |
| 6 | Tanggapan pada tiket `closed` | Ditolak (403) | HTTP 403 — `Tiket sudah ditutup dan tidak dapat menerima tanggapan lagi` | ✅ Sesuai |
| 7 | Tanggapan pada tiket `pending` approval | Ditolak (403) | HTTP 403 — `Tiket masih menunggu persetujuan admin divisi asal`<br>ticketId=30, approval_status=pending | ✅ Sesuai |

## 7. Komentar

| No | Langkah | Hasil yang diharapkan | Hasil sebenarnya | Sesuai? |
|---|---|---|---|---|
| 1 | Admin IT mengirim komentar teks | 200, komentar tersimpan | HTTP 200 — `Comment added successfully` | ✅ Sesuai |
| 2 | Komentar kosong tanpa foto — dikirim langsung ke API | Ditolak | HTTP 200 — `Comment added successfully`<br>Baris terakhir di DB: comment="". Pemeriksaan komentar kosong ada di form (lihat uji browser). | ❌ Tidak sesuai |
| 3 | Komentar kosong tanpa foto — klik "Kirim Tanggapan" di modal tiket #28 (browser headless, login admin IT) | Form menolak, komentar tidak terkirim | Alert browser: `Mohon isi komentar atau upload bukti foto`; request POST komentar: 0; jumlah komentar tiket #28 tetap 3 | ✅ Sesuai |
| 4 | Komentar dengan gambar PNG | 200, gambar tersimpan dan bisa dibuka | HTTP 200 — `Comment added successfully`<br>attachment_path=`/uploads/comments/comment_28_1791174224513_uji_gambar.png`; GET → HTTP 200 | ✅ Sesuai |

Pemeriksaan komentar kosong hanya ada di form. API `POST /api/tickets/[id]/comments` menyimpan komentar kosong kalau dipanggil langsung.

## 8. Export

| No | Langkah | Hasil yang diharapkan | Hasil sebenarnya | Sesuai? |
|---|---|---|---|---|
| 1 | Admin IT export Excel, filter status `new` | 200, file .xlsx | HTTP 200 — file `.xlsx` (biner)<br>Content-Type `application/vnd.openxmlformats-officedocument.spreadsheetml.sheet`, 8256 byte, 22 baris di sheet (termasuk judul/header) | ✅ Sesuai |
| 2 | Admin IT export PDF, filter status `new` | 200, data tiket untuk PDF, semua berstatus `new` | HTTP 200 — JSON berisi daftar `tickets` (data untuk PDF)<br>17 tiket, status: ['new'], divisi: IT. Server mengembalikan JSON; file PDF dibuat di browser. | ✅ Sesuai |
| 3 | Super admin export Excel tanpa filter | 200, file .xlsx semua tiket | HTTP 200 — file `.xlsx` (biner)<br>Content-Type `application/vnd.openxmlformats-officedocument.spreadsheetml.sheet`, 9030 byte, 28 baris di sheet (termasuk judul/header); total tiket di DB 23 | ✅ Sesuai |
| 4 | Super admin export PDF tanpa filter | 200, data semua tiket (23) | HTTP 200 — JSON berisi daftar `tickets` (data untuk PDF)<br>23 tiket dikembalikan; total di DB 23 | ✅ Sesuai |
| 5 | Super admin export Excel filter divisi SALES + status `new` + tanggal 2026-10-05 | 200, file .xlsx sesuai filter | HTTP 200 — file `.xlsx` (biner)<br>Content-Type `application/vnd.openxmlformats-officedocument.spreadsheetml.sheet`, 7532 byte, 9 baris di sheet (termasuk judul/header) | ✅ Sesuai |
| 6 | Super admin export PDF filter divisi SALES + status `new` + tanggal 2026-10-05 | 200, hanya tiket sesuai filter (4 di DB) | HTTP 200 — JSON berisi daftar `tickets` (data untuk PDF)<br>4 tiket dikembalikan; hitungan DB dengan filter sama: 4; contoh field: ['created_at', 'description', 'id', 'nlp_category', 'status', 'target_divisions', 'ticket_sequence', 'title'] | ✅ Sesuai |
| 7 | User mencoba export admin (`POST /api/admin/reports/excel`) | Ditolak (403) | HTTP 403 — `Forbidden` | ✅ Sesuai |
| 8 | User mencoba export super admin (`GET /api/tickets/export`) | Ditolak (403) | HTTP 403 — `Hanya Super Admin yang dapat mengekspor laporan` | ✅ Sesuai |

## 9. Super admin

| No | Langkah | Hasil yang diharapkan | Hasil sebenarnya | Sesuai? |
|---|---|---|---|---|
| 1 | Hapus tiket #19 | 200, tiket dan data terkait terhapus permanen | HTTP 200 — `Tiket berhasil dihapus`<br>Sisa di DB: tiket=0, notifications=0, user_notifications=0 | ✅ Sesuai |
| 2 | Admin (bukan super admin) mencoba hapus tiket | Ditolak (403) | HTTP 403 — `Hanya Super Admin yang dapat menghapus tiket` | ✅ Sesuai |
| 3 | Tambah user baru (HR, role user) | 201, user dibuat | HTTP 201 — `User created successfully` | ✅ Sesuai |
| 4 | Tambah user dengan email duplikat | Ditolak (409) | HTTP 409 — `Email already exists` | ✅ Sesuai |
| 5 | Tambah user dengan password 3 karakter | Ditolak (400) | HTTP 400 — `Password must be at least 6 characters` | ✅ Sesuai |
| 6 | Edit user (nama dan divisi) | 200, data berubah | HTTP 200 — `User updated successfully`<br>DB: name=Uji Baru Diedit, division=OPERASIONAL | ✅ Sesuai |
| 7 | Ubah role user → admin | 200, role berubah | HTTP 200 — `User updated successfully`<br>DB: role=admin | ✅ Sesuai |
| 8 | Nonaktifkan user (tombol Nonaktifkan → `DELETE /api/super-admin/users`) | 200, `is_active` = 0, baris user tetap ada | HTTP 200 — `User deleted successfully`<br>DB: is_active=0 | ✅ Sesuai |
| 9 | User yang baru dinonaktifkan mencoba login | Ditolak (403) | HTTP 403 — `Akun Anda telah dinonaktifkan. Silakan hubungi administrator.` | ✅ Sesuai |
| 10 | Mengaktifkan kembali lewat `PATCH` dengan `is_active: true` | User aktif kembali | HTTP 400 — `No fields to update`<br>DB setelah request: is_active=0 | ❌ Tidak sesuai |
| 11 | Menonaktifkan super admin terakhir | Ditolak (403) | HTTP 403 — `Cannot delete the last super admin`<br>is_active setelahnya=1 | ✅ Sesuai |

## 10. Otorisasi

| No | Langkah | Hasil yang diharapkan | Hasil sebenarnya | Sesuai? |
|---|---|---|---|---|
| 1 | `GET /api/tickets` tanpa token | Ditolak (401) | HTTP 401 — `Unauthorized` | ✅ Sesuai |
| 2 | `GET /api/tickets` dengan token tidak valid | Ditolak (401) | HTTP 401 — `Invalid token` | ✅ Sesuai |
| 3 | `GET /api/super-admin/users` tanpa token | Ditolak (401) | HTTP 401 — `Unauthorized` | ✅ Sesuai |
| 4 | User mengakses `GET /api/admin/stats` | Ditolak (403) | HTTP 403 — `Forbidden` | ✅ Sesuai |
| 5 | User mengakses `GET /api/admin/notifications` | Ditolak (403) | HTTP 403 — `Forbidden` | ✅ Sesuai |
| 6 | User memanggil `PATCH /api/tickets/[id]` (khusus admin) | Ditolak (403) | HTTP 403 — `Forbidden` | ✅ Sesuai |
| 7 | Admin mengakses `GET /api/super-admin/users` | Ditolak (403) | HTTP 403 — `Forbidden: Super Admin access required` | ✅ Sesuai |
| 8 | Admin mengakses `GET /api/tickets/export` (khusus super admin) | Ditolak (403) | HTTP 403 — `Hanya Super Admin yang dapat mengekspor laporan` | ✅ Sesuai |

## 11. Classifier

| No | Langkah | Hasil yang diharapkan | Hasil sebenarnya | Sesuai? |
|---|---|---|---|---|
| 1 | Klasifikasi teks 662 karakter tentang reimbursement | 200, kategori ACC/FINANCE | HTTP 200 — JSON hasil klasifikasi (rincian di bawah tabel)<br>kategori=ACC/FINANCE; skor=27; confidence=1; method=keyword_matching | ✅ Sesuai |

**Teks uji (662 karakter, dikirim ke `POST /api/nlp/classify`):**

> Selamat pagi tim, saya dari bagian keuangan ingin melaporkan kendala terkait proses reimbursement perjalanan dinas bulan lalu. Sudah tiga minggu sejak saya mengajukan klaim biaya transportasi, hotel, dan uang makan selama kunjungan ke kantor cabang, tetapi dana tersebut belum juga masuk ke rekening saya. Di sistem, status pengajuan masih tertulis menunggu verifikasi, padahal semua bukti pembayaran dan invoice hotel sudah saya unggah lengkap sesuai prosedur. Mohon dicek apakah ada dokumen yang kurang atau ada kendala pada proses transfer dari bank, karena saldo pribadi saya sudah terpakai untuk menalangi pengeluaran tersebut. Terima kasih atas bantuannya.

| Hasil | Nilai |
|---|---|
| Kategori | **ACC/FINANCE** |
| Skor kategori terpilih | 27 |
| Confidence | 1 (skor ≥ 10 dibatasi menjadi 1) |
| Kata kunci cocok (maks. 10, `~` = cocok sebagian) | `pembayaran`, `~bayar`, `invoice`, `reimbursement`, `~reimburse`, `~reimburs`, `klaim`, `transfer`, `dana`, `uang` |
| Skor semua kategori | ACC/FINANCE 27, IT 3, OPERASIONAL 2, HR 1, General 0.3, SALES 0, CUSTOMER SERVICE 0, DIREKSI/DIREKTUR 0 |
| method | `keyword_matching` |
| Urgensi yang ditebak | `medium` (kata kunci: `mohon`, `~bantuan`) |

## Temuan dari pengujian

1. **Konfirmasi password hanya divalidasi di form** (Registrasi no. 4–5). Kalau API dipanggil langsung, akun tetap dibuat walaupun konfirmasinya berbeda.
2. **Komentar kosong hanya divalidasi di form** (Komentar no. 2–3). Kalau API dipanggil langsung, komentar berisi string kosong tersimpan.
3. **User yang sudah dinonaktifkan tidak bisa diaktifkan kembali** (Super admin no. 10). `PATCH` dengan `is_active: true` ditolak dengan `No fields to update`, dan tidak ada tombol aktifkan di UI.
4. **Nama di notifikasi persetujuan salah** (Approval no. 4). Pesan ke admin divisi tujuan menyebut nama **admin yang menyetujui** sebagai pengirim tiket, bukan nama user yang membuat tiket.
5. **Export admin memuat tiket yang tidak boleh dilihat admin itu.** Export PDF admin IT (status `all`) memuat tiket #30 (`pending`) dan #21 (`rejected`) dari divisi SALES, padahal keduanya tidak muncul di daftar tiket admin IT (`GET /api/tickets` hanya mengembalikan #20 yang sudah `approved`). Penyebabnya: query export memakai `JSON_CONTAINS(target_divisions, ...)` tanpa memeriksa `approval_status`. Temuan ini didapat dari request tambahan setelah skrip utama selesai, sehingga tidak dihitung di ringkasan.
6. **Respons nonaktifkan user masih berbunyi `User deleted successfully`** (Super admin no. 8). Padahal datanya tidak dihapus (`is_active = 0`). Teks di UI sudah diganti menjadi "Nonaktifkan", tetapi pesan API belum.

## Ringkasan

| Kelompok | Jumlah skenario | Sesuai | Tidak sesuai |
|---|---|---|---|
| 1. Login | 9 | 9 | 0 |
| 2. Registrasi | 5 | 4 | 1 |
| 3. Buat tiket | 5 | 5 | 0 |
| 4. Approval | 6 | 6 | 0 |
| 5. Urgensi & deadline | 7 | 7 | 0 |
| 6. Status tiket | 7 | 7 | 0 |
| 7. Komentar | 4 | 3 | 1 |
| 8. Export | 8 | 8 | 0 |
| 9. Super admin | 11 | 10 | 1 |
| 10. Otorisasi | 8 | 8 | 0 |
| 11. Classifier | 1 | 1 | 0 |
| **Total** | **71** | **68** | **3** |

Tiga skenario yang tidak sesuai adalah: konfirmasi password lewat API, komentar kosong lewat API, dan mengaktifkan kembali user. Dua yang pertama ditolak dengan benar kalau dilakukan lewat form di browser (baris uji browser bertanda Sesuai).

Tidak ada skenario dari daftar permintaan yang gagal dijalankan.

## Pembersihan setelah uji

- Database lokal dikembalikan ke kondisi **sebelum uji** dari backup `mysqldump`. Semua akun, tiket, komentar, dan notifikasi uji hilang, dan role dua super admin asli kembali seperti semula.
- File gambar yang diunggah selama uji (di `public/uploads/` dan `public/uploads/comments/`) dihapus. File lama tidak disentuh.
- Server dev dihentikan.
