"use client";

import { useActionState, useCallback, useEffect, useState } from "react";
import { deleteBudgetAction, saveBudgetAction } from "@/app/finance-actions";
import { ProgressBar } from "@/components/charts";
import { MonthPicker } from "@/components/MonthPicker";
import { DeleteButton, FormError, Modal, SubmitButton } from "@/components/ui";
import { formatBRL, formatCentsPlain, formatCurrencyTyping } from "@/lib/format";
import type { ActionState, Budget, Category } from "@/lib/types";

const initial: ActionState = {};

function BudgetForm({
  budget,
  month,
  categories,
  onDone,
}: {
  budget: Budget | null;
  month: string;
  categories: Category[];
  onDone: () => void;
}) {
  const [state, formAction] = useActionState(saveBudgetAction, initial);
  const [categoryId, setCategoryId] = useState(budget?.category_id ?? "");
  const categoryColor = categories.find((c) => c.id === categoryId)?.color ?? null;
  useEffect(() => {
    if (state.ok) onDone();
  }, [state.ok, onDone]);

  return (
    <form action={formAction} className="space-y-4">
      <input type="hidden" name="month" value={month} />
      <FormError error={state.error} />
      <div>
        <label className="label" htmlFor="bud-cat">Categoria de despesa</label>
        <div className="relative">
          <span
            aria-hidden
            className="pointer-events-none absolute left-3 top-1/2 h-2.5 w-2.5 -translate-y-1/2 rounded-full"
            style={{ background: categoryColor ?? "#cbd5e1" }}
          />
          <select
            id="bud-cat"
            name="category_id"
            required
            value={categoryId}
            onChange={(e) => setCategoryId(e.target.value)}
            className="input pl-7"
            style={
              categoryColor
                ? { borderColor: categoryColor, backgroundColor: `${categoryColor}14` }
                : undefined
            }
          >
            <option value="" disabled>Selecione...</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>{c.name}</option>
            ))}
          </select>
        </div>
      </div>
      <div>
        <label className="label" htmlFor="bud-limit">Limite mensal (R$)</label>
        <input
          id="bud-limit"
          name="limit"
          required
          inputMode="decimal"
          placeholder="0,00"
          defaultValue={budget ? formatCentsPlain(budget.limit_cents) : ""}
          onInput={(e) => {
            e.currentTarget.value = formatCurrencyTyping(e.currentTarget.value);
          }}
          className="input text-lg font-bold"
        />
      </div>
      <p className="rounded-xl bg-slate-50 px-3.5 py-2.5 text-xs text-slate-500">
        Se já existir um orçamento para esta categoria neste mês, o valor será atualizado.
      </p>
      <div className="flex justify-end gap-2 pt-1">
        <button type="button" onClick={onDone} className="btn-secondary">Cancelar</button>
        <SubmitButton>Salvar orçamento</SubmitButton>
      </div>
    </form>
  );
}

