import { useState } from 'react';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Stack from '@mui/material/Stack';
import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableContainer from '@mui/material/TableContainer';
import TableHead from '@mui/material/TableHead';
import TableRow from '@mui/material/TableRow';
import TextField from '@mui/material/TextField';
import ToggleButton from '@mui/material/ToggleButton';
import ToggleButtonGroup from '@mui/material/ToggleButtonGroup';
import useMediaQuery from '@mui/material/useMediaQuery';
import { backend } from '#backend';
import { useApp } from '../app-context.js';
import { ConfirmDialog, EmptyState, PageHeader, Panel } from '../components/common.jsx';
import { PageTabs, TabPanel } from '../components/Books.jsx';
import ItemForm from '../components/ItemForm.jsx';
import ItemPhoto from '../components/ItemPhoto.jsx';
import PurchaseHistory, { PurchaseDialog } from '../components/Purchases.jsx';
import { cash, number } from '../lib/format.js';
import { isLowStock, tracksStock } from '../lib/pos.js';

const FILTERS = {
  Semua: () => true,
  Barang: item => item.type === 'Barang',
  Jasa: item => item.type === 'Jasa',
  'Stok menipis': isLowStock,
  Nonaktif: item => !item.active
};

const TABS = { katalog: 'Katalog', pembelian: 'Pembelian stok' };

function Stock({ item }) {
  if (!tracksStock(item)) return <Box component="span" sx={{ color: 'text.secondary' }}>Tidak dilacak</Box>;
  const low = isLowStock(item);
  return (
    <>
      <Box component="span" sx={{ fontWeight: low ? 700 : 400, color: low ? (item.stock <= 0 ? 'error.main' : 'warning.main') : 'inherit' }}>
        {item.stock <= 0 ? 'Habis' : `${number(item.stock)} ${item.unit}`}{low && item.stock > 0 && ', menipis'}
      </Box>
      <Box component="span" sx={{ color: 'text.secondary', fontSize: '0.8125rem', display: 'block' }}>Batas {number(item.min)}</Box>
    </>
  );
}

