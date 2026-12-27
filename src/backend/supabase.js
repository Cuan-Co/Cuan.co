import { createClient } from '@supabase/supabase-js';
import { fromRecord, readPosition } from '../lib/delivery.js';

const SUPABASE_URL = 'https://mqrgpryihdfdiogusatb.supabase.co';
const SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_3r-pwFWiRl3OTkt_8W2SkQ_3zhQZB7g';

export const client = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true }
});

function result(response) {
  if (response.error) throw response.error;
  return response.data;
}
function number(value) { return Number(value) || 0; }
function methodLabel(value) { return value === 'cash' ? 'Tunai' : value === 'qris' ? 'QRIS' : 'Non-tunai'; }

// The API returns at most 1,000 rows per request, so long lists are read page by page.
// createQuery must order by a unique column last, otherwise pages can skip rows.
const PAGE_SIZE = 1000;
async function fetchAll(createQuery) {
  const rows = new Map();
  let offset = 0;
  let total = 0;
  do {
    const response = await createQuery().range(offset, offset + PAGE_SIZE - 1);
    const page = result(response) || [];
    if (!page.length) break;
    // A row added between two requests can repeat an earlier row; the id removes the repeat.
    page.forEach(row => rows.set(row.id, row));
    offset += page.length;
    total = response.count || 0;
  } while (offset < total);
  return rows;
}

// Sales only change by being added or cancelled, so after the first full load
// only new and newly cancelled sales are fetched. This keeps checkout fast.
const SALES_OVERLAP_MS = 10 * 60 * 1000;
let salesCache = new Map();
async function loadSales(businessId) {
  const cache = salesCache;
  const known = cache.get(businessId) || new Map();
  let newest = 0;
  known.forEach(row => { newest = Math.max(newest, Date.parse(row.created_at)); });
  const changed = await fetchAll(() => {
    const query = client.from('sales').select('*, sale_items(*)', { count: 'exact' }).eq('business_id', businessId);
    if (newest) {
      const since = new Date(newest - SALES_OVERLAP_MS).toISOString();
      query.or(`created_at.gte.${since},cancelled_at.gte.${since}`);
    }
    return query.order('created_at', { ascending: false }).order('id');
  });
  const rows = new Map([...known, ...changed]);
  cache.set(businessId, rows);
  return [...rows.values()];
}

async function loadExpenses(businessId) {
  const rows = await fetchAll(() => client.from('expenses').select('*', { count: 'exact' })
    .eq('business_id', businessId).order('spent_at', { ascending: false }).order('id'));
  return [...rows.values()];
}

async function listBusinesses(userId) {
  // Runs on every sign-in and access check. Access may have changed, so reload sales in full.
  salesCache = new Map();
  const rows = result(await client.from('business_members')
    .select('business_id, role, businesses(id, name)')
    .eq('user_id', userId)
    .order('created_at', { ascending: true })) || [];
  return rows.map(row => ({
    id: row.business_id,
    name: row.businesses && row.businesses.name ? row.businesses.name : 'Usaha',
    role: row.role
  }));
}

async function createBusiness(name) {
  return result(await client.rpc('create_business', { p_name: name }));
}

