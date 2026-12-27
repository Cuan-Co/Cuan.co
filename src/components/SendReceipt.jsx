import { useState } from 'react';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import WhatsApp from '@mui/icons-material/WhatsApp';
import { backend } from '#backend';
import { useApp } from '../app-context.js';
import { whatsappUrl } from '../lib/places.js';
import { longDate, mobileNumber, receiptContent, receiptMessage } from '../lib/receipt.js';

const NUMBER_PROBLEM = 'Nomor WhatsApp belum benar. Contoh: 0812 3456 7890.';

/** The number and the PDF link of one receipt. The number is only kept here, so it is gone when the dialog closes. */
export function useSendReceipt(sale) {
  const { business, data: { settings }, user } = useApp();
  const [phone, setPhone] = useState('');
  const [link, setLink] = useState({ status: 'idle' });
  const [opened, setOpened] = useState(false);

  // The link is made before WhatsApp is needed, because browsers block a window that opens after waiting.
  const prepare = async () => {
    setLink({ status: 'busy' });
    try {
      const { createReceiptFile } = await import('../report/receipt.js');
      const file = await createReceiptFile(receiptContent(sale, settings, user), settings.receiptLogoUrl);
      setLink({ status: 'ready', ...await backend.shareReceipt(business.id, sale, file) });
    } catch (error) {
      console.error(error);
      setLink({ status: 'failed' });
    }
  };

  const digits = mobileNumber(phone);
  const message = link.status === 'ready' ? receiptMessage(sale, settings.name, link) : '';
  return {
    phone, setPhone, digits, link, message, prepare, opened, markOpened: () => setOpened(true),
    active: link.status !== 'idle',
    href: digits && message ? whatsappUrl(digits, message) : ''
  };
}

export function SendReceiptForm({ send }) {
  const { phone, setPhone, digits, link, message, href, opened, markOpened } = send;
  const [checked, setChecked] = useState(false);
  const [copied, setCopied] = useState('');
  const problem = checked && !digits;
  const copy = async () => {
    try { await navigator.clipboard.writeText(message); setCopied('Pesan disalin.'); } catch { setCopied('Pesan belum tersalin. Coba lagi.'); }
  };
  const submit = event => {
    event.preventDefault();
    setChecked(true);
    if (!href) return;
    window.open(href, '_blank', 'noopener,noreferrer');
    markOpened();
  };
  const progress = {
    busy: 'Menyiapkan link struk...',
    ready: `Link struk siap, berlaku sampai ${longDate(link.expiresAt || Date.now())}.`
  }[link.status];
  return (
    <Box component="form" noValidate onSubmit={submit} sx={{ mb: 2.5 }}>
      <TextField
        autoFocus required type="tel" label="Nomor WhatsApp pelanggan" value={phone} error={problem}
        helperText={problem ? NUMBER_PROBLEM : 'Contoh: 0812 3456 7890'}
        onChange={event => { setPhone(event.target.value); setChecked(false); }} onBlur={() => setChecked(phone.trim() !== '')}
        slotProps={{ htmlInput: { inputMode: 'tel', autoComplete: 'off' }, input: { sx: { bgcolor: 'background.paper' } }, formHelperText: { 'aria-live': 'polite' } }}
      />
      <Typography role="status" sx={{ mt: 1.5 }}>
        {opened ? 'Struk baru terkirim setelah Anda menekan kirim di WhatsApp.' : progress}
      </Typography>
      {link.status === 'failed' && <Alert severity="error">Link struk belum bisa dibuat. Coba lagi atau cetak struk.</Alert>}
      {link.status === 'ready' && (
        <Stack direction="row" sx={{ alignItems: 'center', flexWrap: 'wrap', columnGap: 1, ml: -1.25 }}>
          <Button size="small" href={link.url} target="_blank" rel="noreferrer">Lihat PDF</Button>
          <Button size="small" onClick={copy}>Salin pesan</Button>
          <Typography component="span" variant="body2" role="status">{copied}</Typography>
        </Stack>
      )}
      <Typography variant="body2" sx={{ color: 'text.secondary', mt: 1 }}>
        Kirim dari WhatsApp Business usaha. Periksa akun yang terbuka di perangkat ini, lalu tekan kirim di sana.
      </Typography>
    </Box>
  );
}

/** Opens the form, then WhatsApp once the number and the link are ready, or retries a link that failed. */
export function SendReceiptButton({ send, primary }) {
  const { link, href, opened, prepare, markOpened } = send;
  if (link.status === 'failed') return <Button fullWidth variant="contained" onClick={prepare}>Coba lagi</Button>;
  const look = { fullWidth: true, variant: primary ? 'contained' : 'outlined', startIcon: <WhatsApp /> };
  if (link.status === 'idle') return <Button {...look} onClick={prepare}>Kirim WhatsApp</Button>;
  if (!href) return <Button {...look} disabled>Buka WhatsApp</Button>;
  return <Button {...look} href={href} target="_blank" rel="noreferrer" onClick={markOpened}>{opened ? 'Buka WhatsApp lagi' : 'Buka WhatsApp'}</Button>;
}
