import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  Bar,
  BarChart,
  Cell,
  LabelList,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { consumeOAuthUrlError, createTicket, hasSession, inCallback, loadTickets, resetOAuthState, signIn, sdk } from './lib/uipath';
import { OVERLOAD_THRESHOLD, Ticket, computeAnalytics, formatDuration, normalize } from './lib/fields';
import { UIPATH_CONFIG } from './config';
import TicketTable from './components/TicketTable';
import DetailPanel from './components/DetailPanel';

type Phase = 'booting' | 'signed-out' | 'redirecting' | 'loading' | 'ready' | 'error';
type Priority = 'Critical' | 'High' | 'Medium' | 'Low';
type TicketDraft = {
  subject: string;
  description: string;
  customerEmail: string;
  assignee: string;
  priority: Priority | string;
  category: string;
  startBlocked: boolean;
  reasonForDelay: string;
};

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const FALLBACK_CATEGORIES = ['Account', 'Billing', 'FeatureRequest', 'Other', 'Technical'];

const DEFAULT_DRAFT: TicketDraft = {
  subject: '',
  description: '',
  customerEmail: '',
  assignee: '',
  priority: '',
  category: '',
  startBlocked: false,
  reasonForDelay: '',
};

export default function App() {
  const [phase, setPhase] = useState<Phase>('booting');
  const [error, setError] = useState<string>('');
  const [message, setMessage] = useState<string>('');
  const [tickets, setTickets] = useState<Ticket[]>([]);
  const [entity, setEntity] = useState<any>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [createBusy, setCreateBusy] = useState(false);
  const [createError, setCreateError] = useState('');
  const [draft, setDraft] = useState<TicketDraft>(DEFAULT_DRAFT);
  const started = useRef(false);

  // Success toast disappears on its own after a few seconds.
  useEffect(() => {
    if (!message) return;
    const t = setTimeout(() => setMessage(''), 5000);
    return () => clearTimeout(t);
  }, [message]);

  const fetchData = useCallback(async () => {
    setPhase('loading');
    setError('');
    try {
      const { entity, records } = await loadTickets();
      setEntity(entity);
      setTickets(records.map(normalize));
      setPhase('ready');
    } catch (e: any) {
      setError(e?.message ?? String(e));
      setPhase('error');
    }
  }, []);

  const assignees = useMemo(() => {
    const values = tickets.map((t) => t.assignee.trim()).filter(Boolean);
    return Array.from(new Set(values)).sort((a, b) => a.localeCompare(b, undefined, { sensitivity: 'base', numeric: true }));
  }, [tickets]);

  const categories = useMemo(() => {
    const values = tickets.map((t) => t.category.trim()).filter(Boolean);
    if (values.length === 0) return FALLBACK_CATEGORIES;
    return Array.from(new Set(values)).sort((a, b) => a.localeCompare(b, undefined, { sensitivity: 'base', numeric: true }));
  }, [tickets]);

  const priorities = useMemo(() => {
    const defaults: Priority[] = ['Critical', 'High', 'Medium', 'Low'];
    const seen = new Set(defaults.map((v) => v.toLowerCase()));
    const extras = tickets
      .map((t) => t.priority.trim())
      .filter(Boolean)
      .filter((v) => !seen.has(v.toLowerCase()))
      .sort((a, b) => a.localeCompare(b, undefined, { sensitivity: 'base', numeric: true }));
    return [...defaults, ...extras] as string[];
  }, [tickets]);

  const clearCreateForm = useCallback(() => {
    setDraft(DEFAULT_DRAFT);
    setCreateError('');
    setCreateBusy(false);
  }, []);

  const openCreateForm = useCallback(() => {
    setMessage('');
    setCreateError('');
    setCreateOpen(true);
  }, []);

  const closeCreateForm = useCallback(() => {
    if (createBusy) return;
    setCreateOpen(false);
    clearCreateForm();
  }, [clearCreateForm, createBusy]);

  const signOut = useCallback(() => {
    resetOAuthState();
    try {
      (sdk as any).logout?.();
    } catch {
      // ignore SDK logout failures and always return to signed-out view
    }
    setSelectedId(null);
    setCreateOpen(false);
    setPhase('signed-out');
  }, []);

  const submitTicket = useCallback(async () => {
    if (createBusy) return;
    const subject = draft.subject.trim();
    const description = draft.description.trim();
    const customerEmail = draft.customerEmail.trim();
    const assignee = draft.assignee.trim();
    const category = draft.category.trim();
    const reasonForDelay = draft.reasonForDelay.trim();
    const required = [
      !subject && 'subject',
      !description && 'description',
      !customerEmail && 'customer email',
      !draft.priority && 'priority',
      !category && 'category',
    ].filter(Boolean) as string[];

    if (required.length > 0) {
      setCreateError(`Please fill in the required fields: ${required.join(', ')}.`);
      return;
    }
    if (!EMAIL_RE.test(customerEmail)) {
      setCreateError('Please enter a valid customer email address (e.g. name@company.com).');
      return;
    }
    if (draft.startBlocked && !reasonForDelay) {
      setCreateError('A reason for delay is required when the ticket starts in a blocked state.');
      return;
    }
    if (!entity) {
      setCreateError('Ticket schema is not ready yet. Please refresh and try again.');
      return;
    }

    setCreateBusy(true);
    setCreateError('');
    setMessage('');

    const payload: Record<string, any> = {
      subject,
      description,
      customerEmail,
      priority: draft.priority,
      category,
      status: draft.startBlocked ? 'WaitingOnCustomer' : 'Open',
    };
    if (assignee) payload.assignee = assignee;
    if (reasonForDelay) payload.reasonForDelay = reasonForDelay;

    try {
      await createTicket(payload);
    } catch (e: any) {
      const raw = String(e?.message ?? e ?? '');
      setCreateBusy(false);
      setCreateError(
        /failed to fetch|networkerror|network request/i.test(raw)
          ? 'Network error — the ticket was not created. Check your connection and try again.'
          : raw || 'Failed to create ticket.',
      );
      return;
    }

    // Created. Close the form, confirm, then refresh the table.
    setCreateOpen(false);
    clearCreateForm();
    setMessage('Ticket created successfully.');
    await fetchData();
  }, [clearCreateForm, createBusy, draft, entity, fetchData]);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    (async () => {
      try {
        const urlErr = consumeOAuthUrlError();
        if (urlErr) {
          resetOAuthState();
          setError(`Sign-in was rejected by UiPath — ${urlErr}`);
          setPhase('signed-out');
          return;
        }
        if (inCallback() || hasSession()) {
          await sdk.initialize();
          await fetchData();
        } else {
          setPhase('signed-out');
        }
      } catch (e: any) {
        resetOAuthState();
        setError(e?.message ?? String(e));
        setPhase('signed-out');
      }
    })();
  }, [fetchData]);

  const selected = useMemo(() => tickets.find((t) => t.id === selectedId) ?? null, [tickets, selectedId]);

  if (phase === 'booting') return <Splash text="Starting…" />;

  if (phase === 'signed-out' || phase === 'redirecting') {
    return (
      <div className="login">
        <div className="login-wrap">
          <div className="login-brand">
            <span className="app-mark">S</span>
            <span>Support</span>
          </div>
          <div className="login-card">
            <h1>Sign in</h1>
            <p className="muted">Use your UiPath account to access the support dashboard.</p>
            <button
              className="btn primary lg dark"
              disabled={phase === 'redirecting'}
              onClick={() => {
                setError('');
                resetOAuthState();
                setPhase('redirecting');
                signIn().catch((e) => { resetOAuthState(); setError(String(e?.message ?? e)); setPhase('signed-out'); });
              }}
            >
              {phase === 'redirecting' ? 'Redirecting to UiPath…' : 'Continue with UiPath'}
            </button>
            {error && <p className="err">{error}</p>}
            <p className="fine center">You&apos;ll be redirected to UiPath to authenticate.</p>
          </div>
        </div>
        <div className="login-meta">
          <p className="fine">UiPath Data Fabric</p>
          <p className="fine">Redirect URI sent to UiPath:<br /><code>{UIPATH_CONFIG.redirectUri}</code></p>
        </div>
      </div>
    );
  }

  return (
    <div className="shell">
      <header className="topbar">
        <div className="brandline">
          <span className="app-mark">S</span>
          <span className="brand">Support</span>
          <span className="slash">/</span>
          <span className="crumbs">Tickets</span>
        </div>
        <div className="spacer" />
        <button className="btn primary sm-dark" onClick={openCreateForm} disabled={phase === 'loading' || createBusy}>
          + New ticket
        </button>
        <button className="btn link" onClick={signOut}>Sign out</button>
      </header>

      <main className="main">
        {phase === 'loading' && !tickets.length && <Splash text="Loading tickets…" inline />}
        {phase === 'error' && (
          <div className="banner">
            <strong>Couldn’t load tickets.</strong> {error}
            {/failed to fetch|networkerror/i.test(error) && (
              <span> — request to <code>{UIPATH_CONFIG.baseUrl}/{UIPATH_CONFIG.orgName}/{UIPATH_CONFIG.tenantName}</code> failed. Check the org URL name (set <code>VITE_UIPATH_ORG</code>) and the browser console / Network tab for a CORS error.</span>
            )}
            <button className="btn sm" onClick={fetchData}>Retry</button>
          </div>
        )}
        {tickets.length > 0 || phase === 'ready' ? (
          <div className="dashboard-stack">
            {tickets.length > 0 && <Analytics tickets={tickets} />}

            <TicketTable tickets={tickets} selectedId={selectedId} onSelect={setSelectedId} />
          </div>
        ) : null}
      </main>

      {message && (
        <div className="toast success" role="status" aria-live="polite">
          <span className="toast-icon" aria-hidden="true">✓</span>
          <span>{message}</span>
          <button className="toast-x" onClick={() => setMessage('')} aria-label="Dismiss">×</button>
        </div>
      )}

      {selected && <DetailPanel ticket={selected} entity={entity} onClose={() => setSelectedId(null)} />}
      {createOpen && (
        <CreateTicketModal
          draft={draft}
          assignees={assignees}
          categories={categories}
          priorities={priorities}
          busy={createBusy}
          error={createError}
          onChange={setDraft}
          onClose={closeCreateForm}
          onSubmit={submitTicket}
        />
      )}
    </div>
  );
}

