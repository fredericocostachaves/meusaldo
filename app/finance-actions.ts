"use server";

import { revalidatePath } from "next/cache";
import { sql } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { isValidISODate, isValidMonth, parseAmountToCents } from "@/lib/format";
import type { ActionState } from "@/lib/types";

function text(formData: FormData, key: string): string {
  return String(formData.get(key) ?? "").trim();
}

function fail(error: string): ActionState {
  return { ok: false, error };
}

async function ownedAccount(userId: string, accountId: string): Promise<boolean> {
  if (!accountId) return false;
  const rows = await sql`SELECT id FROM accounts WHERE id = ${accountId} AND user_id = ${userId} LIMIT 1`;
  return rows.length > 0;
}

export async function saveTransactionAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const user = await requireUser();
  const id = text(formData, "id");
  const type = text(formData, "type");
  const amount = parseAmountToCents(formData.get("amount"));
  const description = text(formData, "description");
  const date = text(formData, "date");
  const accountId = text(formData, "account_id");
  let categoryId = text(formData, "category_id");
  let transferAccountId = text(formData, "transfer_account_id");
  const notes = text(formData, "notes") || null;

  if (!["income", "expense", "transfer"].includes(type)) return fail("Tipo de lançamento inválido.");
  if (!Number.isFinite(amount) || amount <= 0) return fail("Informe um valor maior que zero.");
  if (description.length < 1 || description.length > 120) return fail("Informe uma descrição.");
  if (!isValidISODate(date)) return fail("Informe uma data válida.");
  if (!(await ownedAccount(user.id, accountId))) return fail("Selecione uma conta válida.");

  if (type === "transfer") {
    if (!transferAccountId) return fail("Selecione a conta de destino.");
    if (transferAccountId === accountId) return fail("As contas de origem e destino devem ser diferentes.");
    if (!(await ownedAccount(user.id, transferAccountId))) return fail("Conta de destino inválida.");
    categoryId = "";
  } else {
    transferAccountId = "";
    if (categoryId) {
      const rows = await sql`
        SELECT id FROM categories
        WHERE id = ${categoryId} AND user_id = ${user.id} AND kind = ${type} LIMIT 1`;
      if (rows.length === 0) return fail("Selecione uma categoria compatível com o tipo.");
    }
  }

  const categoryValue = categoryId || null;
  const transferValue = transferAccountId || null;

  if (id) {
    const rows = await sql`
      UPDATE transactions
      SET type = ${type}, amount_cents = ${amount}, description = ${description},
          date = ${date}::date, account_id = ${accountId}, category_id = ${categoryValue},
          transfer_account_id = ${transferValue}, notes = ${notes}
      WHERE id = ${id} AND user_id = ${user.id}
      RETURNING id`;
    if (rows.length === 0) return fail("Lançamento não encontrado.");
  } else {
    await sql`
      INSERT INTO transactions
        (user_id, type, amount_cents, description, date, account_id, category_id, transfer_account_id, notes)
      VALUES (${user.id}, ${type}, ${amount}, ${description}, ${date}::date,
              ${accountId}, ${categoryValue}, ${transferValue}, ${notes})`;
  }
  revalidatePath("/", "layout");
  return { ok: true };
}

export async function deleteTransactionAction(formData: FormData): Promise<void> {
  const user = await requireUser();
  const id = text(formData, "id");
  await sql`DELETE FROM transactions WHERE id = ${id} AND user_id = ${user.id}`;
  revalidatePath("/", "layout");
}

export async function saveBudgetAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const user = await requireUser();
  const month = text(formData, "month");
  const categoryId = text(formData, "category_id");
  const limit = parseAmountToCents(formData.get("limit"));

  if (!isValidMonth(month)) return fail("Mês inválido.");
  if (!Number.isFinite(limit) || limit <= 0) return fail("Informe um limite maior que zero.");
  const rows = await sql`
    SELECT id FROM categories
    WHERE id = ${categoryId} AND user_id = ${user.id} AND kind = 'expense' LIMIT 1`;
  if (rows.length === 0) return fail("Selecione uma categoria de despesa.");

  await sql`
    INSERT INTO budgets (user_id, category_id, month, limit_cents)
    VALUES (${user.id}, ${categoryId}, ${month}, ${limit})
    ON CONFLICT (user_id, category_id, month)
    DO UPDATE SET limit_cents = EXCLUDED.limit_cents`;
  revalidatePath("/", "layout");
  return { ok: true };
}

export async function deleteBudgetAction(formData: FormData): Promise<void> {
  const user = await requireUser();
  const id = text(formData, "id");
  await sql`DELETE FROM budgets WHERE id = ${id} AND user_id = ${user.id}`;
  revalidatePath("/", "layout");
}

export async function saveGoalAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const user = await requireUser();
  const id = text(formData, "id");
  const name = text(formData, "name");
  const target = parseAmountToCents(formData.get("target"));
  const savedRaw = text(formData, "saved");
  const saved = savedRaw ? parseAmountToCents(savedRaw) : 0;
  const deadlineRaw = text(formData, "deadline");
  const deadline = deadlineRaw || null;
  const color = text(formData, "color") || "#8b5cf6";

  if (name.length < 1 || name.length > 80) return fail("Informe um nome para a meta.");
  if (!Number.isFinite(target) || target <= 0) return fail("Informe um valor objetivo maior que zero.");
  if (!Number.isFinite(saved) || saved < 0) return fail("Valor guardado inválido.");
  if (deadline && !isValidISODate(deadline)) return fail("Informe um prazo válido.");

  if (id) {
    const rows = await sql`
      UPDATE goals
      SET name = ${name}, target_cents = ${target}, saved_cents = ${saved},
          deadline = ${deadline}::date, color = ${color}
      WHERE id = ${id} AND user_id = ${user.id}
      RETURNING id`;
    if (rows.length === 0) return fail("Meta não encontrada.");
  } else {
    await sql`
      INSERT INTO goals (user_id, name, target_cents, saved_cents, deadline, color)
      VALUES (${user.id}, ${name}, ${target}, ${saved}, ${deadline}::date, ${color})`;
  }
  revalidatePath("/", "layout");
  return { ok: true };
}

export async function contributeGoalAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const user = await requireUser();
  const id = text(formData, "id");
  const amount = parseAmountToCents(formData.get("amount"));
  if (!Number.isFinite(amount) || amount <= 0) return fail("Informe um valor maior que zero.");
  const rows = await sql`
    UPDATE goals SET saved_cents = saved_cents + ${amount}
    WHERE id = ${id} AND user_id = ${user.id}
    RETURNING id`;
  if (rows.length === 0) return fail("Meta não encontrada.");
  revalidatePath("/", "layout");
  return { ok: true };
}

export async function deleteGoalAction(formData: FormData): Promise<void> {
  const user = await requireUser();
  const id = text(formData, "id");
  await sql`DELETE FROM goals WHERE id = ${id} AND user_id = ${user.id}`;
  revalidatePath("/", "layout");
}
