import { useCallback, useEffect, useRef, useState } from 'react';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import IconButton from '@mui/material/IconButton';
import Menu from '@mui/material/Menu';
import MenuItem from '@mui/material/MenuItem';
import Skeleton from '@mui/material/Skeleton';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import DirectionsOutlined from '@mui/icons-material/DirectionsOutlined';
import MoreVert from '@mui/icons-material/MoreVert';
import PhoneOutlined from '@mui/icons-material/PhoneOutlined';
import WhatsApp from '@mui/icons-material/WhatsApp';
import { backend } from '#backend';
import { useApp } from '../app-context.js';
import { PageTabs, TabPanel } from '../components/Books.jsx';
import { ConfirmDialog, DateRange, EmptyState, PageHeader, Panel } from '../components/common.jsx';
import DeliveryForm from '../components/DeliveryForm.jsx';
import DeliveryNote from '../components/DeliveryNote.jsx';
import { DeliveredDialog, FailedDialog } from '../components/DeliveryOutcome.jsx';
import { elapsed, EMPTY_DELIVERY, isFinished, STATUS, toForm, toRecord } from '../lib/delivery.js';
import { deliveryErrorText } from '../lib/errors.js';
import { formatDateTime, monthStart, number, today } from '../lib/format.js';
import { phoneDigits, routeUrl, whatsappUrl } from '../lib/places.js';
import { hrefFor, useRouteTarget } from '../lib/routes.js';
import { brand } from '../theme.js';

const TABS = { active: 'Aktif', finished: 'Riwayat' };
const contents = delivery => delivery.contents || delivery.items.map(line => `${number(line.qty)}x ${line.name}`).join(', ');
const rowId = id => `delivery-${id}`;
// The pressed control often disappears with the old status, which would send keyboard users back to the top.
const keepPlace = id => setTimeout(() => {
  if (document.activeElement === document.body) (document.getElementById(rowId(id)) || document.querySelector('main'))?.focus({ preventScroll: true });
});
const outside = { target: '_blank', rel: 'noreferrer' };

function RowMenu({ delivery, canManage, isAdmin, onOpen }) {
  const [anchor, setAnchor] = useState(null);
  const pick = kind => { setAnchor(null); onOpen(kind, delivery); };
  const active = !isFinished(delivery);
  return (
    <>
      <IconButton aria-label={`Tindakan lain untuk ${delivery.number}`} aria-haspopup="menu" aria-expanded={!!anchor} onClick={event => setAnchor(event.currentTarget)}><MoreVert /></IconButton>
      <Menu anchorEl={anchor} open={!!anchor} onClose={() => setAnchor(null)} slotProps={{ paper: { elevation: 4 } }}>
        <MenuItem sx={{ minHeight: 44 }} onClick={() => pick('note')}>Surat jalan</MenuItem>
        {active && canManage && <MenuItem sx={{ minHeight: 44 }} onClick={() => pick('edit')}>Ubah data kirim</MenuItem>}
        {isAdmin && active && delivery.status !== 'on_the_way' && <MenuItem sx={{ minHeight: 44, color: 'error.main' }} onClick={() => pick('cancel')}>Batalkan pengiriman</MenuItem>}
      </Menu>
    </>
  );
}

function StatusLine({ delivery }) {
  const bad = delivery.status === 'failed' || delivery.status === 'cancelled';
  const since = elapsed(delivery.statusAt);
  return (
    <Box sx={{ fontSize: '0.875rem' }}>
      <Box component="b" sx={{ color: bad ? 'error.main' : 'primary.main' }}>{STATUS[delivery.status]}</Box>
      <Box component="span" sx={{ color: 'text.secondary' }}>
        {isFinished(delivery) ? `, ${formatDateTime(delivery.statusAt)}` : since === 'baru saja' ? `, ${since}` : `, sudah ${since}`}
        {delivery.reason && `. ${delivery.reason}`}
        {delivery.receivedBy && `. Diterima oleh ${delivery.receivedBy}`}
      </Box>
    </Box>
  );
}

