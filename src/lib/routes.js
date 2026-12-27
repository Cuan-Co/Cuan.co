import { useSyncExternalStore } from 'react';

export const ROUTES = [
  { id: 'ringkasan', label: 'Ringkasan' },
  { id: 'kasir', label: 'Kasir', cashier: true },
  { id: 'transaksi', label: 'Transaksi', cashier: true },
  { id: 'pengiriman', label: 'Pengiriman', cashier: true, needs: 'deliveries' },
  { id: 'katalog', label: 'Barang & Jasa' },
  { id: 'biaya', label: 'Biaya' },
  { id: 'laporan', label: 'Laporan' },
  { id: 'pengaturan', label: 'Pengaturan', account: true },
  { id: 'pengguna', label: 'Pengguna', account: true }
];

/** `needs` names a setting that is off until the database supports the page. */
export const allowedRoutes = (role, settings) =>
  ROUTES.filter(route => (role === 'admin' || route.cashier) && (!route.needs || settings[route.needs]));
export const hrefFor = id => `#/${id}`;

const readHash = () => window.location.hash.replace(/^#\/?/, '');
const subscribe = callback => {
  window.addEventListener('hashchange', callback);
  return () => window.removeEventListener('hashchange', callback);
};

/** Current page id. An unknown or forbidden address falls back to the role's first page. */
export function useRoute(role, settings) {
  const hash = useSyncExternalStore(subscribe, readHash);
  const allowed = allowedRoutes(role, settings);
  return (allowed.find(route => route.id === hash) || allowed[0]).id;
}
