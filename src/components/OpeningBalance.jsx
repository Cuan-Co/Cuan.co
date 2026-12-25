import { useState } from 'react';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';
import MenuItem from '@mui/material/MenuItem';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import useMediaQuery from '@mui/material/useMediaQuery';
import { backend } from '#backend';
import { useApp } from '../app-context.js';
import { ASSET_KINDS, openingCapital, stockValue, stockWithoutCost, suggestedCash } from '../lib/books.js';
import { cash, formatDateTime } from '../lib/format.js';
import { sum } from '../lib/pos.js';
import { MoneyField } from './common.jsx';
import { LedgerRow, TearLine } from './Paper.jsx';

const pair = { display: 'grid', gridTemplateColumns: { xs: 'minmax(0, 1fr)', sm: 'repeat(2, minmax(0, 1fr))' }, gap: 2 };
const MONEY = { cash: 'Kas tunai', bank: 'Bank dan QRIS', receivable: 'Piutang' };
const DEBTS = { payable: 'Utang usaha', loan: 'Pinjaman', tax: 'Utang pajak' };
const NAMES = Object.keys({ ...MONEY, ...DEBTS });

export const monthsProblem = value => (String(value).trim() !== '' && Number.isInteger(Number(value)) && Number(value) >= 0 && Number(value) <= 600 ? '' : 'Isi 0 sampai 600 bulan.');

export function AssetKindFields({ kind, months, onChange, tried, monthsLabel }) {
  const missing = tried && !kind;
  const problem = tried && kind ? monthsProblem(months) : '';
  return (
    <>
      <TextField
        select required label="Jenis aset" value={kind} error={missing} helperText={missing ? 'Pilih jenis aset.' : ''}
        onChange={event => onChange({ kind: event.target.value, months: ASSET_KINDS[event.target.value].months })}
      >
        {Object.entries(ASSET_KINDS).map(([id, { label }]) => <MenuItem key={id} value={id} sx={{ minHeight: 44, whiteSpace: 'normal' }}>{label}</MenuItem>)}
      </TextField>
      <TextField
        required type="number" label={monthsLabel} value={months} error={!!problem} helperText={problem || 'Terisi menurut jenis aset. 0 berarti tidak disusutkan.'}
        onChange={event => onChange({ months: event.target.value })} slotProps={{ htmlInput: { min: 0, max: 600, step: 1 }, inputLabel: { shrink: true } }}
      />
    </>
  );
}

function Totals({ value }) {
  const assets = value.cash + value.bank + value.receivable + value.inventory + value.assets;
  const debts = value.payable + value.loan + value.tax;
  return (
    <div>
      <LedgerRow label="Uang dan piutang" value={cash(value.cash + value.bank + value.receivable)} />
      <LedgerRow label="Persediaan" value={cash(value.inventory)} />
      <LedgerRow label="Aset tetap" value={cash(value.assets)} />
      <TearLine sx={{ my: 0.5 }} />
      <LedgerRow label="Total aset" value={cash(assets)} />
      <LedgerRow label="Utang" value={cash(-debts)} />
      <TearLine sx={{ my: 0.5 }} />
      <LedgerRow strong label="Modal awal" value={cash(openingCapital(value))} />
    </div>
  );
}

