"use client";

import { useCallback, useRef, useState } from "react";
import { deleteCreditCardAction, getCardTransactionsAction } from "@/app/actions";
import { CardForm } from "@/components/cards/CardForm";
import { ImportModal } from "@/components/transactions/ImportModal";
import { DeleteButton, Modal } from "@/components/ui";
import { formatBRL, formatDateBR } from "@/lib/format";
import { normalizeImportText } from "@/lib/import-categories";
import type { Account, Category, Transaction } from "@/lib/types";

function cardUsage(card: Account) {
  const used = Math.max(0, -card.balance_cents);
  const limit = card.credit_limit_cents ?? 0;
  return { used, limit, available: Math.max(0, limit - used) };
}

export function CardsView({ cards, categories }: { cards: Account[]; categories: Category[] }) {
  const [createOpen, setCreateOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [editing, setEditing] = useState<Account | null>(null);
  const [viewingCard, setViewingCard] = useState<Account | null>(null);
  const [cardTransactions, setCardTransactions] = useState<Transaction[]>([]);
  const [loadingCardTransactions, setLoadingCardTransactions] = useState(false);
  const [txFilter, setTxFilter] = useState("");
  const viewRequestRef = useRef(0);
  const closeCreate = useCallback(() => setCreateOpen(false), []);
  const closeImport = useCallback(() => setImportOpen(false), []);
  const closeEdit = useCallback(() => setEditing(null), []);
  const closeView = useCallback(() => setViewingCard(null), []);

  async function openCardTransactions(card: Account) {
    const requestId = ++viewRequestRef.current;
    setViewingCard(card);
    setCardTransactions([]);
    setTxFilter("");
    setLoadingCardTransactions(true);
    try {
      const rows = await getCardTransactionsAction(card.id);
      if (requestId === viewRequestRef.current) setCardTransactions(rows);
    } catch {
      if (requestId === viewRequestRef.current) setCardTransactions([]);
    } finally {
      if (requestId === viewRequestRef.current) setLoadingCardTransactions(false);
    }
  }

  const txTokens = normalizeImportText(txFilter).split(" ").filter(Boolean);
  const filteredCardTransactions =
    txTokens.length === 0
      ? cardTransactions
      : cardTransactions.filter((tx) => {
          const description = normalizeImportText(tx.description);
          return txTokens.every((token) => description.includes(token));
        });
  const cardExpense = cardTransactions
    .filter((tx) => tx.type === "expense")
    .reduce((sum, tx) => sum + tx.amount_cents, 0);
  const cardIncome = cardTransactions
    .filter((tx) => tx.type === "income")
    .reduce((sum, tx) => sum + tx.amount_cents, 0);

  const active = cards.filter((c) => !c.archived);
  const activeUsage = active.map(cardUsage);
  const totalUsed = activeUsage.reduce((sum, u) => sum + u.used, 0);
  const totalLimit = activeUsage.reduce((sum, u) => sum + u.limit, 0);
  const totalAvailable = activeUsage.reduce((sum, u) => sum + u.available, 0);

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight text-slate-900">Cartões de crédito</h1>
          <p className="mt-1 text-sm text-slate-500">Cadastre seus cartões e acompanhe limite e fatura atual.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {cards.length > 0 && (
            <button type="button" onClick={() => setImportOpen(true)} className="btn-secondary text-sm">
              Importar fatura
            </button>
          )}
          <button type="button" onClick={() => setCreateOpen(true)} className="btn-primary text-sm">
            + Novo cartão
          </button>
        </div>
      </div>

      <div className="card grid gap-4 p-5 sm:grid-cols-2 xl:grid-cols-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">Fatura atual</p>
          <p className="mt-1 text-3xl font-extrabold tracking-tight text-rose-600">{formatBRL(totalUsed)}</p>
        </div>
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">Limite total</p>
          <p className="mt-1 text-2xl font-extrabold tracking-tight text-slate-900">
            {totalLimit > 0 ? formatBRL(totalLimit) : "—"}
          </p>
        </div>
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">Limite disponível</p>
          <p className="mt-1 text-2xl font-extrabold tracking-tight text-emerald-600">
            {totalLimit > 0 ? formatBRL(totalAvailable) : "—"}
          </p>
        </div>
        <div className="sm:text-right">
          <p className="text-sm text-slate-500">
            <span className="font-bold text-slate-800">{active.length}</span> cartão(ões) ativo(s)
          </p>
          <p className="text-sm text-slate-500">
            <span className="font-bold text-slate-800">{cards.length - active.length}</span> arquivado(s)
          </p>
        </div>
      </div>

      {cards.length === 0 ? (
        <div className="card flex flex-col items-center px-6 py-16 text-center">
          <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-slate-100 text-2xl">💳</span>
          <p className="mt-4 font-semibold text-slate-800">Nenhum cartão cadastrado</p>
          <p className="mt-1 max-w-sm text-sm text-slate-500">Cadastre seu primeiro cartão de crédito para acompanhar limite e fatura.</p>
          <button type="button" onClick={() => setCreateOpen(true)} className="btn-primary mt-5 text-sm">+ Novo cartão</button>
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {cards.map((card) => {
            const { used, limit, available } = cardUsage(card);
            const pct = limit > 0 ? Math.round((used / limit) * 100) : 0;
            return (
              <div key={card.id} className={`card overflow-hidden ${card.archived ? "opacity-60" : ""}`}>
                <div className="h-1.5 w-full" style={{ background: card.color }} />
                <div className="p-5">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="truncate text-base font-bold text-slate-900">{card.name}</p>
                      <p className="mt-0.5 text-xs font-medium text-slate-500">
                        {card.credit_brand || "Cartão de crédito"}
                      </p>
                    </div>
                    {card.archived && <span className="badge shrink-0 bg-slate-100 text-slate-500">Arquivado</span>}
                  </div>

                  <p className="mt-4 text-xs font-semibold uppercase tracking-wide text-slate-400">Fatura atual</p>
                  <p className={`text-2xl font-extrabold tracking-tight ${used > 0 ? "text-rose-600" : "text-slate-900"}`}>
                    {formatBRL(used)}
                  </p>

                  {limit > 0 ? (
                    <div className="mt-3">
                      <div className="mb-1.5 flex items-center justify-between text-xs">
                        <span className="text-slate-500">Disponível: <strong className="text-slate-700">{formatBRL(available)}</strong></span>
                        <span className={`font-semibold ${pct > 100 ? "text-rose-600" : "text-slate-500"}`}>{pct}% de {formatBRL(limit)}</span>
                      </div>
                      <div className="h-2 overflow-hidden rounded-full bg-slate-100">
                        <div
                          className="h-full rounded-full"
                          style={{ width: `${Math.min(100, pct)}%`, background: pct > 100 ? "#e11d48" : card.color }}
                        />
                      </div>
                    </div>
                  ) : (
                    <p className="mt-2 text-xs text-slate-500">Limite não informado</p>
                  )}

                  {(card.credit_closing_day || card.credit_due_day) && (
                    <p className="mt-3 text-xs text-slate-500">
                      {card.credit_closing_day ? `Fecha dia ${card.credit_closing_day}` : ""}
                      {card.credit_closing_day && card.credit_due_day ? " · " : ""}
                      {card.credit_due_day ? `Vence dia ${card.credit_due_day}` : ""}
                    </p>
                  )}

                  <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-4">
                    <button type="button" onClick={() => void openCardTransactions(card)} className="btn-primary btn-sm">
                      Ver lançamentos
                    </button>
                    <button type="button" onClick={() => setEditing(card)} className="btn-secondary btn-sm">Editar</button>
                    <DeleteButton
                      action={deleteCreditCardAction}
                      id={card.id}
                      confirmText={`Excluir o cartão "${card.name}"? Todos os lançamentos vinculados a ele também serão excluídos.`}
                    />
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <Modal open={createOpen} onClose={closeCreate} title="Novo cartão de crédito">
        <CardForm card={null} onDone={closeCreate} />
      </Modal>
      <Modal open={editing !== null} onClose={closeEdit} title="Editar cartão de crédito">
        {editing && <CardForm card={editing} onDone={closeEdit} />}
      </Modal>
      <Modal
        open={viewingCard !== null}
        onClose={closeView}
        title={viewingCard ? `Lançamentos · ${viewingCard.name}` : "Lançamentos do cartão"}
        xl
      >
        {viewingCard && (
          <div className="space-y-3">
            {loadingCardTransactions ? (
              <p className="flex items-center gap-2 text-sm text-slate-500">
                <span
                  aria-hidden
                  className="inline-block h-3.5 w-3.5 shrink-0 animate-spin rounded-full border-2 border-emerald-600 border-t-transparent"
                />
                Carregando lançamentos...
              </p>
            ) : cardTransactions.length === 0 ? (
              <p className="rounded-xl border border-dashed border-slate-200 bg-slate-50 px-4 py-8 text-center text-sm text-slate-500">
                Nenhum lançamento vinculado a este cartão.
              </p>
            ) : (
              <>
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 rounded-xl bg-slate-50 px-3.5 py-2.5 text-sm">
                  <span className="font-semibold text-slate-800">
                    {cardTransactions.length} lançamento(s)
                  </span>
                  <span className="text-rose-600">Despesas: {formatBRL(cardExpense)}</span>
                  {cardIncome > 0 && (
                    <span className="text-emerald-600">Receitas/estornos: {formatBRL(cardIncome)}</span>
                  )}
                </div>
                <input
                  type="search"
                  value={txFilter}
                  onChange={(e) => setTxFilter(e.target.value)}
                  placeholder="Filtrar por descrição..."
                  aria-label="Filtrar lançamentos do cartão por descrição"
                  className="input"
                />
                {txTokens.length > 0 && (
                  <p className="text-xs text-slate-500">
                    Mostrando {filteredCardTransactions.length} de {cardTransactions.length} lançamentos.
                  </p>
                )}
                {filteredCardTransactions.length === 0 ? (
                  <p className="rounded-xl border border-dashed border-slate-200 bg-slate-50 px-4 py-8 text-center text-sm text-slate-500">
                    Nenhum lançamento corresponde ao filtro.
                  </p>
                ) : (
                  <ul className="space-y-2">
                    {filteredCardTransactions.map((tx) => (
                      <li key={tx.id} className="rounded-xl border border-slate-200 bg-white p-3">
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0">
                            <p className="break-words text-sm font-medium text-slate-800">{tx.description}</p>
                            <p className="mt-0.5 text-xs text-slate-500">
                              {formatDateBR(tx.date)}
                              {tx.category_name ? ` · ${tx.category_name}` : ""}
                              {tx.notes ? ` · ${tx.notes}` : ""}
                            </p>
                          </div>
                          <span
                            className={`shrink-0 whitespace-nowrap text-sm font-bold ${
                              tx.type === "income" ? "text-emerald-600" : "text-slate-800"
                            }`}
                          >
                            {tx.type === "income" ? "+" : "−"}
                            {formatBRL(tx.amount_cents)}
                          </span>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </>
            )}
          </div>
        )}
      </Modal>
      {importOpen && (
        <ImportModal
          open={importOpen}
          onClose={closeImport}
          accounts={cards}
          categories={categories}
          defaultAccountId={cards.find((card) => !card.archived)?.id}
        />
      )}
    </div>
  );
}
