"use client";

import { useActionState, useCallback, useEffect, useState } from "react";
import { deleteAccountAction, saveAccountAction } from "@/app/actions";
import { DeleteButton, FormError, Modal, SubmitButton } from "@/components/ui";
import { formatBRL, formatCentsPlain, formatCurrencyTyping } from "@/lib/format";
import { ACCOUNT_TYPES, type Account, type AccountType, type ActionState } from "@/lib/types";

const initial: ActionState = {};

function AccountForm({ account, onDone }: { account: Account | null; onDone: () => void }) {
  const [state, formAction] = useActionState(saveAccountAction, initial);
  useEffect(() => {
    if (state.ok) onDone();
  }, [state.ok, onDone]);

  return (
    <form action={formAction} className="space-y-4">
      {account && <input type="hidden" name="id" value={account.id} />}
      <FormError error={state.error} />
      <div>
        <label className="label" htmlFor="acc-name">Nome da conta</label>
        <input id="acc-name" name="name" required maxLength={60} placeholder="Ex.: Nubank, Carteira" defaultValue={account?.name ?? ""} className="input" />
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label className="label" htmlFor="acc-type">Tipo</label>
          <select id="acc-type" name="type" defaultValue={account?.type ?? "checking"} className="input">
            {(Object.keys(ACCOUNT_TYPES) as AccountType[])
              .filter((t) => t !== "credit")
              .map((t) => (
                <option key={t} value={t}>{ACCOUNT_TYPES[t]}</option>
              ))}
          </select>
        </div>
        <div>
          <label className="label" htmlFor="acc-balance">Saldo inicial (R$)</label>
          <input
            id="acc-balance"
            name="initial_balance"
            inputMode="decimal"
            placeholder="0,00"
            defaultValue={formatCentsPlain(account?.initial_balance_cents ?? 0)}
            onInput={(e) => {
              e.currentTarget.value = formatCurrencyTyping(e.currentTarget.value);
            }}
            className="input"
          />
        </div>
      </div>
      <div className="flex items-center gap-4">
        <div>
          <label className="label" htmlFor="acc-color">Cor</label>
          <input id="acc-color" name="color" type="color" defaultValue={account?.color ?? "#10b981"} className="h-10 w-16 cursor-pointer rounded-lg border border-slate-300 bg-white p-1" />
        </div>
        {account && (
          <label className="mt-5 flex cursor-pointer items-center gap-2 text-sm text-slate-700">
            <input type="checkbox" name="archived" defaultChecked={account.archived} className="h-4 w-4 accent-emerald-600" />
            Arquivar conta (oculta do saldo total)
          </label>
        )}
      </div>
      <p className="rounded-xl bg-slate-50 px-3.5 py-2.5 text-xs text-slate-500">
        O saldo atual é calculado automaticamente: saldo inicial + receitas − despesas + transferências recebidas − transferências enviadas.
        Para cartões de crédito, use a seção <strong className="font-semibold text-slate-600">Cartões</strong>.
      </p>
      <div className="flex justify-end gap-2 pt-1">
        <button type="button" onClick={onDone} className="btn-secondary">Cancelar</button>
        <SubmitButton>{account ? "Salvar alterações" : "Criar conta"}</SubmitButton>
      </div>
    </form>
  );
}

export function AccountsView({ accounts }: { accounts: Account[] }) {
  const [createOpen, setCreateOpen] = useState(false);
  const [editing, setEditing] = useState<Account | null>(null);
  const closeCreate = useCallback(() => setCreateOpen(false), []);
  const closeEdit = useCallback(() => setEditing(null), []);

  const total = accounts
    .filter((a) => !a.archived && a.type !== "credit")
    .reduce((sum, a) => sum + a.balance_cents, 0);
  const active = accounts.filter((a) => !a.archived);

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight text-slate-900">Contas</h1>
          <p className="mt-1 text-sm text-slate-500">Gerencie suas contas bancárias, carteiras e investimentos.</p>
        </div>
        <button type="button" onClick={() => setCreateOpen(true)} className="btn-primary text-sm">
          + Nova conta
        </button>
      </div>

      <div className="card flex flex-wrap items-center justify-between gap-4 p-5">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">Saldo total</p>
          <p className="mt-1 text-3xl font-extrabold tracking-tight text-slate-900">{formatBRL(total)}</p>
        </div>
        <div className="text-right text-sm text-slate-500">
          <p><span className="font-bold text-slate-800">{active.length}</span> conta(s) ativa(s)</p>
          <p><span className="font-bold text-slate-800">{accounts.length - active.length}</span> arquivada(s)</p>
        </div>
      </div>

      {accounts.length === 0 ? (
        <div className="card flex flex-col items-center px-6 py-16 text-center">
          <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-slate-100 text-2xl">🏦</span>
          <p className="mt-4 font-semibold text-slate-800">Nenhuma conta cadastrada</p>
          <p className="mt-1 max-w-sm text-sm text-slate-500">Cadastre sua primeira conta para começar a registrar lançamentos.</p>
          <button type="button" onClick={() => setCreateOpen(true)} className="btn-primary mt-5 text-sm">+ Nova conta</button>
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {accounts.map((account) => (
            <div key={account.id} className={`card overflow-hidden ${account.archived ? "opacity-60" : ""}`}>
              <div className="h-1.5 w-full" style={{ background: account.color }} />
              <div className="p-5">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="truncate text-base font-bold text-slate-900">{account.name}</p>
                    <p className="mt-0.5 text-xs font-medium text-slate-500">{ACCOUNT_TYPES[account.type]}</p>
                  </div>
                  {account.archived && <span className="badge shrink-0 bg-slate-100 text-slate-500">Arquivada</span>}
                </div>
                <p className={`mt-4 text-2xl font-extrabold tracking-tight ${account.balance_cents < 0 ? "text-rose-600" : "text-slate-900"}`}>
                  {formatBRL(account.balance_cents)}
                </p>
                <p className="mt-1 text-xs text-slate-500">Saldo inicial: {formatBRL(account.initial_balance_cents)}</p>
                <div className="mt-4 flex items-center gap-2 border-t border-slate-100 pt-4">
                  <button type="button" onClick={() => setEditing(account)} className="btn-secondary btn-sm">Editar</button>
                  <DeleteButton
                    action={deleteAccountAction}
                    id={account.id}
                    confirmText={`Excluir a conta "${account.name}"? Todos os lançamentos vinculados a ela também serão excluídos.`}
                  />
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      <Modal open={createOpen} onClose={closeCreate} title="Nova conta">
        <AccountForm account={null} onDone={closeCreate} />
      </Modal>
      <Modal open={editing !== null} onClose={closeEdit} title="Editar conta">
        {editing && <AccountForm account={editing} onDone={closeEdit} />}
      </Modal>
    </div>
  );
}
