"use client";
import { useState, useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { requireAuth, signOut } from "../../lib/auth";
import { uploadInvoice, getDocuments, getAuditStats, pollDocument, getMe, errorText } from "../../lib/api";
import Image from "next/image";
import Icon from "../../components/Icon";

const C = {
  bg: "#ffffff",
  bg2: "#f4f5fb",
  bg3: "#eef0f6",
  border: "#e7e9f2",
  accent: "#6c63ff",
  accentLight: "#ece9ff",
  success: "#16a34a",
  successLight: "#dcfce7",
  danger: "#dc2626",
  dangerLight: "#fee2e2",
  warning: "#d97706",
  warningLight: "#fef3c7",
  text: "#1c2434",
  text2: "#71768a",
  text3: "#9aa0b4",
};

function statusLabel(status) {
  return {
    processing: "Processing",
    needs_review: "Needs review",
    approved: "Approved",
    rejected: "Rejected",
    flagged: "Flagged",
  }[status] || "Pending";
}

function statusColor(status) {
  if (status === "approved") return { fg: C.success, bg: C.successLight };
  if (status === "rejected" || status === "flagged") return { fg: C.danger, bg: C.dangerLight };
  return { fg: C.warning, bg: C.warningLight };
}

export default function Dashboard() {
  const router = useRouter();
  const [user, setUser] = useState(null);
  const [docs, setDocs] = useState([]);
  const [stats, setStats] = useState(null);
  const [messages, setMessages] = useState([{
    id: 1, role: "ai", type: "greeting",
    content: "Upload an invoice. I will extract it and score it. An admin makes the final decision."
  }]);
  const [dragging, setDragging] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [auditing, setAuditing] = useState(false);
  const [progress, setProgress] = useState(0);
  const [selectedDoc, setSelectedDoc] = useState(null);
  const fileInputRef = useRef();
  const chatEndRef = useRef();

  useEffect(() => {
    async function init() {
      const u = await requireAuth(router);
      if (!u) return;
      try {
        const me = await getMe();
        if (me.role === "admin") {
          router.push("/admin");
          return;
        }
      } catch (e) {
        console.error(e);
      }
      setUser(u);
      await loadData();
    }
    init();
  }, [router]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  async function loadData() {
    try {
      const [docsRes, statsRes] = await Promise.all([getDocuments(), getAuditStats()]);
      setDocs(docsRes.data || []);
      setStats(statsRes.data || null);
    } catch (e) { console.error(e); }
  }

  function resultFromDoc(doc) {
    return {
      document_id: doc.id,
      status: doc.status,
      ai_recommendation: doc.ai_recommendation,
      compliance_score: doc.compliance_score,
      extracted_data: doc.extracted_data,
      audit_result: doc.audit_result,
      cloudinary_url: doc.cloudinary_url,
    };
  }

  async function handleFile(file) {
    if (!file || uploading) return;
    setUploading(true);
    setAuditing(false);
    setProgress(0);
    setMessages(prev => [...prev,
      { id: Date.now(), role: "user", type: "upload", filename: file.name },
      { id: Date.now() + 1, role: "ai", type: "loading" }
    ]);
    try {
      const res = await uploadInvoice(file, setProgress);
      setAuditing(true);
      const doc = await pollDocument(res.invoice_id);
      setMessages(prev => [
        ...prev.filter(m => m.type !== "loading"),
        { id: Date.now() + 2, role: "ai", type: "result", result: resultFromDoc(doc) }
      ]);
      await loadData();
    } catch (err) {
      setMessages(prev => [
        ...prev.filter(m => m.type !== "loading"),
        { id: Date.now() + 2, role: "ai", type: "error", content: errorText(err, "Failed to process invoice.") }
      ]);
    } finally {
      setUploading(false);
      setAuditing(false);
      try { await loadData(); } catch (e) { console.error(e); }
    }
  }

  function handleSidebarClick(doc) {
    setSelectedDoc(doc);
    setMessages(prev => {
      const exists = prev.find(m => m.result?.document_id === doc.id);
      if (exists) return prev;
      return [...prev, { id: Date.now(), role: "ai", type: "result", result: resultFromDoc(doc) }];
    });
  }

  const busyLabel = auditing ? "Auditing invoice..." : `Uploading... ${progress}%`;
  const showEmpty = messages.every((msg) => msg.type === "greeting");
  const kpis = [
    ["Total", stats?.total ?? 0, "#334155", "#1e293b", "description"],
    ["Pending", stats?.needs_review ?? 0, "#fb923c", "#c2410c", "schedule"],
    ["Approved", stats?.approved ?? 0, "#4ade80", "#15803d", "check_circle"],
    ["Avg", `${Math.round(stats?.avg_compliance_score || 0)}%`, "#a78bfa", "#6d28d9", "bar_chart"],
  ];

  function openPicker() {
    if (!uploading) fileInputRef.current?.click();
  }

  return (
    <div style={{ display: "flex", height: "100vh", overflow: "hidden", background: "#f6f7fb", fontFamily: '"Google Sans Flex", "Google Sans", sans-serif' }}>
      <aside style={{ width: "248px", minWidth: "248px", height: "100vh", background: "#f3f4fa", display: "flex", flexDirection: "column", padding: "18px 14px" }}>
        <div style={{ padding: "4px 8px 18px" }}>
          <Image src="/logofont.png" alt="ClearBill" width={158} height={33} priority style={{ width: 158, height: 33 }} />
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: "8px", background: C.accentLight, color: C.accent, borderRadius: "12px", padding: "10px 12px", fontWeight: 600, fontSize: "14px" }}>
          <Icon name="grid_view" size={18} color={C.accent} />
          My Invoices
        </div>

        <p style={{ fontSize: "12px", color: C.text3, margin: "22px 8px 10px" }}>Overview</p>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "10px" }}>
          {kpis.map(([label, value, from, to, icon]) => (
            <div key={label} style={{
              borderRadius: "14px",
              padding: "12px",
              color: "#ffffff",
              background: `linear-gradient(180deg, ${from} 0%, ${to} 100%)`,
              minHeight: "78px",
              display: "flex",
              flexDirection: "column",
              justifyContent: "space-between",
            }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <span style={{ fontSize: "12px", opacity: 0.9 }}>{label}</span>
                <Icon name={icon} size={16} color="rgba(255,255,255,0.9)" />
              </div>
              <p style={{ fontSize: "22px", fontWeight: 700, letterSpacing: "-0.03em" }}>{value}</p>
            </div>
          ))}
        </div>

        <p style={{ fontSize: "12px", color: C.text3, margin: "22px 8px 10px" }}>Recent</p>
        <div style={{ flex: 1, overflowY: "auto" }}>
          {docs.length === 0 ? (
            <div style={{ display: "flex", alignItems: "center", gap: "8px", color: C.text3, fontSize: "13px", padding: "4px 8px" }}>
              <Icon name="schedule" size={16} color={C.text3} />
              No invoices yet
            </div>
          ) : docs.map(doc => (
            <button key={doc.id} onClick={() => handleSidebarClick(doc)} style={{
              width: "100%", display: "flex", alignItems: "center", gap: "8px",
              padding: "8px", borderRadius: "10px", border: "none", cursor: "pointer",
              background: selectedDoc?.id === doc.id ? "#ffffff" : "transparent",
              textAlign: "left", marginBottom: "2px", color: C.text,
            }}>
              <Icon name="description" size={16} color={C.accent} />
              <span style={{ flex: 1, minWidth: 0 }}>
                <span style={{ display: "block", fontSize: "12px", fontWeight: 600, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{doc.original_filename}</span>
                <span style={{ display: "block", fontSize: "11px", color: C.text3 }}>{statusLabel(doc.status)}</span>
              </span>
            </button>
          ))}
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: "10px", paddingTop: "12px" }}>
          <div style={{ width: "32px", height: "32px", borderRadius: "50%", background: C.accentLight, color: C.accent, display: "flex", alignItems: "center", justifyContent: "center", fontWeight: 700, fontSize: "13px" }}>
            {user?.email?.[0]?.toUpperCase() || "U"}
          </div>
          <p style={{ flex: 1, fontSize: "12px", color: C.text2, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{user?.email || "User"}</p>
          <button onClick={async () => { await signOut(); router.push("/login"); }} title="Sign out" style={{ border: "none", background: "transparent", cursor: "pointer", display: "flex" }}>
            <Icon name="logout" size={18} color={C.text3} />
          </button>
        </div>
      </aside>

      <main style={{ flex: 1, display: "flex", flexDirection: "column", minWidth: 0, padding: "18px 22px 16px" }}>
        <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", marginBottom: "18px" }}>
          <div style={{ display: "flex", alignItems: "center", gap: "12px", background: "#ffffff", borderRadius: "16px", padding: "12px 16px" }}>
            <div style={{ width: "36px", height: "36px", borderRadius: "12px", background: C.accentLight, display: "flex", alignItems: "center", justifyContent: "center" }}>
              <Icon name="work" size={20} color={C.accent} />
            </div>
            <div>
              <h1 style={{ fontSize: "16px", fontWeight: 700, color: C.text }}>Employee Invoices</h1>
              <p style={{ fontSize: "12px", color: C.text3 }}>Your uploads stay here until an admin decides</p>
            </div>
          </div>
          <button onClick={openPicker} style={{ display: "flex", alignItems: "center", gap: "8px", background: C.accent, color: "#fff", border: "none", borderRadius: "999px", padding: "12px 18px", fontWeight: 600, cursor: "pointer" }}>
            <Icon name="cloud_upload" size={18} color="#fff" />
            Upload Invoice
          </button>
        </div>

        <div style={{ flex: 1, overflowY: "auto", display: "flex", flexDirection: "column", gap: "16px" }}>
          {messages.map(msg => <ChatMessage key={msg.id} msg={msg} />)}
          {showEmpty && (
            <button onClick={openPicker} style={{ border: "none", background: "transparent", cursor: "pointer", margin: "auto", textAlign: "center", color: C.text }}>
              <div style={{ position: "relative", width: "88px", height: "88px", margin: "0 auto 16px", borderRadius: "28px", background: C.accentLight, display: "flex", alignItems: "center", justifyContent: "center" }}>
                <Icon name="description" size={40} color={C.accent} />
                <span style={{ position: "absolute", right: "-6px", bottom: "-6px", width: "32px", height: "32px", borderRadius: "50%", background: C.accent, display: "flex", alignItems: "center", justifyContent: "center" }}>
                  <Icon name="arrow_upward" size={18} color="#fff" />
                </span>
              </div>
              <p style={{ fontSize: "20px", fontWeight: 700 }}>Upload an invoice to get started</p>
              <p style={{ fontSize: "14px", color: C.text3, marginTop: "6px" }}>Drag and drop or click to upload (PDF, PNG, JPG)</p>
            </button>
          )}
          {uploading && <p style={{ fontSize: "12px", color: C.text3 }}>{busyLabel}</p>}
          <div ref={chatEndRef} />
        </div>

        <input ref={fileInputRef} type="file" accept=".pdf,.png,.jpg,.jpeg" style={{ display: "none" }}
          onChange={(e) => { if (e.target.files[0]) handleFile(e.target.files[0]); e.target.value = ""; }} />
        <div
          onClick={openPicker}
          onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => { e.preventDefault(); setDragging(false); const f = e.dataTransfer.files[0]; if (f) handleFile(f); }}
          style={{
            marginTop: "12px",
            display: "flex",
            alignItems: "center",
            gap: "10px",
            background: dragging ? C.accentLight : "#ffffff",
            borderRadius: "999px",
            padding: "10px 10px 10px 16px",
            cursor: uploading ? "not-allowed" : "pointer",
          }}
        >
          <Icon name="attach_file" size={18} color={C.text3} />
          <span style={{ flex: 1, fontSize: "13px", color: C.text3 }}>{uploading ? busyLabel : "Drop an invoice here or click to browse  ·  PDF, PNG, JPG"}</span>
          <span style={{ width: "36px", height: "36px", borderRadius: "50%", background: C.accent, display: "flex", alignItems: "center", justifyContent: "center" }}>
            <Icon name="arrow_forward" size={18} color="#fff" />
          </span>
        </div>
      </main>
    </div>
  );
}

