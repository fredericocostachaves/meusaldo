"use client";

import { useActionState, useCallback, useEffect, useRef, useState } from "react";
import { contributeGoalAction, deleteGoalAction, saveGoalAction } from "@/app/finance-actions";
import { ProgressBar } from "@/components/charts";
import { DeleteButton, FormError, Modal, SubmitButton } from "@/components/ui";
import { daysUntil, formatBRL, formatCentsPlain, formatCurrencyTyping, formatDateBR } from "@/lib/format";
import type { ActionState, Goal } from "@/lib/types";

const initial: ActionState = {};

function GoalForm({ goal, onDone }: { goal: Goal | null; onDone: () => void }) {
  const [state, formAction] = useActionState(saveGoalAction, initial);
  useEffect(() => {
    if (state.ok) onDone();
  }, [state.ok, onDone]);

  return (
    <form action={formAction} className="space-y-4">
      {goal && <input type="hidden" name="id" value={goal.id} />}
      <FormError error={state.error} />
      <div>
        <label className="label" htmlFor="goal-name">Nome da meta</label>
        <input id="goal-name" name="name" required maxLength={80} placeholder="Ex.: Reserva de emergência" defaultValue={goal?.name ?? ""} className="input" />
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label className="label" htmlFor="goal-target">Valor objetivo (R$)</label>
          <input id="goal-target" name="target" required inputMode="decimal" placeholder="0,00" defaultValue={goal ? formatCentsPlain(goal.target_cents) : ""} onInput={(e) => { e.currentTarget.value = formatCurrencyTyping(e.currentTarget.value); }} className="input" />
        </div>
        <div>
          <label className="label" htmlFor="goal-saved">Já guardado (R$)</label>
          <input id="goal-saved" name="saved" inputMode="decimal" placeholder="0,00" defaultValue={formatCentsPlain(goal?.saved_cents ?? 0)} onInput={(e) => { e.currentTarget.value = formatCurrencyTyping(e.currentTarget.value); }} className="input" />
        </div>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label className="label" htmlFor="goal-deadline">Prazo (opcional)</label>
          <input id="goal-deadline" name="deadline" type="date" defaultValue={goal?.deadline ?? ""} className="input" />
        </div>
        <div>
          <label className="label" htmlFor="goal-color">Cor</label>
          <input id="goal-color" name="color" type="color" defaultValue={goal?.color ?? "#8b5cf6"} className="h-10 w-16 cursor-pointer rounded-lg border border-slate-300 bg-white p-1" />
        </div>
      </div>
      <div className="flex justify-end gap-2 pt-1">
        <button type="button" onClick={onDone} className="btn-secondary">Cancelar</button>
        <SubmitButton>{goal ? "Salvar alterações" : "Criar meta"}</SubmitButton>
      </div>
    </form>
  );
}

function ContributeForm({ goalId }: { goalId: string }) {
  const [state, formAction] = useActionState(contributeGoalAction, initial);
  const formRef = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (state.ok) formRef.current?.reset();
  }, [state]);

  return (
    <form ref={formRef} action={formAction} className="flex gap-2">
      <input type="hidden" name="id" value={goalId} />
      <input name="amount" required inputMode="decimal" placeholder="Valor (R$)" aria-label="Valor a guardar" onInput={(e) => { e.currentTarget.value = formatCurrencyTyping(e.currentTarget.value); }} className="input py-2 text-sm" />
      <SubmitButton className="btn-primary btn-sm shrink-0 px-3" pendingLabel="...">Guardar</SubmitButton>
    </form>
  );
}

