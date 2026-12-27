import { useCallback, useEffect, useRef, useState } from 'react';
import { backend } from '#backend';
import { currentPoint, distance } from './places.js';

const EVERY = 15000;
const STILL = 60000;
const MOVED_METRES = 20; // Less than this is usually GPS drift.

/**
 * Sends the position of this device while the page is visible: at most every 15 seconds, or every minute when it stays put.
 * `onChange` gets { status } with sharing, lost, unsent, denied, or ended. Only denied stops the loop.
 */
export function createSharing({ locate, send, isVisible, onChange }) {
  let stopped = false;
  let busy = false;
  let timer;
  let last = null;
  let pending = Promise.resolve();
  const step = async started => {
    let point;
    try { point = await locate(); } catch (error) {
      if (!isVisible()) return null;
      return error.code === 1 ? { status: 'denied' } : { status: 'lost', message: error.message };
    }
    if (stopped) return null;
    if (last && started - last.at < STILL - EVERY / 2 && distance(last, point) <= MOVED_METRES) return { status: 'sharing', at: last.at };
    try {
      pending = send(point);
      if (!(await pending)) return { status: 'ended' };
      last = { ...point, at: started };
      return { status: 'sharing', at: started };
    } catch (error) {
      return { status: error.code === '42501' ? 'ended' : 'unsent' };
    }
  };
  const beat = async () => {
    clearTimeout(timer);
    // A hidden page gets no position. Call beat again when it is visible.
    if (busy || stopped || !isVisible()) return;
    const early = last ? last.at + EVERY - Date.now() : 0;
    if (early > 0) { timer = setTimeout(beat, early); return; }
    busy = true;
    const started = Date.now();
    const next = await step(started);
    busy = false;
    if (stopped) return;
    if (next) onChange(next);
    if (next?.status !== 'denied') timer = setTimeout(beat, Math.max(0, started + EVERY - Date.now()));
  };
  return {
    beat,
    /** Resolves when a position that was already on its way has arrived. */
    stop: () => { stopped = true; clearTimeout(timer); return pending.catch(() => {}); }
  };
}

// Phones often reload the page after a visit to Google Maps, so the choice has to survive that.
const remembered = key => { try { return localStorage.getItem(key) === 'on'; } catch { return false; } };
const remember = (key, on) => { try { if (on) localStorage.setItem(key, 'on'); else localStorage.removeItem(key); } catch { /* Private browsing: the choice lasts until a reload. */ } };

/** `delivering` is undefined until it is known. The choice to share ends with the last delivery on the way. */
export function usePositionSharing({ businessId, userId, delivering, onEnded }) {
  const key = `cuan-co:share-position:${businessId}:${userId}`;
  const [on, setOn] = useState(() => remembered(key));
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState({ status: 'searching' });
  const loop = useRef(null);
  const ended = useRef(onEnded);
  useEffect(() => { ended.current = onEnded; });
  const choose = useCallback(next => { remember(key, next); setOn(next); }, [key]);
  useEffect(() => { if (delivering === false) choose(false); }, [delivering, choose]);

  useEffect(() => {
    if (!on || !delivering) return undefined;
    setState({ status: 'searching' });
    const sharing = createSharing({
      locate: currentPoint, send: point => backend.reportPosition(businessId, point), isVisible: () => !document.hidden,
      onChange: next => {
        if (next.status === 'ended') { ended.current(); return; }
        setState(next);
        // Without this, others would keep seeing the position from before the permission was withdrawn.
        if (next.status === 'denied') backend.stopSharingPosition(businessId).catch(console.error);
      }
    });
    loop.current = sharing;
    let done = false;
    let lock;
    const wake = async () => {
      if (document.hidden) return;
      void sharing.beat();
      // The browser drops the lock whenever the page is hidden, and refuses it on a low battery.
      try { lock = await navigator.wakeLock?.request('screen'); if (done) await lock?.release(); } catch { /* The screen turns off as usual. */ }
    };
    void wake();
    document.addEventListener('visibilitychange', wake);
    return () => {
      done = true;
      void sharing.stop();
      lock?.release().catch(() => {});
      document.removeEventListener('visibilitychange', wake);
    };
  }, [on, delivering, attempt, businessId]);

  return {
    on, state,
    start: () => { choose(true); setAttempt(count => count + 1); },
    stop: async () => {
      const sent = loop.current?.stop();
      choose(false);
      await sent;
      await backend.stopSharingPosition(businessId);
    }
  };
}
