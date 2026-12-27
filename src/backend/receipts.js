import { client } from './supabase.js';

const LINK_DAYS = 30; // list_expired_receipts in Supabase uses the same number.
const storage = client.storage.from('sale-receipts');

function unwrap({ data, error }) {
  if (error) throw error;
  return data;
}

async function removeExpired() {
  try {
    const names = unwrap(await client.rpc('list_expired_receipts')) || [];
    if (names.length) unwrap(await storage.remove(names));
  } catch (error) {
    console.warn('Struk lama belum dapat dibersihkan.', error);
  }
}

/** Stores the PDF and returns a link that anyone can open until it expires. */
export async function shareReceipt(businessId, sale, file) {
  const path = `${businessId}/${sale.dbId}/${file.name}`;
  // An earlier link of this sale shows the new file once this cache time has passed.
  unwrap(await storage.upload(path, file, { cacheControl: '60', contentType: file.type, upsert: true }));
  const expiresAt = new Date(Date.now() + LINK_DAYS * 86400000).toISOString();
  const { signedUrl } = unwrap(await storage.createSignedUrl(path, LINK_DAYS * 86400));
  removeExpired();
  return { url: signedUrl, expiresAt };
}