function Delivery({ delivery, marked, people, canManage, isAdmin, busy, onAssign, onStatus, onOpen }) {
  const active = !isFinished(delivery);
  const { status, recipient } = delivery;
  const known = people.some(person => person.id === delivery.courierId);
  return (
    <Box component="li" id={rowId(delivery.id)} tabIndex={-1} sx={{ display: 'grid', gridTemplateColumns: { xs: 'minmax(0, 1fr)', md: 'minmax(0, 1fr) 240px' }, gap: { xs: 1.5, md: 4 }, p: 2, bgcolor: marked ? brand.basket : undefined, '& + &': { borderTop: 1, borderColor: 'divider' } }}>
      <Box sx={{ minWidth: 0, overflowWrap: 'anywhere' }}>
        <Stack direction="row" sx={{ justifyContent: 'space-between', gap: 1 }}>
          <Box sx={{ minWidth: 0 }}>
            <StatusLine delivery={delivery} />
            <Typography variant="h2" component="h3" sx={{ mt: 0.25 }}>{recipient}</Typography>
          </Box>
          <Box sx={{ flex: 'none', mt: -0.75, mr: -1 }}><RowMenu delivery={delivery} canManage={canManage} isAdmin={isAdmin} onOpen={onOpen} /></Box>
        </Stack>
        <Box sx={{ whiteSpace: 'pre-line' }}>{delivery.address}</Box>
        {delivery.landmark && <Box sx={{ color: 'text.secondary' }}>Patokan: {delivery.landmark}</Box>}
        {delivery.note && <Box sx={{ color: 'text.secondary' }}>Catatan: {delivery.note}</Box>}
        <Box sx={{ mt: 1, fontSize: '0.875rem' }}>{contents(delivery)}</Box>
        <Box sx={{ color: 'text.secondary', fontSize: '0.8125rem' }}>{delivery.number}, dibuat {delivery.creatorName || 'pengguna lama'} {formatDateTime(delivery.createdAt)}</Box>
        {active && (
          <Stack direction={{ xs: 'column', sm: 'row' }} sx={{ flexWrap: 'wrap', gap: 1, mt: 1.5 }}>
            <Box>
              <Button variant="outlined" startIcon={<DirectionsOutlined />} href={routeUrl(delivery.place, delivery.address)} sx={{ width: { xs: '100%', sm: 'auto' } }} {...outside}>Buka rute di Maps</Button>
              {!delivery.place && <Typography variant="body2" sx={{ color: 'text.secondary', mt: 0.5 }}>Dicari dari alamat, periksa titiknya di Maps.</Typography>}
            </Box>
            <Stack direction="row" sx={{ gap: 1, '& > a': { flex: { xs: 1, sm: 'none' } } }}>
              <Button startIcon={<PhoneOutlined />} href={`tel:${phoneDigits(delivery.phone)}`} aria-label={`Telepon ${recipient}`}>Telepon</Button>
              <Button startIcon={<WhatsApp />} href={whatsappUrl(delivery.phone)} aria-label={`WhatsApp ${recipient}`} {...outside}>WhatsApp</Button>
            </Stack>
          </Stack>
        )}
      </Box>
      <Stack sx={{ gap: 1, justifyContent: 'flex-start' }}>
        {active && canManage ? (
          <TextField
            select label="Pengantar" value={delivery.courierId} onChange={event => onAssign(event.target.value)}
            helperText={status === 'waiting' && !delivery.courierId ? 'Pilih pengantar sebelum mulai antar.' : ''}
          >
            {delivery.courierId && !known && <MenuItem value={delivery.courierId}>{delivery.courierName}</MenuItem>}
            {people.map(person => <MenuItem key={person.id} value={person.id} sx={{ minHeight: 44 }}>{person.name}</MenuItem>)}
          </TextField>
        ) : <Box sx={{ color: 'text.secondary', fontSize: '0.875rem' }}>Pengantar: {delivery.courierName || 'belum dipilih'}</Box>}
        {status === 'waiting' && <Button variant="contained" disabled={!delivery.courierId} loading={busy} onClick={() => onStatus('on_the_way')} aria-label={`Mulai antar ke ${recipient}`}>Mulai antar</Button>}
        {status === 'on_the_way' && (
          <>
            <Button variant="contained" disabled={busy} onClick={() => onOpen('delivered', delivery)} aria-label={`Sudah diterima ${recipient}`}>Sudah diterima</Button>
            <Button color="error" disabled={busy} onClick={() => onOpen('failed', delivery)} aria-label={`Gagal diantar ke ${recipient}`}>Gagal diantar</Button>
          </>
        )}
        {status === 'failed' && canManage && <Button variant="contained" loading={busy} onClick={() => onStatus('waiting')} aria-label={`Kirim ulang ke ${recipient}`}>Kirim ulang</Button>}
      </Stack>
    </Box>
  );
}

