import { useEffect, useState } from 'react';
import { Icon } from './icons';
import { Button, Chip, ScreenHeader, copyText } from './ui';
import { DOCS, fmtBytes, fmtDateTime, getFirearm, getDoc, sha256File, shortHash, type Doc } from './data';
import { downloadDemo } from './firearms';
import { Select } from './select';
import { recordVerificationA } from './actions';
import { Loader } from './logos';
import type { Nav } from './nav';

export function Verify({ nav }: { nav: Nav }) {
  const docs = DOCS.filter((d) => getFirearm(d.firearmId));
  const [docId, setDocId] = useState(() => { const s = sessionStorage.getItem('sentinel-verify-doc'); sessionStorage.removeItem('sentinel-verify-doc'); return s && getDoc(s) ? s : ''; });
  const [file, setFile] = useState<{ name: string; size: number; hash: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [saved, setSaved] = useState(false);
  const doc: Doc | undefined = docId ? getDoc(docId) : undefined;
  const result = doc && file ? (file.hash === doc.hash ? 'match' : 'mismatch') : null;
  useEffect(() => { setSaved(false); }, [docId, file?.hash]);

  const run = async (f: File) => {
    setBusy(true); setErr(''); setFile(null);
    try { setFile({ name: f.name, size: f.size, hash: await sha256File(f) }); } catch { setErr('This file could not be read here.'); } finally { setBusy(false); }
  };
  const record = async () => {
    if (!doc || !result || !file) return;
    try { await recordVerificationA(doc.id, result, file.hash); setSaved(true); nav.changed(); nav.toast('Verification recorded in the audit history'); }
    catch (e) { setErr(e instanceof Error ? e.message : 'Could not record this.'); }
  };

  return (
    <div className="screen-wrap">
      <ScreenHeader title="Verify record" sub="Check a file against the hash recorded when it was added." onBack={nav.wide ? undefined : () => nav.goTab('home')} />
      <div className="screen pad">
        <label className="field" htmlFor="v-doc"><span>1. Choose the document record</span>
          <Select id="v-doc" value={docId} placeholder="Choose a document…" onChange={(x) => { setDocId(x); setFile(null); }}
            options={docs.map((d) => ({ value: d.id, label: `${d.firearmId} · ${d.name}`, sub: d.kind }))} /></label>
        {doc && (
          <div className="card">
            <div className="kv"><span>Record</span><b className="mono">{doc.id}</b></div>
            <div className="kv"><span>Added</span><b>{fmtDateTime(doc.uploadedAt)}</b></div>
            <div className="hash-box"><small>Recorded SHA-256</small><code className="mono">{doc.hash}</code></div>
            {doc.content && <button className="link-btn sm" onClick={() => downloadDemo(doc)}>Download the demo file to test with</button>}
          </div>
        )}
        <label className="drop" htmlFor="v-file">
          {busy ? <Loader size={28} /> : <Icon name="upload" size={26} />}<b>{busy ? 'Calculating hash…' : '2. Choose the file to check'}</b>
          <small>It is read on this device and never uploaded. Edit a downloaded demo file to see a mismatch.</small>
          <input id="v-file" type="file" onChange={(e) => { const f = e.target.files?.[0]; if (f) void run(f); e.target.value = ''; }} />
        </label>
        {err && <div className="note note-red" role="alert"><Icon name="alert" size={17} /><span>{err}</span></div>}
        {file && (
          <div className="card">
            <h4>Calculated hash</h4>
            <div className="kv"><span>File</span><b className="wrap">{file.name}</b></div>
            <div className="kv"><span>Size</span><b>{fmtBytes(file.size)}</b></div>
            <div className="hash-box"><small>SHA-256 of the exact bytes (real)</small><code className="mono">{file.hash}</code>
              <button className="copy" onClick={async () => nav.toast((await copyText(file.hash)) ? 'Hash copied' : 'Copy is blocked here.')}><Icon name="copy" size={15} />Copy hash</button></div>
          </div>
        )}
        {file && !doc && <div className="result result-muted"><Chip tone="amber" dot>No record selected</Chip><p>Choose a document record above to compare this hash with.</p></div>}
        {result && doc && (
          <div className={`result result-${result === 'match' ? 'ok' : 'bad'}`} role="status">
            <Chip tone={result === 'match' ? 'sage' : 'red'} icon={result === 'match' ? 'check' : 'alert'}>{result === 'match' ? 'Match' : 'Mismatch'}</Chip>
            <p>{result === 'match' ? `This file is identical to the one recorded for ${doc.name}. The hashes are both ${shortHash(file!.hash)}.` : `This file is NOT identical to the recorded one. Recorded ${shortHash(doc.hash)}, calculated ${shortHash(file!.hash)}. The file may have been changed, or it may be a different file.`}</p>
            {!saved ? <Button variant="secondary" icon="history" onClick={record}>Record this result in the audit history</Button> : <small>Recorded in the audit history.</small>}
            {result === 'mismatch' && <small>A mismatch is flagged for review. It is not, by itself, a finding of wrongdoing.</small>}
          </div>
        )}
      </div>
    </div>
  );
}
