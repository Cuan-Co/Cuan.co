import { useState } from 'react';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import ListSubheader from '@mui/material/ListSubheader';
import MenuItem from '@mui/material/MenuItem';
import Stack from '@mui/material/Stack';
import TablePagination from '@mui/material/TablePagination';
import TextField from '@mui/material/TextField';
import { backend } from '#backend';
import { useApp } from '../app-context.js';
import { ENTRY_KINDS, openingDay, outstanding, OWED, PAY_FROM } from '../lib/books.js';
import { cash, formatDate, today } from '../lib/format.js';
import { hrefFor } from '../lib/routes.js';
import { BooksGate, Choice, RecordRow } from './Books.jsx';
import { ConfirmDialog, EmptyState, MoneyField, Panel, Section } from './common.jsx';
import { AssetKindFields, monthsProblem } from './OpeningBalance.jsx';
import { LedgerRow } from './Paper.jsx';

const PAGE_SIZE = 25;
const GROUPS = {
  Pemilik: ['capital_in', 'owner_draw'],
  'Utang dan piutang': ['pay_payable', 'receive_receivable', 'loan_in', 'loan_repay', 'pay_tax'],
  'Uang dan aset': ['transfer', 'buy_asset', 'cash_over', 'cash_short']
};
const { payable: _onCredit, ...MONEY } = PAY_FROM;
const TRANSFERS = { cash: 'Tunai ke bank', non_cash: 'Bank ke tunai' };
const PURPOSES = { stock: 'Stok', asset: 'Aset tetap' };
const blank = () => ({ kind: '', date: today(), amount: '', account: 'cash', description: '', purpose: 'stock', assetKind: '', months: '' });

function EntryForm({ books, reload }) {
  const { business, notify } = useApp();
  const [form, setForm] = useState(blank);
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  const set = name => value => setForm(previous => ({ ...previous, [name]: value }));
  const kind = ENTRY_KINDS[form.kind];
  const isAsset = form.kind === 'buy_asset';
  const left = kind?.owed ? outstanding(books)[kind.owed] : null;
  const start = openingDay(books.opening);
  const errors = {
    kind: kind ? '' : 'Pilih jenis catatan.',
    amount: !(Number(form.amount) > 0) ? 'Nominal harus lebih dari nol.' : left !== null && Number(form.amount) > left ? `Melebihi sisa ${OWED[kind.owed].toLowerCase()}.` : '',
    description: form.description.trim() ? '' : `${isAsset ? 'Nama aset' : 'Keterangan'} wajib diisi.`,
    date: form.date >= start && form.date <= today() ? '' : `Pilih tanggal dari ${formatDate(start)} sampai hari ini.`,
    asset: isAsset && (!form.assetKind || monthsProblem(form.months))
  };
  const show = (name, hint = '') => ({ error: tried && !!errors[name], helperText: (tried && errors[name]) || hint });

  const submit = async event => {
    event.preventDefault();
    setTried(true);
    if (Object.values(errors).some(Boolean) || busy) return;
    setBusy(true);
    setProblem('');
    try {
      await backend.recordEntry(business.id, { ...form, amount: Number(form.amount), description: form.description.trim(), months: Number(form.months) });
      setForm(blank());
      setTried(false);
      notify('Catatan disimpan.');
      await reload();
    } catch (error) {
      setProblem(error.message || 'Catatan gagal disimpan.');
    }
    setBusy(false);
  };
  return (
    <Stack component="form" noValidate onSubmit={submit} sx={{ gap: 2 }}>
      <TextField
        select required label="Jenis catatan" value={form.kind} {...show('kind', kind?.help)}
        onChange={event => setForm(previous => ({ ...previous, kind: event.target.value, account: previous.account === 'payable' ? 'cash' : previous.account }))}
      >
        {Object.entries(GROUPS).flatMap(([name, kinds]) => [
          <ListSubheader key={name}>{name}</ListSubheader>,
          ...kinds.map(id => <MenuItem key={id} value={id} sx={{ minHeight: 44 }}>{ENTRY_KINDS[id].label}</MenuItem>)
        ])}
      </TextField>
      <MoneyField required label={isAsset ? 'Harga beli' : 'Nominal'} value={form.amount} onChange={set('amount')} {...show('amount', left !== null ? `Sisa ${OWED[kind.owed].toLowerCase()}: ${cash(left)}` : '')} />
      <TextField required label={isAsset ? 'Nama aset' : 'Keterangan'} value={form.description} onChange={event => set('description')(event.target.value)} {...show('description')} slotProps={{ htmlInput: { maxLength: 200 } }} />
      {isAsset && <AssetKindFields kind={form.assetKind} months={form.months} tried={tried} monthsLabel="Masa manfaat (bulan)" onChange={({ kind: assetKind = form.assetKind, months }) => setForm(previous => ({ ...previous, assetKind, months }))} />}
      {form.kind === 'pay_payable' && <Choice label="Utang untuk" options={PURPOSES} value={form.purpose} onChange={set('purpose')} />}
      <Choice
        label={form.kind === 'transfer' ? 'Arah' : kind?.effect === 'in' ? 'Masuk ke' : isAsset ? 'Dibayar dengan' : 'Akun uang'}
        options={form.kind === 'transfer' ? TRANSFERS : isAsset ? PAY_FROM : MONEY} value={form.account} onChange={set('account')}
      />
      <TextField required type="date" label="Tanggal" value={form.date} onChange={event => set('date')(event.target.value)} {...show('date')} slotProps={{ inputLabel: { shrink: true }, htmlInput: { min: start, max: today() } }} />
      {problem && <Alert severity="error">{problem}</Alert>}
      <Button type="submit" variant="contained" loading={busy}>Simpan catatan</Button>
    </Stack>
  );
}

