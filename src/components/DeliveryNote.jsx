import { createPortal } from 'react-dom';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';
import Print from '@mui/icons-material/Print';
import { useApp } from '../app-context.js';
import { formatDateTime, number } from '../lib/format.js';
import { ReceiptPaper, TearLine } from './Paper.jsx';

const Field = ({ label, children }) => <Box sx={{ mb: 0.75 }}><Box sx={{ fontWeight: 700 }}>{label}</Box><Box sx={{ whiteSpace: 'pre-line' }}>{children}</Box></Box>;
const Signature = ({ label, name }) => (
  <Box sx={{ flex: 1, minWidth: 0, textAlign: 'center', breakInside: 'avoid' }}>
    <div>{label}</div>
    <Box sx={{ height: 64, borderBottom: '1px solid' }} />
    <Box sx={{ minHeight: '1.45em' }}>{name}</Box>
  </Box>
);

/** The paper that travels with the goods. It never shows a price. */
function Note({ delivery }) {
  const { data: { settings } } = useApp();
  return (
    <Box sx={{ fontSize: '0.8125rem', lineHeight: 1.45, overflowWrap: 'anywhere' }}>
      <Box sx={{ textAlign: 'center' }}>
        <Box sx={{ fontWeight: 700, fontSize: '1.0625rem' }}>Surat jalan</Box>
        <div>{delivery.number}</div>
        <div>{formatDateTime(delivery.createdAt)}</div>
      </Box>
      <TearLine sx={{ my: 1.25 }} />
      <Field label="Pengirim">{[settings.name, settings.receiptAddress, settings.receiptPhone].filter(Boolean).join('\n')}</Field>
      {delivery.pickup && <Field label="Diambil di">{delivery.pickup.address}</Field>}
      <Field label="Penerima">{[delivery.recipient, delivery.phone, delivery.address, delivery.landmark && `Patokan: ${delivery.landmark}`].filter(Boolean).join('\n')}</Field>
      <TearLine sx={{ my: 1.25 }} />
      <Field label="Isi kiriman">
        {delivery.items.map((line, index) => <div key={index}>{number(line.qty)} {line.unit} {line.name}</div>)}
        {delivery.contents}
      </Field>
      {delivery.note && <Field label="Catatan">{delivery.note}</Field>}
      <TearLine sx={{ my: 1.25 }} />
      <Box sx={{ display: 'flex', gap: 2, breakInside: 'avoid' }}>
        <Signature label="Pengantar" name={delivery.courierName} />
        <Signature label="Penerima" name={delivery.receivedBy} />
      </Box>
    </Box>
  );
}

export default function DeliveryNote({ delivery, onClose }) {
  return (
    <>
      <Dialog open onClose={onClose} maxWidth="xs" fullWidth aria-labelledby="note-title">
        <DialogTitle id="note-title">Surat jalan</DialogTitle>
        <DialogContent sx={{ bgcolor: 'background.default', py: '20px !important' }}>
          <ReceiptPaper sx={{ maxWidth: 320, mx: 'auto', px: 2.5, pt: 2.5 }}><Box sx={{ pb: 2 }}><Note delivery={delivery} /></Box></ReceiptPaper>
        </DialogContent>
        <DialogActions sx={{ pt: '16px !important' }}>
          <Button onClick={onClose}>Tutup</Button>
          <Button startIcon={<Print />} variant="contained" onClick={() => window.print()}>Cetak surat jalan</Button>
        </DialogActions>
      </Dialog>
      {createPortal(<div className="print-only" aria-hidden="true"><Note delivery={delivery} /></div>, document.body)}
    </>
  );
}
