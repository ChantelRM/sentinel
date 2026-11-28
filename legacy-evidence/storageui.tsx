import { useEffect, useState } from 'react';
import { Button } from './ui';
import { eraseAndReload, storageSavedAt, storageStatus, usageEstimate } from './persist';
import { fmtShort } from './data';

/** Settings rows for on-device storage, with a two-step reset. */
export function StorageSection() {
  const [use, setUse] = useState<string | null>(null);
  const [armed, setArmed] = useState(false);
  useEffect(() => { void usageEstimate().then(setUse); }, []);
  useEffect(() => { if (!armed) return; const t = window.setTimeout(() => setArmed(false), 4000); return () => clearTimeout(t); }, [armed]);
  const st = storageStatus(); const at = storageSavedAt();
  return (
    <>
      <div className="kv"><span>Storage</span><b className="wrap">{st === 'unavailable' ? 'Not saved. This browser blocks storage' : st === 'saving' ? 'Saving to this device…' : 'Saved on this device'}</b></div>
      {st !== 'unavailable' && at && <div className="kv"><span>Last saved</span><b>{fmtShort(at)}</b></div>}
      {use && <div className="kv"><span>Space used</span><b>{use}</b></div>}
      <Button variant={armed ? 'danger' : 'secondary'} icon="alert" onClick={() => (armed ? eraseAndReload() : setArmed(true))}>
        {armed ? 'Tap again to erase everything' : 'Reset prototype data'}
      </Button>
      <p className="fine">Reset erases incidents, evidence files and the sync queue saved on this device, then reloads the sample data.</p>
    </>
  );
}
