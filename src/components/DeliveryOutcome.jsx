import { useEffect, useState } from 'react';
import Alert from '@mui/material/Alert';
import Button from '@mui/material/Button';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';
import FormControlLabel from '@mui/material/FormControlLabel';
import Radio from '@mui/material/Radio';
import RadioGroup from '@mui/material/RadioGroup';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import { FAIL_REASONS } from '../lib/delivery.js';
import { number } from '../lib/format.js';
import { currentPoint } from '../lib/places.js';

const OTHER = 'Lainnya';

/** `onSubmit` returns false when a field shows the problem itself. */
export function OutcomeDialog({ title, note, submitLabel, color, onSubmit, onClose, children }) {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  const submit = async event => {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setProblem('');
    try {
      if ((await onSubmit()) === false) setBusy(false); else onClose();
    } catch (error) {
      setProblem(error.message);
      setBusy(false);
    }
  };
  return (
    <Dialog open onClose={busy ? undefined : onClose} maxWidth="xs" fullWidth aria-labelledby="outcome-title" slotProps={{ paper: { component: 'form', onSubmit: submit, noValidate: true } }}>
      <DialogTitle id="outcome-title">{title}</DialogTitle>
      <DialogContent>
        <Typography sx={{ mb: 2, color: 'text.secondary' }}>{note}</Typography>
        {children}
        {problem && <Alert severity="error" sx={{ mt: 2 }}>{problem}</Alert>}
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose} disabled={busy}>Kembali</Button>
        <Button type="submit" variant="contained" color={color} loading={busy}>{submitLabel}</Button>
      </DialogActions>
    </Dialog>
  );
}

export function DeliveredDialog({ delivery, onSave, onClose }) {
  const [name, setName] = useState('');
  const [problem, setProblem] = useState('');
  const [gps, setGps] = useState({});
  useEffect(() => {
    let open = true;
    currentPoint().then(point => { if (open) setGps({ point }); }, error => { if (open) setGps({ problem: error.message }); });
    return () => { open = false; };
  }, []);
  const submit = async () => {
    if (!name.trim()) { setProblem('Isi nama orang yang menerima.'); return false; }
    return onSave({ receivedBy: name.trim(), point: gps.point });
  };
  return (
    <OutcomeDialog title="Kiriman sudah diterima?" note={`${delivery.number} untuk ${delivery.recipient}.`} submitLabel="Selesaikan" onSubmit={submit} onClose={onClose}>
      <TextField
        autoFocus required label="Diterima oleh" value={name} onChange={event => { setName(event.target.value); setProblem(''); }}
        error={!!problem} helperText={problem || 'Nama orang yang menerima barang, misalnya satpam atau tetangga.'} slotProps={{ htmlInput: { maxLength: 120, autoComplete: 'off' } }}
      />
      <Typography variant="body2" aria-live="polite" sx={{ mt: 2, color: 'text.secondary' }}>
        {gps.point ? `Titik penyerahan ikut disimpan, akurasi sekitar ${number(gps.point.accuracy)} meter.`
          : gps.problem ? `Titik penyerahan tidak ikut disimpan. ${gps.problem}` : 'Mencari titik penyerahan. Anda bisa menyimpan tanpa menunggu.'}
      </Typography>
    </OutcomeDialog>
  );
}

export function FailedDialog({ delivery, onSave, onClose }) {
  const [reason, setReason] = useState('');
  const [detail, setDetail] = useState('');
  const submit = async () => {
    if (!reason) throw new Error('Pilih alasan gagal diantar.');
    if (reason === OTHER && !detail.trim()) throw new Error('Terangkan alasannya.');
    await onSave({ reason: reason === OTHER ? detail.trim() : reason });
  };
  return (
    <OutcomeDialog title="Gagal diantar?" note={`${delivery.number} untuk ${delivery.recipient}. Kiriman bisa dikirim ulang nanti.`} submitLabel="Tandai gagal" color="error" onSubmit={submit} onClose={onClose}>
      <RadioGroup aria-label="Alasan gagal diantar" value={reason} onChange={event => setReason(event.target.value)}>
        {[...FAIL_REASONS, OTHER].map(option => <FormControlLabel key={option} value={option} control={<Radio />} label={option} sx={{ minHeight: 44 }} />)}
      </RadioGroup>
      {reason === OTHER && <TextField autoFocus required label="Alasan" value={detail} onChange={event => setDetail(event.target.value)} sx={{ mt: 1 }} slotProps={{ htmlInput: { maxLength: 200 } }} />}
    </OutcomeDialog>
  );
}
