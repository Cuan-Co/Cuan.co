import { describe, expect, it } from 'vitest';
import { distance, mapsLink, mapUrl, placeProblem, readPlace, routeUrl, whatsappUrl } from './places.js';
import { elapsed, EMPTY_DELIVERY, farFromShop, formProblems, fromRecord, linkText, newDelivery, positionText, readPosition, toForm, toRecord } from './delivery.js';
import { allowedRoutes } from './routes.js';

const jakarta = { lat: -6.2, lng: 106.816666 };

describe('readPlace', () => {
  it.each([
    '-6.2, 106.816666', '(-6.2,106.816666)', ' -6.200000 , 106.8166660 ',
    'https://maps.google.com/?q=-6.2,106.816666', 'https://maps.google.com/maps?q=-6.2%2C106.816666&z=17&hl=id', 'https://www.google.com/maps?q=loc:-6.2,106.816666',
    'https://www.google.com/maps/search/?api=1&query=-6.2%2C106.816666', 'https://www.google.com/maps/dir/?api=1&destination=-6.2,106.816666',
    'https://www.google.com/maps/search/-6.2,+106.816666?entry=tts', 'https://www.google.com/maps/place/-6.2,106.816666/@-6.3,106.9,17z',
    'https://www.google.com/maps/place/Toko+A/@-6.3,106.9,17z/data=!3m1!4b1!4m6!3m5!1s0x0:0x0!8m2!3d-6.2!4d106.816666!16s%2Fg%2F1',
    'Toko A\nhttps://maps.google.com/?q=-6.2,106.816666'
  ])('finds the point in %s', text => expect(readPlace(text)).toEqual(jakarta));
  it('marks the centre of the map as approximate', () => {
    expect(readPlace('https://www.google.com/maps/@-6.2,106.816666,15z')).toEqual({ ...jakarta, approximate: true });
  });
  it('keeps a link that has no coordinates', () => {
    expect(readPlace('Warung B https://maps.app.goo.gl/AbC1?g_st=aw')).toEqual({ url: 'https://maps.app.goo.gl/AbC1?g_st=aw' });
    expect(readPlace('https://www.google.com/maps/place/100%+Kopi')).toEqual({ url: 'https://www.google.com/maps/place/100%+Kopi' });
  });
  it.each([
    'javascript:alert(1)', 'http://maps.google.com/?q=-6.2,106.8', 'https://evil.test/?q=-6.2,106.8', 'https://maps.google.com@evil.test/',
    'https://maps.google.com.evil.test/', 'https://www.google.com/url?q=https://evil.test', 'https://www.google.com/mapsx', 'https://goo.gl/abc', 'https://maps.google.com:8443/', 'dekat pasar', '106.816666, -6.2'
  ])('refuses %s', text => expect(readPlace(text)).toEqual({ problem: expect.any(String) }));
  it('asks for coordinates where a link is not enough', () => {
    expect(placeProblem('https://maps.app.goo.gl/x')).toBe('');
    expect(placeProblem('https://maps.app.goo.gl/x', true)).toContain('koordinat');
    expect(placeProblem('-6.2, 106.8', true)).toBe('');
  });
  it('treats an empty field as no place', () => expect(readPlace('  ')).toBeNull());
});

