// In-memory stand-in for Supabase, used only by `npm run dev:mock`. Reloading the page resets it.
// Sign in with admin@example.test, kasir@example.test, kurir@example.test, or baru@example.test and any password.
// The sample courier moves towards the destination until you sign in as the courier and share a real position.
// New signups use business code 4F7A2C9E.
// The opening balance of the sample business is empty; ?books starts with one from the beginning of last month.
// ?old hides deliveries, like a database without their migration.
// Open #/lokasi/contoh to see the page of a customer, or make a link on the deliveries page and open it in the same tab.
// Add ?fail=<method> to the address to make one backend method fail.
import { averageCost, openingCapital, openingDay, outstanding, stockValue } from '../src/lib/books.js';
import { fromRecord, isFinished } from '../src/lib/delivery.js';
import { formatDate, keyDate, monthStart, today } from '../src/lib/format.js';
import { runReport } from './report.js';

const pause = value => new Promise(resolve => setTimeout(() => resolve(value), 150));
const ago = (days, hour = 11) => { const date = new Date(Date.now() - days * 86400000); date.setHours(hour, 30, 0, 0); return date.toISOString(); };
const id = () => crypto.randomUUID();

const USERS = {
  'admin@example.test': { id: 'u-admin', email: 'admin@example.test', user_metadata: { full_name: 'Admin Contoh' } },
  'kasir@example.test': { id: 'u-kasir', email: 'kasir@example.test', user_metadata: { full_name: 'Kasir Contoh' } },
  'kurir@example.test': { id: 'u-kurir', email: 'kurir@example.test', user_metadata: { full_name: 'Kurir Contoh' } },
  'baru@example.test': { id: 'u-baru', email: 'baru@example.test', user_metadata: { full_name: 'Pendaftar Contoh' } }
};
const item = (n, name, type, category, unit, price, cost, stock, min) => ({ id: `p${n}`, code: `${type === 'Jasa' ? 'JSA' : 'BRG'}-${String(n).padStart(3, '0')}`, name, type, category, unit, price, cost, track: stock != null, stock: stock ?? 0, min: min ?? 0, active: true, imagePath: '', imageUrl: '' });
const items = [
  item(1, 'Beras premium 5 kg', 'Barang', 'Sembako', 'karung', 78000, 69000, 16, 4),
  item(2, 'Minyak goreng 1 L', 'Barang', 'Sembako', 'botol', 19500, 17200, 3, 6),
  item(3, 'Sabun mandi batang', 'Barang', 'Kebersihan', 'pcs', 4500, 3300, 42, 10),
  item(4, 'Gula pasir', 'Barang', 'Sembako', 'kg', 17500, 15800, 0, 5),
  item(5, 'Kopi susu botol 250 ml', 'Barang', 'Minuman', 'botol', 12000, 7500, 24, 6),
  item(6, 'Air mineral galon isi ulang dan antar ke rumah', 'Jasa', 'Layanan', 'galon', 8000, 3000),
  item(7, 'Setrika', 'Jasa', 'Layanan', 'jam', 25000, 0),
  item(8, 'Teh celup isi 25', 'Barang', 'Minuman', 'kotak', 7500, 5900, 18, 5)
];
const settings = { name: 'Toko Contoh', tax: 0, taxKind: 'none', opening: 250000, qrisImagePath: '', qrisImageUrl: '', receiptLogoPath: '', receiptLogoUrl: '', receiptTagline: '', receiptAddress: 'Jl. Contoh No. 1', receiptPhone: '', receiptFooter: 'Terima kasih telah berbelanja!', receiptShowCashier: true, receiptShowDate: true, deliveries: !new URLSearchParams(window.location.search).has('old'), shopPlace: null, customerLinks: !new URLSearchParams(window.location.search).has('old'), deliveryFee: '' };
let sales = [];
let serial = 0;
const sell = (lines, method, discount, received, date, userId, fee = 0) => {
  const rows = lines.map(({ id: itemId, qty }) => { const { name, type, unit, price, cost, track } = items.find(entry => entry.id === itemId); return { id: itemId, name, type, unit, qty, price, cost, line: price * qty, track }; });
  if (fee) rows.push({ id: id(), name: 'Ongkos kirim', type: 'Jasa', unit: 'kali', qty: 1, price: fee, cost: 0, line: fee, track: false, deliveryFee: true });
  const subtotal = rows.reduce((sum, row) => sum + row.line, 0);
  const tax = Math.round((subtotal - discount) * settings.tax / 100);
  const total = subtotal - discount + tax;
  const sale = { id: `TRX-CONTOH-${String(++serial).padStart(3, '0')}`, dbId: id(), date, cashierName: userId === 'u-kasir' ? 'Kasir Contoh' : 'Admin Contoh', createdBy: userId, method, subtotal, discount, tax, total, received: received ?? total, change: received ? received - total : 0, status: 'Selesai', reason: '', returnedOn: '', cancelledAt: null, taxKind: settings.taxKind, items: rows };
  sales = [sale, ...sales];
  return sale;
};
for (let day = 40; day >= 0; day -= 1) {
  sell([{ id: 'p1', qty: 1 + day % 3 }, { id: 'p5', qty: 2 }], 'Tunai', 0, 300000, ago(day, 8), 'u-admin');
  if (day % 2 === 0) sell([{ id: 'p7', qty: 1.5 }], 'QRIS', 0, null, ago(day, 9), 'u-kasir');
}
sales[1] = { ...sales[1], status: 'Dibatalkan', reason: 'Salah input jumlah', cancelledAt: ago(0, 8) };
let deliveries = [];
const deliver = (sale, record, values = {}) => {
  const delivery = { ...fromRecord({ ...record, id: id(), delivery_number: `DO-CONTOH-${String(deliveries.length + 1).padStart(3, '0')}`, version: 1, status: 'waiting', status_at: sale.date, sale_number: sale.id, created_at: sale.date, created_by: sale.createdBy, creator_name: sale.cashierName, items: sale.items.filter(line => !line.deliveryFee).map(line => ({ name: line.name, quantity: line.qty, unit: line.unit })) }), saleId: sale.dbId, ...values };
  deliveries = [...deliveries, delivery];
  return delivery;
};
const customer = (n, address, values) => ({ recipient_name: `Pelanggan Contoh ${n}`, recipient_phone: `08000000000${n}`, address, ...values });
const minutesAgo = minutes => new Date(Date.now() - minutes * 60000).toISOString();
deliver(sell([{ id: 'p1', qty: 2 }, { id: 'p2', qty: 1 }], 'Tunai', 0, 200000, minutesAgo(95), 'u-kasir', 10000), customer(1, 'Jl. Contoh Raya No. 12, RT 03/05', { latitude: -6.2, longitude: 106.816666, landmark: 'Pagar hijau, sebelah warung' }));
deliver(sell([{ id: 'p6', qty: 3 }], 'QRIS', 0, null, minutesAgo(70), 'u-admin'), customer(2, 'Jl. Contoh Gang 4 No. 8', { note: 'Telepon dulu sebelum sampai' }), { status: 'on_the_way', statusAt: minutesAgo(20), courierId: 'u-kasir', courierName: 'Kasir Contoh' });
deliver(sell([], 'Tunai', 0, 20000, minutesAgo(180), 'u-admin', 15000), customer(3, 'Jl. Contoh Timur No. 3', { contents: '1 dus dokumen', map_url: 'https://maps.app.goo.gl/contoh' }), { status: 'failed', statusAt: minutesAgo(40), courierId: 'u-admin', courierName: 'Admin Contoh', reason: 'Penerima tidak ada' });
deliver(sell([{ id: 'p5', qty: 6 }], 'Tunai', 0, 100000, minutesAgo(300), 'u-kasir', 8000), customer(4, 'Jl. Contoh Selatan No. 1'), { status: 'delivered', statusAt: minutesAgo(240), courierId: 'u-kasir', courierName: 'Kasir Contoh', receivedBy: 'Satpam' });
deliver(sell([{ id: 'p8', qty: 4 }], 'QRIS', 0, null, minutesAgo(50), 'u-kasir', 12000), customer(5, 'Jl. Contoh Barat No. 21', { latitude: -6.1754, longitude: 106.8272 }), { status: 'on_the_way', statusAt: minutesAgo(12), courierId: 'u-kurir', courierName: 'Kurir Contoh' });
deliver(sell([{ id: 'p3', qty: 10 }], 'QRIS', 0, null, minutesAgo(30), 'u-admin', 9000), customer(6, 'Jl. Contoh Utara No. 7', { latitude: -6.1689, longitude: 106.8306 }), { courierId: 'u-kurir', courierName: 'Kurir Contoh' });
const opened = Date.now();
const along = (from, to) => from + (to - from) * Math.min(1, 0.2 + (Date.now() - opened) / 600000);
const positions = {
  'u-kasir': { lat: -6.2101, lng: 106.8301, accuracy: 18, at: Date.now() - 8 * 60000 },
  'u-kurir': { get lat() { return along(-6.2146, -6.1754); }, get lng() { return along(106.8451, 106.8272); }, accuracy: 12, get at() { return Date.now() - 4000; } }
};
const onTheWay = userId => deliveries.some(entry => entry.status === 'on_the_way' && entry.courierId === userId);
const withPosition = entry => ({ ...entry, position: (entry.status === 'on_the_way' && positions[entry.courierId]) || null });
const DAY = 86400000;
const addLink = (entry, token) => { entry.link = { token, expiresAt: new Date(Date.now() + DAY).toISOString(), usedAt: '', accuracy: null }; };
addLink(deliveries[2], 'contoh');
const linked = token => deliveries.find(entry => entry.link?.token === token && !entry.link.usedAt && Date.parse(entry.link.expiresAt) > Date.now());
let expenses = [{ id: id(), date: ago(0, 7), category: 'Operasional', description: 'Kantong plastik', amount: 25000, method: 'Tunai' }, { id: id(), date: ago(3), category: 'Listrik', description: 'Token listrik', amount: 100000, method: 'Non-tunai' }];
let pending = [{ user_id: 'u-baru', display_name: 'Pendaftar Contoh', email: 'baru@example.test', created_at: ago(1) }];
let members = [{ user_id: 'u-admin', display_name: 'Admin Contoh', email: 'admin@example.test', role: 'admin', joined_at: ago(90) }, { user_id: 'u-kasir', display_name: 'Kasir Contoh', email: 'kasir@example.test', role: 'cashier', joined_at: ago(60) }, { user_id: 'u-kurir', display_name: 'Kurir Contoh', email: 'kurir@example.test', role: 'courier', joined_at: ago(30) }];

