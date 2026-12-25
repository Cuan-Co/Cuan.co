import { createTheme } from '@mui/material/styles';
import { idID } from '@mui/material/locale';

export const brand = { green: '#153f2d', basket: '#e8f0dc', gold: '#d9b988' };

// Rows of controls stay compact with a mouse and grow to a thumb-sized target on touch screens.
const TOUCH = '@media (pointer: coarse), (max-width: 899.95px)';
// Controls on a green or red surface set outlineColor to white themselves.
const focusRing = { outline: `3px solid ${brand.green}`, outlineOffset: 2 };

export const theme = createTheme({
  palette: {
    primary: { main: brand.green, dark: '#0d2c1f', light: '#3d6b55', contrastText: '#fff' },
    error: { main: '#a8322a' },
    warning: { main: '#8a5300' },
    success: { main: '#1f6b47' },
    info: { main: brand.green },
    background: { default: '#f6f7f2', paper: '#fff' },
    text: { primary: '#1b2620', secondary: '#55625b' },
    divider: '#d9ddd3'
  },
  shape: { borderRadius: 6 },
  typography: {
    fontFamily: '"Figtree Variable", "Segoe UI", Arial, sans-serif',
    h1: { fontSize: '1.625rem', fontWeight: 700, lineHeight: 1.25, letterSpacing: '-0.015em' },
    h2: { fontSize: '1.125rem', fontWeight: 700, lineHeight: 1.35 },
    h3: { fontSize: '1rem', fontWeight: 700, lineHeight: 1.4 },
    body1: { fontSize: '0.9375rem' },
    body2: { fontSize: '0.875rem' },
    caption: { fontSize: '0.8125rem' },
    button: { textTransform: 'none', fontWeight: 600, fontSize: '0.9375rem' }
  },
  components: {
    MuiCssBaseline: {
      styleOverrides: {
        body: { fontVariantNumeric: 'tabular-nums' },
        'label[for], label:has(input)': { cursor: 'pointer' },
        '.Mui-disabled': { cursor: 'not-allowed' },
        '@media (prefers-reduced-motion: reduce)': {
          '*, *::before, *::after': { animationDuration: '0.01ms !important', transitionDuration: '0.01ms !important' }
        }
      }
    },
    MuiButtonBase: {
      defaultProps: { disableRipple: true },
      styleOverrides: {
        root: {
          fontFamily: 'inherit',
          '&.Mui-focusVisible': focusRing,
          '&.Mui-disabled': { pointerEvents: 'auto', cursor: 'not-allowed' }
        }
      }
    },
    MuiButton: {
      defaultProps: { disableElevation: true },
      styleOverrides: {
        root: {
          minHeight: 44,
          paddingInline: 16,
          whiteSpace: 'nowrap',
          variants: [
            { props: { size: 'small' }, style: { minHeight: 36, paddingInline: 10, fontSize: '0.875rem', [TOUCH]: { minHeight: 44 } } },
            { props: { size: 'large' }, style: { minHeight: 52, fontSize: '1.0625rem' } },
            { props: { variant: 'contained' }, style: { '&:active': { backgroundColor: '#081d14' } } },
            { props: { variant: 'contained', color: 'error' }, style: { '&:active': { backgroundColor: '#6d1f19' } } },
            { props: { variant: 'outlined' }, style: { borderColor: '#7f8b84', '&:active': { backgroundColor: brand.basket } } },
            { props: { variant: 'text' }, style: { '&:active': { backgroundColor: brand.basket } } }
          ]
        }
      }
    },
    MuiIconButton: { styleOverrides: { root: { width: 44, height: 44, borderRadius: 6, '&:active': { backgroundColor: brand.basket } } } },
    MuiPaper: { defaultProps: { elevation: 0 } },
    MuiOutlinedInput: { styleOverrides: { notchedOutline: { borderColor: '#7f8b84' }, root: { backgroundColor: '#fff' } } },
    MuiTextField: { defaultProps: { size: 'small', fullWidth: true } },
    MuiInputBase: { styleOverrides: { root: { minHeight: 44 }, input: { [TOUCH]: { fontSize: '1rem' } } } },
    MuiInputLabel: { styleOverrides: { root: { variants: [{ props: ({ size, shrink }) => size === 'small' && !shrink, style: { transform: 'translate(14px, 11px) scale(1)' } }] } } },
    MuiToggleButton: {
      styleOverrides: {
        root: {
          minHeight: 44, paddingInline: 14, borderColor: '#7f8b84', color: '#1b2620', whiteSpace: 'nowrap',
          '&.Mui-selected, &.Mui-selected:hover': { backgroundColor: brand.green, color: '#fff' }
        }
      }
    },
    MuiTableCell: {
      styleOverrides: {
        root: { padding: '10px 12px', fontSize: '0.875rem', borderColor: '#e4e7de' },
        head: { fontWeight: 600, fontSize: '0.8125rem', color: '#55625b', whiteSpace: 'nowrap' }
      }
    },
    MuiTab: { styleOverrides: { root: { minHeight: 48, fontSize: '0.9375rem', '&.Mui-focusVisible': { outlineOffset: -3 } } } },
    MuiTablePagination: { defaultProps: { labelDisplayedRows: ({ from, to, count }) => `${from} sampai ${to} dari ${count}` } },
    MuiDialogTitle: { styleOverrides: { root: { fontSize: '1.25rem', fontWeight: 700, paddingBottom: 8 } } },
    MuiDialogActions: { styleOverrides: { root: { padding: '12px 24px 20px', gap: 4 } } },
    MuiAlert: { styleOverrides: { root: { alignItems: 'center', variants: [{ props: { variant: 'filled' }, style: { '& .Mui-focusVisible': { outlineColor: '#fff' } } }] } } }
  }
}, idID);
