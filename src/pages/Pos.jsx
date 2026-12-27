import { useMemo, useState } from 'react';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import ButtonBase from '@mui/material/ButtonBase';
import Drawer from '@mui/material/Drawer';
import IconButton from '@mui/material/IconButton';
import InputAdornment from '@mui/material/InputAdornment';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import ToggleButton from '@mui/material/ToggleButton';
import ToggleButtonGroup from '@mui/material/ToggleButtonGroup';
import Typography from '@mui/material/Typography';
import useMediaQuery from '@mui/material/useMediaQuery';
import Add from '@mui/icons-material/Add';
import Close from '@mui/icons-material/Close';
import DeleteOutlined from '@mui/icons-material/DeleteOutlined';
import Remove from '@mui/icons-material/Remove';
import Search from '@mui/icons-material/Search';
import { useApp } from '../app-context.js';
import Checkout from '../components/Checkout.jsx';
import DeliveryForm from '../components/DeliveryForm.jsx';
import { EmptyState, PercentField } from '../components/common.jsx';
import ItemForm from '../components/ItemForm.jsx';
import ItemPhoto from '../components/ItemPhoto.jsx';
import { LedgerRow, TearLine } from '../components/Paper.jsx';
import { ReceiptDialog } from '../components/Receipt.jsx';
import { feeOf, formProblems, newDelivery } from '../lib/delivery.js';
import { cash, minus, number } from '../lib/format.js';
import { cartProblem, cartTotals, changeQuantity, quantityStep, sum, tracksStock } from '../lib/pos.js';
import { brand } from '../theme.js';

const ALL = 'Semua';
// Pixel strings on purpose: in sx, a bare 1 means 100%.
const hiddenText = { position: 'absolute', width: '1px', height: '1px', overflow: 'hidden', clipPath: 'inset(50%)', whiteSpace: 'nowrap' };

function ItemTile({ item, inCart, onAdd }) {
  const soldOut = tracksStock(item) && item.stock <= 0;
  return (
    <ButtonBase
      disabled={soldOut} onClick={onAdd}
      sx={{
        display: 'flex', justifyContent: 'flex-start', alignItems: 'flex-start', gap: 1.25, p: 1.25, textAlign: 'left', width: '100%', height: '100%',
        bgcolor: '#fff', border: inCart ? 2 : 1, m: inCart ? 0 : '1px', borderColor: inCart ? 'primary.main' : 'divider', borderRadius: 1,
        '&:hover': { borderColor: 'primary.main' }, '&:active': { bgcolor: brand.basket },
        '&.Mui-disabled': { bgcolor: 'transparent', color: 'text.secondary', borderStyle: 'dashed', borderColor: '#9aa59e' }
      }}
    >
      <ItemPhoto item={item} />
      <Box component="span" sx={{ minWidth: 0, flex: 1, overflowWrap: 'anywhere' }}>
        <Box component="span" sx={{ display: 'block', fontWeight: 600, fontSize: '0.9375rem', lineHeight: 1.3 }}>{item.name}</Box>
        <Box component="span" sx={{ display: 'block', fontWeight: 700, mt: 0.5 }}>{cash(item.price)}<Box component="span" sx={{ fontWeight: 400, color: 'text.secondary', fontSize: '0.8125rem' }}> / {item.unit}</Box></Box>
        {tracksStock(item) && (
          <Box component="span" sx={{ display: 'block', fontSize: '0.8125rem', color: !soldOut && item.stock <= item.min ? 'warning.main' : 'text.secondary' }}>
            {soldOut ? 'Stok habis' : `Stok ${number(item.stock)}`}
          </Box>
        )}
      </Box>
      {inCart > 0 && <Box component="span" sx={{ bgcolor: 'primary.main', color: '#fff', fontWeight: 700, fontSize: '0.8125rem', px: 0.75, borderRadius: 0.5 }}>{number(inCart)}<Box component="span" sx={hiddenText}> di keranjang</Box></Box>}
    </ButtonBase>
  );
}

