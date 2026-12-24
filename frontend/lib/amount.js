export function formatAmount(data) {
  if (data?.amount_total == null) return null;
  if (data.currency_source === "unknown") return `${data.amount_total} (currency unknown)`;
  const assumed = data.currency_source === "assumed" ? " (assumed)" : "";
  return `${data.currency || ""} ${data.amount_total}${assumed}`.trim();
}
