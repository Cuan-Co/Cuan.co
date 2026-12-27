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
    'GET /rest/v1/business_settings': { body: { tax_percent: '11', opening_cash: '5000' } },
    'GET /rest/v1/catalog_items': { body: [{ id: 'i1', code: 'A', name: 'Teh', item_type: 'product', price: '7500.00', unit_cost: '5000', tracks_stock: true, stock_qty: '3', minimum_stock: '1', is_active: true, image_path: 'b1/i1/x.png' }] },
    'GET /rest/v1/sales': { headers: count, body: [{ id: 's1', sale_number: 'TRX-1', created_at: '2026-12-24T01:00:00Z', payment_method: 'cash', total: '7500', status: 'completed', sale_items: [] }] },
    'GET /rest/v1/expenses': { headers: count, body: [{ id: 'e1', spent_at: '2026-12-24T05:00:00Z', category: 'Umum', description: 'x', amount: '10', payment_method: 'non_cash' }] },
    'POST /storage/v1/object/sign/catalog-item-images': { body: [{ path: 'b1/i1/x.png', signedURL: '/object/sign/x?token=t', error: null }] }
  };
  const { business, data } = await backend.loadBusiness('b1');
  expect(business.name).toBe('Toko');
  expect(data.settings).toMatchObject({ tax: 11, opening: 5000, deliveries: false, shopPlace: null, customerLinks: false, deliveryFee: '' });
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

