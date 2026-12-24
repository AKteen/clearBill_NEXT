"use client";
import { AiMessage, AuditCard, UserBubble } from "../../../components/chat";
import { FileProgress } from "../../../components/ui/file-upload";
import { Notice } from "../../../components/ui/notice";
import { useDashboard } from "../../../lib/dashboard";

/** One invoice, one chat. Everything here is rebuilt from the saved invoice, so it survives a refresh. */
export default function InvoiceChatPage({ params }) {
  const { docs, loaded, loadError } = useDashboard();
  const invoice = docs.find((doc) => String(doc.id) === params.id);

  if (!invoice) {
    if (loadError) return <Notice>{loadError}</Notice>;
    if (loaded) return <Notice>This chat was not found. Pick another one from the sidebar or start a new chat.</Notice>;
    return <p className="text-sm text-muted">Opening chat...</p>;
  }

  const processing = invoice.status === "processing";
  return (
    <>
      <UserBubble filename={invoice.original_filename || "Invoice"} />
      <AiMessage key={processing ? "progress" : "result"}>
        {processing
          ? <FileProgress name={invoice.original_filename || "Invoice"} progress={100} auditing />
          : <AuditCard invoice={invoice} />}
      </AiMessage>
    </>
  );
}