async function loadBusiness(businessId, role) {
  const name = client.from('businesses').select('id, name').eq('id', businessId).single();
  // The database keeps settings, catalogue, and sales from couriers.
  if (role === 'courier') {
    const business = result(await name);
    return { business, data: { settings: { name: business.name, deliveries: true }, items: [], sales: [], expenses: [] } };
  }
  const results = await Promise.all([
    name,
    client.from('business_settings').select('tax_percent, opening_cash, qris_image_path, receipt_logo_path, receipt_tagline, receipt_address, receipt_phone, receipt_footer, receipt_show_cashier, receipt_show_date, tax_kind, shop_latitude, shop_longitude, default_delivery_fee').eq('business_id', businessId).single(),
    client.from('catalog_items').select('*').eq('business_id', businessId).order('name').limit(1000),
    loadSales(businessId),
    loadExpenses(businessId)
  ]);
  // The register must open even if the newest migration has not run yet.
  if (results[1].error && /tax_kind|shop_latitude|shop_longitude|default_delivery_fee/.test(results[1].error.message || '')) {
    results[1] = await client.from('business_settings').select('*').eq('business_id', businessId).single();
  }
  if (results[1].error && /receipt_(logo_path|tagline|address|phone|footer|show_cashier|show_date)/i.test(results[1].error.message || '')) {
    results[1] = await client.from('business_settings').select('tax_percent, opening_cash, qris_image_path').eq('business_id', businessId).single();
  }
  if (results[1].error && /qris_image_path/i.test(results[1].error.message || '')) {
    results[1] = await client.from('business_settings').select('tax_percent, opening_cash').eq('business_id', businessId).single();
  }
  const business = result(results[0]);
  const settings = result(results[1]);
  const items = result(results[2]) || [];
  const sales = results[3];
  const expenses = results[4];
  let qrisImageUrl = '';
  if (settings.qris_image_path) {
    const signedImage = await client.storage.from('catalog-item-images').createSignedUrl(settings.qris_image_path, 86400);
    if (signedImage.error) console.warn('Gambar QRIS belum dapat dimuat.', signedImage.error);
    else qrisImageUrl = signedImage.data?.signedUrl || '';
  }
  let receiptLogoUrl = '';
  if (settings.receipt_logo_path) {
    const signedImage = await client.storage.from('catalog-item-images').createSignedUrl(settings.receipt_logo_path, 86400);
    if (signedImage.error) console.warn('Logo struk belum dapat dimuat.', signedImage.error);
    else receiptLogoUrl = signedImage.data?.signedUrl || '';
  }

  return {
    business: { id: business.id, name: business.name },
    data: {
      settings: {
        name: business.name,
        tax: number(settings.tax_percent),
        taxKind: settings.tax_kind || '',
        opening: number(settings.opening_cash),
        qrisImagePath: settings.qris_image_path || '',
        qrisImageUrl,
        receiptLogoPath: settings.receipt_logo_path || '',
        receiptLogoUrl,
        receiptTagline: settings.receipt_tagline || '',
        receiptAddress: settings.receipt_address || '',
        receiptPhone: settings.receipt_phone || '',
        receiptFooter: settings.receipt_footer || 'Terima kasih telah berbelanja!',
        receiptShowCashier: settings.receipt_show_cashier !== false,
        receiptShowDate: settings.receipt_show_date !== false,
        deliveries: settings.shop_latitude !== undefined,
        // Links for customers, erasing recipients, and deliveries for paid sales came with the default fee.
        customerLinks: settings.default_delivery_fee !== undefined,
        deliveryFee: settings.default_delivery_fee == null ? '' : number(settings.default_delivery_fee),
        shopPlace: settings.shop_latitude == null ? null : { lat: number(settings.shop_latitude), lng: number(settings.shop_longitude) }
      },
      items: items.map(row => ({
        id: row.id, code: row.code, name: row.name,
        type: row.item_type === 'product' ? 'Barang' : 'Jasa',
        category: row.category || 'Umum', unit: row.unit || 'unit',
        price: number(row.price), cost: number(row.unit_cost),
        track: !!row.tracks_stock, stock: number(row.stock_qty),
        min: number(row.minimum_stock), active: !!row.is_active,
        imagePath: row.image_path || ''
      })),
      sales: sales.map(row => ({
        id: row.sale_number, dbId: row.id, date: row.created_at, cashierName: row.cashier_name || '', createdBy: row.created_by,
        method: methodLabel(row.payment_method), subtotal: number(row.subtotal),
        discount: number(row.discount), tax: number(row.tax), total: number(row.total),
        received: number(row.amount_received), change: number(row.change_due),
        status: row.status === 'completed' ? 'Selesai' : 'Dibatalkan',
        reason: row.cancellation_reason || '', returnedOn: row.returned_on || '',
        items: (row.sale_items || []).map(line => ({
          id: line.catalog_item_id || line.id, name: line.item_name,
          type: line.item_type === 'product' ? 'Barang' : 'Jasa',
          unit: line.unit, qty: number(line.quantity), price: number(line.unit_price),
          cost: number(line.unit_cost), line: number(line.line_total),
          track: !!line.tracks_stock, deliveryFee: !!line.is_delivery_fee
        }))
      })),
      expenses: expenses.map(row => ({
        id: row.id, date: row.spent_at, category: row.category,
        description: row.description, amount: number(row.amount),
        method: methodLabel(row.payment_method)
      }))
    }
  };
}

