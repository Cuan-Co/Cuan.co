// Turns the answer of get_financial_report into statements, notes, and tables.
// The PDF and the Excel file are both drawn from this, so they always show the same figures.
import { ENTRY_KINDS, PAY_FROM } from '../lib/books.js';
import { cash, formatDate, formatDateTime, number } from '../lib/format.js';
import { sum } from '../lib/pos.js';

export const AUTHOR = 'Ayu Damayanti';
export const DISCLAIMER = 'Disusun dari catatan aplikasi, belum diaudit.';
const LONG = { day: 'numeric', month: 'long', year: 'numeric' };
export const longDate = day => formatDate(day, LONG);
export const periodText = (from, to) => {
  if (from === to) return longDate(to);
  const start = from.slice(0, 7) === to.slice(0, 7) ? String(Number(from.slice(8))) : from.slice(0, 4) === to.slice(0, 4) ? formatDate(from, { day: 'numeric', month: 'long' }) : longDate(from);
  return `${start} sampai ${longDate(to)}`;
};
export const fileName = (kind, business, from, to, format) => {
  const slug = business.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'usaha';
  return `${kind}-${slug}-${from}-${to}.${format}`;
};

/** Collects lines. A total names the lines it adds up, so Excel can show it as a formula. */
function statement() {
  const rows = [];
  const value = id => rows.find(row => row.id === id).value;
  return {
    rows,
    heading: label => rows.push({ label, heading: true }),
    line: (id, label, amount, key) => rows.push({ id, label, value: amount, key }),
    total: (id, label, of) => { rows.push({ id, label, value: sum(of, value), of, total: true }); return value(id); }
  };
}
const profitLabel = (label, amount) => `${amount < 0 ? 'Rugi' : 'Laba'} ${label}`;

const FLOWS = {
  usaha: {
    customers: 'Penerimaan dari pelanggan', returns: 'Retur penjualan', prior_refunds: 'Pengembalian uang untuk penjualan sebelum saldo awal',
    stock_purchases: 'Pembelian stok', pay_stock_debt: 'Pembayaran utang usaha untuk stok', expenses: 'Biaya operasional',
    receive_receivable: 'Penerimaan piutang', pay_tax: 'Setoran pajak penjualan', cash_over: 'Uang lebih saat dihitung', cash_short: 'Uang kurang saat dihitung'
  },
  investasi: { buy_asset: 'Pembelian aset tetap', pay_asset_debt: 'Pembayaran utang aset tetap' },
  pendanaan: { capital_in: 'Tambahan modal', owner_draw: 'Prive', loan_in: 'Pinjaman diterima', loan_repay: 'Pokok pinjaman dibayar' }
};
const FLOW_TITLES = { usaha: 'kegiatan usaha', investasi: 'investasi', pendanaan: 'pendanaan' };

function incomeStatement(report, credit) {
  const s = statement();
  s.line('sales', 'Penjualan', credit('sales'), 'sales');
  s.line('discount', 'Diskon', credit('discount'), 'discount');
  const net = ['sales', 'discount'];
  if (credit('returns')) { s.line('returns', 'Retur penjualan', credit('returns'), 'returns'); net.push('returns'); }
  s.total('net', 'Penjualan bersih', net);
  s.line('cost', 'HPP', credit('cost_of_sales'), 'cost_of_sales');
  const gross = s.total('gross', '', ['net', 'cost']);
  s.rows.at(-1).label = profitLabel('kotor', gross);
  const rest = ['gross'];
  report.expense_categories.forEach((category, index) => {
    s.line(`expense${index}`, `Biaya operasional: ${category.name}`, -category.amount, 'expenses');
    rest.push(`expense${index}`);
  });
  for (const [key, label] of [['depreciation', 'Penyusutan'], ['inventory_difference', 'Selisih persediaan'], ['cash_difference', 'Selisih kas'], ['other_income', 'Pendapatan lain']]) {
    if (credit(key)) { s.line(key, label, credit(key), key); rest.push(key); }
  }
  const profit = s.total('profit', '', rest);
  s.rows.at(-1).label = profitLabel('bersih', profit);
  return { rows: s.rows, profit };
}

