import { useState } from 'react';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Checkbox from '@mui/material/Checkbox';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';
import FormControlLabel from '@mui/material/FormControlLabel';
import Stack from '@mui/material/Stack';
import ToggleButton from '@mui/material/ToggleButton';
import ToggleButtonGroup from '@mui/material/ToggleButtonGroup';
import Typography from '@mui/material/Typography';
import useMediaQuery from '@mui/material/useMediaQuery';
import { backend } from '#backend';
import { useApp } from '../app-context.js';
import { cash } from '../lib/format.js';
import { toRecord } from '../lib/delivery.js';
import { lineTotal } from '../lib/pos.js';
import { brand } from '../theme.js';
import { MoneyField } from './common.jsx';
import { LedgerRow } from './Paper.jsx';

export default function Checkout({ totals, onClose, onPaid }) {
  const { user, business, data: { settings, items }, cart, delivery, emptyCart, notify, refresh } = useApp();
  const phone = useMediaQuery('(max-width: 599.95px)');
  const [method, setMethod] = useState('Tunai');
  const [received, setReceived] = useState(String(Math.ceil(totals.total)));
  const [verified, setVerified] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  const isCash = method === 'Tunai';
  const change = Number(received) - totals.total;
  const ready = isCash ? received !== '' && change >= 0 : verified && !!settings.qrisImageUrl;

  const submit = async event => {
    event.preventDefault();
    if (!ready || busy) return;
    setBusy(true);
    setProblem('');
    const paid = isCash ? Number(received) : totals.total;
    const lines = cart.map(({ id, qty }) => {
      const { name, type, unit, price, cost, track } = items.find(item => item.id === id);
      return { id, name, type, unit, qty, price, cost, line: lineTotal(price, qty), track };
    });
    if (totals.fee) lines.push({ name: 'Ongkos kirim', type: 'Jasa', unit: 'kali', qty: 1, price: totals.fee, cost: 0, line: totals.fee, track: false, deliveryFee: true });
    let result;
    try {
      result = await backend.checkout(business.id, cart, totals.discount, method, isCash ? paid : 0, delivery && { fee: totals.fee, record: toRecord(delivery) });
    } catch (error) {
      setProblem(error.message || 'Transaksi gagal disimpan.');
      setBusy(false);
      return;
    }
    let sale = {
      id: result.sale_number, dbId: result.sale_id, date: new Date().toISOString(), createdBy: user.id, method, status: 'Selesai', reason: '',
      subtotal: Number(result.subtotal ?? totals.subtotal + totals.fee), discount: Number(result.discount ?? totals.discount),
      tax: Number(result.tax ?? totals.tax), total: Number(result.total ?? totals.total),
      received: Number(result.amount_received ?? paid), change: Number(result.change_due ?? (isCash ? change : 0)), items: lines
    };
    // The sale is stored at this point, so a failed refresh must not look like a failed payment.
    try {
      const fresh = await refresh();
      sale = fresh?.sales.find(entry => entry.dbId === sale.dbId) || sale;
    } catch {
      notify('Transaksi tersimpan. Data belum diperbarui; muat ulang aplikasi.', 'error');
    }
    emptyCart();
    onPaid({ ...sale, deliveryNumber: result.delivery_number });
  };

  return (
    <Dialog open onClose={busy ? undefined : onClose} fullScreen={phone} maxWidth="xs" fullWidth aria-labelledby="checkout-title" slotProps={{ paper: { component: 'form', onSubmit: submit, noValidate: true } }}>
      <DialogTitle id="checkout-title">Pembayaran</DialogTitle>
      <DialogContent>
        <Box sx={{ bgcolor: 'primary.main', color: '#fff', borderRadius: 1, px: 2, py: 1.5, mb: 2.5 }}>
          <div>Total yang harus dibayar</div>
          <Box sx={{ color: brand.gold, fontSize: '2.25rem', fontWeight: 700, lineHeight: 1.2, letterSpacing: '-0.02em' }}>{cash(totals.total)}</Box>
          {delivery && <LedgerRow label="Ongkos kirim" value={totals.fee ? cash(totals.fee) : 'Gratis ongkir'} sx={{ pb: 0, '& > span': { color: '#fff' } }} />}
        </Box>
        <ToggleButtonGroup exclusive fullWidth value={method} onChange={(_event, value) => { if (value) { setMethod(value); setVerified(false); setProblem(''); } }} aria-label="Metode pembayaran">
          <ToggleButton value="Tunai">Tunai</ToggleButton>
          <ToggleButton value="QRIS" disabled={!settings.qrisImageUrl}>QRIS</ToggleButton>
        </ToggleButtonGroup>
        {!settings.qrisImageUrl && <Typography variant="body2" sx={{ color: 'text.secondary', mt: 1 }}>QRIS aktif setelah admin mengunggah gambar QRIS di Pengaturan.</Typography>}
        {isCash ? (
          <Box sx={{ mt: 2.5 }}>
            <MoneyField
              autoFocus label="Uang diterima" value={received} onChange={setReceived} error={change < 0} onFocus={event => event.target.select()}
              slotProps={{ htmlInput: { style: { fontSize: '1.25rem', fontWeight: 600 } } }}
            />
            <Box aria-live="polite"><LedgerRow strong label={change < 0 ? 'Kurang' : 'Kembalian'} value={cash(Math.abs(change))} sx={{ mt: 1, color: change < 0 ? 'error.main' : 'inherit' }} /></Box>
          </Box>
        ) : (
          <Stack sx={{ alignItems: 'center', gap: 1.5, mt: 2.5 }}>
            <Box component="img" src={settings.qrisImageUrl} alt={`Kode QRIS ${settings.name}`} width={260} height={260} sx={{ objectFit: 'contain', maxWidth: '100%' }} />
            <Typography variant="body2" sx={{ color: 'text.secondary' }}>Aplikasi tidak memeriksa pembayaran QRIS secara otomatis. Pastikan dana sudah masuk di akun merchant.</Typography>
            <FormControlLabel sx={{ alignSelf: 'flex-start', minHeight: 44 }} control={<Checkbox checked={verified} onChange={event => setVerified(event.target.checked)} />} label="Pembayaran QRIS sudah masuk" />
          </Stack>
        )}
        {problem && <Alert severity="error" sx={{ mt: 2 }}>{problem}</Alert>}
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose} disabled={busy}>Kembali</Button>
        <Button type="submit" variant="contained" disabled={!ready} loading={busy}>Selesaikan transaksi</Button>
      </DialogActions>
    </Dialog>
  );
}