export function GoalsView({ goals }: { goals: Goal[] }) {
  const [createOpen, setCreateOpen] = useState(false);
  const [editing, setEditing] = useState<Goal | null>(null);
  const closeCreate = useCallback(() => setCreateOpen(false), []);
  const closeEdit = useCallback(() => setEditing(null), []);

  const totalTarget = goals.reduce((s, g) => s + g.target_cents, 0);
  const totalSaved = goals.reduce((s, g) => s + g.saved_cents, 0);
  const completed = goals.filter((g) => g.saved_cents >= g.target_cents).length;

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight text-slate-900">Metas financeiras</h1>
          <p className="mt-1 text-sm text-slate-500">Planeje objetivos e acompanhe o progresso de cada um.</p>
        </div>
        <button type="button" onClick={() => setCreateOpen(true)} className="btn-primary text-sm">
          + Nova meta
        </button>
      </div>

      {goals.length > 0 && (
        <div className="card p-5">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">Total guardado</p>
              <p className="mt-1 text-3xl font-extrabold tracking-tight text-slate-900">
                {formatBRL(totalSaved)}
                <span className="ml-1 text-base font-medium text-slate-400">de {formatBRL(totalTarget)}</span>
              </p>
            </div>
            <p className="text-sm text-slate-500">
              <span className="font-bold text-slate-800">{completed}</span> de {goals.length} meta(s) concluída(s)
            </p>
          </div>
          <div className="mt-4">
            <ProgressBar value={totalSaved} max={totalTarget} color="#8b5cf6" />
          </div>
        </div>
      )}

      {goals.length === 0 ? (
        <div className="card flex flex-col items-center px-6 py-16 text-center">
          <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-slate-100 text-2xl">🏆</span>
          <p className="mt-4 font-semibold text-slate-800">Nenhuma meta criada</p>
          <p className="mt-1 max-w-sm text-sm text-slate-500">
            Crie uma meta, como uma reserva de emergência ou uma viagem, e acompanhe o progresso.
          </p>
          <button type="button" onClick={() => setCreateOpen(true)} className="btn-primary mt-5 text-sm">+ Nova meta</button>
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {goals.map((g) => {
            const pct = Math.min(100, Math.round((g.saved_cents / g.target_cents) * 100));
            const remaining = Math.max(0, g.target_cents - g.saved_cents);
            const done = g.saved_cents >= g.target_cents;
            const days = g.deadline ? daysUntil(g.deadline) : null;
            return (
              <div key={g.id} className="card overflow-hidden">
                <div className="h-1.5 w-full" style={{ background: g.color }} />
                <div className="p-5">
                  <div className="flex items-start justify-between gap-3">
                    <p className="truncate text-base font-bold text-slate-900">{g.name}</p>
                    <span className={`badge shrink-0 ${done ? "bg-emerald-100 text-emerald-700" : "bg-violet-100 text-violet-700"}`}>
                      {done ? "Concluída 🎉" : `${pct}%`}
                    </span>
                  </div>
                  <p className="mt-4 text-2xl font-extrabold tracking-tight text-slate-900">
                    {formatBRL(g.saved_cents)}
                    <span className="ml-1 text-sm font-medium text-slate-400">de {formatBRL(g.target_cents)}</span>
                  </p>
                  <div className="mt-3">
                    <ProgressBar value={g.saved_cents} max={g.target_cents} color={g.color} />
                  </div>
                  <p className="mt-2 text-xs font-medium text-slate-500">
                    {done ? "Objetivo alcançado!" : `Faltam ${formatBRL(remaining)}`}
                    {g.deadline && days !== null && (
                      <>
                        {" · "}
                        <span className={days < 0 && !done ? "text-rose-600" : ""}>
                          {days < 0 ? `Prazo vencido em ${formatDateBR(g.deadline)}` : `${days} dia(s) até ${formatDateBR(g.deadline)}`}
                        </span>
                      </>
                    )}
                  </p>
                  <div className="mt-4 border-t border-slate-100 pt-4">
                    <ContributeForm goalId={g.id} />
                  </div>
                  <div className="mt-3 flex items-center gap-2">
                    <button type="button" onClick={() => setEditing(g)} className="btn-secondary btn-sm">Editar</button>
                    <DeleteButton
                      action={deleteGoalAction}
                      id={g.id}
                      confirmText={`Excluir a meta "${g.name}"?`}
                    />
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <Modal open={createOpen} onClose={closeCreate} title="Nova meta">
        <GoalForm goal={null} onDone={closeCreate} />
      </Modal>
      <Modal open={editing !== null} onClose={closeEdit} title="Editar meta">
        {editing && <GoalForm goal={editing} onDone={closeEdit} />}
      </Modal>
    </div>
  );
}