function CartLine({ item, qty, onChange, onRemove }) {
  const step = quantityStep(item);
  return (
    <Box component="li" sx={{ py: 1.25 }}>
      <Stack direction="row" sx={{ justifyContent: 'space-between', gap: 2 }}>
        <Box sx={{ fontWeight: 600, minWidth: 0, overflowWrap: 'anywhere' }}>{item.name}</Box>
        <Box sx={{ fontWeight: 700, whiteSpace: 'nowrap' }}>{cash(item.price * qty)}</Box>
      </Stack>
      <Stack direction="row" sx={{ alignItems: 'center', gap: 0.5, ml: -1.25 }}>
        <IconButton aria-label={`Kurangi ${item.name}`} onClick={() => onChange(-step)}><Remove fontSize="small" /></IconButton>
        <Box aria-live="polite" sx={{ minWidth: 28, textAlign: 'center', fontWeight: 700 }}>{number(qty)}</Box>
        <IconButton aria-label={`Tambah ${item.name}`} onClick={() => onChange(step)}><Add fontSize="small" /></IconButton>
        <Typography variant="body2" sx={{ color: 'text.secondary', flex: 1 }}>x {cash(item.price)}</Typography>
        <IconButton aria-label={`Hapus ${item.name} dari keranjang`} onClick={onRemove}><DeleteOutlined fontSize="small" /></IconButton>
      </Stack>
    </Box>
  );
}

