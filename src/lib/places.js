const LATITUDE_LIMIT = 90;
const LONGITUDE_LIMIT = 180;
const URL_LIMIT = 2048; // Google Maps ignores longer links.
const PAIR = '(-?\\d{1,3}(?:\\.\\d+)?)\\s*,\\s*(-?\\d{1,3}(?:\\.\\d+)?)';

const round = value => Math.round(value * 1e6) / 1e6;

function pointFrom(latitude, longitude) {
  const lat = round(Number(latitude));
  const lng = round(Number(longitude));
  return Math.abs(lat) <= LATITUDE_LIMIT && Math.abs(lng) <= LONGITUDE_LIMIT ? { lat, lng } : null;
}

// private.is_maps_url in Supabase accepts the same addresses.
function isMapsUrl(url) {
  if (url.protocol !== 'https:' || url.port || url.username || url.href.length > URL_LIMIT) return false;
  if (url.host === 'maps.app.goo.gl' || url.host === 'maps.google.com') return true;
  if (url.host === 'goo.gl') return url.pathname.startsWith('/maps/');
  return /^(www\.)?google\.com$/.test(url.host) && /^\/maps(\/|$)/.test(url.pathname);
}

function pointInUrl(url) {
  const text = decodeURIComponent(url.href.replace(/%(?![0-9a-f]{2})/gi, '%25').replace(/\+/g, ' '));
  // The pin of a place. The last one belongs to the place itself.
  const pin = [...text.matchAll(/!3d(-?\d+(?:\.\d+)?)!4d(-?\d+(?:\.\d+)?)/g)].at(-1);
  if (pin) return pointFrom(pin[1], pin[2]);
  for (const name of ['destination', 'daddr', 'query', 'q', 'll']) {
    const match = new RegExp(`^\\s*(?:loc:)?${PAIR}\\s*$`).exec(url.searchParams.get(name) || '');
    if (match) return pointFrom(match[1], match[2]);
  }
  const path = new RegExp(`/maps/(?:search|place)/${PAIR}(?:[/?]|$)`).exec(text);
  if (path) return pointFrom(path[1], path[2]);
  const centre = new RegExp(`/@${PAIR},`).exec(text);
  const point = centre && pointFrom(centre[1], centre[2]);
  return point && { ...point, approximate: true };
}

/**
 * Reads typed coordinates or a pasted Google Maps link.
 * Returns null when empty, { lat, lng }, { url } for a link without coordinates, or { problem }.
 * `approximate` marks a point taken from the centre of the map view instead of a pin.
 */
export function readPlace(input) {
  const text = String(input || '').trim();
  if (!text) return null;
  const pair = new RegExp(`^\\(?\\s*${PAIR}\\s*\\)?$`).exec(text);
  if (pair) return pointFrom(pair[1], pair[2]) || { problem: 'Koordinat tidak valid. Tulis lintang dulu, lalu bujur.' };
  // The share button of Google Maps puts the name of the place before the link.
  const link = /\S+:\S+$/.exec(text)?.[0];
  if (!link) return { problem: 'Tempel tautan Google Maps atau koordinat, misalnya -6.2, 106.816666.' };
  let url;
  try { url = new URL(link); } catch { url = null; }
  if (!url || !isMapsUrl(url)) return { problem: 'Tempel tautan dari Google Maps.' };
  return pointInUrl(url) || { url: url.href };
}

/** `needsPoint` refuses a link without coordinates, for places that are stored as a point only. */
export function placeProblem(input, needsPoint = false) {
  const place = readPlace(input);
  if (needsPoint && place?.url) return 'Tautan ini tidak memuat koordinat. Tekan lama titiknya di Google Maps, lalu tempel koordinat yang muncul.';
  return place?.problem || '';
}

export const isPoint = place => place?.lat != null && place?.lng != null;
export const placeText = place => (isPoint(place) ? `${place.lat}, ${place.lng}` : place?.url || '');

/** Opens the place itself, to check it. */
export const mapUrl = place => (isPoint(place)
  ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${place.lat},${place.lng}`)}` : place?.url || '');

/** Directions from where the phone is now. Falls back from the point to the link, then to the address. */
export function routeUrl(place, address) {
  if (!isPoint(place) && place?.url) return place.url;
  const link = destination => `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(destination)}&travelmode=two-wheeler&dir_action=navigate`;
  if (isPoint(place)) return link(`${place.lat},${place.lng}`);
  let letters = [...address.replace(/\s+/g, ' ').trim()];
  while (link(letters.join('')).length > URL_LIMIT) letters = letters.slice(0, -10);
  return link(letters.join(''));
}

export const phoneDigits = phone => phone.replace(/[^\d+]/g, '');
/** WhatsApp wants the country code without a plus sign. */
export function whatsappUrl(phone) {
  const digits = phone.replace(/\D/g, '');
  const local = phone.trim().startsWith('+') ? digits : digits.replace(/^0/, '62').replace(/^8/, '628');
  return `https://wa.me/${local}`;
}

const GPS_ERRORS = {
  1: 'Izin lokasi ditolak. Izinkan lokasi untuk situs ini di pengaturan browser, lalu coba lagi.',
  2: 'Posisi belum ditemukan. Coba di tempat terbuka.',
  3: 'Posisi belum ditemukan. Coba di tempat terbuka.'
};
/** Where this device is now, as { lat, lng, accuracy } with the accuracy in metres. */
export function currentPoint(limit = 15000) {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) { reject(new Error('Browser ini tidak mendukung lokasi.')); return; }
    // The browser's own timeout does not count while it waits for permission.
    const timer = setTimeout(() => reject(new Error(GPS_ERRORS[3])), limit + 15000);
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => { clearTimeout(timer); resolve({ ...pointFrom(coords.latitude, coords.longitude), accuracy: Math.round(coords.accuracy) }); },
      error => { clearTimeout(timer); reject(new Error(GPS_ERRORS[error.code] || GPS_ERRORS[2])); },
      { enableHighAccuracy: true, timeout: limit, maximumAge: 0 }
    );
  });
}