function ChatMessage({ msg }) {
  if (msg.type === "loading") {
    return (
      <div style={{ display: "flex", gap: "12px" }}>
        <AIAvatar />
        <div style={{ padding: "12px 16px", borderRadius: "16px", background: "#ffffff", color: C.text2, fontSize: "14px" }}>Auditing invoice...</div>
      </div>
    );
  }
  if (msg.type === "upload") {
    return (
      <div style={{ display: "flex", justifyContent: "flex-end" }}>
        <div style={{ padding: "10px 16px", borderRadius: "16px", background: C.accent, color: "#fff", fontSize: "14px" }}>{msg.filename}</div>
      </div>
    );
  }
  if (msg.type === "error") {
    return (
      <div style={{ display: "flex", gap: "12px" }}>
        <AIAvatar />
        <div style={{ padding: "12px 16px", borderRadius: "16px", background: C.dangerLight, color: C.danger, fontSize: "14px" }}>{msg.content}</div>
      </div>
    );
  }
  if (msg.type === "result") {
    return (
      <div style={{ display: "flex", gap: "12px", alignItems: "flex-start" }}>
        <AIAvatar />
        <AuditCard result={msg.result} />
      </div>
    );
  }
  return (
    <div style={{ display: "flex", gap: "12px", alignItems: "flex-start" }}>
      <AIAvatar />
      <div style={{ padding: "14px 16px", borderRadius: "16px", background: "#ffffff", maxWidth: "520px", color: C.text2, fontSize: "14px", lineHeight: 1.5 }}>{msg.content}</div>
    </div>
  );
}

