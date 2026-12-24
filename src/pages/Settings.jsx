import { useState } from 'react';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import FormControlLabel from '@mui/material/FormControlLabel';
import InputAdornment from '@mui/material/InputAdornment';
import Stack from '@mui/material/Stack';
import Switch from '@mui/material/Switch';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import { backend } from '#backend';
import { useApp } from '../app-context.js';
import { MoneyField, PageHeader } from '../components/common.jsx';
import ImageField from '../components/ImageField.jsx';
import { today } from '../lib/format.js';

const TEXT_FIELDS = ['name', 'receiptTagline', 'receiptAddress', 'receiptPhone', 'receiptFooter'];
const noImage = { file: null, remove: false };

function Group({ title, note, children }) {
  return (
    <Box component="section" sx={{ display: 'grid', gridTemplateColumns: { xs: 'minmax(0, 1fr)', md: '240px minmax(0, 520px)' }, gap: { xs: 2, md: 5 }, py: 3.5, borderTop: 1, borderColor: 'divider' }}>
      <div>
        <Typography variant="h2">{title}</Typography>
        <Typography variant="body2" sx={{ color: 'text.secondary', mt: 0.5 }}>{note}</Typography>
      </div>
      <Stack sx={{ gap: 2 }}>{children}</Stack>
    </Box>
  );
}

function download(data) {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
  link.download = `kasir-pos-data-${today()}.json`;
  link.click();
  URL.revokeObjectURL(link.href);
}

export default function Settings() {
  const { business, data, notify, refresh } = useApp();
  const saved = data.settings;
  const [form, setForm] = useState(saved);
  const [logo, setLogo] = useState(noImage);
  const [qris, setQris] = useState(noImage);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  const set = name => value => setForm(previous => ({ ...previous, [name]: value }));
  const text = (name, label, max, extra) => (
    <TextField label={label} value={form[name]} onChange={event => set(name)(event.target.value)} {...extra} slotProps={{ htmlInput: { maxLength: max } }} />
  );
  const badPercent = value => String(value).trim() === '' || !(Number(value) >= 0 && Number(value) <= 100);
  const percent = (name, label, step) => (
    <TextField
      type="number" label={label} value={form[name]} onChange={event => set(name)(event.target.value)}
      error={badPercent(form[name])} helperText={badPercent(form[name]) ? 'Isi angka 0 sampai 100.' : ''}
      slotProps={{ htmlInput: { min: 0, max: 100, step }, input: { endAdornment: <InputAdornment position="end">%</InputAdornment> } }}
    />
  );
  const toggle = (name, label) => <FormControlLabel sx={{ minHeight: 44 }} control={<Switch checked={form[name]} onChange={event => set(name)(event.target.checked)} />} label={label} />;

  const submit = async event => {
    event.preventDefault();
    if (busy) return;
    if (!form.name.trim()) { setProblem('Nama usaha wajib diisi.'); return; }
    if (badPercent(form.tax) || badPercent(form.maxDiscount)) { setProblem('Pajak dan diskon maksimal harus antara 0 dan 100.'); return; }
    setBusy(true);
    setProblem('');
    try {
      await backend.saveSettings(business.id, {
        ...form, ...Object.fromEntries(TEXT_FIELDS.map(name => [name, form[name].trim()])),
        tax: Number(form.tax), maxDiscount: Number(form.maxDiscount), opening: Number(form.opening) || 0,
        qrisImageFile: qris.file, removeQrisImage: qris.remove, receiptLogoFile: logo.file, removeReceiptLogo: logo.remove
      });
      notify('Pengaturan tersimpan.');
      const fresh = await refresh().catch(() => notify('Pengaturan tersimpan, tetapi tampilan belum diperbarui. Muat ulang aplikasi.', 'error'));
      if (fresh) setForm(fresh.settings);
      setLogo(noImage);
      setQris(noImage);
    } catch (error) {
      setProblem(error.message || 'Pengaturan gagal disimpan.');
    }
    setBusy(false);
  };

  return (
    <>
      <PageHeader title="Pengaturan" />
      <Box component="form" noValidate onSubmit={submit}>
        <Group title="Usaha" note="Dipakai untuk menghitung transaksi dan laporan.">
          {text('name', 'Nama usaha', 120, { required: true })}
          <Stack direction="row" sx={{ gap: 2 }}>{percent('tax', 'Pajak', 0.1)}{percent('maxDiscount', 'Diskon maksimal', 1)}</Stack>
          <MoneyField label="Saldo kas awal" value={form.opening} onChange={set('opening')} />
        </Group>
        <Group title="Struk" note="Tampil saat struk dibuka atau dicetak. Kolom kosong tidak dicetak.">
          <ImageField label="Logo struk" note="Dicetak di bagian atas." savedUrl={saved.receiptLogoUrl} removable={!!saved.receiptLogoPath} value={logo} onChange={setLogo} />
          {text('receiptTagline', 'Slogan', 120)}
          {text('receiptAddress', 'Alamat', 240, { multiline: true, minRows: 2 })}
          {text('receiptPhone', 'Nomor telepon', 40, { type: 'tel' })}
          {text('receiptFooter', 'Pesan penutup', 160, { multiline: true, minRows: 2 })}
          <div>{toggle('receiptShowDate', 'Tampilkan tanggal dan waktu')}<br />{toggle('receiptShowCashier', 'Tampilkan nama kasir')}</div>
        </Group>
        <Group title="QRIS" note="Kode statis milik usaha. Kasir memeriksa dana masuk sendiri; aplikasi tidak memverifikasi pembayaran.">
          <ImageField label="Gambar QRIS" note="Tampil di layar pembayaran." savedUrl={saved.qrisImageUrl} removable={!!saved.qrisImagePath} value={qris} onChange={setQris} />
        </Group>
        <Box sx={{ pl: { md: '280px' }, pb: 3.5 }}>
          {problem && <Alert severity="error" sx={{ mb: 2, maxWidth: 520 }}>{problem}</Alert>}
          <Button type="submit" variant="contained" loading={busy}>Simpan pengaturan</Button>
        </Box>
      </Box>
      <Group title="Salinan data" note="Katalog, transaksi, biaya, dan pengaturan usaha ini.">
        <div><Button variant="outlined" onClick={() => download(data)}>Unduh data (JSON)</Button></div>
      </Group>
    </>
  );
}
