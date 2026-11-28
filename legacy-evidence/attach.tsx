import { useEffect, useRef, useState } from 'react';
import { Icon, type IconName } from './icons';
import { Loader } from './logos';
import { fmtBytes, sha256Hex } from './screens';
import { evKindFromMime, shortHash, type EvidenceKind } from './data';

export interface Item {
  key: string; file: File; kind: EvidenceKind; hash?: string; hashing: boolean; error?: string; previewUrl?: string; description: string;
}
export const MAX_BYTES = 100 * 1024 * 1024;
export const CATS: { k: EvidenceKind; label: string }[] = [
  { k: 'Photograph', label: 'Photograph' }, { k: 'PaperDocumentPhoto', label: 'Photographed paper document' }, { k: 'Video', label: 'Video' },
  { k: 'Audio', label: 'Audio' }, { k: 'Document', label: 'Document' }, { k: 'Other', label: 'Other file' },
];
export const kindIcon = (k: EvidenceKind): IconName => (k === 'Video' ? 'video' : k === 'Audio' ? 'mic' : k === 'Photograph' ? 'image' : 'doc');

/** Picks files, hashes the originals on this device and keeps previews. Shared by Create incident and Add evidence. */
export function useAttachments() {
  const [items, setItems] = useState<Item[]>([]);
  const itemsRef = useRef<Item[]>([]);
  itemsRef.current = items;
  const keep = useRef<Set<string>>(new Set());
  useEffect(() => () => { /* free preview URLs of files that were never saved */
    itemsRef.current.forEach((i) => { if (i.previewUrl && !keep.current.has(i.key)) URL.revokeObjectURL(i.previewUrl); });
  }, []);

  const addFiles = (list: FileList | null, forcePhoto = false) => {
    if (!list) return;
    for (const file of Array.from(list)) {
      const key = `${file.name}-${file.size}-${file.lastModified}-${Math.random().toString(36).slice(2, 7)}`;
      const kind: EvidenceKind = forcePhoto ? 'Photograph' : evKindFromMime(file.type, file.name);
      if (file.size > MAX_BYTES) {
        setItems((p) => [...p, { key, file, kind, hashing: false, error: 'This file is larger than 100 MB and was not attached.', description: '' }]);
        continue;
      }
      const previewUrl = file.type.startsWith('image/') || file.type.startsWith('video/') ? URL.createObjectURL(file) : undefined;
      setItems((p) => [...p, { key, file, kind, hashing: true, previewUrl, description: '' }]);
      sha256Hex(file)
        .then((hash) => setItems((p) => p.map((i) => (i.key === key ? { ...i, hash, hashing: false } : i))))
        .catch(() => setItems((p) => p.map((i) => (i.key === key ? { ...i, hashing: false, error: 'Could not calculate the hash in this browser.' } : i))));
    }
  };
  const removeItem = (key: string) => setItems((p) => {
    const it = p.find((i) => i.key === key);
    if (it?.previewUrl) URL.revokeObjectURL(it.previewUrl);
    return p.filter((i) => i.key !== key);
  });
  const patch = (key: string, v: Partial<Item>) => setItems((p) => p.map((x) => (x.key === key ? { ...x, ...v } : x)));
  const good = items.filter((i) => !i.error);
  return { items, good, hashing: good.some((i) => i.hashing), addFiles, removeItem, patch, markKept: (key: string) => keep.current.add(key) };
}
export type Attachments = ReturnType<typeof useAttachments>;

export function AttachStep({ att, hint }: { att: Attachments; hint?: string }) {
  const { items, addFiles, removeItem, patch } = att;
  return (
    <>
            <div className="note note-steel"><Icon name="info" size={17} /><span>Originals are kept exactly as chosen. Nothing is cropped, compressed or converted. Each file gets a SHA-256 hash calculated on this device.</span></div>
            <div className="attach-grid">
              <label className="drop compact" htmlFor="c-files">
                <Icon name="upload" size={22} /><b>Choose files</b><small>Photos, video, audio, documents. Up to 100 MB each.</small>
                <input id="c-files" type="file" multiple onChange={(e) => { addFiles(e.target.files); e.target.value = ''; }} />
              </label>
              <label className="drop compact" htmlFor="c-cam">
                <Icon name="camera" size={22} /><b>Take photo</b><small>Opens the camera on a phone.</small>
                <input id="c-cam" type="file" accept="image/*" capture="environment" onChange={(e) => { addFiles(e.target.files, true); e.target.value = ''; }} />
              </label>
            </div>
            {items.length === 0 && hint && <p className="fine center">{hint}</p>}
            <div className="cards">
              {items.map((it) => (
                <div key={it.key} className={`card att${it.error ? ' bad' : ''}`}>
                  <div className="att-row">
                    <span className="thumb">
                      {it.previewUrl && it.file.type.startsWith('image/') ? <img src={it.previewUrl} alt="" /> : <Icon name={kindIcon(it.kind)} size={22} />}
                    </span>
                    <span className="ev-main"><b>{it.file.name}</b><small>{fmtBytes(it.file.size)} · {it.file.type || 'unknown type'}</small></span>
                    <button className="icon-btn sm" aria-label={`Remove ${it.file.name}`} onClick={() => removeItem(it.key)}><Icon name="x" size={16} /></button>
                  </div>
                  {it.error ? <p className="err">{it.error}</p> : (
                    <>
                      <div className="hash-box">
                        <small>SHA-256 of the original file (real)</small>
                        {it.hashing ? <span className="calc"><Loader size={18} />Calculating…</span> : <code className="mono">{shortHash(it.hash!)}</code>}
                      </div>
                      <div className="att-fields">
                        <label className="field" htmlFor={`k-${it.key}`}><span>Category</span>
                          <select id={`k-${it.key}`} value={it.kind} onChange={(e) => patch(it.key, { kind: e.target.value as EvidenceKind })}>
                            {CATS.map((c) => <option key={c.k} value={c.k}>{c.label}</option>)}
                          </select>
                        </label>
                        <label className="field" htmlFor={`d-${it.key}`}><span>Description (optional)</span>
                          <input id={`d-${it.key}`} value={it.description} maxLength={120} placeholder="What does this show?" onChange={(e) => patch(it.key, { description: e.target.value })} autoComplete="off" />
                        </label>
                      </div>
                    </>
                  )}
                </div>
              ))}
            </div>
    </>
  );
}
