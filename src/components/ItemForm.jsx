import { useState } from 'react';
import Alert from '@mui/material/Alert';
import Autocomplete from '@mui/material/Autocomplete';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';
import FormControlLabel from '@mui/material/FormControlLabel';
import MenuItem from '@mui/material/MenuItem';
import Switch from '@mui/material/Switch';
import TextField from '@mui/material/TextField';
import ToggleButton from '@mui/material/ToggleButton';
import ToggleButtonGroup from '@mui/material/ToggleButtonGroup';
import useMediaQuery from '@mui/material/useMediaQuery';
import { backend } from '#backend';
import { useApp } from '../app-context.js';
import { STOCK_REASONS, stockReasons } from '../lib/books.js';
import { cash } from '../lib/format.js';
import { photoFor } from '../lib/images.js';
import { MoneyField } from './common.jsx';
import ImageField from './ImageField.jsx';

const NEW_ITEM = { name: '', code: '', type: 'Barang', category: 'Umum', unit: 'pcs', price: '', cost: '', track: true, stock: 0, min: 0, source: '', reason: '' };
const SOURCES = { cash: 'Dibeli tunai', non_cash: 'Dibeli non-tunai', payable: 'Dibeli dengan utang', owner_capital: STOCK_REASONS.owner_capital };
const UNITS = ['pcs', 'unit', 'kg', 'L', 'jam', 'sesi'];
const pair = { display: 'grid', gridTemplateColumns: { xs: 'minmax(0, 1fr)', sm: 'repeat(2, minmax(0, 1fr))' }, gap: 2 };