/* ───────────────────────── Analytics (KPI strip + 4 chart panels) ───────────────────────── */

// Palette sampled from the reference design.
const STUCK_COLORS = ['#d83355', '#ed5b73', '#f08da0', '#f4bac3', '#f7d5dc', '#8b93a1']; // last = "Other"
const sliceColor = (name: string, i: number) => (name === 'Other' ? STUCK_COLORS[5] : STUCK_COLORS[i % 5]);
const AGE_COLORS = ['#51b889', '#f2b84b', '#ed7d32', '#df4e4c']; // green → amber → orange → red
const AGE_EMPTY = '#e6eaef';
const AGENT_HOT = '#d53856';
const AGENT_OK = '#615ac9';
const CAT_SLOWEST = '#d53856';
const CAT_REST = '#a5a8ae';
const TICK = { fontSize: 10, fill: '#9aa1ad' };

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

/** Dark compact tooltip shared by every chart. `describe` maps the hovered data row to text. */
function ChartTip({
  active, payload, describe,
}: { active?: boolean; payload?: any[]; describe: (row: any) => { title: string; body: string } }) {
  if (!active || !payload?.length) return null;
  const { title, body } = describe(payload[0].payload);
  return (
    <div className="tip">
      <div className="tip-title">{title}</div>
      <div className="tip-body">{body}</div>
    </div>
  );
}

