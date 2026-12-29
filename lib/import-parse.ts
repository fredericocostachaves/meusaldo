export type ParsedImportTransaction = {
  date: string; // YYYY-MM-DD
  amount_cents: number;
  type: "income" | "expense";
  description: string;
  city?: string | null;
  installment_number?: number | null;
  installment_total?: number | null;
  external_id: string | null;
};

const CITY_NAMES = [
  "Rio Branco", "Maceió", "Macapá", "Manaus", "Salvador", "Fortaleza", "Brasília",
  "Vitória", "Goiânia", "São Luís", "Cuiabá", "Campo Grande", "Belo Horizonte",
  "Belém", "João Pessoa", "Curitiba", "Recife", "Teresina", "Rio de Janeiro",
  "Natal", "Porto Alegre", "Porto Velho", "Boa Vista", "Florianópolis",
  "São Paulo", "Aracaju", "Palmas",
];

function foldText(value: string): string {
  return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
}

/**
 * Separa cidade (ex.: "... TERESINA") e parcelamento ("08 DE 12") da descrição.
 * A cidade continua disponível para busca/contexto, mas não polui a descrição.
 */
export function splitDescriptionDetails(raw: string): {
  description: string;
  city: string | null;
  installmentNumber: number | null;
  installmentTotal: number | null;
} {
  let description = raw.replace(/\s+/g, " ").trim();
  let city: string | null = null;

  const folded = foldText(description);
  for (const name of [...CITY_NAMES].sort((a, b) => b.length - a.length)) {
    const suffix = ` ${foldText(name)}`;
    if (folded.endsWith(suffix)) {
      const start = description.length - suffix.length;
      city = description.slice(start + 1).trim();
      description = description.slice(0, start).trim();
      break;
    }
  }

  const parsed = parseBreakdownInstallment(description);
  const installmentNumber = parsed ? parsed.number : null;
  const installmentTotal = parsed ? parsed.total : null;

  return { description, city, installmentNumber, installmentTotal };
}

/** Detecta parcelamento no detalhe do item (ex.: "EMPRESTIMO C.E.F.02 (64/120)"). */
export function parseBreakdownInstallment(
  raw: string,
): { number: number; total: number } | null {
  const patterns = [
    /\(\s*(\d{1,3})\s*(?:\/|DE)\s*(\d{1,3})\s*\)/gi,
    /\b(\d{1,3})\s*\/\s*(\d{1,3})\b/g,
    /(?:^|\s)(\d{1,3})\s+DE\s+(\d{1,3})(?=\s|$)/gi,
  ];
  const candidates: { index: number; number: number; total: number }[] = [];
  for (const pattern of patterns) {
    for (const match of raw.matchAll(pattern)) {
      const number = Number(match[1]);
      const total = Number(match[2]);
      if (number >= 1 && total >= number && total <= 360) {
        candidates.push({ index: match.index ?? 0, number, total });
      }
    }
  }
  if (candidates.length === 0) return null;
  candidates.sort((a, b) => a.index - b.index);
  const last = candidates[candidates.length - 1];
  return { number: last.number, total: last.total };
}

/** Atualiza o número da parcela na descrição do item (ex.: "(64/120)" -> "(65/120)"). */
export function nextBreakdownInstallmentDescription(
  description: string,
  number: number,
): string {
  const matches = [
    ...description.matchAll(/\(?\s*(\d{1,3})\s*(?:\/|DE)\s*(\d{1,3})\s*\)?/gi),
  ];
  for (let i = matches.length - 1; i >= 0; i--) {
    const match = matches[i];
    const current = Number(match[1]);
    const total = Number(match[2]);
    if (current >= 1 && total >= current && total <= 360) {
      const index = match.index ?? 0;
      const numberIndex = match[0].indexOf(match[1]);
      const replaced =
        match[0].slice(0, numberIndex) +
        String(number).padStart(match[1].length, "0") +
        match[0].slice(numberIndex + match[1].length);
      return description.slice(0, index) + replaced + description.slice(index + match[0].length);
    }
  }
  return description;
}

