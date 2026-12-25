# SRS: Unduh Laporan Keuangan

| | |
| --- | --- |
| Produk | Cuan.Co POS |
| Author | Ayu Damayanti |
| Versi | 0.5 |
| Tanggal | 25 Desember 2026 |
| Status | Tahap 1 sampai 3 sudah dibangun dan diuji. Database sudah diterapkan ke Supabase pada 25 Desember 2026, aplikasinya belum terbit. Tujuh keputusan pemilik sudah dikonfirmasi (bagian 12). Enam pertanyaan akuntansi sudah dijawab dari aturan pajak dan praktik umum (bagian 13). |

## 1. Tujuan

Admin dapat mengunduh laporan keuangan usaha untuk periode yang dipilih dalam bentuk PDF atau Excel. Isinya Laba Rugi, Neraca, Arus Kas, dan Catatan. Laporan ini terutama dipakai untuk pajak atau diserahkan ke akuntan, sehingga file Excel juga memuat jurnal, neraca saldo, dan omzet per bulan.

Neraca harus seimbang karena setiap kejadian dicatat di dua sisi dengan nilai yang sama. Aplikasi tidak boleh menambahkan baris "selisih" untuk memaksa totalnya cocok.

### 1.1 Mengapa tombol unduh saja tidak cukup

Halaman Laporan sudah punya angka untuk perkiraan laba. Neraca membutuhkan data yang belum dicatat aplikasi:

| Kebutuhan neraca | Yang ada sekarang | Kekurangan |
| --- | --- | --- |
| Kas pada tanggal tertentu | Satu nilai `opening_cash`, ditambah pergerakan kas pada periode yang dipilih saja | Kas dari sebelum periode diabaikan, sehingga saldo akhir salah untuk periode yang tidak dimulai dari transaksi pertama |
| Saldo bank dan QRIS | Metode bayar tiap penjualan dan biaya | Tidak ada saldo awal |
| Nilai persediaan pada tanggal tertentu | Stok saat ini, modal per unit saat ini, dan pergerakan jumlah | Tidak ada harga beli, sumber pembayaran, maupun riwayat modal per unit |
| Aset tetap | Tidak ada | Belum dicatat |
| Utang dan pinjaman | Tidak ada | Belum dicatat |
| Utang pajak | Pajak yang dipungut per penjualan | Pajak yang sudah disetor ke negara tidak dicatat |
| Modal pemilik | Tidak ada | Tidak ada catatan modal dan pengambilan pemilik |

Karena itu SRS ini mencakup fitur unduh sekaligus pencatatan baru paling sedikit yang membuat neraca benar.

### 1.2 Istilah

| Istilah | Arti |
| --- | --- |
| Aktivasi | Saat admin menyimpan saldo awal. Neraca tersedia mulai saat ini. |
| HPP | Harga pokok penjualan |
| Prive | Uang yang diambil pemilik untuk keperluan pribadi |
| Barang berstok | Barang dengan pelacakan stok aktif (`tracks_stock = true`) |
| Catatan dana | Catatan admin yang mengubah uang, utang, atau modal, selain penjualan dan biaya |
| Kunci periode | Tanda bahwa laporan sampai akhir bulan tertentu sudah final dan angkanya tidak boleh berubah |
| Retur penjualan | Pembatalan penjualan dari periode terkunci, dicatat pada tanggal pembatalan |

## 2. Ruang lingkup

**Termasuk**

- Unduh laporan keuangan dalam PDF dan Excel
- Pengisian saldo awal
- Pembelian stok beserta harga dan sumber pembayaran
- Alasan koreksi stok
- Catatan modal, prive, pindah dana, utang, pinjaman, setoran pajak, dan aset tetap
- Penyusutan garis lurus
- Perbaikan saldo kas di halaman Laporan
- Kunci periode per bulan
- Jurnal, neraca saldo, dan omzet per bulan dalam Excel

**Tidak termasuk pada versi ini**

- SPT, e-Faktur, atau pernyataan kepatuhan pada standar akuntansi
- Perhitungan pajak penghasilan usaha
- Penjualan utang di kasir
- Penjualan atau pelepasan aset tetap
- Mengubah atau membatalkan biaya (saat ini belum didukung aplikasi)
- Neraca untuk tanggal sebelum aktivasi
- Penggabungan beberapa usaha dalam satu laporan
- Laporan terjadwal atau lewat email

## 3. Pengguna dan akses

| Peran | Akses |
| --- | --- |
| Admin | Semua fungsi dalam SRS ini, hanya untuk usaha tempat ia menjadi admin |
| Kasir | Tidak ada. Tombol dan halaman tidak tampil, dan database menolak panggilan langsung. |

## 4. Persyaratan fungsional

Prioritas: **M** = wajib ada saat rilis, **S** = sebaiknya ada, boleh menyusul tidak lama setelahnya.

### 4.1 Saldo awal (Pengaturan, "Saldo awal neraca")

| ID | Persyaratan | Prioritas |
| --- | --- | --- |
| FR-01 | Admin dapat mengisi saldo awal: kas tunai, bank dan QRIS, piutang, utang usaha, pinjaman, dan utang pajak. Setiap nilai berupa rupiah bulat, nol atau lebih. | M |
| FR-02 | Admin dapat mendaftarkan aset tetap yang sudah dimiliki: nama, nilai buku saat ini, dan sisa masa manfaat dalam bulan. Admin memilih jenis aset, lalu masa manfaat terisi menurut tabel pada bagian 5.5 dan dapat diubah. | M |
| FR-03 | Persediaan awal dihitung, bukan diketik: jumlah stok × modal per unit untuk setiap barang yang punya stok. Nilainya disimpan per barang saat aktivasi. | M |
| FR-04 | Jika barang yang punya stok memiliki modal per unit 0, pengisian saldo awal menampilkannya dan meminta admin mengisi modal atau memastikan nilainya memang 0. | M |
| FR-05 | Aplikasi menghitung modal awal dari total aset dikurangi total kewajiban dan menampilkannya sebelum disimpan. Hasil negatif diperbolehkan dan ditampilkan sebagai negatif. | M |
| FR-06 | Kolom kas menampilkan saran: `opening_cash` + semua penjualan tunai yang selesai − semua biaya tunai. Admin diminta menghitung uang fisik dan mengisi jumlah tersebut. | S |
| FR-07 | Aktivasi memakai waktu server, tidak dapat dimundurkan, dan hanya dapat dilakukan satu kali per usaha. | M |
| FR-08 | Setelah aktivasi, admin dapat memperbaiki nilai pada FR-01. Modal awal dihitung ulang, dan nilai lama, nilai baru, pengguna, serta waktunya disimpan. Persediaan awal tidak dapat diubah. Perbaikan ini ditolak jika sudah ada periode terkunci. | S |
| FR-09 | Setelah aktivasi, "Saldo kas awal" di Pengaturan hanya dapat dibaca dan mengarahkan ke bagian saldo awal neraca. | M |

