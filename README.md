# Kasir Bersama POS

Aplikasi web Point of Sale umum untuk mencatat penjualan barang dan jasa. Folder ini berisi frontend prototipe dan fondasi backend Supabase.

**Slug repository yang dipilih:** `kasir-bersama-pos`

## Frontend prototipe

- Katalog barang/jasa, keranjang, pembayaran, struk, pembatalan transaksi, biaya, laporan, dan pengaturan.
- Saat ini frontend menyimpan data demo di `localStorage`, sehingga belum tersinkron antar perangkat atau pengguna.
- Github Pages dapat menayangkan frontend statis dari root repository.

## Backend

Skema PostgreSQL Supabase, login dan peran pengguna, pembatasan data per usaha dengan Row Level Security, serta fungsi transaksi ada di folder [`supabase`](supabase/README.md). Backend sudah disiapkan tetapi belum tersambung ke UI prototipe. Ikuti panduan di sana untuk membuat proyek dan menjalankan migrasi.

GitHub Pages tidak menjalankan server backend; Supabase menjadi layanan database dan backend terpisah. Paket gratis Supabase dapat digunakan untuk mulai, dengan batas pemakaian dan kemungkinan proyek dijeda saat tidak aktif. [Lihat paket Supabase](https://supabase.com/pricing).

## Publikasi GitHub Pages

Setelah repository tersedia, buka **Settings → Pages**, pilih **Deploy from a branch**, branch `main`, folder `/(root)`, lalu simpan. Dokumentasi: [GitHub Pages](https://docs.github.com/en/pages/getting-started-with-github-pages/creating-a-github-pages-site).

## Batasan yang masih ada

Sebelum UI dihubungkan ke Supabase, aplikasi hanya demo lokal per browser. Pembayaran non-tunai hanya dicatat manual; aplikasi tidak memverifikasi transfer atau QR.


