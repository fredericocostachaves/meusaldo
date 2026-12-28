import type { Category, CategoryKind } from "./types";

export type GeminiCategoryItem = {
  type: CategoryKind;
  description: string;
  city?: string | null;
};

export type GeminiCategoryResult = {
  categoryId: string | null;
  confidence: "high" | "medium" | "low";
  explanation?: string;
};

const DEFAULT_MODEL = "gemini-3.5-flash-lite";
const REQUEST_TIMEOUT_MS = 25_000;
const TAVILY_URL = "https://api.tavily.com/search";
const TAVILY_TIMEOUT_MS = 15_000;
const MAX_TAVILY_SEARCHES = 200;
const TAVILY_CONCURRENCY = 5;
const GEMINI_BATCH_SIZE = 20;
const GEMINI_CONCURRENCY = 2;

const CONFIDENCE_MAP: Record<string, GeminiCategoryResult["confidence"]> = {
  alta: "high",
  high: "high",
  media: "medium",
  medium: "medium",
  baixa: "low",
  low: "low",
};

type GeminiPart = { text?: string };
type GeminiResponse = {
  candidates?: { content?: { parts?: GeminiPart[] } }[];
  error?: { message?: string };
};
type TavilyResult = { title?: string; content?: string };
type TavilyResponse = { results?: TavilyResult[] };
type ClassifyOptions = { googleSearch: boolean; context?: string };

function buildPrompt(
  items: GeminiCategoryItem[],
  categories: Category[],
  options: ClassifyOptions,
): string {
  const categoryLines = categories.map((c) => `${c.id} | ${c.name} | ${c.kind}`).join("\n");
  const itemLines = items
    .map(
      (item, i) =>
        `i=${i} | tipo=${item.type} | "${item.description}"${item.city ? ` | cidade=${item.city}` : ""}`,
    )
    .join("\n");

  const lines = [
    "Você ajuda a classificar lançamentos financeiros de extratos e faturas bancárias brasileiras.",
    "Para cada lançamento, identifique a categoria mais adequada dentre as categorias do usuário (respeitando o tipo) e explique brevemente o que a descrição significa.",
    'Descrições bancárias costumam vir abreviadas, truncadas ou com ruído. Exemplo: "CAJOOKIE" é uma loja de cookies/alimentação; prefixos como "PG*", "MP*" e "PIX" indicam o meio de pagamento, não o estabelecimento.',
    'Estabelecimentos de bebidas alcoólicas (cervejarias, distribuidoras de bebidas, cervejas, vinhos e destilados) devem ser classificados em Lazer (ou categoria equivalente de entretenimento), quando existir.',
    "Se a descrição parecer razão social (ex.: LTDA, S/A) ou tiver CNPJ, identifique o nome fantasia e a atividade da empresa (ex.: ANTONIO S DE BRITO LTDA é MERCADINHO SUPER COMPRAS, então Mercado).",
    "Academias, personal trainers e atividades físicas são Saúde; escolas, faculdades e institutos de ensino são Educação; restaurantes e lanchonetes são Alimentação; postos de combustível são Transporte.",
    'O padrão "XX DE YY" indica a parcela XX de YY de uma compra parcelada; classifique pelo estabelecimento.',
    "Se não houver categoria adequada ou a confiança for baixa, use null.",
  ];
  if (options.googleSearch) {
    lines.push(
      "Use a busca do Google apenas quando não tiver certeza do que a descrição significa ou de qual estabelecimento se trata.",
    );
  }
  if (options.context) {
    lines.push(
      "",
      "Alguns lançamentos têm contexto de busca na web abaixo. Use-o para identificar o estabelecimento quando for relevante.",
      options.context,
    );
  }
  lines.push(
    "",
    "Categorias (id | nome | tipo):",
    categoryLines,
    "",
    "Lançamentos:",
    itemLines,
    "",
    'Responda SOMENTE com um objeto JSON válido no formato {"resultados":[{"i":0,"category_id":"<id ou null>","confianca":"alta|media|baixa","explicacao":"breve explicação"}]}.',
    "Use exatamente os ids fornecidos. Não invente ids. Não use markdown.",
  );
  return lines.join("\n");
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

function parseResults(
  text: string,
  items: GeminiCategoryItem[],
  categories: Category[],
): GeminiCategoryResult[] {
  const results: GeminiCategoryResult[] = items.map(() => ({
    categoryId: null,
    confidence: "low",
  }));
  const parsed = parseJsonObject(text);
  const rows = Array.isArray(parsed?.resultados) ? parsed.resultados : [];
  const byId = new Map(categories.map((c) => [c.id, c]));
  for (const raw of rows) {
    const row = raw as Record<string, unknown>;
    const index = Number(row.i);
    if (!Number.isInteger(index) || index < 0 || index >= items.length) continue;
    const rawId = typeof row.category_id === "string" ? row.category_id.trim() : "";
    const category = byId.get(rawId);
    if (!category || category.kind !== items[index].type) continue;
    results[index] = {
      categoryId: category.id,
      confidence: CONFIDENCE_MAP[String(row.confianca ?? "").toLowerCase()] ?? "low",
      explanation: typeof row.explicacao === "string" ? row.explicacao.slice(0, 200) : undefined,
    };
  }
  return results;
}

async function classifyWithGemini(
  apiKey: string,
  model: string,
  items: GeminiCategoryItem[],
  categories: Category[],
  options: ClassifyOptions,
): Promise<GeminiCategoryResult[] | null> {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`;
  const body: Record<string, unknown> = {
    contents: [{ role: "user", parts: [{ text: buildPrompt(items, categories, options) }] }],
    generationConfig: { temperature: 0.1 },
  };
  if (options.googleSearch) body.tools = [{ google_search: {} }];
  try {
    const response = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    const data = (await response.json()) as GeminiResponse;
    if (!response.ok) {
      console.error("Gemini request failed:", response.status, data.error?.message);
      return null;
    }
    const text = data.candidates?.[0]?.content?.parts?.map((p) => p.text ?? "").join("") ?? "";
    return parseResults(text, items, categories);
  } catch (error) {
    console.error("Gemini category suggestion failed:", error);
    return null;
  }
}

async function tavilySearch(query: string, apiKey: string): Promise<TavilyResult[]> {
  try {
    const response = await fetch(TAVILY_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}` },
      body: JSON.stringify({
        query,
        search_depth: "basic",
        max_results: 3,
        include_answer: false,
      }),
      signal: AbortSignal.timeout(TAVILY_TIMEOUT_MS),
    });
    if (!response.ok) {
      console.error("Tavily request failed:", response.status);
      return [];
    }
    const data = (await response.json()) as TavilyResponse;
    return Array.isArray(data.results) ? data.results : [];
  } catch (error) {
    console.error("Tavily search failed:", error);
    return [];
  }
}

