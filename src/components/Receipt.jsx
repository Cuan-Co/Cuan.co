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
import { receiptContent } from '../lib/receipt.js';
import { hrefFor } from '../lib/routes.js';
import DeliveryForm from './DeliveryForm.jsx';
import { ReceiptPaper, TearLine } from './Paper.jsx';
import { SendReceiptButton, SendReceiptForm, useSendReceipt } from './SendReceipt.jsx';

const Row = ({ label, value, strong }) => (
  <Box sx={{ display: 'flex', justifyContent: 'space-between', gap: 1.5, py: 0.25, fontWeight: strong ? 700 : 400, fontSize: strong ? '1.0625rem' : 'inherit' }}>
    <Box component="span" sx={{ flex: 'none' }}>{label}</Box><Box component="span" sx={{ textAlign: 'right' }}>{value}</Box>
  </Box>
);

export function Receipt({ sale }) {
  const { data: { settings }, user } = useApp();
  const { shop, header, facts, goods, totals, footer } = receiptContent(sale, settings, user);
  return (
    <Box sx={{ fontSize: '0.8125rem', lineHeight: 1.45, overflowWrap: 'anywhere' }}>
      <Box sx={{ textAlign: 'center', whiteSpace: 'pre-line' }}>
        {settings.receiptLogoUrl && <Box component="img" src={settings.receiptLogoUrl} alt="" width={130} height={65} sx={{ objectFit: 'contain' }} />}
        <Box sx={{ fontWeight: 700, fontSize: '1.0625rem' }}>{shop}</Box>
        {header.map((text, index) => <div key={index}>{text}</div>)}
      </Box>
      <TearLine sx={{ my: 1.25 }} />
      {facts.map(fact => <Row key={fact.label} {...fact} />)}
      <TearLine sx={{ my: 1.25 }} />
      {goods.map(({ name, ...line }, index) => (
        <Box key={index} sx={{ mb: 0.75 }}>
          <div>{name}</div>
          <Row {...line} />
        </Box>
      ))}
      {goods.length > 0 && <TearLine sx={{ my: 1.25 }} />}
      {totals.map(line => <Row key={line.label} {...line} />)}
      {footer && <Box sx={{ textAlign: 'center', whiteSpace: 'pre-line', mt: 2 }}>{footer}</Box>}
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
  const send = useSendReceipt(sale);
  // One filled button at a time: the step the cashier most likely takes next.
  const next = send.active && !send.opened ? 'send' : delivery?.canOpen ? 'deliver' : justPaid ? 'close' : 'print';
  const look = step => (next === step ? 'contained' : 'outlined');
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
          {send.active && <SendReceiptForm send={send} />}
          <ReceiptPaper sx={{ maxWidth: 320, mx: 'auto', px: 2.5, pt: 2.5 }}><Box sx={{ pb: 2 }}><Receipt sale={sale} /></Box></ReceiptPaper>
        </DialogContent>
        <DialogActions disableSpacing sx={{ pt: '16px !important', flexWrap: 'wrap', gap: 1.5, '& > button:not(.MuiButton-fullWidth)': { flex: { xs: 1, sm: 'none' }, px: { xs: 1, sm: 2 } } }}>
          {delivery?.canOpen && <Button fullWidth variant={look('deliver')} href={hrefFor('pengiriman', delivery.number)}>Proses pengiriman</Button>}
          {delivery === null && <Button fullWidth variant="outlined" onClick={() => setFilling(true)}>Buat pengiriman</Button>}
          <SendReceiptButton send={send} primary={next === 'send'} />
          <Button startIcon={<Print />} variant={look('print')} onClick={() => window.print()}>Cetak struk</Button>
          <Button variant={next === 'close' ? 'contained' : 'text'} onClick={onClose}>{justPaid ? 'Transaksi baru' : 'Tutup'}</Button>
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