describe('links', () => {
  it('follows the documented form of Google Maps links', () => {
    expect(routeUrl(jakarta, 'x')).toBe('https://www.google.com/maps/dir/?api=1&destination=-6.2%2C106.816666&travelmode=two-wheeler&dir_action=navigate');
    expect(mapUrl(jakarta)).toBe('https://www.google.com/maps/search/?api=1&query=-6.2%2C106.816666');
    expect(routeUrl({ url: 'https://maps.app.goo.gl/x' }, 'x')).toBe('https://maps.app.goo.gl/x');
  });
  it('AT-07: carries an address whole and within the length limit', () => {
    const url = new URL(routeUrl(null, 'Jl. A & B #5\nRT 01/02'));
    expect(url.searchParams.get('destination')).toBe('Jl. A & B #5 RT 01/02');
    expect(url.hash).toBe('');
    const long = routeUrl(null, '🏠'.repeat(300));
    expect(long.length).toBeLessThanOrEqual(2048);
    expect(new URL(long).searchParams.get('destination')).toMatch(/^(🏠)+$/u);
  });
  it.each([['0812-3456-7890', '6281234567890'], ['+62 812 3456 7890', '6281234567890'], ['6281234567890', '6281234567890'], ['81234567890', '6281234567890'], ['+6591234567', '6591234567'], ['+81312345678', '81312345678']])('opens WhatsApp for %s', (phone, digits) => {
    expect(whatsappUrl(phone)).toBe(`https://wa.me/${digits}`);
  });
  it('puts a message into the WhatsApp address without breaking its links', () => {
    const message = 'Buka tautan ini: https://toko.test/#/lokasi/ab?x=1&y=2';
    expect(new URL(whatsappUrl('081234567890', message)).searchParams.get('text')).toBe(message);
  });
});

it.each([[0, 'baru saja'], [59, '59 menit'], [60, '1 jam'], [125, '2 jam 5 menit'], [1440, '1 hari'], [-5, 'baru saja']])('writes %i minutes as %s', (minutes, text) => {
  const now = Date.parse('2026-12-27T05:00:00Z');
  expect(elapsed(new Date(now - minutes * 60000).toISOString(), now)).toBe(text);
});

describe('delivery form', () => {
  const form = { ...EMPTY_DELIVERY, recipient: ' Budi ', phone: '0812-3456-7890', address: 'Jl. Contoh 5', fee: '10000' };
  it('names what is missing', () => {
    expect(Object.keys(formProblems(EMPTY_DELIVERY, { withGoods: true, withFee: true }))).toEqual(['recipient', 'phone', 'address', 'fee']);
    expect(formProblems(form, { withGoods: true, withFee: true })).toEqual({});
    expect(Object.keys(formProblems({ ...form, fee: '0', place: 'x' }, { withGoods: false, withFee: true }))).toEqual(['place', 'contents', 'fee']);
    expect(formProblems({ ...form, fee: '0' }, { withGoods: true, withFee: true })).toEqual({});
  });
  it('survives a round trip through the database shape', () => {
    const full = { ...form, recipient: 'Budi', phone: '081234567890', place: '-6.2, 106.816666', landmark: 'Pagar hijau', note: 'Telepon dulu', contents: 'Dokumen', fee: '' };
    expect(toForm(fromRecord(toRecord(full)))).toEqual(full);
  });
});