export type ImportParseResult = {
  format: "ofx" | "ofc" | "txt" | "pdf";
  transactions: ParsedImportTransaction[];
  ignoredLines: number;
  invoiceDueDate?: string | null;
  invoiceTotalCents?: number | null;
  itemsTotalCents?: number | null;
};

export class ImportParseError extends Error {}

export type PdfImportResultState =
  | { ok: true; result: ImportParseResult }
  | {
      ok: false;
      error: string;
      code?: "password_required" | "invalid_password" | "invalid_pdf";
    };

/** Decodifica o arquivo respeitando o charset informado no cabeçalho OFX/OFC. */
export function decodeImportFile(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  const head = new TextDecoder("latin1").decode(bytes.subarray(0, 500));
  const charset = head.match(/CHARSET\s*:\s*([A-Za-z0-9_-]+)/i)?.[1]?.toLowerCase();
  let encoding = "utf-8";
  if (charset) {
    if (charset === "1252" || charset === "windows-1252" || charset === "iso-8859-1" || charset === "latin1") {
      encoding = "windows-1252";
    } else if (charset === "utf-8" || charset === "utf8") {
      encoding = "utf-8";
    }
  } else if (!head.includes("<OFX") && !head.includes("<OFC") && !head.includes("OFCH")) {
    // Tenta UTF-8 estrito; se falhar, assume Windows-1252 (arquivos de bancos brasileiros).
    try {
      return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    } catch {
      encoding = "windows-1252";
    }
  }
  return new TextDecoder(encoding).decode(bytes);
}

export function parseImportFile(text: string, fileName = ""): ImportParseResult {
  const clean = text.replace(/^\uFEFF/, "");
  const upper = clean.toUpperCase();
  const isOfxLike =
    /<STMTTRN>/i.test(clean) ||
    /<OFX>/i.test(upper) ||
    /<OFC>/i.test(upper) ||
    /^OFCH:/m.test(upper) ||
    /OFXHEADER\s*:/i.test(upper);
  if (isOfxLike) {
    const ext = fileName.toLowerCase().split(".").pop();
    const format = ext === "ofc" || /OFCH\s*:/i.test(upper) || /<OFC>/i.test(upper) ? "ofc" : "ofx";
    return parseOfx(clean, format);
  }
  const ext = fileName.toLowerCase().split(".").pop();
  if (ext && ext !== "txt" && ext !== "csv" && ext !== "tsv") {
    throw new ImportParseError("Formato não suportado. Envie um arquivo TXT, OFX, OFC ou PDF.");
  }
  return parseTxt(clean);
}

function normalizeDate(raw: string): string | null {
  const value = raw.trim().replace(/^["']|["']$/g, "");
  let y: number, m: number, d: number;
  let match = value.match(/^(\d{4})[-/.]?(\d{2})[-/.]?(\d{2})/);
  if (match) {
    y = Number(match[1]);
    m = Number(match[2]);
    d = Number(match[3]);
  } else if ((match = value.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})/))) {
    d = Number(match[1]);
    m = Number(match[2]);
    y = Number(match[3]);
    if (y < 100) y += 2000;
  } else if ((match = value.match(/^(\d{4})(\d{2})(\d{2})/))) {
    y = Number(match[1]);
    m = Number(match[2]);
    d = Number(match[3]);
  } else {
    return null;
  }
  if (y < 1900 || y > 2200 || m < 1 || m > 12 || d < 1 || d > 31) return null;
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) return null;
  return `${String(y).padStart(4, "0")}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

/**
 * Bancos às vezes repetem o FITID (ex.: 0 em salários ou o mesmo número em
 * lançamentos diferentes). Mantém o primeiro com o ID original e numera as
 * repetições para que o índice de deduplicação não descarte lançamentos reais.
 */
function makeExternalIdsUnique(transactions: ParsedImportTransaction[]): ParsedImportTransaction[] {
  const counts = new Map<string, number>();
  for (const tx of transactions) {
    if (!tx.external_id) continue;
    const base = tx.external_id;
    const count = (counts.get(base) ?? 0) + 1;
    counts.set(base, count);
    if (count > 1) tx.external_id = `${base}#${count}`;
  }
  return transactions;
}

