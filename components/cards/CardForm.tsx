"use client";

import { useActionState, useEffect, useState } from "react";
import { saveCreditCardAction } from "@/app/actions";
import { FormError, SubmitButton } from "@/components/ui";
import {
  BrandLogo,
  CARD_BRANDS,
  cardBrandOption,
} from "@/components/cards/CardBrand";
import { formatCentsPlain, formatCurrencyTyping } from "@/lib/format";
import type { Account, ActionState } from "@/lib/types";

const initial: ActionState = {};

export function CardForm({ card, onDone }: { card: Account | null; onDone: () => void }) {
  const [state, formAction] = useActionState(saveCreditCardAction, initial);
  const initialBrand = card?.credit_brand ?? "";
  const [brand, setBrand] = useState(initialBrand);
  const selectedBrand = cardBrandOption(brand);
  const customBrand = selectedBrand ? "" : brand;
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
      <div>
        <span className="label">Bandeira</span>
        <input type="hidden" name="credit_brand" value={brand} />
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3" role="group" aria-label="Bandeira do cartão">
          {CARD_BRANDS.map((option) => {
            const selected = selectedBrand?.id === option.id;
            return (
              <button
                key={option.id}
                type="button"
                aria-pressed={selected}
                onClick={() => setBrand(selected ? "" : option.value)}
                className={`flex cursor-pointer flex-col items-center justify-center gap-1.5 rounded-xl border px-2 py-2.5 transition ${
                  selected
                    ? "border-emerald-500 bg-emerald-50 ring-2 ring-emerald-100"
                    : "border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50"
                }`}
              >
                <BrandLogo id={option.id} />
                <span className="text-[11px] font-medium text-slate-600">{option.value}</span>
              </button>
            );
          })}
        </div>
        <input
          id="card-brand"
          value={customBrand}
          maxLength={40}
          placeholder="Outra bandeira (opcional)"
          onChange={(e) => setBrand(e.target.value)}
          className="input mt-2"
        />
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
