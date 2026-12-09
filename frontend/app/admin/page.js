"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Image from "next/image";
import Icon from "../../components/Icon";
import { requireAuth, signOut } from "../../lib/auth";
import { getMe, getDocuments, errorText } from "../../lib/api";

const C = {
  bg: "#ffffff", bg2: "#f7f7f8", border: "#e4e4e7",
  accent: "#0ea5e9", accentLight: "#e0f2fe",
  text: "#09090b", text2: "#71717a", text3: "#a1a1aa",
};

function statusLabel(status) {
  return status === "uploaded" || !status ? "Uploaded" : status;
}

export default function AdminPage() {
  const router = useRouter();
  const [user, setUser] = useState(null);
  const [docs, setDocs] = useState([]);
  const [selectedId, setSelectedId] = useState(null);
  const [error, setError] = useState("");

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
        const docsRes = await getDocuments();
        setDocs(docsRes.data || []);
      } catch (err) {
        setError(errorText(err, "Could not load the admin queue"));
      }
    }
    init();
  }, [router]);

  const selected = docs.find((doc) => doc.id === selectedId) || docs[0] || null;

  return (
    <div style={{ display: "flex", height: "100vh", background: C.bg, color: C.text, fontFamily: '"Google Sans Flex", "Google Sans", sans-serif' }}>
      <aside style={{ width: "280px", borderRight: `1px solid ${C.border}`, background: C.bg2, display: "flex", flexDirection: "column" }}>
        <div style={{ padding: "18px 16px" }}>
          <Image src="/logofont.png" alt="ClearBill" width={158} height={33} priority style={{ width: 158, height: 33 }} />
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "8px", padding: "0 12px 12px" }}>
          {[
            ["Pending", 0, "#fb923c", "#c2410c", "schedule"],
            ["Flagged", "0%", "#f87171", "#b91c1c", "flag"],
            ["Avg", "0%", "#38bdf8", "#0369a1", "bar_chart"],
            ["Total", docs.length, "#334155", "#1e293b", "description"],
          ].map(([label, value, from, to, icon]) => (
            <div key={label} style={{ borderRadius: "14px", padding: "10px", color: to, background: `linear-gradient(180deg, ${from}22 0%, ${to}55 100%)` }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <p style={{ fontSize: "11px" }}>{label}</p>
                <Icon name={icon} size={16} color={to} />
              </div>
              <p style={{ fontSize: "18px", fontWeight: 700 }}>{value}</p>
            </div>
          ))}
        </div>
        <div style={{ flex: 1, overflowY: "auto", padding: "0 8px 12px" }}>
          {docs.map((doc) => (
            <button key={doc.id} onClick={() => setSelectedId(doc.id)} style={{
              width: "100%", textAlign: "left", border: "none", cursor: "pointer",
              background: selected?.id === doc.id ? C.accentLight : "transparent",
              borderRadius: "8px", padding: "10px 8px", marginBottom: "4px",
              display: "flex", alignItems: "center", gap: "8px",
            }}>
              <Icon name="description" size={18} color={C.accent} />
              <span>
                <p style={{ fontSize: "12px", fontWeight: 600 }}>{doc.original_filename}</p>
                <p style={{ fontSize: "11px", color: C.text3 }}>{statusLabel(doc.status)}</p>
              </span>
            </button>
          ))}
          {docs.length === 0 && <p style={{ fontSize: "12px", color: C.text3, padding: "12px" }}>No invoices yet.</p>}
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: "10px", margin: "12px", padding: "10px 12px", borderRadius: "14px", background: "#ffffff" }}>
          <div style={{ width: "32px", height: "32px", borderRadius: "50%", background: C.accentLight, color: C.accent, display: "flex", alignItems: "center", justifyContent: "center", fontWeight: 700, fontSize: "13px", flexShrink: 0 }}>
            {user?.email?.[0]?.toUpperCase() || "A"}
          </div>
          <p style={{ flex: 1, minWidth: 0, fontSize: "12px", color: C.text2, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{user?.email || "Admin"}</p>
          <button onClick={async () => { await signOut(); router.push("/login"); }} title="Sign out" aria-label="Sign out" style={{ border: "none", background: "transparent", cursor: "pointer", display: "flex", flexShrink: 0 }}>
            <Icon name="logout" size={18} color={C.text3} />
          </button>
        </div>
      </aside>

      <main style={{ flex: 1, overflowY: "auto", padding: "24px" }}>
        {error && <p style={{ background: "#fee2e2", color: "#dc2626", padding: "10px 12px", borderRadius: "8px", marginBottom: "12px" }}>{error}</p>}
        {selected ? (
          <div style={{ maxWidth: "760px" }}>
            <h1 style={{ fontSize: "20px", marginBottom: "4px" }}>{selected.original_filename}</h1>
            <p style={{ color: C.text2 }}>{statusLabel(selected.status)}. This build does not process invoices.</p>
          </div>
        ) : (
          <p style={{ color: C.text2 }}>No invoices yet.</p>
        )}
      </main>
    </div>
  );
}
