import { useRef, useState } from 'react';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Link from '@mui/material/Link';
import TextField from '@mui/material/TextField';
import MyLocation from '@mui/icons-material/MyLocation';
import { number } from '../lib/format.js';
import { currentPoint, isPoint, mapUrl, placeProblem, placeText, readPlace } from '../lib/places.js';

const ROUGH_METRES = 100;

function result(place, accuracy) {
  if (place?.url) return 'Tautan tanpa koordinat. Rute tetap bisa dibuka dari tautan ini.';
  if (!isPoint(place)) return 'Tempel tautan Google Maps atau koordinat, misalnya -6.2, 106.816666.';
  if (place.approximate) return 'Diambil dari tengah peta, bukan dari pin. Periksa titiknya.';
  if (accuracy > ROUGH_METRES) return `Akurasi hanya sekitar ${number(accuracy)} meter. Periksa titiknya.`;
  return accuracy ? `Akurasi sekitar ${number(accuracy)} meter.` : `Titik terbaca: ${placeText(place)}.`;
}

/** Coordinates, a pasted Google Maps link, or the position of this device. */
export default function PlaceField({ value, onChange, needsPoint, ...props }) {
  const [gps, setGps] = useState({});
  const request = useRef(0);
  const place = readPlace(value);
  const wrong = placeProblem(value, needsPoint);
  const problem = wrong || gps.problem;
  const change = text => { request.current += 1; setGps({}); onChange(text); };
  const locate = async () => {
    const current = ++request.current;
    setGps({ busy: true });
    try {
      const point = await currentPoint();
      if (current !== request.current) return;
      onChange(placeText(point));
      setGps({ accuracy: point.accuracy });
    } catch (error) {
      if (current === request.current) setGps({ problem: error.message });
    }
  };
  return (
    <Box>
      <TextField
        {...props} value={value} onChange={event => change(event.target.value)} error={!!wrong}
        helperText={<>{problem || (gps.busy ? 'Mencari posisi…' : result(place, gps.accuracy))}{!problem && place && <> <Link href={mapUrl(place)} target="_blank" rel="noreferrer">Periksa di Maps</Link></>}</>}
        slotProps={{ htmlInput: { autoComplete: 'off', maxLength: 2048 }, formHelperText: { 'aria-live': 'polite' } }}
      />
      <Button size="small" startIcon={<MyLocation />} loading={!!gps.busy} loadingPosition="start" onClick={locate} sx={{ mt: 0.5 }}>Pakai lokasi saya</Button>
    </Box>
  );
}
