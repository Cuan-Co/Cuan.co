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
import LocationLinkDialog from '../components/LocationLink.jsx';
import { DeliveredDialog, FailedDialog } from '../components/DeliveryOutcome.jsx';
import { CourierPosition, LiveLinkDialog, SharingPanel, StartDialog } from '../components/Sharing.jsx';
import { elapsed, farFromShop, isFinished, lengthText, linkText, newDelivery, STATUS, toForm, toRecord } from '../lib/delivery.js';
import { deliveryErrorText } from '../lib/errors.js';
import { formatDate, formatDateTime, keyDate, monthStart, number, today } from '../lib/format.js';
import { phoneDigits, routeUrl, whatsappUrl } from '../lib/places.js';
import { hrefFor, useRouteTarget } from '../lib/routes.js';
import { usePositionSharing } from '../lib/sharing.js';
import { brand } from '../theme.js';

const TABS = { active: 'Aktif', finished: 'Riwayat' };
const beforeTrip = delivery => delivery.status === 'waiting' || delivery.status === 'failed';
const contents = delivery => delivery.contents || delivery.items.map(line => `${number(line.qty)}x ${line.name}`).join(', ');
const rowId = id => `delivery-${id}`;
// The pressed control often disappears with the old status, which would send keyboard users back to the top.
const keepPlace = id => setTimeout(() => {
  if (document.activeElement === document.body) (document.getElementById(rowId(id)) || document.querySelector('main'))?.focus({ preventScroll: true });
});
// Positions change all the time on a trip. Otherwise only a new or changed delivery can appear.
const CHECK_MOVING = 5000;
const CHECK_IDLE = 30000;
const COURIER_DAYS = 30; // list_deliveries gives couriers no older ones.
const courierRange = () => ({ from: keyDate(Date.now() - COURIER_DAYS * 86400000), to: today() });
const outside = { target: '_blank', rel: 'noreferrer' };

function RowMenu({ delivery, canManage, canAsk, canErase, isAdmin, onOpen }) {
  const [anchor, setAnchor] = useState(null);
  const pick = kind => { setAnchor(null); onOpen(kind, delivery); };
  const active = !isFinished(delivery);
  if (delivery.erasedAt) return null;
  return (
    <>
      <IconButton aria-label={`Tindakan lain untuk ${delivery.number}`} aria-haspopup="menu" aria-expanded={!!anchor} onClick={event => setAnchor(event.currentTarget)}><MoreVert /></IconButton>
      <Menu anchorEl={anchor} open={!!anchor} onClose={() => setAnchor(null)} slotProps={{ paper: { elevation: 4 } }}>
        <MenuItem sx={{ minHeight: 44 }} onClick={() => pick('note')}>Surat jalan</MenuItem>
        {active && canManage && <MenuItem sx={{ minHeight: 44 }} onClick={() => pick('edit')}>Ubah data kirim</MenuItem>}
        {canAsk && <MenuItem sx={{ minHeight: 44 }} onClick={() => pick('ask')}>Minta titik ke pelanggan</MenuItem>}
        {isAdmin && canErase && !active && <MenuItem sx={{ minHeight: 44, color: 'error.main' }} onClick={() => pick('erase')}>Hapus data penerima</MenuItem>}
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

/** `settings` are those of the shop, to know where it is and what the database supports. */
function Delivery({ delivery, settings, marked, people, canManage, isAdmin, isMine, busy, onAssign, onStatus, onOpen }) {
  const active = !isFinished(delivery);
  const { status, recipient } = delivery;
  const known = people.some(person => person.id === delivery.courierId);
  const canAsk = canManage && settings.customerLinks && beforeTrip(delivery);
  const link = active && linkText(delivery.link);
  const far = active && farFromShop(delivery.place, settings.shopPlace);
  return (
    <Box component="li" id={rowId(delivery.id)} tabIndex={-1} sx={{ display: 'grid', gridTemplateColumns: { xs: 'minmax(0, 1fr)', md: 'minmax(0, 1fr) 240px' }, gap: { xs: 1.5, md: 4 }, p: 2, bgcolor: marked ? brand.basket : undefined, '& + &': { borderTop: 1, borderColor: 'divider' } }}>
      <Box sx={{ minWidth: 0, overflowWrap: 'anywhere' }}>
        <Stack direction="row" sx={{ justifyContent: 'space-between', gap: 1 }}>
          <Box sx={{ minWidth: 0 }}>
            <StatusLine delivery={delivery} />
            <Typography variant="h2" component="h3" sx={{ mt: 0.25 }}>{delivery.erasedAt ? 'Data penerima dihapus' : recipient}</Typography>
            {delivery.erasedAt && <Box sx={{ color: 'text.secondary', fontSize: '0.875rem' }}>Pada {formatDate(delivery.erasedAt)}</Box>}
          </Box>
          <Box sx={{ flex: 'none', mt: -0.75, mr: -1 }}><RowMenu delivery={delivery} canManage={canManage} canAsk={canAsk} canErase={settings.customerLinks} isAdmin={isAdmin} onOpen={onOpen} /></Box>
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
        {link && <Typography variant="body2" sx={{ mt: 1 }}>{link}</Typography>}
        {far > 0 && <Typography variant="body2" sx={{ mt: 1, color: 'warning.main' }}>Titik tujuan {lengthText(far)} dari toko, garis lurus. Periksa titiknya sebelum berangkat.</Typography>}
        {canAsk && !delivery.place && <Button size="small" onClick={() => onOpen('ask', delivery)} aria-label={`Minta titik ke ${recipient}`} sx={{ mt: 0.5, ml: -0.625 }}>Minta titik ke pelanggan</Button>}
        {status === 'on_the_way' && !isMine && delivery.position !== undefined && <CourierPosition delivery={delivery} />}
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
            {isMine && delivery.position !== undefined && (
              <Button disabled={busy} onClick={() => onOpen('link', delivery)} aria-label={`${delivery.liveUrl ? 'Ubah' : 'Tempel'} tautan lokasi untuk ${recipient}`}>{delivery.liveUrl ? 'Ubah tautan lokasi' : 'Tempel tautan lokasi'}</Button>
            )}
          </>
        )}
        {status === 'failed' && canManage && <Button variant="contained" loading={busy} onClick={() => onStatus('waiting')} aria-label={`Kirim ulang ke ${recipient}`}>Kirim ulang</Button>}
      </Stack>
    </Box>
  );
}

