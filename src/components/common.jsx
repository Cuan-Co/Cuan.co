import { useId, useState } from 'react';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogContentText from '@mui/material/DialogContentText';
import DialogTitle from '@mui/material/DialogTitle';
import InputAdornment from '@mui/material/InputAdornment';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import { number } from '../lib/format.js';

export function PageHeader({ title, note, children }) {
  return (
    <Stack direction="row" sx={{ justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 1.5, mb: 2.5 }}>
      <Box>
        <Typography variant="h1">{title}</Typography>
        {note && <Typography variant="body2" sx={{ color: 'text.secondary', mt: 0.25 }}>{note}</Typography>}
      </Box>
      {children}
    </Stack>
  );
}

export function Section({ title, action, children, sx }) {
  const id = useId();
  return (
    <Box component="section" aria-labelledby={id} sx={sx}>
      <Stack direction="row" sx={{ justifyContent: 'space-between', alignItems: 'center', gap: 2, minHeight: 44, mb: 0.5 }}>
        <Typography variant="h2" id={id}>{title}</Typography>
        {action}
      </Stack>
      {children}
    </Box>
  );
}

export const Panel = ({ sx, ...props }) => (
  <Box {...props} sx={{ bgcolor: 'background.paper', border: 1, borderColor: 'divider', borderRadius: 1, ...sx }} />
);

export function EmptyState({ title, children, action }) {
  return (
    <Box sx={{ py: 5, px: 2, textAlign: 'center' }}>
      <Typography sx={{ fontWeight: 600 }}>{title}</Typography>
      {children && <Typography variant="body2" sx={{ color: 'text.secondary', mt: 0.5 }}>{children}</Typography>}
      {action && <Box sx={{ mt: 2 }}>{action}</Box>}
    </Box>
  );
}

const digits = text => text.replace(/\D/g, '');

/** Whole-rupiah input. Shows 25.000 while the value stays a plain string of digits. */
export function MoneyField({ value, onChange, slotProps, ...props }) {
  const text = digits(String(typeof value === 'number' ? Math.round(value) : value ?? ''));
  return (
    <TextField
      {...props}
      value={text === '' ? '' : number(text)}
      onChange={event => onChange(digits(event.target.value).slice(0, 12))}
      slotProps={{
        ...slotProps,
        input: { startAdornment: <InputAdornment position="start">Rp</InputAdornment>, ...slotProps?.input },
        htmlInput: { inputMode: 'numeric', autoComplete: 'off', ...slotProps?.htmlInput }
      }}
    />
  );
}

/** Percentage input with up to two decimals. Shows 12,5 while the value stays the string "12.5". */
export function PercentField({ value, onChange, slotProps, ...props }) {
  return (
    <TextField
      {...props}
      value={String(value).replace('.', ',')}
      onChange={event => {
        const text = event.target.value.replace(/[^\d.,]/g, '').replace(',', '.');
        if (/^\d{0,3}(\.\d{0,2})?$/.test(text)) onChange(text);
      }}
      slotProps={{
        ...slotProps,
        input: { endAdornment: <InputAdornment position="end">%</InputAdornment>, ...slotProps?.input },
        htmlInput: { inputMode: 'decimal', autoComplete: 'off', ...slotProps?.htmlInput }
      }}
    />
  );
}

export function DateRange({ from, to, onChange, latest, disabled }) {
  const field = (label, name, value, limits) => (
    <TextField
      type="date" label={label} value={value} disabled={disabled} fullWidth={false} sx={{ flex: { xs: 1, sm: '0 0 170px' }, minWidth: 0 }}
      onChange={event => { if (event.target.value) onChange({ from, to, [name]: event.target.value }); }}
      slotProps={{ inputLabel: { shrink: true }, htmlInput: limits }}
    />
  );
  return (
    <Stack direction="row" sx={{ gap: 1.5, width: { xs: '100%', sm: 'auto' } }}>
      {field('Dari', 'from', from, { max: to })}
      {field('Sampai', 'to', to, { min: from, max: latest })}
    </Stack>
  );
}

/** Confirmation that stays open, with the error shown, when the action fails. */
export function ConfirmDialog({ title, children, confirmLabel, cancelLabel = 'Batal', color = 'error', onConfirm, onClose, reasonLabel }) {
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  const submit = async event => {
    event.preventDefault();
    if (reasonLabel && !reason.trim()) { setProblem(`${reasonLabel} wajib diisi.`); return; }
    setBusy(true);
    setProblem('');
    try {
      await onConfirm(reason.trim());
      onClose();
    } catch (error) {
      setProblem(error.message || 'Perubahan belum tersimpan. Coba lagi.');
      setBusy(false);
    }
  };
  return (
    <Dialog
      open onClose={busy ? undefined : onClose} maxWidth="xs" fullWidth
      slotProps={{ paper: { component: 'form', onSubmit: submit, noValidate: true } }}
    >
      <DialogTitle>{title}</DialogTitle>
      <DialogContent>
        <DialogContentText component="div">{children}</DialogContentText>
        {reasonLabel && (
          <TextField
            autoFocus required label={reasonLabel} value={reason} sx={{ mt: 2 }}
            onChange={event => setReason(event.target.value)} slotProps={{ htmlInput: { maxLength: 200 } }}
          />
        )}
        {problem && <Alert severity="error" sx={{ mt: 2 }}>{problem}</Alert>}
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose} disabled={busy}>{cancelLabel}</Button>
        <Button type="submit" variant="contained" color={color} loading={busy}>{confirmLabel}</Button>
      </DialogActions>
    </Dialog>
  );
}