function ofxDate(raw: string): string | null {
  const digits = raw.trim().match(/^(\d{8})/)?.[1];
  if (!digits) return normalizeDate(raw);
  return normalizeDate(digits);
}

function parseOfx(text: string, format: "ofx" | "ofc"): ImportParseResult {
  // OFX/OFC são SGML: basta localizar os blocos <STMTTRN>...</STMTTRN>.
  // Alguns arquivos OFC usam <TRN>...</TRN>.
  const blocks = text.match(/<(?:STMTTRN|TRN)>[\s\S]*?<\/(?:STMTTRN|TRN)>/gi) ?? [];
  const transactions: ParsedImportTransaction[] = [];
  let ignored = 0;

  for (const block of blocks) {
    const field = (tag: string) => {
      const m = block.match(new RegExp(`<${tag}>\\s*([^<\\r\\n]+)`, "i"));
      return m ? m[1].trim().replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">") : "";
    };
    const date = ofxDate(field("DTPOSTED") || field("DTUSER") || field("DTBOOK"));
    const amountRaw = (field("TRNAMT") || field("AMT") || "").replace(/\s/g, "").replace(",", ".");
    const amountNum = Number(amountRaw);
    const descParts = [field("NAME"), field("MEMO")].filter(Boolean);
    const details = splitDescriptionDetails(
      descParts.join(" - ") || field("PAYEE") || "Lançamento importado",
    );
    const description = details.description.slice(0, 120) || "Lançamento importado";
    const fitid = field("FITID") || field("ID") || null;

    if (!date || !Number.isFinite(amountNum) || amountNum === 0) {
      ignored += 1;
      continue;
    }
    const cents = Math.round(Math.abs(amountNum) * 100);
    if (cents <= 0) {
      ignored += 1;
      continue;
    }
    transactions.push({
      date,
      amount_cents: cents,
      type: amountNum < 0 ? "expense" : "income",
      description,
      city: details.city,
      installment_number: details.installmentNumber,
      installment_total: details.installmentTotal,
      external_id: fitid ? `${format}:${fitid}` : null,
    });
  }

  if (transactions.length === 0 && blocks.length === 0) {
    // Tenta linhas de lançamento que usam tags alternativas OFC (ex.: <STMTREC>)
    throw new ImportParseError("Nenhum lançamento encontrado no arquivo. Verifique se é um extrato OFX/OFC válido.");
  }
  return { format, transactions: makeExternalIdsUnique(transactions), ignoredLines: ignored };
}

const MONEY_RE =
  /^\(?\s*(?:R\$\s*)?[-+]?(?:(?:\d{1,3}(?:\.\d{3})+|\d+)(?:,\d{1,2})?|\d+\.\d{1,2})\s*\)?[DC]?$/i;

