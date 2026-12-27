# Cuan.Co POS

Aplikasi web point of sale untuk mencatat penjualan barang dan jasa. Frontend dibuat dengan React, Vite, dan MUI, serta menggunakan Supabase untuk login, penyimpanan data, dan pembatasan akses berdasarkan peran.

## Fitur

- Katalog barang dan jasa, kasir, struk yang dapat disesuaikan dari menu Pengaturan dan dikirim ke pelanggan sebagai link PDF lewat WhatsApp, pembatalan transaksi, biaya, dan laporan.
- Laporan keuangan dalam PDF dan Excel: laba rugi, neraca, arus kas, dan jurnal. Bulan yang sudah diserahkan dapat dikunci.
- Admin dapat mengisi saldo awal neraca serta mencatat pembelian stok, modal, prive, utang, dan aset tetap.
- Admin dapat menghapus barang atau jasa dari katalog. Item dengan riwayat stok diarsipkan agar riwayat stok dan pembatalan transaksi tetap berfungsi.
- Pesanan yang diantar dari Kasir, dengan ongkir, titik tujuan, dan tombol rute ke Google Maps. Menu **Pengiriman** mencatat pengantar dan status, serta mencetak surat jalan.
- Akun kurir yang hanya melihat tugas antarnya. Selama mengantar, kurir dapat membagikan posisinya kepada admin dan pembuat pengiriman.
- Tautan sekali pakai untuk pelanggan, yang mengirim titik lokasinya ke pengiriman tanpa akun. Admin dapat menghapus data penerima setelah pengiriman berakhir.
- Pembayaran tunai dan QRIS statis per usaha. Admin mengunggah gambar QRIS dari pengaturan; kasir memeriksa dana masuk sebelum mengonfirmasi transaksi.
- Pendaftaran akun kasir dan kurir tanpa verifikasi email. Pendaftaran baru menunggu persetujuan admin.
- Menu **Pengguna** untuk menyetujui pendaftar dan mengatur peran admin, kasir, atau kurir.
- Kasir hanya melihat Kasir, Transaksi, dan Pengiriman. Kurir hanya melihat Pengiriman. Menu lain untuk admin.
- Data transaksi dan stok disimpan di Supabase dengan Row Level Security.

## Menjalankan di komputer

Perlu Node.js 22.12 atau lebih baru.

```sh
npm install
npm run dev:mock   # data contoh di memori, tidak menyentuh Supabase
npm run dev        # terhubung ke proyek Supabase
npm test
npm run build      # hasil build ada di folder dist/
```

Pada mode contoh, masuk dengan `admin@example.test`, `kasir@example.test`, atau `kurir@example.test` dan kata sandi apa saja (minimal 6 karakter).

Kode halaman ada di `src/pages`, akses data di `src/backend`, dan arah desain di [`DESIGN.md`](DESIGN.md).

## Menyiapkan backend

Ikuti petunjuk di [`supabase/README.md`](supabase/README.md) untuk menyiapkan proyek, menjalankan migrasi, dan mengatur login.

File `src/backend/supabase.js` berisi URL proyek dan publishable key yang dipakai frontend. Jangan menaruh `service_role` key atau kata sandi database di repository.

## Publikasi GitHub Pages

Aplikasi perlu di-build sebelum dipublikasikan. Buka **Settings → Pages**, lalu ubah **Source** menjadi **GitHub Actions**. Workflow `.github/workflows/pages.yml` menjalankan tes, membuat build, dan memublikasikannya setiap ada push ke `main`. Pilihan lama, **Deploy from a branch**, akan menampilkan halaman kosong.

GitHub Pages hanya melayani frontend; Supabase menyediakan autentikasi, database, dan backend.

QRIS memakai gambar statis milik merchant dan konfirmasi manual. Aplikasi belum terhubung ke payment gateway untuk membuat QRIS dinamis atau memverifikasi pembayaran otomatis.
