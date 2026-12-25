# Penerapan laporan keuangan ke Supabase

Disusun oleh Ayu Damayanti, 25 Desember 2026. Langkah 1 sampai 5 sudah dijalankan di Supabase pada tanggal itu, dengan 30 dari 30 pemeriksaan OK. Saldo awal percobaan sudah dikosongkan pada hari yang sama. Langkah 6 dan 7 belum.

Cadangan pertama dibuat dan migrasi sudah dicoba pada salinannya di komputer lokal, 25 Desember 2026.

Kerjakan saat toko tutup dan tidak ada yang memakai aplikasi. Migrasi mengunci tabel penjualan dan stok sebentar, dan perbandingan data di langkah 5 hanya tepat jika tidak ada transaksi baru.

Urutannya penting: database dulu, frontend belakangan. Frontend lama tetap berjalan setelah migrasi, tetapi frontend baru membutuhkan tabel dan fungsi dari migrasi.

## 1. Periksa keadaan sekarang

Buka **SQL Editor** di proyek Supabase yang dipakai toko, tempel isi [1-periksa.sql](1-periksa.sql), lalu jalankan. File ini hanya membaca.

| Status | Artinya |
| --- | --- |
| OK | Siap |
| INFO | Untuk diketahui, terutama persentase pajak |
| BELUM | Ada migrasi lama yang belum diterapkan. Jalankan di langkah 4, sebelum migrasi laporan |
| BERHENTI | Jangan lanjut sebelum penyebabnya jelas |

Pemeriksaan ini juga membandingkan `adjust_stock`, `cancel_sale`, dan fungsi arsip barang di Supabase dengan versi di repositori, karena migrasi menggantinya. Logikanya boleh ada di `public`, atau di `private` seperti di proyek yang sekarang dipakai. Jika salah satunya BERHENTI, ada perubahan di Supabase yang akan hilang. Jalankan [1b-definisi.sql](1b-definisi.sql), yang juga hanya membaca, lalu bandingkan kodenya dengan repositori sebelum lanjut.

## 2. Buat file cadangan di luar Supabase

Paket Free tidak punya cadangan otomatis. Paket Pro, Team, dan Enterprise dicadangkan setiap hari. Pada paket berbayar, pastikan ada cadangan terbaru di **Database → Backups**. File sendiri tetap disarankan.

Skrip [cadangan.ps1](cadangan.ps1) memakai `pg_dump` dari PostgreSQL yang terpasang di komputer ini, jadi Docker tidak diperlukan. Skrip ini hanya membaca database.

1. Di dashboard Supabase, buka **Connect**, pilih **Session pooler**, lalu salin connection string. Biarkan tulisan `[YOUR-PASSWORD]` apa adanya.
2. Jalankan skrip dari PowerShell, tempel connection string, lalu ketik kata sandi database. Kata sandi tidak terlihat dan tidak disimpan.

```powershell
powershell -ExecutionPolicy Bypass -File supabase\deploy\cadangan.ps1
```

3. Tunggu tulisan **SELESAI**. Semua tabel harus berstatus OK, artinya jumlah baris di file sama dengan di database.

Hasilnya tersimpan di `Documents\cadangan-cuan`, satu folder untuk setiap cadangan: `toko.dump` berisi semua data dan fungsi aplikasi, `akun.dump` berisi akun pengguna dan daftar gambar. File gambarnya sendiri tidak ikut, dan migrasi ini tidak menyentuhnya. Jangan bagikan atau commit file ini.

| Pesan | Tindakan |
| --- | --- |
| Kata sandi atau alamat salah | Periksa keduanya. Kata sandi database berbeda dari kata sandi akun Supabase. Kata sandi baru bisa dibuat di **Database → Settings**. Aplikasi kasir tidak memakainya, tetapi program lain yang tersambung langsung ke database perlu diperbarui |
| Versi PostgreSQL Supabase lebih baru | `pg_dump` harus sama atau lebih baru dari server. Unduh arsip binari versi itu, lalu tunjuk folder `bin`-nya dengan `-Alat` |
| Jumlah baris BEDA | Ada transaksi saat cadangan dibuat. Ulangi saat aplikasi tidak dipakai |

## 3. Buat salinan di dalam database

Jalankan [2-cadangan.sql](2-cadangan.sql) di **SQL Editor**. File ini menyalin semua tabel aplikasi dan definisi fungsi ke skema `cadangan_laporan`, yang tidak dapat dibaca kasir maupun admin lewat aplikasi. Hasilnya daftar tabel dengan jumlah baris.

Salinan ini dipakai untuk perbandingan di langkah 5. Salinan ini ikut hilang jika proyeknya hilang, jadi tidak menggantikan langkah 2. Jika muncul pesan bahwa `cadangan_laporan` sudah ada, salinan dari percobaan sebelumnya masih tersimpan. Jangan hapus sebelum memastikan salinan itu tidak diperlukan.

