import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Alert from '@mui/material/Alert';
import Snackbar from '@mui/material/Snackbar';
import useMediaQuery from '@mui/material/useMediaQuery';
import { backend } from '#backend';
import { AppContext } from './app-context.js';
import { authErrorText, codeErrorText, isDuplicateEmail } from './lib/errors.js';
import { useCustomerToken } from './lib/routes.js';
import { AuthForm, BusinessCreate, BusinessPicker, CodeForm, Gate, Loading } from './pages/Access.jsx';

const Shell = lazy(() => import('./components/Shell.jsx'));
const CustomerLocation = lazy(() => import('./pages/CustomerLocation.jsx'));

const APPROVAL = {
  pending: ['Pendaftaran sedang ditinjau', 'Admin sedang meninjau pendaftaran Anda. Setelah disetujui, Anda bisa langsung memakai aplikasi.'],
  rejected: ['Pendaftaran belum disetujui', 'Hubungi admin jika Anda merasa ini kekeliruan.'],
  none: ['Akun belum terhubung', 'Hubungi admin usaha untuk menghubungkan akun Anda.']
};

/** Customers open their link without an account, so it comes before the login check. */
export default function App() {
  const token = useCustomerToken();
  if (token === null) return <ShopApp />;
  return <Suspense fallback={<Loading message="Membuka tautan…" />}><CustomerLocation key={token} token={token} /></Suspense>;
}