function balanceSheet(debit, credit, profit) {
  const s = statement();
  s.heading('Aset');
  for (const [key, label] of [['cash', 'Kas tunai'], ['bank', 'Bank dan QRIS'], ['receivable', 'Piutang'], ['inventory', 'Persediaan']]) s.line(key, label, debit(key), key);
  s.total('current', 'Total aset lancar', ['cash', 'bank', 'receivable', 'inventory']);
  s.line('fixed', 'Aset tetap', debit('fixed_assets'), 'fixed_assets');
  s.line('accumulated', 'Akumulasi penyusutan', debit('accumulated_depreciation'), 'accumulated_depreciation');
  s.total('fixedNet', 'Total aset tetap', ['fixed', 'accumulated']);
  const assets = s.total('assets', 'Total aset', ['current', 'fixedNet']);
  s.heading('Kewajiban');
  for (const [key, label] of [['payable', 'Utang usaha'], ['tax_payable', 'Utang pajak'], ['loan', 'Utang pinjaman']]) s.line(key, label, credit(key), key);
  s.total('debts', 'Total kewajiban', ['payable', 'tax_payable', 'loan']);
  s.heading('Modal');
  const equity = ['opening_capital'];
  s.line('opening_capital', 'Modal awal', credit('opening_capital'), 'opening_capital');
  for (const [key, label] of [['added_capital', 'Tambahan modal'], ['owner_draw', 'Prive'], ['prior_correction', 'Koreksi sebelum saldo awal']]) {
    if (credit(key)) { s.line(key, label, credit(key), key); equity.push(key); }
  }
  s.line('retained_earnings', 'Laba ditahan', credit('retained_earnings'), 'retained_earnings');
  s.line('current_earnings', profitLabel('periode ini', profit), profit, 'current_earnings');
  s.total('equity', 'Total modal', [...equity, 'retained_earnings', 'current_earnings']);
  const claims = s.total('claims', 'Total kewajiban dan modal', ['debts', 'equity']);
  return { rows: s.rows, assets, claims };
}

function cashFlow(report) {
  const s = statement();
  const groups = Object.entries(FLOWS).map(([group, lines]) => {
    const used = Object.keys(lines).filter(key => report.cash_flow[key]);
    used.forEach(key => s.line(key, lines[key], report.cash_flow[key]));
    s.total(group, `Kas dari ${FLOW_TITLES[group]}`, used);
    return group;
  });
  s.total('change', 'Perubahan kas', groups);
  const money = report.accounts.filter(row => row.key === 'cash' || row.key === 'bank');
  s.line('opening', 'Saldo awal, tunai dan bank', sum(money, row => row.opening));
  const closing = s.total('closing', 'Saldo akhir, tunai dan bank', ['change', 'opening']);
  return { rows: s.rows, closing, expected: sum(money, row => row.closing) };
}

export const inventoryWarning = report => {
  const { inventory_difference: difference, inventory_tolerance: tolerance } = report.checks;
  return Math.abs(difference) > tolerance
    ? `Akun persediaan berbeda ${cash(Math.abs(difference))} dari jumlah stok dikali modal per unit saat ini. Periksa riwayat stok.` : '';
};

