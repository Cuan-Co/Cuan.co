import { useState } from 'react';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogContentText from '@mui/material/DialogContentText';
import DialogTitle from '@mui/material/DialogTitle';
import TextField from '@mui/material/TextField';
import { backend } from '#backend';
import { useApp } from '../app-context.js';
import { explain } from '../lib/books.js';
import { BooksGate, useLoaded } from './Books.jsx';

function CodesForm({ accounts, onClose }) {
  const { business, notify } = useApp();
  const [codes, setCodes] = useState(() => Object.fromEntries(accounts.map(account => [account.key, account.code])));
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  const submit = async event => {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setProblem('');
    try {
      const filled = Object.entries(codes).map(([key, code]) => [key, code.trim()]).filter(([, code]) => code);
      await backend.saveAccountCodes(business.id, Object.fromEntries(filled));
      notify('Kode akun tersimpan.');
      onClose();
    } catch (error) {
      setProblem(explain(error, 'Kode akun belum tersimpan. Periksa koneksi internet, lalu coba lagi.'));
      setBusy(false);
    }
  };
  return (
    <form noValidate onSubmit={submit} style={{ display: 'contents' }}>
      <DialogContent>
        <DialogContentText sx={{ mb: 2 }}>Samakan dengan kode di aplikasi akuntan. Kosongkan untuk memakai kode bawaan. Saldo tidak berubah.</DialogContentText>
        <Box sx={{ display: 'grid', gridTemplateColumns: { xs: 'minmax(0, 1fr)', sm: 'repeat(2, minmax(0, 1fr))' }, gap: 2 }}>
          {accounts.map(account => (
            <TextField
              key={account.key} label={account.name} value={codes[account.key]}
              onChange={event => setCodes(previous => ({ ...previous, [account.key]: event.target.value }))}
              slotProps={{ htmlInput: { maxLength: 20, autoComplete: 'off' } }}
            />
          ))}
        </Box>
      </DialogContent>
      {problem && <Alert severity="error" sx={{ mx: 3, mt: 1 }}>{problem}</Alert>}
      <DialogActions>
        <Button onClick={onClose} disabled={busy}>Batal</Button>
        <Button type="submit" variant="contained" loading={busy}>Simpan kode akun</Button>
      </DialogActions>
    </form>
  );
}

function CodesDialog({ onClose }) {
  const state = useLoaded(backend.listAccounts);
  return (
    <Dialog open onClose={onClose} maxWidth="sm" fullWidth>
      <DialogTitle>Kode akun</DialogTitle>
      {state.books ? <CodesForm accounts={state.books} onClose={onClose} /> : (
        <>
          <DialogContent><BooksGate state={state}>{() => null}</BooksGate></DialogContent>
          <DialogActions><Button onClick={onClose}>Tutup</Button></DialogActions>
        </>
      )}
    </Dialog>
  );
}

export default function AccountCodes() {
  const [open, setOpen] = useState(false);
  return (
    <div>
      <Button variant="outlined" onClick={() => setOpen(true)}>Ubah kode akun</Button>
      {open && <CodesDialog onClose={() => setOpen(false)} />}
    </div>
  );
}
