// On-device storage (IndexedDB). Keeps incidents, evidence, transfers and the sync queue across reloads.
// Evidence files are stored one by one, so a large video is written once and not on every change.
// This is the prototype's stand-in for the real offline store. Nothing here leaves the device.
import { EVIDENCE, INCIDENTS, TRANSFERS, type Evidence, type Incident, type Transfer } from './data';
import { OPS, type SyncOp } from './queue';
import { recover } from './sync';

const DB_NAME = 'sentinel-device';
/** Bump when the mock seed data changes shape, so an old snapshot is not mixed with new data. */
const DATA_VERSION = 1;

interface Snapshot {
  dataVersion: number; savedAt: Date;
  incidents: Incident[]; evidence: Evidence[]; transfers: Transfer[]; ops: SyncOp[];
}

export type StorageStatus = 'loading' | 'saving' | 'saved' | 'unavailable';
let status: StorageStatus = 'loading';
let lastSaved: Date | undefined;
let db: IDBDatabase | null = null;
let disabled = false;
let timer: number | undefined;
const savedBlobs = new Set<string>();

export const storageStatus = () => status;
export const storageSavedAt = () => lastSaved;

const req = <T,>(r: IDBRequest<T>) => new Promise<T>((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
const finished = (t: IDBTransaction) => new Promise<void>((res, rej) => { t.oncomplete = () => res(); t.onerror = () => rej(t.error); t.onabort = () => rej(t.error); });

function openDb() {
  return new Promise<IDBDatabase>((res, rej) => {
    const r = indexedDB.open(DB_NAME, 1);
    r.onupgradeneeded = () => { r.result.createObjectStore('state'); r.result.createObjectStore('blobs'); };
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}

/** Load saved data into the in-memory stores. Call once before the app renders. Never throws. */
export async function restore(): Promise<void> {
  try {
    if (!('indexedDB' in window)) { status = 'unavailable'; return; }
    db = await openDb();
    const snap = (await req(db.transaction('state').objectStore('state').get('main'))) as Snapshot | undefined;
    status = 'saved';
    if (!snap || snap.dataVersion !== DATA_VERSION) return;
    const store = db.transaction('blobs').objectStore('blobs');
    const [keys, vals] = await Promise.all([req(store.getAllKeys()), req(store.getAll())]);
    const blobs = new Map<string, Blob>();
    keys.forEach((k, i) => blobs.set(String(k), vals[i] as Blob));
    snap.evidence.forEach((e) => {
      const blob = blobs.get(e.id);
      if (!blob) return;
      e.blob = blob; savedBlobs.add(e.id);
      if (blob.type.startsWith('image/') || blob.type.startsWith('video/')) e.previewUrl = URL.createObjectURL(blob);
    });
    INCIDENTS.splice(0, INCIDENTS.length, ...snap.incidents);
    EVIDENCE.splice(0, EVIDENCE.length, ...snap.evidence);
    TRANSFERS.splice(0, TRANSFERS.length, ...snap.transfers);
    OPS.splice(0, OPS.length, ...snap.ops);
    recover();
    lastSaved = snap.savedAt;
    navigator.storage?.persist?.().catch(() => {}); // ask the browser not to evict evidence under storage pressure
  } catch {
    status = 'unavailable';
  }
}

async function save() {
  if (!db || disabled) return;
  status = 'saving';
  try {
    const snap: Snapshot = {
      dataVersion: DATA_VERSION, savedAt: new Date(),
      incidents: INCIDENTS, transfers: TRANSFERS, ops: OPS,
      evidence: EVIDENCE.map(({ blob: _b, previewUrl: _p, ...rest }) => rest as Evidence),
    };
    const t = db.transaction(['state', 'blobs'], 'readwrite');
    t.objectStore('state').put(snap, 'main');
    const added: string[] = [];
    EVIDENCE.forEach((e) => { if (e.blob && !savedBlobs.has(e.id)) { t.objectStore('blobs').put(e.blob, e.id); added.push(e.id); } });
    await finished(t);
    added.forEach((id) => savedBlobs.add(id));
    status = 'saved'; lastSaved = snap.savedAt;
  } catch {
    status = 'unavailable';
  }
}

/** Call after any change. Saves shortly after the last one. */
export function schedule() {
  if (!db || disabled) return;
  clearTimeout(timer);
  timer = window.setTimeout(save, 400);
}

/** Save right now, e.g. when the tab is being hidden. */
export function flush() { clearTimeout(timer); return save(); }

export function bindLifecycle() {
  const onHide = () => { if (document.visibilityState === 'hidden') void flush(); };
  document.addEventListener('visibilitychange', onHide);
  window.addEventListener('pagehide', onHide);
  return () => { document.removeEventListener('visibilitychange', onHide); window.removeEventListener('pagehide', onHide); };
}

export async function usageEstimate(): Promise<string | null> {
  try {
    const e = await navigator.storage?.estimate?.();
    if (!e || e.usage === undefined) return null;
    return e.usage < 1024 * 1024 ? `${Math.max(1, Math.round(e.usage / 1024))} KB` : `${(e.usage / 1024 / 1024).toFixed(1)} MB`;
  } catch { return null; }
}

/** Erase everything saved on this device and reload with the original sample data. */
export function eraseAndReload() {
  disabled = true; clearTimeout(timer);
  try { db?.close(); } catch { /* ignore */ }
  const done = () => { try { localStorage.removeItem('sentinel-draft'); } catch { /* ignore */ } window.location.reload(); };
  const r = indexedDB.deleteDatabase(DB_NAME);
  r.onsuccess = done; r.onerror = done; r.onblocked = done;
}
