import { useEffect, useState } from 'react';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Stack from '@mui/material/Stack';
import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableContainer from '@mui/material/TableContainer';
import TableHead from '@mui/material/TableHead';
import TablePagination from '@mui/material/TablePagination';
import TableRow from '@mui/material/TableRow';
import BlockOutlined from '@mui/icons-material/BlockOutlined';
import useMediaQuery from '@mui/material/useMediaQuery';
import { backend } from '#backend';
import { useApp } from '../app-context.js';
import { cash, formatDate, formatDateTime, keyDate, number } from '../lib/format.js';
import { ConfirmDialog, Panel } from './common.jsx';
import { ReceiptDialog } from './Receipt.jsx';

const PAGE_SIZE = 25;
const contents = sale => sale.items.map(line => `${number(line.qty)}x ${line.name}`).join(', ');
const cancelled = sale => sale.status === 'Dibatalkan';

/** Completed is the normal case and stays plain. Only a cancellation is marked. */
const Status = ({ sale }) => (cancelled(sale) ? (
  <Box sx={{ color: 'error.main', fontWeight: 600 }}>
    <Box component="span" sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.5 }}><BlockOutlined aria-hidden="true" sx={{ fontSize: 16 }} />Dibatalkan</Box>
    {sale.reason && <Box sx={{ fontWeight: 400, color: 'text.secondary' }}>{sale.reason}</Box>}
    {sale.returnedOn && <Box sx={{ fontWeight: 400, color: 'text.secondary' }}>Retur {formatDate(sale.returnedOn)}</Box>}
  </Box>
) : 'Selesai');

/** Says so when the sale's month is locked: it then becomes a return dated today (FR-38). */
function LockedNote({ sale }) {
  const { business } = useApp();
  const [locked, setLocked] = useState(false);
  useEffect(() => {
    let active = true;
    backend.loadLedger(business.id)
      .then(({ opening, lockedThrough }) => { if (active) setLocked(!!opening && sale.date > opening.date && keyDate(sale.date) <= lockedThrough); })
      .catch(error => console.warn('Kunci periode belum bisa diperiksa.', error));
    return () => { active = false; };
  }, [business.id, sale]);
  return (
    <Box aria-live="polite">
      {locked && <Box sx={{ mt: 1.5 }}>Periode transaksi ini sudah dikunci. Laporannya tidak berubah, dan pembatalan dicatat sebagai retur pada tanggal hari ini.</Box>}
    </Box>
  );
}

export default function SalesTable({ sales, canCancel = false }) {
  const { notify, refresh } = useApp();
  const phone = useMediaQuery('(max-width: 899.95px)');
  const [page, setPage] = useState(0);
  const [receipt, setReceipt] = useState(null);
  const [cancelling, setCancelling] = useState(null);
  const current = Math.min(page, Math.max(0, Math.ceil(sales.length / PAGE_SIZE) - 1));
  const rows = sales.slice(current * PAGE_SIZE, (current + 1) * PAGE_SIZE);

  const cancel = async reason => {
    await backend.cancelSale(cancelling.dbId, reason);
    notify('Transaksi dibatalkan. Stok dikembalikan.');
    await refresh().catch(() => notify('Transaksi dibatalkan, tetapi data belum diperbarui. Muat ulang aplikasi.', 'error'));
  };
  const actions = sale => (
    <Stack direction="row" sx={{ gap: 0.5, justifyContent: { md: 'flex-end' } }}>
      <Button size="small" onClick={() => setReceipt(sale)} aria-label={`Lihat struk ${sale.id}`}>Lihat struk</Button>
      {canCancel && !cancelled(sale) && <Button size="small" color="error" onClick={() => setCancelling(sale)} aria-label={`Batalkan ${sale.id}`}>Batalkan</Button>}
    </Stack>
  );
  const totalStyle = sale => ({ fontWeight: 700, whiteSpace: 'nowrap', ...(cancelled(sale) && { textDecoration: 'line-through', color: 'text.secondary', fontWeight: 400 }) });

  return (
    <Panel>
      {phone ? (
        <Box component="ul" sx={{ listStyle: 'none', m: 0, p: 0 }}>
          {rows.map(sale => (
            <Box component="li" key={sale.dbId || sale.id} sx={{ px: 2, pt: 1.5, pb: 0.5, '& + &': { borderTop: 1, borderColor: 'divider' } }}>
              <Stack direction="row" sx={{ justifyContent: 'space-between', gap: 2 }}>
                <Box sx={{ minWidth: 0, overflowWrap: 'anywhere' }}>{contents(sale)}</Box>
                <Box sx={totalStyle(sale)}>{cash(sale.total)}</Box>
              </Stack>
              <Box sx={{ color: 'text.secondary', fontSize: '0.8125rem', mt: 0.25 }}>{formatDateTime(sale.date)}, {sale.method}<br />{sale.id}</Box>
              {cancelled(sale) && <Box sx={{ fontSize: '0.875rem' }}><Status sale={sale} /></Box>}
              <Box sx={{ ml: -1.25 }}>{actions(sale)}</Box>
            </Box>
          ))}
        </Box>
      ) : (
        <TableContainer>
          <Table>
            <TableHead>
              <TableRow>
                <TableCell>Waktu</TableCell><TableCell>Isi</TableCell><TableCell>Metode</TableCell>
                <TableCell align="right">Total</TableCell><TableCell>Status</TableCell><TableCell>Nomor</TableCell><TableCell align="right">Tindakan</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {rows.map(sale => (
                <TableRow key={sale.dbId || sale.id} hover>
                  <TableCell sx={{ whiteSpace: 'nowrap' }}>{formatDateTime(sale.date)}</TableCell>
                  <TableCell sx={{ minWidth: 180 }}>{contents(sale)}</TableCell>
                  <TableCell>{sale.method}</TableCell>
                  <TableCell align="right" sx={totalStyle(sale)}>{cash(sale.total)}</TableCell>
                  <TableCell><Status sale={sale} /></TableCell>
                  <TableCell sx={{ color: 'text.secondary', whiteSpace: 'nowrap' }}>{sale.id}</TableCell>
                  <TableCell align="right" sx={{ py: 0.5 }}>{actions(sale)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </TableContainer>
      )}
      {sales.length > PAGE_SIZE && (
        <TablePagination component="div" count={sales.length} page={current} rowsPerPage={PAGE_SIZE} rowsPerPageOptions={[]} onPageChange={(_event, next) => setPage(next)} />
      )}
      {receipt && <ReceiptDialog sale={receipt} onClose={() => setReceipt(null)} />}
      {cancelling && (
        <ConfirmDialog title="Batalkan transaksi?" confirmLabel="Batalkan transaksi" cancelLabel="Kembali" reasonLabel="Alasan pembatalan" onConfirm={cancel} onClose={() => setCancelling(null)}>
          {cancelling.id} senilai {cash(cancelling.total)}. Stok barang dikembalikan dan transaksi tidak bisa diaktifkan lagi.
          <LockedNote sale={cancelling} />
        </ConfirmDialog>
      )}
    </Panel>
  );
}
