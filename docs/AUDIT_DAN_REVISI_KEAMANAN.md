# Dokumentasi Audit Keamanan, Stabilitas, dan Revisi Kode

**Proyek:** `sistem-helpdesk-nlp-sjpl`  
**Tanggal:** 11 Desember 2026  
**Repository:** `https://github.com/LeonhartAnnie6970/sistem-helpdesk-nlp.git` (branch `main`)

---

## 1. Ringkasan Audit Awal

Audit dilakukan secara menyeluruh pada sisi **Frontend**, **Backend/API Next.js**, **Koneksi Database**, dan **Layanan Python NLP (`nlp_api/`)** dengan fokus pada:
1. Keamanan kredensial/secret dan eksposur data sensitif.
2. Validasi input dan otorisasi endpoint API.
3. Pencegahan *crash* / layar putih (*white screen*) di sisi Frontend saat data kosong atau API gagal.
4. Pembersihan kode duplikat dan kode yang tidak terpakai (*dead code*).

---

## 2. Daftar Perbaikan yang Telah Dikerjakan

### A. Keamanan & Validasi Backend

1. **Validasi Parameter `ticketId` pada Route Dinamis**
   - **File:**
     - `app/api/tickets/[id]/route.ts` (`GET`, `PATCH`, `DELETE`)
     - `app/api/tickets/[id]/comments/route.ts` (`GET`, `POST`)
     - `app/api/tickets/[id]/approval/route.ts` (`PATCH`)
   - **Perubahan:** Mengganti `parseInt(id)` dengan `Number(id)` dan menambahkan validasi `!Number.isInteger(ticketId) || ticketId <= 0` (mengembalikan HTTP `400`).
   - **Tujuan:** Mencegah parameter URL non-angka berubah menjadi `NaN` dan memicu error SQL `500` pada `mysql2`.

2. **Validasi Input `notificationId`, Judul/Deskripsi Tiket, dan Registrasi**
   - **`app/api/admin/notifications/route.ts` (`PATCH`):** Menambahkan validasi `!notificationId || isNaN(Number(notificationId))` sebelum query `UPDATE`.
   - **`app/api/tickets/route.ts` (`POST`):** Memastikan `title` dan `description` bertipe `string` dan tidak kosong setelah `.trim()`.
   - **`app/api/auth/register/route.ts` (`POST`):** Menambahkan validasi panjang password minimal 6 karakter dan format email serta normalisasi email.

3. **Sanitasi Upload File Gambar**
   - **`app/api/upload/route.ts`:**
     - Membatasi tipe file ke format gambar aman (`image/jpeg`, `image/png`, `image/webp`, `image/gif`) untuk mencegah upload SVG yang berpotensi membawa script XSS.
     - Sanitasi nama file menggunakan `path.basename(...)` dan regex karakter aman untuk mencegah *path traversal*.

4. **Menghapus Kebocoran Detail Error Internal**
   - **`app/api/user/profile/route.ts` (`GET`):** Menghapus `details: error.message` dari response JSON `500`.
   - **`nlp_api/app.py`:** Menghapus `str(e)` / `detail` pada response `500` di endpoint `/classify`, `/classify-enhanced`, `/classify-batch`, dan `/categories`, serta memperbaiki indentasi blok `except`.

5. **Guard Environment Variable Database Production**
   - **`lib/db.ts`:** Menambahkan pengecekan `isProduction` agar melempar error jika `DB_HOST`, `DB_USER`, atau `DB_NAME` belum diset di environment production.

---

### B. Stabilitas Frontend (Pencegahan Crash / Layar Putih)

1. **Validasi `res.ok` di Layout Dashboard**
   - **`app/dashboard/layout.tsx`** dan **`app/admin/dashboard/layout.tsx`:** Menambahkan `if (!res.ok) throw new Error("Session invalid")` sebelum `res.json()` pada pengecekan `/api/user/profile`.
2. **Pengecekan `response.ok` & Fallback Array di Panel Notifikasi Admin**
   - **`components/admin-notifications-panel.tsx`:** Menambahkan `if (!response.ok) return`, fallback `unreadCount || 0`, dan `Array.isArray(data.notifications) ? data.notifications : []`.
