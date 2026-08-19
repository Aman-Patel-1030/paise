/**
 * Formatting helpers.
 *
 * Indian number grouping is 2,2,3 (12,34,567) not 3,3,3 -- `en-IN` gets this
 * right and hand-rolled grouping does not. Every rupee figure in the UI goes
 * through here so the whole app groups the same way.
 */

const inr = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  maximumFractionDigits: 0,
});

const inrPrecise = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

const plain = new Intl.NumberFormat("en-IN");

/** Whole rupees. For tables and axes where the paise are noise. */
export function formatCurrency(value: string | number): string {
  return inr.format(Number(value));
}

/** Rupees and paise. For the detail view, where the exact figure matters. */
export function formatCurrencyPrecise(value: string | number): string {
  return inrPrecise.format(Number(value));
}

export function formatNumber(value: number): string {
  return plain.format(value);
}

/**
 * Short form for chart axes and stat tiles, in the units Indian users read:
 * lakh and crore, not K and M.
 */
export function formatCompactINR(value: string | number): string {
  const n = Math.abs(Number(value));
  const sign = Number(value) < 0 ? "-" : "";
  if (n >= 1e7) return `${sign}₹${(n / 1e7).toFixed(n / 1e7 >= 10 ? 0 : 1)}Cr`;
  if (n >= 1e5) return `${sign}₹${(n / 1e5).toFixed(n / 1e5 >= 10 ? 0 : 1)}L`;
  if (n >= 1e3) return `${sign}₹${(n / 1e3).toFixed(n / 1e3 >= 10 ? 0 : 1)}K`;
  return `${sign}₹${n.toFixed(0)}`;
}

/**
 * Timestamps are UTC on the wire and rendered in IST.
 *
 * Pinned to Asia/Kolkata rather than the viewer's local zone so the dates in
 * the table always agree with the months in the trend chart, which the API
 * buckets in IST. A viewer in another timezone would otherwise see a
 * transaction dated one day either side of the month it was counted in.
 */
const IST = "Asia/Kolkata";

const dateFmt = new Intl.DateTimeFormat("en-IN", {
  day: "2-digit",
  month: "short",
  year: "numeric",
  timeZone: IST,
});

const dateTimeFmt = new Intl.DateTimeFormat("en-IN", {
  day: "2-digit",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  hour12: true,
  timeZone: IST,
});

export function formatDate(iso: string): string {
  return dateFmt.format(new Date(iso));
}

export function formatDateTime(iso: string): string {
  return dateTimeFmt.format(new Date(iso));
}

/** "2026-01" -> "Jan 2026", for the trend axis. */
export function formatMonth(month: string): string {
  const [year, m] = month.split("-");
  const date = new Date(Date.UTC(Number(year), Number(m) - 1, 1));
  return new Intl.DateTimeFormat("en-IN", {
    month: "short",
    year: "2-digit",
    timeZone: "UTC",
  }).format(date);
}

/** ISO date (yyyy-mm-dd) for <input type="date">. */
export function toInputDate(iso: string | null): string {
  if (!iso) return "";
  return iso.slice(0, 10);
}

/**
 * Human-readable explanations for the repair flags the seed recorded, so the
 * detail view can say what was fixed instead of showing a raw enum.
 */
export const ANOMALY_LABELS: Record<string, string> = {
  "timestamp:epoch_millis": "Timestamp arrived as epoch milliseconds",
  "timestamp:dd_mm_yyyy": "Timestamp arrived as DD/MM/YYYY",
  "timestamp:date_only": "Source had a date but no time; shown as midnight IST",
  "timestamp:naive": "Timestamp had no timezone; read as IST",
  "amount:string": "Amount arrived as text and was converted",
  "amount:negative_refund": "Negative amount, treated as a refund",
  "amount:outlier": "Amount is implausible; excluded from spend totals",
  "category:null": "Category was missing; filed as Uncategorised",
  "category:empty": "Category was blank; filed as Uncategorised",
  "category:key_absent": "Category field was absent; filed as Uncategorised",
  "status:case": "Status casing was inconsistent and was normalised",
};

export function describeAnomaly(flag: string): string {
  return ANOMALY_LABELS[flag] ?? flag;
}