async function adjustStock(businessId, itemId, quantity, note, reason) {
  return result(await client.rpc('adjust_stock', {
    p_business_id: businessId, p_item_id: itemId, p_new_quantity: quantity, p_note: note, p_reason: reason
  }));
}

async function saveItem(businessId, next, previous) {
  const track = !!next.track && next.type === 'Barang';
  const values = {
    code: next.code, name: next.name,
    item_type: next.type === 'Barang' ? 'product' : 'service',
    category: next.category, unit: next.unit,
    price: next.price, unit_cost: next.cost,
    tracks_stock: track, minimum_stock: track ? next.min : 0,
    is_active: next.active
  };
  if (!previous) {
    const row = result(await client.from('catalog_items')
      .insert({ ...values, business_id: businessId, stock_qty: 0 })
      .select('id').single());
    if (track && next.stock > 0) {
      try {
        if (next.source === 'owner_capital') await adjustStock(businessId, row.id, next.stock, 'Stok awal', 'owner_capital');
        else await recordPurchase(businessId, { itemId: row.id, quantity: next.stock, total: Math.round(next.stock * next.cost), method: next.source });
      } catch (error) {
        // Without this, saving again would stop at "code already used". An item with stock is not deleted.
        await client.from('catalog_items').delete().eq('business_id', businessId).eq('id', row.id).eq('stock_qty', 0);
        throw error;
      }
    }
    return row.id;
  }

  const needsStockChange = (previous.track && !track && previous.stock !== 0)
    || (track && (!previous.track || Number(previous.stock) !== Number(next.stock)));
  if (needsStockChange && !previous.active) {
    throw new Error('Aktifkan item terlebih dahulu sebelum mengubah stoknya.');
  }
  if (previous.track && !track && previous.stock !== 0) {
    await adjustStock(businessId, previous.id, 0, 'Pelacakan stok dinonaktifkan', next.reason);
  }
  // A purchase may have changed the average cost while the form was open, so send the cost only if it was edited.
  if (Number(next.cost) === Number(previous.cost)) delete values.unit_cost;
  result(await client.from('catalog_items').update(values)
    .eq('business_id', businessId).eq('id', previous.id));
  if (track && Number(previous.stock) !== Number(next.stock)) {
    await adjustStock(businessId, previous.id, next.stock, 'Penyesuaian stok dari katalog', next.reason);
  }
  return previous.id;
}

async function setItemActive(businessId, itemId, active) {
  return result(await client.from('catalog_items').update({ is_active: active })
    .eq('business_id', businessId).eq('id', itemId));
}

async function deleteItem(businessId, itemId) {
  return result(await client.from('catalog_items').delete()
    .eq('business_id', businessId).eq('id', itemId));
}

/** `delivery` is { fee, record } for an order that is delivered. */
async function checkout(businessId, lines, discount, method, received, delivery) {
  const sale = {
    p_business_id: businessId,
    p_lines: lines.map(line => ({ item_id: line.id, quantity: line.qty })),
    p_discount: discount,
    p_payment_method: method === 'Tunai' ? 'cash' : method === 'QRIS' ? 'qris' : 'non_cash',
    p_amount_received: method === 'Tunai' ? received : 0
  };
  return result(await (delivery
    ? client.rpc('checkout_delivery_sale', { ...sale, p_delivery_fee: delivery.fee, p_delivery: delivery.record })
    : client.rpc('checkout_sale', sale)));
}

/** Active deliveries, or finished ones when a `range` of days is given. */
async function listDeliveries(businessId, range) {
  const rows = result(await client.rpc('list_deliveries', { p_business_id: businessId, p_from: range?.from ?? null, p_to: range?.to ?? null }));
  return (rows || []).map(fromRecord);
}

/** What can change without the user doing anything, by delivery id. Null when the database cannot tell yet. */
async function checkDeliveries(businessId) {
  const reply = await client.rpc('check_deliveries', { p_business_id: businessId });
  if (reply.error?.code === 'PGRST202') return null;
  return new Map(result(reply).map(row => [row.id, { version: row.version, liveUrl: row.live_location_url || '', position: readPosition(row.position) }]));
}

/** False when this user has nothing on the way any more. */
async function reportPosition(businessId, point) {
  return result(await client.rpc('report_courier_position', {
    p_business_id: businessId, p_latitude: point.lat, p_longitude: point.lng, p_accuracy: point.accuracy
  }));
}

