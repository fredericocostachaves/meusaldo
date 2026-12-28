import Link from "next/link";
import { formatBRL } from "@/lib/format";

export type Slice = { label: string; value: number; color: string; href?: string };

export function DonutChart({
  slices,
  centerTitle,
  centerValue,
  size = 210,
  thickness = 26,
}: {
  slices: Slice[];
  centerTitle?: string;
  centerValue?: string;
  size?: number;
  thickness?: number;
}) {
  const total = slices.reduce((sum, s) => sum + Math.max(0, s.value), 0);
  const radius = (size - thickness) / 2;
  const circumference = 2 * Math.PI * radius;
  let offset = 0;

  return (
    <div className="flex flex-col items-center gap-5 sm:flex-row sm:flex-wrap sm:items-center sm:justify-center sm:gap-6">
      <div
        className="relative shrink-0"
        style={{ width: size, maxWidth: "100%", aspectRatio: "1 / 1" }}
      >
        <svg className="block h-full w-full" viewBox={`0 0 ${size} ${size}`} role="img" aria-label="Gráfico de distribuição">
          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="none"
            stroke="#e2e8f0"
            strokeWidth={thickness}
          />
          {total > 0 &&
            slices.map((slice) => {
              const fraction = Math.max(0, slice.value) / total;
              const length = fraction * circumference;
              const dash = `${length} ${circumference - length}`;
              const circle = (
                <circle
                  cx={size / 2}
                  cy={size / 2}
                  r={radius}
                  fill="none"
                  stroke={slice.color}
                  strokeWidth={thickness}
                  strokeDasharray={dash}
                  strokeDashoffset={-offset}
                  strokeLinecap={fraction > 0.02 ? "round" : "butt"}
                  transform={`rotate(-90 ${size / 2} ${size / 2})`}
                />
              );
              const el = slice.href ? (
                <a key={slice.label} href={slice.href} className="cursor-pointer">
                  <title>{slice.label}</title>
                  {circle}
                </a>
              ) : (
                <g key={slice.label}>{circle}</g>
              );
              offset += length;
              return el;
            })}
        </svg>
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center px-6 text-center">
          {centerTitle && <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">{centerTitle}</span>}
          {centerValue && <span className="mt-0.5 text-lg font-bold text-slate-900">{centerValue}</span>}
        </div>
      </div>
      <ul className="w-full min-w-0 space-y-2 sm:flex-1 sm:basis-36 sm:max-w-[230px]">
        {slices.map((slice) => {
          const content = (
            <>
              <span className="flex min-w-0 items-center gap-2">
                <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: slice.color }} />
                <span className="truncate text-slate-600">{slice.label}</span>
              </span>
              <span className="shrink-0 font-semibold text-slate-800">
                {total > 0 ? `${Math.round((slice.value / total) * 100)}%` : "0%"}
              </span>
            </>
          );
          return (
            <li key={slice.label} className="text-sm">
              {slice.href ? (
                <Link
                  href={slice.href}
                  title={`Ver lançamentos de ${slice.label}`}
                  className="-mx-1.5 flex items-center justify-between gap-3 rounded-lg px-1.5 py-1 transition hover:bg-slate-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
                >
                  {content}
                </Link>
              ) : (
                <div className="flex items-center justify-between gap-3">{content}</div>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

export type BarPoint = { label: string; income: number; expense: number };

export function BarChart({ data, height = 230 }: { data: BarPoint[]; height?: number }) {
  if (data.length === 0) {
    return <p className="py-10 text-center text-sm text-slate-500">Sem dados no período.</p>;
  }
  const max = Math.max(1, ...data.flatMap((d) => [d.income, d.expense]));
  const width = 720;
  const padding = { top: 16, right: 12, bottom: 34, left: 56 };
  const chartW = width - padding.left - padding.right;
  const chartH = height - padding.top - padding.bottom;
  const groupW = chartW / data.length;
  const barW = Math.min(18, Math.max(6, groupW * 0.26));
  const gridLines = [0, 0.25, 0.5, 0.75, 1];

  return (
    <div className="w-full overflow-hidden">
      <svg viewBox={`0 0 ${width} ${height}`} className="h-auto w-full" role="img" aria-label="Receitas e despesas por mês">
        {gridLines.map((g) => {
          const y = padding.top + chartH - g * chartH;
          return (
            <g key={g}>
              <line x1={padding.left} x2={width - padding.right} y1={y} y2={y} stroke="#e2e8f0" strokeDasharray="4 4" />
              <text x={padding.left - 8} y={y + 4} textAnchor="end" fontSize="10" fill="#94a3b8">
                {formatBRL(Math.round(max * g)).replace(/\s/g, " ")}
              </text>
            </g>
          );
        })}
        {data.map((d, i) => {
          const cx = padding.left + groupW * i + groupW / 2;
          const incomeH = (d.income / max) * chartH;
          const expenseH = (d.expense / max) * chartH;
          return (
            <g key={d.label}>
              <rect
                x={cx - barW - 2}
                y={padding.top + chartH - incomeH}
                width={barW}
                height={Math.max(incomeH, d.income > 0 ? 2 : 0)}
                rx={4}
                fill="#10b981"
              />
              <rect
                x={cx + 2}
                y={padding.top + chartH - expenseH}
                width={barW}
                height={Math.max(expenseH, d.expense > 0 ? 2 : 0)}
                rx={4}
                fill="#fb7185"
              />
              <text x={cx} y={height - 12} textAnchor="middle" fontSize="11" fill="#64748b">
                {d.label}
              </text>
            </g>
          );
        })}
      </svg>
      <div className="mt-1 flex items-center justify-center gap-6 text-xs font-medium text-slate-500">
        <span className="flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-sm bg-emerald-500" /> Receitas
        </span>
        <span className="flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-sm bg-rose-400" /> Despesas
        </span>
      </div>
    </div>
  );
}

export function ProgressBar({ value, max, color = "#10b981" }: { value: number; max: number; color?: string }) {
  const pct = max > 0 ? Math.min(100, Math.max(0, (value / max) * 100)) : 0;
  const over = max > 0 && value > max;
  return (
    <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
      <div
        className="h-full rounded-full transition-all"
        style={{ width: `${pct}%`, background: over ? "#e11d48" : color }}
      />
    </div>
  );
}
