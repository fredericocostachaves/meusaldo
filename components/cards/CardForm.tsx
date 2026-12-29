"use client";

import { useActionState, useEffect } from "react";
import { saveCreditCardAction } from "@/app/actions";
import { FormError, SubmitButton } from "@/components/ui";
import { formatCentsPlain, formatCurrencyTyping } from "@/lib/format";
import type { Account, ActionState } from "@/lib/types";

const initial: ActionState = {};
const BRANDS = ["Visa", "Mastercard", "Elo", "American Express", "Hipercard", "Diners Club"];

export function CardForm({ card, onDone }: { card: Account | null; onDone: () => void }) {
  const [state, formAction] = useActionState(saveCreditCardAction, initial);
  useEffect(() => {
    if (state.ok) onDone();
  }, [state.ok, onDone]);

  return (
    <form action={formAction} className="space-y-4">
      {card && <input type="hidden" name="id" value={card.id} />}
      <FormError error={state.error} />
      <div>
        <label className="label" htmlFor="card-name">Nome do cartão</label>
        <input
          id="card-name"
          name="name"
          required
          maxLength={60}
          placeholder="Ex.: Nubank Ultravioleta"
          defaultValue={card?.name ?? ""}
          className="input"
        />
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label className="label" htmlFor="card-brand">Bandeira</label>
          <input
            id="card-brand"
            name="credit_brand"
            list="card-brands"
            maxLength={40}
            placeholder="Ex.: Visa, Mastercard"
            defaultValue={card?.credit_brand ?? ""}
            className="input"
          />
          <datalist id="card-brands">
            {BRANDS.map((brand) => (
              <option key={brand} value={brand} />
            ))}
          </datalist>
        </div>
        <div>
          <label className="label" htmlFor="card-limit">Limite total (R$)</label>
          <input
            id="card-limit"
            name="credit_limit"
            inputMode="decimal"
            placeholder="0,00"
            defaultValue={card?.credit_limit_cents ? formatCentsPlain(card.credit_limit_cents) : ""}
            onInput={(e) => {
              e.currentTarget.value = formatCurrencyTyping(e.currentTarget.value);
            }}
            className="input"
          />
        </div>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label className="label" htmlFor="card-closing">Dia de fechamento</label>
          <input
            id="card-closing"
            name="credit_closing_day"
            type="number"
            min={1}
            max={31}
            inputMode="numeric"
            placeholder="Ex.: 5"
            defaultValue={card?.credit_closing_day ?? ""}
            className="input"
          />
        </div>
        <div>
          <label className="label" htmlFor="card-due">Dia de vencimento</label>
          <input
            id="card-due"
            name="credit_due_day"
            type="number"
            min={1}
            max={31}
            inputMode="numeric"
            placeholder="Ex.: 12"
            defaultValue={card?.credit_due_day ?? ""}
            className="input"
          />
        </div>
      </div>
      <div className="flex items-center gap-4">
        <div>
          <label className="label" htmlFor="card-color">Cor</label>
          <input
            id="card-color"
            name="color"
            type="color"
            defaultValue={card?.color ?? "#6366f1"}
            className="h-10 w-16 cursor-pointer rounded-lg border border-slate-300 bg-white p-1"
          />
        </div>
        {card && (
          <label className="mt-5 flex cursor-pointer items-center gap-2 text-sm text-slate-700">
            <input type="checkbox" name="archived" defaultChecked={card.archived} className="h-4 w-4 accent-emerald-600" />
            Arquivar cartão
          </label>
        )}
      </div>
      <p className="rounded-xl bg-slate-50 px-3.5 py-2.5 text-xs text-slate-500">
        A fatura atual é calculada pelas despesas lançadas neste cartão. Cartões de crédito não entram no saldo total das contas.
      </p>
      <div className="flex justify-end gap-2 pt-1">
        <button type="button" onClick={onDone} className="btn-secondary">Cancelar</button>
        <SubmitButton>{card ? "Salvar alterações" : "Cadastrar cartão"}</SubmitButton>
      </div>
    </form>
  );
}
