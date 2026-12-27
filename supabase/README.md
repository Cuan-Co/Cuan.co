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
16. Jalankan `migrations/202612250001_financial_records.sql`.
17. Jalankan `migrations/202612250002_financial_report.sql`.
18. Jalankan `migrations/202612270001_remove_discount_cap.sql`.
19. Jalankan `migrations/202612270002_delivery_orders.sql`.
20. Jalankan `migrations/202612270003_courier_role.sql`.
21. Jalankan `migrations/202612270004_customer_location.sql`.
22. Jalankan `migrations/202612270005_sale_receipts.sql`.
23. Buka **Authentication → Sign In / Providers → Email** dan pastikan provider Email aktif. Matikan **Confirm email** supaya akun dapat langsung masuk tanpa membuka email.

Langkah di atas hanya untuk proyek baru yang masih kosong. Pada proyek yang sudah dipakai, jangan menjalankan ulang migrasi lama. Jalankan hanya file migrasi yang belum pernah diterapkan.

Pada proyek yang sudah dipakai, jalankan `202612240002_scope_registrations_to_business.sql` tepat sebelum menerbitkan frontend yang meminta kode usaha. Pendaftaran dari frontend lama tidak membawa kode, jadi tidak terlihat admin sampai pendaftar mengisi kode di frontend baru.

Jalankan `202612250001_financial_records.sql` sebelum menerbitkan frontend yang memakai saldo awal neraca dan pembelian stok. Frontend lama tetap berjalan setelah migrasi ini. File ini mengganti fungsi `adjust_stock` dan `cancel_sale`, jadi simpan dulu definisi kedua fungsi itu dari proyek dan bandingkan dengan versi di repositori.

Lalu jalankan `202612250002_financial_report.sql`. File ini menambah fungsi laporan keuangan, kunci periode, dan kode akun, tanpa mengubah data yang ada.

Jalankan `202612270001_remove_discount_cap.sql` sebelum menerbitkan frontend yang memakai diskon persen di keranjang. File ini mengubah batas diskon semua usaha menjadi 100%, karena batas itu tidak lagi ada di Pengaturan. Tanpa migrasi ini, diskon di atas batas lama ditolak saat transaksi disimpan. Frontend lama tetap berjalan setelahnya.

Jalankan `202612270002_delivery_orders.sql` setelah semua migrasi di atas dan sebelum menerbitkan frontend yang memiliki menu Pengiriman. File ini menambah tabel dan fungsi pengiriman, titik lokasi usaha, serta penanda baris ongkir, tanpa mengubah transaksi, stok, atau laporan yang ada. Tanpa migrasi ini, pilihan Diantar dan menu Pengiriman tidak muncul, dan kasir tetap berjalan.

Jalankan `202612270003_courier_role.sql` setelah migrasi pengiriman dan sebelum menerbitkan frontend yang memiliki peran Kurir. File ini menambah peran `courier` dan posisi kurir, serta mempersempit akses baca pengaturan dan katalog menjadi admin dan kasir. Frontend lama tetap berjalan setelahnya, tetapi jangan membuat akun kurir sebelum frontend baru terbit, karena frontend lama memperlakukannya sebagai kasir.

Jalankan `202612270004_customer_location.sql` setelah migrasi kurir dan sebelum menerbitkan frontend yang memiliki tombol **Minta titik ke pelanggan**. File ini menambah tautan lokasi untuk pelanggan, penghapusan data penerima, ongkir awal, dan pengiriman untuk transaksi yang sudah dibayar. Transaksi, stok, laporan, dan pengiriman yang ada tidak berubah. Tanpa migrasi ini, keempat fitur itu tidak muncul. Frontend lama tetap berjalan setelahnya.