it('sends an order that is delivered to its own function, and reads deliveries back', async () => {
  routes = {
    'POST /rest/v1/rpc/checkout_delivery_sale': { body: { sale_id: 's1' } },
    'POST /rest/v1/rpc/list_deliveries': { body: [{ id: 'd1', delivery_number: 'DO-1', version: 3, status: 'waiting', recipient_name: 'Budi', recipient_phone: '08123456789', address: 'Jl. A', latitude: -6.2, longitude: 106.8, items: [{ name: 'Teh', quantity: 2, unit: 'pcs' }] }] },
    'POST /rest/v1/rpc/set_delivery_status': { body: null }
  };
  await backend.checkout('b1', [], 0, 'Tunai', 15000, { fee: 15000, record: { address: 'Jl. A' } });
  expect(requests[0].body).toEqual({ p_business_id: 'b1', p_lines: [], p_discount: 0, p_payment_method: 'cash', p_amount_received: 15000, p_delivery_fee: 15000, p_delivery: { address: 'Jl. A' } });
  const [delivery] = await backend.listDeliveries('b1');
  expect(requests[1].body).toEqual({ p_business_id: 'b1', p_from: null, p_to: null });
  expect(delivery).toMatchObject({ number: 'DO-1', place: { lat: -6.2, lng: 106.8 }, items: [{ name: 'Teh', qty: 2 }] });
  await backend.setDeliveryStatus(delivery, 'delivered', { receivedBy: 'Budi' });
  expect(requests[2].body).toMatchObject({ p_delivery_id: 'd1', p_version: 3, p_status: 'delivered', p_received_by: 'Budi', p_latitude: null });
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

const tea = { code: 'A', name: 'Teh', type: 'Barang', category: 'Umum', unit: 'pcs', price: 9000, cost: 5000, track: true, stock: 3, min: 0, active: true };

it('records the first stock of a new item as a purchase', async () => {
  routes = { 'POST /rest/v1/catalog_items': { status: 201, body: { id: 'i9' } }, 'POST /rest/v1/rpc/record_stock_purchase': { body: {} } };
  await backend.saveItem('b1', { ...tea, source: 'payable' }, undefined, {});
  expect(requests[1].body).toEqual({ p_business_id: 'b1', p_item_id: 'i9', p_quantity: 3, p_total_cost: 15000, p_payment_method: 'payable' });
});

it('removes a new item when its first stock cannot be recorded', async () => {
  routes = {
    'POST /rest/v1/catalog_items': { status: 201, body: { id: 'i9' } },
    'POST /rest/v1/rpc/adjust_stock': { status: 400, body: { code: '22023', message: 'gagal' } },
    'DELETE /rest/v1/catalog_items': { body: [] }
  };
  await expect(backend.saveItem('b1', { ...tea, source: 'owner_capital' }, undefined, {})).rejects.toMatchObject({ message: 'gagal' });
  expect(requests.at(-1).method).toBe('DELETE');
});

it('leaves the average cost alone unless it was edited, and sends the reason for a stock change', async () => {
  routes = { 'PATCH /rest/v1/catalog_items': { body: [] }, 'POST /rest/v1/rpc/adjust_stock': { body: {} } };
  const item = { ...tea, id: 'i1', cost: 3333.33 };
  await backend.saveItem('b1', { ...item, stock: 1, reason: 'damaged' }, item, {});
  expect(requests[0].body).not.toHaveProperty('unit_cost');
  expect(requests[1].body).toMatchObject({ p_new_quantity: 1, p_reason: 'damaged' });
  await backend.saveItem('b1', { ...item, cost: 4000 }, item, {});
  expect(requests[2].body.unit_cost).toBe(4000);
});

it('loads the books, with no opening before the balance sheet starts', async () => {
  const count = { 'content-range': '0-0/1' };
  routes = {
    'GET /rest/v1/financial_openings': { body: [] },
    'GET /rest/v1/stock_purchases': { headers: count, body: [{ id: 'p1', purchase_number: 'PB-1', created_at: '2027-01-02T01:00:00+00:00', quantity: '2.000', total_cost: '900', payment_method: 'cash' }] },
    'GET /rest/v1/financial_entries': { headers: count, body: [] }
  };
  const books = await backend.loadBooks('b1');
  expect(books.opening).toBeNull();
  expect(books.purchases[0]).toMatchObject({ number: 'PB-1', date: '2027-01-02T01:00:00.000Z', quantity: 2, total: 900 });
});

it('sends an asset purchase in the shape the database function expects', async () => {
  routes['POST /rest/v1/rpc/record_financial_entry'] = { body: {} };
  await backend.recordEntry('b1', { kind: 'buy_asset', date: '2027-01-02', amount: 500, account: 'cash', description: 'Rak', purpose: 'stock', assetKind: 'group_1', months: 48 });
  expect(requests[0].body).toEqual({
    p_business_id: 'b1', p_kind: 'buy_asset', p_entry_date: '2027-01-02', p_amount: 500, p_account: 'cash',
    p_description: 'Rak', p_purpose: null, p_asset: { kind: 'group_1', months: 48 }
  });
});

it('reads the opening and the last lock, and asks for a report without rows', async () => {
  routes = {
    'GET /rest/v1/financial_openings': { body: [{ activated_at: '2026-11-01T00:00:00+07:00', cash: '5' }] },
    'GET /rest/v1/period_locks': { body: [{ through: '2026-11-30' }] },
    'POST /rest/v1/rpc/get_financial_report': { body: { net_profit: 1 } }
  };
  expect(await backend.loadLedger('b1')).toMatchObject({ opening: { date: '2026-10-31T17:00:00.000Z', cash: 5 }, lockedThrough: '2026-11-30' });
  await backend.getReport('b1', '2026-11-01', '2026-11-30', false);
  expect(requests.at(-1).body).toEqual({ p_business_id: 'b1', p_from: '2026-11-01', p_to: '2026-11-30', p_rows: false });
});

it('opens the app for a courier without asking for prices, sales, or settings', async () => {
  routes['GET /rest/v1/businesses'] = { body: { id: 'b1', name: 'Toko' } };
  expect(await backend.loadBusiness('b1', 'courier')).toEqual({
    business: { id: 'b1', name: 'Toko' }, data: { settings: { name: 'Toko', deliveries: true }, items: [], sales: [], expenses: [] }
  });
  expect(requests.map(request => request.path)).toEqual(['/rest/v1/businesses']);
});

it('sends a position and reads what changed, and copes with a database that has no positions yet', async () => {
  routes = {
    'POST /rest/v1/rpc/report_courier_position': { body: true },
    'POST /rest/v1/rpc/check_deliveries': { body: [{ id: 'd1', version: 4, live_location_url: null, position: { latitude: -6.2, longitude: 106.8, accuracy: 9, age: 3 } }] }
  };
  expect(await backend.reportPosition('b1', { lat: -6.2, lng: 106.8, accuracy: 9 })).toBe(true);
  expect(requests[0].body).toEqual({ p_business_id: 'b1', p_latitude: -6.2, p_longitude: 106.8, p_accuracy: 9 });
  expect((await backend.checkDeliveries('b1')).get('d1')).toMatchObject({ version: 4, liveUrl: '', position: { lat: -6.2, lng: 106.8, accuracy: 9 } });
  routes['POST /rest/v1/rpc/check_deliveries'] = { status: 404, body: { code: 'PGRST202', message: 'not found' } };
  expect(await backend.checkDeliveries('b1')).toBeNull();
});

it('names the role only when approving a courier, so a cashier can be approved on the old database', async () => {
  routes['POST /rest/v1/rpc/approve_registration'] = { body: 'u1' };
  await backend.approveUser('b1', 'u1', 'cashier');
  await backend.approveUser('b1', 'u1', 'courier');
  expect(requests.map(request => request.body)).toEqual([{ p_business_id: 'b1', p_user_id: 'u1' }, { p_business_id: 'b1', p_user_id: 'u1', p_role: 'courier' }]);
});

it('AT-18: opens the register on a database without the default fee, and does not send the fee there', async () => {
  const count = { 'content-range': '*/0' };
  let calls = 0;
  routes = {
    'GET /rest/v1/businesses': { body: { id: 'b1', name: 'Toko' } },
    'GET /rest/v1/business_settings': {
      get status() { calls += 1; return calls === 1 ? 400 : 200; },
      get body() { return calls === 0 ? { code: '42703', message: 'column business_settings.default_delivery_fee does not exist' } : { tax_percent: '0', shop_latitude: '-6.2', shop_longitude: '106.8' }; }
    },
    'GET /rest/v1/catalog_items': { body: [] }, 'GET /rest/v1/sales': { headers: count, body: [] }, 'GET /rest/v1/expenses': { headers: count, body: [] },
    'PATCH /rest/v1/businesses': { body: [] }, 'PATCH /rest/v1/business_settings': { body: [] }
  };
  const { data: { settings } } = await backend.loadBusiness('b1');
  expect(settings).toMatchObject({ deliveries: true, shopPlace: { lat: -6.2, lng: 106.8 }, customerLinks: false, deliveryFee: '' });
  const saved = async values => { await backend.saveSettings('b1', { ...settings, ...values }); return requests.at(-1).body; };
  expect(await saved()).not.toHaveProperty('default_delivery_fee');
  expect(await saved({ customerLinks: true, deliveryFee: '' })).toHaveProperty('default_delivery_fee', null);
  expect(await saved({ customerLinks: true, deliveryFee: 0 })).toHaveProperty('default_delivery_fee', 0);
});

it('makes a customer link, reads it, and sends the point', async () => {
  routes = {
    'POST /rest/v1/rpc/create_location_link': { body: 'abc' },
    'POST /rest/v1/rpc/read_location_link': { body: { business_name: 'Toko', delivery_number: 'DO-1' } },
    'POST /rest/v1/rpc/submit_customer_location': { body: true }
  };
  expect(await backend.createLocationLink({ id: 'd1', version: 2 })).toBe('abc');
  expect(await backend.readLocationLink('abc')).toEqual({ businessName: 'Toko', number: 'DO-1' });
  expect(await backend.submitCustomerLocation('abc', { lat: -6.2, lng: 106.8, accuracy: 9 })).toBe(true);
  expect(requests.map(request => request.body)).toEqual([{ p_delivery_id: 'd1', p_version: 2 }, { p_token: 'abc' }, { p_token: 'abc', p_latitude: -6.2, p_longitude: 106.8, p_accuracy: 9 }]);
  routes['POST /rest/v1/rpc/read_location_link'] = { body: null };
  expect(await backend.readLocationLink('abc')).toBeNull();
});

it('looks up and makes the delivery of a paid sale', async () => {
  routes = {
    'POST /rest/v1/rpc/get_sale_delivery': { body: null },
    'POST /rest/v1/rpc/create_delivery_order': { body: 'DO-2' },
    'POST /rest/v1/rpc/erase_delivery_recipient': { body: null }
  };
  expect(await backend.getSaleDelivery('s1')).toBeNull();
  expect(await backend.createDelivery('s1', { address: 'Jl. A' })).toBe('DO-2');
  expect(requests[1].body).toEqual({ p_sale_id: 's1', p_delivery: { address: 'Jl. A' } });
  await backend.eraseRecipient({ id: 'd1', version: 5 });
  expect(requests[2].body).toEqual({ p_delivery_id: 'd1', p_version: 5 });
  routes['POST /rest/v1/rpc/get_sale_delivery'] = { body: { delivery_number: 'DO-2', status: 'waiting', can_open: true } };
  expect(await backend.getSaleDelivery('s1')).toEqual({ number: 'DO-2', status: 'waiting', canOpen: true });
});
