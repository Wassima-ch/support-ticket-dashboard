import { useEffect, useMemo, useState } from 'react';
import { Ticket, formatAge, priorityRank, ticketOpenedMs, tone } from '../lib/fields';

type SortKey = 'subject' | 'assignee' | 'status' | 'priority' | 'category' | 'age';
type Dir = 'asc' | 'desc';

const PAGE_SIZE = 25;

const COLUMNS: { key: SortKey; label: string; width?: string }[] = [
  { key: 'subject', label: 'Subject' },
  { key: 'assignee', label: 'Assignee', width: '170px' },
  { key: 'status', label: 'Status', width: '130px' },
  { key: 'priority', label: 'Priority', width: '110px' },
  { key: 'category', label: 'Category', width: '150px' },
  { key: 'age', label: 'Age', width: '90px' },
];

function compare(a: Ticket, b: Ticket, key: SortKey): number {
  switch (key) {
    case 'age': return (ticketOpenedMs(a) ?? -Infinity) - (ticketOpenedMs(b) ?? -Infinity); // bigger = newer
    case 'priority': return priorityRank(a.priority) - priorityRank(b.priority);
    default: return a[key].localeCompare(b[key], undefined, { sensitivity: 'base', numeric: true });
  }
}

export default function TicketTable({
  tickets, selectedId, onSelect,
}: { tickets: Ticket[]; selectedId: string | null; onSelect: (id: string) => void }) {
  // Default: newest first = original created time, descending.
  const [sort, setSort] = useState<{ key: SortKey; dir: Dir }>({ key: 'age', dir: 'desc' });
  const [query, setQuery] = useState('');
  const [now, setNow] = useState(Date.now());
  const [page, setPage] = useState(0);

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(t);
  }, []);

  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    const filtered = q ? tickets.filter((t) => t.subject.toLowerCase().includes(q)) : tickets;
    const sign = sort.dir === 'asc' ? 1 : -1;
    return [...filtered].sort((a, b) => sign * compare(a, b, sort.key));
  }, [tickets, query, sort]);

  useEffect(() => { setPage(0); }, [query, sort]);

  const pageCount = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
  const current = Math.min(page, pageCount - 1);
  const pageRows = useMemo(() => rows.slice(current * PAGE_SIZE, (current + 1) * PAGE_SIZE), [rows, current]);
  const from = rows.length ? current * PAGE_SIZE + 1 : 0;
  const to = Math.min(rows.length, (current + 1) * PAGE_SIZE);

  const toggle = (key: SortKey) =>
    setSort((s) => (s.key === key ? { key, dir: s.dir === 'asc' ? 'desc' : 'asc' } : { key, dir: key === 'age' ? 'desc' : 'asc' }));

  return (
    <section className="card">
      <div className="toolbar">
        <div className="search">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search subject…"
            aria-label="Search tickets by subject"
          />
          {query && <button className="clear" onClick={() => setQuery('')} aria-label="Clear search">×</button>}
        </div>
        <span className="count">{rows.length === tickets.length ? `${tickets.length} tickets` : `${rows.length} of ${tickets.length}`}</span>
      </div>

      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              {COLUMNS.map((c) => {
                const active = sort.key === c.key;
                return (
                  <th key={c.key} style={{ width: c.width }} aria-sort={active ? (sort.dir === 'asc' ? 'ascending' : 'descending') : 'none'}>
                    <button className={active ? 'th active' : 'th'} onClick={() => toggle(c.key)} title={c.key === 'age' ? 'Sort by original created time' : undefined}>
                      {c.label}
                      <span className="arrow">{active ? (sort.dir === 'asc' ? '↑' : '↓') : '↕'}</span>
                    </button>
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {pageRows.map((t) => (
              <tr key={t.id} className={t.id === selectedId ? 'sel' : ''} onClick={() => onSelect(t.id)} tabIndex={0}
                  onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), onSelect(t.id))}>
                <td className="subject" title={t.subject}>{t.subject}</td>
                <td>{t.assignee ? <Avatar name={t.assignee} /> : <span className="dim">Unassigned</span>}</td>
                <td>{t.status ? <Pill kind="status" v={t.status} /> : <span className="dim">—</span>}</td>
                <td>{t.priority ? <Pill kind="priority" v={t.priority} dot /> : <span className="dim">—</span>}</td>
                <td className="cat">{t.category || <span className="dim">—</span>}</td>
                <td className="age" title={ticketOpenedMs(t) ? new Date(ticketOpenedMs(t) as number).toLocaleString() : ''}>{formatAge(ticketOpenedMs(t), now)}</td>
              </tr>
            ))}
            {rows.length === 0 && (
              <tr className="empty"><td colSpan={6}>{query ? `No tickets match “${query}”.` : 'No tickets found.'}</td></tr>
            )}
          </tbody>
        </table>
      </div>

      {rows.length > PAGE_SIZE && (
        <footer className="pager">
          <span className="fine">Showing {from}–{to} of {rows.length}</span>
          <div className="pager-ctl">
            <button className="btn sm" onClick={() => setPage(0)} disabled={current === 0} aria-label="First page">«</button>
            <button className="btn sm" onClick={() => setPage(current - 1)} disabled={current === 0}>Previous</button>
            <span className="fine pager-pos">Page {current + 1} of {pageCount}</span>
            <button className="btn sm" onClick={() => setPage(current + 1)} disabled={current >= pageCount - 1}>Next</button>
            <button className="btn sm" onClick={() => setPage(pageCount - 1)} disabled={current >= pageCount - 1} aria-label="Last page">»</button>
          </div>
        </footer>
      )}
    </section>
  );
}

export function Pill({ kind, v, dot }: { kind: 'status' | 'priority'; v: string; dot?: boolean }) {
  return <span className={`pill ${tone(kind, v)}`}>{dot && <i />}{v}</span>;
}

function Avatar({ name }: { name: string }) {
  const initials = name.split(/[\s@.]+/).filter(Boolean).slice(0, 2).map((s) => s[0]?.toUpperCase()).join('');
  return <span className="who"><span className="av">{initials}</span><span className="nm">{name}</span></span>;
}