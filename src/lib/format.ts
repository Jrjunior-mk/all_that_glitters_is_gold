// Kenyan formatting utilities for TWENDE GREEN
// Currency: KES | Timezone: Africa/Nairobi | Date: DD/MM/YYYY | Weight: kg & tonnes

export const KENYA_TIMEZONE = "Africa/Nairobi";

export function formatKES(amount: number | null | undefined): string {
  const val = Number(amount ?? 0);
  return new Intl.NumberFormat("en-KE", {
    style: "currency",
    currency: "KES",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(val);
}

export function formatWeight(kg: number | null | undefined, preferTonnesThreshold = 10000): string {
  const val = Number(kg ?? 0);
  if (Math.abs(val) >= preferTonnesThreshold) {
    return `${(val / 1000).toLocaleString("en-KE", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} t`;
  }
  return `${val.toLocaleString("en-KE", { minimumFractionDigits: 1, maximumFractionDigits: 1 })} kg`;
}

export function formatKg(kg: number | null | undefined): string {
  const val = Number(kg ?? 0);
  return `${val.toLocaleString("en-KE", { minimumFractionDigits: 1, maximumFractionDigits: 1 })} kg`;
}

export function formatTonnes(kg: number | null | undefined): string {
  const val = Number(kg ?? 0) / 1000;
  return `${val.toLocaleString("en-KE", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} tonnes`;
}

export function formatDateKE(dateInput: string | Date | null | undefined): string {
  if (!dateInput) return "—";
  const d = typeof dateInput === "string" ? new Date(dateInput) : dateInput;
  if (Number.isNaN(d.getTime())) return String(dateInput);
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: KENYA_TIMEZONE,
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  }).format(d);
}

export function formatDateTimeKE(dateInput: string | Date | null | undefined): string {
  if (!dateInput) return "—";
  const d = typeof dateInput === "string" ? new Date(dateInput) : dateInput;
  if (Number.isNaN(d.getTime())) return String(dateInput);
  const datePart = formatDateKE(d);
  const timePart = new Intl.DateTimeFormat("en-GB", {
    timeZone: KENYA_TIMEZONE,
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(d);
  return `${datePart} ${timePart} EAT`;
}

export function nowNairobiISO(): string {
  return new Date().toISOString();
}

export function generateRef(prefix: string): string {
  const now = new Date();
  const y = now.getUTCFullYear();
  const m = String(now.getUTCMonth() + 1).padStart(2, "0");
  const d = String(now.getUTCDate()).padStart(2, "0");
  const rand = Math.random().toString(36).substring(2, 6).toUpperCase();
  return `${prefix}-${y}${m}${d}-${rand}`;
}