const accountText = row => (row.kind === 'transfer' ? TRANSFERS[row.account] : PAY_FROM[row.account]);
const signed = row => (ENTRY_KINDS[row.kind].effect === 'out' && row.account !== 'payable' ? cash(-row.amount) : cash(row.amount));

function EntryHistory({ books, reload }) {
  const { notify } = useApp();
  const [page, setPage] = useState(0);
  const [cancelling, setCancelling] = useState(null);
  const rows = [...books.entries].sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt));
  const balances = outstanding(books);
  const cancel = async reason => {
    await backend.cancelEntry(cancelling.id, reason);
    notify('Catatan dibatalkan.');
    await reload();
  };
  return (
    <Stack sx={{ gap: 3 }}>
      <Section title="Belum lunas">
        {Object.entries(OWED).map(([id, name]) => <LedgerRow key={id} label={name} value={cash(balances[id])} />)}
      </Section>
      <Section title="Riwayat dana dan utang">
        <Panel>
          {!rows.length && <EmptyState title="Belum ada catatan">Setoran modal, pembayaran utang, dan catatan lain muncul di sini.</EmptyState>}
          <Box component="ul" sx={{ listStyle: 'none', m: 0, p: 0 }}>
            {rows.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE).map(row => (
              <RecordRow
                key={row.id} row={row} title={row.description} amount={signed(row)} onCancel={() => setCancelling(row)}
                details={`${formatDate(row.date)}, ${ENTRY_KINDS[row.kind].label}, ${accountText(row)}`} cancelLabel={`Batalkan catatan ${row.number}`}
              />
            ))}
          </Box>
          {rows.length > PAGE_SIZE && <TablePagination component="div" count={rows.length} page={page} rowsPerPage={PAGE_SIZE} rowsPerPageOptions={[]} onPageChange={(_event, next) => setPage(next)} />}
        </Panel>
      </Section>
      {cancelling && (
        <ConfirmDialog title="Batalkan catatan?" confirmLabel="Batalkan catatan" cancelLabel="Kembali" reasonLabel="Alasan pembatalan" onConfirm={cancel} onClose={() => setCancelling(null)}>
          {ENTRY_KINDS[cancelling.kind].label} {cash(cancelling.amount)} tidak dihitung lagi, tetapi tetap ada di riwayat.
        </ConfirmDialog>
      )}
    </Stack>
  );
}

export default function FundEntries({ state }) {
  return (
    <BooksGate state={state}>
      {books => (books.opening ? (
        <Box sx={{ display: 'grid', gridTemplateColumns: { xs: 'minmax(0, 1fr)', md: '320px minmax(0, 1fr)' }, gap: { xs: 3, md: 5 }, alignItems: 'start' }}>
          <Section title="Catat dana atau utang"><EntryForm books={books} reload={state.reload} /></Section>
          <EntryHistory books={books} reload={state.reload} />
        </Box>
      ) : (
        <Panel>
          <EmptyState title="Isi saldo awal neraca dulu" action={<Button variant="outlined" href={hrefFor('pengaturan')}>Buka Pengaturan</Button>}>
            Setelah itu Anda bisa mencatat modal, prive, utang, dan aset tetap di sini.
          </EmptyState>
        </Panel>
      ))}
    </BooksGate>
  );
}
