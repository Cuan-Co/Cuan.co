import { useEffect, useState } from 'react';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import { backend } from '#backend';
import { useApp } from '../app-context.js';
import { BooksGate, useLoaded } from '../components/Books.jsx';
import { DateRange, EmptyState, PageHeader, Panel, Section } from '../components/common.jsx';
import { LedgerRow, TearLine } from '../components/Paper.jsx';
import PeriodLock from '../components/PeriodLock.jsx';
import ReportDownload from '../components/ReportDownload.jsx';
import SalesTable from '../components/SalesTable.jsx';
import { openingDay } from '../lib/books.js';
import { cash, formatDate, minus, monthStart, number, today } from '../lib/format.js';
import { newestFirst, periodReport } from '../lib/pos.js';

/** `cashFlow` is { opening, received, spent }. */
function CashRows({ cashFlow, note }) {
  return (
    <>
      <LedgerRow label="Saldo awal" value={cash(cashFlow.opening)} />
      <LedgerRow label="Penerimaan tunai" value={cash(cashFlow.received)} />
      <LedgerRow label="Pengeluaran tunai" value={minus(cashFlow.spent)} />
      <TearLine sx={{ my: 0.5 }} />
      <LedgerRow strong label="Perkiraan saldo akhir" value={cash(cashFlow.opening + cashFlow.received - cashFlow.spent)} />
      <Typography variant="body2" sx={{ color: 'text.secondary', mt: 1 }}>{note}</Typography>
    </>
  );
}

/** Once there is an opening balance, the server adds up cash, so this and the downloaded report agree. */
function RecordedCash({ from, to }) {
  const { business, data } = useApp();
  const [state, setState] = useState({ cashFlow: null, failed: false });
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let active = true;
    setState({ cashFlow: null, failed: false });
    backend.getCash(business.id, from, to)
      .then(cashFlow => { if (active) setState({ cashFlow, failed: false }); })
      .catch(error => { console.error(error); if (active) setState({ cashFlow: null, failed: true }); });
    return () => { active = false; };
  }, [business.id, data, from, to, attempt]);
  return (
    <BooksGate state={{ books: state.cashFlow, failed: state.failed, reload: () => setAttempt(attempt + 1) }}>
      {cashFlow => <CashRows cashFlow={cashFlow} note={`Dari saldo awal neraca dan semua catatan tunai sejak ${formatDate(from)}. Pembayaran non-tunai tidak dihitung di sini.`} />}
    </BooksGate>
  );
}

function CashSection({ range, report, opening }) {
  const start = opening && openingDay(opening);
  const now = today();
  if (!start || range.to < start || range.from > now) {
    return <CashRows cashFlow={{ opening: report.opening, received: report.cashIn, spent: report.cashOut }} note="Saldo awal diambil dari Pengaturan. Pembayaran non-tunai tidak dihitung di sini." />;
  }
  return <RecordedCash from={range.from < start ? start : range.from} to={range.to > now ? now : range.to} />;
}

export default function Reports() {
  const { data } = useApp();
  const [range, setRange] = useState({ from: monthStart(), to: today() });
  const [downloading, setDownloading] = useState(false);
  const ledger = useLoaded(backend.loadLedger);
  const report = periodReport(data, range.from, range.to);
  const sales = [...report.sales, ...report.returned.filter(sale => !report.sales.includes(sale))];
  const loss = report.profit < 0;
  return (
    <>
      <PageHeader title="Laporan" note={`${formatDate(range.from)} sampai ${formatDate(range.to)}`}>
        <Stack direction="row" sx={{ gap: 1.5, flexWrap: 'wrap', width: { xs: '100%', sm: 'auto' } }}>
          <DateRange {...range} onChange={setRange} />
          <Button variant="contained" disabled={!ledger.books} onClick={() => setDownloading(true)} sx={{ width: { xs: '100%', sm: 'auto' } }}>Unduh laporan</Button>
        </Stack>
      </PageHeader>
      <Box sx={{ display: 'grid', gridTemplateColumns: { xs: 'minmax(0, 1fr)', md: 'minmax(0, 1.4fr) minmax(280px, 1fr)' }, gap: { xs: 3, md: 5 }, alignItems: 'start' }}>
        <Panel sx={{ p: { xs: 2, sm: 3 } }}>
          <Typography component="h2" sx={{ color: 'text.secondary' }}>{loss ? 'Perkiraan rugi' : 'Perkiraan laba'}</Typography>
          <Typography component="p" sx={{ fontSize: 'clamp(2.25rem, 6vw, 3rem)', fontWeight: 700, lineHeight: 1.15, letterSpacing: '-0.025em', color: loss ? 'error.main' : 'inherit' }}>{cash(Math.abs(report.profit))}</Typography>
          <Typography variant="body2" sx={{ color: 'text.secondary', mb: 2 }}>Sebelum perlakuan pajak resmi.</Typography>
          <LedgerRow label={`Penjualan bruto, ${number(report.sales.length)} transaksi`} value={cash(report.gross)} />
          <LedgerRow label="Diskon" value={minus(report.discount)} />
          {report.returned.length > 0 && <LedgerRow label={`Retur dari periode terkunci, ${number(report.returned.length)} transaksi`} value={minus(report.returns)} />}
          <TearLine sx={{ my: 0.5 }} />
          <LedgerRow strong label="Penjualan bersih" value={cash(report.net)} />
          <LedgerRow label={`Modal item terjual, ${number(report.units)} unit`} value={minus(report.cost)} />
          <LedgerRow label={`Biaya operasional, ${number(report.expenseCount)} catatan`} value={minus(report.expense)} />
          <TearLine sx={{ my: 0.5 }} />
          <LedgerRow strong label={loss ? 'Perkiraan rugi' : 'Perkiraan laba'} value={cash(Math.abs(report.profit))} />
          {report.tax > 0 && <LedgerRow label="Pajak yang dipungut (tidak dihitung sebagai laba)" value={cash(report.tax)} />}
        </Panel>
        <div>
          <Section title="Kas tunai">
            <BooksGate state={ledger}>{({ opening }) => <CashSection range={range} report={report} opening={opening} />}</BooksGate>
          </Section>
          {ledger.books?.opening && <PeriodLock ledger={ledger.books} onChange={ledger.reload} sx={{ mt: 3 }} />}
        </div>
      </Box>
      <Section title="Transaksi dalam periode" sx={{ mt: 4 }}>
        {sales.length ? <SalesTable sales={newestFirst(sales)} /> : <Panel><EmptyState title="Belum ada penjualan pada periode ini">Ubah tanggal untuk melihat periode lain.</EmptyState></Panel>}
      </Section>
      {downloading && <ReportDownload range={range} opening={ledger.books.opening} onClose={() => setDownloading(false)} />}
    </>
  );
}
