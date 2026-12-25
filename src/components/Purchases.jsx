import { useState } from 'react';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';
import TablePagination from '@mui/material/TablePagination';
import TextField from '@mui/material/TextField';
import { backend } from '#backend';
import { useApp } from '../app-context.js';
import { averageCost, PAY_FROM } from '../lib/books.js';
import { cash, formatDateTime, number } from '../lib/format.js';
import { BooksGate, Choice, RecordRow, useBooks } from './Books.jsx';
import { ConfirmDialog, EmptyState, MoneyField, Panel } from './common.jsx';
import { LedgerRow } from './Paper.jsx';

const PAGE_SIZE = 25;

export function PurchaseDialog({ item, onClose }) {
  const { business, notify, refresh } = useApp();
  const [form, setForm] = useState({ quantity: '', total: '', method: 'cash' });
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  const set = name => value => setForm(previous => ({ ...previous, [name]: value }));
  const quantity = Number(form.quantity);
  const errors = {
    quantity: Number.isInteger(quantity) && quantity > 0 ? '' : 'Isi angka bulat di atas nol.',
    total: form.total === '' ? 'Harga total wajib diisi.' : ''
  };
  const ready = !errors.quantity && !errors.total;
  const show = name => ({ error: tried && !!errors[name], helperText: tried ? errors[name] : '' });

  const submit = async event => {
    event.preventDefault();
    setTried(true);
    if (!ready || busy) return;
    setBusy(true);
    setProblem('');
    try {
      await backend.recordPurchase(business.id, { itemId: item.id, quantity, total: Number(form.total), method: form.method });
    } catch (error) {
      setProblem(error.message || 'Pembelian gagal disimpan.');
      setBusy(false);
      return;
    }
    notify('Pembelian dicatat. Stok bertambah.');
    await refresh().catch(() => notify('Pembelian tersimpan, tetapi daftar belum diperbarui. Muat ulang aplikasi.', 'error'));
    onClose();
  };
  return (
    <Dialog open onClose={busy ? undefined : onClose} maxWidth="xs" fullWidth aria-labelledby="purchase-title" slotProps={{ paper: { component: 'form', onSubmit: submit, noValidate: true } }}>
      <DialogTitle id="purchase-title">Beli stok {item.name}</DialogTitle>
      <DialogContent sx={{ display: 'grid', gap: 2, pt: '8px !important' }}>
        <TextField autoFocus required type="number" label={`Jumlah (${item.unit})`} value={form.quantity} onChange={event => set('quantity')(event.target.value)} {...show('quantity')} slotProps={{ htmlInput: { min: 1, step: 1 } }} />
        <MoneyField required label="Harga total" value={form.total} onChange={set('total')} {...show('total')} />
        <Choice label="Dibayar dengan" options={PAY_FROM} value={form.method} onChange={set('method')} />
        <div>
          <LedgerRow label="Stok" value={`${number(item.stock)} menjadi ${ready ? number(item.stock + quantity) : '...'}`} />
          <LedgerRow label="Modal per unit" value={`${cash(item.cost)} menjadi ${ready ? cash(averageCost(item, quantity, Number(form.total))) : '...'}`} />
        </div>
        {problem && <Alert severity="error">{problem}</Alert>}
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose} disabled={busy}>Batal</Button>
        <Button type="submit" variant="contained" loading={busy}>Simpan pembelian</Button>
      </DialogActions>
    </Dialog>
  );
}

export default function PurchaseHistory({ onShowCatalogue }) {
  const { notify, refresh } = useApp();
  const state = useBooks();
  const [page, setPage] = useState(0);
  const [cancelling, setCancelling] = useState(null);
  const cancel = async reason => {
    await backend.cancelPurchase(cancelling.id, reason);
    notify('Pembelian dibatalkan. Stok berkurang.');
    await Promise.all([state.reload(), refresh().catch(() => notify('Pembelian dibatalkan, tetapi stok di layar belum diperbarui. Muat ulang aplikasi.', 'error'))]);
  };
  return (
    <Panel>
      <BooksGate state={state}>
        {({ opening, purchases }) => (purchases.length ? (
          <>
            <Box component="ul" sx={{ listStyle: 'none', m: 0, p: 0 }}>
              {purchases.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE).map(row => (
                <RecordRow
                  key={row.id} row={row} title={`${row.name}, ${number(row.quantity)} ${row.unit}`} amount={cash(row.total)}
                  details={`${formatDateTime(row.date)}, ${PAY_FROM[row.method]}`} cancelLabel={`Batalkan pembelian ${row.number}`}
                  onCancel={opening && row.date <= opening.date ? null : () => setCancelling(row)}
                />
              ))}
            </Box>
            {purchases.length > PAGE_SIZE && <TablePagination component="div" count={purchases.length} page={page} rowsPerPage={PAGE_SIZE} rowsPerPageOptions={[]} onPageChange={(_event, next) => setPage(next)} />}
          </>
        ) : (
          <EmptyState title="Belum ada pembelian" action={<Button variant="outlined" onClick={onShowCatalogue}>Buka katalog</Button>}>Pilih Beli stok pada barang di katalog untuk mencatat pembelian pertama.</EmptyState>
        ))}
      </BooksGate>
      {cancelling && (
        <ConfirmDialog title="Batalkan pembelian?" confirmLabel="Batalkan pembelian" cancelLabel="Kembali" reasonLabel="Alasan pembatalan" onConfirm={cancel} onClose={() => setCancelling(null)}>
          Stok {cancelling.name} berkurang {number(cancelling.quantity)} {cancelling.unit}. {cancelling.method === 'payable' ? 'Utang' : 'Uang'} {cash(cancelling.total)} dikembalikan ke catatan.
        </ConfirmDialog>
      )}
    </Panel>
  );
}
