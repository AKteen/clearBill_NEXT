"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { ArrowUp, BarChart3, CheckCircle2, Clock, FileText, LogOut, Paperclip, Settings, SquarePen, UploadCloud } from "lucide-react";
import { Button } from "../../components/ui/button";
import { DropOverlay } from "../../components/ui/file-upload";
import { Logo } from "../../components/ui/logo";
import { Notice } from "../../components/ui/notice";
import { SettingsModal } from "../../components/settings-modal";
import { Sidebar, SidebarFooter, SidebarItem, SidebarSection, SidebarToggle, useSidebar } from "../../components/ui/sidebar";
import { StatCard } from "../../components/ui/stat-card";
import { errorText, getAuditStats, getDocuments, getMe, uploadInvoice } from "../../lib/api";
import { homeFor, requireAuth, signOut } from "../../lib/auth";
import { DashboardContext } from "../../lib/dashboard";
import { statusInfo } from "../../lib/status";

const NEW_CHAT = "/dashboard";
const REFRESH_MS = 3000;
// An audit still "processing" after this long is stuck, so stop asking about it.
const AUDIT_LIMIT_MS = 10 * 60 * 1000;

function isAuditing(doc) {
  return doc.status === "processing" && Date.now() - new Date(doc.created_at).getTime() < AUDIT_LIMIT_MS;
}

