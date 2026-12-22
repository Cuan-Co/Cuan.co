# Cuan.Co POS

Aplikasi web point of sale untuk mencatat penjualan barang dan jasa. Frontend menggunakan Supabase untuk login, penyimpanan data, dan pembatasan akses berdasarkan peran.

## Fitur

- Katalog barang dan jasa, kasir, struk yang dapat disesuaikan dari menu Pengaturan, pembatalan transaksi, biaya, dan laporan.
- Admin dapat menghapus barang atau jasa dari katalog. Item dengan riwayat stok diarsipkan agar riwayat stok dan pembatalan transaksi tetap berfungsi.
- Pembayaran tunai dan QRIS statis per usaha. Admin mengunggah gambar QRIS dari pengaturan; kasir memeriksa dana masuk sebelum mengonfirmasi transaksi.
- Pendaftaran akun kasir tanpa verifikasi email. Pendaftaran baru menunggu persetujuan admin.
- Menu **Manajemen pengguna** untuk menyetujui pendaftar dan mengatur peran admin atau kasir.
- Menu operasional selain kasir hanya tersedia untuk admin.
- Data transaksi dan stok disimpan di Supabase dengan Row Level Security.

## Menyiapkan backend

Ikuti petunjuk di [`supabase/README.md`](supabase/README.md) untuk menyiapkan proyek, menjalankan migrasi, dan mengatur login.

File `supabase-client.js` berisi URL proyek dan publishable key yang dipakai frontend. Jangan menaruh `service_role` key atau kata sandi database di repository.

## Publikasi GitHub Pages

Buka **Settings → Pages**, pilih **Deploy from a branch**, lalu pilih branch `main` dan folder `/(root)`. GitHub Pages hanya melayani frontend; Supabase menyediakan autentikasi, database, dan backend.

QRIS memakai gambar statis milik merchant dan konfirmasi manual. Aplikasi belum terhubung ke payment gateway untuk membuat QRIS dinamis atau memverifikasi pembayaran otomatis.
