import type { Category, CategoryKind } from "./types";

export type GeminiCategoryItem = {
  type: CategoryKind;
  description: string;
};

export type GeminiCategoryResult = {
  categoryId: string | null;
  confidence: "high" | "medium" | "low";
  explanation?: string;
};

const DEFAULT_MODEL = "gemini-3.5-flash-lite";
const REQUEST_TIMEOUT_MS = 25_000;

const CONFIDENCE_MAP: Record<string, GeminiCategoryResult["confidence"]> = {
  alta: "high",
  high: "high",
  media: "medium",
  medium: "medium",
  baixa: "low",
  low: "low",
};

type GeminiPart = { text?: string };
type GeminiCandidate = { content?: { parts?: GeminiPart[] } };
type GeminiResponse = {
  candidates?: GeminiCandidate[];
  error?: { message?: string };
};

function buildPrompt(items: GeminiCategoryItem[], categories: Category[]): string {
  const categoryLines = categories.map((c) => `${c.id} | ${c.name} | ${c.kind}`).join("\n");
  const itemLines = items
    .map((item, i) => `i=${i} | tipo=${item.type} | "${item.description}"`)
    .join("\n");

  return [
    "Você ajuda a classificar lançamentos financeiros de extratos e faturas bancárias brasileiras.",
    "Para cada lançamento, identifique a categoria mais adequada dentre as categorias do usuário (respeitando o tipo) e explique brevemente o que a descrição significa.",
    "Descrições bancárias costumam vir abreviadas, truncadas ou com ruído. Exemplo: \"CAJOOKIE\" é uma loja de cookies/alimentação; prefixos como \"PG*\", \"MP*\" e \"PIX\" indicam o meio de pagamento, não o estabelecimento.",
    "Use a busca do Google apenas quando não tiver certeza do que a descrição significa ou de qual estabelecimento se trata. Se já souber, responda sem buscar.",
    "Se não houver categoria adequada ou a confiança for baixa, use null.",
    "",
    "Categorias (id | nome | tipo):",
    categoryLines,
    "",
    "Lançamentos:",
    itemLines,
    "",
    'Responda SOMENTE com um objeto JSON válido no formato {"resultados":[{"i":0,"category_id":"<id ou null>","confianca":"alta|media|baixa","explicacao":"breve explicação"}]}.',
    "Use exatamente os ids fornecidos. Não invente ids. Não use markdown.",
  ].join("\n");
}

function parseJsonObject(text: string): Record<string, unknown> | null {
  const cleaned = text.replace(/```(?:json)?/gi, "").trim();
  const start = cleaned.indexOf("{");
  const end = cleaned.lastIndexOf("}");
  if (start === -1 || end <= start) return null;
  try {
    const parsed = JSON.parse(cleaned.slice(start, end + 1));
    return parsed && typeof parsed === "object" && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

export async function suggestCategoriesWithGemini(
  items: GeminiCategoryItem[],
  categories: Category[],
): Promise<GeminiCategoryResult[]> {
  const empty: GeminiCategoryResult[] = items.map(() => ({
    categoryId: null,
    confidence: "low",
  }));
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || items.length === 0 || categories.length === 0) return empty;

  const model = process.env.GEMINI_MODEL || DEFAULT_MODEL;
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`;
  const baseBody = {
    contents: [{ role: "user", parts: [{ text: buildPrompt(items, categories) }] }],
    generationConfig: { temperature: 0.1 },
  };

  try {
    // Busca na web primeiro; se não estiver disponível na camada gratuita, tenta só com o conhecimento do modelo.
    let data: GeminiResponse | null = null;
    let status = 0;
    for (const useSearch of [true, false]) {
      const response = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
        body: JSON.stringify(useSearch ? { ...baseBody, tools: [{ google_search: {} }] } : baseBody),
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
      status = response.status;
      data = (await response.json()) as GeminiResponse;
      if (response.ok) break;
      console.error("Gemini request failed:", status, data.error?.message);
      if (!useSearch) return empty;
    }
    if (!data || status < 200 || status >= 300) return empty;
    const text =
      data.candidates?.[0]?.content?.parts
        ?.map((p) => p.text ?? "")
        .join("") ?? "";
    const parsed = parseJsonObject(text);
    const resultados = Array.isArray(parsed?.resultados) ? parsed.resultados : [];

    const byId = new Map(categories.map((c) => [c.id, c]));
    const results: GeminiCategoryResult[] = empty.map((r) => ({ ...r }));
    for (const raw of resultados) {
      const row = raw as Record<string, unknown>;
      const index = Number(row.i);
      if (!Number.isInteger(index) || index < 0 || index >= items.length) continue;
      const rawId = typeof row.category_id === "string" ? row.category_id.trim() : "";
      const category = byId.get(rawId);
      if (!category || category.kind !== items[index].type) continue;
      const confidence =
        CONFIDENCE_MAP[String(row.confianca ?? "").toLowerCase()] ?? "low";
      results[index] = {
        categoryId: category.id,
        confidence,
        explanation: typeof row.explicacao === "string" ? row.explicacao.slice(0, 200) : undefined,
      };
    }
    return results;
  } catch (error) {
    console.error("Gemini category suggestion failed:", error);
    return empty;
  }
}
