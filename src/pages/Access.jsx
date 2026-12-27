import { useState } from 'react';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import LinearProgress from '@mui/material/LinearProgress';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import { ReceiptPaper, TearLine } from '../components/Paper.jsx';
import { ROLES } from '../lib/routes.js';

/** One sheet of receipt paper on the green counter, for pages outside the app. */
export function Counter({ title, intro, children, footer }) {
  return (
    <Box component="main" sx={{ minHeight: '100dvh', bgcolor: 'primary.main', display: 'grid', placeItems: 'center', p: 2 }}>
      <ReceiptPaper sx={{ width: '100%', maxWidth: 400 }}>
        <Box sx={{ px: { xs: 3, sm: 4 }, pt: 4, pb: 3 }}>
          <Box component="img" src="assets/cuan-co-logo.png" alt="Cuan.Co" width={84} height={99} sx={{ display: 'block', mx: 'auto', mb: 3 }} />
          <Typography variant="h1" sx={{ textAlign: 'center' }}>{title}</Typography>
          {intro && <Typography sx={{ color: 'text.secondary', textAlign: 'center', mt: 1 }}>{intro}</Typography>}
          <Box sx={{ mt: 3 }}>{children}</Box>
        </Box>
        {footer && (
          <>
            <TearLine sx={{ mx: { xs: 3, sm: 4 } }} />
            <Box sx={{ px: 3, py: 2, textAlign: 'center' }}>{footer}</Box>
          </>
        )}
      </ReceiptPaper>
    </Box>
  );
}

const AccountFooter = ({ email, onLogout }) => (
  <>
    {email && <Typography variant="body2" sx={{ color: 'text.secondary', overflowWrap: 'anywhere' }}>{email}</Typography>}
    <Button onClick={onLogout}>Keluar dari akun</Button>
  </>
);

/** Runs an async submit and keeps the message shown when it fails. */
function useSubmit(action) {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  const submit = async event => {
    event.preventDefault();
    const values = Object.fromEntries(new FormData(event.currentTarget));
    setBusy(true);
    setProblem('');
    try { await action(values); } catch (error) { setProblem(error.message || 'Belum berhasil. Coba lagi.'); }
    setBusy(false);
  };
  return { busy, problem, setProblem, submit };
}

export function Loading({ message }) {
  return <Counter title={message}><LinearProgress aria-label={message} /></Counter>;
}

const CodeField = () => (
  <TextField
    name="code" label="Kode usaha" autoComplete="off" required helperText="8 huruf atau angka dari admin usaha."
    slotProps={{ htmlInput: { maxLength: 20, autoCapitalize: 'characters', spellCheck: false } }}
  />
);

export function AuthForm({ email = '', message = '', isError = false, onSubmit }) {
  const [mode, setMode] = useState('login');
  const signup = mode === 'signup';
  const { busy, problem, setProblem, submit } = useSubmit(values => onSubmit(mode, {
    name: String(values.name || '').trim(),
    code: String(values.code || '').trim(),
    email: values.email.trim().toLowerCase(),
    password: values.password
  }));
  return (
    <Counter
      title={signup ? 'Daftar akun baru' : 'Masuk ke Cuan.Co'}
      intro={signup ? 'Minta kode usaha kepada admin. Akun baru bisa dipakai setelah disetujui.' : ''}
      footer={(
        <Button type="button" onClick={() => { setMode(signup ? 'login' : 'signup'); setProblem(''); }}>
          {signup ? 'Sudah punya akun? Masuk' : 'Belum punya akun? Daftar'}
        </Button>
      )}
    >
      <Stack component="form" onSubmit={submit} sx={{ gap: 2 }}>
        {(problem || message) && <Alert severity={problem || isError ? 'error' : 'info'}>{problem || message}</Alert>}
        {signup && <TextField name="name" label="Nama" autoComplete="name" required slotProps={{ htmlInput: { maxLength: 120 } }} />}
        {signup && <CodeField />}
        <TextField name="email" type="email" label="Email" autoComplete="email" defaultValue={email} required slotProps={{ htmlInput: { maxLength: 254 } }} />
        <TextField
          name="password" type="password" label="Kata sandi" required
          autoComplete={signup ? 'new-password' : 'current-password'}
          helperText={signup ? 'Minimal 6 karakter.' : ''} slotProps={{ htmlInput: { minLength: 6 } }}
        />
        <Button type="submit" variant="contained" size="large" loading={busy}>{signup ? 'Kirim pendaftaran' : 'Masuk'}</Button>
      </Stack>
    </Counter>
  );
}

export function Gate({ title, message, actionLabel, action, email, onLogout }) {
  return (
    <Counter title={title} intro={message} footer={<AccountFooter email={email} onLogout={onLogout} />}>
      <Button variant="contained" fullWidth onClick={action}>{actionLabel}</Button>
    </Counter>
  );
}

export function CodeForm({ email, onSubmit, onLogout }) {
  const { busy, problem, submit } = useSubmit(async ({ code }) => {
    if (!code.trim()) throw new Error('Kode usaha wajib diisi.');
    await onSubmit(code.trim());
  });
  return (
    <Counter
      title="Masukkan kode usaha" intro="Pendaftaran Anda belum terhubung ke usaha. Minta kodenya kepada admin tempat Anda bekerja."
      footer={<AccountFooter email={email} onLogout={onLogout} />}
    >
      <Stack component="form" onSubmit={submit} sx={{ gap: 2 }}>
        {problem && <Alert severity="error">{problem}</Alert>}
        <CodeField />
        <Button type="submit" variant="contained" size="large" loading={busy}>Kirim kode</Button>
      </Stack>
    </Counter>
  );
}

export function BusinessPicker({ email, choices, onPick, onCreate, onLogout }) {
  return (
    <Counter title="Pilih usaha" footer={<AccountFooter email={email} onLogout={onLogout} />}>
      <Stack sx={{ gap: 1.5 }}>
        {choices.map(choice => (
          <Button key={choice.id} variant="outlined" onClick={() => onPick(choice)} sx={{ justifyContent: 'space-between', textAlign: 'left', py: 1.5 }}>
            <span>{choice.name}</span>
            <Box component="span" sx={{ color: 'text.secondary', fontWeight: 400 }}>{ROLES[choice.role]}</Box>
          </Button>
        ))}
        {onCreate && <Button onClick={onCreate}>Buat usaha lain</Button>}
      </Stack>
    </Counter>
  );
}

export function BusinessCreate({ email, onSubmit, onBack }) {
  const { busy, problem, submit } = useSubmit(async ({ name }) => {
    if (!name.trim()) throw new Error('Nama usaha wajib diisi.');
    await onSubmit(name.trim());
  });
  return (
    <Counter
      title="Buat usaha" intro="Anda menjadi admin usaha ini. Katalog dan transaksinya terpisah dari usaha lain."
      footer={<><Typography variant="body2" sx={{ color: 'text.secondary' }}>{email}</Typography><Button onClick={onBack}>Kembali ke pilihan usaha</Button></>}
    >
      <Stack component="form" onSubmit={submit} sx={{ gap: 2 }}>
        {problem && <Alert severity="error">{problem}</Alert>}
        <TextField name="name" label="Nama usaha" required placeholder="Contoh: Toko Sejahtera" slotProps={{ htmlInput: { maxLength: 120 } }} />
        <Button type="submit" variant="contained" size="large" loading={busy}>Buat usaha</Button>
      </Stack>
    </Counter>
  );
}
