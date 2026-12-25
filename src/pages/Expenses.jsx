import { useState } from 'react';
import Alert from '@mui/material/Alert';
import Autocomplete from '@mui/material/Autocomplete';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Link from '@mui/material/Link';
import Stack from '@mui/material/Stack';
import TablePagination from '@mui/material/TablePagination';
import TextField from '@mui/material/TextField';
import ToggleButton from '@mui/material/ToggleButton';
import ToggleButtonGroup from '@mui/material/ToggleButtonGroup';
import Typography from '@mui/material/Typography';
import { backend } from '#backend';
import { useApp } from '../app-context.js';
import { PageTabs, TabPanel, useBooks } from '../components/Books.jsx';
import { EmptyState, MoneyField, PageHeader, Panel, Section } from '../components/common.jsx';
import FundEntries from '../components/FundEntries.jsx';
import { openingDay } from '../lib/books.js';
import { cash, formatDate, number, today } from '../lib/format.js';
import { newestFirst, sum } from '../lib/pos.js';
import { hrefFor } from '../lib/routes.js';

const PAGE_SIZE = 25;
const blank = () => ({ date: today(), amount: '', category: '', description: '', method: 'Tunai' });

const TABS = { biaya: 'Biaya', dana: 'Dana & Utang' };

function ExpenseForm({ categories, start, onShowFunds }) {
  const { user, business, notify, refresh } = useApp();
  const [form, setForm] = useState(blank);
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  const set = name => value => setForm(previous => ({ ...previous, [name]: value }));
  const errors = {
    date: !form.date ? 'Tanggal wajib diisi.' : start && form.date < start ? `Pilih tanggal mulai ${formatDate(start)}, saat saldo awal neraca diisi.` : '',
    amount: Number(form.amount) > 0 ? '' : 'Nominal harus lebih dari nol.',
    category: form.category.trim() ? '' : 'Kategori wajib diisi.',
    description: form.description.trim() ? '' : 'Keterangan wajib diisi.'
  };
  const show = name => ({ error: tried && !!errors[name], helperText: tried ? errors[name] : '' });

  const submit = async event => {
    event.preventDefault();
    setTried(true);
    if (Object.values(errors).some(Boolean) || busy) return;
    setBusy(true);
    setProblem('');
    try {
      await backend.addExpense(business.id, user.id, { ...form, amount: Number(form.amount), category: form.category.trim(), description: form.description.trim() });
      setForm(blank());
      setTried(false);
      notify('Biaya dicatat.');
      await refresh().catch(() => notify('Biaya tersimpan, tetapi daftar belum diperbarui. Muat ulang aplikasi.', 'error'));
    } catch (error) {
      setProblem(error.message || 'Biaya gagal disimpan.');
    }
    setBusy(false);
  };
  return (
    <Stack component="form" noValidate onSubmit={submit} sx={{ gap: 2 }}>
      <MoneyField required label="Nominal" value={form.amount} onChange={set('amount')} {...show('amount')} />
      <TextField required label="Keterangan" placeholder="Contoh: beli kantong plastik" value={form.description} onChange={event => set('description')(event.target.value)} {...show('description')} />
      <Autocomplete freeSolo options={categories} inputValue={form.category} onInputChange={(_event, value) => set('category')(value)} value={form.category} renderInput={params => <TextField {...params} required label="Kategori" placeholder="Contoh: Operasional" {...show('category')} />} />
      <TextField required type="date" label="Tanggal" value={form.date} onChange={event => set('date')(event.target.value)} {...show('date')} slotProps={{ inputLabel: { shrink: true } }} />
      <ToggleButtonGroup exclusive fullWidth value={form.method} onChange={(_event, value) => value && set('method')(value)} aria-label="Metode bayar">
        <ToggleButton value="Tunai">Tunai</ToggleButton><ToggleButton value="Non-tunai">Non-tunai</ToggleButton>
      </ToggleButtonGroup>
      <Typography variant="body2" sx={{ color: 'text.secondary' }}>Semua biaya mengurangi laba. Hanya biaya tunai yang mengurangi saldo kas.</Typography>
      <Typography variant="body2" sx={{ color: 'text.secondary' }}>
        Ini bukan biaya: pembelian stok, yang dicatat di <Link href={hrefFor('katalog')}>Barang & Jasa</Link>, serta pokok pinjaman, setoran pajak penjualan, dan prive, yang dicatat di <Link component="button" type="button" variant="body2" onClick={onShowFunds} sx={{ verticalAlign: 'baseline' }}>Dana & Utang</Link>.
      </Typography>
      {problem && <Alert severity="error">{problem}</Alert>}
      <Button type="submit" variant="contained" loading={busy}>Simpan biaya</Button>
    </Stack>
  );
}

function ExpenseTab({ start, onShowFunds }) {
  const { data } = useApp();
  const [page, setPage] = useState(0);
  const rows = newestFirst(data.expenses);
  const shown = rows.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE);
  return (
    <Box sx={{ display: 'grid', gridTemplateColumns: { xs: 'minmax(0, 1fr)', md: '320px minmax(0, 1fr)' }, gap: { xs: 3, md: 5 }, alignItems: 'start' }}>
      <Section title="Catat biaya"><ExpenseForm categories={[...new Set(data.expenses.map(entry => entry.category))]} start={start} onShowFunds={onShowFunds} /></Section>
      <Section title="Riwayat biaya">
        <Panel>
          {!rows.length && <EmptyState title="Belum ada biaya">Biaya yang Anda catat muncul di sini dan masuk ke laporan.</EmptyState>}
          <Box component="ul" sx={{ listStyle: 'none', m: 0, p: 0 }}>
            {shown.map(entry => (
              <Box component="li" key={entry.id} sx={{ display: 'flex', justifyContent: 'space-between', gap: 2, px: 2, py: 1.25, '& + &': { borderTop: 1, borderColor: 'divider' } }}>
                <Box sx={{ minWidth: 0, overflowWrap: 'anywhere' }}>
                  <Box sx={{ fontWeight: 600 }}>{entry.description}</Box>
                  <Box sx={{ color: 'text.secondary', fontSize: '0.8125rem' }}>{formatDate(entry.date)}, {entry.category}, {entry.method}</Box>
                </Box>
                <Box sx={{ fontWeight: 700, whiteSpace: 'nowrap' }}>{cash(entry.amount)}</Box>
              </Box>
            ))}
          </Box>
          {rows.length > PAGE_SIZE && <TablePagination component="div" count={rows.length} page={page} rowsPerPage={PAGE_SIZE} rowsPerPageOptions={[]} onPageChange={(_event, next) => setPage(next)} />}
        </Panel>
      </Section>
    </Box>
  );
}

export default function Expenses() {
  const { data } = useApp();
  const [tab, setTab] = useState('biaya');
  const state = useBooks();
  const opening = state.books?.opening;
  return (
    <>
      <PageHeader title="Biaya" note={`${cash(sum(data.expenses, entry => entry.amount))} dari ${number(data.expenses.length)} catatan biaya`} />
      <PageTabs label="Bagian halaman biaya" tabs={TABS} value={tab} onChange={setTab} />
      <TabPanel id={tab}>
        {tab === 'biaya' ? <ExpenseTab start={opening && openingDay(opening)} onShowFunds={() => setTab('dana')} /> : <FundEntries state={state} />}
      </TabPanel>
    </>
  );
}