## 4. Jalankan migrasi

[terapkan.ps1](terapkan.ps1) menjalankan langkah 1, 3, 4, dan 5 sekaligus dan berhenti pada masalah pertama. Isi `-Koneksi` dan `-Alat`, lalu ketik kata sandi database. Tanpa skrip itu, lanjutkan seperti di bawah.

Jalankan satu file setiap kali di **SQL Editor**, dan tunggu sampai berhasil sebelum lanjut:

1. Migrasi yang berstatus BELUM di langkah 1, sesuai urutan di [supabase/README.md](../README.md).
2. [202612250001_financial_records.sql](../migrations/202612250001_financial_records.sql)
3. [202612250002_financial_report.sql](../migrations/202612250002_financial_report.sql)

**SQL Editor** mungkin memperingatkan bahwa ada perintah yang menghapus. Itu berasal dari `drop function` untuk versi lama `adjust_stock` dan `cancel_sale`, yang diganti versi baru di file yang sama, dan dari penggantian aturan jenis pergerakan stok. Tidak ada data yang dihapus.

Kedua migrasi laporan berjalan sebagai satu transaksi. Jika salah satunya gagal, file itu tidak mengubah apa pun. Jalankan `rollback;`, simpan pesan kesalahannya, lalu cari penyebabnya sebelum mencoba lagi.

## 5. Verifikasi

Jalankan [3-verifikasi.sql](3-verifikasi.sql). File ini hanya membaca. Semua baris harus OK:

- delapan tabel baru ada dan memakai Row Level Security;
- empat belas fungsi hanya dapat dipanggil pengguna yang sudah masuk;
- penjualan, biaya, barang, stok, anggota, dan pengaturan sama dengan salinan di langkah 3.

PERIKSA berarti ada baris yang berubah. Ini wajar hanya jika aplikasi dipakai setelah langkah 3. Jika ada GAGAL, jangan terbitkan frontend.

Lalu buka aplikasi yang sekarang terbit, buat satu penjualan kecil, dan batalkan. Keduanya harus berhasil karena frontend lama masih dipakai sampai langkah 6.

## 6. Terbitkan frontend

Setiap push ke `main` langsung menerbitkan aplikasi, jadi push dilakukan hanya setelah langkah 5 bersih dan pemilik repositori menyetujuinya. Workflow menjalankan tes dan build sebelum menerbitkan. Pantau hasilnya di tab **Actions** di GitHub.

## 7. Periksa aplikasi dan isi saldo awal

1. Masuk sebagai admin. Pastikan pajak di **Pengaturan** 0% dan jenisnya "Tidak memungut".
2. Masuk sebagai kasir. Pastikan penjualan berjalan dan menu Laporan tidak terlihat.
3. Hitung kas, saldo bank, stok, piutang, utang, dan aset, lalu isi saldo awal. Pencatatan neraca mulai pada saat itu, jadi isi sebelum toko buka. Aktivasi tidak dapat diulang dari aplikasi, tetapi uang, piutang, dan utangnya masih dapat diperbaiki. Jika isinya hanya percobaan, [4-kosongkan-saldo-awal.sql](4-kosongkan-saldo-awal.sql) mengosongkannya, selama belum ada catatan Dana & Utang dan belum ada bulan yang dikunci. Untuk memulai dari 1 Desember 2026, [5-saldo-awal-mundur.sql](5-saldo-awal-mundur.sql) menghitung saldo awal dari catatan yang sudah ada.
4. Unduh laporan bulan ini dalam PDF dan Excel. Cocokkan kas dan persediaannya dengan hasil hitungan.
5. Jangan mengunci periode sampai laporan bulan pertama selesai diperiksa.

## Jika ada masalah

| Keadaan | Tindakan |
| --- | --- |
| Migrasi gagal | File itu tidak mengubah apa pun. Frontend lama tetap dipakai |
| Frontend baru bermasalah | Kembalikan commit frontend dan terbitkan lagi. Migrasi dibiarkan, karena frontend lama tetap berjalan di atasnya |
| Ada data lama yang berubah | Hentikan pemakaian aplikasi. Bandingkan dengan `cadangan_laporan` sebelum memperbaiki apa pun |
| Database rusak | Pulihkan ke proyek Supabase baru dengan `pg_restore`: struktur `toko.dump` (`--section=pre-data`), lalu `akun.dump`, lalu isi `toko.dump` (`--section=data --section=post-data`). Pesan bahwa skema `public` sudah ada boleh diabaikan |

Jangan menghapus tabel baru untuk membatalkan migrasi. Setelah saldo awal diisi, tabel itu berisi catatan yang tidak tersimpan di tempat lain.

## Membersihkan salinan

Setelah laporan bulan pertama cocok dan file dari langkah 2 tersimpan, salinan di database dapat dihapus. Penghapusan ini permanen.

```sql
drop schema cadangan_laporan cascade;
```