function buildNotes(report, credit, profit) {
  const notes = [{
    title: 'Cara angka disusun',
    text: [
      'Penjualan yang dibatalkan dihapus dari tanggal asalnya selama periodenya belum dikunci. Karena itu angka pada laporan sementara dapat berubah.',
      'Pembatalan setelah periode dikunci dicatat sebagai retur pada tanggal pembatalan.',
      'HPP hanya mencakup barang yang stoknya dilacak. Biaya jasa dan barang lain masuk saat dicatat di Biaya.',
      'Uang QRIS dianggap diterima saat penjualan. Potongan penyedia dicatat sebagai biaya.',
      'Aset tetap disusutkan dengan garis lurus pada hari terakhir setiap bulan. Persediaan memakai modal rata-rata tertimbang.'
    ]
  }];
  const start = formatDate(report.activated_at, { year: 'numeric', month: '2-digit', day: '2-digit' });
  const sameDay = start === formatDate(report.from, { year: 'numeric', month: '2-digit', day: '2-digit' });
  notes.push({ title: 'Awal pencatatan', text: [`Saldo awal diisi pada ${formatDateTime(report.activated_at)} WIB. ${sameDay ? 'Laporan ini menghitung kejadian sejak jam itu.' : 'Neraca mencakup semua kejadian sejak saat itu.'}`] });

  const { estimate } = report;
  const steps = [
    ['Modal jasa dan barang tanpa stok', estimate.unstocked_cost],
    ['Penjualan dan biaya sebelum saldo awal diisi', -estimate.before_start],
    ['Selisih persediaan', credit('inventory_difference')], ['Penyusutan', credit('depreciation')],
    ['Selisih kas', credit('cash_difference')], ['Pendapatan lain', credit('other_income')]
  ];
  const rounding = profit - estimate.profit - sum(steps, step => step[1]);
  notes.push({
    title: 'Dari perkiraan laba ke laba bersih',
    text: ['Halaman Laporan menampilkan perkiraan. Langkah berikut menjelaskan bedanya dengan Laba Rugi.'],
    rows: [['Perkiraan laba di halaman Laporan', estimate.profit], ...steps, ['Pembulatan', rounding]]
      .filter((step, index) => index === 0 || Math.round(step[1])).map(([label, value]) => ({ label, value }))
      .concat({ label: profitLabel('bersih', profit), value: profit, total: true })
  });
  if (report.assets.length) {
    notes.push({
      title: 'Aset tetap',
      table: {
        head: ['Nama', 'Tanggal', 'Harga atau nilai awal', 'Penyusutan', 'Nilai buku'],
        rows: report.assets.map(asset => [asset.name, { date: asset.date }, asset.cost, -asset.depreciation, asset.cost - asset.depreciation])
      }
    });
  }
  notes.push({ title: 'Kunci periode', text: [report.locked_through ? `Periode sampai ${longDate(report.locked_through)} sudah dikunci.` : 'Belum ada periode yang dikunci.'] });
  if (report.returns.length) {
    notes.push({
      title: 'Retur dari periode terkunci',
      table: { head: ['Tanggal retur', 'Nomor', 'Tanggal penjualan', 'Total'], rows: report.returns.map(row => [{ date: row.date }, row.number, { date: row.sold_on }, row.total]) }
    });
  }
  const early = sum(report.months, month => month.before_start);
  if (early) {
    notes.push({ title: 'Omzet per bulan', text: [`Omzet per bulan mencakup penjualan ${cash(early)} dari sebelum saldo awal diisi. Penjualan itu tidak masuk Laba Rugi dan Neraca.`] });
  }
  const kinds = [['PPN', 'ppn'], ['Pajak daerah (PBJT)', 'pbjt'], ['Pajak yang jenisnya belum dipilih', 'other_tax']].map(([label, key]) => ({ label, value: sum(report.months, month => month[key]) }));
  if (kinds.some(kind => kind.value)) {
    notes.push({ title: `Pajak yang dipungut, Januari sampai ${longDate(report.to)}`, rows: kinds.filter(kind => kind.value) });
  }
  const negative = report.accounts.filter(row => (row.kind === 'asset' && row.key !== 'accumulated_depreciation' && row.closing < 0) || (row.kind === 'liability' && row.closing > 0));
  const warnings = [
    ...negative.map(row => `Saldo ${row.name} negatif, yaitu ${cash(row.kind === 'asset' ? row.closing : -row.closing)}. Biasanya ada kejadian yang belum dicatat.`),
    inventoryWarning(report)
  ].filter(Boolean);
  if (warnings.length) notes.push({ title: 'Perlu diperiksa', text: warnings });
  return notes;
}

const METHODS = { cash: 'Tunai', qris: 'QRIS', non_cash: 'Non-tunai' };
const day = date => ({ date });

function buildTables(report) {
  const accountOf = new Map(report.accounts.map(row => [row.key, row]));
  const otherTax = report.months.some(month => month.other_tax);
  return [
    {
      name: 'Neraca Saldo', inPdf: true, widths: [12, 30, 18, 18, 18, 18],
      note: 'Saldo debit ditulis biasa, saldo kredit dalam tanda kurung.',
      head: ['Kode akun', 'Nama akun', 'Saldo awal', 'Debit', 'Kredit', 'Saldo akhir'],
      rows: report.accounts.filter(row => row.key !== 'current_earnings').map(row => [row.code, row.name, row.opening, row.debit, row.credit, { value: row.closing, formula: at => `C${at}+D${at}-E${at}` }]),
      totals: [2, 3, 4, 5]
    },
    {
      name: 'Jurnal', widths: [12, 22, 44, 12, 26, 16, 16],
      head: ['Tanggal', 'Nomor bukti', 'Keterangan', 'Kode akun', 'Nama akun', 'Debit', 'Kredit'],
      rows: report.journal.map(([date, id, text, key, amount]) => [day(date), id, text, accountOf.get(key).code, accountOf.get(key).name, amount > 0 ? amount : '', amount < 0 ? -amount : '']),
      totals: [5, 6]
    },
    {
      name: 'Omzet per Bulan', inPdf: true, period: `Januari sampai ${longDate(report.to)}`, widths: [18, 18, 16, 16, 18, 16, 20, ...(otherTax ? [20] : [])],
      note: 'Omzet bruto adalah penjualan sebelum diskon dan tanpa pajak yang dipungut.',
      head: ['Bulan', 'Omzet bruto', 'Diskon', 'Retur', 'Penjualan bersih', 'PPN', 'Pajak daerah (PBJT)', ...(otherTax ? ['Pajak, jenis kosong'] : [])],
      rows: report.months.map(month => [
        formatDate(`${month.month}-01`, { month: 'long', year: 'numeric' }), month.gross, -month.discount, -month.returns,
        { value: month.gross - month.discount - month.returns, formula: at => `SUM(B${at}:D${at})` }, month.ppn, month.pbjt, ...(otherTax ? [month.other_tax] : [])
      ]),
      totals: otherTax ? [1, 2, 3, 4, 5, 6, 7] : [1, 2, 3, 4, 5, 6]
    },
    {
      name: 'Transaksi', widths: [18, 22, 12, 22, 12, 16, 14, 14, 16, 16],
      head: ['Waktu', 'Nomor', 'Jenis', 'Kasir', 'Bayar', 'Subtotal', 'Diskon', 'Pajak', 'Total', 'HPP'],
      rows: report.sales.map(row => [{ time: row.at }, row.number, row.return ? 'Retur' : 'Penjualan', row.cashier, METHODS[row.method], row.subtotal, row.discount, row.tax, row.total, row.cost]),
      totals: [5, 6, 7, 8, 9]
    },
    {
      name: 'Biaya', inPdf: true, title: 'Daftar Biaya', widths: [16, 21, 20, 40, 14, 16],
      head: ['Tanggal', 'Nomor', 'Kategori', 'Keterangan', 'Bayar', 'Nominal'],
      rows: report.expenses.map(row => [day(row.date), row.number, row.category, row.description, METHODS[row.method], row.amount]),
      totals: [5]
    },
    {
      name: 'Dana & Utang', widths: [12, 20, 30, 44, 14, 16],
      head: ['Tanggal', 'Nomor', 'Jenis', 'Keterangan', 'Akun', 'Nominal'],
      rows: report.entries.map(row => [day(row.date), row.number, `${row.reversal ? 'Pembatalan: ' : ''}${ENTRY_KINDS[row.kind].label}`, row.description, PAY_FROM[row.account], row.amount])
    }
  ];
}

