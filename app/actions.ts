"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { sql } from "@/lib/db";
import {
  createSession,
  destroySession,
  hashPassword,
  requireUser,
  verifyPassword,
} from "@/lib/auth";
import { getTransactions } from "@/lib/data";
import { parseAmountToCents } from "@/lib/format";
import { seedDefaultData } from "@/lib/seed";
import type { ActionState, Transaction } from "@/lib/types";

function text(formData: FormData, key: string): string {
  return String(formData.get(key) ?? "").trim();
}

function fail(error: string): ActionState {
  return { ok: false, error };
}

function isUniqueViolation(error: unknown): boolean {
  return (error as { code?: string })?.code === "23505";
}

export async function registerAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const name = text(formData, "name");
  const email = text(formData, "email").toLowerCase();
  const password = String(formData.get("password") ?? "");

  if (name.length < 2) return fail("Informe seu nome completo.");
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return fail("Informe um e-mail válido.");
  if (password.length < 6) return fail("A senha deve ter pelo menos 6 caracteres.");

  let userId: string;
  try {
    const rows = await sql`
      INSERT INTO users (name, email, password_hash)
      VALUES (${name}, ${email}, ${hashPassword(password)})
      RETURNING id`;
    userId = String(rows[0].id);
  } catch (error) {
    if (isUniqueViolation(error)) {
      return fail("Já existe uma conta com este e-mail. Entre com sua senha ou use o login com Google.");
    }
    console.error(error);
    return fail("Não foi possível criar a conta. Tente novamente.");
  }

  await seedDefaultData(userId);
  await createSession(userId);
  redirect("/dashboard");
}

export async function loginAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const email = text(formData, "email").toLowerCase();
  const password = String(formData.get("password") ?? "");
  if (!email || !password) return fail("Preencha e-mail e senha.");

  const rows = await sql`SELECT id, password_hash FROM users WHERE email = ${email} LIMIT 1`;
  const user = rows[0];
  if (user && !user.password_hash) {
    return fail("Esta conta usa login com Google. Use o botão “Continuar com Google”.");
  }
  if (!user || !verifyPassword(password, String(user.password_hash))) {
    return fail("E-mail ou senha inválidos.");
  }
  await createSession(String(user.id));
  redirect("/dashboard");
}

export async function logoutAction(): Promise<void> {
  await destroySession();
  redirect("/login");
}

export async function saveAccountAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const user = await requireUser();
  const id = text(formData, "id");
  const name = text(formData, "name");
  const type = text(formData, "type");
  const color = text(formData, "color") || "#10b981";
  const archived = formData.get("archived") === "on";
  const balance = parseAmountToCents(formData.get("initial_balance"));

  if (name.length < 1 || name.length > 60) return fail("Informe um nome para a conta.");
  if (type === "credit") {
    return fail("Cadastre cartões de crédito na seção Cartões.");
  }
  if (!["checking", "savings", "cash", "investment"].includes(type)) {
    return fail("Tipo de conta inválido.");
  }
  if (!Number.isFinite(balance)) return fail("Saldo inicial inválido.");

  if (id) {
    const rows = await sql`
      UPDATE accounts
      SET name = ${name}, type = ${type}, initial_balance_cents = ${balance},
          color = ${color}, archived = ${archived}
      WHERE id = ${id} AND user_id = ${user.id}
      RETURNING id`;
    if (rows.length === 0) return fail("Conta não encontrada.");
  } else {
    await sql`
      INSERT INTO accounts (user_id, name, type, initial_balance_cents, color)
      VALUES (${user.id}, ${name}, ${type}, ${balance}, ${color})`;
  }
  revalidatePath("/", "layout");
  return { ok: true };
}

export async function deleteAccountAction(formData: FormData): Promise<void> {
  const user = await requireUser();
  const id = text(formData, "id");
  await sql`DELETE FROM accounts WHERE id = ${id} AND user_id = ${user.id}`;
  revalidatePath("/", "layout");
}

function parseDay(value: string): number | null | "invalid" {
  if (!value) return null;
  if (!/^\d{1,2}$/.test(value)) return "invalid";
  const day = Number(value);
  return day >= 1 && day <= 31 ? day : "invalid";
}

