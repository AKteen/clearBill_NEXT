"use client";
import { useState } from "react";
import { motion } from "framer-motion";
import { Building2, CalendarDays, Coins, ExternalLink, Hash } from "lucide-react";
import { StatusBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { FileTile } from "@/components/ui/file-upload";
import { LogoIcon } from "@/components/ui/logo";
import { Notice } from "@/components/ui/notice";
import { errorText, openInvoiceFile } from "@/lib/api";
import { formatAmount } from "@/lib/amount";

export function UserBubble({ filename }) {
  return (
    <div className="flex justify-end">
      <div className="flex min-w-0 max-w-[85%] items-center gap-3 rounded-2xl bg-content py-2 pl-2 pr-4 text-sm font-semibold text-ink">
        <FileTile name={filename} className="bg-ink text-content" />
        <span className="truncate" title={filename}>{filename}</span>
      </div>
    </div>
  );
}

export function AiMessage({ children }) {
  return (
    <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.2, ease: "easeOut" }} className="flex items-start gap-3">
      <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-raised"><LogoIcon className="size-6" alt="ClearBill AI" /></span>
      {children}
    </motion.div>
  );
}

export function AiText({ children }) {
  return <div className="max-w-lg rounded-2xl bg-surface px-4 py-3 text-sm">{children}</div>;
}

export function AuditCard({ invoice }) {
  const { id, compliance_score, extracted_data, audit_result, status, ai_recommendation } = invoice;
  const [opening, setOpening] = useState(false);
  const [openError, setOpenError] = useState("");
  const notes = (audit_result?.reasoning || "").split(" | ").filter(Boolean);

  async function viewInvoice() {
    if (opening) return;
    setOpening(true);
    setOpenError("");
    try {
      await openInvoiceFile(id);
    } catch (err) {
      setOpenError(err.message || errorText(err, "Could not open the invoice"));
    } finally {
      setOpening(false);
    }
  }

  return (
    <article className="w-full min-w-0 max-w-xl rounded-2xl bg-surface p-4 sm:p-5">
      <div className="flex items-start justify-between gap-4">
        <div>
          <StatusBadge status={status} />
          <p className="mt-2.5 text-[13px] text-muted">
            AI recommends <span className="font-semibold text-content">{ai_recommendation || "review"}</span>. An admin still has to decide.
          </p>
        </div>
        <div className="shrink-0 text-right">
          <p className="text-2xl font-bold leading-none tracking-tight tabular-nums">{compliance_score == null ? "—" : `${Math.round(compliance_score)}%`}</p>
          <p className="mt-1 text-[11px] text-muted">Score</p>
        </div>
      </div>
      <dl className="mt-4 grid gap-2 sm:grid-cols-2">
        {[
          ["Invoice No", extracted_data?.invoice_number, Hash],
          ["Vendor", extracted_data?.vendor_name, Building2],
          ["Date", extracted_data?.date, CalendarDays],
          ["Amount", formatAmount(extracted_data), Coins],
        ].map(([label, value, Icon]) => (
          <div key={label} className="flex min-w-0 items-start gap-2.5 rounded-xl bg-ink p-3">
            <Icon className="mt-0.5 size-4 shrink-0 text-accent" aria-hidden />
            <div className="min-w-0">
              <dt className="text-[11px] text-muted">{label}</dt>
              <dd className="break-words text-[13px] font-semibold">{value || "—"}</dd>
            </div>
          </div>
        ))}
      </dl>
      {notes.length > 0 && (
        <ul className="mt-4 grid gap-1.5 text-[13px] text-muted">
          {notes.map((note, index) => (
            <li key={index} className="flex gap-2.5"><span className="mt-2 size-1 shrink-0 rounded-full bg-accent" aria-hidden /><span className="min-w-0 break-words">{note}</span></li>
          ))}
        </ul>
      )}
      <Button variant="outline" size="sm" loading={opening} onClick={viewInvoice} className="mt-4">
        {!opening && <ExternalLink aria-hidden />}
        {opening ? "Opening invoice..." : "View invoice"}
      </Button>
      {openError && <Notice className="mt-3">{openError}</Notice>}
    </article>
  );
}
