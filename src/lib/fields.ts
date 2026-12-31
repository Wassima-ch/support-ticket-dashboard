import { FIELD_MAP } from '../config';

export type ColumnKey = keyof typeof FIELD_MAP;

export interface Ticket {
  raw: Record<string, any>;
  id: string;
  subject: string;
  assignee: string;
  status: string;
  priority: string;
  category: string;
  createdMs: number | null;
  originalCreatedMs: number | null;
  resolutionMinutes: number | null;
  reasonForDelay: string;
}

/** Turn choice sets, relations and user objects into a display string. */
export function display(v: any): string {
  if (v === null || v === undefined || v === '') return '';
  if (Array.isArray(v)) return v.map(display).filter(Boolean).join(', ');
  if (v instanceof Date) return v.toLocaleString();
  if (typeof v === 'object') {
    for (const k of ['displayName', 'name', 'label', 'fullName', 'email', 'userName', 'value', 'title']) {
      if (v[k] !== undefined && v[k] !== null && typeof v[k] !== 'object') return String(v[k]);
    }
    return JSON.stringify(v);
  }
  return String(v);
}

function resolveKey(record: Record<string, any>, candidates: readonly string[]): string | undefined {
  const keys = Object.keys(record);
  const lower = new Map(keys.map((k) => [k.toLowerCase(), k]));
  for (const c of candidates) {
    const hit = lower.get(c.toLowerCase());
    if (hit) return hit;
  }
  return undefined;
}

function pick(record: Record<string, any>, col: ColumnKey): any {
  const k = resolveKey(record, FIELD_MAP[col]);
  return k ? record[k] : undefined;
}

export function normalize(record: Record<string, any>): Ticket {
  const originalCreated = pick(record, 'originalCreated') ?? pick(record, 'created') ?? record.OriginalCreatedTime ?? record.originalCreatedTime ?? record.CreateTime ?? record.createTime;
  const created = pick(record, 'created') ?? record.CreateTime ?? record.createTime ?? originalCreated;
  const originalMs = originalCreated ? new Date(originalCreated).getTime() : NaN;
  const createdMs = created ? new Date(created).getTime() : NaN;
  const resolutionMinutes = pick(record, 'resolutionMinutes');
  // Number(null) and Number('') are 0 — treat a missing value as "unknown", not "resolved instantly".
  const resolutionMin =
    resolutionMinutes === null || resolutionMinutes === undefined || resolutionMinutes === '' || !Number.isFinite(Number(resolutionMinutes))
      ? null
      : Number(resolutionMinutes);
  const reasonForDelay = display(pick(record, 'reasonForDelay')) || display(record.ReasonForDelay || record.reasonForDelay || record.delayReason || record.blockedReason) || '';
  return {
    raw: record,
    id: String(record.Id ?? record.id ?? ''),
    subject: display(pick(record, 'subject')) || '(no subject)',
    assignee: display(pick(record, 'assignee')),
    status: display(pick(record, 'status')),
    priority: display(pick(record, 'priority')),
    category: display(pick(record, 'category')),
    createdMs: Number.isNaN(createdMs) ? null : createdMs,
    originalCreatedMs: Number.isNaN(originalMs) ? null : originalMs,
    resolutionMinutes: resolutionMin,
    reasonForDelay,
  };
}

export function formatAge(ms: number | null, now = Date.now()): string {
  if (ms === null) return '—';
  const s = Math.max(0, Math.floor((now - ms) / 1000));
  const m = Math.floor(s / 60), h = Math.floor(m / 60), d = Math.floor(h / 24);
  if (d >= 30) return `${Math.floor(d / 30)}mo ${d % 30}d`;
  if (d >= 1) return `${d}d ${h % 24}h`;
  if (h >= 1) return `${h}h ${m % 60}m`;
  return `${Math.max(1, m)}m`;
}

const PRIORITY_RANK: Record<string, number> = {
  critical: 0, urgent: 0, p0: 0, highest: 0,
  high: 1, p1: 1,
  medium: 2, normal: 2, p2: 2,
  low: 3, p3: 3, lowest: 4,
};
export const priorityRank = (p: string) => PRIORITY_RANK[p.toLowerCase()] ?? 99;

/** Tone name used by CSS pills. */
export function tone(kind: 'status' | 'priority', value: string): string {
  const v = value.toLowerCase();
  if (kind === 'priority') {
    if (/(crit|urgent|p0|highest)/.test(v)) return 'red';
    if (/(high|p1)/.test(v)) return 'orange';
    if (/(med|normal|p2)/.test(v)) return 'blue';
    if (/(low|p3)/.test(v)) return 'gray';
    return 'gray';
  }
  if (/(resolved|closed|done|complete)/.test(v)) return 'green';
  if (/(progress|working|active|open)/.test(v)) return 'blue';
  if (/(wait|pending|hold|blocked)/.test(v)) return 'orange';
  if (/(new|triage)/.test(v)) return 'violet';
  return 'gray';
}

