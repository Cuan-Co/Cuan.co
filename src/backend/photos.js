import { client } from './supabase.js';

const storage = client.storage.from('catalog-item-images');
const EXTENSIONS = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };

// Bucket is private, so every photo needs a signed URL.
export async function attachPhotoUrls(items) {
  const paths = items.map(item => item.imagePath).filter(Boolean);
  if (!paths.length) return;
  try {
    const signed = await storage.createSignedUrls(paths, 86400);
    if (signed.error) throw signed.error;
    const urls = new Map(signed.data.map(file => [file.path, file.signedUrl]));
    items.forEach(item => { item.imageUrl = urls.get(item.imagePath) || ''; });
  } catch (error) {
    console.warn('Tautan foto produk belum dapat dibuat.', error);
  }
}

async function removeQuietly(path) {
  try {
    const removal = await storage.remove([path]);
    if (removal.error) throw removal.error;
  } catch (error) {
    console.warn('Gambar produk belum dapat dibersihkan.', error);
  }
}

// The item row is already saved when this runs, so a failure is returned as a warning, not thrown.
export async function saveItemPhoto(businessId, itemId, oldPath, { file, remove }) {
  if (!file && !(remove && oldPath)) return '';
  let newPath = '';
  if (file) {
    newPath = `${businessId}/${itemId}/${crypto.randomUUID()}.${EXTENSIONS[file.type]}`;
    try {
      const upload = await storage.upload(newPath, file, {
        cacheControl: '31536000', contentType: file.type, upsert: false
      });
      if (upload.error) throw upload.error;
    } catch (error) {
      return `Item tersimpan, tetapi gambar gagal diunggah: ${error.message}`;
    }
  }
  try {
    const update = await client.from('catalog_items')
      .update({ image_path: newPath || null })
      .eq('business_id', businessId).eq('id', itemId);
    if (update.error) throw update.error;
  } catch (error) {
    if (newPath) await removeQuietly(newPath);
    return `Item tersimpan, tetapi perubahan gambar gagal: ${error.message}`;
  }
  if (oldPath) await removeQuietly(oldPath);
  return '';
}
