# SRS: Delivery Order dan Lokasi Pengiriman

| | |
| --- | --- |
| Produk | Cuan.Co POS |
| Author | Ayu Damayanti |
| Versi | 0.6 |
| Tanggal | 27 Desember 2026 |
| Status | Tahap 1, 2, dan 3 terbit pada 27 Desember 2026. Uji di HP dan baterai untuk tahap 2 dan 3 belum dilakukan. K1 sudah dikonfirmasi. K2 sampai K6 masih memakai usulan. |

## 1. Tujuan

Usaha dapat mencatat pesanan yang diantar, mengetahui lokasi tujuan dan posisi kurir, lalu membuka rutenya di Google Maps dengan satu ketukan. Ongkos kirim masuk ke transaksi dan laporan keuangan tanpa dicatat dua kali.

### 1.1 Keadaan sekarang

| Kebutuhan | Yang ada sekarang | Kekurangan |
| --- | --- | --- |
| Data penerima | Tidak ada. Transaksi tidak menyimpan nama atau alamat pelanggan. | Alamat dicatat di luar aplikasi |
| Ongkos kirim | Bisa dibuat sebagai jasa di katalog dengan harga tetap | Ongkir yang berbeda per alamat tidak bisa diketik, dan diskon persen ikut memotong ongkir |
| Status kirim | Transaksi hanya "Selesai" atau "Dibatalkan" | Tidak terlihat mana yang belum diantar |
| Kurir | Peran hanya admin dan kasir | Kurir tidak punya akses yang sesuai |
| Lokasi | Hanya alamat usaha untuk struk, berupa teks | Tidak ada titik tujuan maupun posisi kurir |

### 1.2 Istilah

| Istilah | Arti |
| --- | --- |
| Delivery order (DO) | Catatan satu pengiriman: penerima, tujuan, isi, kurir, dan statusnya |
| Titik | Pasangan garis lintang dan bujur, misalnya `-6.200000, 106.816666` |
| Titik ambil | Tempat kurir mengambil kiriman. Selalu lokasi usaha. |
| Titik tujuan | Tempat kiriman diserahkan |
| Posisi kurir | Titik terakhir yang dikirim HP kurir, beserta waktunya |
| Pengantar | Anggota usaha yang ditugaskan pada DO. Bisa kurir, kasir, atau admin. |
| Surat jalan | Lembar cetak DO yang ikut dengan barang, tanpa harga |
| Ongkir | Ongkos kirim yang dibayar pelanggan |

## 2. Ruang lingkup

**Termasuk**

- Pesanan "Diantar" di Kasir, dengan data penerima dan ongkir
- Pengiriman tanpa barang dari katalog, untuk pelanggan yang hanya memakai jasa kirim
- Halaman Pengiriman, status, dan riwayatnya
- Titik tujuan, titik lokasi usaha, dan tombol ke Google Maps
- Peran kurir dan halaman tugasnya
- Posisi kurir selama mengantar
- Surat jalan
- Tautan bagi pelanggan untuk mengirim lokasinya

**Tidak termasuk pada versi ini**

- Bayar di tempat (COD), lihat K2
- Pengambilan kiriman dari alamat selain toko, dihapus atas permintaan pemilik
- Ongkir otomatis berdasarkan jarak atau wilayah
- Pengurutan rute untuk banyak tujuan
- Pemesanan ke ekspedisi atau ojek online
- Aplikasi Android atau iPhone tersendiri
- Halaman pelacakan kurir untuk pelanggan
- Perhitungan upah kurir. Upah tetap dicatat di Biaya.

## 3. Batasan yang memengaruhi rancangan

Cuan.Co adalah aplikasi web. Dua batasan ini tidak dapat diatasi dengan kode aplikasi.

