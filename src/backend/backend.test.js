import { beforeEach, expect, it, vi } from 'vitest';

// Every request is answered here, so these tests never reach the real project.
const requests = [];
let routes = {};
vi.stubGlobal('fetch', async (input, init = {}) => {
  const url = new URL(input instanceof Request ? input.url : input);
  const body = typeof init.body === 'string' ? JSON.parse(init.body) : init.body;
  requests.push({ method: init.method || 'GET', path: url.pathname, body });
  const reply = routes[`${init.method || 'GET'} ${url.pathname}`];
  if (!reply) return Response.json({ message: `no route for ${url.pathname}` }, { status: 404 });
  return Response.json(reply.body, { status: reply.status || 200, headers: reply.headers });
});
const { backend } = await import('./index.js');

beforeEach(() => { requests.length = 0; routes = {}; });

it('passes a failed sign-in on as an error', async () => {
  routes['POST /auth/v1/token'] = { status: 400, body: { code: 'invalid_credentials', msg: 'Invalid login credentials' } };
  await expect(backend.signIn('a@example.test', 'contoh123')).rejects.toThrow('Invalid login credentials');
});

it('loads a business and signs product photos', async () => {
  const count = { 'content-range': '0-0/1' };
  routes = {
    'GET /rest/v1/businesses': { body: { id: 'b1', name: 'Toko' } },
    'GET /rest/v1/business_settings': { body: { tax_percent: '11', max_discount_percent: '0', opening_cash: '5000' } },
    'GET /rest/v1/catalog_items': { body: [{ id: 'i1', code: 'A', name: 'Teh', item_type: 'product', price: '7500.00', unit_cost: '5000', tracks_stock: true, stock_qty: '3', minimum_stock: '1', is_active: true, image_path: 'b1/i1/x.png' }] },
    'GET /rest/v1/sales': { headers: count, body: [{ id: 's1', sale_number: 'TRX-1', created_at: '2026-12-24T01:00:00Z', payment_method: 'cash', total: '7500', status: 'completed', sale_items: [] }] },
    'GET /rest/v1/expenses': { headers: count, body: [{ id: 'e1', spent_at: '2026-12-24T05:00:00Z', category: 'Umum', description: 'x', amount: '10', payment_method: 'non_cash' }] },
    'POST /storage/v1/object/sign/catalog-item-images': { body: [{ path: 'b1/i1/x.png', signedURL: '/object/sign/x?token=t', error: null }] }
  };
  const { business, data } = await backend.loadBusiness('b1');
  expect(business.name).toBe('Toko');
  expect(data.settings).toMatchObject({ tax: 11, maxDiscount: 0, opening: 5000 });
  expect(data.items[0]).toMatchObject({ type: 'Barang', price: 7500, stock: 3 });
  expect(data.items[0].imageUrl).toContain('/object/sign/x?token=t');
  expect(data.sales[0]).toMatchObject({ id: 'TRX-1', method: 'Tunai', status: 'Selesai' });
  expect(data.expenses[0].method).toBe('Non-tunai');
});

it('sends checkout in the shape the database function expects', async () => {
  routes['POST /rest/v1/rpc/checkout_sale'] = { body: { sale_id: 's1' } };
  await backend.checkout('b1', [{ id: 'i1', qty: 2 }], 500, 'QRIS', 0);
  expect(requests[0].body).toEqual({ p_business_id: 'b1', p_lines: [{ item_id: 'i1', quantity: 2 }], p_discount: 500, p_payment_method: 'qris', p_amount_received: 0 });
});

it('keeps the item and returns a warning when only the photo upload fails', async () => {
  routes['POST /rest/v1/catalog_items'] = { status: 201, body: { id: 'i9' } };
  routes['POST /storage/v1/object/catalog-item-images/b1/i9/photo.png'] = { status: 500, body: { message: 'penuh' } };
  const file = new File(['x'], 'a.png', { type: 'image/png' });
  const warning = await backend.saveItem('b1', { code: 'A', name: 'Teh', type: 'Barang', category: 'Umum', unit: 'pcs', price: 1, cost: 0, track: false, stock: 0, min: 0, active: true }, undefined, { file });
  expect(warning).toMatch(/^Item tersimpan, tetapi gambar gagal diunggah/);
});

it('raises the database error code for admin actions', async () => {
  routes['POST /rest/v1/rpc/set_business_member_role'] = { status: 400, body: { code: '23514', message: 'last admin' } };
  await expect(backend.setMemberRole('b1', 'u1', 'cashier')).rejects.toMatchObject({ code: '23514' });
});

it('sends the business code with a signup', async () => {
  routes['POST /auth/v1/signup'] = { body: { id: 'u1', email: 'a@example.test' } };
  await backend.signUp('Ani', 'a@example.test', 'contoh123', '4F7A2C9E');
  expect(requests[0].body.data).toEqual({ full_name: 'Ani', business_code: '4F7A2C9E' });
});

it.each([
  [{ status: 'pending', business_id: null }, 'needs-code'],
  [{ status: 'pending', business_id: 'b1' }, 'pending'],
  [{ status: 'rejected', business_id: null }, 'rejected'],
  [null, 'none']
])('reads registration %j as %s', async (row, expected) => {
  routes['GET /rest/v1/registration_requests'] = { body: row ? [row] : [] };
  expect(await backend.registrationStatus('u1')).toBe(expected);
});

it('still reads the status before the business_id column exists', async () => {
  let calls = 0;
  routes['GET /rest/v1/registration_requests'] = {
    get status() { calls += 1; return calls === 1 ? 400 : 200; },
    get body() { return calls === 0 ? { code: '42703', message: 'column does not exist' } : [{ status: 'pending' }]; }
  };
  expect(await backend.registrationStatus('u1')).toBe('pending');
  expect(requests).toHaveLength(2);
});
