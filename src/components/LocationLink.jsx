import { useState } from 'react';
import Alert from '@mui/material/Alert';
import Button from '@mui/material/Button';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import WhatsApp from '@mui/icons-material/WhatsApp';
import { whatsappUrl } from '../lib/places.js';
import { customerLink } from '../lib/routes.js';

/** Makes a link that the customer opens to send their location. `onCreate` returns its token, which cannot be read again. */
export default function LocationLinkDialog({ delivery, shopName, onCreate, onClose }) {
  const [url, setUrl] = useState('');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  const [copied, setCopied] = useState('');
  const create = async () => {
    setBusy(true);
    setProblem('');
    try { setUrl(customerLink(await onCreate())); } catch (error) { setProblem(error.message); }
    setBusy(false);
  };
  const copy = async () => {
    try { await navigator.clipboard.writeText(url); setCopied('Tautan disalin.'); } catch { setCopied('Belum tersalin. Pilih tautannya, lalu salin sendiri.'); }
  };
  const message = `Halo, ini ${shopName}. Supaya pesanan ${delivery.number} sampai di tempat yang tepat, buka tautan ini di alamat tujuan lalu tekan "Kirim lokasi saya": ${url}`;
  return (
    <Dialog open onClose={busy ? undefined : onClose} maxWidth="xs" fullWidth aria-labelledby="customer-link-title">
      <DialogTitle id="customer-link-title">Minta titik ke pelanggan</DialogTitle>
      <DialogContent>
        {url ? (
          <TextField
            label="Tautan untuk pelanggan" value={url} helperText={copied || 'Berlaku 24 jam dan hanya sekali pakai.'} sx={{ mt: 1 }}
            onFocus={event => event.target.select()} slotProps={{ htmlInput: { readOnly: true }, formHelperText: { 'aria-live': 'polite' } }}
          />
        ) : (
          <>
            <Typography>{delivery.recipient} membuka tautan ini di HP tanpa akun, lalu mengirim titik lokasinya ke {delivery.number}.</Typography>
            <Typography sx={{ mt: 1.5, color: 'text.secondary' }}>
              Tautan berlaku 24 jam, hanya sekali pakai, dan berakhir saat kiriman berangkat.
              {delivery.link && ' Tautan yang dibuat sebelumnya tidak berlaku lagi.'}
              {delivery.place && ' Titik tujuan yang ada sekarang akan diganti.'}
            </Typography>
          </>
        )}
        {problem && <Alert severity="error" sx={{ mt: 2 }}>{problem}</Alert>}
      </DialogContent>
      {url ? (
        <DialogActions disableSpacing sx={{ flexWrap: 'wrap', gap: 1 }}>
          <Button fullWidth variant="contained" startIcon={<WhatsApp />} href={whatsappUrl(delivery.phone, message)} target="_blank" rel="noreferrer">Kirim lewat WhatsApp</Button>
          <Button onClick={onClose}>Tutup</Button>
          <Button variant="outlined" onClick={copy}>Salin tautan</Button>
        </DialogActions>
      ) : (
        <DialogActions>
          <Button onClick={onClose} disabled={busy}>Kembali</Button>
          <Button variant="contained" autoFocus loading={busy} onClick={create}>Buat tautan</Button>
        </DialogActions>
      )}
    </Dialog>
  );
}