### 4.2 Pembelian dan koreksi stok (Barang & Jasa)

| ID | Persyaratan | Prioritas |
| --- | --- | --- |
| FR-10 | Admin dapat mencatat pembelian stok: barang, jumlah, harga total, dan sumber pembayaran (Tunai, Non-tunai, atau Utang). Stok bertambah dan waktunya memakai waktu server. | M |
| FR-11 | Pembelian memperbarui modal per unit dengan rata-rata tertimbang: (stok lama × modal lama + harga pembelian) ÷ (stok lama + jumlah dibeli). | M |
| FR-12 | Mengubah jumlah stok tanpa pembelian wajib disertai alasan: "Salah hitung", "Rusak atau hilang", atau "Tambahan modal pemilik". Alasan terakhir hanya berlaku untuk penambahan. | M |
| FR-13 | Stok awal barang baru wajib memiliki sumber: Tunai, Non-tunai, Utang, atau "Tambahan modal pemilik". | M |
| FR-14 | Mengubah modal per unit barang yang punya stok akan mencatat perubahan nilai persediaan: stok × (modal baru − modal lama). | M |
| FR-15 | Setelah aktivasi, barang yang masih punya stok tidak dapat dihapus. Pesannya: "Stok masih ada. Sesuaikan stok menjadi 0 dulu, lalu hapus barang." | M |
| FR-16 | Admin dapat membatalkan pembelian dengan alasan, jika stok saat ini paling sedikit sama dengan jumlah yang dibeli. Pembatalan berlaku pada tanggal pembatalan dilakukan. | S |

### 4.3 Catatan dana (halaman Biaya, tab kedua "Dana & Utang")

| ID | Persyaratan | Prioritas |
| --- | --- | --- |
| FR-17 | Admin dapat mencatat jenis catatan dana pada bagian 5.2, masing-masing dengan tanggal, nominal, keterangan, dan akun bila diperlukan. | M |
| FR-18 | Tanggal catatan tidak boleh di masa depan atau sebelum tanggal aktivasi. | M |
| FR-19 | Admin dapat membatalkan catatan dengan alasan. Catatan yang dibatalkan tetap ada di riwayat dan tidak dihitung di laporan mana pun, kecuali tanggalnya berada di periode terkunci (AR-14). | M |
| FR-20 | Pembayaran utang usaha, pinjaman, atau piutang tidak boleh melebihi sisa yang belum lunas. | M |
| FR-21 | Formulir biaya menjelaskan bahwa pembelian stok, pokok pinjaman, setoran pajak, dan prive bukan biaya, serta menyediakan tautan ke formulir yang benar. | M |
| FR-22 | Setelah aktivasi, formulir biaya menolak tanggal sebelum tanggal aktivasi. | M |

### 4.4 Unduh (Laporan)

| ID | Persyaratan | Prioritas |
| --- | --- | --- |
| FR-23 | Halaman Laporan memiliki tombol "Unduh laporan" untuk admin. Tombol ini membuka dialog berisi pilihan periode dan format. | M |
| FR-24 | Pilihan periode: Bulan ini, Bulan lalu, Tahun ini, dan Atur sendiri. Dialog dibuka dengan tanggal yang sedang dipilih di halaman. Tanggal akhir tidak boleh melewati hari ini. | M |
| FR-25 | Pilihan format: PDF dan Excel (.xlsx). | M |
| FR-26 | Setiap unduhan mengambil data terbaru dari server, bukan memakai angka di layar. | M |
| FR-27 | Sebelum aktivasi, dialog menjelaskan bahwa neraca membutuhkan saldo awal dan menawarkan "Isi saldo awal" serta "Unduh laba rugi saja". Pilihan kedua memakai perhitungan halaman Laporan saat ini dan diberi judul "Perkiraan Laba Rugi". | M |
| FR-28 | Jika periode dimulai sebelum aktivasi, dialog menawarkan untuk memindahkan tanggal awal ke tanggal aktivasi atau mengunduh "Perkiraan Laba Rugi" saja. | M |
| FR-29 | Server membandingkan total aset dengan total kewajiban dan modal. Jika berbeda berapa pun, file tidak dibuat. Dialog menampilkan selisihnya dan meminta admin melaporkannya. | M |
| FR-30 | Server membandingkan akun persediaan dengan jumlah stok × modal per unit, memakai nilai saat ini. Selisih di atas toleransi pembulatan (bagian 5.4) tidak menghalangi unduhan, tetapi ditampilkan di dialog dan di catatan laporan. | M |
| FR-31 | Nama file: `laporan-keuangan-<usaha>-<dari>-<sampai>.pdf` atau `.xlsx`. Nama usaha memakai huruf kecil, dan setiap karakter selain huruf dan angka diganti tanda hubung. | M |
| FR-32 | Periode tanpa transaksi tetap menghasilkan laporan yang sah. Neracanya menampilkan saldo yang dibawa dari periode sebelumnya. | M |
| FR-33 | Selama file dibuat, tombol menampilkan proses dan tidak dapat ditekan lagi. Jika gagal, dialog tetap terbuka, pilihan tetap tersimpan, dan alasannya ditampilkan bersama tombol "Coba lagi". | M |
| FR-34 | Setelah aktivasi, bagian "Kas tunai" di halaman Laporan memakai saldo dari SRS ini, sehingga halaman dan file menampilkan kas yang sama. | M |

