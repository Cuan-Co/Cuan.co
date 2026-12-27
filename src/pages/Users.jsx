import { useCallback, useEffect, useRef, useState } from 'react';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import MenuItem from '@mui/material/MenuItem';
import Skeleton from '@mui/material/Skeleton';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import { backend } from '#backend';
import { useApp } from '../app-context.js';
import { ConfirmDialog, PageHeader, Panel, Section } from '../components/common.jsx';
import { adminErrorText } from '../lib/errors.js';
import { formatDate } from '../lib/format.js';
import { ROLES } from '../lib/routes.js';

function Person({ name, detail, email, children }) {
  return (
    <Stack component="li" direction={{ xs: 'column', sm: 'row' }} sx={{ gap: { xs: 1, sm: 2 }, alignItems: { sm: 'center' }, justifyContent: 'space-between', px: 2, py: 1.5, '& + li': { borderTop: 1, borderColor: 'divider' } }}>
      <Box sx={{ minWidth: 0, overflowWrap: 'anywhere' }}>
        <Box sx={{ fontWeight: 600 }}>{name}</Box>
        <Box sx={{ color: 'text.secondary', fontSize: '0.875rem' }}>{email}<br />{detail}</Box>
      </Box>
      {children}
    </Stack>
  );
}

const roleOptions = roles => roles.map(role => <MenuItem key={role} value={role}>{ROLES[role]}</MenuItem>);

function Applicant({ person, busy, onApprove, onReject }) {
  const [role, setRole] = useState('cashier');
  const name = person.display_name || person.email;
  return (
    <Person name={person.display_name || 'Pengguna baru'} email={person.email} detail={`Mendaftar ${formatDate(person.created_at)}`}>
      <Stack direction="row" sx={{ gap: 1, flex: 'none', alignItems: 'center' }}>
        <TextField select label="Peran" value={role} onChange={event => setRole(event.target.value)} disabled={busy} fullWidth={false} sx={{ width: 112 }}>{roleOptions(['cashier', 'courier'])}</TextField>
        <Button variant="contained" loading={busy} aria-label={`Setujui ${name}`} onClick={() => onApprove(role)}>Setujui</Button>
        <Button color="error" disabled={busy} aria-label={`Tolak ${name}`} onClick={onReject}>Tolak</Button>
      </Stack>
    </Person>
  );
}

const list = { listStyle: 'none', m: 0, p: 0 };
const LoadingRows = ({ label }) => <Box role="status" sx={{ p: 2 }}><Typography variant="body2">{label}</Typography><Skeleton width="60%" /><Skeleton width="40%" /></Box>;

