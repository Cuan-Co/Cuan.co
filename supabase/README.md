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
14. Jalankan `migrations/202612240001_checkout_whole_rupiah.sql`.
15. Jalankan `migrations/202612240002_scope_registrations_to_business.sql`.
16. Buka **Authentication → Sign In / Providers → Email** dan pastikan provider Email aktif. Matikan **Confirm email** supaya akun dapat langsung masuk tanpa membuka email.

Migrasi persetujuan pengguna, gambar katalog, QRIS, penghapusan item, dan pengaturan struk perlu diterapkan pada proyek Supabase yang dipakai aplikasi ini. Saat menyiapkan proyek baru, jalankan seluruh migrasi dengan urutan di atas.

## Pendaftaran dan akses

Pengguna mendaftar dengan nama, kode usaha, email, dan kata sandi. Setiap usaha memiliki kode sendiri yang dilihat admin di menu **Pengguna** dan dibagikan kepada calon kasir. Pendaftaran hanya terlihat oleh admin usaha pemilik kode. Jika kodenya salah atau belum diisi, pengguna diminta memasukkannya setelah masuk. Akun baru dicatat sebagai pendaftaran yang menunggu tinjauan admin. Setelah masuk, pengguna melihat status pendaftarannya. Admin membuka menu **Pengguna** untuk menyetujui atau menolak pendaftaran. Persetujuan menghubungkan pengguna ke usaha aktif dengan peran `cashier`.

Daftar pengguna pada menu itu juga dapat mengubah peran antara `admin` dan `cashier`. Kasir melihat menu Kasir dan Transaksi; halaman transaksi hanya menampilkan transaksi dan rincian yang dibuat akun tersebut, serta menyediakan struk untuk dibuka dan dicetak ulang. Pengelolaan katalog, riwayat transaksi keseluruhan, biaya, laporan, pengaturan, dan pengguna hanya tersedia bagi admin. Kebijakan Row Level Security menjaga pembatasan akses transaksi tersebut.

Hanya admin yang dapat membuat usaha dari aplikasi, jadi admin dan usaha pertama pada proyek baru dibuat lewat **SQL Editor**. Daftarkan dulu akun admin di aplikasi (kode usaha boleh diisi teks apa saja karena belum ada usaha), lalu ganti email dan nama usaha di bawah ini dan jalankan satu kali:

```sql
do $$
declare
  admin_email constant text := 'admin@contoh.com';
  business_name constant text := 'Nama Usaha';
  admin_id uuid;
begin
  select id into admin_id from auth.users where lower(email) = lower(admin_email);
  if admin_id is null then
    raise exception 'Akun % belum terdaftar.', admin_email;
  end if;
  insert into public.businesses (owner_id, name) values (admin_id, business_name);
  update public.registration_requests
  set status = 'approved', reviewed_by = admin_id, reviewed_at = now()
  where user_id = admin_id;
end;
$$;
```

Pemilik usaha otomatis menjadi anggota `admin`. Admin tersebut dapat membuat usaha tambahan dan meninjau pendaftaran kasir. Proyek aplikasi saat ini sudah memiliki admin dan usaha awal, jadi langkah ini tidak perlu dijalankan di sana.

## Tabel dan fungsi

- `businesses`, `business_members`, `business_settings`: identitas usaha, anggota dan peran, serta preferensi.
- `registration_requests`: status persetujuan akun baru.
- `catalog_items`: barang/jasa, harga, modal per unit, dan stok opsional.
- `sales`, `sale_items`, `stock_movements`: transaksi, rincian saat transaksi, dan riwayat pergerakan stok.
- `expenses`: biaya usaha.

`checkout_sale` menghitung nilai dari harga dan pajak di database dalam rupiah bulat, memeriksa stok, lalu menyimpan transaksi dan pergerakan stok dalam satu transaksi database. `cancel_sale` memerlukan peran admin, alasan pembatalan, dan mengembalikan stok secara atomik. Fungsi admin mengelola pendaftaran dan peran pengguna.

## Pengaturan autentikasi

Hosted Supabase biasanya meminta verifikasi email secara default. Untuk alur aplikasi ini, matikan **Confirm email** pada provider Email. Saat opsi itu mati, Supabase langsung membuat sesi setelah pendaftaran. Supabase juga menganggap alamat tersebut sudah terkonfirmasi, sehingga admin tetap perlu meninjau setiap pendaftaran sebelum akun mendapat akses usaha. Lihat [konfigurasi autentikasi Supabase](https://supabase.com/docs/guides/auth/general-configuration).

Jika email sudah terdaftar, halaman akan menyarankan pengguna masuk dengan akun yang ada. Jika pendaftaran menghasilkan sesi tanpa verifikasi email, pengguna akan langsung melihat status tinjauan admin.

## Menghubungkan UI ke Supabase

UI memakai Supabase untuk pendaftaran, masuk, memilih usaha, serta membaca dan menyimpan katalog, transaksi, biaya, dan pengaturan. Setiap usaha dibatasi oleh Row Level Security. Transaksi dan perubahan stok memakai fungsi database agar stok diperiksa dan dicatat bersama transaksi.

File `src/backend/supabase.js` berisi URL proyek dan **publishable key** untuk frontend publik. Jangan menaruh `service_role` key atau kata sandi database di frontend atau repository.

Admin mengatur QRIS statis di menu **Pengaturan** dengan mengunggah gambar QRIS merchant. Gambar disimpan di bucket privat dan hanya anggota usaha yang dapat membacanya. Kasir tetap perlu memastikan dana masuk secara manual; transaksi QRIS dinamis dan verifikasi otomatis memerlukan integrasi payment gateway.

Admin juga mengatur struk di menu **Pengaturan**: logo, slogan, alamat, nomor telepon, pesan penutup, serta tampilan nama kasir dan waktu transaksi. Migrasi `20261220072342_custom_receipt_settings.sql` menyimpan pengaturan struk dan nama kasir di Supabase.

Migrasi `202612240002_scope_registrations_to_business.sql` menghubungkan pendaftaran ke satu usaha. Jalankan migrasi ini sebelum menerbitkan frontend yang memakai kode usaha.

GitHub Pages hanya melayani frontend statis. Database dan backend berjalan di Supabase.