function buildContext(
  items: GeminiCategoryItem[],
  resultsByItem: TavilyResult[][],
): string {
  return items
    .map((item, i) => {
      const results = resultsByItem[i] ?? [];
      const snippets = results
        .slice(0, 3)
        .map((r) => `- ${r.title ?? ""}: ${(r.content ?? "").replace(/\s+/g, " ").slice(0, 300)}`)
        .join("\n");
      return snippets ? `i=${i} ("${item.description}"):\n${snippets}` : "";
    })
    .filter(Boolean)
    .join("\n\n");
}

async function mapWithConcurrency<T, R>(
  items: T[],
  limit: number,
  worker: (item: T, index: number) => Promise<R>,
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let next = 0;
  const runners = Array.from(
    { length: Math.min(Math.max(1, limit), items.length) },
    async () => {
      while (true) {
        const index = next++;
        if (index >= items.length) return;
        results[index] = await worker(items[index], index);
      }
    },
  );
  await Promise.all(runners);
  return results;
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
  const tavilyKey = process.env.TAVILY_API_KEY;

  let searches: TavilyResult[][] = [];
  if (tavilyKey) {
    const toSearch = items.slice(0, MAX_TAVILY_SEARCHES);
    searches = await mapWithConcurrency(toSearch, TAVILY_CONCURRENCY, async (item) => {
      const query = `${item.description.replace(/\b\d{1,2}\s+de\s+\d{1,2}\b/gi, "").trim()} ${item.city ?? ""}`
        .replace(/\s+/g, " ")
        .trim();
      return tavilySearch(query, tavilyKey);
    });
  }

  // Classifica em lotes para evitar prompts gigantes e respeitar os limites de taxa/tempo.
  const offsets: number[] = [];
  for (let offset = 0; offset < items.length; offset += GEMINI_BATCH_SIZE) {
    offsets.push(offset);
  }
  const results: GeminiCategoryResult[] = items.map(() => ({
    categoryId: null,
    confidence: "low",
  }));

  await mapWithConcurrency(offsets, GEMINI_CONCURRENCY, async (offset) => {
    const chunk = items.slice(offset, offset + GEMINI_BATCH_SIZE);
    if (tavilyKey) {
      const chunkSearches = searches.slice(offset, offset + chunk.length);
      const context = buildContext(chunk, chunkSearches);
      const batch = await classifyWithGemini(apiKey, model, chunk, categories, {
        googleSearch: false,
        context: context || undefined,
      });
      if (!batch) return;
      batch.forEach((result, i) => {
        results[offset + i] = result;
      });
      return;
    }

    // Sem Tavily: usa busca do Google quando disponível; na camada gratuita, tenta só com o modelo.
    const withSearch = await classifyWithGemini(apiKey, model, chunk, categories, {
      googleSearch: true,
    });
    if (withSearch) {
      withSearch.forEach((result, i) => {
        results[offset + i] = result;
      });
      return;
    }
    const plain = await classifyWithGemini(apiKey, model, chunk, categories, {
      googleSearch: false,
    });
    if (!plain) return;
    plain.forEach((result, i) => {
      results[offset + i] = result;
    });
  });

  return results;
}
