const TIME_ZONE = 'Asia/Jakarta';
const rupiah = new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 });
const short = new Intl.NumberFormat('id-ID', { notation: 'compact', maximumSignificantDigits: 3 });
const dayKey = new Intl.DateTimeFormat('en-CA', { timeZone: TIME_ZONE, year: 'numeric', month: '2-digit', day: '2-digit' });

export const cash = value => rupiah.format(Math.round(Number(value) || 0));
export const minus = value => (value > 0 ? `-${cash(value)}` : cash(value));
export const compact = value => short.format(Math.round(Number(value) || 0));
export const number = value => Number(value).toLocaleString('id-ID');
export const keyDate = date => dayKey.format(new Date(date));
export const today = () => keyDate(new Date());
export const monthStart = () => today().slice(0, 8) + '01';
/** Last day of the month that `day` falls in. */
export const monthEnd = day => new Date(Date.UTC(Number(day.slice(0, 4)), Number(day.slice(5, 7)), 0)).toISOString().slice(0, 10);
export const formatDate = (date, options = { day: 'numeric', month: 'short', year: 'numeric' }) =>
  new Intl.DateTimeFormat('id-ID', { timeZone: TIME_ZONE, ...options }).format(new Date(date));
export const formatDateTime = date =>
  formatDate(date, { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