3. **Null-Safety Pencarian & Daftar Tiket**
   - **`components/super-admin-tickets-panel.tsx`:** Memastikan `setTickets(Array.isArray(data) ? data : [])` dan memakai `(field || "").toLowerCase()` pada pencarian agar tidak crash saat field bernilai `null`.
   - **`components/division-monitoring-dashboard.tsx`:** Menambahkan `Array.isArray(data) ? data : []` sebelum `setTickets`.
   - **`components/admin-stats.tsx`:** Menambahkan fallback `|| []` pada `stats.byStatus`, `stats.byCategory`, dan `stats.recentTickets` sebelum `.map()` / render chart.

---

### C. Kerapian Kode, Duplikasi, dan Konfigurasi Build

1. **Sentralisasi `parseTargetDivisions`**
   - Mengganti 6 definisi fungsi lokal `parseTargetDivisions` dengan `import { parseTargetDivisions } from "@/lib/utils"` pada:
     - `app/api/tickets/export/route.ts`
     - `app/api/tickets/[id]/route.ts`
     - `app/api/tickets/[id]/comments/route.ts`
     - `components/incoming-tickets.tsx`
     - `components/outgoing-tickets.tsx`
     - `components/super-admin-images-gallery.tsx`
2. **Pembersihan `console.log` Debug di Frontend**
   - Menonaktifkan/menghapus `console.log` yang mencetak data tiket/user di `components/incoming-tickets.tsx`, `components/outgoing-tickets.tsx`, `components/division-monitoring-dashboard.tsx`, dan `components/ticket-detail-modal.tsx`.
3. **Penonaktifan Dead Code**
   - Menonaktifkan `getAuthData()` di `lib/auth.ts` dan komponen tidak terpakai `components/ui/spinner.tsx`.
4. **Konfigurasi Next.js**
   - Memperbarui `next.config.mjs` (pengecekan build TypeScript).

---

## 3. Catatan Keamanan Tambahan untuk Environment Production

1. **Password Default Akun Seed:** Pastikan seluruh akun di database production tidak lagi menggunakan password default `admin123` (dari `scripts/02-seed-data.sql` / `scripts/03-setup-passwords.js`), dan **jangan** menjalankan `scripts/03-setup-passwords.js` di database production.
2. **Layanan `nlp_api/app.py`:** Aplikasi Next.js saat ini menggunakan klasifikasi TypeScript di `lib/nlp-classifier.ts`. Jika `nlp_api/app.py` tidak dipakai di production, tidak perlu dijalankan. Jika dijalankan, pastikan port `8000` tidak terekspos langsung ke internet publik tanpa autentikasi/firewall.
3. **Environment Variables Production:** Pastikan di server/hosting production sudah terisi lengkap:
   - `DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD`, `DB_NAME`
   - `JWT_SECRET` (acak & panjang, berbeda dari development)
   - `BLOB_PROFILE_READ_WRITE_TOKEN` (jika menggunakan `@vercel/blob`)

---

## 4. Langkah Update ke Live Production

1. **Pastikan build lokal bersih sebelum push:**
   ```bash
   npm run build
   ```
2. **Periksa file yang akan di-commit (pastikan `.env.local` tidak ikut ter-track):**
   ```bash
   git status
   ```
3. **Commit dan push ke branch `main`:**
   ```bash
   git add .
   git commit -m "chore: security audit fixes, input validation, and null-safety improvements"
   git push origin main
   ```
4. **Deploy ke Production:**
   - **Jika menggunakan Vercel (auto-deploy dari GitHub):** Tunggu proses build & deploy di dashboard Vercel selesai, lalu cek *Environment Variables* di Settings Vercel (`DB_HOST`, `DB_USER`, `DB_NAME`, `DB_PASSWORD`, `JWT_SECRET`).
   - **Jika menggunakan VPS / Server Sendiri:**
     ```bash
     git pull origin main
     npm install
     npm run build
     pm2 restart all   # atau restart service systemd / docker container Anda
     ```
5. **Verifikasi Setelah Deploy:**
   - Coba login, buka dashboard user/admin/super-admin, buat tiket baru, upload gambar, dan cek notifikasi untuk memastikan seluruh alur berjalan normal di live production.
