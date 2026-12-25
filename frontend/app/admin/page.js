"use client";
import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  BarChart3, Building2, CalendarDays, Check, CheckCircle2, ChevronDown, Clock, Coins, DollarSign, ExternalLink,
  FileText, Flag, Gauge, Hash, Inbox, KeyRound, LogOut, MinusCircle, Save, Search, Settings, ShieldCheck, Users, X,
} from "lucide-react";
import { Badge, StatusBadge } from "../../components/ui/badge";
import { Button } from "../../components/ui/button";
import { Checkbox, Field, Select, controlClass } from "../../components/ui/field";
import { Logo } from "../../components/ui/logo";
import { Notice } from "../../components/ui/notice";
import { SettingsModal } from "../../components/settings-modal";
import { Sidebar, SidebarFooter, SidebarItem, SidebarSection, SidebarToggle, useSidebar } from "../../components/ui/sidebar";
import { StatCard } from "../../components/ui/stat-card";
import { Tabs } from "../../components/ui/tabs";
import { readable, statusInfo } from "../../lib/status";
import { requireAuth, signOut } from "../../lib/auth";
import { formatAmount } from "../../lib/amount";
import {
  getMe, getDocuments, getAuditStats, decideInvoice, getPolicies, updatePolicy, errorText, openInvoiceFile,
  getOrganization, getJoinRequests, decideJoinRequest,
} from "../../lib/api";

function statusRank(status) {
  return { needs_review: 0, processing: 1, flagged: 2, rejected: 3, approved: 4 }[status] ?? 5;
}