function parseMoney(raw: string): number | null {
  let value = raw.trim().replace(/^["']|["']$/g, "").replace(/\s+/g, " ");
  if (!value) return null;
  let negative = false;
  if (/^\(.*\)$/.test(value)) {
    negative = true;
    value = value.slice(1, -1).trim();
  }
  const suffix = value.match(/([DC])$/i);
  if (suffix) {
    if (suffix[1].toUpperCase() === "D") negative = true;
    value = value.slice(0, -1).trim();
  }
  value = value.replace(/R\$/gi, "").trim();
  if (value.startsWith("-")) {
    negative = true;
    value = value.slice(1).trim();
  } else if (value.startsWith("+")) {
    value = value.slice(1).trim();
  }
  if (!/^(?:\d{1,3}(?:\.\d{3})+|\d+)(?:,\d{1,2})?$|^\d+(?:\.\d{1,2})?$/.test(value)) return null;
  const hasComma = value.includes(",");
  const hasDot = value.includes(".");
  let normalized = value;
  if (hasComma && hasDot) normalized = value.replace(/\./g, "").replace(",", ".");
  else if (hasComma) normalized = value.replace(",", ".");
  else if (hasDot) {
    // "1.234" com 3 casas é separador de milhar em formato brasileiro
    const lastDot = value.split(".").pop() ?? "";
    if (value.split(".").length === 2 && lastDot.length === 3 && /^\d+\.\d{3}$/.test(value)) {
      normalized = value.replace(".", "");
    }
  }
  const num = Number(normalized);
  if (!Number.isFinite(num)) return null;
  return negative ? -num : num;
}

function detectDelimiter(lines: string[]): string | null {
  const sample = lines.slice(0, 20);
  for (const delim of [";", "\t", "|"]) {
    const count = sample.filter((l) => l.split(delim).length >= 3).length;
    if (count >= Math.max(1, Math.floor(sample.length * 0.5))) return delim;
  }
  // CSV com vírgula: só usa se as linhas tiverem 3+ campos e o último parecer numérico com ponto decimal
  const commaCount = sample.filter((l) => l.split(",").length >= 3).length;
  if (commaCount >= Math.max(1, Math.floor(sample.length * 0.5))) {
    const numericLast = sample.filter((l) => {
      const parts = l.split(",");
      const last = parts[parts.length - 1].trim();
      return /^-?\d+(?:\.\d{2})?$/.test(last);
    }).length;
    if (numericLast >= Math.max(1, Math.floor(sample.length * 0.4))) return ",";
  }
  return null;
}

function normalizeHeader(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

type TxtColumns = {
  dateIdx: number;
  amountIdx: number;
  descIdxs: number[];
  dcIdx: number;
  docIdx: number;
};

function detectTxtHeader(parts: string[]): TxtColumns | null {
  let dateIdx = -1;
  let amountIdx = -1;
  let dcIdx = -1;
  let docIdx = -1;
  const descIdxs: number[] = [];
  parts.forEach((raw, i) => {
    const h = normalizeHeader(raw);
    if (h === "data" || h.startsWith("data_") || h.startsWith("data ") || h === "dt") {
      if (dateIdx === -1) dateIdx = i;
    } else if (h.includes("valor")) {
      if (amountIdx === -1) amountIdx = i;
    } else if (
      h.includes("historic") ||
      h.includes("descri") ||
      h.includes("lancamento") ||
      h === "memo" ||
      h.includes("estabelecimento") ||
      h.includes("titulo")
    ) {
      descIdxs.push(i);
    } else if (
      h === "dc" ||
      h === "d/c" ||
      h.includes("deb_cred") ||
      h.includes("deb/cred") ||
      h === "tipo" ||
      h === "natureza"
    ) {
      dcIdx = i;
    } else if (h.includes("doc") || h.startsWith("nr_") || h.includes("numero")) {
      docIdx = i;
    }
  });
  if (dateIdx === -1 || amountIdx === -1 || descIdxs.length === 0) return null;
  return { dateIdx, amountIdx, descIdxs, dcIdx, docIdx };
}

function parseTxt(text: string): ImportParseResult {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.replace(/\s+$/, ""))
    .filter((l) => l.trim().length > 0);
  if (lines.length === 0) throw new ImportParseError("O arquivo está vazio.");

  const delim = detectDelimiter(lines);
  const transactions: ParsedImportTransaction[] = [];
  let ignored = 0;

  const cleanParts = (line: string) =>
    line.split(delim as string).map((p) => p.trim().replace(/^["']|["']$/g, "").trim());

  let columns: TxtColumns | null = null;
  let skipFirst = false;
  if (delim) {
    const firstParts = cleanParts(lines[0]);
    if (!firstParts.some((p) => normalizeDate(p))) {
      columns = detectTxtHeader(firstParts);
      skipFirst = true;
    }
  }

  const pushTx = (
    date: string,
    signedAmount: number,
    description: string,
    externalId: string | null = null,
  ) => {
    if (/^saldo\s+(do\s+)?(dia|anterior|final|inicial|atual)\b/i.test(description.trim())) return;
    const cents = Math.round(Math.abs(signedAmount) * 100);
    if (cents <= 0) {
      ignored += 1;
      return;
    }
    const details = splitDescriptionDetails(description.replace(/\s+/g, " ").trim() || "Lançamento importado");
    transactions.push({
      date,
      amount_cents: cents,
      type: signedAmount < 0 ? "expense" : "income",
      description: details.description.slice(0, 120) || "Lançamento importado",
      city: details.city,
      installment_number: details.installmentNumber,
      installment_total: details.installmentTotal,
      external_id: externalId,
    });
  };

  for (let lineIdx = skipFirst ? 1 : 0; lineIdx < lines.length; lineIdx++) {
    const line = lines[lineIdx];
    let date: string | null = null;
    let amount: number | null = null;
    let description = "";
    let externalId: string | null = null;

    if (delim && columns) {
      const parts = cleanParts(line);
      date = normalizeDate(parts[columns.dateIdx] ?? "");
      const amountRaw = parts[columns.amountIdx] ?? "";
      const parsed = MONEY_RE.test(amountRaw) ? parseMoney(amountRaw) : null;
      if (!date || parsed === null) {
        ignored += 1;
        continue;
      }
      amount = parsed;
      let dc = (parts[columns.dcIdx] ?? "").toUpperCase();
      if (dc && !/^[DC]$/.test(dc)) {
        if (/^(D|DEB|DEBITO|DEBIT)/.test(dc)) dc = "D";
        else if (/^(C|CRED|CREDITO|CREDIT)/.test(dc)) dc = "C";
      }
      if (dc === "D") amount = -Math.abs(amount);
      else if (dc === "C") amount = Math.abs(amount);
      description = columns.descIdxs.map((i) => parts[i] ?? "").filter(Boolean).join(" ");
      const doc = columns.docIdx >= 0 ? (parts[columns.docIdx] ?? "").trim() : "";
      if (doc && !/^0+$/.test(doc)) externalId = `txtdoc:${date}:${doc}`;
    } else if (delim) {
      const parts = cleanParts(line);
      // Data: primeiro campo que contiver uma data
      let dateIdx = -1;
      for (let i = 0; i < parts.length; i++) {
        const d = normalizeDate(parts[i]);
        if (d) {
          date = d;
          dateIdx = i;
          break;
        }
      }
      if (!date) {
        ignored += 1;
        continue;
      }
      // Valor: último campo numérico (ignorando coluna D/C isolada)
      let amountIdx = -1;
      let dcSign = 0;
      for (let i = parts.length - 1; i > dateIdx; i--) {
        const p = parts[i];
        if (/^[DC]$/i.test(p)) {
          if (p.toUpperCase() === "D") dcSign = -1;
          continue;
        }
        if (MONEY_RE.test(p)) {
          const m = parseMoney(p);
          if (m !== null) {
            amount = m;
            amountIdx = i;
            break;
          }
        }
      }
      if (amount === null || amountIdx === -1) {
        ignored += 1;
        continue;
      }
      if (dcSign < 0 && amount > 0) amount = -amount;
      const rest = parts.filter(
        (_, i) => i !== dateIdx && i !== amountIdx && !/^[DC]$/i.test(parts[i]),
      );
      // Descarta colunas puramente numéricas (conta, número do documento)
      const textParts = rest.filter((p) => p && !/^[\d.\-/]+$/.test(p));
      description = (textParts.length > 0 ? textParts : rest).join(" ");
      const maybeDoc = rest.find((p) => /^\d{3,}$/.test(p) && !/^0+$/.test(p));
      if (maybeDoc) externalId = `txtdoc:${date}:${maybeDoc}`;
    } else {
      // Texto de largura fixa / separado por espaços
      const trimmed = line.trim();
      const dateMatch = trimmed.match(/^(\d{1,2}[/.-]\d{1,2}[/.-]\d{2,4}|\d{4}-\d{2}-\d{2}|\d{8})/);
      if (!dateMatch) {
        ignored += 1;
        continue;
      }
      date = normalizeDate(dateMatch[1]);
      const rest = trimmed.slice(dateMatch[0].length).trim();
      // Remove hora opcional no início (ex.: 08:30)
      const withoutTime = rest.replace(/^\d{1,2}:\d{2}(?::\d{2})?\s*/, "");
      // Procura o valor no final da linha (opcionalmente com D/C depois)
      const moneyMatch = withoutTime.match(
        /(\(?\s*(?:R\$\s*)?[-+]?(?:(?:\d{1,3}(?:\.\d{3})+|\d+)(?:,\d{1,2})?|\d+\.\d{1,2})\s*\)?[DC]?)\s*$/i,
      );
      if (!date || !moneyMatch) {
        ignored += 1;
        continue;
      }
      const parsed = parseMoney(moneyMatch[1]);
      if (parsed === null) {
        ignored += 1;
        continue;
      }
      amount = parsed;
      description = withoutTime.slice(0, moneyMatch.index).trim();
    }

    if (!date || amount === null) {
      ignored += 1;
      continue;
    }
    pushTx(date, amount, description, externalId);
  }

  if (transactions.length === 0) {
    throw new ImportParseError(
      "Nenhum lançamento reconhecido no TXT. Use linhas com data (dd/mm/aaaa) e valor (ex.: 15/01/2026;Supermercado;-123,45).",
    );
  }
  return { format: "txt", transactions: makeExternalIdsUnique(transactions), ignoredLines: ignored };
}

export function summarizeImport(transactions: ParsedImportTransaction[]) {
  let income = 0;
  let expense = 0;
  for (const t of transactions) {
    if (t.type === "income") income += t.amount_cents;
    else expense += t.amount_cents;
  }
  return { count: transactions.length, income, expense };
}

const PDF_AMOUNT_RE = /(?:R\$\s*)?(\d{1,3}(?:\.\d{3})*,\d{2})\s*([DC])(?=\s|$)/i;
const PDF_BRL_AMOUNT_RE = /R\$\s*(\d{1,3}(?:\.\d{3})*,\d{2})\s*$/i;
const PDF_DATE_LINE_RE = /^(\d{2})\/(\d{2})\s+(.*)$/;
const PDF_SKIP_DESC_RE =
  /^(total da fatura anterior|obrigado pelo pagamento|pagamento da fatura|saldo anterior)\b/i;
const PDF_CREDIT_DESC_RE = /^(reembolso|estorno|cr[eé]dito|devolu[cç][aã]o|chargeback)\b/i;
const PDF_MP_MOVEMENTS_RE = /^Movimenta[cç][oõ]es na fatura$/i;
const PDF_MP_CARD_HEADER_RE = /^Cart[aã]o\b/i;

type PdfAmountMatch = {
  index: number;
  amountRaw: string;
  dc: string | null;
};

/** Localiza o valor de um lançamento em formato de fatura (D/C ou R$ no fim da linha). */
function findPdfAmount(line: string): PdfAmountMatch | null {
  const withDc = line.match(PDF_AMOUNT_RE);
  if (withDc && withDc.index !== undefined) {
    return { index: withDc.index, amountRaw: withDc[1], dc: withDc[2] };
  }
  const brl = line.match(PDF_BRL_AMOUNT_RE);
  if (brl && brl.index !== undefined) {
    return { index: brl.index, amountRaw: brl[1], dc: null };
  }
  return null;
}

function referenceYearMonth(dueDate: string | null): [number, number] {
  if (dueDate) {
    return [Number(dueDate.slice(0, 4)), Number(dueDate.slice(5, 7))];
  }
  const iso = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Sao_Paulo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
  return [Number(iso.slice(0, 4)), Number(iso.slice(5, 7))];
}

/**
 * Extrai os lançamentos do texto de uma fatura de cartão de crédito
 * (ex.: Elo Caixa). O texto vem da extração do PDF no servidor.
 */
export function parseInvoicePdfText(text: string): ImportParseResult {
  const clean = text.replace(/\u00a0/g, " ").replace(/\r\n?/g, "\n");
  const dueMatch = clean.match(
    /(?:VENCIMENTO|Vence\s+em)\s*:?\s*(\d{2}\/\d{2}\/\d{4})/i,
  );
  const invoiceDueDate = dueMatch ? normalizeDate(dueMatch[1]) : null;
  const totalMatch =
    clean.match(
      /(?:VALOR\s+TOTAL\s+DESTA\s+FATURA|Total\s+a\s+pagar)\s*:?[\s\S]{0,40}?R\$\s*([\d.]+,\d{2})/i,
    ) ?? clean.match(/^Total\s+R\$\s*([\d.]+,\d{2})\s*$/m);
  const parsedTotal = totalMatch ? parseMoney(totalMatch[1]) : null;
  const invoiceTotalCents = parsedTotal !== null ? Math.round(Math.abs(parsedTotal) * 100) : null;
  const [refYear, refMonth] = referenceYearMonth(invoiceDueDate);

  const lines = clean.split("\n").map((line) => line.replace(/\s+/g, " ").trim());
  const transactions: ParsedImportTransaction[] = [];
  let ignored = 0;
  let pending: { day: string; month: string; parts: string[] } | null = null;

  const finish = (day: string, month: string, rawDescription: string, match: PdfAmountMatch) => {
    const details = splitDescriptionDetails(rawDescription.replace(/\s+/g, " ").trim());
    const description = details.description.slice(0, 120) || "Lançamento importado";
    if (PDF_SKIP_DESC_RE.test(description)) {
      ignored += 1;
      return;
    }
    const amount = parseMoney(match.amountRaw);
    if (amount === null || Math.abs(amount) <= 0) {
      ignored += 1;
      return;
    }
    const d = Number(day);
    const m = Number(month);
    const year = m > refMonth ? refYear - 1 : refYear;
    const date = normalizeDate(`${d}/${m}/${year}`);
    if (!date) {
      ignored += 1;
      return;
    }
    const cents = Math.round(Math.abs(amount) * 100);
    const type = match.dc
      ? match.dc.toUpperCase() === "C"
        ? "income"
        : "expense"
      : PDF_CREDIT_DESC_RE.test(description)
        ? "income"
        : "expense";
    const externalId = `pdf:${invoiceDueDate ?? `${refYear}-${String(refMonth).padStart(2, "0")}`}:${date}:${type}:${cents}:${description.toLowerCase()}${details.city ? `:${details.city.toLowerCase()}` : ""}`;
    transactions.push({
      date,
      amount_cents: cents,
      type,
      description,
      city: details.city,
      installment_number: details.installmentNumber,
      installment_total: details.installmentTotal,
      external_id: externalId,
    });
  };

  let skipInvoiceMovements = false;
  for (const line of lines) {
    if (!line) continue;
    if (PDF_MP_MOVEMENTS_RE.test(line)) {
      // Mercado Pago lista aqui o pagamento e os reembolsos da fatura anterior.
      skipInvoiceMovements = true;
      pending = null;
      continue;
    }
    if (PDF_MP_CARD_HEADER_RE.test(line)) {
      skipInvoiceMovements = false;
      pending = null;
      continue;
    }
    if (skipInvoiceMovements) continue;

    const dateMatch = line.match(PDF_DATE_LINE_RE);
    if (dateMatch) {
      pending = null;
      const [, day, month, rest] = dateMatch;
      const amountMatch = findPdfAmount(rest);
      if (amountMatch) {
        finish(day, month, rest.slice(0, amountMatch.index), amountMatch);
      } else {
        pending = { day, month, parts: [rest] };
      }
      continue;
    }
    if (!pending) continue;
    const amountMatch = findPdfAmount(line);
    if (amountMatch) {
      const prefix = line.slice(0, amountMatch.index).trim();
      const description = [...pending.parts, prefix].filter(Boolean).join(" ");
      finish(pending.day, pending.month, description, amountMatch);
      pending = null;
    } else if (pending.parts.length < 4) {
      pending.parts.push(line);
    }
  }

  if (transactions.length === 0) {
    throw new ImportParseError(
      "Nenhum lançamento reconhecido na fatura em PDF. Verifique se o arquivo é uma fatura de cartão de crédito com o demonstrativo de despesas.",
    );
  }
  const itemsTotalCents = transactions.reduce(
    (sum, tx) => sum + (tx.type === "income" ? -tx.amount_cents : tx.amount_cents),
    0,
  );
  return {
    format: "pdf",
    transactions: makeExternalIdsUnique(transactions),
    ignoredLines: ignored,
    invoiceDueDate,
    invoiceTotalCents,
    itemsTotalCents,
  };
}
