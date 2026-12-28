import { sql } from "./db";

export const DEFAULT_CATEGORIES: { name: string; kind: "income" | "expense"; color: string }[] = [
  { name: "Salário", kind: "income", color: "#10b981" },
  { name: "Freelance", kind: "income", color: "#22c55e" },
  { name: "Investimentos", kind: "income", color: "#14b8a6" },
  { name: "Outras receitas", kind: "income", color: "#84cc16" },
  { name: "Alimentação", kind: "expense", color: "#f97316" },
  { name: "Mercado", kind: "expense", color: "#eab308" },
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

/** Cria categorias padrão e a conta principal para um usuário recém-cadastrado. */
export async function seedDefaultData(userId: string): Promise<void> {
  for (const c of DEFAULT_CATEGORIES) {
    await sql`INSERT INTO categories (user_id, name, kind, color)
              VALUES (${userId}, ${c.name}, ${c.kind}, ${c.color})
              ON CONFLICT DO NOTHING`;
  }
  await sql`INSERT INTO accounts (user_id, name, type, color)
            VALUES (${userId}, 'Conta principal', 'checking', '#10b981')`;
}
