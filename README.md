# Kasir Bersama POS

Aplikasi web point of sale untuk mencatat penjualan barang dan jasa. Frontend menggunakan Supabase untuk login, penyimpanan data, dan pembatasan akses berdasarkan peran.

## Fitur

- Katalog barang dan jasa, kasir, struk, pembatalan transaksi, biaya, laporan, dan pengaturan usaha.
- Pendaftaran akun kasir tanpa verifikasi email. Pendaftaran baru menunggu persetujuan admin.
- Menu **Manajemen pengguna** untuk menyetujui pendaftar dan mengatur peran admin atau kasir.
- Menu operasional selain kasir hanya tersedia untuk admin.
- Data transaksi dan stok disimpan di Supabase dengan Row Level Security.

## Menyiapkan backend

Ikuti petunjuk di [`supabase/README.md`](supabase/README.md) untuk menyiapkan proyek, menjalankan migrasi, dan mengatur login.

File `supabase-client.js` berisi URL proyek dan publishable key yang dipakai frontend. Jangan menaruh `service_role` key atau kata sandi database di repository.

## Publikasi GitHub Pages

Buka **Settings → Pages**, pilih **Deploy from a branch**, lalu pilih branch `main` dan folder `/(root)`. GitHub Pages hanya melayani frontend; Supabase menyediakan autentikasi, database, dan backend.

Pembayaran non-tunai dicatat manual; aplikasi tidak memverifikasi transfer atau pembayaran QR.
