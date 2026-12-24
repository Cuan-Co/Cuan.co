// In-memory stand-in for Supabase, used only by `npm run dev:mock`. Reloading the page resets it.
// Sign in with admin@example.test, kasir@example.test, or baru@example.test and any password.
// New signups use business code 4F7A2C9E.
// Add ?fail=<method> to the address to make one backend method fail.
const pause = value => new Promise(resolve => setTimeout(() => resolve(value), 150));
const ago = (days, hour = 11) => { const date = new Date(Date.now() - days * 86400000); date.setHours(hour, 30, 0, 0); return date.toISOString(); };
const id = () => crypto.randomUUID();

const USERS = {
  'admin@example.test': { id: 'u-admin', email: 'admin@example.test', user_metadata: { full_name: 'Admin Contoh' } },
  'kasir@example.test': { id: 'u-kasir', email: 'kasir@example.test', user_metadata: { full_name: 'Kasir Contoh' } },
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
const settings = { name: 'Toko Contoh', tax: 0, maxDiscount: 20, opening: 250000, qrisImagePath: '', qrisImageUrl: '', receiptLogoPath: '', receiptLogoUrl: '', receiptTagline: '', receiptAddress: 'Jl. Contoh No. 1', receiptPhone: '', receiptFooter: 'Terima kasih telah berbelanja!', receiptShowCashier: true, receiptShowDate: true };
let sales = [];
let serial = 0;
const sell = (lines, method, discount, received, date, userId) => {
  const rows = lines.map(({ id: itemId, qty }) => { const { name, type, unit, price, cost, track } = items.find(entry => entry.id === itemId); return { id: itemId, name, type, unit, qty, price, cost, line: price * qty, track }; });
  const subtotal = rows.reduce((sum, row) => sum + row.line, 0);
  const tax = Math.round((subtotal - discount) * settings.tax / 100);
  const total = subtotal - discount + tax;
  const sale = { id: `TRX-CONTOH-${String(++serial).padStart(3, '0')}`, dbId: id(), date, cashierName: userId === 'u-kasir' ? 'Kasir Contoh' : 'Admin Contoh', createdBy: userId, method, subtotal, discount, tax, total, received: received ?? total, change: received ? received - total : 0, status: 'Selesai', reason: '', items: rows };
  sales = [sale, ...sales];
  return sale;
};
for (let day = 40; day >= 0; day -= 1) {
  sell([{ id: 'p1', qty: 1 + day % 3 }, { id: 'p5', qty: 2 }], 'Tunai', 0, 300000, ago(day, 8), 'u-admin');
  if (day % 2 === 0) sell([{ id: 'p7', qty: 1.5 }], 'QRIS', 0, null, ago(day, 9), 'u-kasir');
}
sales[1] = { ...sales[1], status: 'Dibatalkan', reason: 'Salah input jumlah' };
let expenses = [{ id: id(), date: ago(0, 7), category: 'Operasional', description: 'Kantong plastik', amount: 25000, method: 'Tunai' }, { id: id(), date: ago(3), category: 'Listrik', description: 'Token listrik', amount: 100000, method: 'Non-tunai' }];
let pending = [{ user_id: 'u-baru', display_name: 'Pendaftar Contoh', email: 'baru@example.test', created_at: ago(1) }];
let members = [{ user_id: 'u-admin', display_name: 'Admin Contoh', email: 'admin@example.test', role: 'admin', joined_at: ago(90) }, { user_id: 'u-kasir', display_name: 'Kasir Contoh', email: 'kasir@example.test', role: 'cashier', joined_at: ago(60) }];

const CODE = '4F7A2C9E';
const isCode = value => value.replace(/[^0-9a-z]/gi, '').toUpperCase() === CODE;
// Signups with an unknown code, waiting for the applicant to enter a valid one.
const unassigned = new Set();
const register = user => { pending = [...pending, { user_id: user.id, display_name: user.user_metadata.full_name, email: user.email, created_at: new Date().toISOString() }]; };

const query = new URLSearchParams(window.location.search);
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
  loadBusiness: businessId => clone({
    business: { id: businessId, name: settings.name },
    data: {
      settings, expenses, sales: session.user.id === 'u-admin' ? sales : sales.filter(sale => sale.createdBy === session.user.id),
      items: query.has('empty') ? [] : items, ...(query.has('empty') && { sales: [], expenses: [] })
    }
  }),
  saveItem: (_businessId, next, previous, photo = {}) => {
    const imageUrl = photo.file ? URL.createObjectURL(photo.file) : photo.remove ? '' : previous?.imageUrl || '';
    const row = { ...next, id: previous?.id || id(), imageUrl, imagePath: imageUrl && 'contoh' };
    if (previous) items[items.findIndex(entry => entry.id === previous.id)] = row; else items.push(row);
    return '';
  },
  setItemActive: (_businessId, itemId, active) => { items.find(entry => entry.id === itemId).active = active; },
  deleteItem: (_businessId, itemId) => { items.splice(items.findIndex(entry => entry.id === itemId), 1); },
  checkout: (_businessId, lines, discount, method, received) => {
    lines.forEach(line => { const row = items.find(entry => entry.id === line.id); if (row.track) row.stock -= line.qty; });
    const sale = sell(lines, method, discount, method === 'Tunai' ? received : null, new Date().toISOString(), session.user.id);
    return { sale_id: sale.dbId, sale_number: sale.id, subtotal: sale.subtotal, discount, tax: sale.tax, total: sale.total, amount_received: sale.received, change_due: sale.change };
  },
  cancelSale: (saleId, reason) => {
    const sale = sales.find(entry => entry.dbId === saleId);
    sale.items.forEach(line => { const row = items.find(entry => entry.id === line.id); if (row?.track) row.stock += line.qty; });
    Object.assign(sale, { status: 'Dibatalkan', reason });
  },
  addExpense: (_businessId, _userId, expense) => { expenses = [{ ...expense, id: id(), date: `${expense.date}T12:00:00+07:00` }, ...expenses]; },
  saveSettings: (_businessId, { qrisImageFile, removeQrisImage, receiptLogoFile, removeReceiptLogo, ...next }) => {
    Object.assign(settings, next);
    if (qrisImageFile || removeQrisImage) { settings.qrisImageUrl = qrisImageFile ? URL.createObjectURL(qrisImageFile) : ''; settings.qrisImagePath = settings.qrisImageUrl && 'contoh'; }
    if (receiptLogoFile || removeReceiptLogo) { settings.receiptLogoUrl = receiptLogoFile ? URL.createObjectURL(receiptLogoFile) : ''; settings.receiptLogoPath = settings.receiptLogoUrl && 'contoh'; }
  },
  listPending: () => clone(pending),
  listMembers: () => clone(members),
  approveUser: (_businessId, userId) => { const person = pending.find(entry => entry.user_id === userId); pending = pending.filter(entry => entry !== person); members = [...members, { ...person, role: 'cashier', joined_at: new Date().toISOString() }]; },
  rejectUser: userId => { pending = pending.filter(entry => entry.user_id !== userId); },
  setMemberRole: (_businessId, userId, role) => {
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
