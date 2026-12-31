import { useEffect, useMemo } from 'react';
import { Ticket, entityFields, formatAge, formatDateShort, formatValue, isAttachmentField, ticketOpenedMs } from '../lib/fields';
import { Pill } from './TicketTable';
import FileField from './FileField';

/** Record bookkeeping fields — not shown in the "All fields" table. */
const SYSTEM = ['id', 'createtime', 'updatetime', 'createdby', 'updatedby', 'recordowner'];

const isEmpty = (v: any) =>
  v === null || v === undefined || v === '' ||
  (Array.isArray(v) && v.length === 0) ||
  (typeof v === 'object' && !(v instanceof Date) && !Array.isArray(v) && Object.keys(v).length === 0);

/** ISO timestamps → "May 7, 12:42 PM"; everything else through the shared formatter. */
const show = (v: any): string =>
  typeof v === 'string' && /^\d{4}-\d{2}-\d{2}T/.test(v) ? formatDateShort(v) : formatValue(v);

export default function DetailPanel({ ticket, entity, onClose }: { ticket: Ticket; entity: any; onClose: () => void }) {
  useEffect(() => {
    const h = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, [onClose]);

  const meta = useMemo(() => {
    const m = new Map<string, any>();
    for (const f of entityFields(entity)) m.set(String(f.name).toLowerCase(), f);
    return m;
  }, [entity]);

  // Split the record into: attachments (Files) and everything else (All fields).
  const { files, fields } = useMemo(() => {
    const files: { name: string; label: string; value: any }[] = [];
    const fields: [string, any][] = [];
    const present = new Set<string>();

    for (const [k, v] of Object.entries(ticket.raw)) {
      present.add(k.toLowerCase());
      const fm = meta.get(k.toLowerCase());
      if (isAttachmentField(fm, v)) files.push({ name: k, label: fm?.displayName || k, value: v });
      else if (!SYSTEM.includes(k.toLowerCase()) && !isEmpty(v)) fields.push([k, v]);
    }
    // Declared as file/attachment in the schema but absent from the record payload.
    for (const f of entityFields(entity)) {
      if (isAttachmentField(f, null) && !present.has(String(f.name).toLowerCase())) {
        files.push({ name: f.name, label: f.displayName || f.name, value: true });
      }
    }
    if (files.length === 0) {
      // Diagnostic: shows how the schema describes each field if no attachment field was recognized.
      console.debug('[DetailPanel] no attachment field found. Entity fields:', entityFields(entity).map((f: any) => ({ name: f.name, fieldDataType: f.fieldDataType, fieldDisplayType: f.fieldDisplayType, isAttachment: f.isAttachment })));
    }
    return { files, fields };
  }, [ticket, meta, entity]);

  const opened = ticketOpenedMs(ticket);
  const ago = opened === null ? '' : `${formatAge(opened).split(' ')[0]} ago`;

  return (
    <>
      <div className="scrim" onClick={onClose} />
      <aside className="panel detail-panel" role="dialog" aria-modal="true" aria-label="Ticket details">
        <header className="detail-head">
          <div className="detail-title-wrap">
            <div className="detail-kicker">Ticket details</div>
            <h2>{ticket.subject}</h2>
          </div>
          <button className="icon-btn" onClick={onClose} aria-label="Close">×</button>
        </header>

        <div className="detail-chips">
          {ticket.status && <Pill kind="status" v={ticket.status} />}
          {ticket.priority && <Pill kind="priority" v={ticket.priority} />}
          {ago && <span className="detail-ago" title={opened ? new Date(opened).toLocaleString() : ''}>{ago}</span>}
        </div>

        <div className="panel-body detail-body">
          <section className="detail-section">
            <h3>Files</h3>
            {files.length === 0 ? (
              <div className="file file-empty">No files attached to this ticket.</div>
            ) : (
              files.map((f) => (
                <div className="file-item" key={f.name}>
                  {files.length > 1 && <div className="file-label">{f.label}</div>}
                  <FileField entity={entity} recordId={ticket.id} fieldName={f.name} value={f.value} />
                </div>
              ))
            )}
          </section>

          <section className="detail-section">
            <h3>All fields</h3>
            <dl className="kv">
              {fields.map(([k, v]) => (
                <div className="kv-row" key={k}>
                  <dt>{k}</dt>
                  <dd>{typeof v === 'string' && v.length > 80 ? <p className="long">{show(v)}</p> : show(v)}</dd>
                </div>
              ))}
              {fields.length === 0 && <div className="kv-row"><dt>—</dt><dd className="dim">No fields on this record.</dd></div>}
            </dl>
          </section>
        </div>
      </aside>
    </>
  );
}