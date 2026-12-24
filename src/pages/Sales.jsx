import { useState } from 'react';
import Button from '@mui/material/Button';
import { useApp } from '../app-context.js';
import { DateRange, EmptyState, PageHeader, Panel } from '../components/common.jsx';
import SalesTable from '../components/SalesTable.jsx';
import { monthStart, number, today } from '../lib/format.js';
import { between, newestFirst } from '../lib/pos.js';
import { hrefFor } from '../lib/routes.js';

export default function Sales() {
  const { data, isAdmin } = useApp();
  const [range, setRange] = useState({ from: monthStart(), to: today() });
  const rows = newestFirst(between(data.sales, range.from, range.to));
  return (
    <>
      <PageHeader title="Transaksi" note={`${number(rows.length)} transaksi pada periode ini${isAdmin ? '' : ', dari akun Anda'}`}>
        <DateRange {...range} onChange={setRange} />
      </PageHeader>
      {rows.length ? <SalesTable sales={rows} canCancel={isAdmin} /> : (
        <Panel>
          {data.sales.length
            ? <EmptyState title="Tidak ada transaksi pada periode ini">Ubah tanggal untuk melihat transaksi lain.</EmptyState>
            : <EmptyState title="Belum ada transaksi" action={<Button variant="outlined" href={hrefFor('kasir')}>Buka kasir</Button>}>Transaksi muncul di sini setelah pembayaran pertama.</EmptyState>}
        </Panel>
      )}
    </>
  );
}
