import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { createSharing } from './sharing.js';

vi.mock('#backend', () => ({ backend: {} }));

const here = { lat: -6.2, lng: 106.8, accuracy: 10 };
const north = metres => ({ ...here, lat: here.lat + metres / 111195 });
let point;
let visible;
let sent;
let changes;
let locate;
let send;
let sharing;

beforeEach(() => {
  vi.useFakeTimers();
  [point, visible, sent, changes] = [here, true, [], []];
  locate = vi.fn(async () => point);
  send = vi.fn(async value => { sent.push(value); return true; });
  sharing = createSharing({ locate: () => locate(), send: value => send(value), isVisible: () => visible, onChange: next => changes.push(next.status) });
});
afterEach(() => { void sharing.stop(); vi.useRealTimers(); });
const pass = seconds => vi.advanceTimersByTimeAsync(seconds * 1000);

it('FR-31: sends every minute while standing still, drift included', async () => {
  void sharing.beat();
  await pass(0);
  expect(sent).toHaveLength(1);
  point = north(15);
  await pass(50);
  expect(sent).toHaveLength(1);
  await pass(15);
  expect(sent).toHaveLength(2);
});

it('FR-31: sends at most every 15 seconds while moving, also when the page is reopened often', async () => {
  void sharing.beat();
  await pass(0);
  for (let step = 1; step <= 4; step += 1) {
    point = north(step * 100);
    void sharing.beat();
    await pass(14);
    expect(sent).toHaveLength(step);
    await pass(1);
    expect(sent).toHaveLength(step + 1);
  }
});

it('pauses while hidden and continues when visible again', async () => {
  void sharing.beat();
  await pass(0);
  visible = false;
  await pass(300);
  expect(locate).toHaveBeenCalledTimes(1);
  visible = true;
  void sharing.beat();
  await pass(0);
  expect(sent).toHaveLength(2);
});

it('AT-13: stops asking once permission is refused', async () => {
  locate = vi.fn(async () => { throw Object.assign(new Error('x'), { code: 1 }); });
  void sharing.beat();
  await pass(120);
  expect(changes).toEqual(['denied']);
  expect(locate).toHaveBeenCalledTimes(1);
});

it('keeps trying without a position or a connection, and sends right after', async () => {
  const working = locate;
  locate = async () => { throw Object.assign(new Error('x'), { code: 3 }); };
  void sharing.beat();
  await pass(0);
  locate = working;
  const online = send;
  send = async () => { throw new Error('Failed to fetch'); };
  await pass(15);
  send = online;
  await pass(15);
  expect(changes).toEqual(['lost', 'unsent', 'sharing']);
  expect(sent).toHaveLength(1);
});

it('AT-14, AT-16: reports the end when nothing is on the way or access is gone', async () => {
  send = async () => false;
  void sharing.beat();
  await pass(0);
  send = async () => { throw Object.assign(new Error('x'), { code: '42501' }); };
  await pass(15);
  expect(changes).toEqual(['ended', 'ended']);
});

it('waits for a position on its way before it counts as stopped, and sends nothing after', async () => {
  let arrive;
  send = vi.fn(() => new Promise(resolve => { arrive = resolve; }));
  void sharing.beat();
  await pass(0);
  let stopped = false;
  void sharing.stop().then(() => { stopped = true; });
  await pass(60);
  expect(stopped).toBe(false);
  arrive(true);
  await pass(60);
  expect(stopped).toBe(true);
  expect(send).toHaveBeenCalledTimes(1);
  expect(changes).toEqual([]);
});