function Cart({ totals, onPay, onDelivery, onClose }) {
  const { data, cart, setCart, discountPercent, setDiscountPercent, delivery, setDelivery, emptyCart, notify } = useApp();
  const count = sum(cart, line => line.qty);
  const change = (item, by) => {
    const next = changeQuantity(cart, item, by);
    if (next.problem) notify(next.problem, 'error');
    setCart(next.cart);
  };
  const tooMuch = Number(discountPercent) > 100;
  return (
    <Box component="section" aria-label="Keranjang" sx={{ display: 'flex', flexDirection: 'column', minHeight: 0, height: '100%', bgcolor: '#fff' }}>
      <Stack direction="row" sx={{ alignItems: 'center', px: 2, pt: 1, minHeight: 52 }}>
        <Typography variant="h2" sx={{ flex: 1 }}>Keranjang{count > 0 && <Box component="span" sx={{ fontWeight: 400, color: 'text.secondary' }}>, {number(count)} item</Box>}</Typography>
        {(cart.length > 0 || delivery) && <Button size="small" onClick={emptyCart}>Kosongkan</Button>}
        {onClose && <IconButton aria-label="Tutup keranjang" onClick={onClose}><Close /></IconButton>}
      </Stack>
      {data.settings.deliveries && (
        <Box sx={{ px: 2, pb: 1 }}>
          <ToggleButtonGroup exclusive fullWidth value={delivery ? 'delivered' : 'taken'} aria-label="Cara menerima pesanan" onChange={(_event, value) => { if (value === 'taken') setDelivery(null); else if (value) onDelivery(); }}>
            <ToggleButton value="taken">Ambil sendiri</ToggleButton>
            <ToggleButton value="delivered">Diantar</ToggleButton>
          </ToggleButtonGroup>
          {delivery?.recipient && (
            <Stack direction="row" sx={{ alignItems: 'center', gap: 1, mt: 1 }}>
              <Box sx={{ flex: 1, minWidth: 0, fontSize: '0.875rem' }}>
                <Box sx={{ fontWeight: 600, overflowWrap: 'anywhere' }}>{delivery.recipient}</Box>
                <Box sx={{ color: 'text.secondary', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{delivery.address}</Box>
              </Box>
              <Button size="small" onClick={onDelivery} aria-label="Ubah data kirim">Ubah</Button>
            </Stack>
          )}
        </Box>
      )}
      <Box component="ul" tabIndex={cart.length > 3 ? 0 : undefined} sx={{ listStyle: 'none', m: 0, px: 2, py: 0, flex: 1, minHeight: 96, overflowY: 'auto', '& li + li': { borderTop: 1, borderColor: 'divider' } }}>
        {cart.map(line => {
          const item = data.items.find(entry => entry.id === line.id);
          return item && <CartLine key={line.id} item={item} qty={line.qty} onChange={by => change(item, by)} onRemove={() => setCart(cart.filter(entry => entry.id !== line.id))} />;
        })}
        {!cart.length && <Typography component="li" sx={{ color: 'text.secondary', py: 4, textAlign: 'center' }}>{delivery?.contents || 'Pilih barang atau jasa dari katalog untuk memulai.'}</Typography>}
      </Box>
      <TearLine sx={{ mx: 2 }} />
      <Box sx={{ px: 2, py: 1.25 }}>
        <LedgerRow label="Subtotal" value={cash(totals.subtotal)} />
        <Stack direction="row" sx={{ alignItems: 'flex-start', gap: 1.5, py: 0.5 }}>
          <Box component="label" htmlFor="discount" sx={{ color: 'text.secondary', pt: 1.25 }}>Diskon</Box>
          <PercentField
            id="discount" fullWidth={false} sx={{ width: 104 }} value={discountPercent} onChange={setDiscountPercent} disabled={!cart.length}
            error={tooMuch} helperText={tooMuch ? 'Maksimal 100%' : ''} onBlur={() => setDiscountPercent(String(totals.discountPercent || ''))}
            slotProps={{ htmlInput: { style: { textAlign: 'right' } }, formHelperText: { sx: { mx: 0, whiteSpace: 'nowrap' } } }}
          />
          <Box sx={{ flex: 1, pt: 1.25, fontSize: '0.9375rem', textAlign: 'right', whiteSpace: 'nowrap' }}>{minus(totals.discount)}</Box>
        </Stack>
        {delivery && <LedgerRow label="Ongkos kirim" value={totals.fee ? cash(totals.fee) : 'Gratis ongkir'} />}
        {data.settings.tax > 0 && <LedgerRow label={`Pajak ${number(data.settings.tax)}%`} value={cash(totals.tax)} />}
      </Box>
      <Box sx={{ bgcolor: 'primary.main', color: '#fff', p: 2 }}>
        <Stack direction="row" sx={{ justifyContent: 'space-between', alignItems: 'baseline', mb: 1.5 }}>
          <span>Total</span>
          <Box sx={{ color: brand.gold, fontSize: '2rem', fontWeight: 700, lineHeight: 1.1, letterSpacing: '-0.02em' }}>{cash(totals.total)}</Box>
        </Stack>
        <Button
          fullWidth size="large" disabled={!cart.length && !delivery} onClick={onPay}
          sx={{ bgcolor: '#fff', color: 'primary.main', fontWeight: 700, '&:hover, &:active': { bgcolor: brand.basket }, '&.Mui-disabled': { bgcolor: '#ffffff24', color: '#d5e0d9' }, '&.Mui-focusVisible': { outlineColor: '#fff' } }}
        >
          Bayar
        </Button>
      </Box>
    </Box>
  );
}

export default function Pos() {
  const { data, isAdmin, cart, setCart, discountPercent, delivery, setDelivery, notify } = useApp();
  const wide = useMediaQuery('(min-width: 900px)');
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState(ALL);
  const [cartOpen, setCartOpen] = useState(false);
  const [paying, setPaying] = useState(false);
  const [adding, setAdding] = useState(false);
  const [receipt, setReceipt] = useState(null);
  // The deliveries page starts an order with an empty form. `strict` asks for everything payment needs.
  const [form, setForm] = useState(delivery && !delivery.recipient ? { strict: false } : null);

  const active = useMemo(() => data.items.filter(item => item.active), [data.items]);
  const categories = [ALL, ...new Set(active.map(item => item.category))];
  const words = query.trim().toLowerCase();
  const shown = active.filter(item => (category === ALL || item.category === category)
    && `${item.name} ${item.code} ${item.category} ${item.type}`.toLowerCase().includes(words));
  const totals = cartTotals(cart, data.items, discountPercent, data.settings, feeOf(delivery));
  const quantities = new Map(cart.map(line => [line.id, line.qty]));

  const add = item => {
    const next = changeQuantity(cart, item, 1);
    if (next.problem) notify(next.problem, 'error');
    setCart(next.cart);
  };
  const pay = () => {
    const problem = cartProblem(cart, data.items);
    if (problem) { notify(problem, 'error'); return; }
    if (delivery && Object.keys(formProblems(delivery, { withGoods: cart.length > 0, withFee: true })).length) { setForm({ strict: true }); return; }
    setPaying(true);
  };
  const closeForm = () => {
    if (delivery && !delivery.recipient) setDelivery(null);
    setForm(null);
  };
  const editDelivery = () => setForm({ strict: false });
  const hasOrder = cart.length > 0 || !!delivery;

  return (
    <Box sx={{ display: 'grid', gridTemplateColumns: { xs: 'minmax(0, 1fr)', md: 'minmax(0, 1fr) 340px', lg: 'minmax(0, 1fr) 380px' }, gap: { md: 2.5, lg: 3 }, alignItems: 'start' }}>
      <Box sx={{ minWidth: 0, pb: { xs: hasOrder ? 9 : 0, md: 0 } }}>
        <Stack direction="row" sx={{ gap: 1.5, alignItems: 'center', mb: 1.5 }}>
          <Typography variant="h1" sx={wide ? { mr: 1 } : hiddenText}>Kasir</Typography>
          <TextField
            type="search" label="Cari item" value={query} onChange={event => setQuery(event.target.value)}
            slotProps={{ input: { endAdornment: <InputAdornment position="end"><Search aria-hidden="true" /></InputAdornment> } }}
          />
          {isAdmin && <Button variant="outlined" onClick={() => setAdding(true)} sx={{ flex: 'none' }} aria-label="Tambah item">{wide ? 'Tambah item' : 'Tambah'}</Button>}
        </Stack>
        {categories.length > 2 && (
          <Box sx={{ overflowX: 'auto', mb: 2, mx: { xs: -2, md: 0 }, px: { xs: 2, md: 0 } }}>
            <ToggleButtonGroup exclusive value={category} onChange={(_event, value) => value && setCategory(value)} aria-label="Kategori">
              {categories.map(name => <ToggleButton key={name} value={name}>{name}</ToggleButton>)}
            </ToggleButtonGroup>
          </Box>
        )}
        {shown.length ? (
          <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 215px), 1fr))', gap: 1.25 }}>
            {shown.map(item => <ItemTile key={item.id} item={item} inCart={quantities.get(item.id) || 0} onAdd={() => add(item)} />)}
          </Box>
        ) : active.length ? (
          <EmptyState title="Item tidak ditemukan" action={<Button variant="outlined" onClick={() => { setQuery(''); setCategory(ALL); }}>Tampilkan semua item</Button>}>
            Tidak ada item yang cocok dengan pencarian atau kategori ini.
          </EmptyState>
        ) : (
          <EmptyState title="Katalog masih kosong" action={isAdmin && <Button variant="contained" onClick={() => setAdding(true)}>Tambah item pertama</Button>}>
            {isAdmin ? 'Tambahkan barang atau jasa agar bisa dijual di kasir.' : 'Minta admin menambahkan barang atau jasa.'}
          </EmptyState>
        )}
      </Box>

      {wide ? (
        <Box sx={{ position: 'sticky', top: 76, height: 'calc(100dvh - 124px)', minHeight: 440, border: 1, borderColor: 'divider', borderRadius: 1, overflow: 'hidden' }}>
          <Cart totals={totals} onPay={pay} onDelivery={editDelivery} />
        </Box>
      ) : (
        <>
          {hasOrder && (
            <Box sx={{ position: 'fixed', inset: 'auto 0 calc(60px + env(safe-area-inset-bottom))', zIndex: 'appBar', p: 1.25 }}>
              <Button fullWidth variant="contained" size="large" onClick={() => setCartOpen(true)} sx={{ justifyContent: 'space-between', boxShadow: 4 }}>
                <span>{cart.length ? `Lihat keranjang, ${number(sum(cart, line => line.qty))} item` : 'Lihat kiriman'}</span>
                <Box component="span" sx={{ color: brand.gold, fontWeight: 700 }}>{cash(totals.total)}</Box>
              </Button>
            </Box>
          )}
          <Drawer anchor="bottom" open={cartOpen} onClose={() => setCartOpen(false)} slotProps={{ paper: { 'aria-label': 'Keranjang', sx: { height: '92dvh' } } }}>
            <Cart totals={totals} onPay={pay} onDelivery={editDelivery} onClose={() => setCartOpen(false)} />
          </Drawer>
        </>
      )}

      {paying && <Checkout totals={totals} onClose={() => setPaying(false)} onPaid={sale => { setPaying(false); setCartOpen(false); setReceipt(sale); }} />}
      {form && (
        <DeliveryForm
          title="Data kirim" submitLabel="Simpan data kirim" initial={delivery || newDelivery(data.settings)} strict={form.strict}
          hasGoods={cart.length > 0} withFee onSave={next => { setDelivery(next); setForm(null); }} onClose={closeForm}
        />
      )}
      {adding && <ItemForm onClose={() => setAdding(false)} />}
      {receipt && <ReceiptDialog justPaid sale={receipt} onClose={() => setReceipt(null)} />}
    </Box>
  );
}