export default function ItemForm({ item, onClose }) {
  const { business, data, notify, refresh } = useApp();
  const phone = useMediaQuery('(max-width: 599.95px)');
  const [form, setForm] = useState({ ...NEW_ITEM, ...item, cost: item?.cost || '', reason: '' });
  const [photo, setPhoto] = useState({ file: null, remove: false });
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  const set = name => value => setForm(previous => ({ ...previous, [name]: value }));
  const text = name => event => set(name)(event.target.value);

  const isProduct = form.type === 'Barang';
  const track = isProduct && form.track;
  const whole = value => Math.max(0, Math.floor(Number(value) || 0));
  const stock = track ? whole(form.stock) : 0;
  const stockChange = item ? stock - (item.track || track ? item.stock : 0) : 0;
  const reasons = stockReasons(stockChange);
  const reason = reasons.includes(form.reason) ? form.reason : '';
  const needsSource = !item && stock > 0;

  const code = form.code.trim();
  const errors = {
    name: form.name.trim() ? '' : 'Nama item wajib diisi.',
    price: String(form.price) === '' ? 'Harga jual wajib diisi.' : '',
    code: code && data.items.some(other => other.id !== item?.id && other.code.toLowerCase() === code.toLowerCase()) ? 'Kode sudah dipakai item lain.' : '',
    cost: needsSource && String(form.cost) === '' ? 'Isi modal per unit untuk stok awal, atau 0.' : '',
    source: needsSource && !form.source ? 'Pilih asal stok awal.' : '',
    reason: stockChange && !reason ? 'Pilih alasan perubahan stok.' : ''
  };
  const show = name => ({ error: tried && !!errors[name], helperText: tried ? errors[name] : '' });

  const submit = async event => {
    event.preventDefault();
    setTried(true);
    if (Object.values(errors).some(Boolean) || busy) return;
    setBusy(true);
    setProblem('');
    try {
      const warning = await backend.saveItem(business.id, {
        code: code || `ITM-${Date.now().toString().slice(-6)}`, name: form.name.trim(), type: form.type,
        category: (form.category || '').trim() || 'Umum', unit: (form.unit || '').trim() || 'unit',
        price: Number(form.price), cost: Number(form.cost) || 0,
        track, stock, source: form.source, reason, min: track ? whole(form.min) : 0, active: item?.active ?? true
      }, item, photo);
      notify(warning || (item ? 'Item diperbarui.' : 'Item ditambahkan.'), warning ? 'error' : 'success');
    } catch (error) {
      setProblem(error.message || 'Item gagal disimpan.');
      setBusy(false);
      return;
    }
    await refresh().catch(() => notify('Item tersimpan, tetapi daftar belum diperbarui. Muat ulang aplikasi.', 'error'));
    onClose();
  };
  const suggest = (name, label, options) => (
    <Autocomplete freeSolo options={options} inputValue={form[name]} onInputChange={(_event, value) => set(name)(value)} value={form[name]} renderInput={params => <TextField {...params} label={label} />} />
  );

  return (
    <Dialog open onClose={busy ? undefined : onClose} fullScreen={phone} maxWidth="sm" fullWidth aria-labelledby="item-title" slotProps={{ paper: { component: 'form', onSubmit: submit, noValidate: true } }}>
      <DialogTitle id="item-title">{item ? 'Ubah item' : 'Tambah barang atau jasa'}</DialogTitle>
      <DialogContent sx={{ display: 'grid', gap: 2, pt: '8px !important' }}>
        <ToggleButtonGroup exclusive fullWidth value={form.type} onChange={(_event, value) => value && set('type')(value)} aria-label="Jenis item">
          <ToggleButton value="Barang">Barang</ToggleButton>
          <ToggleButton value="Jasa">Jasa</ToggleButton>
        </ToggleButtonGroup>
        <TextField autoFocus required label="Nama item" value={form.name} onChange={text('name')} {...show('name')} slotProps={{ htmlInput: { maxLength: 80 } }} />
        <Box sx={pair}>
          <MoneyField required label="Harga jual" value={form.price} onChange={set('price')} {...show('price')} />
          <MoneyField label="Modal per unit (opsional)" value={form.cost} onChange={set('cost')} {...show('cost')} />
        </Box>
        <Box sx={pair}>
          {suggest('category', 'Kategori', [...new Set(data.items.map(entry => entry.category))])}
          {suggest('unit', 'Satuan', UNITS)}
        </Box>
        <TextField label="Kode (opsional)" value={form.code} onChange={text('code')} error={!!errors.code} helperText={errors.code || 'Dibuat otomatis jika kosong.'} />
        {isProduct && (
          <div>
            <FormControlLabel sx={{ minHeight: 44 }} control={<Switch checked={form.track} onChange={event => set('track')(event.target.checked)} />} label="Lacak stok barang ini" />
            {form.track && (
              <Box sx={{ ...pair, mt: 1 }}>
                <TextField type="number" label="Stok saat ini" value={form.stock} onChange={text('stock')} slotProps={{ htmlInput: { min: 0, step: 1 } }} />
                <TextField type="number" label="Ingatkan saat stok tersisa" value={form.min} onChange={text('min')} slotProps={{ htmlInput: { min: 0, step: 1 } }} />
              </Box>
            )}
            {needsSource && (
              <TextField select required label="Asal stok awal" value={form.source} onChange={text('source')} sx={{ mt: 2 }} error={tried && !!errors.source} helperText={(tried && errors.source) || `Nilainya ${cash(stock * (Number(form.cost) || 0))}.`}>
                {Object.entries(SOURCES).map(([id, label]) => <MenuItem key={id} value={id} sx={{ minHeight: 44 }}>{label}</MenuItem>)}
              </TextField>
            )}
          </div>
        )}
        {stockChange !== 0 && (
          <TextField select required label={stockChange > 0 ? 'Alasan stok bertambah' : 'Alasan stok berkurang'} value={reason} onChange={text('reason')} error={tried && !!errors.reason} helperText={(tried && errors.reason) || (stockChange > 0 ? 'Jika stok ini dibeli, pakai Beli stok di katalog supaya harganya tercatat.' : '')}>
            {reasons.map(id => <MenuItem key={id} value={id} sx={{ minHeight: 44 }}>{STOCK_REASONS[id]}</MenuItem>)}
          </TextField>
        )}
        <ImageField label="Foto produk" note="Tampil di katalog kasir." savedUrl={item ? photoFor(item) : ''} removable={!!item?.imagePath} value={photo} onChange={setPhoto} />
        {problem && <Alert severity="error">{problem}</Alert>}
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose} disabled={busy}>Batal</Button>
        <Button type="submit" variant="contained" loading={busy}>Simpan item</Button>
      </DialogActions>
    </Dialog>
  );
}
