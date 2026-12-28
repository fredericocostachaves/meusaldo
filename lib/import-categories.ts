import type { Category } from "./types";

export function normalizeImportText(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

/**
 * Palavras-chave comuns em extratos que ajudam a associar a descrição a uma
 * categoria cujo nome seja equivalente (ex.: SALARIO -> Salário).
 */
const KEYWORDS_BY_CATEGORY: Record<string, string[]> = {
  salario: ["salario", "holerite", "folha de pagamento", "prolabore", "vencimento", "pagamento salario"],
  alimentacao: [
    "supermercado",
    "mercado",
    "padaria",
    "restaurante",
    "lanchonete",
    "ifood",
    "rappi",
    "acougue",
    "hortifruti",
    "feira",
    "refeicao",
    "outback",
    "mcdonalds",
    "burguer",
    "pizza",
    "cafe",
    "confeitaria",
    "cookies",
  ],
  transporte: [
    "uber",
    "99",
    "taxi",
    "combustivel",
    "gasolina",
    "etanol",
    "posto",
    "onibus",
    "metro",
    "estacionamento",
    "pedagio",
    "allianz segu",
  ],
  moradia: ["aluguel", "condominio", "iptu"],
  saude: [
    "farmacia",
    "drogaria",
    "medico",
    "consulta",
    "exame",
    "laboratorio",
    "hospital",
    "plano de saude",
    "dentista",
    "academia",
    "fitness",
    "crossfit",
    "pilates",
    "musculacao",
    "ifd empreendimentos",
    "lab life",
    "lablife",
  ],
  educacao: [
    "escola",
    "colegio",
    "faculdade",
    "universidade",
    "curso",
    "mensalidade",
    "livro",
    "instituto",
  ],
  assinaturas: [
    "netflix",
    "spotify",
    "streaming",
    "assinatura",
    "prime video",
    "disney",
    "hbo",
    "1xall products pack",
  ],
  mercado: [
    "antonio s de brito",
  ],
  lazer: [
    "netflix",
    "spotify",
    "cinema",
    "viagem",
    "bar",
    "festa",
    "streaming",
    "assinatura",
    "jogo",
    "cerveja",
    "cervejaria",
    "vinho",
    "destilado",
    "bebida",
    "adega",
  ],
  contas: ["energia", "luz", "agua", "gas", "internet", "telefone", "celular", "conta de luz", "conta de agua"],
  compras: [
    "loja",
    "shopping",
    "amazon",
    "mercado livre",
    "shopee",
    "roupa",
    "calcado",
    "ana karoline abreu per",
  ],
  investimento: ["investimento", "aplicacao", "cdb", "tesouro", "poupanca", "fundo"],
  transferencia: ["transferencia", "ted", "doc"],
  pix: ["pix"],
};

const ALIASES: Record<string, string[]> = {
  alimentacao: ["alimentacao", "mercado", "supermercado", "comida"],
  salario: ["salario", "salarios", "renda"],
  transporte: ["transporte", "veiculo", "carro"],
  saude: ["saude", "medico", "farmacia"],
  educacao: ["educacao", "estudo", "estudos"],
  lazer: ["lazer", "entretenimento"],
  contas: ["contas", "casa", "utilidades", "moradia"],
  moradia: ["moradia", "habitacao"],
  assinaturas: ["assinaturas", "assinatura"],
  compras: ["compras", "vestuario"],
  investimento: ["investimento", "investimentos"],
  transferencia: ["transferencia", "transferencias"],
};

function keywordsForCategory(categoryNormalized: string): string[] {
  const keywords = new Set<string>();
  for (const [key, words] of Object.entries(KEYWORDS_BY_CATEGORY)) {
    if (
      categoryNormalized === key ||
      (ALIASES[key] ?? []).some((alias) => categoryNormalized === alias || categoryNormalized.includes(alias))
    ) {
      for (const word of words) keywords.add(normalizeImportText(word));
    }
  }
  return [...keywords];
}

function hasKeyword(desc: string, keyword: string): boolean {
  if (!keyword) return false;
  if (/^\d+$/.test(keyword) || keyword.length <= 3) {
    const escaped = keyword.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    return new RegExp(`(^|\\s)${escaped}(\\s|$)`).test(desc);
  }
  return desc.includes(keyword);
}

export const FALLBACK_CATEGORY_NAMES: Record<"income" | "expense", string> = {
  income: "Outras receitas",
  expense: "Outras despesas",
};

/** Categoria usada quando o lançamento fica sem categoria (Outras receitas/despesas). */
export function fallbackCategoryId(
  categories: Category[],
  kind: "income" | "expense",
): string | null {
  const target = normalizeImportText(FALLBACK_CATEGORY_NAMES[kind]);
  const found = categories.find(
    (c) => c.kind === kind && normalizeImportText(c.name) === target,
  );
  return found?.id ?? null;
}

/**
 * Infere a categoria de um lançamento comparando a descrição com os nomes das
 * categorias do usuário (ignorando acentos/caixa) e com palavras-chave comuns
 * de extratos bancários. Retorna null quando não há correspondência confiável.
 */
export function inferCategory(
  transaction: { type: "income" | "expense"; description: string },
  categories: Category[],
): string | null {
  const desc = normalizeImportText(transaction.description);
  if (!desc) return null;
  const descTokens = new Set(desc.split(" ").filter(Boolean));

  let bestId: string | null = null;
  let bestScore = 0;

  for (const category of categories) {
    if (category.kind !== transaction.type) continue;
    const name = normalizeImportText(category.name);
    if (!name) continue;
    let score = 0;

    if (desc === name) score = 20;
    else if (hasKeyword(desc, name)) score = 8;

    const nameTokens = name.split(" ").filter((t) => t.length >= 3);
    if (nameTokens.length > 0 && nameTokens.every((t) => descTokens.has(t))) {
      score = Math.max(score, 6);
    }

    for (const keyword of keywordsForCategory(name)) {
      if (hasKeyword(desc, keyword)) {
        score = Math.max(score, keyword.includes(" ") ? 5 : 3);
      }
    }

    // Tokens distintivos do nome da categoria presentes na descrição
    for (const token of nameTokens) {
      if (descTokens.has(token)) score = Math.max(score, 4);
    }

    if (score > bestScore) {
      bestScore = score;
      bestId = category.id;
    }
  }

  return bestId;
}