export function financialDocument(report) {
  const accounts = new Map(report.accounts.map(row => [row.key, row]));
  const debit = key => accounts.get(key).closing;
  const credit = key => 0 - debit(key);
  const income = incomeStatement(report, credit);
  const balance = balanceSheet(debit, credit, income.profit);
  const flow = cashFlow(report);
  // The server has checked its own totals. This catches a line missing from a statement here.
  if (income.profit !== report.net_profit || balance.assets !== report.assets_total || balance.claims !== report.claims_total || flow.closing !== flow.expected) {
    throw Object.assign(new Error('Susunan laporan tidak cocok dengan data server. Laporkan masalah ini kepada pengembang.'), { code: 'REPORT' });
  }
  const period = periodText(report.from, report.to);
  return {
    kind: 'laporan-keuangan', from: report.from, to: report.to, business: report.business,
    status: report.final ? 'Final' : 'Sementara, angka masih dapat berubah',
    generated: `Diunduh ${formatDateTime(report.generated_at)} WIB oleh ${report.generated_by}`,
    codeOf: key => accounts.get(key)?.code || '',
    statements: [
      { name: 'Laba Rugi', title: 'Laporan Laba Rugi', period, rows: income.rows },
      { name: 'Neraca', title: 'Neraca', period: `Per ${longDate(report.to)}`, rows: balance.rows },
      { name: 'Arus Kas', title: 'Laporan Arus Kas', period, rows: flow.rows }
    ],
    notes: buildNotes(report, credit, income.profit),
    tables: buildTables(report)
  };
}

/** Before the opening balance there is only the estimate of the Reports page (FR-27). */
export function estimateDocument({ report, from, to, business, by, now = new Date() }) {
  const s = statement();
  s.line('sales', 'Penjualan', report.gross);
  s.line('discount', 'Diskon', 0 - report.discount);
  if (report.returns) s.line('returns', 'Retur dari periode terkunci', 0 - report.returns);
  s.total('net', 'Penjualan bersih', ['sales', 'discount', ...(report.returns ? ['returns'] : [])]);
  s.line('cost', `Modal item terjual, ${number(report.units)} unit`, 0 - report.cost);
  s.line('expense', 'Biaya operasional', 0 - report.expense);
  const profit = s.total('profit', '', ['net', 'cost', 'expense']);
  s.rows.at(-1).label = `Perkiraan ${profit < 0 ? 'rugi' : 'laba'}`;
  return {
    kind: 'perkiraan-laba-rugi', from, to, business, status: 'Perkiraan, angka masih dapat berubah',
    generated: `Diunduh ${formatDateTime(now)} WIB oleh ${by}`, codeOf: () => '',
    statements: [{ name: 'Perkiraan Laba Rugi', title: 'Perkiraan Laba Rugi', period: periodText(from, to), rows: s.rows }],
    notes: [{ title: 'Cara angka disusun', text: ['Memakai perhitungan halaman Laporan, termasuk modal jasa dari katalog. Belum mencakup penyusutan, koreksi stok, dan neraca.'] }],
    tables: []
  };
}
