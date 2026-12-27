import { useState } from 'react';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import { positionText } from '../lib/delivery.js';
import { formatDate } from '../lib/format.js';
import { mapsLink, mapUrl } from '../lib/places.js';
import { OutcomeDialog } from './DeliveryOutcome.jsx';
import { Panel } from './common.jsx';

const outside = { target: '_blank', rel: 'noreferrer' };

/** `onStart` gets whether the position is shared. */
export function StartDialog({ delivery, onStart, onClose }) {
  const [busy, setBusy] = useState('');
  const [problem, setProblem] = useState('');
  const start = async share => {
    setBusy(share ? 'share' : 'plain');
    setProblem('');
    try { await onStart(share); onClose(); } catch (error) { setProblem(error.message); setBusy(''); }
  };
  return (
    <Dialog open onClose={busy ? undefined : onClose} maxWidth="xs" fullWidth aria-labelledby="start-title">
      <DialogTitle id="start-title">Bagikan posisi selama mengantar?</DialogTitle>
      <DialogContent>
        <Typography>{delivery.number} untuk {delivery.recipient}.</Typography>
        <Typography sx={{ mt: 1.5, color: 'text.secondary' }}>
          Admin dan pembuat pengiriman melihat posisi Anda sampai pengantaran selesai. Hanya posisi terakhir yang disimpan, lalu dihapus saat tidak ada lagi kiriman yang Anda antar.
        </Typography>
        <Typography sx={{ mt: 1.5, color: 'text.secondary' }}>Jika setuju, browser akan meminta izin lokasi. Anda bisa berhenti membagikan kapan saja.</Typography>
        {problem && <Alert severity="error" sx={{ mt: 2 }}>{problem}</Alert>}
      </DialogContent>
      <DialogActions disableSpacing sx={{ flexDirection: 'column', alignItems: 'stretch', gap: 1 }}>
        <Button variant="contained" autoFocus disabled={busy === 'plain'} loading={busy === 'share'} onClick={() => start(true)}>Mulai dan bagikan posisi</Button>
        <Button variant="outlined" disabled={busy === 'share'} loading={busy === 'plain'} onClick={() => start(false)}>Mulai tanpa membagikan</Button>
        <Button disabled={!!busy} onClick={onClose}>Kembali</Button>
      </DialogActions>
    </Dialog>
  );
}

export function LiveLinkDialog({ delivery, onSave, onClose }) {
  const [text, setText] = useState(delivery.liveUrl);
  const [problem, setProblem] = useState('');
  const submit = async () => {
    const url = mapsLink(text);
    if (text.trim() && !url) { setProblem('Tempel tautan dari Google Maps.'); return false; }
    return onSave(url);
  };
  return (
    <OutcomeDialog
      title="Lokasi langsung dari Google Maps" submitLabel="Simpan tautan" onSubmit={submit} onClose={onClose}
      note="Dengan tautan ini, posisi Anda tetap terlihat saat Cuan.Co tertutup. Di Google Maps, ketuk foto profil, pilih Berbagi lokasi, tentukan lamanya, lalu salin tautannya."
    >
      <TextField
        autoFocus type="url" label="Tautan berbagi lokasi" value={text} onChange={event => { setText(event.target.value); setProblem(''); }}
        error={!!problem} helperText={problem || 'Kosongkan untuk menghapus tautan.'} slotProps={{ htmlInput: { maxLength: 2048, autoComplete: 'off' } }}
      />
      <Typography variant="body2" sx={{ mt: 2, color: 'text.secondary' }}>
        Tautan hilang dari Cuan.Co saat pengantaran berakhir. Google Maps tetap membagikan lokasi sampai waktunya habis, jadi hentikan juga di sana.
      </Typography>
    </OutcomeDialog>
  );
}

