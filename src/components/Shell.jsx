import { useEffect, useRef, useState } from 'react';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import ButtonBase from '@mui/material/ButtonBase';
import Divider from '@mui/material/Divider';
import Drawer from '@mui/material/Drawer';
import Menu from '@mui/material/Menu';
import MenuItem from '@mui/material/MenuItem';
import Typography from '@mui/material/Typography';
import ArrowDropDown from '@mui/icons-material/ArrowDropDown';
import AssessmentOutlined from '@mui/icons-material/AssessmentOutlined';
import Inventory2Outlined from '@mui/icons-material/Inventory2Outlined';
import LocalShippingOutlined from '@mui/icons-material/LocalShippingOutlined';
import MenuIcon from '@mui/icons-material/Menu';
import PointOfSaleOutlined from '@mui/icons-material/PointOfSaleOutlined';
import ReceiptLongOutlined from '@mui/icons-material/ReceiptLongOutlined';
import { useApp } from '../app-context.js';
import { allowedRoutes, hrefFor, ROUTES, useRoute } from '../lib/routes.js';
import { brand } from '../theme.js';
import Home from '../pages/Home.jsx';
import Pos from '../pages/Pos.jsx';
import Deliveries from '../pages/Deliveries.jsx';
import Items from '../pages/Items.jsx';
import Sales from '../pages/Sales.jsx';
import Expenses from '../pages/Expenses.jsx';
import Reports from '../pages/Reports.jsx';
import Settings from '../pages/Settings.jsx';
import Users from '../pages/Users.jsx';

const PAGES = { ringkasan: Home, kasir: Pos, transaksi: Sales, pengiriman: Deliveries, katalog: Items, biaya: Expenses, laporan: Reports, pengaturan: Settings, pengguna: Users };

// The destinations a phone user opens most; the rest live under Menu.
const PHONE_TABS = { kasir: PointOfSaleOutlined, transaksi: ReceiptLongOutlined, pengiriman: LocalShippingOutlined, katalog: Inventory2Outlined, laporan: AssessmentOutlined };
export const PHONE_NAV_HEIGHT = 60;

function AccountMenu({ routes, page }) {
  const { user, business, role, isAdmin, logout, switchBusiness } = useApp();
  const [anchor, setAnchor] = useState(null);
  const close = () => setAnchor(null);
  const accountPage = routes.find(route => route.account && route.id === page);
  return (
    <>
      <Button
        color="inherit" endIcon={<ArrowDropDown />} onClick={event => setAnchor(event.currentTarget)}
        aria-haspopup="menu" aria-expanded={!!anchor}
        sx={{ ml: 'auto', minWidth: 0, '&:hover, &:active': { bgcolor: '#ffffff1f' }, '&.Mui-focusVisible': { outlineColor: '#fff' } }}
      >
        <Box component="span" sx={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: 180 }}>
          {accountPage?.label || business.name}
        </Box>
      </Button>
      <Menu anchorEl={anchor} open={!!anchor} onClose={close} slotProps={{ paper: { elevation: 4, sx: { minWidth: 240 } } }}>
        <Box component="li" role="presentation" sx={{ px: 2, py: 1 }}>
          <Typography sx={{ fontWeight: 600 }}>{business.name}</Typography>
          <Typography variant="body2" sx={{ color: 'text.secondary' }}>{user.email}, {role === 'admin' ? 'Admin' : 'Kasir'}</Typography>
        </Box>
        <Divider component="li" />
        {routes.filter(route => route.account).map(route => (
          <MenuItem key={route.id} component="a" href={hrefFor(route.id)} selected={route.id === page} onClick={close} sx={{ minHeight: 44 }}>{route.label}</MenuItem>
        ))}
        {isAdmin && <MenuItem onClick={switchBusiness} sx={{ minHeight: 44 }}>Ganti usaha</MenuItem>}
        <MenuItem onClick={logout} sx={{ minHeight: 44 }}>Keluar dari akun</MenuItem>
      </Menu>
    </>
  );
}

function TopBar({ routes, page }) {
  return (
    <Box
      component="header"
      sx={{ position: 'sticky', top: 0, zIndex: 'appBar', bgcolor: 'primary.main', color: '#fff', display: 'flex', alignItems: 'center', height: { xs: 52, md: 60 }, px: { xs: 1.5, md: 2.5 }, gap: 2 }}
    >
      <Box component="a" href={hrefFor(routes[0].id)} aria-label="Cuan.Co, halaman awal" sx={{ display: 'flex', alignItems: 'center', gap: 0.5, minHeight: 44, color: 'inherit', textDecoration: 'none', fontWeight: 700, fontSize: '1.125rem', '&:focus-visible': { outline: '3px solid', outlineOffset: 2 } }}>
        <Box component="img" src="assets/cuan-co-icon.png" alt="" width={40} height={40} />
        <span>cuan<Box component="span" sx={{ color: brand.gold }}>.co</Box></span>
      </Box>
      <Box component="nav" aria-label="Menu utama" sx={{ display: { xs: 'none', md: 'flex' }, alignSelf: 'flex-end', height: 48, ml: 1 }}>
        {routes.filter(route => !route.account).map(route => {
          const active = route.id === page;
          return (
            // The open page's tab joins the page below it, like a folder tab.
            <ButtonBase
              key={route.id} component="a" href={hrefFor(route.id)} aria-current={active ? 'page' : undefined}
              sx={{
                px: { md: 1.5, lg: 2 }, borderRadius: '6px 6px 0 0', fontSize: '0.9375rem', fontWeight: active ? 700 : 500, whiteSpace: 'nowrap',
                bgcolor: active ? 'background.default' : 'transparent', color: active ? 'primary.main' : '#fff',
                '&:hover': { bgcolor: active ? 'background.default' : '#ffffff1f' },
                '&.Mui-focusVisible': { outlineOffset: -4, outlineColor: active ? undefined : '#fff' }
              }}
            >
              {route.label}
            </ButtonBase>
          );
        })}
      </Box>
      <AccountMenu routes={routes} page={page} />
    </Box>
  );
}