const CODE = '4F7A2C9E';
const isCode = value => value.replace(/[^0-9a-z]/gi, '').toUpperCase() === CODE;
// Signups with an unknown code, waiting for the applicant to enter a valid one.
const unassigned = new Set();
const register = user => { pending = [...pending, { user_id: user.id, display_name: user.user_metadata.full_name, email: user.email, created_at: new Date().toISOString() }]; };

const query = new URLSearchParams(window.location.search);
const refuse = message => { throw new Error(message); };
// The database checks more than this; see supabase/tests/deliveries.test.js.
const changeDelivery = ({ id: deliveryId, version }, change) => {
  const row = deliveries.find(entry => entry.id === deliveryId);
  if (row.version !== version) refuse('Status sudah berubah. Muat ulang untuk melihat yang terbaru.');
  const { courierId } = row;
  Object.assign(row, change, { version: version + 1 });
  if (row.status !== 'on_the_way' || row.courierId !== courierId) row.liveUrl = '';
  if (!onTheWay(courierId)) delete positions[courierId];
  if (isFinished(row) || (row.status === 'on_the_way' && !row.link?.usedAt)) row.link = null;
};
const roleOf = userId => members.find(member => member.user_id === userId)?.role;
const visibleDeliveries = () => deliveries.filter(entry => {
  const role = roleOf(session.user.id);
  return role === 'admin' || entry.courierId === session.user.id || (role === 'cashier' && entry.createdBy === session.user.id);
}).map(withPosition);
const recordNumber = prefix => `${prefix}-CONTOH-${String(++serial).padStart(3, '0')}`;
// `movements` and `changes` are stock corrections and value changes, for the report only.
const books = { opening: null, purchases: [], entries: [], assets: [], movements: [], changes: [], locks: [] };
let codes = {};
const lockedThrough = () => books.locks.filter(lock => !lock.unlocked_at).map(lock => lock.through).sort().at(-1) || '';
const refuseLocked = date => { if (date <= lockedThrough()) throw Object.assign(new Error(`Periode ini sudah dikunci. Pilih tanggal setelah ${formatDate(lockedThrough(), { day: 'numeric', month: 'long', year: 'numeric' })}.`), { code: '22023' }); };
const moveStock = (row, delta, reason) => { if (books.opening && delta) books.movements.push({ itemId: row.id, delta, cost: row.cost, reason, date: new Date().toISOString() }); };
const changeValue = (row, amount) => { if (books.opening && amount) books.changes.push({ itemId: row.id, amount, date: new Date().toISOString() }); };
const report = (name, args) => runReport({ items, sales, expenses, books, codes, settings, users: Object.values(USERS), userId: session.user.id }, name, args);
const open = ({ cash, bank, receivable, payable, loan, tax, assets, itemCosts }, date = new Date().toISOString(), stocked = items) => {
  if (books.opening) refuse('Saldo awal neraca sudah pernah diisi.');
  itemCosts.forEach(({ id: itemId, cost }) => { items.find(entry => entry.id === itemId).cost = cost; });
  const value = { cash, bank, receivable, payable, loan, tax, inventory: stockValue(stocked), assets: assets.reduce((total, asset) => total + asset.cost, 0) };
  books.opening = { ...value, date, capital: openingCapital(value) };
  books.assets = assets.map(asset => ({ id: id(), ...asset, date: openingDay(books.opening) }));
};
const purchase = ({ itemId, quantity, total, method }) => {
  const row = items.find(entry => entry.id === itemId);
  const before = row.stock * row.cost;
  row.cost = averageCost(row, quantity, total);
  row.stock += quantity;
  changeValue(row, Math.round((row.stock * row.cost - before - total) * 100) / 100);
  books.purchases = [{ id: id(), number: recordNumber('PB'), date: new Date().toISOString(), itemId, name: row.name, unit: row.unit, quantity, total, method, cancelledAt: null, reason: '' }, ...books.purchases];
};
const cancelRow = (row, reason) => Object.assign(row, { cancelledAt: new Date().toISOString(), reason });
if (query.has('books')) {
  const start = `${keyDate(Date.parse(monthStart()) - 86400000).slice(0, 8)}01T00:00:00+07:00`;
  // What is on the shelf now plus what was sold since is what was there at the start.
  const sold = sales.filter(sale => sale.status === 'Selesai' && Date.parse(sale.date) > Date.parse(start)).flatMap(sale => sale.items);
  const stocked = items.map(row => ({ ...row, stock: row.stock + sold.filter(line => line.id === row.id).reduce((total, line) => total + line.qty, 0) }));
  open({ cash: 1000000, bank: 2000000, receivable: 150000, payable: 300000, loan: 0, tax: 0, assets: [{ name: 'Rak kayu', kind: 'group_1', cost: 480000, months: 48 }], itemCosts: [] }, new Date(start).toISOString(), stocked);
}
let session = null;
let listener = () => {};
const enter = user => { session = user ? { user } : null; listener(session); return session; };
const clone = value => structuredClone(value);

