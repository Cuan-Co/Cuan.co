import { useSyncExternalStore } from 'react';

export const ROLES = { admin: 'Admin', cashier: 'Kasir', courier: 'Kurir' };

export const ROUTES = [
  { id: 'ringkasan', label: 'Ringkasan' },
  { id: 'kasir', label: 'Kasir', cashier: true },
  { id: 'transaksi', label: 'Transaksi', cashier: true },
  { id: 'pengiriman', label: 'Pengiriman', cashier: true, courier: true, needs: 'deliveries' },
  { id: 'katalog', label: 'Barang & Jasa' },
  { id: 'biaya', label: 'Biaya' },
  { id: 'laporan', label: 'Laporan' },
  { id: 'pengaturan', label: 'Pengaturan', account: true },
  { id: 'pengguna', label: 'Pengguna', account: true }
];

/** `needs` names a setting that is off until the database supports the page. */
export const allowedRoutes = (role, settings) =>
  ROUTES.filter(route => (role === 'admin' || route[role]) && (!route.needs || settings[route.needs]));
/** `target` names one record on the page, such as a delivery number. */
export const hrefFor = (id, target) => (target ? `#/${id}/${target}` : `#/${id}`);

const readHash = () => window.location.hash.replace(/^#\/?/, '');
const subscribe = callback => {
  window.addEventListener('hashchange', callback);
  return () => window.removeEventListener('hashchange', callback);
};

/** The record named in the address, or an empty string. */
export const useRouteTarget = () => useSyncExternalStore(subscribe, readHash).split('/')[1] || '';

const CUSTOMER = 'lokasi';
/** The address a customer opens without an account. The part after # is never sent to a web server. */
export const customerLink = token => `${window.location.origin}${window.location.pathname}${hrefFor(CUSTOMER, token)}`;
/** The token of a customer's link, or null on every other page. */
export function useCustomerToken() {
  const [id, token = ''] = useSyncExternalStore(subscribe, readHash).split('/');
  return id === CUSTOMER ? token : null;
}

/** Current page id. An unknown or forbidden address falls back to the role's first page. */
export function useRoute(role, settings) {
  const [id] = useSyncExternalStore(subscribe, readHash).split('/');
  const allowed = allowedRoutes(role, settings);
  return (allowed.find(route => route.id === id) || allowed[0]).id;
}