function PhoneNav({ routes, page }) {
  const { isAdmin } = useApp();
  const [open, setOpen] = useState(false);
  // An admin already has four tabs without deliveries.
  const isTab = route => PHONE_TABS[route.id] && !(isAdmin && route.id === 'pengiriman');
  const main = routes.filter(isTab);
  const more = routes.filter(route => !isTab(route));
  if (main.length + more.length < 2) return null;
  const look = active => ({
    flex: 1, flexDirection: 'column', gap: 0.25, fontSize: '0.75rem', fontWeight: active ? 700 : 500,
    color: active ? 'primary.main' : 'text.secondary', borderTop: 3, borderColor: active ? 'primary.main' : 'transparent',
    '&:active': { bgcolor: brand.basket }, '&.Mui-focusVisible': { outlineOffset: -4 }
  });
  const inMore = more.some(route => route.id === page);
  return (
    <>
      <Box
        component="nav" aria-label="Menu utama"
        sx={{ display: { xs: 'flex', md: 'none' }, position: 'fixed', inset: 'auto 0 0', zIndex: 'appBar', bgcolor: '#fff', borderTop: 1, borderColor: 'divider', height: `calc(${PHONE_NAV_HEIGHT}px + env(safe-area-inset-bottom))`, pb: 'env(safe-area-inset-bottom)' }}
      >
        {main.map(route => {
          const Icon = PHONE_TABS[route.id];
          const active = route.id === page;
          return (
            <ButtonBase key={route.id} component="a" href={hrefFor(route.id)} aria-current={active ? 'page' : undefined} sx={look(active)}>
              <Icon aria-hidden="true" />{route.id === 'katalog' ? 'Barang' : route.label}
            </ButtonBase>
          );
        })}
        {more.length > 0 && (
          <ButtonBase onClick={() => setOpen(true)} aria-haspopup="dialog" aria-expanded={open} sx={look(inMore)}>
            <MenuIcon aria-hidden="true" />Menu
          </ButtonBase>
        )}
      </Box>
      <Drawer anchor="bottom" open={open} onClose={() => setOpen(false)} slotProps={{ paper: { 'aria-label': 'Menu lainnya' } }}>
        <Box component="nav" aria-label="Menu lainnya" sx={{ py: 1, pb: 'calc(8px + env(safe-area-inset-bottom))' }}>
          {more.map(route => (
            <ButtonBase
              key={route.id} component="a" href={hrefFor(route.id)} onClick={() => setOpen(false)} aria-current={route.id === page ? 'page' : undefined}
              sx={{ display: 'flex', width: '100%', justifyContent: 'flex-start', px: 3, minHeight: 52, fontSize: '1rem', fontWeight: route.id === page ? 700 : 500, bgcolor: route.id === page ? brand.basket : 'transparent', '&.Mui-focusVisible': { outlineOffset: -4 } }}
            >
              {route.label}
            </ButtonBase>
          ))}
        </Box>
      </Drawer>
    </>
  );
}

export default function Shell() {
  const { role, data: { settings } } = useApp();
  const routes = allowedRoutes(role, settings);
  const page = useRoute(role, settings);
  const main = useRef(null);
  const first = useRef(true);
  const Page = PAGES[page];

  useEffect(() => {
    document.title = `${ROUTES.find(route => route.id === page).label} | Cuan.Co`;
    if (first.current) { first.current = false; return; }
    window.scrollTo(0, 0);
    main.current?.focus({ preventScroll: true });
  }, [page]);
  useEffect(() => () => { document.title = 'Cuan.Co'; }, []);

  return (
    <>
      <TopBar routes={routes} page={page} />
      <Box
        component="main" ref={main} tabIndex={-1}
        sx={{ outline: 'none', maxWidth: 1440, mx: 'auto', px: { xs: 2, md: 3 }, pt: { xs: 2, md: 3 }, pb: { xs: `calc(${PHONE_NAV_HEIGHT + 24}px + env(safe-area-inset-bottom))`, md: 5 } }}
      >
        <Page />
      </Box>
      <PhoneNav routes={routes} page={page} />
    </>
  );
}
