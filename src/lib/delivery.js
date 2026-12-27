import { formatDateTime, number } from './format.js';
import { distance, isPoint, phoneDigits, placeProblem, placeText, readPlace } from './places.js';

export const STATUS = {
  waiting: 'Menunggu', on_the_way: 'Dikirim', delivered: 'Selesai', failed: 'Gagal', cancelled: 'Dibatalkan'
};
export const FAIL_REASONS = ['Penerima tidak ada', 'Alamat tidak ditemukan', 'Ditolak penerima'];
export const isFinished = delivery => delivery.status === 'delivered' || delivery.status === 'cancelled';
export const feeOf = form => Number(form?.fee) || 0;

/** Time since `date` in one or two units, such as "2 jam 5 menit". */
export function elapsed(date, now = Date.now()) {
  const minutes = Math.max(0, Math.floor((now - new Date(date)) / 60000));
  if (minutes < 1) return 'baru saja';
  if (minutes < 60) return `${minutes} menit`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return minutes % 60 ? `${hours} jam ${minutes % 60} menit` : `${hours} jam`;
  return `${Math.floor(hours / 24)} hari`;
}

const STALE = 2 * 60000;
const ROUGH_METRES = 100;
export const isRough = accuracy => accuracy > ROUGH_METRES;
export const lengthText = metres => (metres < 1000 ? `${number(Math.round(metres / 10) * 10)} m` : `${number(Math.round(metres / 100) / 10)} km`);

/** The words for a courier's position. An old one is never called the current one. */
export function positionText(position, place, now = Date.now()) {
  const since = elapsed(position.at, now);
  const when = since === 'baru saja' ? since : `${since} lalu`;
  return {
    title: `${now - position.at > STALE ? 'Posisi terakhir' : 'Posisi pengantar'}, ${when}`,
    detail: [
      isPoint(place) && `${lengthText(distance(position, place))} dari tujuan, garis lurus.`,
      isRough(position.accuracy) && `Akurasi hanya sekitar ${lengthText(position.accuracy)}.`
    ].filter(Boolean).join(' ')
  };
}

const FAR_METRES = 50000;
/** Metres from the shop to a destination that is unusually far away, otherwise 0. */
export function farFromShop(place, shop) {
  const metres = isPoint(place) && isPoint(shop) ? distance(place, shop) : 0;
  return metres > FAR_METRES ? metres : 0;
}

/** What became of the link that was made for the customer. Empty without one. */
export function linkText(link, now = Date.now()) {
  if (!link) return '';
  if (link.usedAt) return `Titik dari pelanggan diterima ${formatDateTime(link.usedAt)}${isRough(link.accuracy) ? `, akurasi hanya sekitar ${lengthText(link.accuracy)}` : ''}.`;
  return Date.parse(link.expiresAt) > now
    ? `Menunggu titik dari pelanggan. Tautannya berlaku sampai ${formatDateTime(link.expiresAt)}.`
    : 'Tautan untuk pelanggan sudah berakhir.';
}

export const EMPTY_DELIVERY = {
  recipient: '', phone: '', address: '', place: '', landmark: '', note: '', contents: '', fee: ''
};

/** An empty form with the shop's usual fee. */
export const newDelivery = settings => ({ ...EMPTY_DELIVERY, fee: settings.deliveryFee });

export const toForm = delivery => ({
  ...EMPTY_DELIVERY,
  recipient: delivery.recipient, phone: delivery.phone, address: delivery.address, place: placeText(delivery.place),
  landmark: delivery.landmark, note: delivery.note, contents: delivery.contents
});

/** Problems by field name. `withGoods` is false when nothing from the catalogue is sent. */
export function formProblems(form, { withGoods, withFee }) {
  const problems = {};
  if (!form.recipient.trim()) problems.recipient = 'Nama penerima wajib diisi.';
  if (!/^\+?\d{8,15}$/.test(phoneDigits(form.phone))) problems.phone = 'Isi 8 sampai 15 angka.';
  if (!form.address.trim()) problems.address = 'Alamat tujuan wajib diisi.';
  if (placeProblem(form.place)) problems.place = placeProblem(form.place);
  if (!withGoods && !form.contents.trim()) problems.contents = 'Terangkan isi kiriman, misalnya 1 dus dokumen.';
  if (withFee && form.fee === '') problems.fee = 'Isi ongkir. Tulis 0 jika gratis.';
  if (withFee && !withGoods && form.fee !== '' && Number(form.fee) === 0) problems.fee = 'Ongkir wajib lebih dari 0 jika tidak ada barang.';
  return problems;
}

/** The form in the shape the database functions expect. */
export function toRecord(form) {
  const place = readPlace(form.place);
  return {
    recipient_name: form.recipient.trim(), recipient_phone: phoneDigits(form.phone), address: form.address.trim(),
    latitude: place?.lat ?? null, longitude: place?.lng ?? null, map_url: place?.url ?? null,
    landmark: form.landmark.trim(), note: form.note.trim(), contents: form.contents.trim()
  };
}

const placeOf = (lat, lng, url) => (lat != null ? { lat: Number(lat), lng: Number(lng) } : url ? { url } : null);
/** The age comes from the server clock. Null means not shared, undefined that the database has no positions yet. */
export const readPosition = position => position && {
  lat: Number(position.latitude), lng: Number(position.longitude), accuracy: position.accuracy, at: Date.now() - position.age * 1000
};
export const fromRecord = row => ({
  id: row.id, number: row.delivery_number, version: row.version, status: row.status, statusAt: row.status_at,
  saleNumber: row.sale_number, createdAt: row.created_at, createdBy: row.created_by, creatorName: row.creator_name || '',
  courierId: row.courier_id || '', courierName: row.courier_name || '',
  recipient: row.recipient_name || '', phone: row.recipient_phone || '', address: row.address || '', erasedAt: row.recipient_erased_at || '', landmark: row.landmark || '',
  note: row.note || '', contents: row.contents || '', place: placeOf(row.latitude, row.longitude, row.map_url),
  reason: row.reason || '', receivedBy: row.received_by || '', position: readPosition(row.position), liveUrl: row.live_location_url || '',
  link: row.location_link ? { expiresAt: row.location_link.expires_at, usedAt: row.location_link.used_at || '', accuracy: row.location_link.accuracy } : null,
  items: (row.items || []).map(line => ({ name: line.name, qty: Number(line.quantity), unit: line.unit }))
});
