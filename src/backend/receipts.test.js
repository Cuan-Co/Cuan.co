import { beforeEach, expect, it, vi } from 'vitest';

const { storage, rpc } = vi.hoisted(() => ({ storage: { upload: vi.fn(), createSignedUrl: vi.fn(), remove: vi.fn() }, rpc: vi.fn() }));
vi.mock('./supabase.js', () => ({ client: { storage: { from: () => storage }, rpc } }));
const { shareReceipt } = await import('./receipts.js');

const file = new File(['%PDF-'], 'struk-TRX-1.pdf', { type: 'application/pdf' });
const share = () => shareReceipt('usaha', { dbId: 'transaksi' }, file);
const settle = () => new Promise(done => { setTimeout(done, 0); });

beforeEach(() => {
  vi.resetAllMocks();
  storage.upload.mockResolvedValue({ data: {}, error: null });
  storage.createSignedUrl.mockResolvedValue({ data: { signedUrl: 'https://contoh.test/a' }, error: null });
  storage.remove.mockResolvedValue({ data: [], error: null });
  rpc.mockResolvedValue({ data: [], error: null });
});

it('FR-10, FR-11: replaces the file of the sale and signs a link for 30 days', async () => {
  const link = await share();
  expect(storage.upload).toHaveBeenCalledWith('usaha/transaksi/struk-TRX-1.pdf', file, expect.objectContaining({ upsert: true }));
  expect(storage.createSignedUrl).toHaveBeenCalledWith('usaha/transaksi/struk-TRX-1.pdf', 2592000);
  expect(link.url).toBe('https://contoh.test/a');
  expect(Math.round((Date.parse(link.expiresAt) - Date.now()) / 86400000)).toBe(30);
});

it('AT-08: fails when the upload fails, without making a link', async () => {
  storage.upload.mockResolvedValue({ data: null, error: new Error('Failed to fetch') });
  await expect(share()).rejects.toThrow('Failed to fetch');
  expect(storage.createSignedUrl).not.toHaveBeenCalled();
});

it('AT-12: removes expired files, and a failure there does not stop the link', async () => {
  rpc.mockResolvedValue({ data: ['usaha/lama/struk-TRX-0.pdf'], error: null });
  await share();
  await settle();
  expect(storage.remove).toHaveBeenCalledWith(['usaha/lama/struk-TRX-0.pdf']);
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  rpc.mockRejectedValue(new Error('offline'));
  expect((await share()).url).toBe('https://contoh.test/a');
});
