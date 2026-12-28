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
import { parseAmountToCents } from "@/lib/format";
import type { ActionState } from "@/lib/types";

function text(formData: FormData, key: string): string {
  return String(formData.get(key) ?? "").trim();
}

function fail(error: string): ActionState {
  return { ok: false, error };
}

function isUniqueViolation(error: unknown): boolean {
  return (error as { code?: string })?.code === "23505";
}

const DEFAULT_CATEGORIES: { name: string; kind: "income" | "expense"; color: string }[] = [
  { name: "Salário", kind: "income", color: "#10b981" },
  { name: "Freelance", kind: "income", color: "#22c55e" },
  { name: "Investimentos", kind: "income", color: "#14b8a6" },
  { name: "Outras receitas", kind: "income", color: "#84cc16" },
  { name: "Alimentação", kind: "expense", color: "#f97316" },
  { name: "Moradia", kind: "expense", color: "#6366f1" },
  { name: "Transporte", kind: "expense", color: "#0ea5e9" },
  { name: "Saúde", kind: "expense", color: "#ef4444" },
  { name: "Educação", kind: "expense", color: "#8b5cf6" },
  { name: "Lazer", kind: "expense", color: "#ec4899" },
  { name: "Compras", kind: "expense", color: "#f59e0b" },
  { name: "Assinaturas", kind: "expense", color: "#a855f7" },
  { name: "Contas e serviços", kind: "expense", color: "#64748b" },
  { name: "Outras despesas", kind: "expense", color: "#94a3b8" },
];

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
    if (isUniqueViolation(error)) return fail("Já existe uma conta com este e-mail.");
    console.error(error);
    return fail("Não foi possível criar a conta. Tente novamente.");
  }

  for (const c of DEFAULT_CATEGORIES) {
    await sql`INSERT INTO categories (user_id, name, kind, color)
              VALUES (${userId}, ${c.name}, ${c.kind}, ${c.color})`;
  }
  await sql`INSERT INTO accounts (user_id, name, type, color)
            VALUES (${userId}, 'Conta principal', 'checking', '#10b981')`;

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
  if (!["checking", "savings", "cash", "credit", "investment"].includes(type)) {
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
