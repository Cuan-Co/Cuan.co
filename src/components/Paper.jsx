import Box from '@mui/material/Box';

const TOOTH = 12;

/** White receipt paper with a torn lower edge. */
export function ReceiptPaper({ sx, children, ...props }) {
  return (
    <Box
      {...props}
      sx={{
        bgcolor: '#fff',
        pb: `${TOOTH}px`,
        mask: `conic-gradient(from -45deg at bottom, #0000, #000 1deg 89deg, #0000 90deg) bottom / ${TOOTH}px 51% repeat-x, linear-gradient(#000 0 0) top / 100% calc(100% - ${TOOTH}px) no-repeat`,
        ...sx
      }}
    >
      {children}
    </Box>
  );
}

export const TearLine = ({ sx }) => (
  <Box aria-hidden="true" sx={{ borderTop: '1.5px dashed', borderColor: '#9aa59e', ...sx }} />
);

/** Label on the left, amount on the right, like one line of a receipt. */
export function LedgerRow({ label, value, strong, component = 'div', sx }) {
  return (
    <Box
      component={component}
      sx={{
        display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 2, py: 0.75,
        fontWeight: strong ? 700 : 400, fontSize: strong ? '1.0625rem' : '0.9375rem', ...sx
      }}
    >
      <Box component="span" sx={{ color: strong ? 'text.primary' : 'text.secondary' }}>{label}</Box>
      <Box component="span" sx={{ whiteSpace: 'nowrap', textAlign: 'right' }}>{value}</Box>
    </Box>
  );
}
