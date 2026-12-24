import { CheckCircle2, Clock, Flag, Loader2, XCircle } from "lucide-react";

const STATUSES = {
  processing: { label: "Processing", icon: Loader2, tone: "neutral", spin: true },
  needs_review: { label: "Needs review", icon: Clock, tone: "alert" },
  approved: { label: "Approved", icon: CheckCircle2, tone: "accent" },
  rejected: { label: "Rejected", icon: XCircle, tone: "alert" },
  flagged: { label: "Flagged", icon: Flag, tone: "alert" },
};

export function statusInfo(status) {
  return STATUSES[status] || { label: "Pending", icon: Clock, tone: "neutral" };
}

/** near_duplicate -> Near duplicate */
export function readable(value) {
  const text = String(value || "").replace(/_/g, " ").trim();
  return text.charAt(0).toUpperCase() + text.slice(1);
}