export default function AdminPage() {
  const router = useRouter();
  const sidebar = useSidebar();
  const [user, setUser] = useState(null);
  const [docs, setDocs] = useState([]);
  const [stats, setStats] = useState(null);
  const [policies, setPolicies] = useState([]);
  const [selectedId, setSelectedId] = useState(null);
  const [notes, setNotes] = useState("");
  const [statusFilter, setStatusFilter] = useState("needs_review");
  const [vendorFilter, setVendorFilter] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [tab, setTab] = useState("queue");
  const [profile, setProfile] = useState(null);
  const [joinCode, setJoinCode] = useState("");
  const [requests, setRequests] = useState([]);
  const [settingsOpen, setSettingsOpen] = useState(false);

  useEffect(() => {
    async function init() {
      const sessionUser = await requireAuth(router);
      if (!sessionUser) return;
      try {
        const me = await getMe();
        if (me.role !== "admin") {
          router.push(me.membership_status === "approved" ? "/dashboard" : "/standby");
          return;
        }
        setUser(sessionUser);
        setProfile(me);
        await reload();
      } catch (err) {
        setError(errorText(err, "Could not load the admin queue"));
      }
    }
    init();
  }, [router]);

  async function reload() {
    const [docsRes, statsRes, policyRes] = await Promise.all([
      getDocuments(), getAuditStats(), getPolicies(),
    ]);
    setDocs(docsRes.data || []);
    setStats(statsRes.data || null);
    setPolicies(policyRes.data || []);
    try {
      const [org, pending] = await Promise.all([getOrganization(), getJoinRequests()]);
      setJoinCode(org?.join_code || "");
      setRequests(pending || []);
    } catch (err) {
      setJoinCode("");
      setRequests([]);
    }
  }

  async function decideRequest(id, action) {
    setError("");
    try {
      await decideJoinRequest(id, action);
      await reload();
    } catch (err) {
      setError(errorText(err, "Could not update the join request"));
    }
  }

  const visible = useMemo(() => {
    return docs
      .filter((doc) => statusFilter === "all" || doc.status === statusFilter)
      .filter((doc) => {
        const vendor = doc.extracted_data?.vendor_name || "";
        return vendor.toLowerCase().includes(vendorFilter.trim().toLowerCase());
      })
      .slice()
      .sort((a, b) => {
        const rank = statusRank(a.status) - statusRank(b.status);
        if (rank !== 0) return rank;
        return (a.compliance_score ?? 100) - (b.compliance_score ?? 100);
      });
  }, [docs, statusFilter, vendorFilter]);

  const selected = docs.find((doc) => doc.id === selectedId) || visible[0] || null;

  async function decide(action) {
    if (!selected) return;
    setSaving(true);
    setError("");
    try {
      await decideInvoice(selected.id, action, notes);
      setNotes("");
      await reload();
    } catch (err) {
      setError(errorText(err, "Decision failed"));
    } finally {
      setSaving(false);
    }
  }

  async function savePolicy(policy, draft) {
    setError("");
    try {
      await updatePolicy(policy.id, draft);
      await reload();
    } catch (err) {
      setError(errorText(err, "Could not save policy"));
    }
  }

  return (
    <div className="flex h-screen overflow-hidden bg-ink">
      <Sidebar open={sidebar.open} onClose={sidebar.close} label="Invoice queue">
        <div className="px-5 pb-1 pt-5"><Logo /></div>
        <SidebarSection label="Overview" contentClassName="grid grid-cols-2 gap-2">
          <StatCard label="Pending" value={stats?.needs_review ?? 0} icon={Clock} tone="alert" />
          <StatCard label="Flagged" value={`${stats?.flagged_pct ?? 0}%`} icon={Flag} tone="alert" />
          <StatCard label="Avg score" value={`${Math.round(stats?.avg_compliance_score || 0)}%`} icon={BarChart3} />
          <StatCard label="Total" value={stats?.total ?? 0} icon={FileText} />
        </SidebarSection>
        <SidebarSection label="Invoices" className="flex min-h-0 flex-1 flex-col" contentClassName="flex min-h-0 flex-1 flex-col">
          <div className="grid gap-2 pb-3">
            <Select label="Filter by status" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
              <option value="needs_review">Needs review</option>
              <option value="processing">Processing</option>
              <option value="approved">Approved</option>
              <option value="rejected">Rejected</option>
              <option value="flagged">Flagged</option>
              <option value="all">All statuses</option>
            </Select>
            <Field label="Filter by vendor" hideLabel icon={Search} placeholder="Filter vendor" inputClassName="h-10 text-[13px]" value={vendorFilter} onChange={(e) => setVendorFilter(e.target.value)} />
          </div>
          <div className="min-h-0 flex-1 space-y-0.5 overflow-y-auto pb-3">
            {visible.map((doc) => {
              const info = statusInfo(doc.status);
              return (
                <SidebarItem
                  key={doc.id}
                  icon={info.icon}
                  iconClassName={info.tone === "alert" ? "text-alert-text" : info.tone === "accent" ? "text-accent" : undefined}
                  active={selected?.id === doc.id}
                  group="queue"
                  detail={`${doc.compliance_score == null ? "No score" : `${doc.compliance_score}%`} · ${info.label}`}
                  onClick={() => { setSelectedId(doc.id); setTab("queue"); sidebar.closeOnSmall(); }}
                >
                  {doc.extracted_data?.vendor_name || doc.original_filename}
                </SidebarItem>
              );
            })}
            {visible.length === 0 && <p className="px-3 py-2 text-[13px] text-muted">Nothing in this filter.</p>}
          </div>
        </SidebarSection>
        {joinCode && (
          <p className="flex items-center gap-2 px-5 py-3 text-xs text-muted">
            <KeyRound className="size-4 text-accent" aria-hidden /> Join code
            <span className="ml-auto select-all font-semibold tracking-wider text-content">{joinCode}</span>
          </p>
        )}
        <SidebarFooter name={profile?.full_name || "Admin"}>
          <Button variant="ghost" size="icon" onClick={() => setSettingsOpen(true)} aria-label="Settings" title="Settings"><Settings aria-hidden /></Button>
          <Button variant="ghost" size="icon" onClick={async () => { await signOut(); router.push("/login"); }} aria-label="Sign out" title="Sign out"><LogOut aria-hidden /></Button>
        </SidebarFooter>
      </Sidebar>

      <main className="flex min-w-0 flex-1 flex-col">
        <header className="flex items-center gap-3 px-4 py-3 sm:px-6">
          <SidebarToggle open={sidebar.open} onClick={sidebar.toggle} />
          <Tabs
            label="Admin sections"
            value={tab}
            onChange={setTab}
            items={[
              { id: "queue", label: "Queue", icon: Inbox },
              { id: "requests", label: "Requests", icon: Users, count: requests.length },
              { id: "policies", label: "Policies", icon: ShieldCheck },
            ]}
          />
        </header>
        <div className="min-h-0 flex-1 overflow-y-auto px-4 py-6 sm:px-6">
          <div className="mx-auto max-w-[820px]">
            {error && <Notice className="mb-4">{error}</Notice>}
            {tab === "policies" ? (
              <PolicyList policies={policies} onSave={savePolicy} />
            ) : tab === "requests" ? (
              <JoinRequestList requests={requests} onDecide={decideRequest} />
            ) : selected ? (
              <InvoiceDetail key={selected.id} invoice={selected} notes={notes} setNotes={setNotes} onDecide={decide} saving={saving} />
            ) : (
              <Empty icon={Inbox}>{profile || error ? "No invoices to show." : "Loading..."}</Empty>
            )}
          </div>
        </div>
      </main>
      <SettingsModal
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        initialName={profile?.full_name || ""}
        onNameSaved={(full_name) => setProfile((current) => current && { ...current, full_name })}
      />
    </div>
  );
}