export default function Users() {
  const { user, business, notify } = useApp();
  const [people, setPeople] = useState(null);
  const [code, setCode] = useState({ status: 'loading' });
  const [problem, setProblem] = useState('');
  const [busyId, setBusyId] = useState(null);
  const [rejecting, setRejecting] = useState(null);
  const request = useRef(0);

  const load = useCallback(async () => {
    const current = ++request.current;
    setProblem('');
    try {
      const [pending, members] = await Promise.all([backend.listPending(business.id), backend.listMembers(business.id)]);
      if (current === request.current) setPeople({ pending, members });
    } catch (error) {
      if (current === request.current) setProblem(adminErrorText(error, 'Daftar pengguna belum bisa dimuat. Periksa koneksi, lalu coba lagi.'));
    }
  }, [business.id]);
  useEffect(() => { void load(); return () => { request.current += 1; }; }, [load]);

  // Loaded apart from the lists, so a missing code never hides them.
  const codeRequest = useRef(0);
  const loadCode = useCallback(async () => {
    const current = ++codeRequest.current;
    setCode({ status: 'loading' });
    try {
      const value = await backend.getRegistrationCode(business.id);
      if (current === codeRequest.current) setCode({ status: 'ready', value });
    } catch (error) {
      console.error(error);
      if (current === codeRequest.current) setCode({ status: 'failed' });
    }
  }, [business.id]);
  useEffect(() => { void loadCode(); return () => { codeRequest.current += 1; }; }, [loadCode]);

  const run = async (id, action, done) => {
    setBusyId(id);
    try { await action(); notify(done); } catch (error) { notify(adminErrorText(error, 'Perubahan belum tersimpan. Muat ulang lalu coba lagi.'), 'error'); }
    await load();
    setBusyId(null);
  };
  const reject = async () => {
    try { await backend.rejectUser(rejecting.user_id); } catch (error) { throw new Error(adminErrorText(error, 'Pendaftaran belum ditolak. Coba lagi.')); }
    notify('Pendaftaran ditolak.');
    await load();
  };

  return (
    <>
      <PageHeader title="Pengguna" note={`Akses ke ${business.name}`} />
      {problem && <Alert severity="error" action={<Button color="inherit" size="small" onClick={load}>Coba lagi</Button>} sx={{ mb: 3 }}>{problem}</Alert>}
      {(people || !problem) && (
        <Stack sx={{ gap: 4, maxWidth: 820 }}>
          <Section title={people?.pending.length ? `${people.pending.length} pendaftaran menunggu` : 'Pendaftaran'}>
            <Panel>
              <Stack direction={{ xs: 'column', sm: 'row' }} sx={{ gap: { xs: 1, sm: 2 }, alignItems: { sm: 'center' }, justifyContent: 'space-between', px: 2, py: 1.5, borderBottom: 1, borderColor: 'divider' }}>
                <Box>
                  <Box sx={{ fontWeight: 600 }}>Kode usaha</Box>
                  <Box sx={{ color: 'text.secondary', fontSize: '0.875rem' }}>Bagikan kepada calon kasir atau kurir untuk diisi saat mendaftar.</Box>
                </Box>
                {code.status === 'loading' && <Skeleton width={120} height={32} />}
                {code.status === 'ready' && <Box sx={{ fontSize: '1.25rem', fontWeight: 600, userSelect: 'all', flex: 'none' }}>{code.value}</Box>}
                {code.status === 'failed' && (
                  <Stack role="alert" direction="row" sx={{ gap: 1, alignItems: 'center', flex: 'none' }}>
                    <Typography variant="body2">Kode belum bisa dimuat.</Typography>
                    <Button onClick={loadCode}>Coba lagi</Button>
                  </Stack>
                )}
              </Stack>
              {!people && <LoadingRows label="Memuat pendaftaran…" />}
              {people && !people.pending.length && <Typography sx={{ p: 2, color: 'text.secondary' }}>Tidak ada pendaftaran yang menunggu. Kasir atau kurir baru mendaftar dari halaman masuk dengan kode usaha ini.</Typography>}
              <Box component="ul" sx={list}>
                {people?.pending.map(person => (
                  <Applicant
                    key={person.user_id} person={person} busy={busyId === person.user_id} onReject={() => setRejecting(person)}
                    onApprove={role => run(person.user_id, () => backend.approveUser(business.id, person.user_id, role), `Pendaftaran disetujui sebagai ${ROLES[role].toLowerCase()}.`)}
                  />
                ))}
              </Box>
            </Panel>
          </Section>
          <Section title="Anggota usaha">
            <Panel>
              {!people && <LoadingRows label="Memuat anggota…" />}
              <Box component="ul" sx={list}>
                {people?.members.map(person => {
                  const name = person.display_name || 'Pengguna';
                  return (
                    <Person key={person.user_id} name={person.user_id === user.id ? `${name} (Anda)` : name} email={person.email} detail={`Bergabung ${formatDate(person.joined_at)}`}>
                      <TextField
                        select label="Peran" value={person.role} fullWidth={false} sx={{ width: 140, flex: 'none' }} disabled={busyId === person.user_id}
                        onChange={event => run(person.user_id, () => backend.setMemberRole(business.id, person.user_id, event.target.value), `Peran ${name} diperbarui.`)}
                      >
                        {roleOptions(Object.keys(ROLES))}
                      </TextField>
                    </Person>
                  );
                })}
              </Box>
            </Panel>
          </Section>
        </Stack>
      )}
      {rejecting && <ConfirmDialog title="Tolak pendaftaran?" confirmLabel="Tolak pendaftaran" onConfirm={reject} onClose={() => setRejecting(null)}>{rejecting.display_name || rejecting.email} tidak akan mendapat akses ke aplikasi.</ConfirmDialog>}
    </>
  );
}