export default function Deliveries() {
  const { user, business, data: { settings }, role, isAdmin, setDelivery, notify } = useApp();
  const isCourier = role === 'courier';
  const [tab, setTab] = useState('active');
  const [range, setRange] = useState(() => (isCourier ? courierRange() : { from: monthStart(), to: today() }));
  const [active, setActive] = useState(null);
  const [finished, setFinished] = useState(null);
  const [people, setPeople] = useState([]);
  const [problem, setProblem] = useState('');
  const [busyId, setBusyId] = useState(null);
  const [open, setOpen] = useState(null);
  const request = useRef(0);
  const target = useRouteTarget();
  const shown = useRef('');
  const { from, to } = range;
  const period = tab === 'finished' ? `${from} ${to}` : '';
  const rows = !period ? active : finished?.period === period ? finished.rows : null;
  const isMine = row => row.courierId === user.id;

  const load = useCallback(async () => {
    const current = ++request.current;
    setProblem('');
    try {
      const [list, past, members] = await Promise.all([
        backend.listDeliveries(business.id), period && backend.listDeliveries(business.id, { from, to }), isCourier ? [] : backend.listDeliveryPeople(business.id)
      ]);
      if (current !== request.current) return;
      setActive(list);
      if (period) setFinished({ period, rows: past });
      setPeople(members);
    } catch (error) {
      console.error(error);
      if (current !== request.current) return;
      setProblem('Daftar pengiriman belum bisa dimuat. Periksa koneksi, lalu coba lagi.');
      setActive(list => list && [...list]); // Plans the next check.
    }
  }, [business.id, isCourier, period, from, to]);
  useEffect(() => { void load(); return () => { request.current += 1; }; }, [load]);

  // Every answer sets the list again, also after a failure, so the next check follows and the shown ages stay right.
  useEffect(() => {
    if (tab !== 'active' || !active) return undefined;
    const check = async () => {
      if (document.hidden) return;
      const current = request.current;
      try {
        const seen = await backend.checkDeliveries(business.id);
        if (current !== request.current || !seen) return;
        if (seen.size !== active.length || active.some(row => seen.get(row.id)?.version !== row.version)) { await load(); return; }
        setProblem('');
        setActive(active.map(row => ({ ...row, ...seen.get(row.id) })));
      } catch (error) {
        console.error(error);
        if (current !== request.current) return;
        if (error.code === '42501') await load(); else setActive([...active]);
      }
    };
    const timer = setTimeout(check, active.some(row => row.status === 'on_the_way') ? CHECK_MOVING : CHECK_IDLE);
    document.addEventListener('visibilitychange', check);
    return () => { clearTimeout(timer); document.removeEventListener('visibilitychange', check); };
  }, [tab, active, business.id, load]);

  const trips = active?.filter(row => row.status === 'on_the_way' && isMine(row) && row.position !== undefined);
  const sharing = usePositionSharing({ businessId: business.id, userId: user.id, delivering: trips && trips.length > 0, onEnded: load });
  const stopSharing = async () => {
    try { await sharing.stop(); notify('Posisi Anda tidak dibagikan lagi.'); } catch (error) {
      console.error(error);
      notify('Koneksi terputus. Posisi baru tidak dikirim, tetapi posisi terakhir belum terhapus.', 'error');
    }
    await load();
  };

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
  const changeStatus = (row, status) => {
    if (status === 'on_the_way' && isMine(row) && row.position !== undefined) { setOpen({ kind: 'start', delivery: row }); return; }
    void run(row, () => backend.setDeliveryStatus(row, status), status === 'on_the_way' ? 'Pengiriman dimulai.' : 'Pengiriman kembali menunggu.');
  };
  const start = () => { setDelivery(current => current || newDelivery(settings)); window.location.hash = hrefFor('kasir'); };

  return (
    <>
      <PageHeader title="Pengiriman" note={isAdmin ? '' : isCourier ? 'Tugas mengantar Anda' : 'Yang Anda buat atau antar'}>
        <Stack direction="row" sx={{ gap: 1 }}>
          <Button onClick={load}>Muat ulang</Button>
          {!isCourier && <Button variant="outlined" onClick={start}>Buat pengiriman</Button>}
        </Stack>
      </PageHeader>
      {trips?.length > 0 && <SharingPanel sharing={sharing} stored={trips.some(row => row.position)} onStop={stopSharing} />}
      <PageTabs label="Pengiriman" tabs={TABS} value={tab} onChange={setTab} />
      <TabPanel id={tab}>
        {tab === 'finished' && (isCourier
          ? <Typography variant="body2" sx={{ mb: 2, color: 'text.secondary' }}>{COURIER_DAYS} hari terakhir</Typography>
          : <Box sx={{ mb: 2 }}><DateRange {...range} onChange={setRange} latest={today()} /></Box>)}
        {problem && <Alert severity="error" action={<Button color="inherit" size="small" onClick={load}>Coba lagi</Button>} sx={{ mb: 2 }}>{problem}</Alert>}
        {(rows || !problem) && (
          <Panel>
            {!rows && <Box role="status" sx={{ p: 2 }}><Typography variant="body2">Memuat pengiriman…</Typography><Skeleton width="60%" /><Skeleton width="40%" /></Box>}
            {rows?.length === 0 && isCourier && (tab === 'active'
              ? <EmptyState title="Belum ada tugas">Tugas baru muncul di sini setelah admin atau kasir memilih Anda.</EmptyState>
              : <EmptyState title={`Belum ada kiriman yang berakhir dalam ${COURIER_DAYS} hari terakhir`} />)}
            {rows?.length === 0 && !isCourier && (tab === 'active'
              ? <EmptyState title="Belum ada pengiriman">Pilih Diantar di Kasir untuk membuatnya.</EmptyState>
              : <EmptyState title="Tidak ada pengiriman yang berakhir pada periode ini">Ubah tanggal untuk melihat pengiriman lain.</EmptyState>)}
            {rows?.length > 0 && (
              <Box component="ul" sx={{ listStyle: 'none', m: 0, p: 0 }}>
                {rows.map(row => (
                  <Delivery
                    key={row.id} delivery={row} settings={settings} marked={row.number === target} people={people} isAdmin={isAdmin} isMine={isMine(row)} busy={busyId === row.id}
                    canManage={isAdmin || (!isCourier && row.createdBy === user.id)}
                    onAssign={id => run(row, () => backend.assignDelivery(row, id), 'Pengantar disimpan.')}
                    onStatus={status => changeStatus(row, status)}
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
      {kind === 'start' && (
        <StartDialog
          delivery={delivery} onClose={close}
          onStart={async share => {
            await save(delivery.id, () => backend.setDeliveryStatus(delivery, 'on_the_way'), 'Pengiriman dimulai.');
            if (share) sharing.start(); else if (sharing.on) await stopSharing();
          }}
        />
      )}
      {kind === 'link' && <LiveLinkDialog delivery={delivery} onClose={close} onSave={url => save(delivery.id, () => backend.setLiveLocation(delivery.id, url), url ? 'Tautan lokasi disimpan.' : 'Tautan lokasi dihapus.')} />}
      {kind === 'delivered' && <DeliveredDialog delivery={delivery} onClose={close} onSave={values => save(delivery.id, () => backend.setDeliveryStatus(delivery, 'delivered', values), 'Pengiriman selesai.')} />}
      {kind === 'failed' && <FailedDialog delivery={delivery} onClose={close} onSave={values => save(delivery.id, () => backend.setDeliveryStatus(delivery, 'failed', values), 'Pengiriman ditandai gagal.')} />}
      {kind === 'ask' && (
        <LocationLinkDialog
          delivery={delivery} shopName={settings.name} onClose={close}
          onCreate={async () => {
            let token;
            try { token = await backend.createLocationLink(delivery); } catch (error) { throw new Error(deliveryErrorText(error)); } finally { void load(); }
            return token;
          }}
        />
      )}
      {kind === 'erase' && (
        <ConfirmDialog
          title="Hapus data penerima?" confirmLabel="Hapus data penerima" onClose={close}
          onConfirm={() => save(delivery.id, () => backend.eraseRecipient(delivery), 'Data penerima dihapus.')}
        >
          Nama, nomor telepon, alamat, patokan, catatan, titik lokasi, dan nama penerima barang pada {delivery.number} dihapus permanen. Isi kiriman, riwayat status, dan transaksi {delivery.saleNumber} tidak berubah.
        </ConfirmDialog>
      )}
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
