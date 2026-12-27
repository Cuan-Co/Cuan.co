import { useState } from 'react';
import Alert from '@mui/material/Alert';
import Button from '@mui/material/Button';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import useMediaQuery from '@mui/material/useMediaQuery';
import { useApp } from '../app-context.js';
import { farFromShop, formProblems, lengthText } from '../lib/delivery.js';
import { readPlace } from '../lib/places.js';
import { ConfirmDialog, MoneyField } from './common.jsx';
import PlaceField from './PlaceField.jsx';

/** `strict` requires a description and a fee when `hasGoods` is false. Without it, goods may still be added. */
export default function DeliveryForm({ title, note, submitLabel, initial, hasGoods, withFee = false, strict = false, onSave, onClose }) {
  const { data: { settings } } = useApp();
  const phone = useMediaQuery('(max-width: 599.95px)');
  const [form, setForm] = useState(initial);
  const [tried, setTried] = useState(strict);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  const [confirming, setConfirming] = useState(false);
  const place = readPlace(form.place);
  const problems = formProblems(form, { withGoods: hasGoods || !strict, withFee });
  const [focus] = useState((strict && Object.keys(problems)[0]) || 'recipient');
  const set = name => value => setForm(previous => ({ ...previous, [name]: value }));
  const shown = (name, hint = '') => ({ name, autoFocus: name === focus, error: tried && !!problems[name], helperText: (tried && problems[name]) || hint });
  const text = (name, label, max, extra, hint) => (
    <TextField
      label={label} value={form[name]} onChange={event => set(name)(event.target.value)} {...extra} {...shown(name, hint)}
      slotProps={{ htmlInput: { maxLength: max, autoComplete: 'off' } }}
    />
  );
  const submit = async event => {
    event.preventDefault();
    if (busy) return;
    const [first] = Object.keys(problems);
    if (first) {
      setTried(true);
      event.currentTarget.elements[first]?.focus();
      return;
    }
    if (form.place !== initial.place && farFromShop(place, settings.shopPlace)) { setConfirming(true); return; }
    setBusy(true);
    setProblem('');
    try {
      await onSave(form);
    } catch (error) {
      setProblem(error.message || 'Data kirim belum tersimpan. Coba lagi.');
      setBusy(false);
    }
  };
  return (
    <>
      <Dialog open onClose={busy ? undefined : onClose} fullScreen={phone} maxWidth="sm" fullWidth aria-labelledby="delivery-title" slotProps={{ paper: { component: 'form', onSubmit: submit, noValidate: true } }}>
        <DialogTitle id="delivery-title">{title}</DialogTitle>
        <DialogContent>
          <Stack sx={{ gap: 2, pt: 1 }}>
            {note && <Typography sx={{ color: 'text.secondary' }}>{note}</Typography>}
            <Stack direction={{ xs: 'column', sm: 'row' }} sx={{ gap: 2 }}>
              {text('recipient', 'Nama penerima', 120, { required: true })}
              {text('phone', 'Nomor telepon', 20, { required: true, type: 'tel' })}
            </Stack>
            {text('address', 'Alamat tujuan', 300, { required: true, multiline: true, minRows: 2 })}
            <PlaceField label="Titik tujuan (opsional)" name="place" value={form.place} onChange={set('place')} />
            {text('landmark', 'Patokan (opsional)', 200)}
            {text('note', 'Catatan untuk pengantar (opsional)', 300, { multiline: true })}
            {!hasGoods && text('contents', 'Isi kiriman', 300, { required: strict }, 'Wajib jika tidak ada barang dari katalog, misalnya 1 dus dokumen.')}
            {withFee && <MoneyField required label="Ongkos kirim" value={form.fee} onChange={set('fee')} {...shown('fee', 'Tulis 0 untuk gratis ongkir. Diskon tidak memotong ongkir.')} />}
          </Stack>
          {problem && <Alert severity="error" sx={{ mt: 2 }}>{problem}</Alert>}
        </DialogContent>
        <DialogActions>
          <Button onClick={onClose} disabled={busy}>Batal</Button>
          <Button type="submit" variant="contained" loading={busy}>{submitLabel}</Button>
        </DialogActions>
      </Dialog>
      {confirming && (
        <ConfirmDialog title="Titik tujuan jauh dari toko" confirmLabel="Titik sudah benar" cancelLabel="Periksa lagi" color="primary" onConfirm={() => onSave(form)} onClose={() => setConfirming(false)}>
          Jaraknya {lengthText(farFromShop(place, settings.shopPlace))} garis lurus. Pastikan titiknya tidak salah tempel.
        </ConfirmDialog>
      )}
    </>
  );
}