### 4.5 Kunci periode (Laporan)

| ID | Persyaratan | Prioritas |
| --- | --- | --- |
| FR-35 | Admin dapat mengunci periode sampai akhir suatu bulan. Bulan itu harus sudah berakhir menurut waktu Jakarta dan tidak boleh sebelum bulan aktivasi. Semua bulan sebelumnya ikut terkunci. | M |
| FR-36 | Sebelum mengunci, dialog menampilkan bulan yang akan dikunci, laba bersih, dan total aset, serta menjelaskan akibatnya. Penguncian ditolak jika neraca tidak seimbang. | M |
| FR-37 | Biaya dan catatan dana dengan tanggal di periode terkunci ditolak. Pesannya: "Periode ini sudah dikunci. Pilih tanggal setelah [tanggal akhir kunci]." | M |
| FR-38 | Membatalkan penjualan dari periode terkunci tetap dapat dilakukan. Dialog pembatalan menjelaskan bahwa pembatalan dicatat sebagai retur pada tanggal hari ini (AR-13). | M |
| FR-39 | Saat mengunci, saldo setiap akun disimpan. Setiap laporan yang berakhir tepat pada tanggal kunci dibandingkan dengan saldo itu. Jika berbeda, file tidak dibuat dan dialog menampilkan akun yang berbeda. | M |
| FR-40 | Admin dapat membuka kunci terakhir dengan alasan. Dialog mengingatkan bahwa laporan yang sudah diserahkan dapat berubah. Pengguna, waktu, dan alasan mengunci serta membuka kunci disimpan. | M |
| FR-41 | Laporan yang seluruh periodenya terkunci diberi status "Final". Laporan lain diberi status "Sementara, angka masih dapat berubah". | M |
| FR-42 | Halaman Laporan mengikuti aturan yang sama: penjualan dari periode terkunci tetap dihitung di tanggal asalnya, dan returnya tampil di periode pembatalan. | M |

### 4.6 Pajak dan kode akun (Pengaturan)

| ID | Persyaratan | Prioritas |
| --- | --- | --- |
| FR-43 | Admin memilih jenis pajak yang dipungut: "Tidak memungut", "PPN", atau "Pajak daerah (PBJT)". Usaha baru dimulai dari "Tidak memungut", dan persentasenya menjadi 0. | M |
| FR-44 | Jika persentase pajak sudah lebih dari 0 tetapi jenisnya belum dipilih, Pengaturan dan dialog unduh meminta admin memilihnya. Kasir tetap dapat berjualan dengan persentase yang ada. | M |
| FR-45 | Jenis pajak disimpan pada setiap penjualan. Omzet per Bulan dan catatan laporan memisahkan pajak yang dipungut menurut jenisnya. | M |
| FR-46 | Admin dapat mengubah kode akun agar sama dengan aplikasi akuntan. Kode harus unik dalam satu usaha. Perubahan kode tidak mengubah saldo. | S |

## 5. Aturan akuntansi

### 5.1 Akun

| Kelompok | Akun |
| --- | --- |
| Aset lancar | Kas tunai; Bank dan QRIS; Piutang; Persediaan |
| Aset tetap | Aset tetap; Akumulasi penyusutan (negatif) |
| Kewajiban | Utang usaha; Utang pajak; Utang pinjaman |
| Modal | Modal awal; Tambahan modal; Prive (negatif); Koreksi sebelum aktivasi; Laba ditahan; Laba periode ini |
| Pendapatan | Penjualan; Diskon (negatif); Retur penjualan (negatif); Pendapatan lain |
| Beban | HPP; Biaya operasional, per kategori; Penyusutan; Selisih persediaan; Selisih kas |

Setiap akun memiliki kode untuk jurnal dan neraca saldo. Kode awalnya sebagai berikut dan dapat diubah (FR-46):

| Kelompok | Kode dan akun |
| --- | --- |
| Aset | 1101 Kas tunai, 1102 Bank dan QRIS, 1201 Piutang, 1301 Persediaan, 1501 Aset tetap, 1502 Akumulasi penyusutan |
| Kewajiban | 2101 Utang usaha, 2201 Utang pajak, 2301 Utang pinjaman |
| Modal | 3101 Modal awal, 3102 Tambahan modal, 3201 Prive, 3301 Koreksi sebelum aktivasi, 3401 Laba ditahan, 3402 Laba periode ini |
| Pendapatan | 4101 Penjualan, 4102 Diskon, 4103 Retur penjualan, 4901 Pendapatan lain |
| Beban | 5101 HPP, 5201 Biaya operasional, 5301 Penyusutan, 5401 Selisih persediaan, 5402 Selisih kas |

"Laba periode ini" adalah laba dalam periode yang dipilih. "Laba ditahan" adalah seluruh laba sejak aktivasi sampai sehari sebelum periode dimulai.

### 5.2 Pencatatan setiap kejadian

"Akun uang" berarti Kas tunai untuk Tunai, serta Bank dan QRIS untuk Non-tunai dan QRIS.

