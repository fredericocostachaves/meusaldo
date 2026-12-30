"use client";

import { useCallback, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import {
  deleteTransactionAction,
  skipRecurringOccurrenceAction,
} from "@/app/finance-actions";
import { MonthPicker } from "@/components/MonthPicker";
import { DeleteButton, Modal } from "@/components/ui";
import { ImportModal } from "@/components/transactions/ImportModal";
import { TransactionBreakdownModal } from "@/components/transactions/TransactionBreakdownModal";
import { TransactionForm } from "@/components/transactions/TransactionForm";
import { formatBRL, formatDateBR } from "@/lib/format";
import { splitDescriptionDetails } from "@/lib/import-parse";
import { RECURRENCE_LABELS } from "@/lib/types";
import type { Account, Category, Transaction, TransactionBreakdownItem } from "@/lib/types";
import type { CategoryHistory } from "@/lib/data";

export type TransactionFiltersUI = {
  month: string;
  type?: string;
  account?: string;
  category?: string;
  q?: string;
  sort?: string;
  dir?: string;
};

const SORT_OPTIONS: { value: string; label: string; defaultDir: "asc" | "desc" }[] = [
  { value: "date", label: "Data", defaultDir: "desc" },
  { value: "amount", label: "Valor", defaultDir: "desc" },
  { value: "description", label: "Descrição", defaultDir: "asc" },
  { value: "category", label: "Categoria", defaultDir: "asc" },
  { value: "account", label: "Conta", defaultDir: "asc" },
  { value: "type", label: "Tipo", defaultDir: "asc" },
];

export function TransactionsView({
  month,
  filters,
  transactions,
  accounts,
  categories,
  categoryHistory,
  breakdownByTxId = {},
  breakdownSourceByItemId = {},
  openNew = false,
}: {
  month: string;
  filters: TransactionFiltersUI;
  transactions: Transaction[];
  accounts: Account[];
  categories: Category[];
  categoryHistory?: CategoryHistory;
  breakdownByTxId?: Record<string, TransactionBreakdownItem[]>;
  breakdownSourceByItemId?: Record<string, Transaction>;
  openNew?: boolean;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const [createOpen, setCreateOpen] = useState(openNew);
  const [importOpen, setImportOpen] = useState(false);
  const [editing, setEditing] = useState<Transaction | null>(null);
  const [breakdownTx, setBreakdownTx] = useState<Transaction | null>(null);
  const closeCreate = useCallback(() => setCreateOpen(false), []);
  const closeImport = useCallback(() => setImportOpen(false), []);
  const closeEdit = useCallback(() => setEditing(null), []);
  const closeBreakdown = useCallback(() => setBreakdownTx(null), []);

  function openEdit(tx: Transaction) {
    if (tx.breakdown_item_id) {
      const source = breakdownSourceByItemId[tx.breakdown_item_id];
      if (source) setBreakdownTx(source);
      return;
    }
    setEditing(tx);
  }

  function pushFilters(next: Partial<TransactionFiltersUI>) {
    const merged = { ...filters, ...next };
    const search = new URLSearchParams();
    search.set("month", month);
    for (const [key, value] of Object.entries(merged)) {
      if (value && key !== "month") search.set(key, value);
    }
    router.push(`${pathname}?${search.toString()}`);
  }

  const deductionExpense = transactions
    .filter((t) => t.type === "expense" && t.exclude_from_balance)
    .reduce((s, t) => s + t.amount_cents, 0);
  const income =
    transactions.filter((t) => t.type === "income").reduce((s, t) => s + t.amount_cents, 0) +
    deductionExpense;
  const expense = transactions.filter((t) => t.type === "expense").reduce((s, t) => s + t.amount_cents, 0);
  const activeSort = filters.sort ?? "date";
  const activeDir = filters.dir === "asc" ? "asc" : "desc";

  function changeSort(value: string, defaultDir: "asc" | "desc") {
    if (activeSort === value) {
      pushFilters({
        sort: value,
        dir: activeDir === "asc" ? "desc" : "asc",
      });
    } else {
      pushFilters({ sort: value, dir: defaultDir });
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight text-slate-900">Lançamentos</h1>
          <p className="mt-1 text-sm text-slate-500">Registre e acompanhe todas as movimentações.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <MonthPicker month={month} params={filters} />
          <button type="button" onClick={() => setImportOpen(true)} className="btn-secondary text-sm">
            Importar
          </button>
          <button type="button" onClick={() => setCreateOpen(true)} className="btn-primary text-sm">
            + Novo lançamento
          </button>
        </div>
      </div>

      <div className="card p-4">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <select
            aria-label="Tipo"
            value={filters.type ?? ""}
            onChange={(e) =>
              pushFilters({
                type: e.target.value,
                account: "",
                category: "",
                q: "",
              })
            }
            className="input"
          >
            <option value="">Todos os tipos</option>
            <option value="income">Receitas</option>
            <option value="expense">Despesas</option>
            <option value="transfer">Transferências</option>
          </select>
          <select
            aria-label="Conta"
            value={filters.account ?? ""}
            onChange={(e) => pushFilters({ account: e.target.value })}
            className="input"
          >
            <option value="">Todas as contas</option>
            {accounts.map((a) => (
              <option key={a.id} value={a.id}>{a.name}</option>
            ))}
          </select>
          <div className="relative">
            <span
              aria-hidden
              className="pointer-events-none absolute left-3 top-1/2 h-2.5 w-2.5 -translate-y-1/2 rounded-full"
              style={{
                background:
                  categories.find((c) => c.id === filters.category)?.color ?? "#cbd5e1",
              }}
            />
            <select
              aria-label="Categoria"
              value={filters.category ?? ""}
              onChange={(e) => pushFilters({ category: e.target.value })}
              className="input pl-7"
              style={
                categories.find((c) => c.id === filters.category)?.color
                  ? {
                      borderColor: categories.find((c) => c.id === filters.category)!.color,
                      backgroundColor: `${categories.find((c) => c.id === filters.category)!.color}14`,
                    }
                  : undefined
              }
            >
              <option value="">Todas as categorias</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>{c.name} ({c.kind === "income" ? "receita" : "despesa"})</option>
              ))}
            </select>
          </div>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const value = new FormData(e.currentTarget).get("q");
              pushFilters({ q: String(value ?? "") });
            }}
            className="flex gap-2"
          >
            <input
              key={filters.q ?? ""}
              name="q"
              defaultValue={filters.q ?? ""}
              placeholder="Buscar descrição..."
              className="input"
            />
            <button type="submit" className="btn-secondary px-3" aria-label="Buscar">🔍</button>
          </form>
        </div>
        <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-1 border-t border-slate-100 pt-3 text-sm">
          <span className="text-slate-500">{transactions.length} lançamento(s)</span>
          <span className="font-semibold text-emerald-600">Receitas: {formatBRL(income)}</span>
          <span className="font-semibold text-rose-600">Despesas: {formatBRL(expense)}</span>
          <span className="font-semibold text-slate-700">Resultado: {formatBRL(income - expense)}</span>
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-1.5 border-t border-slate-100 pt-3">
          <span className="mr-1 text-xs font-semibold uppercase tracking-wide text-slate-400">Ordenar por</span>
          {SORT_OPTIONS.map((option) => {
            const active = activeSort === option.value;
            return (
              <button
                key={option.value}
                type="button"
                onClick={() => changeSort(option.value, option.defaultDir)}
                aria-pressed={active}
                title={
                  active
                    ? `Inverter ordem de ${option.label}`
                    : `Ordenar por ${option.label}`
                }
                className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-medium transition ${
                  active
                    ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                    : "border-slate-200 bg-white text-slate-600 hover:border-emerald-200 hover:text-emerald-700"
                }`}
              >
                {option.label}
                {active && (
                  <span aria-hidden="true">{activeDir === "asc" ? "↑" : "↓"}</span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      <div className="card overflow-hidden">
        {transactions.length === 0 ? (
          <div className="flex flex-col items-center justify-center px-6 py-16 text-center">
            <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-slate-100 text-2xl">🧾</span>
            <p className="mt-4 font-semibold text-slate-800">Nenhum lançamento encontrado</p>
            <p className="mt-1 max-w-sm text-sm text-slate-500">
              Ajuste os filtros ou registre um novo lançamento para começar.
            </p>
            <button type="button" onClick={() => setCreateOpen(true)} className="btn-primary mt-5 text-sm">
              + Novo lançamento
            </button>
          </div>
        ) : (
          <ul className="divide-y divide-slate-100">
            {transactions.map((tx) => {
              const isTransfer = tx.type === "transfer";
              const positive = tx.type === "income";
              const color = tx.category_color ?? (isTransfer ? "#64748b" : "#94a3b8");
              const installment = tx.type === "expense" ? splitDescriptionDetails(tx.description) : null;
              const hasInstallment = Boolean(
                installment?.installmentNumber && installment?.installmentTotal,
              );
              const displayDescription = hasInstallment
                ? tx.description
                    .replace(/(?:^|\s)\(?\d{1,3}\s*(?:DE|\/)\s*\d{1,3}\)?(?=\s|$)\s*/i, " ")
                    .replace(/\s+/g, " ")
                    .trim() || tx.description
                : tx.description;
              return (
                <li key={tx.id} className="flex flex-wrap items-center gap-3 px-4 py-3.5 transition hover:bg-slate-50/70 sm:px-5">
                  <span
                    className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-base font-bold"
                    style={{ background: `${color}1a`, color }}
                  >
                    {isTransfer ? "⇄" : positive ? "↑" : "↓"}
                  </span>
                  <div className="min-w-0 flex-1 basis-40">
                    <p className="flex min-w-0 flex-wrap items-center gap-1.5 text-sm font-semibold text-slate-800">
                      <span className="truncate">{displayDescription}</span>
                      {hasInstallment && installment?.installmentNumber && installment.installmentTotal && (
                        <span
                          title={`Compra parcelada — parcela ${installment.installmentNumber} de ${installment.installmentTotal}`}
                          className="inline-flex shrink-0 items-center rounded bg-violet-100 px-1.5 py-0.5 text-[10px] font-semibold text-violet-700"
                        >
                          Parcelada {installment.installmentNumber}/{installment.installmentTotal}
                        </span>
                      )}
                      {tx.recurrence && (
                        <span
                          title={`Receita/despesa recorrente (${RECURRENCE_LABELS[tx.recurrence].toLowerCase()})`}
                          className="inline-flex shrink-0 items-center gap-1 rounded bg-sky-100 px-1.5 py-0.5 text-[10px] font-semibold text-sky-700"
                        >
                          ↻ {RECURRENCE_LABELS[tx.recurrence]}
                        </span>
                      )}
                      {positive && breakdownByTxId[tx.id]?.length > 0 && (
                        <span
                          title="Receita detalhada com proventos e descontos"
                          className="inline-flex shrink-0 items-center rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-700"
                        >
                          Detalhada
                        </span>
                      )}
                      {tx.breakdown_item_id && (
                        <span
                          title="Despesa gerada pelo detalhamento de uma receita. Não altera o saldo da conta."
                          className="inline-flex shrink-0 items-center rounded bg-rose-100 px-1.5 py-0.5 text-[10px] font-semibold text-rose-700"
                        >
                          Desconto do contracheque
                        </span>
                      )}
                    </p>
                    <p className="truncate text-xs text-slate-500">
                      {tx.account_name}
                      {isTransfer
                        ? ` → ${tx.transfer_account_name ?? "?"}`
                        : tx.category_name
                          ? ` · ${tx.category_name}`
                          : ""}
                      {tx.notes ? ` · ${tx.notes}` : ""}
                    </p>
                  </div>
                  <span className="w-24 shrink-0 text-xs text-slate-500">{formatDateBR(tx.date)}</span>
                  <span
                    className={`w-32 shrink-0 text-right text-sm font-bold ${
                      positive ? "text-emerald-600" : isTransfer ? "text-slate-500" : "text-slate-800"
                    }`}
                  >
                    {positive ? "+" : isTransfer ? "" : "−"}
                    {formatBRL(tx.amount_cents)}
                  </span>
                  <div className="flex w-full shrink-0 items-center justify-end gap-1.5 sm:w-60">
                    {positive && (
                      <button
                        type="button"
                        onClick={() => setBreakdownTx(tx)}
                        className="btn-secondary btn-sm"
                        title="Detalhar proventos e descontos desta receita"
                      >
                        Detalhar
                      </button>
                    )}
                    {tx.recurrence && tx.recurrence_parent_id && (
                      <form
                        action={skipRecurringOccurrenceAction}
                        onSubmit={(event) => {
                          if (
                            !window.confirm(
                              `Pular a ocorrência de "${tx.description}" em ${formatDateBR(tx.date)}? Ela não será contabilizada neste mês e a série continuará nos meses seguintes.`,
                            )
                          ) {
                            event.preventDefault();
                          }
                        }}
                      >
                        <input type="hidden" name="id" value={tx.id} />
                        <button
                          type="submit"
                          className="btn-secondary btn-sm"
                          title="Pular esta ocorrência da série recorrente (ex.: mês sem cobrança)"
                        >
                          Pular mês
                        </button>
                      </form>
                    )}
                    <button
                      type="button"
                      onClick={() => openEdit(tx)}
                      className="btn-secondary btn-sm"
                      title={
                        tx.breakdown_item_id
                          ? "Editar no detalhamento do contracheque"
                          : undefined
                      }
                    >
                      Editar
                    </button>
                    <DeleteButton
                      action={deleteTransactionAction}
                      id={tx.id}
                      confirmText={
                        tx.breakdown_item_id
                          ? `Excluir o desconto "${tx.description}" do detalhamento da receita?`
                          : `Excluir o lançamento "${tx.description}"?`
                      }
                    />
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      <Modal open={createOpen} onClose={closeCreate} title="Novo lançamento" wide>
        <TransactionForm
          tx={null}
          accounts={accounts}
          categories={categories}
          defaultMonth={month}
          onDone={closeCreate}
        />
      </Modal>

      {importOpen && (
        <ImportModal
          open={importOpen}
          onClose={closeImport}
          accounts={accounts}
          categories={categories}
          categoryHistory={categoryHistory}
          defaultAccountId={filters.account}
        />
      )}

      <TransactionBreakdownModal
        open={breakdownTx !== null}
        onClose={closeBreakdown}
        tx={breakdownTx}
        items={breakdownTx ? breakdownByTxId[breakdownTx.id] ?? [] : []}
        categories={categories}
      />

      <Modal open={editing !== null} onClose={closeEdit} title="Editar lançamento" wide>
        {editing && (
          <TransactionForm
            tx={editing}
            accounts={accounts}
            categories={categories}
            defaultMonth={month}
            onDone={closeEdit}
          />
        )}
      </Modal>
    </div>
  );
}
