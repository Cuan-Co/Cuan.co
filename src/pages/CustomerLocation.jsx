import { useCallback, useEffect, useState } from 'react';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import MyLocation from '@mui/icons-material/MyLocation';
import { backend } from '#backend';
import { isRough, lengthText } from '../lib/delivery.js';
import { currentPoint } from '../lib/places.js';
import { Counter, Loading } from './Access.jsx';

const OFFLINE = 'Koneksi terputus. Periksa internet, lalu coba lagi.';

/** What a customer sees after opening the shop's link. It only knows the name of the shop and the delivery number. */
export default function CustomerLocation({ token }) {
  // Undefined while loading, null when the link can no longer be used.
  const [link, setLink] = useState();
  const [step, setStep] = useState('ready');
  const [rough, setRough] = useState(null);
  const [problem, setProblem] = useState('');

  const open = useCallback(async () => {
    setProblem('');
    setLink(undefined);
    try { setLink(await backend.readLocationLink(token)); } catch (error) { console.error(error); setProblem(OFFLINE); }
  }, [token]);
  useEffect(() => { void open(); }, [open]);

  const send = async point => {
    setStep('sending');
    setProblem('');
    try {
      if (await backend.submitCustomerLocation(token, point)) setStep('sent'); else setLink(null);
    } catch (error) {
      console.error(error);
      setProblem(OFFLINE);
      setStep('ready');
    }
  };
  const locate = async () => {
    setStep('locating');
    setProblem('');
    setRough(null);
    try {
      const point = await currentPoint();
      // The link works once, so a rough point is the customer's own choice.
      if (isRough(point.accuracy)) { setRough(point); setStep('ready'); } else await send(point);
    } catch (error) {
      setProblem(error.message);
      setStep('ready');
    }
  };

  if (link === undefined) {
    return problem
      ? <Counter title="Tautan belum bisa dibuka" intro={problem}><Button variant="contained" fullWidth onClick={open}>Coba lagi</Button></Counter>
      : <Loading message="Membuka tautan…" />;
  }
  if (!link) return <Counter title="Tautan tidak berlaku"><Typography role="status" sx={{ textAlign: 'center' }}>Tautan ini sudah tidak berlaku. Minta tautan baru ke penjual.</Typography></Counter>;
  if (step === 'sent') {
    return (
      <Counter title="Lokasi terkirim">
        <Typography role="status" sx={{ textAlign: 'center' }}>{link.businessName} sudah menerima titik untuk pengiriman {link.number}. Anda boleh menutup halaman ini.</Typography>
      </Counter>
    );
  }
  const busy = step !== 'ready';
  return (
    <Counter title={`Kirim lokasi ke ${link.businessName}`} intro={`Untuk pengiriman ${link.number}`}>
      <Stack sx={{ gap: 2 }}>
        <Typography>Buka halaman ini di alamat tujuan, lalu tekan tombol di bawah. Tautan ini hanya bisa dipakai sekali.</Typography>
        {problem && <Alert severity="error">{problem}</Alert>}
        {rough && <Alert severity="warning">Posisi Anda baru terbaca dengan akurasi sekitar {lengthText(rough.accuracy)}. Nyalakan GPS dan coba di luar ruangan supaya pengantar tidak salah tempat.</Alert>}
        <Button variant="contained" size="large" startIcon={<MyLocation />} loading={busy} loadingPosition="start" onClick={locate}>
          {step === 'locating' ? 'Mencari posisi…' : step === 'sending' ? 'Mengirim…' : rough ? 'Cari lagi' : 'Kirim lokasi saya'}
        </Button>
        {rough && <Button variant="outlined" disabled={busy} onClick={() => send(rough)}>Kirim titik ini saja</Button>}
        <Box sx={{ color: 'text.secondary', fontSize: '0.875rem' }}>
          Titik ini hanya dipakai untuk mengantar pesanan Anda, dan terlihat oleh penjual serta pengantarnya. Titik disimpan bersama data pengiriman sampai penjual menghapusnya. Anda bisa meminta penghapusan itu ke penjual.
        </Box>
      </Stack>
    </Counter>
  );
}
