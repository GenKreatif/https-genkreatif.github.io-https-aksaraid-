# AKSARA.ID — Website Penjualan & Checkout WhatsApp Full-Stack

Website katalog dan pemesanan **AKSARA.ID** yang terhubung langsung ke WhatsApp dengan pesan otomatis, lengkap dengan **server Express (Node.js)**, **panel admin CRUD** untuk mengedit produk/kategori/harga/gambar apa saja yang dijual, pencatatan pesanan otomatis, serta struktur proyek siap disinkronkan ke **GitHub**.

## Fitur Utama

- **Checkout WhatsApp Otomatis** — Pesan instan per produk maupun multi-item dari keranjang belanja lengkap dengan ID pesanan, rincian harga yang dihitung ulang oleh server, data pemesan, dan tombol salin pesan.
- **Panel Admin (`Kelola Toko`)** — Tambah, edit, duplikat, hapus, atau ubah status stok (`Tersedia` / `Habis`) untuk produk dan jasa apa saja, lengkap dengan dukungan unggah foto produk sendiri.
- **Kategori & Tampilan Fleksibel** — Buat atau hapus kategori sesuai jenis usaha, serta edit nama toko, nomor WhatsApp tujuan, judul hero, jam operasional, dan kalimat pembuka pesan.
- **Server Pencatat Pesanan** — Setiap pesanan yang dikirim ke WhatsApp tercatat di server sehingga admin dapat memantau dan memperbarui status (`Baru`, `Diproses`, `Selesai`, `Dibatalkan`).
- **Backup & Restore JSON** — Ekspor atau impor katalog toko dalam format `.json` agar aman dicadangkan bersama repositori GitHub.

## Struktur Direktori

```text
├── data/
│   ├── store.json      # Data katalog, kategori, dan pengaturan toko (publik)
│   └── private.json    # Kredensial admin ter-hash & riwayat pesanan (di-ignore Git)
├── public/
│   └── assets/         # Aset banner & media statis
├── src/
│   ├── components/     # Komponen antarmuka React & Panel Admin
│   ├── data/           # Konfigurasi & katalog awal
│   └── utils/          # Pembentuk pesan otomatis & helper API
├── server.ts           # Server Express API + Vite middleware
├── .env.example        # Contoh variabel environment server
└── package.json        # Script dev, build, start, dan lint
```

## Menjalankan Secara Lokal

1. Instal dependensi:
   ```bash
   npm install
   ```
2. Salin `.env.example` menjadi `.env` (opsional, Anda bisa mengatur `ADMIN_PASSCODE` untuk mengunci akses admin di level server):
   ```bash
   cp .env.example .env
   ```
3. Jalankan server pengembangan (frontend + backend pada port 3000):
   ```bash
   npm run dev
   ```
4. Build untuk produksi:
   ```bash
   npm run build
   NODE_ENV=production npm start
   ```

## Keamanan Panel Admin

- Saat pertama kali membuka menu **Kelola Toko**, jika `ADMIN_PASSCODE` belum diset di environment server, aplikasi menampilkan formulir pembuatan password admin satu kali yang langsung di-hash dengan `scrypt`.
- Jika `ADMIN_PASSCODE` diatur pada environment server (atau panel Secrets), nilai tersebut otomatis menggantikan password lokal.
- File `data/private.json` sudah masuk `.gitignore` sehingga hash password dan data kontak pelanggan tidak ikut terkirim ke repositori GitHub.

## Deploy Gratis via GitHub + Render

1. Push proyek ini ke repositori **GitHub** Anda.
2. Buat akun gratis di [Render](https://render.com), pilih **New → Web Service**, lalu hubungkan repositori GitHub tersebut (Render juga otomatis mendeteksi `render.yaml`).
3. Pastikan konfigurasi build & start:
   - **Build Command**: `npm install --include=dev && npm run build`
   - **Start Command**: `./node_modules/.bin/tsx server.ts`
4. Tambahkan Environment Variable di dashboard Render:
   - `NODE_ENV` = `production`
   - `SITE_URL` = alamat URL gratis dari Render (misalnya `https://aksara-id.onrender.com`) atau domain resmi Anda jika sudah dihubungkan
   - `ADMIN_PASSCODE` = *(opsional)* password kuat untuk mengunci panel **Kelola Toko**
5. Setelah deploy selesai, buka tautan `https://<nama-anda>.onrender.com` dan sambungkan domain resmi kapan saja lewat tab **Settings → Custom Domains** di Render.

