import { useEffect, useRef, useState } from 'react';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';
import MenuItem from '@mui/material/MenuItem';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import { backend } from '#backend';
import { useApp } from '../app-context.js';
import { explain, openingDay } from '../lib/books.js';
import { cash, formatDate, monthEnd, monthStart, today } from '../lib/format.js';
import { periodReport } from '../lib/pos.js';
import { hrefFor } from '../lib/routes.js';
import { Choice } from './Books.jsx';
import { DateRange } from './common.jsx';

const longDate = day => formatDate(day, { day: 'numeric', month: 'long', year: 'numeric' });
const PERIODS = { month: 'Bulan ini', last: 'Bulan lalu', year: 'Tahun ini', custom: 'Atur sendiri' };
const datesOf = period => {
  const now = today();
  if (period === 'month') return { from: monthStart(), to: now };
  if (period === 'year') return { from: `${now.slice(0, 4)}-01-01`, to: now };
  const end = new Date(Date.parse(monthStart()) - 86400000).toISOString().slice(0, 10);
  return { from: `${end.slice(0, 8)}01`, to: monthEnd(end) };
};
const periodOf = ({ from, to }) => ['month', 'last', 'year'].find(period => { const dates = datesOf(period); return dates.from === from && dates.to === to; }) || 'custom';

function saveFile(file) {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(file);
  link.download = file.name;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(link.href), 60000);
}

