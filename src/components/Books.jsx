import { useCallback, useEffect, useState } from 'react';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import CircularProgress from '@mui/material/CircularProgress';
import Tab from '@mui/material/Tab';
import Tabs from '@mui/material/Tabs';
import ToggleButton from '@mui/material/ToggleButton';
import ToggleButtonGroup from '@mui/material/ToggleButtonGroup';
import Typography from '@mui/material/Typography';
import { backend } from '#backend';
import { useApp } from '../app-context.js';
import { EmptyState } from './common.jsx';

/** Balance sheet records, loaded only by the admin pages that use them so the register stays fast. */
export const useBooks = () => useLoaded(backend.loadBooks);

/** `load` must be a function that stays the same between renders. */
export function useLoaded(load) {
  const { business } = useApp();
  const [state, setState] = useState({ books: null, failed: false });
  const reload = useCallback(async () => {
    try {
      setState({ books: await load(business.id), failed: false });
    } catch (error) {
      console.error(error);
      setState({ books: null, failed: true });
    }
  }, [business.id, load]);
  useEffect(() => { void reload(); }, [reload]);
  return { ...state, reload };
}

export function BooksGate({ state, children }) {
  if (state.books) return children(state.books);
  if (state.failed) {
    return (
      <EmptyState title="Catatan belum bisa dimuat" action={<Button variant="outlined" onClick={state.reload}>Coba lagi</Button>}>
        Periksa koneksi internet, lalu coba lagi.
      </EmptyState>
    );
  }
  return (
    <Box role="status" sx={{ py: 5, display: 'flex', gap: 1.5, justifyContent: 'center', alignItems: 'center', color: 'text.secondary' }}>
      <CircularProgress size={20} aria-hidden="true" />Memuat catatan…
    </Box>
  );
}

export function PageTabs({ label, tabs, value, onChange }) {
  return (
    <Tabs value={value} onChange={(_event, next) => onChange(next)} aria-label={label} sx={{ mb: 3, borderBottom: 1, borderColor: 'divider' }}>
      {Object.entries(tabs).map(([id, name]) => <Tab key={id} value={id} label={name} id={`tab-${id}`} aria-controls="tab-panel" />)}
    </Tabs>
  );
}
export const TabPanel = ({ id, children }) => <div role="tabpanel" id="tab-panel" aria-labelledby={`tab-${id}`}>{children}</div>;

/** A labelled row of two or three choices. */
export function Choice({ label, options, value, onChange, disabled }) {
  return (
    <div>
      <Typography variant="body2" sx={{ color: 'text.secondary', mb: 0.5 }} aria-hidden="true">{label}</Typography>
      <ToggleButtonGroup exclusive fullWidth disabled={disabled} value={value} onChange={(_event, next) => next && onChange(next)} aria-label={label}>
        {Object.entries(options).map(([id, name]) => <ToggleButton key={id} value={id}>{name}</ToggleButton>)}
      </ToggleButtonGroup>
    </div>
  );
}

/** One purchase or entry. A cancelled one stays in the list with its reason. */
export function RecordRow({ title, details, amount, row, onCancel, cancelLabel }) {
  const cancelled = !!row.cancelledAt;
  return (
    <Box component="li" sx={{ display: 'flex', justifyContent: 'space-between', gap: 2, px: 2, py: 1.25, '& + &': { borderTop: 1, borderColor: 'divider' } }}>
      <Box sx={{ minWidth: 0, overflowWrap: 'anywhere' }}>
        <Box sx={{ fontWeight: 600 }}>{title}</Box>
        <Box sx={{ color: 'text.secondary', fontSize: '0.8125rem' }}>{details}<br />{row.number}</Box>
        {cancelled && <Box sx={{ fontSize: '0.875rem' }}><Box component="b" sx={{ color: 'error.main' }}>Dibatalkan</Box>, {row.reason}</Box>}
      </Box>
      <Box sx={{ textAlign: 'right', flexShrink: 0 }}>
        <Box sx={{ whiteSpace: 'nowrap', ...(cancelled ? { textDecoration: 'line-through', color: 'text.secondary' } : { fontWeight: 700 }) }}>{amount}</Box>
        {onCancel && !cancelled && <Button size="small" color="error" sx={{ mr: -1.25 }} onClick={onCancel} aria-label={cancelLabel}>Batalkan</Button>}
      </Box>
    </Box>
  );
}