export default function DashboardLayout({ children }) {
  const router = useRouter();
  const pathname = usePathname();
  const sidebar = useSidebar();
  const [user, setUser] = useState(null);
  const [docs, setDocs] = useState([]);
  const [stats, setStats] = useState(null);
  const [loaded, setLoaded] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [dragging, setDragging] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  // The upload in flight: { filename, progress, invoiceId?, error? }
  const [upload, setUpload] = useState(null);
  const fileInputRef = useRef(null);
  const pathRef = useRef(pathname);
  const latestLoad = useRef(0);
  const handleFileRef = useRef(null);

  const chatId = pathname.split("/")[2] || null;
  const chat = docs.find((doc) => String(doc.id) === chatId);
  const uploading = !!upload && !upload.error;
  const auditing = docs.some(isAuditing);

  // Cleared on leaving, so a finished upload never pulls the user back from Settings.
  useEffect(() => {
    pathRef.current = pathname;
    return () => { pathRef.current = null; };
  }, [pathname]);

  const loadData = useCallback(async () => {
    const request = ++latestLoad.current;
    try {
      const [docsRes, statsRes] = await Promise.all([getDocuments(), getAuditStats()]);
      // A slower, older reply must not hide an invoice that was just added.
      if (request !== latestLoad.current) return;
      setDocs(docsRes.data || []);
      setStats(statsRes.data || null);
      setLoadError("");
      setLoaded(true);
    } catch (err) {
      console.error(err);
      if (request === latestLoad.current) setLoadError(errorText(err, "Could not load your chats. Refresh to try again."));
    }
  }, []);

  useEffect(() => {
    async function init() {
      const sessionUser = await requireAuth(router);
      if (!sessionUser) return;
      try {
        const me = await getMe();
        if (me.role === "admin" || me.membership_status !== "approved") {
          router.push(homeFor(me));
          return;
        }
        setUser({ ...sessionUser, full_name: me.full_name });
      } catch (err) {
        console.error(err);
        setLoadError(errorText(err, "Could not load your chats. Refresh to try again."));
        return;
      }
      await loadData();
    }
    init();
  }, [router, loadData]);

  // Keeps every running audit current, even when its chat is not the one open.
  useEffect(() => {
    if (!auditing) return;
    const timer = setInterval(loadData, REFRESH_MS);
    return () => clearInterval(timer);
  }, [auditing, loadData]);

  // The invoice's own page has taken over from the upload view.
  useEffect(() => {
    if (upload?.invoiceId && pathname !== NEW_CHAT) setUpload(null);
  }, [upload, pathname]);

  async function handleFile(file) {
    if (!file || uploading) return;
    setUpload({ filename: file.name, progress: 0 });
    sidebar.closeOnSmall();
    if (pathRef.current !== NEW_CHAT) router.push(NEW_CHAT);
    try {
      const res = await uploadInvoice(file, (progress) => setUpload((current) => current && { ...current, progress }));
      await loadData();
      setUpload((current) => current && { ...current, invoiceId: res.invoice_id });
      // Do not pull the user out of another chat they opened while waiting.
      if (pathRef.current === NEW_CHAT) router.replace(`${NEW_CHAT}/${res.invoice_id}`);
    } catch (err) {
      setUpload({ filename: file.name, progress: 0, error: errorText(err, "Failed to process invoice.") });
      loadData();
    }
  }
  useEffect(() => { handleFileRef.current = handleFile; });

  useEffect(() => {
    let depth = 0;
    const hasFiles = (event) => Array.from(event.dataTransfer?.types || []).includes("Files");
    function onDragEnter(event) {
      if (!hasFiles(event)) return;
      event.preventDefault();
      depth += 1;
      setDragging(true);
    }
    function onDragOver(event) {
      if (hasFiles(event)) event.preventDefault();
    }
    function onDragLeave(event) {
      if (!hasFiles(event)) return;
      depth = Math.max(0, depth - 1);
      if (depth === 0) setDragging(false);
    }
    function onDrop(event) {
      if (!hasFiles(event)) return;
      event.preventDefault();
      depth = 0;
      setDragging(false);
      handleFileRef.current(event.dataTransfer.files?.[0]);
    }
    window.addEventListener("dragenter", onDragEnter);
    window.addEventListener("dragover", onDragOver);
    window.addEventListener("dragleave", onDragLeave);
    window.addEventListener("drop", onDrop);
    return () => {
      window.removeEventListener("dragenter", onDragEnter);
      window.removeEventListener("dragover", onDragOver);
      window.removeEventListener("dragleave", onDragLeave);
      window.removeEventListener("drop", onDrop);
    };
  }, []);

  function openPicker() {
    if (!uploading) fileInputRef.current?.click();
  }

  function leaveChat() {
    sidebar.closeOnSmall();
    setUpload((current) => (current?.error ? null : current));
  }

  const kpis = [
    { label: "Total", value: stats?.total ?? 0, icon: FileText },
    { label: "Pending", value: stats?.needs_review ?? 0, icon: Clock, tone: "alert" },
    { label: "Approved", value: stats?.approved ?? 0, icon: CheckCircle2, tone: "accent" },
    { label: "Avg score", value: `${Math.round(stats?.avg_compliance_score || 0)}%`, icon: BarChart3 },
  ];
  const composerText = uploading
    ? `Uploading... ${upload.progress}%`
    : chatId ? "Upload another invoice in a new chat · PDF, PNG, JPG" : "Drop an invoice here or click to browse · PDF, PNG, JPG";

  return (
    <DashboardContext.Provider value={{ docs, loaded, loadError, upload, openPicker }}>
      <div className="flex h-screen overflow-hidden bg-ink">
        <Sidebar open={sidebar.open} onClose={sidebar.close} label="Your chats">
          <div className="px-5 pb-1 pt-5"><Logo /></div>
          <div className="px-3 pt-4">
            <SidebarItem href={NEW_CHAT} icon={SquarePen} iconClassName="text-white" active={!chatId} group="nav" onClick={leaveChat}>New chat</SidebarItem>
          </div>
          <SidebarSection label="Overview" contentClassName="grid grid-cols-2 gap-2">
            {kpis.map((kpi) => <StatCard key={kpi.label} {...kpi} />)}
          </SidebarSection>
          <SidebarSection label="Chats" className="flex min-h-0 flex-1 flex-col" contentClassName="min-h-0 flex-1 space-y-0.5 overflow-y-auto pb-3">
            {docs.length === 0 ? (
              <p className="px-3 py-1 text-[13px] text-muted">{loaded ? "No chats yet" : loadError ? "Could not load chats" : "Loading..."}</p>
            ) : docs.map((doc) => {
              const info = statusInfo(doc.status);
              const isActive = String(doc.id) === chatId;
              return (
                <SidebarItem
                  key={doc.id}
                  href={`${NEW_CHAT}/${doc.id}`}
                  icon={info.icon}
                  iconClassName={info.spin ? "animate-spin text-muted" : isActive ? "text-white" : "text-muted"}
                  active={isActive}
                  group="chats"
                  title={doc.original_filename}
                  onClick={leaveChat}
                >
                  {doc.original_filename}
                </SidebarItem>
              );
            })}
          </SidebarSection>
          <SidebarFooter name={user?.full_name || "Employee"}>
            <Button variant="ghost" size="icon" onClick={() => setSettingsOpen(true)} aria-label="Settings" title="Settings"><Settings aria-hidden /></Button>
            <Button variant="ghost" size="icon" onClick={async () => { await signOut(); router.push("/login"); }} aria-label="Sign out" title="Sign out"><LogOut aria-hidden /></Button>
          </SidebarFooter>
        </Sidebar>

        <main className="flex min-w-0 flex-1 flex-col">
          <header className="flex items-center gap-3 px-4 py-3 sm:px-6">
            <SidebarToggle open={sidebar.open} onClick={sidebar.toggle} />
            <div className="min-w-0 flex-1">
              <h1 className="truncate text-base font-bold tracking-tight">{chatId ? chat?.original_filename || "Invoice chat" : "New chat"}</h1>
              <p className="hidden truncate text-xs text-muted sm:block">Your uploads stay here until an admin decides</p>
            </div>
            <Button onClick={openPicker} disabled={uploading}>
              <UploadCloud aria-hidden />
              <span className="hidden sm:inline">Upload invoice</span>
              <span className="sm:hidden">Upload</span>
            </Button>
          </header>

          <div key={pathname} className="min-h-0 flex-1 overflow-y-auto px-4 py-6 sm:px-6">
            <div className="mx-auto flex min-h-full max-w-3xl flex-col gap-5" aria-live="polite">{children}</div>
          </div>

          <input ref={fileInputRef} type="file" accept=".pdf,.png,.jpg,.jpeg" className="hidden" aria-label="Invoice file"
            onChange={(e) => { handleFile(e.target.files[0]); e.target.value = ""; }} />
          {dragging && <DropOverlay />}
          <SettingsModal
            open={settingsOpen}
            onClose={() => setSettingsOpen(false)}
            initialName={user?.full_name || ""}
            onNameSaved={(full_name) => setUser((current) => current && { ...current, full_name })}
          />
          <div className="px-4 pb-5 sm:px-6">
            {chatId && upload?.error && <Notice className="mx-auto mb-3 max-w-3xl">{upload.filename}: {upload.error}</Notice>}
            <button
              type="button"
              onClick={openPicker}
              disabled={uploading}
              className="group mx-auto flex w-full max-w-3xl items-center gap-3 rounded-2xl bg-surface p-2 text-left transition-colors hover:bg-raised disabled:cursor-not-allowed"
            >
              <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-raised text-muted transition-colors group-hover:text-content"><Paperclip className="size-[18px]" aria-hidden /></span>
              <span className="min-w-0 flex-1 truncate text-sm text-muted">{composerText}</span>
              <span className={`grid size-10 shrink-0 place-items-center rounded-xl ${uploading ? "bg-raised text-muted" : "bg-accent text-ink"}`}><ArrowUp className="size-[18px]" aria-hidden /></span>
            </button>
          </div>
        </main>
      </div>
    </DashboardContext.Provider>
  );
}
