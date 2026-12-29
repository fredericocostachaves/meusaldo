import type { RecurrenceFrequency } from "./types";

const BRL = new Intl.NumberFormat("pt-BR", {
  style: "currency",
  currency: "BRL",
});

export function formatBRL(cents: number): string {
  return BRL.format((cents || 0) / 100);
}

const PLAIN = new Intl.NumberFormat("pt-BR", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

export function formatCentsPlain(cents: number): string {
  return PLAIN.format((cents || 0) / 100);
}

/** Formata o valor digitado em tempo real no padrão brasileiro (ex.: "423978" -> "4.239,78"). */
export function formatCurrencyTyping(raw: string): string {
  const digits = raw.replace(/\D/g, "").slice(0, 15);
  if (!digits) return "";
  const cents = Number(digits);
  if (!Number.isFinite(cents)) return "";
  return PLAIN.format(cents / 100);
}

/** Converte um valor digitado em reais ("1.234,56" ou "1234.56") para centavos. */
export function parseAmountToCents(value: FormDataEntryValue | null | string): number {
  if (value === null || value === undefined) return NaN;
  const raw = String(value).trim();
  if (!raw) return NaN;
  let normalized = raw.replace(/\s/g, "").replace(/R\$/g, "");
  const hasComma = normalized.includes(",");
  const hasDot = normalized.includes(".");
  if (hasComma && hasDot) {
    normalized = normalized.replace(/\./g, "").replace(",", ".");
  } else if (hasComma) {
    normalized = normalized.replace(",", ".");
  }
  const num = Number(normalized);
  if (!Number.isFinite(num)) return NaN;
  return Math.round(num * 100);
}

export function todayISO(): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Sao_Paulo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

export function currentMonth(): string {
  return todayISO().slice(0, 7);
}

export function isValidMonth(month: string | undefined | null): month is string {
  return !!month && /^\d{4}-(0[1-9]|1[0-2])$/.test(month);
}

export const MONTH_NAMES = [
  "janeiro", "fevereiro", "março", "abril", "maio", "junho",
  "julho", "agosto", "setembro", "outubro", "novembro", "dezembro",
];

export const MONTH_SHORT = [
  "jan", "fev", "mar", "abr", "mai", "jun",
  "jul", "ago", "set", "out", "nov", "dez",
];

export function monthLabel(month: string): string {
  const [y, m] = month.split("-").map(Number);
  return `${MONTH_NAMES[(m || 1) - 1]} de ${y}`;
}

export function monthShortLabel(month: string): string {
  const [y, m] = month.split("-").map(Number);
  return `${MONTH_SHORT[(m || 1) - 1]}/${String(y).slice(2)}`;
}

export function addMonths(month: string, delta: number): string {
  const [y, m] = month.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 1 + delta, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}

export function addMonthsToDate(date: string, delta: number): string {
  const [y, m, d] = date.split("-").map(Number);
  const target = new Date(Date.UTC(y, m - 1 + delta, 1));
  const yy = target.getUTCFullYear();
  const mm = target.getUTCMonth();
  const lastDay = new Date(Date.UTC(yy, mm + 1, 0)).getUTCDate();
  const dd = Math.min(d, lastDay);
  return `${yy}-${String(mm + 1).padStart(2, "0")}-${String(dd).padStart(2, "0")}`;
}

export function addDaysToDate(date: string, days: number): string {
  const [y, m, d] = date.split("-").map(Number);
  const target = new Date(Date.UTC(y, m - 1, d + days));
  return `${target.getUTCFullYear()}-${String(target.getUTCMonth() + 1).padStart(2, "0")}-${String(target.getUTCDate()).padStart(2, "0")}`;
}

function lastDayOfMonth(year: number, monthIndex: number): number {
  return new Date(Date.UTC(year, monthIndex + 1, 0)).getUTCDate();
}

/**
 * Ciclo da fatura de um cartão para o mês de referência (mês de fechamento).
 * Sem dia de fechamento, usa o mês civil.
 */
export function invoiceCycleForMonth(
  month: string,
  closingDay: number | null,
): { start: string; end: string } {
  const [year, monthNumber] = month.split("-").map(Number);
  if (!closingDay) {
    const end = `${month}-${String(lastDayOfMonth(year, monthNumber - 1)).padStart(2, "0")}`;
    return { start: `${month}-01`, end };
  }
  const endDay = Math.min(closingDay, lastDayOfMonth(year, monthNumber - 1));
  const end = `${month}-${String(endDay).padStart(2, "0")}`;
  const prevMonthDate = new Date(Date.UTC(year, monthNumber - 2, 1));
  const prevYear = prevMonthDate.getUTCFullYear();
  const prevMonthIndex = prevMonthDate.getUTCMonth();
  const prevClosingDay = Math.min(closingDay, lastDayOfMonth(prevYear, prevMonthIndex));
  const prevClosing = `${prevYear}-${String(prevMonthIndex + 1).padStart(2, "0")}-${String(prevClosingDay).padStart(2, "0")}`;
  return { start: addDaysToDate(prevClosing, 1), end };
}

/**
 * Mês de referência da fatura a partir do vencimento.
 * Se o vencimento é antes do fechamento no mês, a fatura fecha no mês anterior.
 */
export function invoiceMonthForDueDate(
  dueDate: string,
  closingDay: number | null,
  dueDay: number | null,
): string {
  const month = dueDate.slice(0, 7);
  if (closingDay && dueDay && dueDay < closingDay) {
    return addMonths(month, -1);
  }
  return month;
}

export function recurrenceStepDate(
  date: string,
  frequency: RecurrenceFrequency,
  steps: number,
): string {
  switch (frequency) {
    case "daily":
      return addDaysToDate(date, steps);
    case "weekly":
      return addDaysToDate(date, steps * 7);
    case "biweekly":
      return addDaysToDate(date, steps * 14);
    case "monthly":
      return addMonthsToDate(date, steps);
    case "bimonthly":
      return addMonthsToDate(date, steps * 2);
    case "quarterly":
      return addMonthsToDate(date, steps * 3);
    case "semiannual":
      return addMonthsToDate(date, steps * 6);
    case "yearly":
      return addMonthsToDate(date, steps * 12);
  }
}

/** Lista os últimos N meses (inclusive o mês atual), em ordem cronológica. */
export function lastMonths(n: number, endMonth = currentMonth()): string[] {
  const out: string[] = [];
  for (let i = n - 1; i >= 0; i--) out.push(addMonths(endMonth, -i));
  return out;
}

export function formatDateBR(date: string): string {
  const [y, m, d] = date.slice(0, 10).split("-");
  return `${d}/${m}/${y}`;
}

export function daysUntil(date: string): number {
  const target = new Date(`${date}T00:00:00Z`).getTime();
  const today = new Date(`${todayISO()}T00:00:00Z`).getTime();
  return Math.round((target - today) / 86400000);
}

export function isValidISODate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const d = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value;
}