export default function Items() {
  const { business, data, setCart, notify, refresh } = useApp();
  const phone = useMediaQuery('(max-width: 899.95px)');
  const [tab, setTab] = useState('katalog');
  const [buying, setBuying] = useState(null);
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState('Semua');
  const [editing, setEditing] = useState(null);
  const [deleting, setDeleting] = useState(null);
  const [switching, setSwitching] = useState(null);

  const words = query.trim().toLowerCase();
  const rows = data.items
    .filter(item => FILTERS[filter](item) && `${item.name} ${item.code} ${item.category}`.toLowerCase().includes(words))
    .sort((a, b) => a.name.localeCompare(b.name, 'id'));

  const toggleActive = async item => {
    setSwitching(item.id);
    try {
      await backend.setItemActive(business.id, item.id, !item.active);
      const done = item.active ? 'Item dinonaktifkan' : 'Item diaktifkan';
      notify(`${done}.`);
      await refresh().catch(() => notify(`${done}, tetapi daftar belum diperbarui. Muat ulang aplikasi.`, 'error'));
    } catch (error) {
      notify(error.message || 'Status item gagal diperbarui.', 'error');
    }
    setSwitching(null);
  };
  const remove = async () => {
    await backend.deleteItem(business.id, deleting.id);
    // Supabase reports no error when access rules block a delete, so only the reloaded list proves it.
    let fresh;
    try {
      fresh = await refresh();
    } catch {
      notify('Permintaan hapus terkirim, tetapi daftar belum diperbarui. Muat ulang aplikasi untuk memastikan.', 'error');
      return;
    }
    if (fresh?.items.some(item => item.id === deleting.id)) throw new Error('Item gagal dihapus. Periksa akses admin usaha.');
    setCart(cart => cart.filter(line => line.id !== deleting.id));
    notify('Item dihapus dari katalog.');
  };
  const actions = item => (
    <Stack direction="row" sx={{ gap: 0.5, flexWrap: { xs: 'wrap', md: 'nowrap' }, justifyContent: { md: 'flex-end' } }}>
      {item.active && tracksStock(item) && <Button size="small" aria-label={`Beli stok ${item.name}`} onClick={() => setBuying(item)}>Beli stok</Button>}
      <Button size="small" aria-label={`Ubah ${item.name}`} onClick={() => setEditing(item)}>Ubah</Button>
      <Button size="small" aria-label={`${item.active ? 'Nonaktifkan' : 'Aktifkan'} ${item.name}`} loading={switching === item.id} onClick={() => toggleActive(item)}>{item.active ? 'Nonaktifkan' : 'Aktifkan'}</Button>
      <Button size="small" color="error" aria-label={`Hapus ${item.name}`} onClick={() => setDeleting(item)}>Hapus</Button>
    </Stack>
  );
  const identity = item => (
    <Stack direction="row" sx={{ gap: 1.5, alignItems: 'center', minWidth: 0 }}>
      <ItemPhoto item={item} size={44} />
      <Box sx={{ minWidth: 0, overflowWrap: 'anywhere' }}>
        <Box sx={{ fontWeight: 600, fontSize: '0.9375rem' }}>{item.name}{!item.active && <Box component="span" sx={{ fontWeight: 400, color: 'text.secondary' }}> (nonaktif)</Box>}</Box>
        <Box sx={{ color: 'text.secondary', fontSize: '0.8125rem' }}>{item.code}, {item.category}</Box>
      </Box>
    </Stack>
  );
  const price = item => <><Box component="b">{cash(item.price)}</Box><Box component="span" sx={{ color: 'text.secondary' }}> / {item.unit}</Box></>;

  return (
    <>
      <PageHeader title="Barang & Jasa" note={`${number(data.items.length)} item di katalog`}>
        <Button variant="contained" onClick={() => setEditing({})}>Tambah item</Button>
      </PageHeader>
      <PageTabs label="Bagian halaman barang dan jasa" tabs={TABS} value={tab} onChange={setTab} />
      <TabPanel id={tab}>
        {tab === 'pembelian' ? <PurchaseHistory onShowCatalogue={() => setTab('katalog')} /> : (
          <>
            {data.items.length > 0 && (
              <Stack direction={{ xs: 'column', md: 'row' }} sx={{ gap: 1.5, mb: 2 }}>
                <TextField type="search" label="Cari item" value={query} onChange={event => setQuery(event.target.value)} sx={{ maxWidth: { md: 360 } }} />
                <Box sx={{ overflowX: 'auto', mx: { xs: -2, md: 0 }, px: { xs: 2, md: 0 } }}>
                  <ToggleButtonGroup exclusive value={filter} onChange={(_event, value) => value && setFilter(value)} aria-label="Saring item">
                    {Object.keys(FILTERS).map(name => <ToggleButton key={name} value={name}>{name}</ToggleButton>)}
                  </ToggleButtonGroup>
                </Box>
              </Stack>
            )}
            <Panel>
              {!data.items.length && <EmptyState title="Katalog masih kosong" action={<Button variant="outlined" onClick={() => setEditing({})}>Tambah item pertama</Button>}>Barang dan jasa yang Anda tambahkan langsung bisa dijual di kasir.</EmptyState>}
              {data.items.length > 0 && !rows.length && <EmptyState title="Item tidak ditemukan" action={<Button variant="outlined" onClick={() => { setQuery(''); setFilter('Semua'); }}>Tampilkan semua item</Button>}>Tidak ada item yang cocok dengan pencarian atau saringan ini.</EmptyState>}
              {rows.length > 0 && phone && (
                <Box component="ul" sx={{ listStyle: 'none', m: 0, p: 0 }}>
                  {rows.map(item => (
                    <Box component="li" key={item.id} sx={{ px: 2, pt: 1.5, pb: 0.5, '& + &': { borderTop: 1, borderColor: 'divider' } }}>
                      {identity(item)}
                      <Stack direction="row" sx={{ justifyContent: 'space-between', gap: 2, mt: 1 }}>
                        <div>{price(item)}</div><Box sx={{ textAlign: 'right' }}><Stock item={item} /></Box>
                      </Stack>
                      <Box sx={{ ml: -1.25 }}>{actions(item)}</Box>
                    </Box>
                  ))}
                </Box>
              )}
              {rows.length > 0 && !phone && (
                <TableContainer>
                  <Table>
                    <TableHead><TableRow><TableCell>Item</TableCell><TableCell>Stok</TableCell><TableCell align="right">Harga jual</TableCell><TableCell align="right">Modal per unit</TableCell><TableCell>Jenis</TableCell><TableCell align="right">Tindakan</TableCell></TableRow></TableHead>
                    <TableBody>
                      {rows.map(item => (
                        <TableRow key={item.id} hover>
                          <TableCell>{identity(item)}</TableCell>
                          <TableCell><Stock item={item} /></TableCell>
                          <TableCell align="right" sx={{ whiteSpace: 'nowrap' }}>{price(item)}</TableCell>
                          <TableCell align="right" sx={{ whiteSpace: 'nowrap', color: item.cost ? 'inherit' : 'text.secondary' }}>{item.cost ? cash(item.cost) : 'Belum diisi'}</TableCell>
                          <TableCell>{item.type}</TableCell>
                          <TableCell align="right">{actions(item)}</TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </TableContainer>
              )}
            </Panel>
          </>
        )}
      </TabPanel>
      {buying && <PurchaseDialog item={buying} onClose={() => setBuying(null)} />}
      {editing && <ItemForm item={editing.id ? editing : undefined} onClose={() => setEditing(null)} />}
      {deleting && <ConfirmDialog title={`Hapus ${deleting.name}?`} confirmLabel="Hapus item" onConfirm={remove} onClose={() => setDeleting(null)}>Item hilang dari katalog dan kasir. Riwayat stok dan transaksi tetap tersimpan.</ConfirmDialog>}
    </>
  );
}
