import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import { useApp } from '../app-context.js';
import { EmptyState, PageHeader, Panel, Section } from '../components/common.jsx';
import { LedgerRow } from '../components/Paper.jsx';
import SalesTable from '../components/SalesTable.jsx';
import { cash, compact, formatDate, minus, number, today } from '../lib/format.js';
import { daySummary, isLowStock, lastSevenDays, newestFirst } from '../lib/pos.js';
import { hrefFor } from '../lib/routes.js';

function WeekChart({ sales }) {
  const days = lastSevenDays(sales);
  const max = Math.max(1, ...days.map(day => day.value));
  return (
    <Box component="ol" sx={{ listStyle: 'none', m: 0, p: 0, display: 'grid', gridTemplateColumns: 'repeat(7, minmax(0, 1fr))', gap: { xs: 0.75, sm: 2 }, height: 200 }}>
      {days.map((day, index) => {
        const isToday = index === 6;
        return (
          <Box component="li" key={day.key} title={`${formatDate(day.date)}: ${cash(day.value)}`} sx={{ display: 'flex', flexDirection: 'column', justifyContent: 'flex-end', textAlign: 'center', fontSize: { xs: '0.75rem', sm: '0.8125rem' }, whiteSpace: 'nowrap', fontWeight: isToday ? 700 : 400 }}>
            <span>{compact(day.value)}</span>
            <Box aria-hidden="true" sx={{ height: `${day.value / max * 140}px`, minHeight: 2, bgcolor: isToday ? 'primary.main' : '#6e9a82', borderRadius: '3px 3px 0 0', mt: 0.5 }} />
            <Box sx={{ borderTop: 1, borderColor: 'text.secondary', pt: 0.75, color: isToday ? 'text.primary' : 'text.secondary' }}>{formatDate(day.date, { weekday: 'short' })}</Box>
          </Box>
        );
      })}
    </Box>
  );
}

export default function Home() {
  const { data } = useApp();
  const day = daySummary(data, today());
  const low = data.items.filter(isLowStock).sort((a, b) => a.stock - b.stock);
  const recent = newestFirst(data.sales).slice(0, 5);
  return (
    <>
      <PageHeader title="Ringkasan" note={formatDate(new Date(), { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}>
        <Button variant="contained" href={hrefFor('kasir')}>Buka kasir</Button>
      </PageHeader>
      <Box sx={{ display: 'grid', gridTemplateColumns: { xs: 'minmax(0, 1fr)', md: 'minmax(0, 1.7fr) minmax(280px, 1fr)' }, gap: { xs: 3, md: 5 }, alignItems: 'start' }}>
        <Panel sx={{ p: { xs: 2, sm: 3 } }}>
          <Typography component="h2" sx={{ color: 'text.secondary' }}>Penjualan hari ini</Typography>
          <Typography component="p" sx={{ fontSize: 'clamp(2.25rem, 6vw, 3.25rem)', fontWeight: 700, lineHeight: 1.15, letterSpacing: '-0.025em' }}>{cash(day.gross)}</Typography>
          <Typography sx={{ color: 'text.secondary', mb: 4 }}>
            {day.count ? `${number(day.count)} transaksi selesai, rata-rata ${cash(day.average)}.` : 'Belum ada transaksi selesai hari ini.'}
          </Typography>
          <Typography variant="h3" component="h2" sx={{ mb: 1 }}>Penjualan 7 hari terakhir</Typography>
          <WeekChart sales={data.sales} />
        </Panel>
        <Stack sx={{ gap: 3 }}>
          <Section title={low.length ? `${low.length} barang perlu ditambah` : 'Stok aman'} action={<Button size="small" href={hrefFor('katalog')}>Atur stok</Button>}>
            {low.length ? (
              <Box component="ul" sx={{ listStyle: 'none', m: 0, p: 0 }}>
                {low.slice(0, 6).map(item => (
                  <LedgerRow
                    key={item.id} component="li" label={<Box component="span" sx={{ color: 'text.primary' }}>{item.name}</Box>} sx={{ borderBottom: 1, borderColor: 'divider' }}
                    value={<><Box component="b" sx={{ color: item.stock <= 0 ? 'error.main' : 'warning.main' }}>{item.stock <= 0 ? 'Habis' : `Sisa ${number(item.stock)} ${item.unit}`}</Box><Box component="span" sx={{ color: 'text.secondary' }}>, batas {number(item.min)}</Box></>}
                  />
                ))}
                {low.length > 6 && <Typography component="li" variant="body2" sx={{ color: 'text.secondary', pt: 1 }}>dan {low.length - 6} barang lain</Typography>}
              </Box>
            ) : <Typography variant="body2" sx={{ color: 'text.secondary' }}>Tidak ada barang yang mencapai batas minimum.</Typography>}
          </Section>
          <Section title="Perkiraan laba hari ini">
            <LedgerRow label="Penjualan" value={cash(day.gross)} />
            {day.tax > 0 && <LedgerRow label="Pajak yang dipungut" value={minus(day.tax)} />}
            <LedgerRow label="Modal item terjual" value={minus(day.cost)} />
            <LedgerRow label="Biaya dicatat" value={minus(day.expense)} />
            <LedgerRow strong label="Perkiraan laba" value={cash(day.profit)} sx={{ borderTop: 1, borderColor: 'text.primary', mt: 0.5 }} />
          </Section>
        </Stack>
      </Box>
      <Section title="Transaksi terbaru" action={<Button size="small" href={hrefFor('transaksi')}>Semua transaksi</Button>} sx={{ mt: 4 }}>
        {recent.length ? <SalesTable sales={recent} /> : <Panel><EmptyState title="Belum ada transaksi">Transaksi muncul di sini setelah pembayaran pertama di kasir.</EmptyState></Panel>}
      </Section>
    </>
  );
}