| Kejadian | Debit | Kredit |
| --- | --- | --- |
| Penjualan selesai | Akun uang: total. Diskon: diskon. | Penjualan: subtotal. Utang pajak: pajak. |
| Modal barang berstok yang terjual | HPP: jumlah × modal per unit yang tersimpan pada penjualan | Persediaan |
| Retur penjualan (AR-13) | Retur penjualan: subtotal dikurangi diskon. Utang pajak: pajak. | Akun uang: total |
| Modal barang berstok yang diretur | Persediaan | HPP: jumlah × modal per unit yang tersimpan pada penjualan |
| Biaya | Biaya operasional | Akun uang |
| Pembelian stok | Persediaan | Akun uang atau Utang usaha |
| Koreksi stok, berkurang | Selisih persediaan | Persediaan |
| Koreksi stok, bertambah | Persediaan | Selisih persediaan |
| Stok tambahan dari pemilik | Persediaan | Tambahan modal |
| Modal per unit naik | Persediaan | Selisih persediaan |
| Modal per unit turun | Selisih persediaan | Persediaan |
| Setor modal | Akun uang | Tambahan modal |
| Prive | Prive | Akun uang |
| Pindah dana | Akun uang penerima | Akun uang pengirim |
| Bayar utang usaha | Utang usaha | Akun uang |
| Terima piutang | Akun uang | Piutang |
| Terima pinjaman | Akun uang | Utang pinjaman |
| Bayar pokok pinjaman (bunga dicatat sebagai biaya) | Utang pinjaman | Akun uang |
| Setor pajak | Utang pajak | Akun uang |
| Beli aset tetap | Aset tetap | Akun uang atau Utang usaha |
| Penyusutan bulanan | Penyusutan | Akumulasi penyusutan |
| Hasil hitung kas lebih besar dari catatan | Akun uang | Pendapatan lain |
| Hasil hitung kas lebih kecil dari catatan | Selisih kas | Akun uang |

### 5.3 Aturan

- **AR-01 Tanggal.** Hari mengikuti waktu Asia/Jakarta, seperti laporan saat ini. Neraca mencakup semua kejadian sampai akhir hari terakhir, atau sampai saat diunduh jika hari terakhirnya hari ini.
- **AR-02 Yang dihitung.** Penjualan dan pergerakan stok dihitung jika dibuat setelah aktivasi. Biaya dihitung jika tanggalnya sama dengan atau setelah tanggal aktivasi dan dicatat setelah aktivasi.
- **AR-03 Penjualan yang dibatalkan.** Penjualan setelah aktivasi yang dibatalkan sebelum periodenya dikunci dihapus dari tanggal asalnya, beserta kedua pergerakan stoknya. Karena itu laporan berstatus "Sementara" dapat berubah setelah ada pembatalan, dan hal ini disebutkan di catatan laporan.
- **AR-04 Pembatalan penjualan dari sebelum aktivasi.** Dicatat pada tanggal pembatalan: kredit akun uang sebesar total, debit Persediaan sebesar modal barang, debit Utang pajak sebesar pajak, dan sisanya masuk ke Koreksi sebelum aktivasi.
- **AR-05 Stok yang kembali.** Jika modal per unit berubah antara penjualan dan pembatalannya, selisih nilai stok yang kembali masuk ke Selisih persediaan pada tanggal pembatalan.
- **AR-06 Barang tanpa stok dan jasa.** Modal di katalog hanyalah perkiraan, tanpa stok atau pembayaran yang mendasarinya, sehingga tidak masuk HPP. Biaya sebenarnya masuk saat admin mencatatnya di Biaya. Jika keduanya dihitung, biaya yang sama terpotong dua kali.
- **AR-07 Hubungan dengan halaman Laporan.** Halaman Laporan tetap menampilkan "Perkiraan laba". Catatan laporan merinci langkah dari angka itu ke laba di laporan keuangan: modal barang tanpa stok dan jasa, koreksi stok, penyusutan, selisih kas, pendapatan lain, dan, jika periode mencakup hari aktivasi, penjualan serta biaya dari sebelum waktu aktivasi.
- **AR-08 Pajak yang dipungut.** Pajak penjualan adalah utang, bukan pendapatan.
- **AR-09 QRIS.** Uang QRIS dianggap diterima saat penjualan. Potongan penyedia dicatat sebagai biaya.
- **AR-10 Penyusutan.** Garis lurus tanpa nilai sisa, dicatat pada hari terakhir setiap bulan, mulai dari bulan pembelian atau aktivasi. Sisa pembulatan masuk ke bulan terakhir. Masa manfaat 0 berarti aset tidak disusutkan, misalnya tanah.
- **AR-11 Pembelian yang dibatalkan.** Stok keluar dengan modal per unit saat ini dan harga penuh kembali ke akun asalnya. Selisihnya masuk ke Selisih persediaan.
- **AR-12 Saldo negatif.** Akun uang atau utang boleh negatif. Saldo itu ditampilkan sebagai negatif dan disebutkan di catatan laporan, karena biasanya berarti ada yang belum dicatat.
- **AR-13 Pembatalan setelah periode dikunci.** Penjualan tetap tercatat di tanggal asalnya. Retur dicatat pada tanggal pembatalan. Perlakuan ini ditetapkan saat pembatalan dan tidak berubah walaupun kuncinya kemudian dibuka.
- **AR-14 Pembatalan catatan dana di periode terkunci.** Catatan tetap ada di tanggal asalnya, dan kebalikannya dicatat pada tanggal pembatalan. Untuk aset tetap, penyusutan yang sudah dicatat ikut dibalik pada tanggal itu.
- **AR-15 Omzet per bulan.** Omzet bruto adalah penjualan sebelum diskon dan tanpa pajak yang dipungut, dan menjadi angka utama. Diskon dan retur ditampilkan terpisah dan tidak dikurangkan otomatis dari omzet bruto. Daftar ini mencakup Januari sampai bulan terakhir periode laporan, pada tahun yang sama, termasuk bulan sebelum aktivasi karena data penjualannya sudah ada. Penjualan yang dibatalkan tidak dihitung, kecuali yang mengikuti AR-13.

### 5.4 Pembulatan

Setiap nilai dicatat dalam rupiah bulat. HPP dibulatkan per baris penjualan. Modal per unit tetap memakai dua desimal, sehingga pemeriksaan persediaan pada FR-30 memberi toleransi Rp 1 untuk setiap pergerakan stok dan perubahan modal per unit sejak aktivasi.

### 5.5 Masa manfaat aset

