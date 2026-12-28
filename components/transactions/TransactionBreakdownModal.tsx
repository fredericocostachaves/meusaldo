"use client";

import { useActionState, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  deleteBreakdownItemAction,
  saveBreakdownItemAction,
} from "@/app/finance-actions";
import { DeleteButton, FormError, Modal, SubmitButton } from "@/components/ui";
import { formatBRL, formatDateBR } from "@/lib/format";
import type {
  ActionState,
  BreakdownKind,
  Category,
  Transaction,
  TransactionBreakdownItem,
} from "@/lib/types";

const initial: ActionState = {};

export function TransactionBreakdownModal({
  open,
  onClose,
  tx,
  items,
  categories,
}: {
  open: boolean;
  onClose: () => void;
  tx: Transaction | null;
  items: TransactionBreakdownItem[];
  categories: Category[];
}) {
  const router = useRouter();
  const [state, formAction] = useActionState(saveBreakdownItemAction, initial);
  const [kind, setKind] = useState<BreakdownKind>("deduction");
  const [frequency, setFrequency] = useState<"monthly" | "annual">("monthly");
  const [isInstallment, setIsInstallment] = useState(false);
  const [endDate, setEndDate] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [description, setDescription] = useState("");
  const [amount, setAmount] = useState("");
  const [categoryId, setCategoryId] = useState("");

  useEffect(() => {
    if (state.ok) {
      router.refresh();
      setEditingId(null);
      setDescription("");
      setAmount("");
      setCategoryId("");
      setFrequency("monthly");
      setIsInstallment(false);
      setEndDate("");
    }
  }, [state, router]);

  useEffect(() => {
    if (!open) {
      setEditingId(null);
      setDescription("");
      setAmount("");
      setCategoryId("");
      setKind("deduction");
      setFrequency("monthly");
      setIsInstallment(false);
      setEndDate("");
    }
  }, [open]);

  if (!tx) return null;

  const earnings = items.filter((item) => item.kind === "earning");
  const deductions = items.filter((item) => item.kind === "deduction");
  const earningsTotal = earnings.reduce((sum, item) => sum + item.amount_cents, 0);
  const deductionsTotal = deductions.reduce((sum, item) => sum + item.amount_cents, 0);
  const annualEarnings = earnings
    .filter((item) => item.frequency === "annual")
    .reduce((sum, item) => sum + item.amount_cents, 0);
  const annualDeductions = deductions
    .filter((item) => item.frequency === "annual")
    .reduce((sum, item) => sum + item.amount_cents, 0);
  const computedNet = earningsTotal - deductionsTotal;
  const hasBreakdown = items.length > 0;
  const difference = computedNet - tx.amount_cents;
  const deductionPct =
    earningsTotal > 0
      ? Math.round((deductionsTotal / earningsTotal) * 100)
      : tx.amount_cents + deductionsTotal > 0
        ? Math.round((deductionsTotal / (tx.amount_cents + deductionsTotal)) * 100)
        : 0;
  const expenseCategories = categories.filter((c) => c.kind === "expense");
  const editingItem = items.find((item) => item.id === editingId) ?? null;
  const editingChild = Boolean(editingItem?.installment_parent_id);

  function startEdit(item: TransactionBreakdownItem) {
    setEditingId(item.id);
    setKind(item.kind);
    setDescription(item.description);
    setAmount((item.amount_cents / 100).toFixed(2).replace(".", ","));
    setCategoryId(item.category_id ?? "");
    setFrequency(item.frequency);
    setIsInstallment(
      item.installment_number != null && item.installment_parent_id == null,
    );
    setEndDate(item.installment_end_date ?? "");
  }

  function resetForm() {
    setEditingId(null);
    setDescription("");
    setAmount("");
    setCategoryId("");
    setKind("deduction");
    setFrequency("monthly");
    setIsInstallment(false);
    setEndDate("");
  }

  function renderInstallmentBadge(item: TransactionBreakdownItem) {
    if (item.installment_number == null || item.installment_total == null) return null;
    const endLabel = item.installment_end_date
      ? ` até ${formatDateBR(item.installment_end_date)}`
      : "";
    return (
      <span
        title={`Item parcelado — parcela ${item.installment_number} de ${item.installment_total}${endLabel}`}
        className="ml-1.5 inline-flex rounded bg-violet-100 px-1.5 py-0.5 text-[10px] font-semibold text-violet-700"
      >
        Parcelada {item.installment_number}/{item.installment_total}
      </span>
    );
  }

  return (
    <Modal open={open} onClose={onClose} title="Detalhar receita" wide>
      <div className="space-y-4">
        <div className="rounded-xl bg-slate-50 px-4 py-3 text-sm">
          <p className="font-semibold text-slate-800">{tx.description}</p>
          <p className="mt-0.5 text-xs text-slate-500">
            {tx.account_name}
            {tx.category_name ? ` · ${tx.category_name}` : ""}
          </p>
          <p className="mt-2 text-xs text-slate-600">
            Valor creditado: <strong className="text-slate-900">{formatBRL(tx.amount_cents)}</strong>
          </p>
        </div>

        {hasBreakdown && (
          <div className="grid gap-2 sm:grid-cols-4">
            <div className="rounded-xl border border-emerald-100 bg-emerald-50 px-3 py-2.5">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-emerald-700">Proventos</p>
              <p className="mt-1 text-lg font-bold text-emerald-700">{formatBRL(earningsTotal)}</p>
              {annualEarnings > 0 && (
                <p className="text-[11px] text-emerald-700">Anuais: {formatBRL(annualEarnings)}</p>
              )}
            </div>
            <div className="rounded-xl border border-rose-100 bg-rose-50 px-3 py-2.5">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-rose-700">Descontos</p>
              <p className="mt-1 text-lg font-bold text-rose-700">{formatBRL(deductionsTotal)}</p>
              <p className="text-[11px] text-rose-600">
                {deductionPct}% dos proventos
                {annualDeductions > 0 ? ` · anuais: ${formatBRL(annualDeductions)}` : ""}
              </p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white px-3 py-2.5">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Líquido calculado</p>
              <p className={`mt-1 text-lg font-bold ${difference === 0 ? "text-slate-900" : "text-amber-700"}`}>
                {hasBreakdown ? formatBRL(computedNet) : "—"}
              </p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white px-3 py-2.5">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Diferença</p>
              <p className={`mt-1 text-lg font-bold ${difference === 0 ? "text-slate-900" : "text-amber-700"}`}>
                {hasBreakdown ? formatBRL(difference) : "—"}
              </p>
            </div>
          </div>
        )}

        {hasBreakdown && (
          <div className="space-y-1">
            <div className="flex h-2.5 w-full overflow-hidden rounded-full bg-slate-100">
              {earningsTotal > 0 && (
                <>
                  <div
                    className="bg-emerald-500"
                    style={{ width: `${Math.max(0, ((earningsTotal - deductionsTotal) / earningsTotal) * 100)}%` }}
                  />
                  <div
                    className="bg-rose-400"
                    style={{ width: `${Math.min(100, (deductionsTotal / earningsTotal) * 100)}%` }}
                  />
                </>
              )}
            </div>
            {difference !== 0 && (
              <p className="text-xs text-amber-700">
                A soma dos componentes difere do valor creditado. Ajuste os itens para refletir a composição real da receita.
              </p>
            )}
          </div>
        )}

        {hasBreakdown ? (
          <div className="space-y-3">
            {earnings.length > 0 && (
              <div>
                <p className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-emerald-700">Proventos</p>
                <ul className="space-y-1.5">
                  {earnings.map((item) => (
                    <li key={item.id} className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm">
                      <span className="min-w-0 break-words text-slate-700">
                        {item.description}
                        {item.frequency === "annual" && (
                          <span className="ml-1.5 inline-flex rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-700">
                            Anual
                          </span>
                        )}
                        {renderInstallmentBadge(item)}
                      </span>
                      <span className="shrink-0 font-semibold text-emerald-700">+{formatBRL(item.amount_cents)}</span>
                      <div className="flex shrink-0 items-center gap-1.5">
                        <button type="button" onClick={() => startEdit(item)} className="btn-secondary btn-sm">Editar</button>
                        <DeleteButton
                          action={deleteBreakdownItemAction}
                          id={item.id}
                          confirmText={`Excluir o item "${item.description}"?`}
                        />
                      </div>
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {deductions.length > 0 && (
              <div>
                <p className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-rose-700">Descontos</p>
                <ul className="space-y-1.5">
                  {deductions.map((item) => (
                    <li key={item.id} className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm">
                      <div className="min-w-0">
                        <p className="break-words text-slate-700">
                          {item.description}
                          {item.frequency === "annual" && (
                            <span className="ml-1.5 inline-flex rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-700">
                              Anual
                            </span>
                          )}
                          {renderInstallmentBadge(item)}
                        </p>
                        {item.installment_end_date && (
                          <p className="text-xs text-slate-500">
                            Parcelado até {formatDateBR(item.installment_end_date)}
                          </p>
                        )}
                        {item.category_name && (
                          <p className="text-xs text-slate-500">{item.category_name}</p>
                        )}
                      </div>
                      <span className="shrink-0 font-semibold text-rose-700">−{formatBRL(item.amount_cents)}</span>
                      <div className="flex shrink-0 items-center gap-1.5">
                        <button type="button" onClick={() => startEdit(item)} className="btn-secondary btn-sm">Editar</button>
                        <DeleteButton
                          action={deleteBreakdownItemAction}
                          id={item.id}
                          confirmText={`Excluir o item "${item.description}"?`}
                        />
                      </div>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        ) : (
          <p className="rounded-xl border border-dashed border-slate-200 bg-slate-50 px-4 py-6 text-center text-sm text-slate-500">
            Nenhum detalhamento ainda. Adicione proventos e descontos para entender o que reduz o valor líquido.
          </p>
        )}

        <form action={formAction} className="space-y-3 rounded-xl border border-slate-200 p-4">
          {editingId && <input type="hidden" name="id" value={editingId} />}
          <input type="hidden" name="transaction_id" value={tx.id} />
          <input type="hidden" name="kind" value={kind} />
          <input type="hidden" name="frequency" value={frequency} />
          <FormError error={state.error} />
          <div className="grid grid-cols-2 gap-1.5 rounded-xl bg-slate-100 p-1">
            <button
              type="button"
              onClick={() => setKind("earning")}
              className={`cursor-pointer rounded-lg px-2 py-2 text-sm font-semibold transition ${
                kind === "earning" ? "bg-emerald-500 text-white shadow-sm" : "text-slate-600 hover:bg-white/70"
              }`}
            >
              Provento
            </button>
            <button
              type="button"
              onClick={() => setKind("deduction")}
              className={`cursor-pointer rounded-lg px-2 py-2 text-sm font-semibold transition ${
                kind === "deduction" ? "bg-rose-500 text-white shadow-sm" : "text-slate-600 hover:bg-white/70"
              }`}
            >
              Desconto
            </button>
          </div>
          <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_140px]">
            <div>
              <label className="label" htmlFor="breakdown-description">Descrição</label>
              <input
                id="breakdown-description"
                name="description"
                required
                maxLength={120}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder={kind === "earning" ? "Ex.: Salário base" : "Ex.: INSS"}
                className="input"
              />
            </div>
            <div>
              <label className="label" htmlFor="breakdown-amount">Valor (R$)</label>
              <input
                id="breakdown-amount"
                name="amount"
                required
                inputMode="decimal"
                placeholder="0,00"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                className="input"
              />
            </div>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="label" htmlFor="breakdown-frequency">Periodicidade</label>
              <select
                id="breakdown-frequency"
                value={frequency}
                disabled={isInstallment}
                onChange={(e) => setFrequency(e.target.value === "annual" ? "annual" : "monthly")}
                className="input disabled:cursor-not-allowed disabled:bg-slate-100"
              >
                <option value="monthly">Mensal</option>
                <option value="annual">Anual (ex.: férias)</option>
              </select>
            </div>
            {kind === "deduction" && (
              <div>
                <label className="label" htmlFor="breakdown-category">Categoria do desconto</label>
                <select
                  id="breakdown-category"
                  name="category_id"
                  value={categoryId}
                  onChange={(e) => setCategoryId(e.target.value)}
                  className="input"
                >
                  <option value="">Sem categoria</option>
                  {expenseCategories.map((c) => (
                    <option key={c.id} value={c.id}>{c.name}</option>
                  ))}
                </select>
              </div>
            )}
          </div>
          {editingChild ? (
            <p className="rounded-xl bg-slate-50 px-3 py-2 text-xs text-slate-600">
              Parcela {editingItem?.installment_number} de {editingItem?.installment_total} de um item parcelado.
              Edite a 1ª parcela para alterar as demais parcelas.
            </p>
          ) : (
            <div className="space-y-3">
              <label className="flex cursor-pointer items-center gap-2 text-sm font-medium text-slate-700">
                <input
                  type="checkbox"
                  checked={isInstallment}
                  onChange={(e) => {
                    setIsInstallment(e.target.checked);
                    if (e.target.checked) {
                      setFrequency("monthly");
                    } else {
                      setEndDate("");
                    }
                  }}
                  className="h-4 w-4 cursor-pointer rounded border-slate-300 accent-emerald-600"
                />
                Parcelar (gerar próximas parcelas)
              </label>
              {isInstallment && (
                <div>
                  <label className="label" htmlFor="breakdown-end-date">Data fim (última parcela)</label>
                  <input
                    id="breakdown-end-date"
                    name="installment_end_date"
                    type="date"
                    required
                    min={tx.date}
                    value={endDate}
                    onChange={(e) => setEndDate(e.target.value)}
                    className="input"
                  />
                  <p className="mt-1 text-xs text-slate-500">
                    As demais parcelas serão criadas automaticamente nas receitas dos meses seguintes.
                  </p>
                </div>
              )}
            </div>
          )}
          <div className="flex justify-end gap-2">
            {editingId && (
              <button type="button" onClick={resetForm} className="btn-secondary text-sm">Cancelar edição</button>
            )}
            <SubmitButton className="btn-primary text-sm">
              {editingId ? "Salvar item" : "Adicionar item"}
            </SubmitButton>
          </div>
        </form>
      </div>
    </Modal>
  );
}
