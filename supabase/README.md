# Backend Supabase

Backend ini memakai PostgreSQL terkelola Supabase. Satu usaha menjadi satu ruang data; akun pemilik otomatis mendapat peran admin, lalu admin dapat menambahkan akun kasir yang sudah terdaftar. Kebijakan Row Level Security membatasi setiap akun pada usaha yang diikutinya.

## Menyiapkan proyek

1. Buat proyek Supabase baru di [supabase.com/dashboard](https://supabase.com/dashboard). Pilih region yang dekat dengan pengguna aplikasi.
2. Buka **SQL Editor** pada proyek tersebut.
3. Jalankan `migrations/202612120001_initial_pos_backend.sql` di SQL Editor.
4. Jalankan `migrations/202612120002_catalog_item_policy_and_fk_indexes.sql` setelah migrasi pertama.
5. Periksa daftar tabel di **Table Editor**. Di **Authentication → Providers**, aktifkan Email sebelum membuat akun admin.
6. Setelah pengguna masuk, panggil RPC `create_business` untuk membuat ruang data usaha.

## Tabel yang dibuat

- `businesses`, `business_members`, `business_settings`: identitas usaha, akun dan peran, serta preferensi.
- `catalog_items`: barang/jasa, harga, modal per unit, dan stok opsional.
- `sales`, `sale_items`: transaksi dan snapshot rincian ketika transaksi terjadi.
- `stock_movements`: riwayat stok keluar ketika jual dan stok kembali ketika transaksi dibatalkan.
- `expenses`: biaya usaha.

## API transaksi

Fungsi database `checkout_sale` menghitung nilai dari harga dan pajak yang tersimpan di database, mengunci baris barang yang stoknya dilacak, memeriksa stok, lalu menyimpan transaksi dan pergerakan stok dalam satu transaksi database. Pembatalan lewat `cancel_sale` memerlukan peran admin, alasan pembatalan, dan mengembalikan stok secara atomik.

Contoh pemanggilan dengan Supabase JavaScript SDK setelah pengguna masuk:

```js
const { data, error } = await supabase.rpc('checkout_sale', {
  p_business_id: businessId,
  p_lines: [
    { item_id: itemId, quantity: 2 }
  ],
  p_discount: 0,
  p_payment_method: 'cash', // atau 'non_cash'
  p_amount_received: 50000
});
```

Daftar kasir menggunakan `add_business_cashier(p_business_id, p_email)`. Email harus sudah memiliki akun. Penyesuaian stok dicatat melalui `adjust_stock` supaya setiap perubahan memiliki jejak. Peran kasir dapat membaca katalog dan riwayat usaha serta membuat transaksi; pengelolaan katalog, biaya, pengaturan, penyesuaian stok, dan pembatalan transaksi dibatasi ke admin.

## Menghubungkan UI ke Supabase

UI sekarang memakai Supabase untuk pendaftaran dan masuk dengan email, memilih atau membuat usaha, serta membaca dan menyimpan katalog, transaksi, biaya, dan pengaturan. Setiap usaha dibatasi oleh Row Level Security. Transaksi dan perubahan stok memakai fungsi database agar stok diperiksa dan dicatat bersama transaksi.

File `supabase-client.js` berisi URL proyek dan **publishable key**. Key ini memang dipakai oleh aplikasi web publik. Jangan pernah menaruh `service_role` key atau kata sandi database di frontend atau repository publik.

### Pengaturan autentikasi

Di Supabase, buka **Authentication → URL Configuration**:

1. Atur **Site URL** ke alamat website yang benar-benar dipakai.
2. Tambahkan `https://kasir-bersama.github.io/**` ke **Redirect URLs**, agar verifikasi email dapat kembali ke aplikasi.
3. Pastikan metode **Email** aktif di **Authentication → Sign In / Providers**.

Aplikasi mengarahkan verifikasi pendaftaran ke alamat halaman yang sedang dibuka. Supabase hanya menggunakan alamat itu jika cocok dengan daftar Redirect URLs; jika tidak, Supabase memakai alamat fallback Site URL. Lihat [panduan Redirect URLs Supabase](https://supabase.com/docs/guides/auth/redirect-urls).

Repository saat ini bernama `kasir-bersama-pos`. Jika GitHub Pages diaktifkan sebagai project site, alamatnya memakai path repository. Untuk alamat utama `https://kasir-bersama.github.io`, nama repository organisasi perlu menjadi `kasir-bersama.github.io`.

GitHub Pages hanya melayani frontend statis; database dan backend berjalan di Supabase.
