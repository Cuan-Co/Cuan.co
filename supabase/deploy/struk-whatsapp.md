# Migrasi dan uji kirim struk WhatsApp

Disusun oleh Ayu Damayanti, 27 Desember 2026. Bagian 1 sampai 3 sudah dijalankan di Supabase pada tanggal itu, dan ketiga belas baris PRASYARAT dan MIGRASI OK. Semua uji di bagian 5 lolos pada hari yang sama. Aplikasinya terbit hari itu juga dari commit 7b80336, dan uji ulang di bagian 6 lolos, termasuk **Salin pesan** di HP.

Kerjakan berurutan. Jangan push ke `main` sebelum bagian 5 lolos, karena setiap push langsung menerbitkan aplikasi.

Migrasinya menambah satu bucket, empat aturan akses, dan dua fungsi. Tabel dan data yang ada tidak berubah, jadi toko tidak perlu tutup dan cadangan baru tidak diperlukan. Aplikasi yang sekarang terbit tetap berjalan setelahnya.

## 1. Periksa sebelum migrasi

Buka **SQL Editor** di proyek Supabase yang dipakai toko. Tempel seluruh isi [5-periksa-struk.sql](5-periksa-struk.sql), lalu tekan **Run**. File ini hanya membaca.

- Enam baris pertama berlabel PRASYARAT dan semuanya harus OK.
- Semua baris MIGRASI berstatus BELUM, karena migrasinya memang belum dijalankan.
- Jika ada BERHENTI atau PERIKSA, jangan lanjut. Baca kolom keterangan dan cari penyebabnya dulu.

## 2. Jalankan migrasi

Buka kueri baru, tempel seluruh isi [202612270005_sale_receipts.sql](../migrations/202612270005_sale_receipts.sql), lalu tekan **Run**.

Supabase mungkin memperingatkan bahwa kueri ini menghapus sesuatu. Itu berasal dari `drop policy if exists`, yang hanya mengganti aturan milik struk supaya file aman dijalankan ulang. Lanjutkan jika isi yang ditempel memang file ini.

Jika muncul pesan kesalahan, tidak ada yang berubah, karena seluruh file berjalan sebagai satu transaksi. Jalankan `rollback;`, simpan pesannya, dan berhenti di sini.

## 3. Periksa sesudah migrasi

Jalankan lagi [5-periksa-struk.sql](5-periksa-struk.sql). Semua baris PRASYARAT dan MIGRASI harus OK, dan baris terakhir menulis `0 file`.

## 4. Buka versi baru di laptop dan HP

Versi baru belum terbit, jadi laptop yang menyajikannya. Aplikasi ini memakai data toko yang asli. Uji di bawah hanya membuka transaksi yang sudah ada, jadi jangan membuat atau membatalkan transaksi.

Dari folder proyek, jalankan di PowerShell:

```powershell
npm.cmd run build
```

```powershell
npx.cmd vite preview --host --port 4173 --strictPort
```

Biarkan jendela itu terbuka. Perintah kedua menampilkan alamat **Local** untuk laptop dan **Network** untuk HP, misalnya `http://192.168.1.5:4173/`. Jika ada beberapa alamat Network, pakai yang sama dengan alamat IPv4 Wi-Fi laptop.

Sambungkan HP kasir ke Wi-Fi yang sama, lalu buka alamat Network di browsernya. Wi-Fi kampus atau kafe sering memblokir sambungan antarperangkat. Jika halamannya tidak terbuka, nyalakan hotspot di HP, sambungkan laptop ke hotspot itu, lalu jalankan ulang perintah kedua.

Setelah selesai, tekan `Ctrl+C` di jendela itu untuk menghentikannya.

## 5. Daftar uji

Siapkan HP kasir dengan WhatsApp Business, satu nomor WhatsApp lain milik sendiri sebagai pelanggan, dan satu transaksi yang dibuat oleh akun kasir tersebut. Jangan mengirim ke nomor pelanggan sungguhan.

### Di laptop, masuk sebagai admin

