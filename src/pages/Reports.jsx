import { useState } from 'react';
import Box from '@mui/material/Box';
import Typography from '@mui/material/Typography';
import { useApp } from '../app-context.js';
import { DateRange, EmptyState, PageHeader, Panel, Section } from '../components/common.jsx';
import { LedgerRow, TearLine } from '../components/Paper.jsx';
import SalesTable from '../components/SalesTable.jsx';
import { cash, formatDate, minus, monthStart, number, today } from '../lib/format.js';
import { newestFirst, periodReport } from '../lib/pos.js';


export default function Reports() {
  const { data } = useApp();
  const [range, setRange] = useState({ from: monthStart(), to: today() });
  const report = periodReport(data, range.from, range.to);
  const loss = report.profit < 0;
  return (
    <>
      <PageHeader title="Laporan" note={`${formatDate(range.from)} sampai ${formatDate(range.to)}`}><DateRange {...range} onChange={setRange} /></PageHeader>
      <Box sx={{ display: 'grid', gridTemplateColumns: { xs: 'minmax(0, 1fr)', md: 'minmax(0, 1.4fr) minmax(280px, 1fr)' }, gap: { xs: 3, md: 5 }, alignItems: 'start' }}>
        <Panel sx={{ p: { xs: 2, sm: 3 } }}>
          <Typography component="h2" sx={{ color: 'text.secondary' }}>{loss ? 'Perkiraan rugi' : 'Perkiraan laba'}</Typography>
          <Typography component="p" sx={{ fontSize: 'clamp(2.25rem, 6vw, 3rem)', fontWeight: 700, lineHeight: 1.15, letterSpacing: '-0.025em', color: loss ? 'error.main' : 'inherit' }}>{cash(Math.abs(report.profit))}</Typography>
          <Typography variant="body2" sx={{ color: 'text.secondary', mb: 2 }}>Sebelum perlakuan pajak resmi.</Typography>
          <LedgerRow label={`Penjualan bruto, ${number(report.sales.length)} transaksi`} value={cash(report.gross)} />
          <LedgerRow label="Diskon" value={minus(report.discount)} />
          <TearLine sx={{ my: 0.5 }} />
          <LedgerRow strong label="Penjualan bersih" value={cash(report.net)} />
          <LedgerRow label={`Modal item terjual, ${number(report.units)} unit`} value={minus(report.cost)} />
          <LedgerRow label={`Biaya operasional, ${number(report.expenseCount)} catatan`} value={minus(report.expense)} />
          <TearLine sx={{ my: 0.5 }} />
          <LedgerRow strong label={loss ? 'Perkiraan rugi' : 'Perkiraan laba'} value={cash(Math.abs(report.profit))} />
          {report.tax > 0 && <LedgerRow label="Pajak yang dipungut (tidak dihitung sebagai laba)" value={cash(report.tax)} />}
        </Panel>
        <Section title="Kas tunai">
          <LedgerRow label="Saldo awal" value={cash(report.opening)} />
          <LedgerRow label="Penerimaan tunai" value={cash(report.cashIn)} />
          <LedgerRow label="Pengeluaran tunai" value={minus(report.cashOut)} />
          <TearLine sx={{ my: 0.5 }} />
          <LedgerRow strong label="Perkiraan saldo akhir" value={cash(report.closing)} />
          <Typography variant="body2" sx={{ color: 'text.secondary', mt: 1 }}>Saldo awal diambil dari Pengaturan. Pembayaran non-tunai tidak dihitung di sini.</Typography>
        </Section>
      </Box>
      <Section title="Transaksi dalam periode" sx={{ mt: 4 }}>
        {report.sales.length ? <SalesTable sales={newestFirst(report.sales)} /> : <Panel><EmptyState title="Belum ada penjualan pada periode ini">Ubah tanggal untuk melihat periode lain.</EmptyState></Panel>}
      </Section>
    </>
  );
}