export function BudgetsView({
  month,
  budgets,
  categories,
}: {
  month: string;
  budgets: Budget[];
  categories: Category[];
}) {
  const [createOpen, setCreateOpen] = useState(false);
  const [editing, setEditing] = useState<Budget | null>(null);
  const closeCreate = useCallback(() => setCreateOpen(false), []);
  const closeEdit = useCallback(() => setEditing(null), []);

  const totalLimit = budgets.reduce((s, b) => s + b.limit_cents, 0);
  const totalSpent = budgets.reduce((s, b) => s + b.spent_cents, 0);
  const totalPct = totalLimit > 0 ? Math.round((totalSpent / totalLimit) * 100) : 0;

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight text-slate-900">Orçamentos</h1>
          <p className="mt-1 text-sm text-slate-500">Defina limites mensais de gastos por categoria.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <MonthPicker month={month} />
          <button type="button" onClick={() => setCreateOpen(true)} className="btn-primary text-sm">
            + Novo orçamento
          </button>
        </div>
      </div>

      <div className="card p-5">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">Total orçado no mês</p>
            <p className="mt-1 text-3xl font-extrabold tracking-tight text-slate-900">{formatBRL(totalLimit)}</p>
          </div>
          <div className="grid grid-cols-2 gap-6 text-sm">
            <div>
              <p className="text-xs text-slate-500">Gasto</p>
              <p className="font-bold text-slate-800">{formatBRL(totalSpent)}</p>
            </div>
            <div>
              <p className="text-xs text-slate-500">Disponível</p>
              <p className={`font-bold ${totalLimit - totalSpent < 0 ? "text-rose-600" : "text-emerald-600"}`}>
                {formatBRL(totalLimit - totalSpent)}
              </p>
            </div>
          </div>
        </div>
        <div className="mt-4">
          <ProgressBar value={totalSpent} max={totalLimit} color="#10b981" />
          <p className="mt-2 text-xs font-medium text-slate-500">{totalLimit > 0 ? `${totalPct}% do orçamento utilizado` : "Nenhum orçamento definido para este mês"}</p>
        </div>
      </div>

      {budgets.length === 0 ? (
        <div className="card flex flex-col items-center px-6 py-16 text-center">
          <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-slate-100 text-2xl">🎯</span>
          <p className="mt-4 font-semibold text-slate-800">Nenhum orçamento neste mês</p>
          <p className="mt-1 max-w-sm text-sm text-slate-500">
            Crie limites por categoria e acompanhe seus gastos em tempo real.
          </p>
          <button type="button" onClick={() => setCreateOpen(true)} className="btn-primary mt-5 text-sm">+ Novo orçamento</button>
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {budgets.map((b) => {
            const pct = b.limit_cents > 0 ? Math.round((b.spent_cents / b.limit_cents) * 100) : 0;
            const remaining = b.limit_cents - b.spent_cents;
            const badge =
              pct > 100 ? "bg-rose-100 text-rose-700" : pct >= 75 ? "bg-amber-100 text-amber-700" : "bg-emerald-100 text-emerald-700";
            return (
              <div key={b.id} className="card p-5">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex min-w-0 items-center gap-2.5">
                    <span className="h-3 w-3 shrink-0 rounded-full" style={{ background: b.category_color }} />
                    <p className="truncate text-base font-bold text-slate-900">{b.category_name}</p>
                  </div>
                  <span className={`badge shrink-0 ${badge}`}>{pct}%</span>
                </div>
                <p className="mt-4 text-2xl font-extrabold tracking-tight text-slate-900">
                  {formatBRL(b.spent_cents)}
                  <span className="ml-1 text-sm font-medium text-slate-400">de {formatBRL(b.limit_cents)}</span>
                </p>
                <div className="mt-3">
                  <ProgressBar value={b.spent_cents} max={b.limit_cents} color={b.category_color} />
                </div>
                <p className={`mt-2 text-xs font-medium ${remaining < 0 ? "text-rose-600" : "text-slate-500"}`}>
                  {remaining < 0 ? `Excedeu em ${formatBRL(-remaining)}` : `Restam ${formatBRL(remaining)}`}
                </p>
                <div className="mt-4 flex items-center gap-2 border-t border-slate-100 pt-4">
                  <button type="button" onClick={() => setEditing(b)} className="btn-secondary btn-sm">Editar</button>
                  <DeleteButton
                    action={deleteBudgetAction}
                    id={b.id}
                    confirmText={`Remover o orçamento de "${b.category_name}"?`}
                    label="Remover"
                  />
                </div>
              </div>
            );
          })}
        </div>
      )}

      <Modal open={createOpen} onClose={closeCreate} title="Novo orçamento">
        <BudgetForm month={month} budget={null} categories={categories} onDone={closeCreate} />
      </Modal>
      <Modal open={editing !== null} onClose={closeEdit} title="Editar orçamento">
        {editing && <BudgetForm month={month} budget={editing} categories={categories} onDone={closeEdit} />}
      </Modal>
    </div>
  );
}