/** Where the courier is, for the admin and whoever made the delivery. */
export function CourierPosition({ delivery }) {
  const { position, place, liveUrl } = delivery;
  const text = position && positionText(position, place);
  return (
    <Box sx={{ mt: 1.5 }}>
      <Box sx={{ fontWeight: 600 }}>{text ? text.title : liveUrl ? 'Lokasi dibagikan lewat Google Maps' : 'Lokasi tidak dibagikan'}</Box>
      {text?.detail && <Box sx={{ color: 'text.secondary', fontSize: '0.875rem' }}>{text.detail}</Box>}
      {(position || liveUrl) && (
        <Stack direction={{ xs: 'column', sm: 'row' }} sx={{ gap: 1, mt: 1, alignItems: { sm: 'flex-start' } }}>
          {position && <Button variant="outlined" href={mapUrl(position)} aria-label={`Lihat posisi di Maps, pengantar ke ${delivery.recipient}`} {...outside}>Lihat posisi di Maps</Button>}
          {liveUrl && <Button variant="outlined" href={liveUrl} aria-label={`Lihat lokasi langsung di Maps, pengantar ke ${delivery.recipient}`} {...outside}>Lihat lokasi langsung di Maps</Button>}
        </Stack>
      )}
    </Box>
  );
}

const sentAt = at => formatDate(at, { hour: '2-digit', minute: '2-digit' });
const PAUSES = 'Berhenti sementara saat Anda membuka halaman atau aplikasi lain, atau saat layar mati.';

/** `stored` is whether others can still see a position of this courier. */
function describe({ on, state }, stored) {
  if (!on) {
    return stored
      ? ['Posisi terakhir Anda masih terlihat', 'HP ini tidak mengirim posisi baru. Hapus posisi itu, atau lanjutkan membagikan.']
      : ['Posisi Anda tidak dibagikan', 'Jika dibagikan, admin dan pembuat pengiriman melihat posisi Anda sampai pengantaran selesai.'];
  }
  switch (state.status) {
    case 'sharing': return ['Posisi Anda sedang dibagikan', `Terakhir dikirim pukul ${sentAt(state.at)}. ${PAUSES}`];
    case 'denied': return ['Izin lokasi ditolak', 'Anda tetap bisa menyelesaikan pengantaran. Untuk membagikan posisi, izinkan lokasi untuk situs ini di pengaturan browser, lalu tekan Coba lagi.'];
    case 'lost': return ['Posisi belum terbaca', `${state.message} Pencarian diulang sendiri.`];
    case 'unsent': return ['Posisi belum terkirim', 'Koneksi terputus. Pengiriman diulang sendiri.'];
    default: return ['Mencari posisi Anda…', 'Izinkan lokasi jika browser memintanya.'];
  }
}

export function SharingPanel({ sharing, stored, onStop }) {
  const [busy, setBusy] = useState(false);
  const [title, detail] = describe(sharing, stored);
  const denied = sharing.on && sharing.state.status === 'denied';
  const stop = async () => { setBusy(true); await onStop(); setBusy(false); };
  return (
    <Panel component="section" aria-label="Berbagi posisi" sx={{ p: 2, mb: 2, display: 'flex', flexDirection: { xs: 'column', sm: 'row' }, gap: { xs: 1.5, sm: 3 }, alignItems: { sm: 'center' }, justifyContent: 'space-between' }}>
      <Box sx={{ minWidth: 0 }}>
        <Box role="status" sx={{ fontWeight: 600 }}>{title}</Box>
        <Box sx={{ color: 'text.secondary', fontSize: '0.875rem' }}>{detail}</Box>
      </Box>
      <Stack direction={{ xs: 'column', md: 'row' }} sx={{ gap: 1, flex: 'none' }}>
        {(!sharing.on || denied) && <Button variant="outlined" disabled={busy} onClick={sharing.start}>{denied ? 'Coba lagi' : 'Bagikan posisi'}</Button>}
        {(sharing.on || stored) && <Button color="error" loading={busy} onClick={stop}>{!sharing.on ? 'Hapus posisi' : denied ? 'Lanjut tanpa posisi' : 'Berhenti membagikan'}</Button>}
      </Stack>
    </Panel>
  );
}
