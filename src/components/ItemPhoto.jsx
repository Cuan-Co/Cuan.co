import Box from '@mui/material/Box';
import { photoFor } from '../lib/images.js';
import { brand } from '../theme.js';

/** Product photo, or the item's initial when it has none, so names stay aligned in a list. */
export default function ItemPhoto({ item, size = 48 }) {
  const src = photoFor(item);
  const shape = { width: size, height: size, flex: 'none', borderRadius: 0.5 };
  if (src) return <Box component="img" src={src} alt="" width={size} height={size} loading="lazy" sx={{ ...shape, objectFit: 'cover' }} />;
  return <Box aria-hidden="true" sx={{ ...shape, bgcolor: brand.basket, color: 'primary.main', display: 'grid', placeItems: 'center', fontWeight: 700 }}>{item.name.slice(0, 1).toUpperCase()}</Box>;
}
