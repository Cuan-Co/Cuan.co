import { useEffect, useState } from 'react';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import CircularProgress from '@mui/material/CircularProgress';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogContentText from '@mui/material/DialogContentText';
import DialogTitle from '@mui/material/DialogTitle';
import MenuItem from '@mui/material/MenuItem';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import { backend } from '#backend';
import { useApp } from '../app-context.js';
import { explain, lockableMonths, openingDay } from '../lib/books.js';
import { cash, formatDate } from '../lib/format.js';
import { ConfirmDialog, Section } from './common.jsx';
import { LedgerRow } from './Paper.jsx';

const longDate = day => formatDate(day, { day: 'numeric', month: 'long', year: 'numeric' });
const monthName = day => formatDate(day, { month: 'long', year: 'numeric' });
const UNREACHABLE = 'Periksa koneksi internet, lalu coba lagi.';

function LockDialog({ ledger, months, onClose, onDone }) {
  const { business, notify } = useApp();
  const [through, setThrough] = useState(months[0]);
  const [attempt, setAttempt] = useState(0);
  const [preview, setPreview] = useState(null);
  const [problem, setProblem] = useState('');
  const [busy, setBusy] = useState(false);
  const start = openingDay(ledger.opening);

  useEffect(() => {
    let active = true;
    setPreview(null);
    setProblem('');
    const first = `${through.slice(0, 8)}01`;
    backend.getReport(business.id, first > start ? first : start, through, false)
      .then(report => { if (active) setPreview(report); })
      .catch(error => { if (active) setProblem(explain(error, `Angka bulan ini belum bisa dimuat. ${UNREACHABLE}`)); });
    return () => { active = false; };
  }, [business.id, start, through, attempt]);

  const difference = preview?.checks.difference;
  const lock = async () => {
    setBusy(true);
    setProblem('');
    try {
      await backend.lockPeriod(business.id, through);
      notify(`Periode sampai ${longDate(through)} dikunci.`);
      onDone();
      onClose();
    } catch (error) {
      setProblem(explain(error, `Periode belum dikunci. ${UNREACHABLE}`));
      setBusy(false);
    }
  };
  return (
    <Dialog open onClose={busy ? undefined : onClose} maxWidth="xs" fullWidth>
      <DialogTitle>Kunci periode</DialogTitle>
      <DialogContent>
        <TextField select label="Bulan" value={through} disabled={busy} onChange={event => setThrough(event.target.value)} sx={{ mt: 1, mb: 1.5 }}>
          {months.map(month => <MenuItem key={month} value={month} sx={{ minHeight: 44 }}>{monthName(month)}</MenuItem>)}
        </TextField>
        <Box aria-live="polite" sx={{ minHeight: 76 }}>
          {preview ? (
            <>
              <LedgerRow label={`${preview.net_profit < 0 ? 'Rugi' : 'Laba'} bersih ${monthName(through)}`} value={cash(Math.abs(preview.net_profit))} />
              <LedgerRow label={`Total aset per ${longDate(through)}`} value={cash(preview.assets_total)} />
            </>
          ) : !problem && (
            <Box sx={{ display: 'flex', gap: 1.5, alignItems: 'center', color: 'text.secondary', py: 2 }}><CircularProgress size={20} aria-hidden="true" />Menghitung {monthName(through)}…</Box>
          )}
        </Box>
        <DialogContentText sx={{ mt: 1.5 }}>
          Semua catatan sampai {longDate(through)} menjadi final. Biaya dan catatan dana tidak bisa lagi memakai tanggal itu, dan penjualan yang dibatalkan dicatat sebagai retur pada tanggal pembatalannya.
        </DialogContentText>
        {!!difference && <Alert severity="error" sx={{ mt: 2 }}>Neraca tidak seimbang, selisihnya {cash(Math.abs(difference))}. Periode belum bisa dikunci. Laporkan masalah ini kepada pengembang.</Alert>}
        {problem && <Alert severity="error" sx={{ mt: 2 }}>{problem}</Alert>}
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose} disabled={busy}>Batal</Button>
        {problem && !preview
          ? <Button variant="contained" onClick={() => setAttempt(attempt + 1)}>Coba lagi</Button>
          : <Button variant="contained" onClick={lock} loading={busy} disabled={!preview || !!difference}>Kunci periode</Button>}
      </DialogActions>
    </Dialog>
  );
}

export default function PeriodLock({ ledger, onChange, sx }) {
  const { business, notify } = useApp();
  const [dialog, setDialog] = useState('');
  const { lockedThrough } = ledger;
  const months = lockableMonths(ledger);
  const unlock = async reason => {
    try {
      await backend.unlockPeriod(business.id, reason);
    } catch (error) {
      throw new Error(explain(error, `Kunci belum dibuka. ${UNREACHABLE}`));
    }
    notify('Kunci periode dibuka.');
    onChange();
  };
  return (
    <Section title="Kunci periode" sx={sx}>
      <Typography>{lockedThrough ? `Terkunci sampai ${longDate(lockedThrough)}.` : 'Belum ada bulan yang dikunci.'}</Typography>
      <Typography variant="body2" sx={{ color: 'text.secondary', mt: 0.5 }}>
        {months.length ? 'Kunci bulan yang laporannya sudah diserahkan, supaya angkanya tidak berubah lagi.' : 'Bulan berjalan bisa dikunci setelah berakhir.'}
      </Typography>
      <Stack direction="row" sx={{ gap: 1, flexWrap: 'wrap', mt: 1.5 }}>
        {months.length > 0 && <Button variant="outlined" onClick={() => setDialog('lock')}>Kunci bulan</Button>}
        {lockedThrough && <Button onClick={() => setDialog('unlock')}>Buka kunci</Button>}
      </Stack>
      {dialog === 'lock' && <LockDialog ledger={ledger} months={months} onDone={onChange} onClose={() => setDialog('')} />}
      {dialog === 'unlock' && (
        <ConfirmDialog title="Buka kunci periode?" confirmLabel="Buka kunci" reasonLabel="Alasan membuka kunci" onConfirm={unlock} onClose={() => setDialog('')}>
          Kunci sampai {longDate(lockedThrough)} dibuka. Laporan yang sudah diserahkan dapat berubah setelah ini.
        </ConfirmDialog>
      )}
    </Section>
  );
}
