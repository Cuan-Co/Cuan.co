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

## Catatan sebelum dipakai aplikasi

Berkas aplikasi web yang ada masih prototipe: UI-nya membaca dan menyimpan data demo di `localStorage`. Backend ini sudah memiliki skema, perlindungan data, pengelolaan akun/usaha, dan RPC inti, tetapi UI belum tersambung ke proyek Supabase. Integrasi UI memerlukan URL proyek dan publishable key dari proyek milikmu serta layar masuk dan pemilihan usaha.

Publishable key boleh dipakai pada frontend jika semua tabel tetap memakai RLS. Jangan pernah memasukkan `service_role` key atau kata sandi database ke berkas web atau repository publik. Jangan gunakan data transaksi nyata sebelum alur masuk dan integrasi UI selesai.

GitHub Pages hanya melayani frontend statis; database dan backend ini tetap berjalan di Supabase. Paket gratis Supabase cukup untuk mulai dan saat ini mencakup database 500 MB, tetapi proyek gratis dapat dijeda setelah tidak aktif selama seminggu. Cek [harga dan batas paket terbaru](https://supabase.com/pricing) sebelum publikasi untuk penggunaan rutin.