/** Field list from an entity object, whatever the SDK calls it. */
export function entityFields(entity: any): any[] {
  const list = entity?.fields ?? entity?.fieldMetadata ?? entity?.metadata?.fields ?? entity?.schema?.fields ?? entity?.entity?.fields;
  return Array.isArray(list) ? list : [];
}

const ATTACHMENT_NAME_RE = /attachment|screenshot|upload|^files?$|^files?[_\s-]|[a-z_\s-]files?$|[a-z]File$/i;

/** Heuristic: is this field (or record value) a file/attachment reference? */
export function isAttachmentField(fieldMeta: any | undefined, value: any): boolean {
  if (fieldMeta) {
    if (fieldMeta.isAttachment) return true;
    const t = JSON.stringify([
      fieldMeta.fieldDataType, fieldMeta.fieldDisplayType, fieldMeta.displayType,
      fieldMeta.type, fieldMeta.dataType, fieldMeta.sqlType,
    ]).toLowerCase();
    if (/file|attachment/.test(t)) return true;
    // Last resort: the field is named like a file field (e.g. "Screenshot", "Attachment").
    return ATTACHMENT_NAME_RE.test(String(fieldMeta.name ?? ''));
  }
  // No schema info: a record value shaped like a file descriptor.
  return !!value && typeof value === 'object' && !Array.isArray(value) &&
    ('fileName' in value || 'FileName' in value || 'contentType' in value || 'mimeType' in value);
}

export function humanize(name: string): string {
  return name
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/[_-]+/g, ' ')
    .replace(/^./, (c) => c.toUpperCase());
}

export function formatValue(v: any): string {
  if (v === null || v === undefined || v === '') return '—';
  if (typeof v === 'boolean') return v ? 'Yes' : 'No';
  if (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}T/.test(v)) {
    const d = new Date(v);
    if (!Number.isNaN(d.getTime())) return d.toLocaleString();
  }
  if (typeof v === 'object') return display(v);
  return String(v);
}

/** When the ticket was originally opened (OriginalCreatedTime, falling back to CreateTime). */
export const ticketOpenedMs = (t: Ticket): number | null => t.originalCreatedMs ?? t.createdMs;

/** "May 7, 12:42 PM" (year added only when it isn't the current year). */
export function formatDateShort(v: string | number | Date): string {
  const d = new Date(v);
  if (Number.isNaN(d.getTime())) return String(v);
  const sameYear = d.getFullYear() === new Date().getFullYear();
  return d.toLocaleString(undefined, {
    month: 'short', day: 'numeric', ...(sameYear ? {} : { year: 'numeric' }), hour: 'numeric', minute: '2-digit',
  });
}

/* ───────────────────────── Analytics ───────────────────────── */

/** SLA thresholds by priority, in hours. A ticket breaches when it is still open past its threshold. */
export const SLA_HOURS = { critical: 24, high: 72, medium: 120, low: 168 } as const;
export type SlaTier = keyof typeof SLA_HOURS;
/** An agent with more open tickets than this is flagged as overloaded. */
export const OVERLOAD_THRESHOLD = 25;

const HOUR_MS = 3_600_000;
const RESOLVED_RE = /resolved|closed|done|complete/i;
export const isResolved = (t: Ticket) => RESOLVED_RE.test(t.status || '');

/** Map free-form priority values onto the four SLA tiers (unknown → medium). */
export function slaTier(priority: string): SlaTier {
  const p = (priority || '').toLowerCase();
  if (/(crit|urgent|p0|highest)/.test(p)) return 'critical';
  if (/(high|p1)/.test(p)) return 'high';
  if (/(low|p3)/.test(p)) return 'low';
  return 'medium';
}

/** Age in hours from OriginalCreatedTime (falls back to CreateTime). Null when unknown. */
export function ageHours(t: Ticket, now: number): number | null {
  const base = ticketOpenedMs(t);
  if (base === null || !Number.isFinite(base)) return null;
  return Math.max(0, (now - base) / HOUR_MS);
}

export function isBreached(t: Ticket, now: number): boolean {
  const age = ageHours(t, now);
  return age !== null && age > SLA_HOURS[slaTier(t.priority)];
}

