import Link from "next/link";
import { BarChart, DonutChart, ProgressBar } from "@/components/charts";
import { MonthPicker } from "@/components/MonthPicker";
import { requireUser } from "@/lib/auth";
import {
  getAccounts,
  getBudgets,
  getCategoryTotals,
  getGoals,
  getMonthlySeries,
  getPeriodSummary,
  getTransactions,
} from "@/lib/data";
import {
  currentMonth,
  formatBRL,
  formatDateBR,
  isValidMonth,
  lastMonths,
  monthShortLabel,
} from "@/lib/format";

export const metadata = { title: "Visão geral" };

export default async function DashboardPage({
  searchParams,
}: {
  searchParams: Promise<{ month?: string }>;
}) {
  const user = await requireUser();
  const params = await searchParams;
  const month = isValidMonth(params.month) ? params.month : currentMonth();

  const [accounts, summary, expenseByCategory, series, recent, budgets, goals] = await Promise.all([
    getAccounts(user.id),
    getPeriodSummary(user.id, month),
    getCategoryTotals(user.id, "expense", month),
    getMonthlySeries(user.id, lastMonths(6, month)),
    getTransactions(user.id, { limit: 6 }),
    getBudgets(user.id, month),
    getGoals(user.id),
  ]);

  const totalBalance = accounts
    .filter((a) => !a.archived && a.type !== "credit")
    .reduce((sum, a) => sum + a.balance_cents, 0);
  const result = summary.income_cents - summary.expense_cents;
  const savingsRate = summary.income_cents > 0 ? Math.round((result / summary.income_cents) * 100) : 0;
  const firstName = user.name.split(/\s+/)[0];
  const donutSlices = expenseByCategory.map((c) => ({
    label: c.category_name,
    value: c.total_cents,
    color: c.category_color,
    href: `/transactions?month=${month}&type=expense&category=${encodeURIComponent(c.category_id ?? "__none__")}`,
  }));

  const stats = [
    {
      label: "Saldo total",
      value: formatBRL(totalBalance),
      hint: `${accounts.filter((a) => !a.archived).length} conta(s) ativa(s)`,
      accent: "bg-emerald-50 text-emerald-600",
      icon: "M3 7a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7Zm0 4h18",
    },
    {
      label: "Receitas do mês",
      value: formatBRL(summary.income_cents),
      hint: "Total de entradas",
      accent: "bg-teal-50 text-teal-600",
      icon: "M12 19V5m-7 7 7-7 7 7",
    },
    {
      label: "Despesas do mês",
      value: formatBRL(summary.expense_cents),
      hint: "Total de saídas",
      accent: "bg-rose-50 text-rose-600",
      icon: "M12 5v14m7-7-7 7-7-7",
    },
    {
      label: "Taxa de poupança",
      value: `${savingsRate}%`,
      hint: `Resultado: ${formatBRL(result)}`,
      accent: result >= 0 ? "bg-violet-50 text-violet-600" : "bg-amber-50 text-amber-600",
      icon: "M12 3a9 9 0 1 0 9 9",
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight text-slate-900">
            Olá, {firstName} 👋
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Aqui está o resumo das suas finanças.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <MonthPicker month={month} />
          <Link href={`/transactions?month=${month}&new=1`} className="btn-primary text-sm">
            + Novo lançamento
          </Link>
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {stats.map((stat) => (
          <div key={stat.label} className="card p-5">
            <div className="flex items-start justify-between">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">{stat.label}</p>
                <p className="mt-2 text-2xl font-extrabold tracking-tight text-slate-900">{stat.value}</p>
              </div>
              <span className={`flex h-10 w-10 items-center justify-center rounded-xl ${stat.accent}`}>
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d={stat.icon} />
                </svg>
              </span>
            </div>
            <p className="mt-3 text-xs text-slate-500">{stat.hint}</p>
          </div>
        ))}
      </div>

      <div className="grid gap-4 lg:grid-cols-5">
        <div className="card p-5 lg:col-span-3">
          <div className="mb-2 flex items-center justify-between">
            <h2 className="text-base font-bold text-slate-900">Receitas x Despesas</h2>
            <span className="text-xs text-slate-400">Últimos 6 meses</span>
          </div>
          <BarChart
            data={series.map((p) => ({
              label: monthShortLabel(p.month),
              income: p.income_cents,
              expense: p.expense_cents,
            }))}
          />
        </div>
        <div className="card p-5 lg:col-span-2">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-base font-bold text-slate-900">Despesas por categoria</h2>
          </div>
          {donutSlices.length > 0 ? (
            <DonutChart
              slices={donutSlices.slice(0, 6)}
              centerTitle="Total"
              centerValue={formatBRL(summary.expense_cents)}
            />
          ) : (
            <div className="flex h-48 flex-col items-center justify-center text-center">
              <p className="text-sm font-medium text-slate-500">Nenhuma despesa registrada neste mês.</p>
              <Link href={`/transactions?month=${month}&new=1`} className="mt-2 text-sm font-semibold text-emerald-600 hover:text-emerald-700">
                Adicionar lançamento
              </Link>
            </div>
          )}
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-5">
        <div className="card min-w-0 p-5 lg:col-span-3">
          <div className="mb-4 flex items-center justify-between gap-2">
            <h2 className="min-w-0 text-base font-bold text-slate-900">Lançamentos recentes</h2>
            <Link href="/transactions" className="shrink-0 whitespace-nowrap text-sm font-semibold text-emerald-600 hover:text-emerald-700">
              Ver todos
            </Link>
          </div>
          {recent.length === 0 ? (
            <p className="py-6 text-center text-sm text-slate-500">
              Você ainda não registrou lançamentos.
            </p>
          ) : (
            <ul className="divide-y divide-slate-100">
              {recent.map((tx) => {
                const isTransfer = tx.type === "transfer";
                const positive = tx.type === "income";
                const color = tx.category_color ?? (isTransfer ? "#64748b" : "#94a3b8");
                return (
                  <li key={tx.id} className="flex items-center gap-3 py-3">
                    <span
                      className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-sm font-bold"
                      style={{ background: `${color}1a`, color }}
                    >
                      {isTransfer ? "⇄" : positive ? "↑" : "↓"}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold text-slate-800">{tx.description}</p>
                      <p className="truncate text-xs text-slate-500">
                        {formatDateBR(tx.date)} ·{" "}
                        {isTransfer
                          ? `${tx.account_name} → ${tx.transfer_account_name ?? "?"}`
                          : `${tx.account_name}${tx.category_name ? ` · ${tx.category_name}` : ""}`}
                      </p>
                    </div>
                    <span
                      className={`shrink-0 whitespace-nowrap text-right text-sm font-bold ${
                        positive ? "text-emerald-600" : isTransfer ? "text-slate-500" : "text-slate-800"
                      }`}
                    >
                      {positive ? "+" : isTransfer ? "" : "−"}
                      {formatBRL(tx.amount_cents)}
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        <div className="min-w-0 space-y-4 lg:col-span-2">
          <div className="card min-w-0 p-5">
            <div className="mb-4 flex items-center justify-between gap-2">
              <h2 className="min-w-0 text-base font-bold text-slate-900">Orçamentos do mês</h2>
              <Link href={`/budgets?month=${month}`} className="shrink-0 whitespace-nowrap text-sm font-semibold text-emerald-600 hover:text-emerald-700">
                Gerenciar
              </Link>
            </div>
            {budgets.length === 0 ? (
              <p className="text-sm text-slate-500">Nenhum orçamento definido para este mês.</p>
            ) : (
              <ul className="space-y-4">
                {budgets.slice(0, 4).map((b) => {
                  const pct = b.limit_cents > 0 ? Math.round((b.spent_cents / b.limit_cents) * 100) : 0;
                  return (
                    <li key={b.id} className="min-w-0">
                      <div className="mb-1.5 flex items-center justify-between gap-2 text-sm">
                        <span className="min-w-0 truncate font-medium text-slate-700">{b.category_name}</span>
                        <span className={`shrink-0 whitespace-nowrap text-xs font-semibold ${pct > 100 ? "text-rose-600" : "text-slate-500"}`}>
                          {pct}%
                        </span>
                      </div>
                      <ProgressBar value={b.spent_cents} max={b.limit_cents} color={b.category_color} />
                      <p className="mt-1.5 break-words text-xs text-slate-500">
                        {formatBRL(b.spent_cents)} de {formatBRL(b.limit_cents)}
                      </p>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>

          <div className="card min-w-0 p-5">
            <div className="mb-4 flex items-center justify-between gap-2">
              <h2 className="min-w-0 text-base font-bold text-slate-900">Metas</h2>
              <Link href="/goals" className="shrink-0 whitespace-nowrap text-sm font-semibold text-emerald-600 hover:text-emerald-700">
                Gerenciar
              </Link>
            </div>
            {goals.length === 0 ? (
              <p className="text-sm text-slate-500">Você ainda não criou metas financeiras.</p>
            ) : (
              <ul className="space-y-4">
                {goals.slice(0, 4).map((g) => {
                  const pct = Math.min(100, Math.round((g.saved_cents / g.target_cents) * 100));
                  return (
                    <li key={g.id} className="min-w-0">
                      <div className="mb-1.5 flex items-center justify-between gap-2 text-sm">
                        <span className="min-w-0 break-words font-medium text-slate-700">{g.name}</span>
                        <span className="shrink-0 whitespace-nowrap text-xs font-semibold text-slate-500">{pct}%</span>
                      </div>
                      <ProgressBar value={g.saved_cents} max={g.target_cents} color={g.color} />
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
