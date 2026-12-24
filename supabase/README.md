# Backend Supabase

Backend memakai PostgreSQL terkelola Supabase. Setiap usaha memiliki ruang data sendiri, dengan akses yang dibatasi berdasarkan keanggotaan dan peran.

## Menyiapkan proyek

1. Buat proyek di [supabase.com/dashboard](https://supabase.com/dashboard).
2. Buka **SQL Editor**.
3. Jalankan `migrations/202612120001_initial_pos_backend.sql`.
4. Jalankan `migrations/202612120002_catalog_item_policy_and_fk_indexes.sql`.
5. Jalankan `migrations/202612120003_registration_approval_and_user_management.sql`.
6. Jalankan `migrations/202612160001_cashier_own_sale_receipts.sql`.
7. Jalankan `migrations/202612170001_catalog_item_images.sql`.
8. Jalankan `migrations/202612170002_catalog_item_images_3mb.sql`.
9. Jalankan `migrations/202612170003_qris_static_checkout.sql`.
10. Jalankan `migrations/202612170004_qris_checkout_role_schema_fix.sql`.
11. Jalankan `migrations/202612200001_catalog_item_delete_permission.sql`.
12. Jalankan `migrations/20261220072342_custom_receipt_settings.sql`.
13. Jalankan `migrations/202612220001_archive_catalog_items_with_stock_history.sql`.
14. Buka **Authentication → Sign In / Providers → Email** dan pastikan provider Email aktif. Matikan **Confirm email** supaya akun dapat langsung masuk tanpa membuka email.

Langkah di atas hanya untuk proyek baru yang masih kosong. Jangan menjalankan ulang migrasi lama pada proyek yang sudah dipakai; cukup jalankan file migrasi baru yang belum pernah diterapkan.

### Membuat admin pertama

Hanya admin yang dapat membuat usaha dari aplikasi, jadi admin pertama perlu disiapkan sekali lewat SQL Editor:

1. Daftarkan akun admin lewat aplikasi atau **Authentication → Users**.
2. Ganti email dan nama usaha di bawah ini, lalu jalankan:

```sql
with admin_user as (
  select id from auth.users where lower(email) = lower('admin@contoh.com')
), new_business as (
  insert into public.businesses (owner_id, name)
  select id, 'Nama Usaha' from admin_user
  returning owner_id
)
update public.registration_requests r
set status = 'approved', reviewed_by = b.owner_id, reviewed_at = now()
from new_business b
where r.user_id = b.owner_id;
```

Keanggotaan `admin` dan pengaturan usaha dibuat otomatis. Hasilnya harus `UPDATE 1`; jika `UPDATE 0`, periksa kembali emailnya.

## Pendaftaran dan akses

Pengguna mendaftar dengan nama, email, dan kata sandi. Akun baru dicatat sebagai pendaftaran yang menunggu tinjauan admin. Setelah masuk, pengguna melihat status pendaftarannya. Admin membuka menu **Manajemen pengguna** untuk menyetujui atau menolak pendaftaran. Persetujuan menghubungkan pengguna ke usaha aktif dengan peran `cashier`.

Daftar pengguna pada menu itu juga dapat mengubah peran antara `admin` dan `cashier`. Kasir melihat menu Kasir dan Transaksi; halaman transaksi hanya menampilkan transaksi dan rincian yang dibuat akun tersebut, serta menyediakan struk untuk dibuka dan dicetak ulang. Pengelolaan katalog, riwayat transaksi keseluruhan, biaya, laporan, pengaturan, dan pengguna hanya tersedia bagi admin. Kebijakan Row Level Security menjaga pembatasan akses transaksi tersebut.

Untuk memakai aplikasi pada proyek baru, siapkan admin pertama dengan langkah [Membuat admin pertama](#membuat-admin-pertama). Admin tersebut dapat membuat usaha tambahan dan meninjau pendaftaran kasir. Proyek aplikasi saat ini sudah memiliki admin dan usaha awal.

## Tabel dan fungsi

- `businesses`, `business_members`, `business_settings`: identitas usaha, anggota dan peran, serta preferensi.
- `registration_requests`: status persetujuan akun baru.
- `catalog_items`: barang/jasa, harga, modal per unit, dan stok opsional.
- `sales`, `sale_items`, `stock_movements`: transaksi, rincian saat transaksi, dan riwayat pergerakan stok.
- `expenses`: biaya usaha.

`checkout_sale` menghitung nilai dari harga dan pajak di database, memeriksa stok, lalu menyimpan transaksi dan pergerakan stok dalam satu transaksi database. `cancel_sale` memerlukan peran admin, alasan pembatalan, dan mengembalikan stok secara atomik. Fungsi admin mengelola pendaftaran dan peran pengguna.

## Pengaturan autentikasi

Hosted Supabase biasanya meminta verifikasi email secara default. Untuk alur aplikasi ini, matikan **Confirm email** pada provider Email. Saat opsi itu mati, Supabase langsung membuat sesi setelah pendaftaran. Supabase juga menganggap alamat tersebut sudah terkonfirmasi, sehingga admin tetap perlu meninjau setiap pendaftaran sebelum akun mendapat akses usaha. Lihat [konfigurasi autentikasi Supabase](https://supabase.com/docs/guides/auth/general-configuration).

Jika email sudah terdaftar, halaman akan menyarankan pengguna masuk dengan akun yang ada. Jika pendaftaran menghasilkan sesi tanpa verifikasi email, pengguna akan langsung melihat status tinjauan admin.

## Menghubungkan UI ke Supabase

UI memakai Supabase untuk pendaftaran, masuk, memilih usaha, serta membaca dan menyimpan katalog, transaksi, biaya, dan pengaturan. Setiap usaha dibatasi oleh Row Level Security. Transaksi dan perubahan stok memakai fungsi database agar stok diperiksa dan dicatat bersama transaksi.

File `supabase-client.js` berisi URL proyek dan **publishable key** untuk frontend publik. Jangan menaruh `service_role` key atau kata sandi database di frontend atau repository.

Admin mengatur QRIS statis di menu **Pengaturan** dengan mengunggah gambar QRIS merchant. Gambar disimpan di bucket privat dan hanya anggota usaha yang dapat membacanya. Kasir tetap perlu memastikan dana masuk secara manual; transaksi QRIS dinamis dan verifikasi otomatis memerlukan integrasi payment gateway.

Admin juga mengatur struk di menu **Pengaturan**: logo, slogan, alamat, nomor telepon, pesan penutup, serta tampilan nama kasir dan waktu transaksi. Migrasi `20261220072342_custom_receipt_settings.sql` menyimpan pengaturan struk dan nama kasir di Supabase.

GitHub Pages hanya melayani frontend statis. Database dan backend berjalan di Supabase.