const methods = {
  getSession: () => session,
  signIn: email => {
    if (!USERS[email]) throw new Error('Invalid login credentials');
    return enter(USERS[email]);
  },
  signUp: (name, email, _password, code) => {
    if (USERS[email]) throw new Error('User already registered');
    const user = { id: id(), email, user_metadata: { full_name: name } };
    USERS[email] = user;
    if (isCode(code)) register(user); else unassigned.add(user.id);
    return enter(user);
  },
  signOut: () => { enter(null); },
  registrationStatus: userId => (unassigned.has(userId) ? 'needs-code' : pending.some(entry => entry.user_id === userId) ? 'pending' : 'rejected'),
  submitRegistrationCode: code => {
    if (!isCode(code)) throw Object.assign(new Error('unknown code'), { code: '22023' });
    unassigned.delete(session.user.id);
    register(session.user);
  },
  getRegistrationCode: () => CODE,
  listBusinesses: userId => members.filter(member => member.user_id === userId).map(member => ({ id: 'b1', name: settings.name, role: member.role })),
  createBusiness: () => id(),
  loadBusiness: (businessId, role) => clone(role === 'courier' ? {
    business: { id: businessId, name: settings.name }, data: { settings: { name: settings.name, deliveries: true }, items: [], sales: [], expenses: [] }
  } : {
    business: { id: businessId, name: settings.name },
    data: {
      settings, expenses, sales: session.user.id === 'u-admin' ? sales : sales.filter(sale => sale.createdBy === session.user.id),
      items: query.has('empty') ? [] : items, ...(query.has('empty') && { sales: [], expenses: [] })
    }
  }),
  saveItem: (_businessId, next, previous, photo = {}) => {
    const { source, reason, ...values } = next;
    const imageUrl = photo.file ? URL.createObjectURL(photo.file) : photo.remove ? '' : previous?.imageUrl || '';
    const row = { ...values, id: previous?.id || id(), imageUrl, imagePath: imageUrl && 'contoh' };
    if (previous) {
      changeValue(row, previous.stock * (row.cost - previous.cost));
      moveStock(row, row.stock - previous.stock, reason || 'miscount');
      items[items.findIndex(entry => entry.id === previous.id)] = row;
    } else {
      items.push(row);
      if (source === 'owner_capital') moveStock(row, row.stock, source);
    }
    if (!previous && row.stock > 0 && source !== 'owner_capital') {
      const quantity = row.stock;
      row.stock = 0;
      purchase({ itemId: row.id, quantity, total: Math.round(quantity * row.cost), method: source });
    }
    return '';
  },
  setItemActive: (_businessId, itemId, active) => { items.find(entry => entry.id === itemId).active = active; },
  deleteItem: (_businessId, itemId) => {
    if (books.opening && items.find(entry => entry.id === itemId).stock > 0) refuse('Stok masih ada. Sesuaikan stok menjadi 0 dulu, lalu hapus barang.');
    items.splice(items.findIndex(entry => entry.id === itemId), 1);
  },
  checkout: (_businessId, lines, discount, method, received, delivery) => {
    lines.forEach(line => { const row = items.find(entry => entry.id === line.id); if (row.track) row.stock -= line.qty; });
    const sale = sell(lines, method, discount, method === 'Tunai' ? received : null, new Date().toISOString(), session.user.id, delivery?.fee);
    const created = delivery && deliver(sale, delivery.record);
    return { delivery_number: created?.number, sale_id: sale.dbId, sale_number: sale.id, subtotal: sale.subtotal, discount, tax: sale.tax, total: sale.total, amount_received: sale.received, change_due: sale.change };
  },
  cancelSale: (saleId, reason) => {
    const sale = sales.find(entry => entry.dbId === saleId);
    const delivery = deliveries.find(entry => entry.saleId === saleId && !isFinished(entry));
    if (delivery?.status === 'on_the_way') refuse('Pesanan sedang diantar. Tandai gagal dulu, lalu batalkan.');
    if (delivery) changeDelivery(delivery, { status: 'cancelled', statusAt: new Date().toISOString(), reason: `Transaksi dibatalkan: ${reason}` });
    sale.items.forEach(line => { const row = items.find(entry => entry.id === line.id); if (row?.track) row.stock += line.qty; });
    const locked = books.opening && sale.date > books.opening.date && keyDate(sale.date) <= lockedThrough();
    Object.assign(sale, { status: 'Dibatalkan', reason, cancelledAt: new Date().toISOString(), returnedOn: locked ? today() : '' });
  },
  // The link only opens in this browser, until the page is reloaded.
  shareReceipt: (_businessId, _sale, file) => ({ url: URL.createObjectURL(file), expiresAt: new Date(Date.now() + 30 * DAY).toISOString() }),
  listDeliveries: (_businessId, range) => {
    const own = visibleDeliveries();
    if (query.has('empty')) return [];
    return clone(range
      ? own.filter(entry => isFinished(entry) && keyDate(entry.statusAt) >= range.from && keyDate(entry.statusAt) <= range.to).sort((a, b) => b.statusAt.localeCompare(a.statusAt))
      : own.filter(entry => !isFinished(entry)).sort((a, b) => a.createdAt.localeCompare(b.createdAt)));
  },
  checkDeliveries: () => new Map((query.has('empty') ? [] : visibleDeliveries()).filter(entry => !isFinished(entry)).map(entry => [entry.id, clone({ version: entry.version, liveUrl: entry.liveUrl, position: entry.position })])),
  reportPosition: (_businessId, point) => {
    if (!onTheWay(session.user.id)) return false;
    positions[session.user.id] = { ...point, at: Date.now() };
    return true;
  },
  stopSharingPosition: () => { delete positions[session.user.id]; },
  setLiveLocation: (deliveryId, url) => { deliveries.find(entry => entry.id === deliveryId).liveUrl = url; },
  listDeliveryPeople: () => [...members].sort((a, b) => (b.role === 'courier') - (a.role === 'courier')).map(member => ({ id: member.user_id, name: member.display_name, role: member.role })),
  updateDelivery: (delivery, record) => {
    const { recipient, phone, address, landmark, note, contents, place } = fromRecord(record);
    changeDelivery(delivery, { recipient, phone, address, landmark, note, contents, place });
  },
  assignDelivery: (delivery, userId) => { changeDelivery(delivery, { courierId: userId, courierName: members.find(member => member.user_id === userId).display_name }); },
  setDeliveryStatus: (delivery, status, { reason = '', receivedBy = '' } = {}) => { changeDelivery(delivery, { status, reason, receivedBy, statusAt: new Date().toISOString() }); },
  getSaleDelivery: saleId => {
    const row = deliveries.find(entry => entry.saleId === saleId && entry.status !== 'cancelled');
    return row ? { number: row.number, status: row.status, canOpen: !isFinished(row) && visibleDeliveries().some(entry => entry.id === row.id) } : null;
  },
  createDelivery: (saleId, record) => {
    if (deliveries.some(entry => entry.saleId === saleId && entry.status !== 'cancelled')) refuse('Transaksi ini sudah punya pengiriman.');
    const now = new Date().toISOString();
    return deliver(sales.find(entry => entry.dbId === saleId), record, { createdAt: now, statusAt: now, createdBy: session.user.id, creatorName: session.user.user_metadata.full_name }).number;
  },
  eraseRecipient: delivery => { changeDelivery(delivery, { recipient: '', phone: '', address: '', landmark: '', note: '', place: null, receivedBy: '', erasedAt: new Date().toISOString() }); },
  createLocationLink: ({ id: deliveryId }) => {
    const token = (id() + id()).replaceAll('-', '');
    addLink(deliveries.find(entry => entry.id === deliveryId), token);
    return token;
  },
  readLocationLink: token => { const row = linked(token); return row ? { businessName: settings.name, number: row.number } : null; },
  submitCustomerLocation: (token, { lat, lng, accuracy }) => {
    const row = linked(token);
    if (!row) return false;
    changeDelivery(row, { place: { lat, lng } });
    Object.assign(row.link, { usedAt: new Date().toISOString(), accuracy });
    return true;
  },
  addExpense: (_businessId, _userId, expense) => { refuseLocked(expense.date); expenses = [{ ...expense, id: id(), date: `${expense.date}T12:00:00+07:00` }, ...expenses]; },
  saveSettings: (_businessId, { qrisImageFile, removeQrisImage, receiptLogoFile, removeReceiptLogo, ...next }) => {
    Object.assign(settings, next);
    if (qrisImageFile || removeQrisImage) { settings.qrisImageUrl = qrisImageFile ? URL.createObjectURL(qrisImageFile) : ''; settings.qrisImagePath = settings.qrisImageUrl && 'contoh'; }
    if (receiptLogoFile || removeReceiptLogo) { settings.receiptLogoUrl = receiptLogoFile ? URL.createObjectURL(receiptLogoFile) : ''; settings.receiptLogoPath = settings.receiptLogoUrl && 'contoh'; }
  },
  loadBooks: () => clone(books),
  loadLedger: () => clone({ opening: books.opening, lockedThrough: lockedThrough() }),
  getReport: (_businessId, from, to, rows = true) => report('get_financial_report', { p_from: from, p_to: to, p_rows: rows }),
  getCash: (_businessId, from, to) => report('get_cash_summary', { p_from: from, p_to: to }),
  lockPeriod: (_businessId, through) => report('lock_period', { p_through: through }),
  unlockPeriod: (_businessId, reason) => report('unlock_period', { p_reason: reason }),
  listAccounts: () => report('list_financial_accounts', {}),
  saveAccountCodes: async (_businessId, next) => { await report('set_account_codes', { p_codes: JSON.stringify(next) }); codes = next; },
  saveOpening: (_businessId, value) => { open(value); },
  updateOpening: (_businessId, value) => { if (lockedThrough()) refuse('Saldo awal tidak bisa diperbaiki karena ada periode yang terkunci. Buka kuncinya dulu di Laporan.'); const next = { ...books.opening, ...value }; books.opening = { ...next, capital: openingCapital(next) }; },
  recordPurchase: (_businessId, value) => { purchase(value); },
  cancelPurchase: (purchaseId, reason) => {
    const row = books.purchases.find(entry => entry.id === purchaseId);
    const stocked = items.find(entry => entry.id === row.itemId);
    if (books.opening && row.date <= books.opening.date) refuse('Pembelian ini sudah termasuk dalam saldo awal neraca, jadi tidak bisa dibatalkan.');
    if (!stocked || stocked.stock < row.quantity) refuse('Stok tersisa kurang dari jumlah yang dibeli, jadi pembelian tidak bisa dibatalkan.');
    stocked.stock -= row.quantity;
    cancelRow(row, reason);
  },
  recordEntry: (_businessId, value) => {
    refuseLocked(value.date);
    const limit = { pay_payable: 'payable', loan_repay: 'loan', receive_receivable: 'receivable' }[value.kind];
    if (limit && value.amount > outstanding(books)[limit]) refuse('Nominal melebihi sisa yang belum lunas.');
    books.entries = [{ ...value, id: id(), number: recordNumber('DN'), createdAt: new Date().toISOString(), cancelledAt: null, reason: '' }, ...books.entries];
  },
  cancelEntry: (entryId, reason) => { const row = books.entries.find(entry => entry.id === entryId); cancelRow(row, reason); row.reversedOn = row.date <= lockedThrough() ? today() : null; },
  listPending: () => clone(pending),
  listMembers: () => clone(members),
  approveUser: (_businessId, userId, role) => { const person = pending.find(entry => entry.user_id === userId); pending = pending.filter(entry => entry !== person); members = [...members, { ...person, role, joined_at: new Date().toISOString() }]; },
  rejectUser: userId => { pending = pending.filter(entry => entry.user_id !== userId); },
  setMemberRole: (_businessId, userId, role) => {
    if (onTheWay(userId) && role !== roleOf(userId)) throw Object.assign(new Error('delivering'), { code: '55006' });
    if (role !== 'admin' && members.filter(member => member.role === 'admin' && member.user_id !== userId).length === 0) throw Object.assign(new Error('last admin'), { code: '23514' });
    members = members.map(member => (member.user_id === userId ? { ...member, role } : member));
  }
};

export const backend = {
  onAuthChange: callback => { listener = callback; return () => { listener = () => {}; }; },
  ...Object.fromEntries(Object.entries(methods).map(([name, run]) => [name, async (...args) => {
    await pause();
    if (query.get('fail') === name) throw new Error('Koneksi contoh terputus.');
    return run(...args);
  }]))
};