export default function Deliveries() {
  const { user, business, isAdmin, setDelivery, notify } = useApp();
  const [tab, setTab] = useState('active');
  const [range, setRange] = useState({ from: monthStart(), to: today() });
  const [loaded, setLoaded] = useState(null);
  const [people, setPeople] = useState([]);
  const [problem, setProblem] = useState('');
  const [busyId, setBusyId] = useState(null);
  const [open, setOpen] = useState(null);
  const request = useRef(0);
  const target = useRouteTarget();
  const shown = useRef('');
  const { from, to } = range;
  const view = tab === 'active' ? tab : `${from} ${to}`;
  const rows = loaded?.view === view ? loaded.rows : null;

  const load = useCallback(async () => {
    const current = ++request.current;
    setProblem('');
    try {
      const [list, members] = await Promise.all([
        backend.listDeliveries(business.id, view === 'active' ? undefined : { from, to }), backend.listDeliveryPeople(business.id)
      ]);
      if (current !== request.current) return;
      setLoaded({ view, rows: list });
      setPeople(members);
    } catch (error) {
      console.error(error);
      if (current === request.current) setProblem('Daftar pengiriman belum bisa dimuat. Periksa koneksi, lalu coba lagi.');
    }
  }, [business.id, view, from, to]);
  useEffect(() => { void load(); return () => { request.current += 1; }; }, [load]);

  // Newest deliveries are last in the list, so the one just paid for may be off screen.
  useEffect(() => {
    const wanted = shown.current !== target && rows?.find(row => row.number === target);
    if (!wanted) return;
    shown.current = target;
    const row = document.getElementById(rowId(wanted.id));
    row?.focus({ preventScroll: true });
    row?.scrollIntoView({ block: 'center' });
  }, [rows, target]);

  const run = async (delivery, action, done) => {
    if (busyId) return;
    setBusyId(delivery.id);
    try { await action(); notify(done); } catch (error) { notify(deliveryErrorText(error), 'error'); }
    await load();
    setBusyId(null);
    keepPlace(delivery.id);
  };
  // Dialogs show the error themselves and stay open.
  const save = async (id, action, done) => {
    try { await action(); } catch (error) { void load(); throw new Error(deliveryErrorText(error)); }
    notify(done);
    await load();
    keepPlace(id);
  };
  const close = () => setOpen(null);
  const { kind, delivery } = open || {};
  const start = () => { setDelivery(current => current || EMPTY_DELIVERY); window.location.hash = hrefFor('kasir'); };

  return (
    <>
      <PageHeader title="Pengiriman" note={isAdmin ? '' : 'Yang Anda buat atau antar'}>
        <Stack direction="row" sx={{ gap: 1 }}>
          <Button onClick={load}>Muat ulang</Button>
          <Button variant="outlined" onClick={start}>Buat pengiriman</Button>
        </Stack>
      </PageHeader>
      <PageTabs label="Pengiriman" tabs={TABS} value={tab} onChange={setTab} />
      <TabPanel id={tab}>
        {tab === 'finished' && <Box sx={{ mb: 2 }}><DateRange {...range} onChange={setRange} latest={today()} /></Box>}
        {problem && <Alert severity="error" action={<Button color="inherit" size="small" onClick={load}>Coba lagi</Button>} sx={{ mb: 2 }}>{problem}</Alert>}
        {(rows || !problem) && (
          <Panel>
            {!rows && <Box role="status" sx={{ p: 2 }}><Typography variant="body2">Memuat pengiriman…</Typography><Skeleton width="60%" /><Skeleton width="40%" /></Box>}
            {rows?.length === 0 && (tab === 'active'
              ? <EmptyState title="Belum ada pengiriman">Pilih Diantar di Kasir untuk membuatnya.</EmptyState>
              : <EmptyState title="Tidak ada pengiriman yang berakhir pada periode ini">Ubah tanggal untuk melihat pengiriman lain.</EmptyState>)}
            {rows?.length > 0 && (
              <Box component="ul" sx={{ listStyle: 'none', m: 0, p: 0 }}>
                {rows.map(row => (
                  <Delivery
                    key={row.id} delivery={row} marked={row.number === target} people={people} isAdmin={isAdmin} canManage={isAdmin || row.createdBy === user.id} busy={busyId === row.id}
                    onAssign={id => run(row, () => backend.assignDelivery(row, id), 'Pengantar disimpan.')}
                    onStatus={status => run(row, () => backend.setDeliveryStatus(row, status), status === 'on_the_way' ? 'Pengiriman dimulai.' : 'Pengiriman kembali menunggu.')}
                    onOpen={(next, target) => setOpen({ kind: next, delivery: target })}
                  />
                ))}
              </Box>
            )}
          </Panel>
        )}
      </TabPanel>
      {kind === 'note' && <DeliveryNote delivery={delivery} onClose={close} />}
      {kind === 'edit' && (
        <DeliveryForm
          title={`Ubah ${delivery.number}`} submitLabel="Simpan perubahan" initial={toForm(delivery)} hasGoods={!delivery.contents} onClose={close}
          onSave={async form => { await save(delivery.id, () => backend.updateDelivery(delivery, toRecord(form)), 'Data kirim diperbarui.'); close(); }}
        />
      )}
      {kind === 'delivered' && <DeliveredDialog delivery={delivery} onClose={close} onSave={values => save(delivery.id, () => backend.setDeliveryStatus(delivery, 'delivered', values), 'Pengiriman selesai.')} />}
      {kind === 'failed' && <FailedDialog delivery={delivery} onClose={close} onSave={values => save(delivery.id, () => backend.setDeliveryStatus(delivery, 'failed', values), 'Pengiriman ditandai gagal.')} />}
      {kind === 'cancel' && (
        <ConfirmDialog
          title="Batalkan pengiriman?" confirmLabel="Batalkan pengiriman" cancelLabel="Kembali" reasonLabel="Alasan pembatalan" onClose={close}
          onConfirm={reason => save(delivery.id, () => backend.setDeliveryStatus(delivery, 'cancelled', { reason }), 'Pengiriman dibatalkan.')}
        >
          {delivery.number} untuk {delivery.recipient}. Uang dan stok tidak kembali dengan sendirinya. Jika pesanannya juga batal, batalkan {delivery.saleNumber} di halaman Transaksi.
        </ConfirmDialog>
      )}
    </>
  );
}