export async function saveCreditCardAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const user = await requireUser();
  const id = text(formData, "id");
  const name = text(formData, "name");
  const brand = text(formData, "credit_brand") || null;
  const color = text(formData, "color") || "#6366f1";
  const archived = formData.get("archived") === "on";
  const limitRaw = text(formData, "credit_limit");
  const limit = limitRaw ? parseAmountToCents(limitRaw) : 0;
  const closingDay = parseDay(text(formData, "credit_closing_day"));
  const dueDay = parseDay(text(formData, "credit_due_day"));

  if (name.length < 1 || name.length > 60) return fail("Informe um nome para o cartão.");
  if (brand && brand.length > 40) return fail("Nome da bandeira muito longo.");
  if (limitRaw && (!Number.isFinite(limit) || limit < 0)) return fail("Limite inválido.");
  if (closingDay === "invalid") return fail("Dia de fechamento deve estar entre 1 e 31.");
  if (dueDay === "invalid") return fail("Dia de vencimento deve estar entre 1 e 31.");

  const limitValue = limit > 0 ? limit : null;

  if (id) {
    const rows = await sql`
      UPDATE accounts
      SET name = ${name}, color = ${color}, archived = ${archived},
          credit_limit_cents = ${limitValue}, credit_brand = ${brand},
          credit_closing_day = ${closingDay}, credit_due_day = ${dueDay}
      WHERE id = ${id} AND user_id = ${user.id} AND type = 'credit'
      RETURNING id`;
    if (rows.length === 0) return fail("Cartão não encontrado.");
  } else {
    await sql`
      INSERT INTO accounts
        (user_id, name, type, initial_balance_cents, color,
         credit_limit_cents, credit_brand, credit_closing_day, credit_due_day)
      VALUES (${user.id}, ${name}, 'credit', 0, ${color},
              ${limitValue}, ${brand}, ${closingDay}, ${dueDay})`;
  }
  revalidatePath("/", "layout");
  return { ok: true };
}

export async function deleteCreditCardAction(formData: FormData): Promise<void> {
  const user = await requireUser();
  const id = text(formData, "id");
  await sql`DELETE FROM accounts WHERE id = ${id} AND user_id = ${user.id} AND type = 'credit'`;
  revalidatePath("/", "layout");
}

export async function getCardTransactionsAction(cardId: string): Promise<Transaction[]> {
  const user = await requireUser();
  const id = String(cardId ?? "").trim();
  if (!id) return [];
  const rows = await sql`
    SELECT id FROM accounts
    WHERE id = ${id} AND user_id = ${user.id} AND type = 'credit'
    LIMIT 1`;
  if (rows.length === 0) return [];
  return getTransactions(user.id, { accountId: id });
}

export async function saveCategoryAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const user = await requireUser();
  const id = text(formData, "id");
  const name = text(formData, "name");
  const kind = text(formData, "kind");
  const color = text(formData, "color") || "#6366f1";

  if (name.length < 1 || name.length > 50) return fail("Informe um nome para a categoria.");
  if (kind !== "income" && kind !== "expense") return fail("Tipo de categoria inválido.");

  try {
    if (id) {
      const rows = await sql`
        UPDATE categories SET name = ${name}, kind = ${kind}, color = ${color}
        WHERE id = ${id} AND user_id = ${user.id}
        RETURNING id`;
      if (rows.length === 0) return fail("Categoria não encontrada.");
    } else {
      await sql`INSERT INTO categories (user_id, name, kind, color)
                VALUES (${user.id}, ${name}, ${kind}, ${color})`;
    }
  } catch (error) {
    if (isUniqueViolation(error)) return fail("Já existe uma categoria com esse nome e tipo.");
    console.error(error);
    return fail("Não foi possível salvar a categoria.");
  }
  revalidatePath("/", "layout");
  return { ok: true };
}

export async function deleteCategoryAction(formData: FormData): Promise<void> {
  const user = await requireUser();
  const id = text(formData, "id");
  await sql`DELETE FROM categories WHERE id = ${id} AND user_id = ${user.id}`;
  revalidatePath("/", "layout");
}