function AIAvatar() {
  return (
    <div style={{ width: "32px", height: "32px", borderRadius: "50%", background: C.accent, color: "#fff", display: "flex", alignItems: "center", justifyContent: "center", fontSize: "12px", fontWeight: 700, flexShrink: 0 }}>
      AI
    </div>
  );
}

function AuditCard({ result }) {
  const { compliance_score, extracted_data, audit_result, cloudinary_url, status, ai_recommendation } = result;
  const [expanded, setExpanded] = useState(false);
  const tone = statusColor(status);
  const score = Number(compliance_score || 0);

  return (
    <div style={{ background: "#ffffff", borderRadius: "16px", padding: "16px", maxWidth: "520px", width: "100%" }}>
      <div style={{ display: "flex", justifyContent: "space-between", marginBottom: "8px" }}>
        <span style={{ fontWeight: 700, color: C.text }}>{statusLabel(status)}</span>
        <span style={{ fontSize: "12px", fontWeight: 700, padding: "3px 10px", borderRadius: "999px", background: tone.bg, color: tone.fg }}>{score}%</span>
      </div>
      <p style={{ fontSize: "13px", color: C.text2, marginBottom: "12px" }}>AI recommends {ai_recommendation || "review"}. An admin still has to decide.</p>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "8px", marginBottom: "12px" }}>
        {[
          ["Invoice No", extracted_data?.invoice_number],
          ["Vendor", extracted_data?.vendor_name],
          ["Date", extracted_data?.date],
          ["Amount", extracted_data?.amount_total != null ? `${extracted_data?.currency || ""} ${extracted_data.amount_total}` : null],
        ].map(([label, value]) => (
          <div key={label}>
            <p style={{ fontSize: "11px", color: C.text3 }}>{label}</p>
            <p style={{ fontSize: "13px", fontWeight: 600, color: C.text }}>{value || "—"}</p>
          </div>
        ))}
      </div>
      {audit_result?.violations?.slice(0, expanded ? undefined : 2).map((item, index) => (
        <p key={index} style={{ fontSize: "12px", color: item.severity === "high" ? C.danger : C.warning, background: item.severity === "high" ? C.dangerLight : C.warningLight, borderRadius: "10px", padding: "8px 10px", marginBottom: "6px" }}>{item.message}</p>
      ))}
      {audit_result?.violations?.length > 2 && (
        <button onClick={() => setExpanded(!expanded)} style={{ border: "none", background: "transparent", color: C.accent, cursor: "pointer", fontSize: "12px", padding: 0 }}>
          {expanded ? "Show less" : `+${audit_result.violations.length - 2} more`}
        </button>
      )}
      {audit_result?.reasoning && <p style={{ fontSize: "12px", color: C.text2, marginTop: "8px" }}>{audit_result.reasoning}</p>}
      {cloudinary_url && (
        <a href={cloudinary_url} target="_blank" rel="noopener noreferrer" style={{ display: "inline-block", marginTop: "10px", color: C.accent, fontWeight: 600, fontSize: "13px" }}>View invoice</a>
      )}
    </div>
  );
}