function Empty({ icon: Icon, children }) {
  return (
    <div className="flex flex-col items-center gap-3 rounded-3xl bg-surface px-6 py-16 text-center text-muted">
      <Icon className="size-7 text-accent" aria-hidden />
      <p>{children}</p>
    </div>
  );
}

function Panel({ title, children }) {
  return (
    <section className="mt-4 rounded-2xl bg-surface p-4 sm:p-5">
      <h2 className="mb-3 text-sm font-semibold">{title}</h2>
      {children}
    </section>
  );
}

function InvoiceDetail({ invoice, notes, setNotes, onDecide, saving }) {
  const [traceOpen, setTraceOpen] = useState(false);
  const [opening, setOpening] = useState(false);
  const [openError, setOpenError] = useState("");
  const data = invoice.extracted_data || {};
  const audit = invoice.audit_result || {};
  const busy = invoice.status === "processing" || saving;
  const summary = (audit.reasoning || "").split(" | ").filter((part) => part && part !== data.currency_note);

  async function viewFile() {
    if (!invoice.id || opening) return;
    setOpening(true);
    setOpenError("");
    try {
      await openInvoiceFile(invoice.id);
    } catch (err) {
      setOpenError(err.message || errorText(err, "Could not open the invoice"));
    } finally {
      setOpening(false);
    }
  }

  return (
    <article>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0 flex-1">
          <h1 className="break-words text-2xl font-bold leading-tight tracking-tight">{data.vendor_name || invoice.original_filename}</h1>
          <div className="mt-2.5 flex flex-wrap items-center gap-2">
            <StatusBadge status={invoice.status} />
            <Badge>AI recommends {invoice.ai_recommendation || "review"}</Badge>
            {invoice.admin_overrode_ai && <Badge>Admin overrode AI</Badge>}
          </div>
        </div>
        <div className="flex items-center gap-4">
          <div className="text-right">
            <p className="text-[28px] font-bold leading-none tracking-tight tabular-nums">{invoice.compliance_score == null ? "—" : `${invoice.compliance_score}%`}</p>
            <p className="mt-1 text-[11px] text-muted">Score</p>
          </div>
          {invoice.id && (
            <Button variant="outline" onClick={viewFile} loading={opening}>
              {!opening && <ExternalLink aria-hidden />}
              {opening ? "Opening file..." : "View file"}
            </Button>
          )}
        </div>
      </div>
      {openError && <Notice className="mt-3">{openError}</Notice>}

      <dl className="mt-5 grid grid-cols-2 gap-2 lg:grid-cols-3">
        {[
          ["Invoice", data.invoice_number, Hash],
          ["Date", data.date, CalendarDays],
          ["Amount", formatAmount(data), Coins],
          ["USD", invoice.amount_usd, DollarSign],
          ["Confidence", invoice.extraction_confidence, Gauge],
          ["File", invoice.original_filename, FileText],
        ].map(([label, value, Icon]) => (
          <div key={label} className="min-w-0 rounded-2xl bg-surface p-3.5">
            <dt className="flex items-center gap-2 text-xs text-muted"><Icon className="size-4 text-accent" aria-hidden /> {label}</dt>
            <dd className="mt-1.5 break-words font-semibold">{value ?? "—"}</dd>
          </div>
        ))}
      </dl>

      {(data.currency_note || (audit.violations || []).length > 0) && (
        <div className="mt-4 grid gap-2">
          {data.currency_note && <Notice>{data.currency_note}</Notice>}
          {(audit.violations || []).map((item, index) => (
            <Notice key={index}>
              {item.severity && <span className="mr-1.5 font-semibold text-alert-text">{readable(item.severity)}</span>}
              {item.message}
            </Notice>
          ))}
        </div>
      )}

      {summary.length > 0 && (
        <Panel title="Summary">
          <ul className="grid gap-1.5 text-[13px] text-muted">
            {summary.map((part, index) => (
              <li key={index} className="flex gap-2.5"><span className="mt-2 size-1 shrink-0 rounded-full bg-accent" aria-hidden /><span className="min-w-0 break-words">{part}</span></li>
            ))}
          </ul>
        </Panel>
      )}
      <ReportBlock title="Layer 1 validation" items={audit.validation} />
      <InvestigationBlock investigation={audit.investigation} />
      {(audit.data_gaps || []).length > 0 && (
        <Panel title="Data gaps">
          <ul className="grid gap-1.5 text-[13px] text-muted">
            {audit.data_gaps.map((gap, index) => (
              <li key={index} className="flex gap-2.5"><MinusCircle className="mt-0.5 size-4 shrink-0" aria-hidden /><span className="min-w-0 break-words">{gap}</span></li>
            ))}
          </ul>
        </Panel>
      )}
      {audit.confidence && (
        <p className="mt-4 text-[13px] text-muted">
          Extraction confidence {audit.confidence.extraction ?? "—"} · data available {audit.confidence.data_available ? "yes" : "no"}
        </p>
      )}

      <Button variant="ghost" size="sm" onClick={() => setTraceOpen(!traceOpen)} aria-expanded={traceOpen} className="-ml-3 mt-3">
        <ChevronDown className={traceOpen ? "rotate-180" : undefined} aria-hidden />
        {traceOpen ? "Hide agent trace" : "Show agent trace"}
      </Button>
      {traceOpen && (
        <pre className="mt-2 overflow-x-auto rounded-2xl bg-surface p-4 text-xs text-muted">
          {JSON.stringify(invoice.agent_trace || [], null, 2)}
        </pre>
      )}

      <Panel title="Your decision">
        <textarea
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          aria-label="Note for the audit log"
          placeholder="Note for the audit log"
          className={`${controlClass} block min-h-[88px] resize-y px-3.5 py-3 text-sm`}
        />
        <div className="mt-3 flex flex-wrap gap-2">
          <Button disabled={busy} onClick={() => onDecide("approved")}><Check aria-hidden /> Approve</Button>
          <Button variant="danger" disabled={busy} onClick={() => onDecide("rejected")}><X aria-hidden /> Reject</Button>
          <Button variant="warn" disabled={busy} onClick={() => onDecide("flagged")}><Flag aria-hidden /> Flag</Button>
        </div>
      </Panel>
    </article>
  );
}

