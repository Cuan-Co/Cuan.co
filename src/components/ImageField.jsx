import { useEffect, useId, useState } from 'react';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import { IMAGE_ACCEPT, imageProblem } from '../lib/images.js';

/** value: { file, remove }. `removable` is true only when a stored image exists. */
export default function ImageField({ label, note, savedUrl, removable, value, onChange, disabled }) {
  const id = useId();
  const [problem, setProblem] = useState('');
  const [preview, setPreview] = useState('');
  useEffect(() => {
    if (!value.file) { setPreview(''); return undefined; }
    const url = URL.createObjectURL(value.file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [value.file]);

  const pick = event => {
    const file = event.target.files[0];
    event.target.value = '';
    if (!file) return;
    const found = imageProblem(file);
    setProblem(found);
    if (!found) onChange({ file, remove: false });
  };
  const src = preview || (value.remove ? '' : savedUrl);
  return (
    <Box role="group" aria-labelledby={id}>
      <Typography id={id} sx={{ fontWeight: 600 }}>{label}</Typography>
      <Typography variant="body2" sx={{ color: 'text.secondary' }}>{note} JPG, PNG, atau WebP, maksimal 3 MB.</Typography>
      <Stack direction="row" sx={{ gap: 1, mt: 1, alignItems: 'center', flexWrap: 'wrap' }}>
        {src && <Box component="img" src={src} alt={`Pratinjau ${label.toLowerCase()}`} width={96} height={96} sx={{ objectFit: 'contain', border: 1, borderColor: 'divider', borderRadius: 0.5, bgcolor: '#fff', mr: 1 }} />}
        <Button
          component="label" nativeButton={false} variant="outlined" disabled={disabled}
          sx={{ '&:focus-within': { outline: '3px solid', outlineOffset: 2 } }}
        >
          {src ? 'Ganti gambar' : 'Pilih gambar'}
          <Box component="input" type="file" accept={IMAGE_ACCEPT} aria-label={`Pilih ${label.toLowerCase()}`} disabled={disabled} onChange={pick} sx={{ position: 'absolute', width: 1, height: 1, opacity: 0 }} />
        </Button>
        {value.file && <Button onClick={() => onChange({ file: null, remove: false })}>Batal ganti</Button>}
        {!value.file && removable && (
          <Button color={value.remove ? 'primary' : 'error'} onClick={() => onChange({ file: null, remove: !value.remove })}>{value.remove ? 'Batal hapus' : 'Hapus gambar'}</Button>
        )}
      </Stack>
      {value.remove && <Typography variant="body2" sx={{ mt: 1 }}>Gambar dihapus saat Anda menyimpan.</Typography>}
      {problem && <Typography role="alert" variant="body2" sx={{ color: 'error.main', mt: 1 }}>{problem}</Typography>}
    </Box>
  );
}
