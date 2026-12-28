"use client";

import { useActionState, useCallback, useEffect, useState } from "react";
import { deleteCategoryAction, saveCategoryAction } from "@/app/actions";
import { DeleteButton, FormError, Modal, SubmitButton } from "@/components/ui";
import type { ActionState, Category, CategoryKind } from "@/lib/types";

const initial: ActionState = {};

function CategoryForm({
  category,
  initialKind,
  onDone,
}: {
  category: Category | null;
  initialKind: CategoryKind;
  onDone: () => void;
}) {
  const [state, formAction] = useActionState(saveCategoryAction, initial);
  useEffect(() => {
    if (state.ok) onDone();
  }, [state.ok, onDone]);

  return (
    <form action={formAction} className="space-y-4">
      {category && <input type="hidden" name="id" value={category.id} />}
      <FormError error={state.error} />
      <div>
        <label className="label" htmlFor="cat-name">Nome</label>
        <input id="cat-name" name="name" required maxLength={50} placeholder="Ex.: Viagens" defaultValue={category?.name ?? ""} className="input" />
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label className="label" htmlFor="cat-kind">Tipo</label>
          <select id="cat-kind" name="kind" defaultValue={category?.kind ?? initialKind} className="input">
            <option value="expense">Despesa</option>
            <option value="income">Receita</option>
          </select>
        </div>
        <div>
          <label className="label" htmlFor="cat-color">Cor</label>
          <input id="cat-color" name="color" type="color" defaultValue={category?.color ?? (initialKind === "income" ? "#10b981" : "#f97316")} className="h-10 w-16 cursor-pointer rounded-lg border border-slate-300 bg-white p-1" />
        </div>
      </div>
      <div className="flex justify-end gap-2 pt-1">
        <button type="button" onClick={onDone} className="btn-secondary">Cancelar</button>
        <SubmitButton>{category ? "Salvar alterações" : "Criar categoria"}</SubmitButton>
      </div>
    </form>
  );
}

function CategoryGroup({
  title,
  kind,
  items,
  onEdit,
  onNew,
}: {
  title: string;
  kind: CategoryKind;
  items: Category[];
  onEdit: (c: Category) => void;
  onNew: (kind: CategoryKind) => void;
}) {
  return (
    <div className="card p-5">
      <div className="mb-4 flex items-center justify-between">
        <h2 className="flex items-center gap-2 text-base font-bold text-slate-900">
          <span className={`h-2.5 w-2.5 rounded-full ${kind === "income" ? "bg-emerald-500" : "bg-rose-500"}`} />
          {title}
          <span className="text-sm font-medium text-slate-400">({items.length})</span>
        </h2>
        <button type="button" onClick={() => onNew(kind)} className="btn-secondary btn-sm">+ Nova</button>
      </div>
      {items.length === 0 ? (
        <p className="py-6 text-center text-sm text-slate-500">Nenhuma categoria cadastrada.</p>
      ) : (
        <ul className="divide-y divide-slate-100">
          {items.map((c) => (
            <li key={c.id} className="flex items-center gap-3 py-2.5">
              <span className="h-8 w-8 shrink-0 rounded-xl" style={{ background: `${c.color}26`, boxShadow: `inset 0 0 0 2px ${c.color}` }} />
              <span className="flex-1 truncate text-sm font-semibold text-slate-800">{c.name}</span>
              <button type="button" onClick={() => onEdit(c)} className="btn-secondary btn-sm">Editar</button>
              <DeleteButton
                action={deleteCategoryAction}
                id={c.id}
                confirmText={`Excluir a categoria "${c.name}"? Os lançamentos existentes ficarão sem categoria e os orçamentos dela serão removidos.`}
              />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function CategoriesView({ categories }: { categories: Category[] }) {
  const [createKind, setCreateKind] = useState<CategoryKind | null>(null);
  const [editing, setEditing] = useState<Category | null>(null);
  const closeCreate = useCallback(() => setCreateKind(null), []);
  const closeEdit = useCallback(() => setEditing(null), []);

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-extrabold tracking-tight text-slate-900">Categorias</h1>
        <p className="mt-1 text-sm text-slate-500">Organize receitas e despesas com categorias personalizadas.</p>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <CategoryGroup
          title="Despesas"
          kind="expense"
          items={categories.filter((c) => c.kind === "expense")}
          onEdit={setEditing}
          onNew={setCreateKind}
        />
        <CategoryGroup
          title="Receitas"
          kind="income"
          items={categories.filter((c) => c.kind === "income")}
          onEdit={setEditing}
          onNew={setCreateKind}
        />
      </div>

      <Modal open={createKind !== null} onClose={closeCreate} title="Nova categoria">
        {createKind && <CategoryForm key={createKind} category={null} initialKind={createKind} onDone={closeCreate} />}
      </Modal>
      <Modal open={editing !== null} onClose={closeEdit} title="Editar categoria">
        {editing && <CategoryForm key={editing.id} category={editing} initialKind={editing.kind} onDone={closeEdit} />}
      </Modal>
    </div>
  );
}