async function stopSharingPosition(businessId) {
  return result(await client.rpc('stop_sharing_position', { p_business_id: businessId }));
}

async function setLiveLocation(deliveryId, url) {
  return result(await client.rpc('set_live_location', { p_delivery_id: deliveryId, p_url: url }));
}

async function listDeliveryPeople(businessId) {
  const rows = result(await client.rpc('list_delivery_people', { p_business_id: businessId })) || [];
  return rows.map(row => ({ id: row.user_id, name: row.name, role: row.role }));
}

// Each change sends the version it was based on, so the database can refuse an outdated one.
async function updateDelivery({ id, version }, record) {
  return result(await client.rpc('update_delivery_order', { p_delivery_id: id, p_version: version, p_delivery: record }));
}

async function assignDelivery({ id, version }, userId) {
  return result(await client.rpc('assign_delivery', { p_delivery_id: id, p_version: version, p_courier_id: userId }));
}

async function setDeliveryStatus({ id, version }, status, { reason, receivedBy, point } = {}) {
  return result(await client.rpc('set_delivery_status', {
    p_delivery_id: id, p_version: version, p_status: status, p_reason: reason ?? null, p_received_by: receivedBy ?? null,
    p_latitude: point?.lat ?? null, p_longitude: point?.lng ?? null
  }));
}

/** Null when the sale has none. */
async function getSaleDelivery(saleId) {
  const row = result(await client.rpc('get_sale_delivery', { p_sale_id: saleId }));
  return row && { number: row.delivery_number, status: row.status, canOpen: row.can_open };
}

/** Returns the number of the new delivery. */
async function createDelivery(saleId, record) {
  return result(await client.rpc('create_delivery_order', { p_sale_id: saleId, p_delivery: record }));
}

async function eraseRecipient({ id, version }) {
  return result(await client.rpc('erase_delivery_recipient', { p_delivery_id: id, p_version: version }));
}

/** Returns the token for the customer's link. The previous link of this delivery stops working. */
async function createLocationLink({ id, version }) {
  return result(await client.rpc('create_location_link', { p_delivery_id: id, p_version: version }));
}

/** Null when the link can no longer be used. Works without signing in. */
async function readLocationLink(token) {
  const row = result(await client.rpc('read_location_link', { p_token: token }));
  return row && { businessName: row.business_name, number: row.delivery_number };
}

/** False when the link can no longer be used. Works without signing in. */
async function submitCustomerLocation(token, point) {
  return result(await client.rpc('submit_customer_location', { p_token: token, p_latitude: point.lat, p_longitude: point.lng, p_accuracy: point.accuracy }));
}

async function cancelSale(saleId, reason) {
  return result(await client.rpc('cancel_sale', { p_sale_id: saleId, p_reason: reason }));
}

async function addExpense(businessId, userId, expense) {
  return result(await client.from('expenses').insert({
    business_id: businessId, created_by: userId,
    category: expense.category || 'Operasional',
    description: expense.description, amount: expense.amount,
    payment_method: expense.method === 'Tunai' ? 'cash' : 'non_cash',
    spent_at: new Date(expense.date + 'T12:00:00+07:00').toISOString()
  }));
}

