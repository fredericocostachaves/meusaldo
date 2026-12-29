"use client";

import { useActionState, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  saveTransactionAction,
  skipRecurringOccurrenceAction,
} from "@/app/finance-actions";
import { FormError, SubmitButton } from "@/components/ui";
import { formatCentsPlain, formatDateBR, todayISO } from "@/lib/format";
import { fallbackCategoryId } from "@/lib/import-categories";
import { parseBreakdownInstallment } from "@/lib/import-parse";
import { RECURRENCE_LABELS } from "@/lib/types";
import type { Account, ActionState, Category, Transaction, TxType } from "@/lib/types";

const initial: ActionState = {};
const MONTH_LABELS = ["Jan", "Fev", "Mar", "Abr", "Mai", "Jun", "Jul", "Ago", "Set", "Out", "Nov", "Dez"];
const TYPES: { value: TxType; label: string; active: string }[] = [
  { value: "expense", label: "Despesa", active: "bg-rose-500 text-white shadow-sm" },
  { value: "income", label: "Receita", active: "bg-emerald-500 text-white shadow-sm" },
  { value: "transfer", label: "Transferência", active: "bg-slate-700 text-white shadow-sm" },
];

export function TransactionForm({
  tx,
  accounts,
  categories,
  defaultMonth,
  onDone,
}: {
  tx: Transaction | null;
  accounts: Account[];
  categories: Category[];
  defaultMonth: string;
  onDone: () => void;
}) {
  const router = useRouter();
  const [state, formAction] = useActionState(saveTransactionAction, initial);
  const [type, setType] = useState<TxType>(tx?.type ?? "expense");
  const [recurrence, setRecurrence] = useState(tx?.recurrence ?? "");
  const [description, setDescription] = useState(tx?.description ?? "");
  const [skipMonths, setSkipMonths] = useState<number[]>(tx?.recurrence_skip_months ?? []);
  const [skipping, setSkipping] = useState(false);
  const installment =
    type === "expense" ? parseBreakdownInstallment(description) : null;

  useEffect(() => {
    if (state.ok) onDone();
  }, [state.ok, onDone]);

  const filteredCategories = categories.filter((c) => c.kind === type);
  const fallbackCategory = type === "transfer" ? null : fallbackCategoryId(categories, type);
  const activeAccounts = accounts.filter(
    (a) => !a.archived || a.id === tx?.account_id || a.id === tx?.transfer_account_id,
  );
  const today = todayISO();
  const defaultDate = tx?.date ?? (today.startsWith(defaultMonth) ? today : `${defaultMonth}-01`);

  async function handleSkip() {
    if (!tx) return;
    const message = tx.recurrence_parent_id
      ? `Pular a ocorrência de "${tx.description}" em ${formatDateBR(tx.date)}? Ela não será contabilizada neste mês e a série continuará nos meses seguintes.`
      : `Pular a ocorrência de "${tx.description}" em ${formatDateBR(tx.date)}? A série recorrente continuará a partir da próxima ocorrência.`;
    if (!window.confirm(message)) return;
    setSkipping(true);
    try {
      const formData = new FormData();
      formData.set("id", tx.id);
      await skipRecurringOccurrenceAction(formData);
      router.refresh();
      onDone();
    } finally {
      setSkipping(false);
    }
  }

  return (
    <form action={formAction} className="space-y-4">
      {tx && <input type="hidden" name="id" value={tx.id} />}
      <input type="hidden" name="type" value={type} />
      <FormError error={state.error} />

      <div className="grid grid-cols-3 gap-1.5 rounded-xl bg-slate-100 p-1">
        {TYPES.map((t) => (
          <button
            key={t.value}
            type="button"
            onClick={() => setType(t.value)}
            className={`cursor-pointer rounded-lg px-2 py-2 text-sm font-semibold transition ${
              type === t.value ? t.active : "text-slate-600 hover:bg-white/70"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label className="label" htmlFor="tx-amount">Valor (R$)</label>
          <input
            id="tx-amount"
            name="amount"
            required
            inputMode="decimal"
            placeholder="0,00"
            defaultValue={tx ? formatCentsPlain(tx.amount_cents) : ""}
            className="input text-lg font-bold"
          />
        </div>
        <div>
          <label className="label" htmlFor="tx-date">Data</label>
          <input id="tx-date" name="date" type="date" required defaultValue={defaultDate} className="input" />
        </div>
      </div>

      <div>
        <label className="label" htmlFor="tx-description">Descrição</label>
        <input
          id="tx-description"
          name="description"
          required
          maxLength={120}
          placeholder={type === "income" ? "Ex.: Salário de dezembro" : "Ex.: Supermercado"}
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          className="input"
        />
        {installment && (
          <p className="mt-1 text-xs text-violet-700">
            Compra parcelada detectada: parcela <strong>{installment.number}</strong> de{" "}
            <strong>{installment.total}</strong>.
            {installment.number < installment.total
              ? ` As parcelas ${installment.number + 1} a ${installment.total} serão geradas automaticamente.`
              : " Última parcela, nenhuma parcela futura será gerada."}
          </p>
        )}
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label className="label" htmlFor="tx-account">
            {type === "transfer" ? "Conta de origem" : "Conta"}
          </label>
          <select id="tx-account" name="account_id" required defaultValue={tx?.account_id ?? ""} className="input">
            <option value="" disabled>Selecione...</option>
            {activeAccounts.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}{a.type === "credit" ? " (cartão)" : ""}
              </option>
            ))}
          </select>
        </div>

        {type === "transfer" ? (
          <div>
            <label className="label" htmlFor="tx-transfer">Conta de destino</label>
            <select
              id="tx-transfer"
              name="transfer_account_id"
              required
              defaultValue={tx?.transfer_account_id ?? ""}
              className="input"
            >
              <option value="" disabled>Selecione...</option>
              {activeAccounts.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}{a.type === "credit" ? " (cartão)" : ""}
                </option>
              ))}
            </select>
          </div>
        ) : (
          <div>
            <label className="label" htmlFor="tx-category">Categoria</label>
            <select
              key={type}
              id="tx-category"
              name="category_id"
              defaultValue={
                tx && tx.type === type ? tx.category_id ?? fallbackCategory ?? "" : fallbackCategory ?? ""
              }
              className="input"
            >
              {!fallbackCategory && <option value="">Sem categoria</option>}
              {filteredCategories.map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
          </div>
        )}
      </div>

      {type !== "transfer" && (
        <div>
          <label className="label" htmlFor="tx-recurrence">Recorrência</label>
          <select
            id="tx-recurrence"
            name="recurrence"
            value={installment ? "" : recurrence}
            disabled={installment !== null}
            onChange={(e) => setRecurrence(e.target.value)}
            className="input disabled:cursor-not-allowed disabled:bg-slate-100"
          >
            <option value="">Não recorrente</option>
            {(Object.entries(RECURRENCE_LABELS) as [string, string][]).map(([value, label]) => (
              <option key={value} value={value}>{label}</option>
            ))}
          </select>
          <p className="mt-1 text-xs text-slate-500">
            Marque quando esta receita ou despesa se repete periodicamente.
          </p>
        </div>
      )}

      {type !== "transfer" && recurrence && !installment && (
        <div className="rounded-xl border border-slate-200 p-3">
          <p className="text-sm font-medium text-slate-700">Meses pulados da recorrência</p>
          <p className="mt-0.5 text-xs text-slate-500">
            Marque os meses em que este lançamento não deve ser gerado (ex.: janeiro, quando a
            matrícula cobre a parcela do mês seguinte).
          </p>
          <div className="mt-2 grid grid-cols-6 gap-1.5 sm:grid-cols-12">
            {MONTH_LABELS.map((label, index) => {
              const month = index + 1;
              const active = skipMonths.includes(month);
              return (
                <label
                  key={month}
                  className={`flex cursor-pointer items-center justify-center rounded-lg border px-1 py-1.5 text-xs font-medium transition ${
                    active
                      ? "border-amber-300 bg-amber-50 text-amber-800"
                      : "border-slate-200 bg-white text-slate-600 hover:border-amber-200"
                  }`}
                >
                  <input
                    type="checkbox"
                    name="skip_months"
                    value={month}
                    checked={active}
                    onChange={(e) =>
                      setSkipMonths(
                        e.target.checked
                          ? [...skipMonths, month].sort((a, b) => a - b)
                          : skipMonths.filter((m) => m !== month),
                      )
                    }
                    className="sr-only"
                  />
                  {label}
                </label>
              );
            })}
          </div>
        </div>
      )}

      <div>
        <label className="label" htmlFor="tx-notes">Observações (opcional)</label>
        <textarea
          id="tx-notes"
          name="notes"
          rows={2}
          placeholder="Detalhes adicionais sobre o lançamento"
          defaultValue={tx?.notes ?? ""}
          className="input resize-none"
        />
      </div>

      {tx && tx.recurrence && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-100 bg-amber-50 px-3 py-2.5">
          <div>
            <p className="text-sm font-semibold text-amber-800">Pular esta ocorrência</p>
            <p className="text-xs text-amber-700">
              Não contabiliza este mês; a série recorrente continua nos meses seguintes.
            </p>
          </div>
          <button
            type="button"
            onClick={handleSkip}
            disabled={skipping}
            className="btn-secondary btn-sm"
          >
            {skipping ? "Pulando..." : "Pular mês"}
          </button>
        </div>
      )}

      <div className="flex justify-end gap-2 pt-1">
        <button type="button" onClick={onDone} className="btn-secondary">Cancelar</button>
        <SubmitButton>{tx ? "Salvar alterações" : "Adicionar lançamento"}</SubmitButton>
      </div>
    </form>
  );
}
