'use strict';

(() => {
  const SUPABASE_URL = 'https://mqrgpryihdfdiogusatb.supabase.co';
  const SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_3r-pwFWiRl3OTkt_8W2SkQ_3zhQZB7g';

  if (!window.supabase || typeof window.supabase.createClient !== 'function') {
    window.POSBackendError = 'Library Supabase tidak berhasil dimuat. Periksa koneksi internet lalu muat ulang halaman.';
    return;
  }

  const client = window.supabase.createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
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

  async function loadBusiness(businessId) {
    const results = await Promise.all([
      client.from('businesses').select('id, name').eq('id', businessId).single(),
      client.from('business_settings').select('tax_percent, max_discount_percent, opening_cash, qris_image_path, receipt_logo_path, receipt_tagline, receipt_address, receipt_phone, receipt_footer, receipt_show_cashier, receipt_show_date').eq('business_id', businessId).single(),
      client.from('catalog_items').select('*').eq('business_id', businessId).order('name').limit(1000),
      loadSales(businessId),
      loadExpenses(businessId)
    ]);
    if (results[1].error && /receipt_(logo_path|tagline|address|phone|footer|show_cashier|show_date)/i.test(results[1].error.message || '')) {
      results[1] = await client.from('business_settings').select('tax_percent, max_discount_percent, opening_cash, qris_image_path').eq('business_id', businessId).single();
    }
    if (results[1].error && /qris_image_path/i.test(results[1].error.message || '')) {
      results[1] = await client.from('business_settings').select('tax_percent, max_discount_percent, opening_cash').eq('business_id', businessId).single();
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
          maxDiscount: number(settings.max_discount_percent),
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
          receiptShowDate: settings.receipt_show_date !== false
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
          reason: row.cancellation_reason || '',
          items: (row.sale_items || []).map(line => ({
            id: line.catalog_item_id || line.id, name: line.item_name,
            type: line.item_type === 'product' ? 'Barang' : 'Jasa',
            unit: line.unit, qty: number(line.quantity), price: number(line.unit_price),
            cost: number(line.unit_cost), line: number(line.line_total),
            track: !!line.tracks_stock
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
        result(await client.rpc('adjust_stock', {
          p_business_id: businessId, p_item_id: row.id,
          p_new_quantity: next.stock, p_note: 'Stok awal'
        }));
      }
      return row.id;
    }

    const needsStockChange = (previous.track && !track && previous.stock !== 0)
      || (track && (!previous.track || Number(previous.stock) !== Number(next.stock)));
    if (needsStockChange && !previous.active) {
      throw new Error('Aktifkan item terlebih dahulu sebelum mengubah stoknya.');
    }
    if (previous.track && !track && previous.stock !== 0) {
      result(await client.rpc('adjust_stock', {
        p_business_id: businessId, p_item_id: previous.id,
        p_new_quantity: 0, p_note: 'Pelacakan stok dinonaktifkan'
      }));
    }
    result(await client.from('catalog_items').update(values)
      .eq('business_id', businessId).eq('id', previous.id));
    if (track && Number(previous.stock) !== Number(next.stock)) {
      result(await client.rpc('adjust_stock', {
        p_business_id: businessId, p_item_id: previous.id,
        p_new_quantity: next.stock, p_note: 'Penyesuaian stok dari katalog'
      }));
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

  async function checkout(businessId, lines, discount, method, received) {
    return result(await client.rpc('checkout_sale', {
      p_business_id: businessId,
      p_lines: lines.map(line => ({ item_id: line.id, quantity: line.qty })),
      p_discount: discount,
      p_payment_method: method === 'Tunai' ? 'cash' : method === 'QRIS' ? 'qris' : 'non_cash',
      p_amount_received: method === 'Tunai' ? received : 0
    }));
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
        max_discount_percent: settings.maxDiscount,
        opening_cash: settings.opening,
        qris_image_path: qrisImagePath || null,
        receipt_logo_path: receiptLogoPath || null,
        receipt_tagline: settings.receiptTagline,
        receipt_address: settings.receiptAddress,
        receipt_phone: settings.receiptPhone,
        receipt_footer: settings.receiptFooter,
        receipt_show_cashier: settings.receiptShowCashier,
        receipt_show_date: settings.receiptShowDate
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

  window.POSBackend = Object.freeze({
    client, listBusinesses, createBusiness, loadBusiness, saveItem,
    setItemActive, deleteItem, checkout, cancelSale, addExpense, saveSettings
  });
})();
