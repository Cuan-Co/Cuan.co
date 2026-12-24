import { useSyncExternalStore } from 'react';

export const ROUTES = [
  { id: 'ringkasan', label: 'Ringkasan' },
  { id: 'kasir', label: 'Kasir', cashier: true },
  { id: 'transaksi', label: 'Transaksi', cashier: true },
  { id: 'katalog', label: 'Barang & Jasa' },
  { id: 'biaya', label: 'Biaya' },
  { id: 'laporan', label: 'Laporan' },
  { id: 'pengaturan', label: 'Pengaturan', account: true },
  { id: 'pengguna', label: 'Pengguna', account: true }
];

export const allowedRoutes = role => (role === 'admin' ? ROUTES : ROUTES.filter(route => route.cashier));
export const hrefFor = id => `#/${id}`;

const readHash = () => window.location.hash.replace(/^#\/?/, '');
const subscribe = callback => {
  window.addEventListener('hashchange', callback);
  return () => window.removeEventListener('hashchange', callback);
};

/** Current page id. An unknown or forbidden address falls back to the role's first page. */
export function useRoute(role) {
  const hash = useSyncExternalStore(subscribe, readHash);
  const allowed = allowedRoutes(role);
  return (allowed.find(route => route.id === hash) || allowed[0]).id;
}