describe('courier position', () => {
  const now = Date.parse('2026-12-27T05:00:00Z');
  const at = minutes => ({ ...jakarta, accuracy: 12, at: now - minutes * 60000 });
  it('measures a straight line', () => {
    expect(distance(jakarta, jakarta)).toBe(0);
    expect(distance({ lat: 0, lng: 0 }, { lat: 0, lng: 1 })).toBeCloseTo(111195, -1);
  });
  it('FR-33: never calls a position older than 2 minutes the current one', () => {
    expect(positionText(at(0.5), null, now)).toEqual({ title: 'Posisi pengantar, baru saja', detail: '' });
    expect(positionText(at(2), null, now).title).toBe('Posisi pengantar, 2 menit lalu');
    expect(positionText(at(2.1), null, now).title).toBe('Posisi terakhir, 2 menit lalu');
    expect(positionText(at(8), null, now).title).toBe('Posisi terakhir, 8 menit lalu');
  });
  it('tells the distance to a known point, and when the position is rough', () => {
    expect(positionText(at(0), { lat: -6.2, lng: 106.846 }, now).detail).toBe('3,2 km dari tujuan, garis lurus.');
    expect(positionText({ ...at(0), accuracy: 900 }, { lat: -6.2, lng: 106.8203 }, now).detail).toBe('400 m dari tujuan, garis lurus. Akurasi hanya sekitar 900 m.');
    expect(positionText(at(0), { url: 'https://maps.app.goo.gl/x' }, now).detail).toBe('');
  });
  it('keeps "not shared" apart from a database without positions', () => {
    expect(readPosition(null)).toBeNull();
    expect(fromRecord({}).position).toBeUndefined();
    const { at: read, ...point } = readPosition({ latitude: '-6.2', longitude: '106.8', accuracy: 5, age: 90 });
    expect(point).toEqual({ lat: -6.2, lng: 106.8, accuracy: 5 });
    expect(Math.abs(Date.now() - 90000 - read)).toBeLessThan(1000);
  });
  it.each([
    ['https://maps.app.goo.gl/AbC', 'https://maps.app.goo.gl/AbC'], [' Lokasi saya\nhttps://maps.app.goo.gl/AbC?g_st=ac ', 'https://maps.app.goo.gl/AbC?g_st=ac'],
    ['https://example.test/maps', ''], ['http://maps.app.goo.gl/x', ''], ['javascript:alert(1)', ''], ['-6.2, 106.8', ''], ['', '']
  ])('reads the sharing link in %j as %j', (text, url) => expect(mapsLink(text)).toBe(url));
  it('FR-39: gives couriers the deliveries only', () => {
    const pages = (role, deliveries = true) => allowedRoutes(role, { deliveries }).map(route => route.id);
    expect(pages('courier')).toEqual(['pengiriman']);
    expect(pages('cashier')).toEqual(['kasir', 'transaksi', 'pengiriman']);
    expect(pages('cashier', false)).toEqual(['kasir', 'transaksi']);
    expect(pages('admin')).toHaveLength(9);
  });
});

it('FR-15: finds destinations more than 50 km from the shop', () => {
  expect(farFromShop({ lat: -7.2575, lng: 112.7521 }, jakarta)).toBeGreaterThan(600000);
  expect(farFromShop({ lat: -6.2, lng: 107.26 }, jakarta)).toBe(0);
  expect(farFromShop({ lat: -6.2, lng: 107.28 }, jakarta)).toBeGreaterThan(50000);
  expect(farFromShop({ url: 'https://maps.app.goo.gl/x' }, jakarta)).toBe(0);
  expect(farFromShop({ lat: 1, lng: 1 }, null)).toBe(0);
});

it('FR-08: fills in the usual fee, which may be empty or free', () => {
  expect(newDelivery({ deliveryFee: 12000 })).toEqual({ ...EMPTY_DELIVERY, fee: 12000 });
  expect(formProblems(newDelivery({ deliveryFee: '' }), { withGoods: true, withFee: true })).toHaveProperty('fee');
  expect(formProblems(newDelivery({ deliveryFee: 0 }), { withGoods: true, withFee: true })).not.toHaveProperty('fee');
});

it('tells what became of the customer link', () => {
  const now = Date.parse('2026-12-27T05:00:00Z');
  const link = { expiresAt: '2026-12-28T05:00:00Z', usedAt: '', accuracy: null };
  expect(linkText(null, now)).toBe('');
  expect(linkText(link, now)).toMatch(/^Menunggu titik dari pelanggan.*28 Des 2026/);
  expect(linkText(link, now + 86400000)).toBe('Tautan untuk pelanggan sudah berakhir.');
  expect(linkText({ ...link, usedAt: '2026-12-27T06:00:00Z', accuracy: 12 }, now)).toMatch(/^Titik dari pelanggan diterima 27 Des 2026, 13[.:]00\.$/);
  expect(linkText({ ...link, usedAt: '2026-12-27T06:00:00Z', accuracy: 900 }, now)).toContain('akurasi hanya sekitar 900 m.');
});

it('NFR-05: reads a delivery whose recipient was erased as empty text', () => {
  expect(fromRecord({ recipient_name: null, recipient_phone: null, address: null, recipient_erased_at: '2026-12-27T05:00:00Z' }))
    .toMatchObject({ recipient: '', phone: '', address: '', place: null, erasedAt: '2026-12-27T05:00:00Z' });
});
