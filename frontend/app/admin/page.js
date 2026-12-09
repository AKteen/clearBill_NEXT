"use client";
import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import Image from "next/image";
import Icon from "../../components/Icon";
import { requireAuth, signOut } from "../../lib/auth";
import {
  getMe, getDocuments, getAuditStats, decideInvoice, getPolicies, updatePolicy, errorText,
} from "../../lib/api";

const C = {
  bg: "#ffffff", bg2: "#f7f7f8", bg3: "#f0f0f2", border: "#e4e4e7",
  accent: "#6c63ff", accentLight: "#ede9ff", success: "#16a34a", successLight: "#dcfce7",
  danger: "#dc2626", dangerLight: "#fee2e2", warning: "#d97706", warningLight: "#fef3c7",
  text: "#09090b", text2: "#71717a", text3: "#a1a1aa",
};

function statusRank(status) {
  return { needs_review: 0, processing: 1, flagged: 2, rejected: 3, approved: 4 }[status] ?? 5;
}

export default function AdminPage() {
  const router = useRouter();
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

  useEffect(() => {
    async function init() {
      const sessionUser = await requireAuth(router);
      if (!sessionUser) return;
      try {
        const me = await getMe();
        if (me.role !== "admin") {
          router.push("/dashboard");
          return;
        }
        setUser(sessionUser);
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
    <div style={{ display: "flex", height: "100vh", background: C.bg, color: C.text, fontFamily: '"Google Sans Flex", "Google Sans", sans-serif' }}>
      <aside style={{ width: "280px", borderRight: `1px solid ${C.border}`, background: C.bg2, display: "flex", flexDirection: "column" }}>
        <div style={{ padding: "18px 16px" }}>
          <Image src="/logofont.png" alt="ClearBill" width={158} height={33} priority style={{ width: 158, height: 33 }} />
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "8px", padding: "0 12px 12px" }}>
          {[
            ["Pending", stats?.needs_review ?? 0, "#fb923c", "#c2410c", "schedule"],
            ["Flagged", `${stats?.flagged_pct ?? 0}%`, "#f87171", "#b91c1c", "flag"],
            ["Avg", `${Math.round(stats?.avg_compliance_score || 0)}%`, "#a78bfa", "#6d28d9", "bar_chart"],
            ["Total", stats?.total ?? 0, "#334155", "#1e293b", "description"],
          ].map(([label, value, from, to, icon]) => (
            <div key={label} style={{ borderRadius: "14px", padding: "10px", color: "#fff", background: `linear-gradient(180deg, ${from} 0%, ${to} 100%)` }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <p style={{ fontSize: "11px", opacity: 0.9 }}>{label}</p>
                <Icon name={icon} size={16} color="rgba(255,255,255,0.9)" />
              </div>
              <p style={{ fontSize: "18px", fontWeight: 700 }}>{value}</p>
            </div>
          ))}
        </div>
        <div style={{ padding: "0 12px 12px", display: "flex", flexDirection: "column", gap: "8px" }}>
          <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} style={inputStyle}>
            <option value="needs_review">Needs review</option>
            <option value="processing">Processing</option>
            <option value="approved">Approved</option>
            <option value="rejected">Rejected</option>
            <option value="flagged">Flagged</option>
            <option value="all">All statuses</option>
          </select>
          <input value={vendorFilter} onChange={(e) => setVendorFilter(e.target.value)} placeholder="Filter vendor" style={inputStyle} />
        </div>
        <div style={{ flex: 1, overflowY: "auto", padding: "0 8px 12px" }}>
          {visible.map((doc) => (
            <button key={doc.id} onClick={() => setSelectedId(doc.id)} style={{
              width: "100%", textAlign: "left", border: "none", cursor: "pointer",
              background: selected?.id === doc.id ? C.accentLight : "transparent",
              borderRadius: "8px", padding: "10px 8px", marginBottom: "4px",
              display: "flex", alignItems: "center", gap: "8px",
            }}>
              <Icon name="description" size={18} color={C.accent} />
              <span>
                <p style={{ fontSize: "12px", fontWeight: 600 }}>{doc.extracted_data?.vendor_name || doc.original_filename}</p>
                <p style={{ fontSize: "11px", color: C.text3 }}>{doc.compliance_score ?? "—"}% · {doc.status}</p>
              </span>
            </button>
          ))}
          {visible.length === 0 && <p style={{ fontSize: "12px", color: C.text3, padding: "12px" }}>Nothing in this filter.</p>}
        </div>
        <button onClick={async () => { await signOut(); router.push("/login"); }} style={{ margin: "12px", padding: "8px", borderRadius: "8px", border: `1px solid ${C.border}`, background: C.bg, cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center", gap: "8px" }}>
          <Icon name="logout" size={18} color={C.text2} />
          Sign out {user?.email ? `(${user.email})` : ""}
        </button>
      </aside>

      <main style={{ flex: 1, overflowY: "auto", padding: "24px" }}>
        <div style={{ display: "flex", gap: "8px", marginBottom: "16px" }}>
          {["queue", "policies"].map((name) => (
            <button key={name} onClick={() => setTab(name)} style={{
              padding: "8px 14px", borderRadius: "8px", border: `1px solid ${C.border}`, cursor: "pointer",
              background: tab === name ? C.accent : C.bg, color: tab === name ? "white" : C.text, fontWeight: 600,
              display: "flex", alignItems: "center", gap: "6px",
            }}>
              <Icon name={name === "queue" ? "inbox" : "policy"} size={18} color={tab === name ? "#fff" : C.text} />
              {name === "queue" ? "Queue" : "Policies"}
            </button>
          ))}
        </div>
        {error && <p style={{ background: C.dangerLight, color: C.danger, padding: "10px 12px", borderRadius: "8px", marginBottom: "12px" }}>{error}</p>}
        {tab === "policies" ? (
          <PolicyList policies={policies} onSave={savePolicy} />
        ) : selected ? (
          <InvoiceDetail invoice={selected} notes={notes} setNotes={setNotes} onDecide={decide} saving={saving} />
        ) : (
          <p style={{ color: C.text2 }}>No invoices yet.</p>
        )}
      </main>
    </div>
  );
}

function InvoiceDetail({ invoice, notes, setNotes, onDecide, saving }) {
  const [traceOpen, setTraceOpen] = useState(false);
  const data = invoice.extracted_data || {};
  const audit = invoice.audit_result || {};
  const busy = invoice.status === "processing" || saving;
  return (
    <div style={{ maxWidth: "760px" }}>
      <h1 style={{ fontSize: "20px", marginBottom: "4px" }}>{data.vendor_name || invoice.original_filename}</h1>
      <p style={{ color: C.text2, marginBottom: "16px" }}>
        {invoice.status} · score {invoice.compliance_score ?? "—"} · AI recommends {invoice.ai_recommendation || "review"}
        {invoice.admin_overrode_ai ? " · admin overrode AI" : ""}
      </p>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "8px", marginBottom: "16px" }}>
        {[
          ["Invoice", data.invoice_number],
          ["Date", data.date],
          ["Amount", data.amount_total != null ? `${data.currency || ""} ${data.amount_total}` : null],
          ["USD", invoice.amount_usd],
          ["Confidence", invoice.extraction_confidence],
          ["File", invoice.original_filename],
        ].map(([label, value]) => (
          <div key={label} style={{ background: C.bg2, borderRadius: "8px", padding: "10px" }}>
            <p style={{ fontSize: "11px", color: C.text3 }}>{label}</p>
            <p style={{ fontWeight: 600 }}>{value ?? "—"}</p>
          </div>
        ))}
      </div>
      {(audit.violations || []).map((item, index) => (
        <p key={index} style={{ background: item.severity === "high" ? C.dangerLight : C.warningLight, padding: "8px 10px", borderRadius: "8px", marginBottom: "6px", fontSize: "13px" }}>
          {item.message}
        </p>
      ))}
      {audit.reasoning && <p style={{ fontSize: "13px", color: C.text2, margin: "12px 0" }}>{audit.reasoning}</p>}
      {invoice.cloudinary_url && (
        <a href={invoice.cloudinary_url} target="_blank" rel="noopener noreferrer" style={{ color: C.accent, fontWeight: 600, fontSize: "13px" }}>
          View file
        </a>
      )}
      <div style={{ marginTop: "16px" }}>
        <button onClick={() => setTraceOpen(!traceOpen)} style={ghostButton}>
          {traceOpen ? "Hide agent trace" : "Show agent trace"}
        </button>
        {traceOpen && (
          <pre style={{ marginTop: "8px", background: C.bg2, padding: "12px", borderRadius: "8px", fontSize: "12px", overflowX: "auto" }}>
            {JSON.stringify(invoice.agent_trace || [], null, 2)}
          </pre>
        )}
      </div>
      <textarea value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Note for the audit log" style={{ ...inputStyle, width: "100%", minHeight: "80px", marginTop: "16px" }} />
      <div style={{ display: "flex", gap: "8px", marginTop: "12px" }}>
        <button disabled={busy} onClick={() => onDecide("approved")} style={actionButton(C.success)}><Icon name="check" size={18} color="#fff" /> Approve</button>
        <button disabled={busy} onClick={() => onDecide("rejected")} style={actionButton(C.danger)}><Icon name="close" size={18} color="#fff" /> Reject</button>
        <button disabled={busy} onClick={() => onDecide("flagged")} style={actionButton(C.warning)}><Icon name="flag" size={18} color="#fff" /> Flag</button>
      </div>
    </div>
  );
}

function PolicyList({ policies, onSave }) {
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "12px", maxWidth: "760px" }}>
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
    <form onSubmit={(e) => {
      e.preventDefault();
      onSave(policy, {
        max_amount: maxAmount === "" ? null : Number(maxAmount),
        currency,
        date_window_days: windowDays === "" ? null : Number(windowDays),
        receipt_required: receipt,
        blocked_vendors: blocked.split(",").map((item) => item.trim()).filter(Boolean),
        enabled,
      });
    }} style={{ border: `1px solid ${C.border}`, borderRadius: "12px", padding: "14px", display: "grid", gap: "8px" }}>
      <strong>Policy #{policy.id}: {policy.category}</strong>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: "8px" }}>
        <input value={maxAmount} onChange={(e) => setMaxAmount(e.target.value)} placeholder="Max amount" style={inputStyle} />
        <input value={currency} onChange={(e) => setCurrency(e.target.value)} placeholder="Currency" style={inputStyle} />
        <input value={windowDays} onChange={(e) => setWindowDays(e.target.value)} placeholder="Date window days" style={inputStyle} />
      </div>
      <input value={blocked} onChange={(e) => setBlocked(e.target.value)} placeholder="Blocked vendors, comma separated" style={inputStyle} />
      <label style={{ fontSize: "13px" }}><input type="checkbox" checked={receipt} onChange={(e) => setReceipt(e.target.checked)} /> Receipt required</label>
      <label style={{ fontSize: "13px" }}><input type="checkbox" checked={enabled} onChange={(e) => setEnabled(e.target.checked)} /> Enabled</label>
      <button type="submit" style={actionButton(C.accent)}><Icon name="save" size={18} color="#fff" /> Save policy</button>
    </form>
  );
}

const inputStyle = {
  padding: "8px 10px", borderRadius: "8px", border: `1px solid ${C.border}`, background: C.bg, color: C.text, fontSize: "13px",
};

function actionButton(color) {
  return { padding: "8px 14px", borderRadius: "8px", border: "none", background: color, color: "white", fontWeight: 600, cursor: "pointer", display: "inline-flex", alignItems: "center", gap: "6px" };
}

const ghostButton = {
  padding: "6px 10px", borderRadius: "8px", border: `1px solid ${C.border}`, background: C.bg, cursor: "pointer", fontSize: "12px",
};