Mengikuti lampiran [PMK 72/2023](https://peraturan.go.id/files/permenkeu-no-72-tahun-2023.pdf).

| Jenis aset | Masa manfaat |
| --- | ---: |
| Mebel kayu atau rotan, komputer, printer, telepon seluler, sepeda motor, alat dapur (kelompok 1) | 48 bulan |
| Mebel logam, AC, kipas angin, mobil (kelompok 2) | 96 bulan |
| Aset yang tidak tercantum di lampiran (kelompok 3) | 192 bulan |
| Bangunan permanen | 240 bulan |
| Bangunan tidak permanen | 120 bulan |
| Tanah | Tidak disusutkan |

## 6. Isi laporan

### 6.1 Semua laporan

- Nama usaha, alamat, dan telepon dari Pengaturan, serta logo pada PDF jika ada
- Judul dan tanggal: periode untuk Laba Rugi dan Arus Kas ("1 sampai 31 Januari 2027"), satu tanggal untuk Neraca ("Per 31 Januari 2027")
- "Dalam rupiah"
- Status "Final" atau "Sementara, angka masih dapat berubah" (FR-41)
- Waktu unduh dan nama admin
- Nomor halaman dan jumlah halaman pada PDF
- "Disusun dari catatan aplikasi, belum diaudit."

### 6.2 Contoh, sekaligus uji penerimaan AT-01

**Saldo awal pada 1 Januari 2027:** kas tunai 1.000.000; bank 2.000.000; satu barang berstok sebanyak 20 unit dengan modal 10.000. Modal awal 3.200.000. Pajak penjualan diatur 10%.

Pajak 10% dipakai hanya untuk menguji perhitungan. Usaha ini sendiri tidak memungut pajak (D7).

**Januari, sesuai urutan:**

1. Beli 10 unit seharga 130.000 secara tunai. Modal per unit menjadi 11.000.
2. Jual 12 unit seharga 20.000 secara tunai, dengan diskon 10.000.
3. Jual 4 unit seharga 20.000 lewat QRIS.
4. Jual 1 unit secara tunai, lalu batalkan penjualannya.
5. Bayar listrik 40.000 secara tunai.
6. Hapus 1 unit yang rusak dari stok.
7. Pemilik mengambil 100.000 tunai.
8. Beli rak kayu 480.000 lewat transfer, dengan masa manfaat 48 bulan.

**Laporan Laba Rugi, 1 sampai 31 Januari 2027**

| | Rp |
| --- | ---: |
| Penjualan | 320.000 |
| Diskon | (10.000) |
| **Penjualan bersih** | **310.000** |
| HPP | (176.000) |
| **Laba kotor** | **134.000** |
| Biaya operasional: Listrik | (40.000) |
| Penyusutan | (10.000) |
| Selisih persediaan | (11.000) |
| **Laba bersih** | **73.000** |

**Neraca per 31 Januari 2027**

| Aset | Rp | Kewajiban dan modal | Rp |
| --- | ---: | --- | ---: |
| Kas tunai | 983.000 | Utang usaha | 0 |
| Bank dan QRIS | 1.608.000 | Utang pajak | 31.000 |
| Piutang | 0 | Utang pinjaman | 0 |
| Persediaan | 143.000 | **Total kewajiban** | **31.000** |
| **Total aset lancar** | **2.734.000** | Modal awal | 3.200.000 |
| Aset tetap | 480.000 | Prive | (100.000) |
| Akumulasi penyusutan | (10.000) | Laba ditahan | 0 |
| **Total aset tetap** | **470.000** | Laba periode ini | 73.000 |
| | | **Total modal** | **3.173.000** |
| **Total aset** | **3.204.000** | **Total kewajiban dan modal** | **3.204.000** |

**Arus Kas, 1 sampai 31 Januari 2027**

| | Rp |
| --- | ---: |
| Penerimaan dari pelanggan | 341.000 |
| Pembelian stok | (130.000) |
| Biaya operasional | (40.000) |
| **Kas dari kegiatan usaha** | **171.000** |
| Pembelian aset tetap | (480.000) |
| **Kas dari investasi** | **(480.000)** |
| Prive | (100.000) |
| **Kas dari pendanaan** | **(100.000)** |
| **Perubahan kas** | **(409.000)** |
| Saldo awal, tunai dan bank | 3.000.000 |
| **Saldo akhir, tunai dan bank** | **2.591.000** |

Baris Retur penjualan tampil di bawah Diskon hanya jika nilainya tidak nol.

**Lanjutan contoh, uji AT-18.** Januari dikunci. Pada 10 Februari, penjualan nomor 3 (QRIS, 4 unit) dibatalkan. Tidak ada kejadian lain di Februari.

| Laba Rugi Februari | Rp |
| --- | ---: |
| Retur penjualan | (80.000) |
| HPP yang dibalik | 44.000 |
| Penyusutan | (10.000) |
| **Rugi bersih** | **(46.000)** |

| Neraca per 28 Februari 2027 | Rp |
| --- | ---: |
| Kas tunai | 983.000 |
| Bank dan QRIS | 1.520.000 |
| Persediaan, 17 unit | 187.000 |
| Aset tetap setelah penyusutan | 460.000 |
| **Total aset** | **3.150.000** |
| Utang pajak | 23.000 |
| Modal awal dikurangi prive | 3.100.000 |
| Laba ditahan | 73.000 |
| Laba periode ini | (46.000) |
| **Total kewajiban dan modal** | **3.150.000** |

Laporan Januari tetap sama persis dengan contoh di atas.

### 6.3 Pengelompokan arus kas

| Kelompok | Kejadian |
| --- | --- |
| Usaha | Penjualan, biaya, pembelian stok, pembayaran utang usaha untuk stok, piutang, setoran pajak, selisih hitung kas, retur penjualan, pengembalian uang untuk penjualan sebelum aktivasi |
| Investasi | Pembelian aset tetap dan pembayaran utangnya di kemudian hari |
| Pendanaan | Tambahan modal, prive, pinjaman diterima, pokok pinjaman dibayar |

Pindah dana antara kas dan bank tidak ditampilkan karena totalnya tidak berubah. "Bayar utang usaha" menanyakan apakah utangnya untuk stok atau aset tetap, supaya pembayarannya masuk ke kelompok yang tepat.

### 6.4 Catatan

1. Cara angka disusun: AR-03, AR-06, AR-09, AR-10, dan AR-13 dalam bahasa sederhana
2. Tanggal aktivasi. Jika periode mencakup hari itu, catatan menyebutkan jam tepat penghitungan dimulai.
3. Langkah dari "Perkiraan laba" ke "Laba bersih" (AR-07)
4. Daftar aset tetap: nama, tanggal beli, harga, akumulasi penyusutan, nilai buku
5. Status kunci periode, dan daftar retur dari periode terkunci
6. Jika omzet per bulan berbeda dari Penjualan di Laba Rugi karena ada penjualan sebelum aktivasi, selisihnya dijelaskan
7. Peringatan, jika ada: saldo negatif dan selisih persediaan

### 6.5 PDF dan Excel

| | PDF | Excel |
| --- | --- | --- |
| Tata letak | A4 tegak, setiap laporan dimulai di halaman baru | Satu lembar untuk masing-masing: Laba Rugi, Neraca, Arus Kas, Catatan, Neraca Saldo, Jurnal, Omzet per Bulan, Transaksi, Biaya, Dana & Utang |
| Angka | 1.234.567, negatif dalam tanda kurung | Sel angka asli dengan format ribuan, negatif dalam tanda kurung |
| Total | Nilai tercetak | Rumus, supaya pembaca dapat menelusurinya |
| Lampiran | Neraca saldo, omzet per bulan, dan daftar biaya, setelah Catatan. Kepala tabel diulang di setiap halaman | Lihat lembar untuk akuntan di bawah |
| Daftar panjang | Hanya daftar biaya. Jurnal, transaksi, serta dana dan utang ada di Excel | Baris transaksi, biaya, dan catatan dana pada periode tersebut |

Isi lembar untuk akuntan:

| Lembar | Kolom |
| --- | --- |
| Neraca Saldo | Kode akun, nama akun, saldo awal, debit, kredit, saldo akhir |
| Jurnal | Tanggal, nomor bukti, keterangan, kode akun, nama akun, debit, kredit |
| Omzet per Bulan | Bulan, omzet bruto, diskon, retur, penjualan bersih, pajak yang dipungut |

Total debit dan kredit pada Jurnal harus sama, dan pergerakan tiap akun di Jurnal harus sama dengan Neraca Saldo. Nomor bukti memakai nomor transaksi untuk penjualan dan nomor catatan untuk kejadian lain.

Teks yang diketik pengguna selalu ditulis ke Excel sebagai teks, bukan rumus, walaupun diawali `=`, `+`, `-`, atau `@`.

## 7. Keadaan antarmuka

| Keadaan | Perilaku |
| --- | --- |
| Belum aktivasi | FR-27 |
| Periode sebelum aktivasi | FR-28 |
| Menyiapkan file | Proses tampil pada tombol; dialog dapat ditutup, yang berarti unduhan dibatalkan |
| Selesai | File terunduh dan muncul pemberitahuan: "Laporan diunduh." |
| Koneksi terputus atau server bermasalah | FR-33 |
| Laporan tidak seimbang | FR-29 |
| Saldo berbeda dari saat dikunci | FR-39 |
| Akses dicabut saat halaman terbuka | "Akses ke usaha ini ditolak." |

Layar baru mengikuti `DESIGN.md`, berfungsi pada lebar 360 px tanpa geser ke samping, dan dapat dipakai dengan keyboard saja.

## 8. Kebutuhan data

Nama di bawah ini berupa usulan. Semua tabel baru memiliki `business_id`, Row Level Security, dan hanya dapat dibaca admin.

| Tabel | Perubahan |
| --- | --- |
| `financial_openings` (baru) | Satu baris per usaha: waktu aktivasi, nilai saldo awal, pengguna |
| `financial_opening_items` (baru) | Jumlah dan modal per unit awal setiap barang |
| `financial_opening_changes` (baru) | Riwayat untuk FR-08 |
| `stock_purchases` (baru) | Barang, jumlah, harga total, sumber pembayaran, nomor catatan, kolom pembatalan |
| `financial_entries` (baru) | Jenis, tanggal, nominal, akun, keterangan, nomor catatan, kolom pembatalan dan tanggal pencatatannya |
| `fixed_assets` (baru) | Nama, jenis aset, tanggal mulai, harga atau nilai buku, masa manfaat, tautan ke catatan dananya |
| `inventory_value_changes` (baru) | Perubahan nilai tanpa perubahan jumlah: FR-14, AR-05, AR-11, dan pembulatan modal rata-rata |
| `period_locks` (baru) | Tanggal akhir kunci, saldo setiap akun, pengguna, waktu, serta data pembukaan kunci |
| `sales` | Tambah tanggal pencatatan retur untuk AR-13, dan jenis pajak untuk FR-45 |
| `business_settings` | Tambah jenis pajak dan kode akun untuk FR-43 dan FR-46 |
| `expenses` | Tambah pemeriksaan tanggal di database untuk FR-22 dan FR-37, karena aplikasi menulis langsung ke tabel ini |
| `stock_movements` | Tambah `unit_cost` dan `reason`, serta izinkan jenis `purchase` dan `purchase_cancelled` |

| Fungsi database | Kegunaan |
| --- | --- |
| `activate_financial_report` | FR-01 sampai FR-07 dalam satu transaksi database |
| `record_stock_purchase`, `cancel_stock_purchase` | FR-10, FR-11, FR-16 |
| `record_financial_entry`, `cancel_financial_entry` | FR-17 sampai FR-20, FR-37, AR-14 |
| `adjust_stock` | Tambah alasan dari FR-12. Panggilan tanpa alasan, dari tab lama yang masih terbuka, dihitung sebagai "Salah hitung". |
| `checkout_sale` | Simpan jenis pajak pada penjualan (FR-45) |
| `cancel_sale` | Tambah AR-04, AR-05, dan AR-13 |
| `lock_period`, `unlock_period` | FR-35, FR-36, FR-39, FR-40 |
| `get_financial_report(business, from, to)` | Mengembalikan semua laporan, pemeriksaan, dan baris Excel dalam satu respons |

`get_financial_report` harus berjalan di server. Aplikasi tidak dapat menghitungnya sendiri: barang yang diarsipkan tidak terlihat olehnya, dan respons API berhenti di 1.000 baris.

Modal per unit juga dapat diubah langsung pada `catalog_items`, sehingga FR-14 membutuhkan trigger database. Pemeriksaan di formulir saja akan melewatkan perubahan tersebut.

## 9. Persyaratan nonfungsional

| ID | Persyaratan |
| --- | --- |
| NFR-01 | Setiap fungsi database baru memeriksa bahwa pemanggilnya admin usaha tersebut, dan jika bukan, gagal dengan kode `42501`. |
| NFR-02 | Semua angka dalam satu laporan berasal dari satu snapshot database yang konsisten. |
| NFR-03 | Pembelian, penjualan, dan koreksi barang yang sama mengunci barisnya, supaya perubahan bersamaan tidak merusak modal rata-rata. |
| NFR-04 | Target: laporan satu tahun dengan 10.000 penjualan siap dalam 15 detik pada koneksi 10 Mbps. Ini harus diukur sebelum rilis. |
| NFR-05 | Kode PDF dan Excel baru dimuat saat unduhan dimulai, supaya kasir terbuka secepat sebelumnya. |
| NFR-06 | File dibuat di browser dan tidak disimpan di atau dikirim ke layanan lain. |
| NFR-07 | File Excel terbuka tanpa peringatan perbaikan di Excel terkini, Google Sheets, dan LibreOffice. PDF terbuka di Chrome, Edge, dan Android. |
| NFR-08 | `npm run dev:mock` mendukung setiap fungsi baru dengan data contoh. |
| NFR-09 | Migrasi tidak mengubah penjualan, biaya, atau jumlah stok yang sudah ada. |
| NFR-10 | Mengunci periode dan mencatat atau membatalkan sesuatu di periode itu tidak dapat berjalan bersamaan. Salah satunya menunggu, supaya tidak ada perubahan yang lolos. |

## 10. Uji penerimaan

| ID | Uji | Hasil yang diharapkan |
| --- | --- | --- |
| AT-01 | Masukkan contoh pada bagian 6.2 | Semua angka cocok di PDF dan Excel |
| AT-02 | Catat setiap kejadian pada bagian 5.2 satu kali, lalu buat laporan setelah masing-masing | Neraca selalu seimbang |
| AT-03 | Unduh Januari, lalu Februari | Kas awal Februari sama dengan kas akhir Januari; laba Januari muncul di Laba ditahan |
| AT-04 | Tanpa mengunci Januari, batalkan penjualan Januari pada bulan Februari, lalu unduh Januari lagi | Penjualan itu hilang dari Januari dan neraca seimbang |
| AT-05 | Batalkan penjualan dari sebelum aktivasi | Pengembalian uang, stok yang kembali, dan Koreksi sebelum aktivasi mengikuti AR-04 |
| AT-06 | Beli stok dengan harga baru di antara penjualan dan pembatalannya | Akun persediaan sama dengan stok × modal per unit dalam batas toleransi |
| AT-07 | Naikkan modal per unit barang yang punya stok | Persediaan dan Selisih persediaan berubah dengan nilai yang sama |
| AT-08 | Jual jasa yang punya modal di katalog dan catat biaya sebenarnya di Biaya | Biaya hanya terpotong satu kali; catatan laporan menampilkan langkahnya |
| AT-09 | Hapus barang yang masih punya stok | Ditolak dengan pesan pada FR-15 |
| AT-10 | Panggil setiap fungsi baru sebagai kasir dan sebagai admin usaha lain | Error `42501`, tidak ada data yang dikembalikan |
| AT-11 | Buat penjualan pukul 23:59 dan 00:01 waktu Jakarta pada pergantian bulan | Masing-masing masuk ke bulannya sendiri |
| AT-12 | Unduh sebelum aktivasi, dan untuk periode yang dimulai sebelum aktivasi | FR-27 dan FR-28 |
| AT-13 | Paksa hasil yang tidak seimbang di database uji | File tidak dibuat dan selisihnya ditampilkan |
| AT-14 | Pakai nama usaha `Toko "A/B"` dan barang bernama `=1+1` | Nama file sah dan Excel menampilkan `=1+1` sebagai teks |
| AT-15 | Putuskan jaringan saat mengunduh, sambungkan lagi, lalu coba lagi | Pilihan tetap tersimpan dan percobaan ulang berhasil |
| AT-16 | Unduh satu tahun dengan lebih dari 1.000 penjualan | Jumlah baris Excel sama dengan angka di laporan |
| AT-17 | Dua admin membeli barang yang sama secara bersamaan | Stok dan modal rata-rata mencakup kedua pembelian |
| AT-18 | Jalankan lanjutan contoh pada bagian 6.2 | Laporan Januari tidak berubah, dan setiap angka Februari cocok |
| AT-19 | Tambah biaya dan catatan dana bertanggal di periode terkunci, lewat formulir dan panggilan langsung ke database | Semuanya ditolak |
| AT-20 | Kunci bulan berjalan, dan kunci bulan sebelum aktivasi | Keduanya ditolak |
| AT-21 | Buka kunci dengan alasan, lalu batalkan penjualan dari bulan itu | Riwayat tersimpan, penjualan hilang dari tanggal asalnya, dan status kembali "Sementara" |
| AT-22 | Ubah data periode terkunci langsung di database uji, lalu unduh | File tidak dibuat dan akun yang berbeda ditampilkan |
| AT-23 | Jumlahkan lembar Jurnal per akun | Debit sama dengan kredit, dan hasilnya sama dengan Neraca Saldo, Laba Rugi, dan Neraca |
| AT-24 | Unduh tahun aktivasi yang memiliki penjualan sebelum aktivasi | Omzet per Bulan mencakup bulan-bulan itu dan catatan menjelaskan selisihnya |
| AT-25 | Ganti jenis pajak dari PPN ke Pajak daerah di tengah bulan | Omzet per Bulan memisahkan pajak menurut jenis saat penjualan terjadi |
| AT-26 | Pilih setiap jenis aset | Masa manfaat terisi sesuai bagian 5.5 dan masih dapat diubah |
| AT-27 | Ubah satu kode akun, lalu coba kode yang sudah dipakai | Kode baru muncul di Jurnal dan Neraca Saldo tanpa mengubah saldo; kode ganda ditolak |

## 11. Urutan pengerjaan

| Tahap | Isi | Manfaat walau berdiri sendiri |
| --- | --- | --- |
| 1 | Tabel, aktivasi, pembelian, alasan koreksi stok, catatan dana, aset tetap | Catatan mulai terkumpul. Pembelian dan utang dari sebelum tahap ini tidak dapat disusun ulang nanti. |
| 2 | `get_financial_report`, pemeriksaannya, kunci periode, dan perbaikan halaman Laporan | Angka dapat diuji sebelum tampilan file dibuat |
| 3 | Unduhan PDF dan Excel, termasuk lembar untuk akuntan | Melengkapi permintaan |

Saat tahap 1 diterapkan, usaha ini memakai "Tidak memungut" dengan persentase 0% (D7). Persentase di Pengaturan perlu dipastikan sudah 0, karena SRS ini tidak mengubah pengaturan yang sedang dipakai.

Tahap 1 harus diterapkan ke database sebelum frontend pasangannya diterbitkan, seperti migrasi sebelumnya.

## 12. Keputusan

Dikonfirmasi pemilik pada 25 Desember 2026.

| # | Pertanyaan | Keputusan | Diterapkan pada |
| --- | --- | --- | --- |
| D1 | Kapan neraca dimulai? | Saat saldo awal diisi, tidak dimundurkan | FR-07, FR-28 |
| D2 | Bagaimana biaya jasa dan barang tanpa stok dihitung? | Hanya saat dicatat di Biaya | AR-06 |
| D3 | Di mana penjualan yang dibatalkan terlihat? | Hilang dari tanggal asalnya. Jika periodenya sudah dikunci, dicatat sebagai retur pada tanggal pembatalan. | AR-03, AR-13, FR-35 sampai FR-42 |
| D4 | Format apa saja? | PDF dan Excel. Excel memuat jurnal, neraca saldo, dan omzet per bulan. | FR-25, bagian 6.5 |
| D5 | Apakah penyusutan dihitung di aplikasi? | Ya, garis lurus, dengan masa manfaat awal menurut PMK 72/2023 | AR-10, FR-02, bagian 5.5 |
| D6 | Laporan ini untuk siapa? | Pajak atau akuntan | Bagian 6.5, bagian 13 |
| D7 | Pajak apa yang dipungut dari pelanggan? | Tidak memungut. Pengaturan usaha ini: jenis pajak "Tidak memungut", persentase 0%. | FR-43 sampai FR-45 |

## 13. Dasar aturan

Hasil pencarian pada 25 Desember 2026. Ini bukan nasihat pajak.

| # | Pertanyaan | Jawaban | Diterapkan pada |
| --- | --- | --- | --- |
| 1 | Pajak apa yang dipungut di kasir? | Tergantung usahanya. Usaha beromzet sampai Rp 4,8 miliar setahun [tidak wajib memungut PPN](https://news.ddtc.co.id/berita/nasional/1810885/omzet-belum-tembus-rp48-miliar-bolehkah-pengusaha-kecil-pungut-ppn), kecuali memilih menjadi PKP. Makanan dan minuman di restoran atau warung [kena pajak daerah, bukan PPN](https://news.ddtc.co.id/berita/nasional/1819407/omzet-restoran-tembus-rp48-miliar-harus-jadi-pkp). | FR-43 sampai FR-45 |
| 2 | Omzet sebelum atau sesudah diskon dan retur? | [Sebelum diskon](https://news.ddtc.co.id/berita/nasional/1802260/penentuan-besaran-peredaran-bruto-dalam-penghitungan-pph-final-umkm) untuk PPh final UMKM. Sumber itu tidak menyebut retur. | AR-15 |
| 3 | Apakah penyusutan garis lurus sejak bulan pembelian dapat dipakai? | Ya, menurut [PMK 72/2023](https://peraturan.go.id/files/permenkeu-no-72-tahun-2023.pdf) | AR-10, bagian 5.5 |
| 4 | Apakah rata-rata tertimbang dapat dipakai? | Ya. UU PPh [hanya mengizinkan rata-rata dan FIFO](https://news.ddtc.co.id/literasi/kamus/43616), dan metodenya harus dipakai terus. | FR-11 |
| 5 | Adakah kode akun dan format jurnal yang baku? | Pencarian tidak menemukan kode baku untuk UMKM. Untuk impor, tiap aplikasi memakai formatnya sendiri, misalnya [Accurate Online](https://help.accurate.id/product/accurate-online/fitur-aol/buku-besar/jurnal-umum/impor-jurnal-umum/). | FR-46 |
| 6 | Bolehkah retur dicatat di bulan pembatalan? | Ya untuk PPN. Nilai retur masuk ke [SPT masa saat retur dilakukan](https://pajak.go.id/id/coretaxpedia/retur-barang). | AR-13 |

Yang masih perlu dipastikan:

1. Perlakuan retur dalam PPh final UMKM, dan apakah PP 20/2026 mengubah ketentuan diskon. Sumber nomor 2 terbit pada 2024.