/** 95 → "1h 35m", 3000 → "2d 2h". */
export function formatDuration(minutes: number | null): string {
  if (minutes === null || !Number.isFinite(minutes)) return '—';
  const total = Math.max(0, Math.round(minutes));
  if (total >= 2880) { const d = Math.floor(total / 1440), h = Math.floor((total % 1440) / 60); return h ? `${d}d ${h}h` : `${d}d`; }
  if (total >= 60) { const h = Math.floor(total / 60), m = total % 60; return m ? `${h}h ${m}m` : `${h}h`; }
  return `${total}m`;
}

export interface ReasonSlice { name: string; value: number; pct: number }
export interface AgentRow { name: string; value: number; overloaded: boolean }
export interface CategoryRow { name: string; value: number; label: string; count: number }
export interface BucketRow { name: string; range: string; value: number }

export interface Analytics {
  total: number; open: number; resolved: number;
  breaches: number; breachPct: number;
  avgResolutionMin: number | null; resolutionSample: number;
  stuck: { total: number; slices: ReasonSlice[]; top: ReasonSlice | null };
  ageBuckets: BucketRow[]; ageKnown: number;
  agents: AgentRow[]; overloadedCount: number;
  categories: CategoryRow[];
}

export function computeAnalytics(tickets: Ticket[], now: number): Analytics {
  const open = tickets.filter((t) => !isResolved(t));
  const breaches = open.filter((t) => isBreached(t, now)).length;

  const withRes = tickets.filter((t) => t.resolutionMinutes !== null && t.resolutionMinutes >= 0);
  const avgResolutionMin = withRes.length ? withRes.reduce((s, t) => s + (t.resolutionMinutes as number), 0) / withRes.length : null;

  // Why tickets are stuck: only open tickets that actually carry a ReasonForDelay.
  const reasonMap = new Map<string, number>();
  for (const t of open) {
    const r = t.reasonForDelay.trim();
    if (r) reasonMap.set(r, (reasonMap.get(r) ?? 0) + 1);
  }
  const stuckTotal = [...reasonMap.values()].reduce((s, v) => s + v, 0);
  const sorted = [...reasonMap.entries()].sort((a, b) => b[1] - a[1]);
  const tail = sorted.slice(5).reduce((s, [, v]) => s + v, 0);
  const slices: ReasonSlice[] = [
    ...sorted.slice(0, 5).map(([name, value]) => ({ name, value, pct: (value / stuckTotal) * 100 })),
    ...(tail ? [{ name: 'Other', value: tail, pct: (tail / stuckTotal) * 100 }] : []),
  ];

  // Open tickets by age (OriginalCreatedTime).
  const defs = [
    { name: '< 1 day', range: 'Under 1 day', min: 0, max: 24 },
    { name: '1-3 days', range: '1 to 3 days', min: 24, max: 72 },
    { name: '3-7 days', range: '3 to 7 days', min: 72, max: 168 },
    { name: '7+ days', range: 'Over 7 days', min: 168, max: Infinity },
  ];
  const counts = defs.map(() => 0);
  let ageKnown = 0;
  for (const t of open) {
    const a = ageHours(t, now);
    if (a === null) continue;
    ageKnown++;
    counts[defs.findIndex((d) => a >= d.min && a < d.max)]++;
  }

  // Open workload per agent.
  const agentMap = new Map<string, number>();
  for (const t of open) {
    const name = t.assignee.trim() || 'Unassigned';
    agentMap.set(name, (agentMap.get(name) ?? 0) + 1);
  }
  const allAgents = [...agentMap.entries()]
    .map(([name, value]) => ({ name, value, overloaded: value > OVERLOAD_THRESHOLD }))
    .sort((a, b) => b.value - a.value || a.name.localeCompare(b.name));

  // Avg resolution per category, slowest first.
  const catMap = new Map<string, number[]>();
  for (const t of withRes) {
    const name = t.category.trim() || 'Uncategorized';
    catMap.set(name, [...(catMap.get(name) ?? []), t.resolutionMinutes as number]);
  }
  const categories = [...catMap.entries()]
    .map(([name, vals]) => { const value = vals.reduce((s, v) => s + v, 0) / vals.length; return { name, value, label: formatDuration(value), count: vals.length }; })
    .sort((a, b) => b.value - a.value);

  return {
    total: tickets.length, open: open.length, resolved: tickets.length - open.length,
    breaches, breachPct: open.length ? Math.round((breaches / open.length) * 100) : 0,
    avgResolutionMin, resolutionSample: withRes.length,
    stuck: { total: stuckTotal, slices, top: slices[0] ?? null },
    ageBuckets: defs.map((d, i) => ({ name: d.name, range: d.range, value: counts[i] })), ageKnown,
    agents: allAgents.slice(0, 8), overloadedCount: allAgents.filter((a) => a.overloaded).length,
    categories,
  };
}