const CHECK_STATUS = {
  pass: { label: "Pass", tone: "accent", icon: CheckCircle2 },
  flag: { label: "Flag", tone: "alert", icon: Flag },
  insufficient_data: { label: "Not enough data", tone: "neutral", icon: MinusCircle },
};

function ReportBlock({ title, items }) {
  if (!items || items.length === 0) return null;
  return (
    <Panel title={title}>
      <ul className="grid gap-2">
        {items.map((item, index) => {
          const { label, tone, icon: Icon } = CHECK_STATUS[item.status] || { label: readable(item.status), tone: "neutral", icon: MinusCircle };
          return (
            <li key={index} className="flex items-start justify-between gap-4 rounded-xl bg-ink p-3">
              <div className="min-w-0">
                <p className="text-[13px] font-semibold">{readable(item.check)}</p>
                <p className="mt-0.5 break-words text-[13px] text-muted">{item.reason}</p>
                {(item.record_ids || []).length > 0 && <p className="mt-0.5 break-all text-xs text-muted">Records: {item.record_ids.join(", ")}</p>}
                {item.score != null && <p className="mt-0.5 text-xs text-muted">Score: {item.score}</p>}
              </div>
              <Badge tone={tone} className="shrink-0"><Icon className="size-3.5" aria-hidden /> {label}</Badge>
            </li>
          );
        })}
      </ul>
    </Panel>
  );
}