| No | Langkah | Hasil yang benar | Lolos |
| --- | --- | --- | --- |
| 1 | Buka alamat Local, lalu **Transaksi → Lihat struk → Kirim WhatsApp** | Muncul "Link struk siap" dengan tanggal 30 hari dari hari ini | |
| 2 | Tekan **Lihat PDF** | PDF terbuka. Logo, barang, dan totalnya sama dengan struk di layar | |
| 3 | Tekan **Salin pesan**, lalu tempel di Notepad | Pesan berisi nama toko, nomor transaksi, total, dan link | |

### Di HP kasir, masuk sebagai kasir

| No | Langkah | Hasil yang benar | Lolos |
| --- | --- | --- | --- |
| 4 | Buka struk transaksi kasir itu, tekan **Kirim WhatsApp**, lalu ketik `0812` dan tekan Enter | Muncul "Nomor WhatsApp belum benar" | |
| 5 | Ganti dengan nomor uji, lalu tekan **Buka WhatsApp** | WhatsApp Business terbuka pada nomor itu dengan pesan yang sudah terisi | |
| 6 | Tekan kirim di WhatsApp | Pesan terkirim dari akun usaha | |
| 7 | Kembali ke aplikasi | Tombol menjadi **Buka WhatsApp lagi** | |
| 8 | Tutup struk, nyalakan mode pesawat, buka struk yang sama, lalu tekan **Kirim WhatsApp** | Muncul "Link struk belum bisa dibuat", dan **Cetak struk** tetap ada | |
| 9 | Matikan mode pesawat, tunggu tersambung, lalu tekan **Coba lagi** | Link siap | |

**Salin pesan** tidak berfungsi di HP selama uji ini. Browser hanya mengizinkannya di alamat HTTPS atau `localhost`, jadi uji lagi setelah aplikasi terbit.

### Di HP pelanggan

Matikan Wi-Fi dan pakai data seluler, supaya link terbukti terbuka di luar jaringan toko.

| No | Langkah | Hasil yang benar | Lolos |
| --- | --- | --- | --- |
| 10 | Tekan link di pesan | PDF terbuka tanpa masuk akun dan terbaca tanpa digeser ke samping | |
| 11 | Unduh PDF | File tersimpan dan bisa dibuka lagi | |
| 12 | Salin link ke browser, hapus `?token=` dan semua huruf setelahnya, lalu buka | Ditolak. Struk tidak tampil | |

Jika ada, ulangi nomor 5 dan 10 di merek HP lain, terutama iPhone jika sebelumnya memakai Android.

### Kembali ke SQL Editor

Jalankan [5-periksa-struk.sql](5-periksa-struk.sql) sekali lagi. Jumlah file harus sama dengan jumlah transaksi berbeda yang struknya dibuatkan link, karena pengiriman ulang mengganti file yang sama. Waktu terakhirnya harus cocok dengan uji nomor 9.

## Jika ada masalah

Untuk uji di laptop, tekan `F12` dan buka **Console** untuk melihat penyebab link yang gagal.

| Keadaan | Tindakan |
| --- | --- |
| Console menulis `Bucket not found` | Migrasi belum berjalan di proyek ini. Ulangi bagian 3 |
| Console menulis `row-level security` | Akun itu tidak berhak atas transaksinya, atau aturannya belum lengkap. Ulangi bagian 3 |
| HP membuka WhatsApp pribadi | Pilih WhatsApp Business jika HP menawarkan pilihan. Jika tidak, ubah aplikasi bawaan untuk link `wa.me` di pengaturan HP |
| Link salah kirim | Hapus filenya di **Storage → sale-receipts**. Link berhenti berfungsi, meski salinan sementara bisa bertahan sebentar |
| Fitur dibatalkan | Jangan terbitkan frontend baru. Bucket dan aturannya aman dibiarkan |

File uji tidak perlu dihapus. Linknya mati setelah 30 hari, dan aplikasi membersihkan file lama saat struk lain dikirim.

## 6. Setelah semua lolos

Commit, lalu push ke `main` setelah pemilik repositori menyetujuinya. Pantau hasilnya di tab **Actions** di GitHub. Setelah terbit, ulangi uji nomor 5 dan 10 di alamat aplikasi yang asli, dan coba **Salin pesan** di HP.
