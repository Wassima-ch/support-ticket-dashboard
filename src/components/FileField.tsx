import { useEffect, useState } from 'react';
import { downloadAttachment } from '../lib/uipath';

/** Loads an attachment through the SDK (authenticated) and previews it inline. */
export default function FileField({
  entity, recordId, fieldName, value,
}: { entity: any; recordId: string; fieldName: string; value: any }) {
  const [url, setUrl] = useState<string | null>(null);
  const [mime, setMime] = useState('');
  const [state, setState] = useState<'loading' | 'ok' | 'none' | 'error'>('loading');
  const [msg, setMsg] = useState('');

  const hint: string =
    (value && typeof value === 'object' && (value.fileName || value.name || value.FileName)) || fieldName;

  useEffect(() => {
    let revoke: string | null = null;
    let cancelled = false;
    if (value === null || value === undefined || value === '') { setState('none'); return; }
    setState('loading');
    downloadAttachment(entity, recordId, fieldName)
      .then((blob) => {
        if (cancelled) return;
        if (!blob || (blob as Blob).size === 0) { setState('none'); return; }
        revoke = URL.createObjectURL(blob);
        setUrl(revoke);
        setMime(blob.type || '');
        setState('ok');
      })
      .catch((e) => { if (!cancelled) { setMsg(e?.message ?? String(e)); setState('error'); } });
    return () => { cancelled = true; if (revoke) URL.revokeObjectURL(revoke); };
  }, [entity, recordId, fieldName, value]);

  if (state === 'loading') return <div className="file muted"><span className="spinner sm" /> Loading file…</div>;
  if (state === 'none') return <span className="dim">No file</span>;
  if (state === 'error') return <div className="file err">Couldn’t load file. <span className="fine">{msg}</span></div>;

  const isImg = mime.startsWith('image/');
  const isPdf = mime === 'application/pdf';
  const ext = (mime.split('/')[1] || 'file').split(/[+;]/)[0].toUpperCase();
  return (
    <div className="file">
      {isImg && <a className="file-preview" href={url!} target="_blank" rel="noreferrer"><img src={url!} alt={hint} /></a>}
      {isPdf && <iframe src={url!} title={hint} />}
      <div className="file-row">
        <div className="file-info">
          <div className="file-name" title={hint}>{hint}</div>
          <div className="file-sub">{ext} attachment</div>
        </div>
        <div className="file-actions">
          <a className="btn sm" href={url!} download={hint}>Download</a>
          {!isImg && !isPdf && <a className="btn sm" href={url!} target="_blank" rel="noreferrer">Open</a>}
        </div>
      </div>
    </div>
  );
}