async function saveSettings(businessId, settings) {
  const previous = result(await client.from('business_settings').select('qris_image_path, receipt_logo_path').eq('business_id', businessId).single());
  const oldQrisPath = previous.qris_image_path || '';
  const oldReceiptLogoPath = previous.receipt_logo_path || '';
  let qrisImagePath = oldQrisPath;
  let receiptLogoPath = oldReceiptLogoPath;
  const uploadedPaths = [];
  const cleanupUploads = async () => {
    if (!uploadedPaths.length) return;
    try {
      const cleanup = await client.storage.from('catalog-item-images').remove(uploadedPaths);
      if (cleanup.error) console.warn('Gambar yang gagal disimpan belum dapat dibersihkan.', cleanup.error);
    } catch (cleanupError) {
      console.warn('Gambar yang gagal disimpan belum dapat dibersihkan.', cleanupError);
    }
  };
  const file = settings.qrisImageFile || null;
  const logoFile = settings.receiptLogoFile || null;
  const extensions = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };
  for (const [image, label] of [[file, 'QRIS'], [logoFile, 'logo struk']]) {
    if (image && (!extensions[image.type] || image.size > 3 * 1024 * 1024)) {
      throw new Error(`Pilih gambar ${label} JPG, PNG, atau WebP dengan ukuran maksimal 3 MB.`);
    }
  }
  if (file) {
    const path = `${businessId}/qris/${crypto.randomUUID()}.${extensions[file.type]}`;
    const upload = await client.storage.from('catalog-item-images').upload(path, file, {
      cacheControl: '31536000', contentType: file.type, upsert: false
    });
    if (upload.error) { await cleanupUploads(); throw upload.error; }
    qrisImagePath = path;
    uploadedPaths.push(path);
  } else if (settings.removeQrisImage) {
    qrisImagePath = '';
  }
  if (logoFile) {
    const path = `${businessId}/receipt/${crypto.randomUUID()}.${extensions[logoFile.type]}`;
    const upload = await client.storage.from('catalog-item-images').upload(path, logoFile, {
      cacheControl: '31536000', contentType: logoFile.type, upsert: false
    });
    if (upload.error) { await cleanupUploads(); throw upload.error; }
    receiptLogoPath = path;
    uploadedPaths.push(path);
  } else if (settings.removeReceiptLogo) {
    receiptLogoPath = '';
  }

  try {
    result(await client.from('businesses').update({ name: settings.name }).eq('id', businessId));
    result(await client.from('business_settings').update({
      tax_percent: settings.tax,
      tax_kind: settings.taxKind || null,
      opening_cash: settings.opening,
      qris_image_path: qrisImagePath || null,
      receipt_logo_path: receiptLogoPath || null,
      receipt_tagline: settings.receiptTagline,
      receipt_address: settings.receiptAddress,
      receipt_phone: settings.receiptPhone,
      receipt_footer: settings.receiptFooter,
      receipt_show_cashier: settings.receiptShowCashier,
      receipt_show_date: settings.receiptShowDate,
      ...(settings.deliveries && { shop_latitude: settings.shopPlace?.lat ?? null, shop_longitude: settings.shopPlace?.lng ?? null }),
      ...(settings.customerLinks && { default_delivery_fee: settings.deliveryFee === '' ? null : settings.deliveryFee })
    }).eq('business_id', businessId));
  } catch (error) {
    await cleanupUploads();
    throw error;
  }

  const oldPaths = [oldQrisPath && oldQrisPath !== qrisImagePath ? oldQrisPath : '', oldReceiptLogoPath && oldReceiptLogoPath !== receiptLogoPath ? oldReceiptLogoPath : ''].filter(Boolean);
  if (oldPaths.length) {
    try {
      const removal = await client.storage.from('catalog-item-images').remove(oldPaths);
      if (removal.error) console.warn('Gambar pengaturan lama belum dapat dibersihkan.', removal.error);
    } catch (error) {
      console.warn('Gambar pengaturan lama belum dapat dibersihkan.', error);
    }
  }
  return true;
}

const readOpening = row => row && {
  date: new Date(row.activated_at).toISOString(), cash: number(row.cash), bank: number(row.bank), receivable: number(row.receivable),
  payable: number(row.payable), loan: number(row.loan), tax: number(row.tax_payable),
  inventory: number(row.inventory), assets: number(row.fixed_assets), capital: number(row.capital)
};
const openingRow = businessId => client.from('financial_openings').select('*').eq('business_id', businessId).maybeSingle();

/** Where the financial report starts and how far it is locked. Admin only. */
async function loadLedger(businessId) {
  const [opening, lock] = await Promise.all([
    openingRow(businessId),
    client.from('period_locks').select('through').eq('business_id', businessId).is('unlocked_at', null)
      .order('through', { ascending: false }).limit(1).maybeSingle()
  ]);
  return { opening: readOpening(result(opening)), lockedThrough: result(lock)?.through || '' };
}