function InvestigationBlock({ investigation }) {
  if (!investigation) return null;
  const called = investigation.tools_called || [];
  const skipped = investigation.tools_skipped || [];
  const names = (tools) => tools.map((item) => readable(item.name || item)).join(", ");
  return (
    <Panel title="Layer 2 investigation">
      <p className="text-[13px] text-muted">
        <span className="font-semibold text-content">{readable(investigation.status || "skipped")}</span> · {investigation.stop_reason || "No investigation ran"}
      </p>
      {(investigation.findings || []).map((finding, index) => (
        <div key={index} className="mt-3 rounded-xl bg-ink p-3 text-[13px]">
          {finding.concern && <p className="font-semibold">{finding.concern}</p>}
          <p className="mt-0.5 break-words text-muted">{finding.summary}</p>
        </div>
      ))}
      {called.length > 0 && <p className="mt-3 text-xs text-muted">Tools called: {names(called)}</p>}
      {skipped.length > 0 && <p className="mt-1 text-xs text-muted">Tools skipped: {names(skipped)}</p>}
    </Panel>
  );
}

function JoinRequestList({ requests, onDecide }) {
  if (!requests.length) return <Empty icon={Users}>No employees are waiting to join.</Empty>;
  return (
    <ul className="grid gap-3">
      {requests.map((request) => (
        <li key={request.id} className="flex flex-wrap items-center gap-3 rounded-2xl bg-surface p-4">
          <span className="grid size-10 shrink-0 place-items-center rounded-full bg-accent/15 font-bold text-accent" aria-hidden>
            {(request.full_name || "E")[0].toUpperCase()}
          </span>
          <p className="min-w-0 flex-1 break-words font-semibold">{request.full_name}</p>
          <div className="flex gap-2">
            <Button size="sm" onClick={() => onDecide(request.id, "approve")}><Check aria-hidden /> Approve</Button>
            <Button size="sm" variant="danger" onClick={() => onDecide(request.id, "reject")}><X aria-hidden /> Reject</Button>
          </div>
        </li>
      ))}
    </ul>
  );
}

function PolicyList({ policies, onSave }) {
  if (!policies.length) return <Empty icon={ShieldCheck}>No policies yet.</Empty>;
  return (
    <div className="grid gap-4">
      {policies.map((policy) => (
        <PolicyRow key={policy.id} policy={policy} onSave={onSave} />
      ))}
    </div>
  );
}

function PolicyRow({ policy, onSave }) {
  const [maxAmount, setMaxAmount] = useState(policy.max_amount ?? "");
  const [currency, setCurrency] = useState(policy.currency || "USD");
  const [windowDays, setWindowDays] = useState(policy.date_window_days ?? "");
  const [receipt, setReceipt] = useState(!!policy.receipt_required);
  const [blocked, setBlocked] = useState((policy.blocked_vendors || []).join(", "));
  const [enabled, setEnabled] = useState(policy.enabled !== false);

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        onSave(policy, {
          max_amount: maxAmount === "" ? null : Number(maxAmount),
          currency,
          date_window_days: windowDays === "" ? null : Number(windowDays),
          receipt_required: receipt,
          blocked_vendors: blocked.split(",").map((item) => item.trim()).filter(Boolean),
          enabled,
        });
      }}
      className="rounded-2xl bg-surface p-4 sm:p-5"
    >
      <div className="flex items-center justify-between gap-3">
        <h2 className="flex items-center gap-2.5 font-semibold">
          <ShieldCheck className="size-[18px] text-accent" aria-hidden />
          {readable(policy.category)} <span className="text-xs font-normal text-muted">Policy #{policy.id}</span>
        </h2>
        <Badge tone={enabled ? "accent" : "neutral"}>{enabled ? "On" : "Off"}</Badge>
      </div>
      <div className="mt-4 grid gap-3 sm:grid-cols-3">
        <Field label="Max amount" inputMode="decimal" placeholder="No limit" value={maxAmount} onChange={(e) => setMaxAmount(e.target.value)} />
        <Field label="Currency" placeholder="e.g. USD" value={currency} onChange={(e) => setCurrency(e.target.value)} />
        <Field label="Date window (days)" inputMode="numeric" placeholder="No limit" value={windowDays} onChange={(e) => setWindowDays(e.target.value)} />
      </div>
      <Field className="mt-3" label="Blocked vendors, comma separated" icon={Building2} placeholder="None" value={blocked} onChange={(e) => setBlocked(e.target.value)} />
      <div className="mt-4 flex flex-wrap items-center gap-x-6 gap-y-3">
        <Checkbox label="Receipt required" checked={receipt} onChange={(e) => setReceipt(e.target.checked)} />
        <Checkbox label="Enabled" checked={enabled} onChange={(e) => setEnabled(e.target.checked)} />
        <Button type="submit" size="sm" className="sm:ml-auto"><Save aria-hidden /> Save policy</Button>
      </div>
    </form>
  );
}