Jalankan `202612270005_sale_receipts.sql` sebelum menerbitkan frontend yang memiliki tombol **Kirim WhatsApp** di struk. File ini menambah bucket privat `sale-receipts` beserta aturan aksesnya, tanpa mengubah tabel atau data yang ada. Tanpa migrasi ini, tombolnya tetap muncul tetapi link struk gagal dibuat, sedangkan pembayaran dan cetak struk tetap berjalan. Langkah dan daftar ujinya ada di [deploy/struk-whatsapp.md](deploy/struk-whatsapp.md).

Langkah lengkapnya, dari pemeriksaan dan cadangan sampai verifikasi, ada di [deploy/README.md](deploy/README.md).

## Pendaftaran dan akses

Pengguna mendaftar dengan nama, kode usaha, email, dan kata sandi. Setiap usaha memiliki kode sendiri. Admin melihatnya di menu **Pengguna** dan membagikannya kepada calon kasir atau kurir. Pendaftaran hanya terlihat oleh admin usaha pemilik kode. Jika kodenya salah, pengguna diminta mengisinya lagi setelah masuk. Akun baru dicatat sebagai pendaftaran yang menunggu tinjauan admin. Setelah masuk, pengguna melihat status pendaftarannya. Admin membuka menu **Pengguna** untuk menyetujui atau menolak pendaftaran. Persetujuan menghubungkan pengguna ke usaha aktif dengan peran `cashier` atau `courier`, sesuai pilihan admin.

Daftar pengguna pada menu itu juga dapat mengubah peran antara `admin`, `cashier`, dan `courier`. Peran tidak dapat diubah selama orangnya sedang mengantar. Kurir hanya melihat menu Pengiriman, berisi kiriman yang ditugaskan kepadanya, tanpa harga. Kasir melihat menu Kasir, Transaksi, dan Pengiriman; halaman transaksi hanya menampilkan transaksi dan rincian yang dibuat akun tersebut, serta menyediakan struk untuk dibuka dan dicetak ulang. Pengelolaan katalog, riwayat transaksi keseluruhan, biaya, laporan, pengaturan, dan pengguna hanya tersedia bagi admin. Kebijakan Row Level Security menjaga pembatasan akses transaksi tersebut.

Hanya admin yang dapat membuat usaha dari aplikasi, jadi admin dan usaha pertama pada proyek baru dibuat lewat **SQL Editor**. Daftarkan dulu akun admin di aplikasi, lalu ganti email dan nama usaha di bawah ini dan jalankan satu kali:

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
- `stock_purchases`: pembelian stok beserta cara bayarnya.
- `financial_openings`, `financial_opening_items`, `financial_opening_changes`: saldo awal neraca, persediaan awal per barang, dan riwayat perbaikannya.
- `financial_entries`, `fixed_assets`: modal, prive, utang, pinjaman, pindah dana, dan aset tetap.
- `inventory_value_changes`: perubahan nilai persediaan tanpa perubahan jumlah.
- `delivery_orders`, `delivery_events`: pengiriman beserta penerima dan tujuannya, dan riwayat statusnya.
- `courier_positions`: posisi terakhir setiap pengantar. Barisnya dihapus saat kiriman terakhir yang diantarnya berakhir.
- `delivery_location_links`: tautan sekali pakai untuk pelanggan. Hanya hash tokennya yang disimpan.

Tabel saldo awal, pembelian, dana, aset, dan nilai persediaan hanya dapat dibaca admin, dan hanya ditulis lewat fungsi database: `activate_financial_report`, `update_financial_opening`, `record_stock_purchase`, `cancel_stock_purchase`, `record_financial_entry`, dan `cancel_financial_entry`.

Tabel pengiriman dan posisi tidak dapat dibaca langsung karena memuat alamat pelanggan dan lokasi kurir. Aplikasi memakai `list_deliveries`, `check_deliveries`, `list_delivery_people`, `update_delivery_order`, `assign_delivery`, `set_delivery_status`, `report_courier_position`, `stop_sharing_position`, `set_live_location`, `get_sale_delivery`, `create_delivery_order`, `create_location_link`, dan `erase_delivery_recipient`, yang memeriksa siapa pemanggilnya. Kasir hanya mendapat pengiriman yang dibuatnya atau ditugaskan kepadanya, dan kurir hanya yang ditugaskan kepadanya. `checkout_delivery_sale` menyimpan pembayaran, ongkir, dan pengiriman dalam satu transaksi database. Saat transaksi dibatalkan, pengiriman yang belum berangkat ikut batal.