/** Balance sheet records. Admin only; `opening` is null until the opening balance is saved. */
async function loadBooks(businessId) {
  const list = table => fetchAll(() => client.from(table).select('*', { count: 'exact' })
    .eq('business_id', businessId).order('created_at', { ascending: false }).order('id'));
  const [opening, purchases, entries] = await Promise.all([
    openingRow(businessId),
    list('stock_purchases'), list('financial_entries')
  ]);
  return {
    opening: readOpening(result(opening)),
    purchases: [...purchases.values()].map(row => ({
      id: row.id, number: row.purchase_number, date: new Date(row.created_at).toISOString(), itemId: row.catalog_item_id,
      name: row.item_name, unit: row.unit, quantity: number(row.quantity), total: number(row.total_cost),
      method: row.payment_method, cancelledAt: row.cancelled_at, reason: row.cancellation_reason || ''
    })),
    entries: [...entries.values()].map(row => ({
      id: row.id, number: row.entry_number, kind: row.kind, date: row.entry_date, createdAt: row.created_at, amount: number(row.amount),
      account: row.account, purpose: row.purpose, description: row.description,
      cancelledAt: row.cancelled_at, reason: row.cancellation_reason || ''
    }))
  };
}

const openingAmounts = value => ({
  p_cash: value.cash, p_bank: value.bank, p_receivable: value.receivable,
  p_payable: value.payable, p_loan: value.loan, p_tax_payable: value.tax
});

async function saveOpening(businessId, value) {
  return result(await client.rpc('activate_financial_report', {
    p_business_id: businessId, ...openingAmounts(value),
    p_assets: value.assets.map(asset => ({ name: asset.name, kind: asset.kind, value: asset.cost, months: asset.months })),
    p_item_costs: value.itemCosts.map(item => ({ item_id: item.id, unit_cost: item.cost }))
  }));
}

async function updateOpening(businessId, value) {
  return result(await client.rpc('update_financial_opening', { p_business_id: businessId, ...openingAmounts(value) }));
}

async function recordPurchase(businessId, { itemId, quantity, total, method }) {
  return result(await client.rpc('record_stock_purchase', {
    p_business_id: businessId, p_item_id: itemId, p_quantity: quantity, p_total_cost: total, p_payment_method: method
  }));
}

async function cancelPurchase(purchaseId, reason) {
  return result(await client.rpc('cancel_stock_purchase', { p_purchase_id: purchaseId, p_reason: reason }));
}

async function recordEntry(businessId, entry) {
  return result(await client.rpc('record_financial_entry', {
    p_business_id: businessId, p_kind: entry.kind, p_entry_date: entry.date, p_amount: entry.amount,
    p_account: entry.account, p_description: entry.description,
    p_purpose: entry.kind === 'pay_payable' ? entry.purpose : null,
    p_asset: entry.kind === 'buy_asset' ? { kind: entry.assetKind, months: entry.months } : null
  }));
}

async function cancelEntry(entryId, reason) {
  return result(await client.rpc('cancel_financial_entry', { p_entry_id: entryId, p_reason: reason }));
}

/** Without `rows` the answer has the totals only, which is enough to show before a lock. */
async function getReport(businessId, from, to, rows = true) {
  return result(await client.rpc('get_financial_report', { p_business_id: businessId, p_from: from, p_to: to, p_rows: rows }));
}

async function getCash(businessId, from, to) {
  return result(await client.rpc('get_cash_summary', { p_business_id: businessId, p_from: from, p_to: to }));
}

async function lockPeriod(businessId, through) {
  return result(await client.rpc('lock_period', { p_business_id: businessId, p_through: through }));
}

async function unlockPeriod(businessId, reason) {
  return result(await client.rpc('unlock_period', { p_business_id: businessId, p_reason: reason }));
}

async function listAccounts(businessId) {
  return result(await client.rpc('list_financial_accounts', { p_business_id: businessId }));
}

async function saveAccountCodes(businessId, codes) {
  return result(await client.rpc('set_account_codes', { p_business_id: businessId, p_codes: codes }));
}

export const data = {
  listBusinesses, createBusiness, loadBusiness, saveItem,
  setItemActive, deleteItem, checkout, cancelSale, addExpense, saveSettings,
  listDeliveries, checkDeliveries, reportPosition, stopSharingPosition, setLiveLocation, listDeliveryPeople, updateDelivery, assignDelivery, setDeliveryStatus,
  getSaleDelivery, createDelivery, eraseRecipient, createLocationLink, readLocationLink, submitCustomerLocation,
  loadBooks, saveOpening, updateOpening, recordPurchase, cancelPurchase, recordEntry, cancelEntry,
  loadLedger, getReport, getCash, lockPeriod, unlockPeriod, listAccounts, saveAccountCodes
};
