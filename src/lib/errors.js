export function isDuplicateEmail(error) {
  return /already registered|user already exists|email.*already|duplicate key|already been registered/i.test(error?.message || '');
}

export function authErrorText(error, mode) {
  const message = (error?.message || '').toLowerCase();
  if (message.includes('invalid login credentials')) return 'Email atau kata sandi belum cocok. Periksa kembali atau buat akun baru.';
  if (message.includes('email not confirmed')) return 'Akun ini belum dapat masuk. Minta admin memeriksa pengaturan verifikasi email.';
  if (message.includes('password') && (message.includes('weak') || message.includes('short'))) return 'Kata sandi perlu sedikitnya 6 karakter.';
  if (error?.code === 'over_email_send_rate_limit' || message.includes('email rate limit exceeded')) return 'Batas email pendaftaran Supabase sudah tercapai. Minta admin mematikan Confirm email agar pendaftaran tidak mengirim email.';
  if (message.includes('rate limit')) return 'Terlalu banyak percobaan. Tunggu sebentar lalu coba lagi.';
  if (message.includes('network') || message.includes('fetch')) return 'Koneksi sedang bermasalah. Periksa internet lalu coba lagi.';
  return mode === 'signup'
    ? 'Pendaftaran belum berhasil. Periksa kembali data dan koneksi Anda.'
    : 'Belum bisa masuk. Periksa email dan kata sandi lalu coba lagi.';
}

const CODE_ERRORS = {
  22023: 'Kode usaha tidak ditemukan. Periksa kembali kode dari admin.',
  P0002: 'Pendaftaran sudah ditinjau. Muat ulang halaman untuk melihat statusnya.'
};
export const codeErrorText = error => CODE_ERRORS[error?.code] || 'Kode belum terkirim. Periksa koneksi, lalu coba lagi.';

/** The database already explains a refused change in Indonesian. */
export const deliveryErrorText = error => (/network|fetch/i.test(error?.message || '')
  ? 'Koneksi terputus. Perubahan belum tersimpan, coba lagi.'
  : error?.message || 'Perubahan belum tersimpan. Coba lagi.');

const ADMIN_ERRORS = {
  42501: 'Sesi admin tidak lagi aktif. Masuk kembali sebagai admin lalu coba lagi.',
  P0002: 'Data pengguna sudah berubah. Muat ulang daftar untuk melihat status terbaru.',
  23505: 'Pengguna ini sudah terhubung ke usaha.',
  23514: 'Usaha harus memiliki setidaknya satu admin.',
  55006: 'Orang ini sedang mengantar kiriman. Ubah perannya setelah pengantarannya selesai atau dipindahkan.'
};
export const adminErrorText = (error, fallback) => ADMIN_ERRORS[error?.code] || fallback;
