import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';
import Typography from '@mui/material/Typography';
import Print from '@mui/icons-material/Print';
import { backend } from '#backend';
import { useApp } from '../app-context.js';
import { newDelivery, STATUS, toRecord } from '../lib/delivery.js';
import { deliveryErrorText } from '../lib/errors.js';
import { cash, formatDate, number } from '../lib/format.js';
import { sum } from '../lib/pos.js';
import { hrefFor } from '../lib/routes.js';
import DeliveryForm from './DeliveryForm.jsx';
import { ReceiptPaper, TearLine } from './Paper.jsx';

const Row = ({ label, value, strong }) => (
  <Box sx={{ display: 'flex', justifyContent: 'space-between', gap: 1.5, py: 0.25, fontWeight: strong ? 700 : 400, fontSize: strong ? '1.0625rem' : 'inherit' }}>
    <Box component="span" sx={{ flex: 'none' }}>{label}</Box><Box component="span" sx={{ textAlign: 'right' }}>{value}</Box>
  </Box>
);

export function Receipt({ sale }) {
  const { data: { settings }, user } = useApp();
  const ownName = String(user.user_metadata?.full_name || user.user_metadata?.name || user.email?.split('@')[0] || 'Kasir').trim();
  const goods = sale.items.filter(line => !line.deliveryFee);
  const fee = sum(sale.items, line => (line.deliveryFee ? line.line : 0));
  const cashier = sale.cashierName || (sale.createdBy === user.id ? ownName : 'Kasir');
  return (
    <Box sx={{ fontSize: '0.8125rem', lineHeight: 1.45, overflowWrap: 'anywhere' }}>
      <Box sx={{ textAlign: 'center', whiteSpace: 'pre-line' }}>
        {settings.receiptLogoUrl && <Box component="img" src={settings.receiptLogoUrl} alt="" width={130} height={65} sx={{ objectFit: 'contain' }} />}
        <Box sx={{ fontWeight: 700, fontSize: '1.0625rem' }}>{settings.name}</Box>
        {settings.receiptTagline && <div>{settings.receiptTagline}</div>}
        {settings.receiptAddress && <div>{settings.receiptAddress}</div>}
        {settings.receiptPhone && <div>{settings.receiptPhone}</div>}
      </Box>
      <TearLine sx={{ my: 1.25 }} />
      {settings.receiptShowDate && <Row label="Tanggal" value={formatDate(sale.date, { day: '2-digit', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' })} />}
      {settings.receiptShowCashier && <Row label="Kasir" value={cashier} />}
      <Row label="No. transaksi" value={sale.id} />
      {sale.status === 'Dibatalkan' && <Row strong label="Status" value="Dibatalkan" />}
      {sale.status === 'Dibatalkan' && sale.reason && <Row label="Alasan" value={sale.reason} />}
      <TearLine sx={{ my: 1.25 }} />
      {goods.map((line, index) => (
        <Box key={index} sx={{ mb: 0.75 }}>
          <div>{line.name}</div>
          <Row label={`${number(line.qty)} x ${cash(line.price)}`} value={cash(line.line)} />
        </Box>
      ))}
      {goods.length > 0 && <TearLine sx={{ my: 1.25 }} />}
      {goods.length > 0 && <Row label="Subtotal" value={cash(sale.subtotal - fee)} />}
      {sale.discount > 0 && <Row label="Diskon" value={`-${cash(sale.discount)}`} />}
      {fee > 0 && <Row label="Ongkos kirim" value={cash(fee)} />}
      {sale.tax > 0 && <Row label="Pajak" value={cash(sale.tax)} />}
      <Row strong label="Total" value={cash(sale.total)} />
      <Row label={sale.method} value={cash(sale.received)} />
      {sale.method === 'Tunai' && <Row label="Kembalian" value={cash(sale.change)} />}
      {settings.receiptFooter && <Box sx={{ textAlign: 'center', whiteSpace: 'pre-line', mt: 2 }}>{settings.receiptFooter}</Box>}
    </Box>
  );
}

/** The delivery of a sale: undefined while unknown, null when there is none yet. */
function useSaleDelivery(sale, justPaid) {
  const { data: { settings } } = useApp();
  const [delivery, setDelivery] = useState(() => {
    if (sale.deliveryNumber) return { number: sale.deliveryNumber, status: 'waiting', canOpen: true };
    return justPaid && settings.customerLinks ? null : undefined;
  });
  const wanted = !justPaid && settings.customerLinks && sale.status === 'Selesai';
  useEffect(() => {
    if (!wanted) return undefined;
    let open = true;
    backend.getSaleDelivery(sale.dbId).then(found => { if (open) setDelivery(found); }, error => console.warn('Pengiriman transaksi ini belum bisa diperiksa.', error));
    return () => { open = false; };
  }, [wanted, sale.dbId]);
  return [delivery, setDelivery];
}

export function ReceiptDialog({ sale, justPaid, onClose }) {
  const { data: { settings }, notify } = useApp();
  const [delivery, setDelivery] = useSaleDelivery(sale, justPaid);
  const [filling, setFilling] = useState(false);
  const hasGoods = sale.items.some(line => !line.deliveryFee);
  const create = async form => {
    let number;
    try { number = await backend.createDelivery(sale.dbId, toRecord(form)); } catch (error) { throw new Error(deliveryErrorText(error)); }
    setDelivery({ number, status: 'waiting', canOpen: true });
    setFilling(false);
    notify(`Pengiriman ${number} dibuat.`);
  };
  return (
    <>
      <Dialog open onClose={onClose} maxWidth="xs" fullWidth aria-labelledby="receipt-title">
        <DialogTitle id="receipt-title">{justPaid ? 'Transaksi tersimpan' : 'Struk transaksi'}</DialogTitle>
        <DialogContent sx={{ bgcolor: 'background.default', py: '20px !important' }}>
          {delivery && <Typography role="status" sx={{ mb: 2 }}>{justPaid ? `Pengiriman ${delivery.number} dibuat dan menunggu pengantar.` : `Pengiriman ${delivery.number}, ${STATUS[delivery.status].toLowerCase()}.`}</Typography>}
          <ReceiptPaper sx={{ maxWidth: 320, mx: 'auto', px: 2.5, pt: 2.5 }}><Box sx={{ pb: 2 }}><Receipt sale={sale} /></Box></ReceiptPaper>
        </DialogContent>
        <DialogActions disableSpacing sx={{ pt: '16px !important', flexWrap: 'wrap', gap: 1.5, '& > button:not(.MuiButton-fullWidth)': { flex: { xs: 1, sm: 'none' }, px: { xs: 1, sm: 2 } } }}>
          {delivery?.canOpen && <Button fullWidth variant="contained" href={hrefFor('pengiriman', delivery.number)}>Proses pengiriman</Button>}
          {delivery === null && <Button fullWidth variant="outlined" onClick={() => setFilling(true)}>Buat pengiriman</Button>}
          <Button startIcon={<Print />} variant={justPaid || delivery?.canOpen ? 'outlined' : 'contained'} onClick={() => window.print()}>Cetak struk</Button>
          <Button variant={justPaid && !delivery ? 'contained' : 'text'} onClick={onClose}>{justPaid ? 'Transaksi baru' : 'Tutup'}</Button>
        </DialogActions>
      </Dialog>
      {filling && (
        <DeliveryForm
          title="Buat pengiriman" submitLabel="Buat pengiriman" initial={newDelivery(settings)} hasGoods={hasGoods} strict={!hasGoods}
          note="Transaksi ini sudah dibayar, jadi ongkir tidak bisa ditambahkan di sini."
          onSave={create} onClose={() => setFilling(false)}
        />
      )}
      {createPortal(<div className="print-only" aria-hidden="true"><Receipt sale={sale} /></div>, document.body)}
    </>
  );
}
