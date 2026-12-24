export const IMAGE_ACCEPT = 'image/jpeg,image/png,image/webp';

export function imageProblem(file) {
  if (!IMAGE_ACCEPT.split(',').includes(file.type)) return 'Gunakan file JPG, PNG, atau WebP.';
  if (file.size > 3 * 1024 * 1024) return 'Ukuran gambar melebihi 3 MB.';
  return '';
}

export function photoFor(item) {
  if (item.imageUrl) return item.imageUrl;
  return /\bsabun\b/i.test(item.name || '') ? 'assets/sabun.png' : '';
}
