import { BarChart, DonutChart } from "@/components/charts";
import { MonthPicker } from "@/components/MonthPicker";
import { requireUser } from "@/lib/auth";
import {
  getAccounts,
  getCategoryTotals,
  getMonthlySeries,
  getPeriodSummary,
} from "@/lib/data";
import {
  currentMonth,
  formatBRL,
  isValidMonth,
  lastMonths,
  monthLabel,
  monthShortLabel,
} from "@/lib/format";

export const metadata = { title: "Relatórios" };

export default async function ReportsPage({
  searchParams,
}: {
  searchParams: Promise<{ month?: string }>;
}) {
  const user = await requireUser();
  const params = await searchParams;
  const month = isValidMonth(params.month) ? params.month : currentMonth();
  const months = lastMonths(12, month);

  const [summary, series, expenseCats, incomeCats, accounts] = await Promise.all([
    getPeriodSummary(user.id, month),
    getMonthlySeries(user.id, months),
    getCategoryTotals(user.id, "expense", month),
    getCategoryTotals(user.id, "income", month),
    getAccounts(user.id),
  ]);

  const result = summary.income_cents - summary.expense_cents;
  const savingsRate = summary.income_cents > 0 ? Math.round((result / summary.income_cents) * 100) : 0;
  const totalIncome12 = series.reduce((s, p) => s + p.income_cents, 0);
  const totalExpense12 = series.reduce((s, p) => s + p.expense_cents, 0);
  const avgExpense = Math.round(totalExpense12 / Math.max(1, series.length));
  const activeAccounts = accounts.filter((a) => !a.archived);
  const totalBalance = activeAccounts
    .filter((a) => a.type !== "credit")
    .reduce((s, a) => s + a.balance_cents, 0);

  const cards = [
    { label: "Receitas", value: formatBRL(summary.income_cents), className: "text-emerald-600" },
    { label: "Despesas", value: formatBRL(summary.expense_cents), className: "text-rose-600" },
    { label: "Resultado", value: formatBRL(result), className: result >= 0 ? "text-emerald-600" : "text-rose-600" },
    { label: "Taxa de poupança", value: `${savingsRate}%`, className: "text-violet-600" },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight text-slate-900">Relatórios</h1>
          <p className="mt-1 text-sm text-slate-500">Analise sua evolução financeira ao longo do tempo.</p>
        </div>
        <MonthPicker month={month} />
      </div>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {cards.map((card) => (
          <div key={card.label} className="card p-5">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">{card.label}</p>
            <p className={`mt-2 text-2xl font-extrabold tracking-tight ${card.className}`}>{card.value}</p>
            <p className="mt-2 text-xs text-slate-500">{monthLabel(month)}</p>
          </div>
        ))}
      </div>

      <div className="card p-5">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-bold text-slate-900">Receitas x Despesas — últimos 12 meses</h2>
          <div className="flex gap-4 text-xs font-medium text-slate-500">
            <span>Receitas: <strong className="text-emerald-600">{formatBRL(totalIncome12)}</strong></span>
            <span>Despesas: <strong className="text-rose-600">{formatBRL(totalExpense12)}</strong></span>
            <span className="hidden sm:inline">Média mensal de gastos: <strong className="text-slate-700">{formatBRL(avgExpense)}</strong></span>
          </div>
        </div>
        <BarChart
          height={250}
          data={series.map((p) => ({
            label: monthShortLabel(p.month),
            income: p.income_cents,
            expense: p.expense_cents,
          }))}
        />
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <div className="card p-5">
          <h2 className="mb-4 text-base font-bold text-slate-900">Despesas por categoria</h2>
          {expenseCats.length > 0 ? (
            <DonutChart
              slices={expenseCats.map((c) => ({
                label: c.category_name,
                value: c.total_cents,
                color: c.category_color,
                href: `/transactions?month=${month}&type=expense&category=${encodeURIComponent(c.category_id ?? "__none__")}`,
              }))}
              centerTitle="Total"
              centerValue={formatBRL(summary.expense_cents)}
              size={190}
            />
          ) : (
            <p className="py-12 text-center text-sm text-slate-500">Nenhuma despesa registrada neste mês.</p>
          )}
        </div>
        <div className="card p-5">
          <h2 className="mb-4 text-base font-bold text-slate-900">Receitas por categoria</h2>
          {incomeCats.length > 0 ? (
            <DonutChart
              slices={incomeCats.map((c) => ({
                label: c.category_name,
                value: c.total_cents,
                color: c.category_color,
                href: `/transactions?month=${month}&type=income&category=${encodeURIComponent(c.category_id ?? "__none__")}`,
              }))}
              centerTitle="Total"
              centerValue={formatBRL(summary.income_cents)}
              size={190}
            />
          ) : (
            <p className="py-12 text-center text-sm text-slate-500">Nenhuma receita registrada neste mês.</p>
          )}
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-5">
        <div className="card overflow-hidden lg:col-span-3">
          <div className="border-b border-slate-100 px-5 py-4">
            <h2 className="text-base font-bold text-slate-900">Resumo mensal</h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-100 text-left text-xs uppercase tracking-wide text-slate-400">
                  <th className="px-5 py-3 font-semibold">Mês</th>
                  <th className="px-4 py-3 text-right font-semibold">Receitas</th>
                  <th className="px-4 py-3 text-right font-semibold">Despesas</th>
                  <th className="px-4 py-3 text-right font-semibold">Resultado</th>
                  <th className="px-5 py-3 text-right font-semibold">Poupança</th>
                </tr>
              </thead>
              <tbody>
                {[...series].reverse().map((p) => {
                  const r = p.income_cents - p.expense_cents;
                  const rate = p.income_cents > 0 ? Math.round((r / p.income_cents) * 100) : 0;
                  return (
                    <tr key={p.month} className="border-b border-slate-50 last:border-0">
                      <td className="whitespace-nowrap px-5 py-3 font-medium capitalize text-slate-700">{monthShortLabel(p.month)}</td>
                      <td className="whitespace-nowrap px-4 py-3 text-right text-emerald-600">{formatBRL(p.income_cents)}</td>
                      <td className="whitespace-nowrap px-4 py-3 text-right text-rose-600">{formatBRL(p.expense_cents)}</td>
                      <td className={`whitespace-nowrap px-4 py-3 text-right font-semibold ${r >= 0 ? "text-slate-800" : "text-rose-600"}`}>{formatBRL(r)}</td>
                      <td className="whitespace-nowrap px-5 py-3 text-right text-slate-500">{rate}%</td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot>
                <tr className="border-t border-slate-200 bg-slate-50/70 font-bold text-slate-800">
                  <td className="px-5 py-3">Total</td>
                  <td className="whitespace-nowrap px-4 py-3 text-right text-emerald-600">{formatBRL(totalIncome12)}</td>
                  <td className="whitespace-nowrap px-4 py-3 text-right text-rose-600">{formatBRL(totalExpense12)}</td>
                  <td className="whitespace-nowrap px-4 py-3 text-right">{formatBRL(totalIncome12 - totalExpense12)}</td>
                  <td className="px-5 py-3" />
                </tr>
              </tfoot>
            </table>
          </div>
        </div>

        <div className="card p-5 lg:col-span-2">
          <h2 className="text-base font-bold text-slate-900">Saldos por conta</h2>
          <p className="mt-1 text-xs text-slate-500">Saldo total: <strong className="text-slate-700">{formatBRL(totalBalance)}</strong></p>
          {activeAccounts.length === 0 ? (
            <p className="py-10 text-center text-sm text-slate-500">Nenhuma conta ativa.</p>
          ) : (
            <ul className="mt-4 space-y-4">
              {activeAccounts.map((a) => {
                const share = totalBalance > 0 ? Math.max(0, Math.min(100, Math.round((a.balance_cents / totalBalance) * 100))) : 0;
                return (
                  <li key={a.id}>
                    <div className="mb-1.5 flex items-center justify-between gap-3 text-sm">
                      <span className="flex min-w-0 items-center gap-2">
                        <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: a.color }} />
                        <span className="truncate font-medium text-slate-700">{a.name}</span>
                      </span>
                      <span className="shrink-0 font-semibold text-slate-800">{formatBRL(a.balance_cents)}</span>
                    </div>
                    <div className="h-2 overflow-hidden rounded-full bg-slate-100">
                      <div className="h-full rounded-full" style={{ width: `${share}%`, background: a.color }} />
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}