function ShopApp() {
  const [view, setView] = useState({ kind: 'loading', message: 'Menyiapkan aplikasi…' });
  const [user, setUser] = useState(null);
  const [memberships, setMemberships] = useState([]);
  const [business, setBusiness] = useState(null);
  const [data, setData] = useState(null);
  const [cart, setCart] = useState([]);
  const [discountPercent, setDiscountPercent] = useState('');
  // The delivery form of the current order, or null when the customer takes it along.
  const [delivery, setDelivery] = useState(null);
  const [toast, setToast] = useState(null);
  // On phones the bottom edge holds the navigation and the cart bar.
  const phone = useMediaQuery('(max-width: 899.95px)');
  const userId = useRef(null);
  // Each session change takes a new number, so a slow request from an earlier session is ignored.
  const visit = useRef(0);

  const notify = useCallback((text, severity = 'success') => setToast({ text, severity, key: Date.now() }), []);
  const emptyCart = useCallback(() => { setCart([]); setDiscountPercent(''); setDelivery(null); }, []);
  // A discount belongs to one customer, so it ends with the cart, however the cart was emptied.
  useEffect(() => { if (!cart.length) setDiscountPercent(''); }, [cart.length]);

  const openBusiness = useCallback(async choice => {
    const current = ++visit.current;
    setView({ kind: 'loading', message: `Memuat usaha ${choice.name}…` });
    try {
      const loaded = await backend.loadBusiness(choice.id, choice.role);
      if (current !== visit.current) return;
      emptyCart();
      setBusiness({ ...choice, name: loaded.business.name });
      setData(loaded.data);
      setView({ kind: 'app' });
    } catch (error) {
      console.error(error);
      if (current !== visit.current) return;
      setView({
        kind: 'gate', title: 'Data usaha belum bisa dimuat',
        message: `Data ${choice.name} gagal diambil. Periksa koneksi internet, lalu coba lagi.`,
        actionLabel: 'Coba lagi', action: () => openBusiness(choice)
      });
    }
  }, [emptyCart]);

  const enterSession = useCallback(async session => {
    const current = ++visit.current;
    userId.current = session?.user.id ?? null;
    if (!session) {
      setUser(null); setMemberships([]); setBusiness(null); setData(null); emptyCart();
      setView({ kind: 'auth' });
      return;
    }
    setUser(session.user);
    setView({ kind: 'loading', message: 'Menyiapkan akun…' });
    const recheck = () => enterSession(session);
    try {
      const choices = await backend.listBusinesses(session.user.id);
      if (current !== visit.current) return;
      setMemberships(choices);
      if (choices.length === 1) { await openBusiness(choices[0]); return; }
      if (choices.length) { setView({ kind: 'picker' }); return; }
      const status = await backend.registrationStatus(session.user.id);
      if (current !== visit.current) return;
      if (status === 'needs-code') {
        setView({
          kind: 'code',
          onSubmit: async code => {
            try { await backend.submitRegistrationCode(code); } catch (error) { throw new Error(codeErrorText(error)); }
            await recheck();
          }
        });
        return;
      }
      const [title, message] = APPROVAL[status] || APPROVAL.none;
      setView({ kind: 'gate', title, message, actionLabel: 'Periksa status', action: recheck });
    } catch (error) {
      console.error(error);
      if (current !== visit.current) return;
      setView({
        kind: 'gate', title: 'Belum bisa memeriksa akun',
        message: 'Periksa koneksi internet, lalu coba lagi. Jika masalah berlanjut, hubungi admin.',
        actionLabel: 'Coba lagi', action: recheck
      });
    }
  }, [emptyCart, openBusiness]);

  useEffect(() => {
    let started = false;
    const onSession = session => {
      if (started && (session?.user.id ?? null) === userId.current) return;
      started = true;
      void enterSession(session);
    };
    const stop = backend.onAuthChange(onSession);
    backend.getSession().then(onSession, error => {
      setView({ kind: 'auth', message: authErrorText(error, 'login'), isError: true });
    });
    return stop;
  }, [enterSession]);

  const submitAuth = async (mode, { name, code, email, password }) => {
    try {
      const session = mode === 'signup'
        ? await backend.signUp(name, email, password, code)
        : await backend.signIn(email, password);
      if (session) {
        if (session.user.id !== userId.current) await enterSession(session);
        return;
      }
      setView({ kind: 'auth', email, message: 'Pendaftaran terkirim. Coba masuk jika akun Anda sudah ada. Jika ini pendaftaran baru, admin akan meninjaunya.' });
    } catch (error) {
      if (mode === 'signup' && isDuplicateEmail(error)) {
        setView({ kind: 'auth', email, message: 'Email ini sudah terdaftar. Silakan masuk dengan kata sandi akun Anda.' });
        return;
      }
      throw new Error(authErrorText(error, mode));
    }
  };

  const logout = useCallback(async () => {
    try { await backend.signOut(); } catch (error) { notify(error.message || 'Gagal keluar dari akun.', 'error'); }
    await enterSession(null);
  }, [enterSession, notify]);

  const createBusiness = async name => {
    const choice = { id: await backend.createBusiness(name), name, role: 'admin' };
    setMemberships(list => [...list, choice]);
    await openBusiness(choice);
  };

  const refresh = useCallback(async () => {
    const current = visit.current;
    const loaded = await backend.loadBusiness(business.id, business.role);
    if (current !== visit.current) return null;
    setBusiness(previous => ({ ...previous, name: loaded.business.name }));
    setData(loaded.data);
    return loaded.data;
  }, [business?.id, business?.role]);

  const switchBusiness = useCallback(() => setView({ kind: 'picker' }), []);
  const role = business?.role;
  const app = useMemo(() => ({
    user, business, data, role, isAdmin: role === 'admin',
    cart, setCart, discountPercent, setDiscountPercent, delivery, setDelivery, emptyCart, notify, refresh, logout, switchBusiness
  }), [user, business, data, role, cart, discountPercent, delivery, emptyCart, notify, refresh, logout, switchBusiness]);

  return (
    <>
      {view.kind === 'loading' && <Loading message={view.message} />}
      {view.kind === 'auth' && <AuthForm key={view.message} {...view} onSubmit={submitAuth} />}
      {view.kind === 'gate' && <Gate {...view} email={user?.email} onLogout={logout} />}
      {view.kind === 'code' && <CodeForm email={user?.email} onSubmit={view.onSubmit} onLogout={logout} />}
      {view.kind === 'picker' && (
        <BusinessPicker
          email={user?.email} choices={memberships} onPick={openBusiness} onLogout={logout}
          onCreate={memberships.some(choice => choice.role === 'admin') ? () => setView({ kind: 'create' }) : null}
        />
      )}
      {view.kind === 'create' && <BusinessCreate email={user?.email} onSubmit={createBusiness} onBack={switchBusiness} />}
      {view.kind === 'app' && (
        <AppContext value={app}>
          <Suspense fallback={<Loading message="Membuka aplikasi…" />}><Shell /></Suspense>
        </AppContext>
      )}
      <Snackbar
        key={toast?.key} open={!!toast} autoHideDuration={toast?.severity === 'error' ? 7000 : 3500}
        onClose={(_event, reason) => { if (reason !== 'clickaway') setToast(null); }}
        anchorOrigin={phone ? { vertical: 'top', horizontal: 'center' } : { vertical: 'bottom', horizontal: 'left' }}
      >
        <Alert severity={toast?.severity} variant="filled" onClose={() => setToast(null)}>{toast?.text}</Alert>
      </Snackbar>
    </>
  );
}