export default function ReportDownload({ range, opening, onClose }) {
  const { business, data, user, notify, refresh } = useApp();
  const [dates, setDates] = useState(() => ({ from: range.from > today() ? today() : range.from, to: range.to > today() ? today() : range.to }));
  const [period, setPeriod] = useState(() => periodOf(dates));
  const [format, setFormat] = useState('pdf');
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState(null);
  const [warning, setWarning] = useState('');
  // Closing the dialog cancels the download that is running.
  const run = useRef(0);
  useEffect(() => () => { run.current += 1; }, []);

  const start = opening && openingDay(opening);
  const early = !opening || dates.from < start;
  const change = next => { setDates(next); setFailure(null); setWarning(''); };
  const choose = next => { setPeriod(next); if (next !== 'custom') change(datesOf(next)); };

  const buildReport = async () => {
    const [report, { createFile, financialDocument, inventoryWarning }] = await Promise.all([backend.getReport(business.id, dates.from, dates.to), import('../report/index.js')]);
    const { difference, changed_accounts: changed } = report.checks;
    if (difference !== 0) {
      return { failure: { text: `Neraca tidak seimbang, selisihnya ${cash(Math.abs(difference))}. File tidak dibuat. Laporkan selisih ini kepada pengembang.` } };
    }
    if (changed.length) {
      return { failure: { text: `Saldo berbeda dari saat periode dikunci, jadi file tidak dibuat. Laporkan akun ini kepada pengembang.`, accounts: changed } };
    }
    return { file: await createFile(financialDocument(report), format, data.settings.receiptLogoUrl), warning: inventoryWarning(report) };
  };
  const buildEstimate = async () => {
    const [fresh, { createFile, estimateDocument }] = await Promise.all([refresh(), import('../report/index.js')]);
    const { settings } = fresh;
    const doc = estimateDocument({
      report: periodReport(fresh, dates.from, dates.to), ...dates, by: user.user_metadata?.full_name || user.email,
      business: { name: settings.name, address: settings.receiptAddress, phone: settings.receiptPhone }
    });
    return { file: await createFile(doc, format, settings.receiptLogoUrl) };
  };

  const download = async kind => {
    if (busy) return;
    const current = ++run.current;
    setBusy(true);
    setFailure(null);
    setWarning('');
    try {
      const outcome = await (kind === 'report' ? buildReport() : buildEstimate());
      if (current !== run.current) return;
      if (outcome.failure) setFailure(outcome.failure);
      else {
        saveFile(outcome.file);
        notify('Laporan diunduh.');
        if (!outcome.warning) { onClose(); return; }
        setWarning(outcome.warning);
      }
    } catch (error) {
      if (current !== run.current) return;
      console.error(error);
      setFailure({ text: explain(error, 'Laporan belum bisa disiapkan. Periksa koneksi internet, lalu coba lagi.'), retry: true });
    }
    setBusy(false);
  };

  const retry = failure?.retry;
  return (
    <Dialog open onClose={onClose} maxWidth="xs" fullWidth>
      <DialogTitle>Unduh laporan</DialogTitle>
      <DialogContent>
        <Stack sx={{ gap: 2, pt: 1 }}>
          <TextField select label="Periode" value={period} disabled={busy} onChange={event => choose(event.target.value)} helperText={period === 'custom' ? '' : `${longDate(dates.from)} sampai ${longDate(dates.to)}`}>
            {Object.entries(PERIODS).map(([id, label]) => <MenuItem key={id} value={id} sx={{ minHeight: 44 }}>{label}</MenuItem>)}
          </TextField>
          {period === 'custom' && <DateRange {...dates} latest={today()} disabled={busy} onChange={change} />}
          <Choice label="Format file" options={{ pdf: 'PDF', xlsx: 'Excel' }} value={format} disabled={busy} onChange={setFormat} />
          {!opening && (
            <Alert severity="info">
              Neraca membutuhkan saldo awal: uang, stok, aset, dan utang usaha saat pencatatan dimulai. Tanpa itu, yang bisa diunduh hanya perkiraan laba rugi.
              <Box sx={{ mt: 0.5 }}><Button size="small" href={hrefFor('pengaturan')} sx={{ ml: -1 }}>Isi saldo awal</Button></Box>
            </Alert>
          )}
          {opening && early && (
            <Alert severity="info">
              Laporan keuangan dimulai dari {longDate(start)}, saat saldo awal diisi.
              {dates.to >= start && <Box sx={{ mt: 0.5 }}><Button size="small" disabled={busy} sx={{ ml: -1 }} onClick={() => { setPeriod('custom'); change({ ...dates, from: start }); }}>Mulai dari {formatDate(start)}</Button></Box>}
            </Alert>
          )}
          {!data.settings.taxKind && (
            <Alert severity="warning">
              Jenis pajak yang dipungut belum dipilih, jadi laporan tidak bisa memisahkannya.
              <Box sx={{ mt: 0.5 }}><Button size="small" color="inherit" href={hrefFor('pengaturan')} sx={{ ml: -1 }}>Pilih jenis pajak</Button></Box>
            </Alert>
          )}
          <Box aria-live="polite" sx={{ '&:empty': { display: 'none' } }}>
            {busy && <Box sx={{ color: 'text.secondary' }}>Mengambil data terbaru dan menyiapkan file…</Box>}
            {failure && (
              <Alert severity="error">
                {failure.text}
                {failure.accounts && (
                  <Box component="ul" sx={{ m: 0, mt: 1, pl: 2.5 }}>
                    {failure.accounts.map(account => <li key={account.code}>{account.code} {account.name}: saat dikunci {cash(account.saved)}, sekarang {cash(account.current)}</li>)}
                  </Box>
                )}
              </Alert>
            )}
            {warning && <Alert severity="warning">Laporan sudah diunduh. {warning}</Alert>}
          </Box>
        </Stack>
      </DialogContent>
      <DialogActions sx={{ flexWrap: 'wrap' }}>
        <Button onClick={onClose}>{busy ? 'Batalkan' : warning ? 'Tutup' : 'Batal'}</Button>
        {early
          ? <Button variant="contained" loading={busy} onClick={() => download('estimate')}>{retry ? 'Coba lagi' : 'Unduh laba rugi saja'}</Button>
          : <Button variant="contained" loading={busy} onClick={() => download('report')}>{retry ? 'Coba lagi' : 'Unduh laporan'}</Button>}
      </DialogActions>
    </Dialog>
  );
}