Pelanggan tidak memiliki akun, jadi `read_location_link` dan `submit_customer_location` dapat dipanggil tanpa masuk. Keduanya hanya bekerja dengan token yang masih berlaku, dan token itu hanya membuka nama usaha serta nomor pengiriman. Setelah 20 token salah dalam satu jam, alamat jaringan yang sama ditolak sampai jam itu lewat.

`checkout_sale` menghitung nilai dari harga dan pajak di database dalam rupiah bulat, memeriksa stok, lalu menyimpan transaksi dan pergerakan stok dalam satu transaksi database. `cancel_sale` memerlukan peran admin, alasan pembatalan, dan mengembalikan stok secara atomik. Fungsi admin mengelola pendaftaran dan peran pengguna.

## Pengaturan autentikasi

Hosted Supabase biasanya meminta verifikasi email secara default. Untuk alur aplikasi ini, matikan **Confirm email** pada provider Email. Saat opsi itu mati, Supabase langsung membuat sesi setelah pendaftaran. Supabase juga menganggap alamat tersebut sudah terkonfirmasi, sehingga admin tetap perlu meninjau setiap pendaftaran sebelum akun mendapat akses usaha. Lihat [konfigurasi autentikasi Supabase](https://supabase.com/docs/guides/auth/general-configuration).

Jika email sudah terdaftar, halaman akan menyarankan pengguna masuk dengan akun yang ada. Jika pendaftaran menghasilkan sesi tanpa verifikasi email, pengguna akan langsung melihat status tinjauan admin.

## Menghubungkan UI ke Supabase

UI memakai Supabase untuk pendaftaran, masuk, memilih usaha, serta membaca dan menyimpan katalog, transaksi, biaya, dan pengaturan. Setiap usaha dibatasi oleh Row Level Security. Transaksi dan perubahan stok memakai fungsi database agar stok diperiksa dan dicatat bersama transaksi.

File `src/backend/supabase.js` berisi URL proyek dan **publishable key** untuk frontend publik. Jangan menaruh `service_role` key atau kata sandi database di frontend atau repository.

Admin mengatur QRIS statis di menu **Pengaturan** dengan mengunggah gambar QRIS merchant. Gambar disimpan di bucket privat dan hanya anggota usaha yang dapat membacanya. Kasir tetap perlu memastikan dana masuk secara manual; transaksi QRIS dinamis dan verifikasi otomatis memerlukan integrasi payment gateway.

Admin juga mengatur struk di menu **Pengaturan**: logo, slogan, alamat, nomor telepon, pesan penutup, serta tampilan nama kasir dan waktu transaksi. Migrasi `20261220072342_custom_receipt_settings.sql` menyimpan pengaturan struk dan nama kasir di Supabase.

Struk PDF untuk pelanggan disimpan di bucket privat `sale-receipts`, satu file per transaksi. Admin dapat menyimpan struk semua transaksi usahanya, dan kasir hanya transaksi yang dibuatnya. Pelanggan membukanya lewat link yang berlaku 30 hari, tanpa akun. Siapa pun yang memegang link itu dapat membukanya, dan link hanya dapat ditarik dengan menghapus filenya di **Storage**. Saat struk lain dikirim, aplikasi menghapus file berumur lebih dari 30 hari yang dapat diakses pengirimnya, dengan nama dari `list_expired_receipts`. Nomor WhatsApp pelanggan tidak disimpan.

GitHub Pages hanya melayani frontend statis. Database dan backend berjalan di Supabase.