**Posisi kurir berhenti saat halaman tidak terlihat.** Standar [W3C Geolocation](https://www.w3.org/TR/geolocation/) hanya memberi pembaruan posisi kepada halaman yang sedang tampil. Saat kurir berpindah ke Google Maps atau layar HP mati, pembaruan tertahan sampai Cuan.Co dibuka lagi. Karena itu aplikasi selalu menampilkan umur posisi, dan FR-34 menyediakan jalan lain lewat tautan berbagi lokasi dari Google Maps. Pelacakan yang terus berjalan membutuhkan aplikasi Android tersendiri.

**Peta di dalam aplikasi membutuhkan akun penagihan Google.** Tautan yang membuka Google Maps [gratis dan tidak memerlukan API key](https://developers.google.com/maps/documentation/urls/get-started). Peta yang tampil di dalam Cuan.Co memerlukan API key dan akun penagihan, walaupun ada jatah gratis (bagian 14). Versi ini memakai tautan, dan semua persyaratan wajib dapat dipenuhi tanpa peta di dalam aplikasi.

## 4. Pengguna dan akses

| Tindakan | Admin | Kasir | Kurir |
| --- | --- | --- | --- |
| Membuat DO | Ya | Ya | Tidak |
| Melihat DO | Semua | Yang dibuatnya atau ditugaskan kepadanya | Yang ditugaskan kepadanya |
| Mengubah penerima, tujuan, atau pengantar | Semua | Yang dibuatnya | Tidak |
| Memulai, menyelesaikan, atau menandai gagal | Semua | Yang dibuatnya atau ditugaskan kepadanya | Yang ditugaskan kepadanya |
| Melihat posisi kurir | Semua | Untuk DO yang dibuatnya | Posisinya sendiri |
| Melihat harga, modal, transaksi, dan laporan | Seperti sekarang | Seperti sekarang | Tidak |
| Membatalkan DO | Ya | Tidak | Tidak |

Batas untuk kasir mengikuti aturan transaksi saat ini: kasir hanya melihat transaksi dari akunnya.

## 5. Persyaratan fungsional

Prioritas: **M** = wajib ada saat tahapnya dirilis, **S** = sebaiknya ada, boleh menyusul.

### 5.1 Pesanan diantar (Kasir)

| ID | Persyaratan | Prioritas |
| --- | --- | --- |
| FR-01 | Keranjang memiliki pilihan "Ambil sendiri" dan "Diantar". Pilihan awal "Ambil sendiri", sehingga alur kasir yang ada tidak berubah. | M |
| FR-02 | "Diantar" meminta nama penerima, nomor telepon, alamat, dan ongkir. Titik tujuan, patokan, serta catatan untuk kurir boleh kosong. | M |
| FR-03 | Ongkir diisi dalam rupiah bulat, nol atau lebih. Ongkir 0 ditampilkan sebagai "Gratis ongkir" di keranjang dan layar pembayaran. | M |
| FR-04 | Diskon persen dihitung dari barang dan jasa saja. Ongkir tidak ikut terpotong. | M |
| FR-05 | Ongkir tampil sebagai baris tersendiri di keranjang, layar pembayaran, dan struk. | M |
| FR-06 | Pembayaran dan DO disimpan dalam satu transaksi database. Jika salah satunya gagal, keduanya tidak tersimpan. | M |
| FR-07 | Pengiriman tanpa barang dari katalog dapat dibuat jika ongkir lebih dari 0 dan isi kiriman diterangkan, misalnya "1 dus dokumen". | M |
| FR-08 | Admin dapat mengisi ongkir awal di Pengaturan. Kasir tetap dapat mengubahnya per pesanan. | S |
| FR-09 | Admin dan kasir dapat membuat DO dari transaksi yang sudah selesai, tanpa ongkir. Satu transaksi hanya punya satu DO aktif. | S |

### 5.2 Titik lokasi

| ID | Persyaratan | Prioritas |
| --- | --- | --- |
| FR-10 | Kolom lokasi menerima koordinat `lintang, bujur` dan tautan Google Maps yang memuat koordinat. Aplikasi membacanya menjadi titik dan menampilkan hasilnya sebelum disimpan. | M |
| FR-11 | Tautan pendek seperti `maps.app.goo.gl` disimpan sebagai tautan, karena browser tidak dapat membaca koordinat di dalamnya. Tombol Maps tetap berfungsi, tetapi jarak tidak ditampilkan. | M |
| FR-12 | Hanya tautan `https` dari `maps.app.goo.gl`, `goo.gl/maps`, `maps.google.com`, `www.google.com/maps`, dan `google.com/maps` yang diterima. Tautan lain ditolak dengan pesan: "Tempel tautan dari Google Maps." | M |
| FR-13 | Tombol "Pakai lokasi saya" mengisi titik dari GPS perangkat dan menampilkan akurasinya. Jika akurasi lebih dari 100 meter, aplikasi meminta pengguna memeriksa titiknya. | M |
| FR-14 | Admin dapat menyimpan titik lokasi usaha di Pengaturan. Titik ini menjadi titik ambil pada setiap DO baru. | M |
| FR-15 | Jika titik tujuan berjarak lebih dari 50 km dari lokasi usaha, aplikasi meminta konfirmasi. Lintang dan bujur yang tertukar tidak perlu konfirmasi, karena bujur di Indonesia di atas 90 dan langsung ditolak sebagai lintang. | S |
| FR-16 | Admin atau pembuat DO dapat membuat tautan sekali pakai untuk pelanggan. Pelanggan membukanya tanpa akun, menekan "Kirim lokasi saya", lalu titiknya masuk ke DO. | S |
| FR-17 | Tautan pada FR-16 hanya menampilkan nama usaha dan nomor DO. Tautan berakhir setelah dipakai, setelah 24 jam, saat DO mulai dikirim, atau saat tautan baru dibuat untuk DO yang sama. | S |

### 5.3 Google Maps

| ID | Persyaratan | Prioritas |
| --- | --- | --- |
| FR-18 | Tombol "Buka rute di Maps" membuka Google Maps dengan titik tujuan dan navigasi motor (bagian 7). Titik awalnya posisi HP saat itu. | M |
| FR-19 | Jika DO tidak memiliki titik atau tautan, tombol memakai teks alamat dan keterangannya berbunyi "Dicari dari alamat, periksa titiknya di Maps." | M |
| FR-20 | Dihapus pada versi 0.3. Kiriman selalu diambil dari toko. | - |
| FR-21 | Tautan ke Google Maps hanya memuat titik atau alamat. Nama, nomor telepon, dan isi kiriman tidak ikut dikirim. | M |

### 5.4 Halaman Pengiriman dan status

| ID | Persyaratan | Prioritas |
| --- | --- | --- |
| FR-22 | Halaman Pengiriman menampilkan DO aktif lebih dulu, dari yang paling lama menunggu. DO yang sudah berakhir dapat dilihat menurut tanggal. | M |
| FR-23 | Setiap DO menampilkan nomor, penerima, alamat, status, pengantar, dan umur posisi kurir jika sedang dikirim. | M |
| FR-24 | Pembuat DO atau admin memilih pengantar dari anggota usaha. DO boleh disimpan tanpa pengantar, tetapi belum dapat dikirim. | M |
| FR-25 | Status hanya dapat berpindah sesuai bagian 6. Waktu dan pengguna setiap perpindahan disimpan. | M |
| FR-26 | "Gagal" wajib disertai alasan: "Penerima tidak ada", "Alamat tidak ditemukan", "Ditolak penerima", atau "Lainnya" dengan keterangan. | M |
| FR-27 | Tombol telepon dan WhatsApp membuka aplikasi tersebut dengan nomor penerima. Nomor berawalan `0` diubah menjadi `62` untuk WhatsApp. | M |
| FR-28 | Surat jalan dapat dicetak dan memuat nomor DO, tanggal, pengirim, penerima, alamat, isi dan jumlah, catatan, serta tempat tanda tangan pengantar dan penerima. Harga tidak dicantumkan. | M |
| FR-29 | Saat menyelesaikan DO, pengantar mengisi nama orang yang menerima. Titik dan waktu penyerahan ikut disimpan jika GPS tersedia. Tanpa GPS, DO tetap dapat diselesaikan. | M |
| FR-42 | Setelah pesanan "Diantar" dibayar, layar struk menampilkan tombol "Proses pengiriman". Tombol ini membuka halaman Pengiriman pada DO yang baru dibuat dan menandainya. | M |

### 5.5 Posisi kurir

| ID | Persyaratan | Prioritas |
| --- | --- | --- |
| FR-30 | Saat menekan "Mulai antar", pengantar melihat penjelasan bahwa posisinya akan terlihat oleh admin dan pembuat DO sampai pengantaran selesai. Izin lokasi browser baru diminta setelah ia setuju. | M |
| FR-31 | Selama ada DO berstatus Dikirim dan halaman terlihat, posisi dikirim paling cepat setiap 15 detik. HP yang diam tetap mengirim posisi setiap 60 detik. | M |
| FR-32 | Halaman Pengiriman menampilkan umur posisi, jarak garis lurus ke tujuan, dan tombol "Lihat posisi di Maps". Tampilannya diperbarui tanpa memuat ulang halaman. | M |
| FR-33 | Posisi yang lebih tua dari 2 menit ditandai "Posisi terakhir, 8 menit lalu". Aplikasi tidak boleh menampilkannya sebagai posisi saat ini. | M |
| FR-34 | Pengantar dapat menempelkan tautan berbagi lokasi dari Google Maps pada DO. Admin dan pembuat DO melihat tombol "Lihat lokasi langsung di Maps". Tautan dihapus saat DO berakhir. | M |
| FR-35 | Jika pengantar menolak izin lokasi, pengantaran tetap berjalan. Admin melihat "Lokasi tidak dibagikan". | M |
| FR-36 | Halaman kurir menampilkan apakah posisinya sedang dibagikan dan menyediakan tombol untuk menghentikannya. | M |
| FR-37 | Selama posisi dibagikan, aplikasi meminta layar tetap menyala jika browser mendukungnya. | S |

### 5.6 Peran kurir (Pengguna)

| ID | Persyaratan | Prioritas |
| --- | --- | --- |
| FR-38 | Admin dapat memberi peran Kurir saat menyetujui pendaftar atau mengubah peran anggota. | M |
| FR-39 | Kurir hanya melihat halaman Pengiriman, berisi tugas aktif dan riwayat 30 hari terakhir. | M |
| FR-40 | Mengubah peran atau pengantar langsung mencabut akses ke DO yang tidak lagi ditugaskan. | M |
| FR-41 | Peran seseorang tidak dapat diubah selama ia memiliki DO berstatus Dikirim. | S |

## 6. Status

| Dari | Ke | Pemicu | Syarat |
| --- | --- | --- | --- |
| (baru) | Menunggu | Pesanan dibayar | FR-02 terisi |
| Menunggu | Dikirim | "Mulai antar" | Pengantar sudah dipilih |
| Dikirim | Selesai | "Sudah diterima" | Nama penerima diisi (FR-29) |
| Dikirim | Gagal | "Gagal diantar" | Alasan diisi (FR-26) |
| Gagal | Menunggu | "Kirim ulang" oleh admin atau pembuat DO | Tidak ada |
| Menunggu, Gagal | Dibatalkan | Admin membatalkan DO | Alasan diisi |

- **SR-01** Selesai dan Dibatalkan adalah status akhir.
- **SR-02** Membatalkan transaksi ikut membatalkan DO yang berstatus Menunggu atau Gagal. Jika DO sedang Dikirim, pembatalan transaksi ditolak: "Pesanan sedang diantar. Tandai gagal dulu, lalu batalkan." DO yang sudah Selesai tidak berubah.
- **SR-03** DO yang gagal atau dibatalkan tidak mengembalikan uang atau stok dengan sendirinya. Admin membatalkan transaksinya, dan aturan pembatalan yang ada tetap berlaku.
- **SR-04** Dua orang yang mengubah DO yang sama secara bersamaan tidak boleh saling menimpa. Perubahan kedua ditolak: "Status sudah berubah. Muat ulang untuk melihat yang terbaru."
- **SR-05** Data tujuan tidak dapat diubah setelah DO berstatus Selesai atau Dibatalkan.

## 7. Tautan Google Maps

Bentuk tautan mengikuti dokumentasi [Maps URLs](https://developers.google.com/maps/documentation/urls/get-started).

| Tombol | Tautan |
| --- | --- |
| Buka rute di Maps | `https://www.google.com/maps/dir/?api=1&destination=-6.200000%2C106.816666&travelmode=two-wheeler&dir_action=navigate` |
| Rute dari teks alamat | Sama, dengan `destination` berisi alamat yang sudah di-encode |
| Lihat posisi di Maps | `https://www.google.com/maps/search/?api=1&query=-6.200000%2C106.816666` |

- `origin` sengaja dikosongkan supaya Google Maps memakai posisi HP.
- `two-wheeler` hanya berlaku di negara yang didukung Google. Ini harus diuji di HP di Indonesia sebelum rilis. Jika tidak berfungsi, `travelmode` diganti `driving`.
- Tautan dibatasi 2.048 karakter. Alamat dibatasi 300 karakter supaya tidak melewati batas itu.

## 8. Uang dan laporan

- **KR-01** Ongkir disimpan sebagai baris transaksi bernama "Ongkos kirim", berjenis jasa, tanpa barang katalog, dengan modal 0.
- **KR-02** Dengan KR-01, ongkir masuk ke akun 4101 Penjualan dan jurnal yang ada tidak perlu diubah. Laporan tetap dapat menjumlahkan ongkir dari nama dan jenis barisnya.
- **KR-03** Batas diskon di server dihitung dari subtotal tanpa ongkir.
- **KR-04** Pajak penjualan dihitung dari subtotal setelah diskon, termasuk ongkir, seperti rumus yang berlaku untuk jasa. Usaha ini tidak memungut pajak, sehingga nilainya 0. Aturan ini perlu ditinjau jika nanti usaha memungut pajak.
- **KR-05** Bensin, parkir, dan upah kurir dicatat di Biaya.
- **KR-06** Penjualan diakui saat dibayar, bukan saat kiriman diterima. Tanggal DO tidak mengubah laporan.

**Contoh, sekaligus uji AT-01.** Pelanggan membeli 2 karung beras seharga 78.000 dengan diskon 10% dan ongkir 10.000. Pajak 0%.

| | Rp |
| --- | ---: |
| Beras, 2 × 78.000 | 156.000 |
| Diskon 10% | (15.600) |
| Ongkos kirim | 10.000 |
| **Total** | **150.400** |

Transaksi tersimpan dengan subtotal 166.000, diskon 15.600, dan total 150.400. Di Laba Rugi, Penjualan bertambah 166.000 dan Diskon bertambah 15.600.

## 9. Keadaan antarmuka

| Keadaan | Perilaku |
| --- | --- |
| Belum ada DO | "Belum ada pengiriman. Pilih Diantar di Kasir untuk membuatnya." |
| Kurir tanpa tugas | "Belum ada tugas. Tugas baru muncul di sini setelah admin atau kasir memilih Anda." |
| Memuat | Kerangka daftar, seperti halaman Pengguna |
| Gagal memuat | Pesan dan tombol "Coba lagi". Data yang sudah tampil tidak dihapus. |
| Izin lokasi ditolak | Cara menyalakannya lagi di browser, dan pilihan melanjutkan tanpa lokasi |
| GPS tidak menemukan posisi | "Posisi belum ditemukan. Coba di tempat terbuka." |
| Koneksi putus saat mengantar | Perubahan status tidak dianggap tersimpan. Tombolnya dapat ditekan lagi setelah koneksi kembali. |
| Tautan pelanggan sudah berakhir | "Tautan ini sudah tidak berlaku. Minta tautan baru ke penjual." |
| Posisi pelanggan hanya terbaca kasar, di atas 100 m | Peringatan sebelum titik dikirim, dengan pilihan mencari lagi atau tetap mengirim |
| Data penerima sudah dihapus | "Data penerima dihapus" beserta tanggalnya. Isi kiriman dan status tetap terlihat. |

Di HP, Pengiriman menjadi tab ketiga untuk kasir dan berada di Menu untuk admin, karena empat tab admin sudah terisi. Layar baru mengikuti `DESIGN.md`, berfungsi pada lebar 360 px tanpa geser ke samping, dan dapat dipakai dengan keyboard saja. Status dibedakan dengan teks, bukan warna saja.

## 10. Kebutuhan data

Semua tabel baru memiliki Row Level Security. Tabel `delivery_orders`, `delivery_events`, dan `courier_positions` memiliki `business_id`. Tautan pelanggan mengikuti usaha dari DO-nya.

| Tabel | Perubahan |
| --- | --- |
| `delivery_orders` (baru) | Nomor `DO-YYMMDD-XXXXXX`, transaksi terkait, penerima, telepon, alamat, patokan, catatan, isi kiriman, titik ambil, titik tujuan atau tautannya, pengantar, status, alasan, nama penerima barang, titik dan waktu penyerahan, tautan berbagi lokasi, waktu data penerima dihapus |
| `delivery_events` (baru) | Riwayat status: dari, ke, pengguna, waktu, alasan |
| `courier_positions` (baru) | Satu baris per pengantar per usaha: titik, akurasi, waktu server. Posisi baru menimpa yang lama. |
| `delivery_location_links` (baru) | Satu baris per DO: hash token, waktu berakhir, waktu dipakai, akurasi titik (FR-16) |
| `private.location_link_attempts` (baru) | Jumlah token salah per alamat jaringan selama 1 jam. Alamatnya disimpan sebagai hash (NFR-04). |
| `business_members` | Izinkan peran `courier` |
| `business_settings` | Tambah titik lokasi usaha dan ongkir awal |

| Fungsi database | Kegunaan |
| --- | --- |
| `checkout_delivery_sale` | FR-02 sampai FR-07 dan KR-01 sampai KR-04 dalam satu transaksi database |
| `create_delivery_order`, `get_sale_delivery` | FR-09, dan DO yang sudah dimiliki sebuah transaksi |
| `update_delivery_order`, `assign_delivery` | FR-14, FR-24, SR-05 |
| `list_delivery_people` | Nama anggota usaha untuk FR-24, karena kasir tidak dapat membaca daftar anggota |
| `set_delivery_status` | Bagian 6, FR-26, FR-29 |
| `list_deliveries` | Isi halaman sesuai akses pada bagian 4, tanpa harga untuk kurir |
| `report_courier_position`, `stop_sharing_position` | FR-31, FR-35, FR-36 |
| `check_deliveries` | Posisi dan versi DO aktif untuk pemeriksaan berkala (FR-32, FR-40, NFR-06) |
| `set_live_location` | FR-34 |
| `create_location_link` | FR-16. Token hanya dikembalikan sekali dan tidak dapat dibaca lagi. |
| `read_location_link`, `submit_customer_location` | FR-16, FR-17, NFR-04. Hanya dua fungsi ini yang dapat dipanggil tanpa akun. |
| `erase_delivery_recipient` | NFR-05 |
| `cancel_sale` | Tidak diubah. SR-02 dijalankan oleh trigger pada tabel `sales`. |
| `approve_registration`, `set_business_member_role` | Terima peran `courier` (FR-38, FR-41) |

Hal di kode yang ada dan harus ikut diubah:

1. `src/App.jsx` menganggap setiap peran selain admin sebagai kasir. Ini harus diubah sebelum akun kurir pertama dibuat.
2. Aturan baca `business_settings` dan `catalog_items` berlaku untuk semua anggota usaha. Tanpa perubahan, kurir dapat membaca modal per unit dan saldo kas awal. Aturannya perlu dipersempit ke admin dan kasir.
3. `loadSales` hanya mengambil transaksi baru dan yang baru dibatalkan. Status DO harus dimuat terpisah, karena perubahannya tidak akan ikut terbaca.
4. `checkout_sale` menolak keranjang kosong dan hanya menerima barang katalog. Karena itu pesanan diantar memakai fungsi baru, dan alur "Ambil sendiri" tetap memakai fungsi lama.
5. Aplikasi langsung meminta login saat dibuka. Halaman tautan pelanggan (FR-16) harus dikenali sebelum pemeriksaan login.
6. Kasir harus tetap terbuka jika migrasi fitur ini belum dijalankan, seperti penanganan migrasi sebelumnya.

## 11. Persyaratan nonfungsional

| ID | Persyaratan |
| --- | --- |
| NFR-01 | Setiap fungsi baru memeriksa peran dan kepemilikan DO di database. Panggilan yang tidak berhak gagal dengan kode `42501`. |
| NFR-02 | Hanya posisi terakhir yang disimpan. Perjalanan kurir tidak direkam. Baris posisi dihapus saat pengantaran aktif terakhir berakhir. |
| NFR-03 | Posisi yang lebih tua dari 12 jam tidak pernah ditampilkan, misalnya saat HP kurir mati sebelum DO ditutup. |
| NFR-04 | Token tautan pelanggan memiliki sedikitnya 128 bit acak. Database hanya menyimpan hash-nya, dan percobaan token dibatasi: 20 token salah dalam 1 jam dari satu alamat jaringan. |
| NFR-05 | Data pelanggan dipakai untuk pengiriman saja. Admin dapat menghapus nama, telepon, alamat, dan titik dari DO yang sudah berakhir tanpa mengubah transaksinya. Patokan, catatan, dan nama penerima barang ikut dihapus. Isi kiriman dan alasan status tidak dihapus, jadi jangan menulis data pribadi di sana. |
| NFR-06 | Target: posisi baru terlihat oleh admin dalam 5 detik pada koneksi normal. Halaman yang terbuka memeriksa setiap 5 detik selama ada DO yang diantar, dan setiap 30 detik di luar itu. |
| NFR-07 | Berbagi posisi selama 1 jam diukur pemakaian baterainya pada satu HP Android sebelum rilis. Hasilnya dicatat di dokumen ini. |
| NFR-08 | `npm run dev:mock` mendukung setiap fungsi baru, termasuk kurir contoh dengan posisi yang bergerak. |
| NFR-09 | Migrasi tidak mengubah transaksi, stok, atau laporan yang sudah ada. |
| NFR-10 | Lokasi memerlukan HTTPS. GitHub Pages dan `localhost` memenuhinya, tetapi alamat IP lokal seperti `http://192.168.1.5` tidak. |

## 12. Uji penerimaan

| ID | Uji | Hasil yang diharapkan |
| --- | --- | --- |
| AT-01 | Buat pesanan contoh pada bagian 8 | Semua angka cocok di layar, struk, database, dan laporan keuangan |
| AT-02 | Bayar pesanan "Ambil sendiri" | Alur dan hasilnya sama seperti sebelum fitur ini |
| AT-03 | Buat DO gagal disimpan setelah pembayaran di database uji | Transaksi, stok, dan DO tidak ada yang tersimpan |
| AT-04 | Buat pengiriman tanpa barang, dengan ongkir 15.000 | Transaksi berisi satu baris ongkir, dan stok tidak berubah |
| AT-05 | Tempel koordinat, tautan panjang, tautan pendek, tautan situs lain, dan `javascript:alert(1)` | Dua pertama menjadi titik, tautan pendek disimpan sebagai tautan, dua terakhir ditolak |
| AT-06 | Tekan "Buka rute di Maps" di Android, iPhone, dan komputer | Google Maps terbuka dengan tujuan yang benar. Mode motor diperiksa di HP. |
| AT-07 | Buka rute dari DO yang hanya punya alamat, berisi `&`, `#`, dan baris baru | Alamat sampai utuh di Google Maps |
| AT-08 | Masuk sebagai kurir, lalu panggil langsung tabel transaksi, katalog, pengaturan, dan DO milik kurir lain | Tidak ada data yang dikembalikan |
| AT-09 | Coba setiap perpindahan status yang tidak ada di bagian 6 | Semuanya ditolak |
| AT-10 | Dua orang menekan "Sudah diterima" dan "Gagal diantar" bersamaan | Satu berhasil, satu mendapat pesan pada SR-04 |
| AT-11 | Batalkan transaksi saat DO Menunggu, Dikirim, dan Selesai | Mengikuti SR-02 |
| AT-12 | Mulai antar, lalu pindah ke Google Maps selama 5 menit | Admin melihat "Posisi terakhir" beserta umurnya. Posisi diperbarui saat kurir kembali. |
| AT-13 | Tolak izin lokasi | Pengantaran dapat diselesaikan, dan admin melihat "Lokasi tidak dibagikan" |
| AT-14 | Selesaikan DO aktif terakhir milik kurir | Baris posisinya hilang dari database dan pengiriman posisi berhenti |
| AT-15 | Pakai tautan pelanggan dua kali, setelah 24 jam, dan setelah DO dikirim | Hanya pemakaian pertama dalam 24 jam yang diterima |
| AT-16 | Pindahkan DO ke pengantar lain saat kurir pertama membukanya | Kurir pertama kehilangan akses pada permintaan berikutnya |
| AT-17 | Cetak surat jalan dengan 20 baris barang | Semua baris dan tempat tanda tangan tercetak, tanpa harga |
| AT-18 | Buka aplikasi versi baru sebelum migrasi dijalankan | Kasir tetap dapat berjualan |

## 13. Urutan pengerjaan dan keputusan

| Tahap | Isi | Manfaat walau berdiri sendiri |
| --- | --- | --- |
| 1 (selesai dibangun) | DO, ongkir, titik lokasi, tombol Maps, status, surat jalan. Pengantar masih admin atau kasir. | Pesanan antar tercatat dan rutenya langsung terbuka |
| 2 (selesai dibangun) | Peran kurir dan posisi kurir (5.5, 5.6) | Kurir punya akunnya sendiri dan posisinya terlihat |
| 3 (selesai dibangun) | Tautan lokasi pelanggan (FR-16, FR-17), penghapusan data penerima (NFR-05), dan persyaratan S lainnya | Titik tujuan datang langsung dari pelanggan |

Migrasi setiap tahap harus diterapkan ke database sebelum frontend pasangannya diterbitkan.

Hasil uji tahap 1 pada 27 Desember 2026:

| Uji | Hasil |
| --- | --- |
| AT-01 sampai AT-05, AT-09, AT-11 | Lolos, di database uji dan aplikasi dengan data contoh |
| AT-07 | Isi tautan lolos tes otomatis. Belum dibuka di Google Maps. |
| AT-10 | Lolos untuk perubahan dari tampilan lama. Belum dicoba dengan dua HP. |
| AT-17 | Lolos pada tampilan cetak. Belum dicoba di printer. |
| AT-18 | Lolos dengan data contoh dan tes backend |
| AT-06 | Lolos di HP pemilik dan di Google Maps versi web: tujuan benar dan mode motor terpilih. Jenis HP belum dicatat, jadi Android dan iPhone belum dipastikan keduanya. |

Hasil uji tahap 2 pada 27 Desember 2026:

| Uji | Hasil |
| --- | --- |
| AT-08 | Lolos di database uji |
| AT-12 | Jeda dan umur posisi lolos tes otomatis dan data contoh. Belum dicoba di HP dengan Google Maps. |
| AT-13, AT-14 | Lolos di database uji dan aplikasi dengan data contoh |
| AT-16 | Pencabutan akses lolos di database uji. Belum dicoba dengan dua HP. |
| AT-18 | Lolos dengan data contoh dan tes backend |
| NFR-07 | Belum diukur. Perlu satu HP Android dan perjalanan 1 jam. |

Hasil uji tahap 3 pada 27 Desember 2026:

| Uji | Hasil |
| --- | --- |
| AT-15 | Lolos di database uji. Di aplikasi toko tautan sudah bisa dibuat, dan terhapus saat kirimannya dibatalkan. Pengiriman titik dari HP pelanggan belum dicoba. |
| AT-18 | Lolos dengan data contoh dan tes backend |
| FR-08, FR-09, FR-15 | Lolos di database uji atau tes otomatis, dan di aplikasi dengan data contoh |
| NFR-04, NFR-05, NFR-09 | Lolos di database uji. Di database toko, data lama tidak berubah dan pembatasan percobaan mengenali pemanggil yang memalsukan alamatnya. |

K1 dikonfirmasi pemilik pada 27 Desember 2026: tujuan pelanggan dan posisi kurir. Keputusan lain memakai usulan sampai pemilik mengonfirmasi atau menggantinya.

| # | Pertanyaan | Usulan | Jika berbeda |
| --- | --- | --- | --- |
| K1 | Lokasi siapa yang ingin langsung diketahui? | Tujuan pelanggan dan posisi kurir | Jika hanya tujuan, bagian 5.5 dihapus dan tahap 2 jauh lebih kecil |
| K2 | Apakah pelanggan boleh bayar di tempat? | Belum. Pesanan dibayar dulu lewat tunai atau QRIS. | COD perlu piutang di kasir dan perubahan jurnal, sehingga menjadi tahap tersendiri |
| K3 | Apakah peta perlu tampil di dalam aplikasi? | Tidak. Memakai tombol ke Google Maps, tanpa biaya. | Perlu akun penagihan Google dan API key yang dibatasi ke alamat situs |
| K4 | Siapa yang mengantar? | Kurir sendiri dengan akun Cuan.Co | Jika memakai ojek online, posisi dilihat di aplikasi ojek dan DO hanya menyimpan tautannya |
| K5 | Apakah kasir melihat semua DO usaha? | Tidak, hanya yang dibuatnya atau ditugaskan kepadanya | Jika kasir bergantian menjaga toko, aksesnya perlu diperluas ke semua DO aktif |
| K6 | Berapa lama data penerima disimpan? | Sampai admin menghapusnya | Dapat dihapus otomatis setelah jumlah hari tertentu |

## 14. Dasar aturan

Diperiksa pada 27 Desember 2026. Ini bukan nasihat hukum.

| # | Pertanyaan | Jawaban | Diterapkan pada |
| --- | --- | --- | --- |
| 1 | Apakah tombol ke Google Maps berbayar? | Tidak. [Maps URLs](https://developers.google.com/maps/documentation/urls/get-started) tidak memerlukan API key atau akun penagihan. | FR-18, K3 |
| 2 | Berapa biaya peta di dalam aplikasi? | [Dynamic Maps](https://developers.google.com/maps/billing-and-pricing/pricing) gratis sampai 10.000 pemuatan sebulan, lalu US$7 per 1.000. | K3 |
| 3 | Bisakah memakai peta OpenStreetMap? | [Kebijakan server petanya](https://operations.osmfoundation.org/policies/tiles/) tidak memberi jaminan layanan, dan akses usaha komersial dapat dihentikan kapan saja. | K3 |
| 4 | Bisakah web melacak lokasi di latar belakang? | Tidak. [W3C Geolocation](https://www.w3.org/TR/geolocation/) membatasi pembaruan untuk halaman yang terlihat. | Bagian 3, FR-33, FR-34 |
| 5 | Apa kewajiban atas data lokasi dan alamat? | [UU 27/2022](https://pasal.id/akn/id/act/uu/2022/27) mewajibkan dasar pemrosesan (Pasal 20), penjelasan tujuan dan masa simpan saat meminta persetujuan (Pasal 21), serta penghapusan data yang tidak lagi diperlukan (Pasal 43). | FR-30, NFR-02, NFR-05, K6 |

Yang masih perlu dipastikan:

1. Mode motor di jenis HP yang belum dicoba, lewat AT-06. Di satu HP di Indonesia mode ini sudah berjalan.
2. Teks resmi UU 27/2022. Isi pasal di atas dibaca dari pasal.id, yang bukan sumber resmi.
3. Tautan berbagi lokasi Google Maps (FR-34) berlaku paling lama 24 jam menurut [bantuan Google](https://support.google.com/maps/answer/15437054). Salinan tautannya dari HP di Indonesia belum dicoba.
