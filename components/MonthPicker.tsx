"use client";

import { usePathname, useRouter } from "next/navigation";
import { monthLabel } from "@/lib/format";

export function MonthPicker({
  month,
  params = {},
}: {
  month: string;
  params?: Record<string, string | undefined>;
}) {
  const router = useRouter();
  const pathname = usePathname();

  function go(nextMonth: string) {
    if (!nextMonth) return;
    const search = new URLSearchParams();
    for (const [key, value] of Object.entries(params)) {
      if (value && key !== "month") search.set(key, value);
    }
    search.set("month", nextMonth);
    router.push(`${pathname}?${search.toString()}`);
  }

  function shift(delta: number) {
    const [y, m] = month.split("-").map(Number);
    const d = new Date(Date.UTC(y, m - 1 + delta, 1));
    go(`${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`);
  }

  const [y, m] = month.split("-").map(Number);
  const label = monthLabel(month);
  const compact = `${String(m).padStart(2, "0")}/${y}`;

  return (
    <div className="flex items-center gap-1 rounded-xl border border-slate-200 bg-white p-1 shadow-sm">
      <button
        type="button"
        onClick={() => shift(-1)}
        aria-label="Mês anterior"
        className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg text-slate-500 transition hover:bg-slate-100 hover:text-slate-900"
      >
        ‹
      </button>
      <label className="relative flex cursor-pointer items-center gap-2 rounded-lg px-2 py-1 text-sm font-semibold text-slate-800 hover:bg-slate-50">
        <span className="hidden sm:inline capitalize">{label}</span>
        <span className="sm:hidden">{compact}</span>
        <input
          type="month"
          value={month}
          onChange={(event) => go(event.target.value)}
          className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
          aria-label="Selecionar mês"
        />
      </label>
      <button
        type="button"
        onClick={() => shift(1)}
        aria-label="Próximo mês"
        className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg text-slate-500 transition hover:bg-slate-100 hover:text-slate-900"
      >
        ›
      </button>
    </div>
  );
}
