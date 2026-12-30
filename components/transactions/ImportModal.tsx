"use client";

import { useActionState, useEffect, useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import {
  importTransactionsAction,
  parsePdfImportAction,
  suggestCategoriesAction,
} from "@/app/finance-actions";
import { FormError, Modal, SubmitButton } from "@/components/ui";
import { formatBRL, formatDateBR } from "@/lib/format";
import {
  fallbackCategoryId,
  inferCategory,
  normalizeImportText,
} from "@/lib/import-categories";
import {
  decodeImportFile,
  ImportParseError,
  parseImportFile,
  summarizeImport,
  type ImportParseResult,
} from "@/lib/import-parse";
import type { Account, Category, ImportActionState } from "@/lib/types";
import type { CategoryHistory } from "@/lib/data";

const initial: ImportActionState = {};
const FORMAT_LABEL = { ofx: "OFX", ofc: "OFC", txt: "TXT", pdf: "PDF" } as const;

function sortByPurchaseDateDesc(transactions: ImportParseResult["transactions"]) {
  return transactions
    .map((tx, index) => ({ tx, index }))
    .sort((a, b) => {
      if (a.tx.date !== b.tx.date) return a.tx.date < b.tx.date ? 1 : -1;
      return a.index - b.index;
    })
    .map(({ tx }) => tx);
}

export function ImportModal({
  open,
  onClose,
  accounts,
  categories,
  categoryHistory = {},
  defaultAccountId,
}: {
  open: boolean;
  onClose: () => void;
  accounts: Account[];
  categories: Category[];
  categoryHistory?: CategoryHistory;
  defaultAccountId?: string;
}) {
  const router = useRouter();
  const activeAccounts = accounts.filter((a) => !a.archived);
  const expenseCategories = categories.filter((c) => c.kind === "expense");
  const incomeCategories = categories.filter((c) => c.kind === "income");
  const categoryColorOf = (id: string | null | undefined) =>
    categories.find((c) => c.id === id)?.color ?? null;
  const selectColorStyle = (id: string | null | undefined) => {
    const color = categoryColorOf(id);
    return color ? { borderColor: color, backgroundColor: `${color}14` } : undefined;
  };
  const [accountId, setAccountId] = useState(
    defaultAccountId || activeAccounts[0]?.id || accounts[0]?.id || "",
  );
  const [expenseCategoryId, setExpenseCategoryId] = useState("");
  const [incomeCategoryId, setIncomeCategoryId] = useState("");
  const [fileName, setFileName] = useState("");
  const [parsed, setParsed] = useState<ImportParseResult | null>(null);
  const [rowCategories, setRowCategories] = useState<string[]>([]);
  const [rowOutOfPattern, setRowOutOfPattern] = useState<boolean[]>([]);
  const [rowRecurring, setRowRecurring] = useState<boolean[]>([]);
  const [filterText, setFilterText] = useState("");
  const [filterCategoryId, setFilterCategoryId] = useState("");
  const [filterOutOfPattern, setFilterOutOfPattern] = useState(false);
  const [parseError, setParseError] = useState<string | null>(null);
  const [loadingFile, setLoadingFile] = useState(false);
  const [pendingPdf, setPendingPdf] = useState<File | null>(null);
  const [pdfPassword, setPdfPassword] = useState("");
  const [needsPassword, setNeedsPassword] = useState(false);
  const [state, formAction] = useActionState(importTransactionsAction, initial);
  const [aiLoading, setAiLoading] = useState(false);
  const [aiPendingRows, setAiPendingRows] = useState<number[]>([]);
  const [aiSuggested, setAiSuggested] = useState(0);
  const [aiNotes, setAiNotes] = useState<Record<number, string>>({});
  const inputRef = useRef<HTMLInputElement>(null);
  const aiRequestRef = useRef(0);
  const touchedRowsRef = useRef<Set<number>>(new Set());

  useEffect(() => {
    if (state.ok) router.refresh();
  }, [state.ok, router]);

  async function requestAiSuggestions(result: ImportParseResult, local: string[]) {
    const requestId = ++aiRequestRef.current;
    setAiSuggested(0);
    setAiNotes({});
    const missing = result.transactions
      .map((tx, index) => ({ tx, index }))
      .filter(({ index }) => !local[index])
      .map(({ tx, index }) => ({
        index,
        type: tx.type,
        description: tx.description,
        city: tx.city ?? null,
      }));
    if (missing.length === 0) {
      setAiLoading(false);
      setAiPendingRows([]);
      return;
    }
    setAiPendingRows(missing.map((item) => item.index));
    setAiLoading(true);
    try {
      const response = await suggestCategoriesAction(
        missing.map(({ type, description, city }) => ({ type, description, city })),
      );
      if (requestId !== aiRequestRef.current || !response.ok || !response.suggestions) return;
      const byRow = new Map<number, string>();
      const notes: Record<number, string> = {};
      for (const suggestion of response.suggestions) {
        const target = missing[suggestion.index];
        if (!target) continue;
        byRow.set(target.index, suggestion.category_id);
        if (suggestion.explanation) notes[target.index] = suggestion.explanation;
      }
      if (byRow.size === 0) return;
      const touched = touchedRowsRef.current;
      setRowCategories((prev) =>
        prev.map((c, i) => (touched.has(i) ? c : byRow.get(i) ?? c)),
      );
      setAiNotes((prev) => ({ ...prev, ...notes }));
      setAiSuggested(byRow.size);
    } catch {
      // Sugestão por IA é opcional; em caso de falha o usuário segue com as regras locais.
    } finally {
      if (requestId === aiRequestRef.current) {
        setAiLoading(false);
        setAiPendingRows([]);
      }
    }
  }

  function applyParsed(rawResult: ImportParseResult) {
    const result: ImportParseResult = {
      ...rawResult,
      transactions: sortByPurchaseDateDesc(rawResult.transactions),
    };
    setParsed(result);
    setFilterText("");
    setFilterCategoryId("");
    setFilterOutOfPattern(false);
    touchedRowsRef.current = new Set();
    const local = result.transactions.map((tx) => {
      const defaultCategory = tx.type === "expense" ? expenseCategoryId : incomeCategoryId;
      if (defaultCategory) return defaultCategory;
      const historyKey = `${tx.type}|${normalizeImportText(tx.description)}`;
      const historyCategory = categoryHistory[historyKey];
      if (historyCategory && categories.some((c) => c.id === historyCategory && c.kind === tx.type)) {
        return historyCategory;
      }
      return inferCategory(tx, categories) || "";
    });
    setRowCategories(
      result.transactions.map(
        (tx, i) => local[i] || fallbackCategoryId(categories, tx.type) || "",
      ),
    );
    setRowOutOfPattern(result.transactions.map(() => false));
    setRowRecurring(result.transactions.map(() => false));
    void requestAiSuggestions(result, local);
  }

  async function parsePdf(file: File, password: string) {
    setLoadingFile(true);
    setParseError(null);
    try {
      const formData = new FormData();
      formData.set("file", file);
      if (password) formData.set("password", password);
      const response = await parsePdfImportAction(formData);
      if (!response.ok) {
        if (response.code === "password_required") {
          setNeedsPassword(true);
          setParsed(null);
          setRowCategories([]);
          setRowOutOfPattern([]);
          setRowRecurring([]);
          setParseError(password ? response.error : null);
          return;
        }
        if (response.code === "invalid_password") {
          setNeedsPassword(true);
          setParsed(null);
          setRowCategories([]);
          setRowOutOfPattern([]);
          setRowRecurring([]);
          setParseError(response.error);
          return;
        }
        setNeedsPassword(false);
        setParsed(null);
        setRowCategories([]);
        setRowOutOfPattern([]);
        setRowRecurring([]);
        setParseError(response.error);
        return;
      }
      setNeedsPassword(false);
      setPdfPassword("");
      applyParsed(response.result);
    } catch {
      setParseError("Não foi possível ler o PDF. Verifique se o arquivo é válido.");
    } finally {
      setLoadingFile(false);
    }
  }

  async function handleFile(file: File | undefined) {
    if (!file) return;
    aiRequestRef.current++;
    touchedRowsRef.current = new Set();
    setAiLoading(false);
    setAiPendingRows([]);
    setAiSuggested(0);
    setAiNotes({});
    setFileName(file.name);
    setParsed(null);
    setRowCategories([]);
    setRowOutOfPattern([]);
    setRowRecurring([]);
    setFilterText("");
    setFilterCategoryId("");
    setFilterOutOfPattern(false);
    setParseError(null);
    setNeedsPassword(false);
    setPdfPassword("");

    const isPdf = file.name.toLowerCase().endsWith(".pdf") || file.type === "application/pdf";
    if (isPdf) {
      setPendingPdf(file);
      await parsePdf(file, "");
      return;
    }
    setPendingPdf(null);
    setLoadingFile(true);
    try {
      const buffer = await file.arrayBuffer();
      const text = decodeImportFile(buffer);
      const result = parseImportFile(text, file.name);
      applyParsed(result);
    } catch (err) {
      setParseError(
        err instanceof ImportParseError
          ? err.message
          : "Não foi possível ler o arquivo. Verifique se ele é um TXT, OFX, OFC ou PDF válido.",
      );
    } finally {
      setLoadingFile(false);
    }
  }

  async function handlePasswordSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!pendingPdf) return;
    const password = pdfPassword.trim();
    if (!password) {
      setParseError("Informe a senha do PDF.");
      return;
    }
    await parsePdf(pendingPdf, password);
  }

  const summary = parsed ? summarizeImport(parsed.transactions) : null;
  const listAccounts = activeAccounts.length > 0 ? activeAccounts : accounts;
  const futureInstallments = parsed
    ? parsed.transactions.reduce((sum, tx) => {
        const n = tx.installment_number ?? 0;
        const total = tx.installment_total ?? 0;
        return sum + (tx.type === "expense" && total > n ? total - n : 0);
      }, 0)
    : 0;
  const recurringCount = parsed
    ? parsed.transactions.filter((tx, i) => tx.type === "expense" && rowRecurring[i]).length
    : 0;
  const invoiceMismatch =
    parsed != null &&
    parsed.invoiceTotalCents != null &&
    parsed.itemsTotalCents != null &&
    Math.abs(parsed.invoiceTotalCents - parsed.itemsTotalCents) > 1;

  function applyDefaultCategory(kind: "expense" | "income", categoryId: string) {
    if (kind === "expense") setExpenseCategoryId(categoryId);
    else setIncomeCategoryId(categoryId);
    if (!parsed) return;
    const value = categoryId || fallbackCategoryId(categories, kind) || "";
    parsed.transactions.forEach((tx, i) => {
      if (tx.type === kind) touchedRowsRef.current.add(i);
    });
    setRowCategories((prev) =>
      parsed.transactions.map((tx, i) => (tx.type === kind ? value : prev[i] ?? "")),
    );
  }

  function setRowCategory(index: number, categoryId: string) {
    touchedRowsRef.current.add(index);
    setRowCategories((prev) => prev.map((c, i) => (i === index ? categoryId : c)));
  }

  function setRowOutOfPatternAt(index: number, value: boolean) {
    setRowOutOfPattern((prev) => prev.map((v, i) => (i === index ? value : v)));
  }

  function setRowRecurringAt(index: number, value: boolean) {
    setRowRecurring((prev) => prev.map((v, i) => (i === index ? value : v)));
  }

  const payload = parsed
    ? JSON.stringify(
        parsed.transactions.map((tx, i) => ({
          ...tx,
          category_id: rowCategories[i] || null,
          ignore_for_history: rowOutOfPattern[i] ?? false,
          recurrence: rowRecurring[i] ? "monthly" : null,
        })),
      )
    : "";

  const filterTokens = normalizeImportText(filterText).split(" ").filter(Boolean);
  const hasActiveFilter =
    filterTokens.length > 0 ||
    filterCategoryId !== "" ||
    filterOutOfPattern;
  const visibleRows = parsed
    ? parsed.transactions
        .map((tx, index) => ({ tx, index }))
        .filter(({ tx, index }) => {
          if (filterTokens.length > 0) {
            const description = normalizeImportText(tx.description);
            if (!filterTokens.every((token) => description.includes(token))) return false;
          }
          if (filterCategoryId === "__none__") {
            if (rowCategories[index]) return false;
          } else if (filterCategoryId && rowCategories[index] !== filterCategoryId) {
            return false;
          }
          if (filterOutOfPattern && !(rowOutOfPattern[index] ?? false)) return false;
          return true;
        })
    : [];

  function clearFilters() {
    setFilterText("");
    setFilterCategoryId("");
    setFilterOutOfPattern(false);
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={parsed ? "Revisar lançamentos da importação" : "Importar extrato ou fatura"}
      wide
      xl
    >
      {state.ok ? (
        <div className="space-y-4">
          <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
            <p className="font-semibold">
              {state.imported} lançamento(s) importado(s) com sucesso.
            </p>
            {!!state.reconciled && (
              <p className="mt-1 text-emerald-700">
                {state.reconciled} lançamento(s) conciliado(s) com lançamentos recorrentes
                existentes de mesmo valor no mês.
              </p>
            )}
            {!!state.skipped && (
              <p className="mt-1 text-emerald-700">
                {state.skipped} lançamento(s) já existiam na conta e foram ignorados.
              </p>
            )}
          </div>
          <div className="flex justify-end">
            <button type="button" onClick={onClose} className="btn-primary">Concluir</button>
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          <div>
            <label className="label" htmlFor="import-account">Conta/cartão de destino</label>
            <select
              id="import-account"
              name="account_id"
              value={accountId}
              onChange={(e) => setAccountId(e.target.value)}
              className="input"
            >
              <option value="" disabled>Selecione...</option>
              {listAccounts.map((a) => (
                <option key={a.id} value={a.id}>{a.name}</option>
              ))}
            </select>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="label" htmlFor="import-category-expense">Categoria padrão das despesas</label>
              <div className="relative">
                <span
                  aria-hidden
                  className="pointer-events-none absolute left-2.5 top-1/2 h-2.5 w-2.5 -translate-y-1/2 rounded-full"
                  style={{ background: categoryColorOf(expenseCategoryId) ?? "#cbd5e1" }}
                />
                <select
                  id="import-category-expense"
                  value={expenseCategoryId}
                  onChange={(e) => applyDefaultCategory("expense", e.target.value)}
                  className="input pl-7"
                  style={selectColorStyle(expenseCategoryId)}
                >
                  <option value="">Nenhuma (sugerir por item)</option>
                  {expenseCategories.map((c) => (
                    <option key={c.id} value={c.id}>{c.name}</option>
                  ))}
                </select>
              </div>
            </div>
            <div>
              <label className="label" htmlFor="import-category-income">Categoria padrão das receitas</label>
              <div className="relative">
                <span
                  aria-hidden
                  className="pointer-events-none absolute left-2.5 top-1/2 h-2.5 w-2.5 -translate-y-1/2 rounded-full"
                  style={{ background: categoryColorOf(incomeCategoryId) ?? "#cbd5e1" }}
                />
                <select
                  id="import-category-income"
                  value={incomeCategoryId}
                  onChange={(e) => applyDefaultCategory("income", e.target.value)}
                  className="input pl-7"
                  style={selectColorStyle(incomeCategoryId)}
                >
                  <option value="">Nenhuma (sugerir por item)</option>
                  {incomeCategories.map((c) => (
                    <option key={c.id} value={c.id}>{c.name}</option>
                  ))}
                </select>
              </div>
            </div>
          </div>

          <div>
            <label className="label" htmlFor="import-file">Arquivo (TXT, OFX, OFC ou PDF)</label>
            <input
              ref={inputRef}
              id="import-file"
              type="file"
              accept=".txt,.ofx,.ofc,.csv,.pdf,text/plain,application/pdf"
              onChange={(e) => handleFile(e.target.files?.[0])}
              className="block w-full cursor-pointer rounded-xl border border-dashed border-slate-300 bg-slate-50 px-3.5 py-4 text-sm text-slate-600 file:mr-3 file:cursor-pointer file:rounded-lg file:border-0 file:bg-emerald-600 file:px-3 file:py-1.5 file:text-sm file:font-semibold file:text-white hover:border-emerald-400"
            />
            <p className="mt-1.5 text-xs text-slate-500">
              Extratos bancários em OFX/OFC, TXT com data e valor (ex.: 15/01/2026;Supermercado;-123,45)
              ou faturas de cartão de crédito em PDF, com ou sem senha.
            </p>
          </div>

          {needsPassword && pendingPdf && (
            <form
              onSubmit={handlePasswordSubmit}
              className="space-y-2 rounded-xl border border-amber-200 bg-amber-50 p-3.5"
            >
              <label className="label" htmlFor="import-pdf-password">Senha do PDF</label>
              <div className="flex gap-2">
                <input
                  id="import-pdf-password"
                  type="password"
                  value={pdfPassword}
                  onChange={(e) => setPdfPassword(e.target.value)}
                  placeholder="Digite a senha do arquivo"
                  autoComplete="off"
                  className="input"
                />
                <button
                  type="submit"
                  disabled={loadingFile || !pdfPassword.trim()}
                  className="btn-primary shrink-0"
                >
                  {loadingFile ? "Abrindo..." : "Desbloquear"}
                </button>
              </div>
              <p className="text-xs text-amber-800">
                Este PDF está protegido por senha. A senha é usada apenas para ler o arquivo e não é armazenada.
              </p>
            </form>
          )}

          {loadingFile && <p className="text-sm text-slate-500">Lendo arquivo...</p>}
          <FormError error={parseError ?? state.error} />

          {parsed && summary && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 rounded-xl bg-slate-50 px-3.5 py-2.5 text-sm">
                <span className="badge bg-emerald-100 text-emerald-700">{FORMAT_LABEL[parsed.format]}</span>
                <span className="font-semibold text-slate-800">{summary.count} lançamento(s)</span>
                <span className="text-emerald-600">Receitas: {formatBRL(summary.income)}</span>
                <span className="text-rose-600">Despesas: {formatBRL(summary.expense)}</span>
                {parsed.ignoredLines > 0 && (
                  <span className="text-slate-500">{parsed.ignoredLines} linha(s) ignorada(s)</span>
                )}
                {parsed.invoiceDueDate && (
                  <span className="text-slate-600">Vencimento: {formatDateBR(parsed.invoiceDueDate)}</span>
                )}
                {parsed.invoiceTotalCents != null && (
                  <span className="text-slate-600">Total da fatura: {formatBRL(parsed.invoiceTotalCents)}</span>
                )}
                {futureInstallments > 0 && (
                  <span className="text-violet-700">
                    {futureInstallments} parcela(s) futura(s) serão criadas
                  </span>
                )}
                {recurringCount > 0 && (
                  <span className="text-sky-700">
                    {recurringCount} despesa(s) recorrente(s) mensal(is)
                  </span>
                )}
                {aiLoading && (
                  <span
                    role="status"
                    aria-live="polite"
                    className="flex items-center gap-1.5 font-medium text-emerald-700"
                  >
                    <span
                      aria-hidden
                      className="inline-block h-3.5 w-3.5 shrink-0 animate-spin rounded-full border-2 border-emerald-600 border-t-transparent"
                    />
                    Buscando categorias...
                  </span>
                )}
              </div>

              {invoiceMismatch && parsed && (
                <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-800">
                  <p className="font-semibold">
                    O total da fatura ({formatBRL(parsed.invoiceTotalCents ?? 0)}) não confere com a soma dos itens
                    lidos ({formatBRL(parsed.itemsTotalCents ?? 0)}).
                  </p>
                  <p className="mt-1">
                    O PDF pode não ter sido lido corretamente. Revise os lançamentos antes de importar.
                  </p>
                </div>
              )}

              <div className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,220px)]">
                <input
                  type="search"
                  value={filterText}
                  onChange={(e) => setFilterText(e.target.value)}
                  placeholder="Filtrar por descrição..."
                  aria-label="Filtrar por descrição"
                  className="input"
                />
                <div className="relative">
                  <span
                    aria-hidden
                    className="pointer-events-none absolute left-2.5 top-1/2 h-2.5 w-2.5 -translate-y-1/2 rounded-full"
                    style={{ background: categoryColorOf(filterCategoryId) ?? "#cbd5e1" }}
                  />
                  <select
                    aria-label="Filtrar por categoria"
                    value={filterCategoryId}
                    onChange={(e) => setFilterCategoryId(e.target.value)}
                    className="input pl-7"
                    style={selectColorStyle(filterCategoryId)}
                  >
                    <option value="">Todas as categorias</option>
                    <optgroup label="Despesas">
                      {expenseCategories.map((c) => (
                        <option key={c.id} value={c.id}>{c.name}</option>
                      ))}
                    </optgroup>
                    <optgroup label="Receitas">
                      {incomeCategories.map((c) => (
                        <option key={c.id} value={c.id}>{c.name}</option>
                      ))}
                    </optgroup>
                  </select>
                </div>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-xs text-slate-500">
                <span>
                  {hasActiveFilter
                    ? `Mostrando ${visibleRows.length} de ${parsed.transactions.length} lançamentos, ordenados por data da compra (mais recentes primeiro).`
                    : `Exibindo todos os ${parsed.transactions.length} lançamentos, ordenados por data da compra (mais recentes primeiro).`}
                </span>
                <div className="flex flex-wrap items-center gap-3">
                  <label className="flex cursor-pointer items-center gap-1.5 font-medium text-slate-600">
                    <input
                      type="checkbox"
                      checked={filterOutOfPattern}
                      onChange={(e) => setFilterOutOfPattern(e.target.checked)}
                      className="h-3.5 w-3.5 cursor-pointer rounded border-slate-300 accent-emerald-600"
                    />
                    Somente fora do padrão
                  </label>
                  {hasActiveFilter && (
                    <button type="button" onClick={clearFilters} className="font-medium text-emerald-700 hover:underline">
                      Limpar filtros
                    </button>
                  )}
                </div>
              </div>
              {visibleRows.length === 0 ? (
                <p className="rounded-xl border border-dashed border-slate-200 bg-slate-50 px-4 py-8 text-center text-sm text-slate-500">
                  Nenhum lançamento corresponde aos filtros.
                </p>
              ) : (
              <ul className="space-y-2">
                {visibleRows.map(({ tx, index: i }) => (
                  <li
                    key={`${tx.date}-${i}`}
                    className="rounded-xl border border-slate-200 bg-white p-3"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="break-words text-sm font-medium text-slate-800">{tx.description}</p>
                        <p className="mt-0.5 text-xs text-slate-500">
                          {formatDateBR(tx.date)}
                          {tx.city ? ` · ${tx.city}` : ""}
                        </p>
                        {tx.installment_number && tx.installment_total ? (
                          <span className="mt-1 inline-block rounded bg-violet-100 px-1.5 py-0.5 text-[10px] font-semibold text-violet-700">
                            Parcelada {tx.installment_number}/{tx.installment_total}
                            {tx.installment_total > tx.installment_number
                              ? ` · +${tx.installment_total - tx.installment_number} futura(s)`
                              : ""}
                          </span>
                        ) : null}
                      </div>
                      <span
                        className={`shrink-0 whitespace-nowrap text-sm font-bold ${
                          tx.type === "income" ? "text-emerald-600" : "text-slate-800"
                        }`}
                      >
                        {tx.type === "income" ? "+" : "−"}
                        {formatBRL(tx.amount_cents)}
                      </span>
                    </div>
                    <div className="mt-2 flex flex-wrap items-center gap-2">
                      <div className="relative min-w-0 flex-1">
                        <span
                          aria-hidden
                          className="pointer-events-none absolute left-2.5 top-1/2 h-2.5 w-2.5 -translate-y-1/2 rounded-full"
                          style={{ background: categoryColorOf(rowCategories[i]) ?? "#cbd5e1" }}
                        />
                        <select
                          aria-label={`Categoria de ${tx.description}`}
                          title={aiNotes[i]}
                          value={rowCategories[i] ?? ""}
                          onChange={(e) => setRowCategory(i, e.target.value)}
                          className="w-full rounded-lg border border-slate-300 bg-white py-1.5 pl-7 pr-2.5 text-xs text-slate-800 outline-none focus:border-emerald-500"
                          style={selectColorStyle(rowCategories[i])}
                        >
                          {!fallbackCategoryId(categories, tx.type) && (
                            <option value="">
                              {tx.type === "income" ? "Outras receitas" : "Outras despesas"}
                            </option>
                          )}
                          {(tx.type === "expense" ? expenseCategories : incomeCategories).map((c) => (
                            <option key={c.id} value={c.id}>{c.name}</option>
                          ))}
                        </select>
                      </div>
                      {aiPendingRows.includes(i) && (
                        <span
                          aria-label="Buscando categoria"
                          title="Buscando categoria com a IA..."
                          className="inline-block h-3.5 w-3.5 shrink-0 animate-spin rounded-full border-2 border-emerald-600 border-t-transparent"
                        />
                      )}
                      {tx.type === "expense" &&
                        tx.installment_number == null &&
                        tx.installment_total == null && (
                          <label
                            title="Marque para criar automaticamente as próximas ocorrências mensais desta despesa."
                            className="flex shrink-0 cursor-pointer items-center gap-1.5 text-[11px] font-medium text-slate-600"
                          >
                            <input
                              type="checkbox"
                              checked={rowRecurring[i] ?? false}
                              onChange={(e) => setRowRecurringAt(i, e.target.checked)}
                              className="h-3.5 w-3.5 cursor-pointer rounded border-slate-300 accent-sky-600"
                            />
                            Recorrente
                          </label>
                        )}
                      <label
                        title="Marque se este lançamento está fora do padrão: a categoria escolhida não será considerada como padrão em classificações futuras."
                        className="flex shrink-0 cursor-pointer items-center gap-1.5 text-[11px] font-medium text-slate-600"
                      >
                        <input
                          type="checkbox"
                          checked={rowOutOfPattern[i] ?? false}
                          onChange={(e) => setRowOutOfPatternAt(i, e.target.checked)}
                          className="h-3.5 w-3.5 cursor-pointer rounded border-slate-300 accent-emerald-600"
                        />
                        Fora do padrão
                      </label>
                    </div>
                  </li>
                ))}
              </ul>
              )}
              <p className="text-xs text-slate-500">
                Arquivo selecionado: <span className="font-medium text-slate-700">{fileName}</span>. As categorias são
                sugeridas automaticamente pela descrição; defina uma categoria padrão ou ajuste item a item. Marque
                <span className="font-medium text-slate-700"> Fora do padrão</span> nos itens excepcionais para que a
                categoria escolhida não seja usada como padrão em classificações futuras.
              </p>
              {aiLoading && (
                <p role="status" aria-live="polite" className="flex items-center gap-2 text-xs text-emerald-700">
                  <span
                    aria-hidden
                    className="inline-block h-3.5 w-3.5 shrink-0 animate-spin rounded-full border-2 border-emerald-600 border-t-transparent"
                  />
                  Buscando categorias para os lançamentos sem categoria...
                </p>
              )}
              {!aiLoading && aiSuggested > 0 && (
                <p className="text-xs text-emerald-700">
                  {aiSuggested} categoria(s) sugerida(s) pela IA. Revise antes de importar.
                </p>
              )}
            </div>
          )}

          <form action={formAction} className="flex justify-end gap-2 pt-1">
            <input type="hidden" name="account_id" value={accountId} />
            <input type="hidden" name="category_expense_id" value={expenseCategoryId} />
            <input type="hidden" name="category_income_id" value={incomeCategoryId} />
            <input type="hidden" name="transactions" value={payload} />
            <input type="hidden" name="invoice_due_date" value={parsed?.invoiceDueDate ?? ""} />
            <input
              type="hidden"
              name="invoice_total_cents"
              value={parsed?.invoiceTotalCents != null ? String(parsed.invoiceTotalCents) : ""}
            />
            <button type="button" onClick={onClose} className="btn-secondary">Cancelar</button>
            <SubmitButton
              className="btn-primary"
              pendingLabel="Importando..."
              disabled={!parsed || !accountId}
            >
              {parsed ? `Importar ${parsed.transactions.length} lançamento(s)` : "Importar"}
            </SubmitButton>
          </form>
        </div>
      )}
    </Modal>
  );
}