/** Y-axis label pinned to the left edge of the card (recharts right-aligns by default). */
function LeftTick({ x, y, width, payload }: any) {
  return (
    <text x={Number(x) - Number(width) + 4} y={Number(y)} dy={4} textAnchor="start" fontSize={11.5} fill="#6b7385">
      {payload?.value}
    </text>
  );
}

/** Value pinned to one right-hand column just past the plot area (works for any horizontal bar). */
function RightColLabel({ x, y, width, height, value, domainMax, raw, dx = 26 }: any) {
  const v = Number(raw);
  const end = v > 0 ? Number(x) + (Number(width) * domainMax) / v : Number(x);
  return (
    <text x={end + dx} y={Number(y) + Number(height) / 2} dy={4} textAnchor="end" fontSize={11} fontWeight={700} fill="#4b5468">
      {value}
    </text>
  );
}

/** Round an axis step up to a tidy number (…, 5, 10, 15, 30, 45, 60 …). */
function niceStep(raw: number): number {
  if (raw <= 1) return 1;
  if (raw <= 2) return 2;
  if (raw <= 5) return 5;
  if (raw <= 10) return 10;
  return Math.ceil(raw / 15) * 15;
}

function Analytics({ tickets }: { tickets: Ticket[] }) {
  const a = useMemo(() => computeAnalytics(tickets, Date.now()), [tickets]);
  const [hot, setHot] = useState<number | null>(null);

  const slowest = a.categories[0] ?? null;

  // age chart axis: 5 ticks 0..4·step
  const ageMax = Math.max(1, ...a.ageBuckets.map((b) => b.value));
  const ageStep = niceStep(ageMax / 4);
  const ageTicks = [0, 1, 2, 3, 4].map((i) => i * ageStep);

  // agent chart axis: 0,10,20,30…
  const agentTop = Math.max(30, ...a.agents.map((x) => x.value + 3));
  const agentTicks = Array.from({ length: Math.floor(agentTop / 10) + 1 }, (_, i) => i * 10);

  // category chart axis: three even steps plus the domain end
  const catDomain = slowest ? Math.round(slowest.value * 1.183) : 60;
  const catStep = slowest ? Math.max(10, Math.round(slowest.value / 3 / 10) * 10) : 10;
  const catTicks = [catStep, catStep * 2, catStep * 3, catDomain].filter(
    (t, i, arr) => t <= catDomain && (i === 0 || t - arr[i - 1] > catDomain * 0.08),
  );

  return (
    <>
      {/* KPI strip */}
      <div className="kpi-strip">
        <div className="kpi-card">
          <div className="kpi-label">Open tickets</div>
          <div className="kpi-value">{a.open}</div>
          <div className="kpi-meta">{a.total} total · {a.resolved} resolved</div>
        </div>

        <div className={`kpi-card ${a.breaches > 0 ? 'danger' : ''}`}>
          <div className="kpi-label">
            SLA breaches
            {a.breaches > 0 && <span className="a-badge">• At risk</span>}
          </div>
          <div className="kpi-value">{a.breaches}</div>
          <div className="kpi-meta">{a.breachPct}% of open</div>
        </div>

        <div className="kpi-card">
          <div className="kpi-label">Avg resolution time</div>
          <div className="kpi-value">{formatDuration(a.avgResolutionMin)}</div>
          <div className="kpi-meta">Across {a.resolutionSample} resolved</div>
        </div>
      </div>

      {/* Row 1: why tickets are stuck + tickets by age */}
      <div className="a-grid">
        <section className="stuck" aria-label="Why tickets are stuck">
          <div className="stuck-kicker">• BLOCKERS</div>
          <h2>Why tickets are stuck</h2>
          <p className="stuck-sub">{a.stuck.total} of {a.open} open tickets blocked</p>

          {a.stuck.total === 0 ? (
            <div className="stuck-empty">No open ticket currently has a reason for delay.</div>
          ) : (
            <div className="stuck-body">
              <div className="donut">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={a.stuck.slices}
                      dataKey="value"
                      nameKey="name"
                      innerRadius="64%"
                      outerRadius="100%"
                      paddingAngle={1.5}
                      startAngle={90}
                      endAngle={-270}
                      stroke="none"
                      onMouseEnter={(_: any, i: number) => setHot(i)}
                      onMouseLeave={() => setHot(null)}
                    >
                      {a.stuck.slices.map((s, i) => (
                        <Cell key={s.name} fill={sliceColor(s.name, i)} fillOpacity={hot === null || hot === i ? 1 : 0.35} />
                      ))}
                    </Pie>
                    <Tooltip
                      content={<ChartTip describe={(r) => ({ title: r.name, body: `${plural(r.value, 'ticket')} · ${Math.round(r.pct)}% of blocked` })} />}
                    />
                  </PieChart>
                </ResponsiveContainer>
                <div className="donut-center">
                  <b>{a.stuck.total}</b>
                  <span>STUCK</span>
                </div>
              </div>

              <div className="stuck-side">
                {a.stuck.top && (
                  <div className="hero">
                    <div className="hero-kicker">TOP BLOCKER</div>
                    <div className="hero-line">
                      <span className="hero-name" title={a.stuck.top.name}>{a.stuck.top.name}</span>
                      <span className="hero-meta">{plural(a.stuck.top.value, 'ticket')} · {Math.round(a.stuck.top.pct)}%</span>
                    </div>
                  </div>
                )}
                <div className="legend" onMouseLeave={() => setHot(null)}>
                  {a.stuck.slices.map((s, i) => (
                    <div key={s.name} className="legend-row" style={{ opacity: hot === null || hot === i ? 1 : 0.45 }} onMouseEnter={() => setHot(i)}>
                      <span className="legend-swatch" style={{ background: sliceColor(s.name, i) }} />
                      <span className="legend-name" title={s.name}>{s.name}</span>
                      <span className="legend-value">{s.value} · {Math.round(s.pct)}%</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}
        </section>

        <section className="a-card" aria-label="Tickets by age">
          <div className="a-head inline">
            <h3 className="a-title">Tickets by age</h3>
            <div className="a-sub">{a.ageKnown} of {a.open} open with a known age</div>
          </div>
          <ResponsiveContainer width="100%" height={190}>
            <BarChart data={a.ageBuckets} margin={{ top: 10, right: 8, left: -8, bottom: 0 }}>
              <XAxis dataKey="name" tick={TICK} axisLine={false} tickLine={false} />
              <YAxis ticks={ageTicks} domain={[0, ageStep * 4]} allowDecimals={false} tick={TICK} axisLine={false} tickLine={false} width={34} />
              <Tooltip
                cursor={{ fill: 'rgba(100,116,139,0.07)' }}
                content={<ChartTip describe={(r) => ({ title: r.range, body: plural(r.value, 'open ticket') })} />}
              />
              <Bar dataKey="value" radius={[3, 3, 0, 0]} barSize={40} minPointSize={3}>
                {a.ageBuckets.map((b, i) => <Cell key={b.name} fill={b.value === 0 ? AGE_EMPTY : AGE_COLORS[i]} />)}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </section>
      </div>

      {/* Row 2: tickets per agent + avg resolution per category */}
      <div className="a-grid">
        <section className="a-card" aria-label="Tickets per agent">
          <div className="a-head">
            <h3 className="a-title">Tickets per agent</h3>
            {a.overloadedCount > 0 && <span className="a-badge">• {a.overloadedCount} overloaded</span>}
          </div>
          <div className="a-sub">Top 8 by open workload · overload &gt; {OVERLOAD_THRESHOLD}</div>
          <ResponsiveContainer width="100%" height={a.agents.length * 28 + 36}>
            <BarChart data={a.agents} layout="vertical" margin={{ top: 4, right: 36, left: 4, bottom: 0 }} barCategoryGap="30%">
              <XAxis type="number" domain={[0, agentTop]} ticks={agentTicks} tick={TICK} axisLine={false} tickLine={false} />
              <YAxis type="category" dataKey="name" width={140} tick={<LeftTick />} axisLine={false} tickLine={false} />
              <Tooltip
                cursor={{ fill: 'rgba(100,116,139,0.07)' }}
                content={
                  <ChartTip
                    describe={(r) => ({ title: r.name, body: `${plural(r.value, 'open ticket')}${r.overloaded ? ` · overloaded (> ${OVERLOAD_THRESHOLD})` : ''}` })}
                  />
                }
              />
              <Bar dataKey="value" radius={[0, 6, 6, 0]} barSize={12}>
                {a.agents.map((r) => <Cell key={r.name} fill={r.overloaded ? AGENT_HOT : AGENT_OK} />)}
                <LabelList dataKey="value" content={(p: any) => <RightColLabel {...p} raw={p.value} domainMax={agentTop} />} />
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </section>

        <section className="a-card" aria-label="Average resolution time per category">
          <div className="a-head">
            <h3 className="a-title">Avg resolution time per category</h3>
            {slowest && <span className="a-badge">• Slowest · {slowest.name}</span>}
          </div>
          <div className="a-sub">Slowest first · resolved tickets only</div>
          {a.categories.length === 0 ? (
            <div className="a-empty">No resolved tickets with a ResolutionMinutes value yet.</div>
          ) : (
            <ResponsiveContainer width="100%" height={Math.max(190, a.categories.length * 28 + 36)}>
              <BarChart data={a.categories} layout="vertical" margin={{ top: 4, right: 60, left: 4, bottom: 0 }} barCategoryGap="30%">
                <XAxis type="number" domain={[0, catDomain]} ticks={catTicks} tickFormatter={(v) => formatDuration(v)} tick={TICK} axisLine={false} tickLine={false} />
                <YAxis type="category" dataKey="name" width={96} tick={<LeftTick />} axisLine={false} tickLine={false} />
                <Tooltip
                  cursor={{ fill: 'rgba(100,116,139,0.07)' }}
                  content={<ChartTip describe={(r) => ({ title: r.name, body: `Avg ${r.label} · ${plural(r.count, 'resolved ticket')}` })} />}
                />
                <Bar dataKey="value" radius={[0, 6, 6, 0]} barSize={12}>
                  {a.categories.map((c, i) => <Cell key={c.name} fill={i === 0 ? CAT_SLOWEST : CAT_REST} />)}
                  <LabelList
                    dataKey="label"
                    content={(p: any) => <RightColLabel {...p} raw={a.categories[p.index]?.value ?? 0} domainMax={catDomain} dx={56} />}
                  />
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          )}
        </section>
      </div>
    </>
  );
}

function CreateTicketModal({
  draft,
  assignees,
  categories,
  priorities,
  busy,
  error,
  onChange,
  onClose,
  onSubmit,
}: {
  draft: TicketDraft;
  assignees: string[];
  categories: string[];
  priorities: string[];
  busy: boolean;
  error: string;
  onChange: (next: TicketDraft) => void;
  onClose: () => void;
  onSubmit: () => void;
}) {
  const blocked = draft.startBlocked;

  useEffect(() => {
    const h = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, [onClose]);

  return (
    <>
      <div className="scrim" onClick={onClose} />
      <aside className="modal-panel" role="dialog" aria-modal="true" aria-label="Create new ticket">
        <header className="modal-head">
          <div>
            <div className="fine caps">Create</div>
            <h2>New ticket</h2>
          </div>
          <button className="modal-x" onClick={onClose} aria-label="Close" disabled={busy}>×</button>
        </header>
        <div className="modal-body">
          <div className="form-grid">
            <Field label="Subject" required>
              <input value={draft.subject} placeholder="Brief summary of the issue" onChange={(e) => onChange({ ...draft, subject: e.target.value })} />
            </Field>
            <Field label="Description" required>
              <textarea rows={3} placeholder="Provide as much detail as possible" value={draft.description} onChange={(e) => onChange({ ...draft, description: e.target.value })} />
            </Field>
            <Field label="Customer email" required>
              <input type="email" placeholder="name@company.com" value={draft.customerEmail} onChange={(e) => onChange({ ...draft, customerEmail: e.target.value })} />
            </Field>
            <Field label="Assignee">
              <select value={draft.assignee} onChange={(e) => onChange({ ...draft, assignee: e.target.value })}>
                <option value="">Unassigned</option>
                {assignees.map((assignee) => <option key={assignee} value={assignee}>{assignee}</option>)}
              </select>
            </Field>
            <Field label="Priority" required>
              <select value={draft.priority} onChange={(e) => onChange({ ...draft, priority: e.target.value })}>
                <option value="">Select priority...</option>
                {priorities.map((priority) => <option key={priority} value={priority}>{priority}</option>)}
              </select>
            </Field>
            <Field label="Category" required>
              <select value={draft.category} onChange={(e) => onChange({ ...draft, category: e.target.value })}>
                <option value="">Select category...</option>
                {categories.map((category) => <option key={category} value={category}>{category}</option>)}
              </select>
            </Field>
            <label className="check-row">
              <input
                type="checkbox"
                checked={draft.startBlocked}
                onChange={(e) => onChange({ ...draft, startBlocked: e.target.checked, reasonForDelay: e.target.checked ? draft.reasonForDelay : '' })}
              />
              <span>Start in <strong>WaitingOnCustomer</strong> state</span>
            </label>
            {blocked && (
              <Field label="Reason for delay" required>
                <textarea
                  rows={3}
                  value={draft.reasonForDelay}
                  onChange={(e) => onChange({ ...draft, reasonForDelay: e.target.value })}
                  placeholder="Explain why the ticket is blocked"
                />
              </Field>
            )}
          </div>
        </div>
        {error && <div className="form-error" role="alert">{error}</div>}
        <footer className="modal-foot">
          <button className="btn" onClick={onClose} disabled={busy}>Cancel</button>
          <button className="btn primary" onClick={onSubmit} disabled={busy}>{busy ? 'Creating…' : 'Create ticket'}</button>
        </footer>
      </aside>
    </>
  );
}

function Field({ label, required, wide, children }: { label: string; required?: boolean; wide?: boolean; children: ReactNode }) {
  return (
    <label className={wide ? 'form-field wide' : 'form-field'}>
      <span>{label}{required && <em className="req"> *</em>}</span>
      {children}
    </label>
  );
}

function Splash({ text, inline }: { text: string; inline?: boolean }) {
  return (
    <div className={inline ? 'splash inline' : 'splash'}>
      <div className="spinner" />
      <span>{text}</span>
    </div>
  );
}