function OpeningDialog({ opening, onClose, onSaved }) {
  const { business, data, notify, refresh } = useApp();
  const phone = useMediaQuery('(max-width: 599.95px)');
  const [form, setForm] = useState(() => Object.fromEntries(NAMES.map(name => [name, opening ? opening[name] : ''])));
  const [assets, setAssets] = useState([]);
  // Kept from when the dialog opened, so a row does not vanish while its cost is typed.
  const [uncosted] = useState(() => (opening ? [] : stockWithoutCost(data.items)));
  const [costs, setCosts] = useState({});
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');

  const costOf = id => costs[id] ?? '';
  const patch = (key, change) => setAssets(rows => rows.map(row => (row.key === key ? { ...row, ...change } : row)));
  const amounts = Object.fromEntries(NAMES.map(name => [name, Number(form[name]) || 0]));
  const value = {
    ...amounts,
    inventory: opening ? opening.inventory : stockValue(data.items.map(item => ({ ...item, cost: item.cost || Number(costOf(item.id)) || 0 }))),
    assets: opening ? opening.assets : sum(assets, row => Number(row.cost) || 0)
  };
  const complete = assets.every(row => row.name.trim() && Number(row.cost) > 0 && row.kind && !monthsProblem(row.months))
    && uncosted.every(item => costOf(item.id) !== '');

  const submit = async event => {
    event.preventDefault();
    setTried(true);
    if (busy) return;
    if (!complete) { setProblem('Lengkapi isian yang ditandai.'); return; }
    setBusy(true);
    setProblem('');
    try {
      if (opening) await backend.updateOpening(business.id, amounts);
      else {
        await backend.saveOpening(business.id, {
          ...amounts,
          assets: assets.map(row => ({ name: row.name.trim(), kind: row.kind, cost: Number(row.cost), months: Number(row.months) })),
          itemCosts: uncosted.map(item => ({ id: item.id, cost: Number(costOf(item.id)) }))
        });
      }
    } catch (error) {
      setProblem(error.message || 'Saldo awal gagal disimpan.');
      setBusy(false);
      return;
    }
    notify(opening ? 'Saldo awal diperbaiki.' : 'Saldo awal tersimpan.');
    await Promise.all([onSaved(), refresh().catch(() => notify('Saldo awal tersimpan, tetapi tampilan belum diperbarui. Muat ulang aplikasi.', 'error'))]);
    onClose();
  };
  const money = (name, label, extra) => <MoneyField key={name} label={label} value={form[name]} onChange={next => setForm(previous => ({ ...previous, [name]: next }))} {...extra} />;

  return (
    <Dialog open onClose={busy ? undefined : onClose} fullScreen={phone} maxWidth="sm" fullWidth aria-labelledby="opening-title" slotProps={{ paper: { component: 'form', onSubmit: submit, noValidate: true } }}>
      <DialogTitle id="opening-title">{opening ? 'Perbaiki saldo awal' : 'Isi saldo awal neraca'}</DialogTitle>
      <DialogContent sx={{ display: 'grid', gap: 2 }}>
        <Typography variant="body2" sx={{ color: 'text.secondary' }}>
          {opening
            ? 'Modal awal dihitung ulang. Aplikasi menyimpan nilai lama dan nama pengubahnya.'
            : 'Berlaku mulai saat disimpan dan hanya bisa diisi sekali. Uang, piutang, dan utang masih bisa diperbaiki nanti. Persediaan dan aset tetap tidak bisa.'}
        </Typography>
        <Typography variant="h3">Uang dan piutang</Typography>
        {money('cash', MONEY.cash, { helperText: opening ? '' : `Hitung uang di laci, lalu isi jumlahnya. Menurut catatan aplikasi: ${cash(suggestedCash(data))}.` })}
        <Box sx={pair}>{money('bank', MONEY.bank)}{money('receivable', MONEY.receivable)}</Box>
        <Typography variant="h3">Yang belum dibayar</Typography>
        <Box sx={pair}>{money('payable', DEBTS.payable, { helperText: 'Kepada pemasok' })}{money('loan', DEBTS.loan, { helperText: 'Sisa pokok, tanpa bunga' })}</Box>
        {money('tax', DEBTS.tax, { helperText: 'Pajak penjualan yang sudah dipungut dan belum disetor' })}
        {uncosted.length > 0 && (
          <>
            <Typography variant="h3">Modal per unit yang masih kosong</Typography>
            <Typography variant="body2" sx={{ color: 'text.secondary' }}>Barang ini punya stok. Isi 0 jika memang tidak ada modalnya.</Typography>
            {uncosted.map(item => (
              <MoneyField
                key={item.id} required label={`${item.name}, stok ${item.stock} ${item.unit}`} value={costOf(item.id)}
                onChange={next => setCosts(previous => ({ ...previous, [item.id]: next }))}
                error={tried && costOf(item.id) === ''} helperText={tried && costOf(item.id) === '' ? 'Isi modal per unit, atau 0.' : ''}
              />
            ))}
          </>
        )}
        {!opening && (
          <>
            <Typography variant="h3">Aset tetap</Typography>
            <Typography variant="body2" sx={{ color: 'text.secondary' }}>Barang milik usaha yang dipakai lebih dari satu tahun, misalnya rak, kulkas, atau motor.</Typography>
            {assets.map((row, index) => (
              <Box key={row.key} role="group" aria-label={`Aset ${index + 1}`} sx={{ display: 'grid', gap: 2, borderTop: 1, borderColor: 'divider', pt: 2 }}>
                <Box sx={pair}>
                  <TextField required autoFocus label="Nama aset" value={row.name} onChange={event => patch(row.key, { name: event.target.value })} error={tried && !row.name.trim()} helperText={tried && !row.name.trim() ? 'Nama aset wajib diisi.' : ''} slotProps={{ htmlInput: { maxLength: 200 } }} />
                  <MoneyField required label="Nilai sekarang" value={row.cost} onChange={next => patch(row.key, { cost: next })} error={tried && !(Number(row.cost) > 0)} helperText={tried && !(Number(row.cost) > 0) ? 'Nilai harus lebih dari nol.' : ''} />
                  <AssetKindFields kind={row.kind} months={row.months} tried={tried} monthsLabel="Sisa masa manfaat (bulan)" onChange={change => patch(row.key, change)} />
                </Box>
                <div><Button size="small" color="error" onClick={() => setAssets(rows => rows.filter(entry => entry.key !== row.key))}>Hapus aset {index + 1}</Button></div>
              </Box>
            ))}
            <div><Button variant="outlined" onClick={() => setAssets(rows => [...rows, { key: crypto.randomUUID(), name: '', cost: '', kind: '', months: '' }])}>Tambah aset</Button></div>
          </>
        )}
        <Totals value={value} />
        {problem && <Alert severity="error">{problem}</Alert>}
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose} disabled={busy}>Batal</Button>
        <Button type="submit" variant="contained" loading={busy}>Simpan saldo awal</Button>
      </DialogActions>
    </Dialog>
  );
}

export default function OpeningBalance({ opening, reload }) {
  const [editing, setEditing] = useState(false);
  return (
    <>
      {opening ? (
        <div>
          <Typography variant="body2" sx={{ color: 'text.secondary', mb: 1 }}>Berlaku sejak {formatDateTime(opening.date)}.</Typography>
          <Totals value={opening} />
        </div>
      ) : (
        <Typography variant="body2">Belum diisi. Pembelian, utang, dan modal baru masuk ke neraca setelah saldo awal disimpan.</Typography>
      )}
      <div><Button variant="outlined" onClick={() => setEditing(true)}>{opening ? 'Perbaiki saldo awal' : 'Isi saldo awal'}</Button></div>
      {editing && <OpeningDialog opening={opening} onClose={() => setEditing(false)} onSaved={reload} />}
    </>
  );
}
