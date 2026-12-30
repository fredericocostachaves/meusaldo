"use server";

import { createHash } from "node:crypto";
import { revalidatePath } from "next/cache";
import { sql } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import {
  addMonthsToDate,
  invoiceMonthForDueDate,
  isValidISODate,
  isValidMonth,
  parseAmountToCents,
} from "@/lib/format";
import {
  createInstallmentOccurrences,
  createRecurringOccurrences,
  getCategories,
  syncBreakdownDeductionTransactions,
  syncBreakdownInstallments,
} from "@/lib/data";
import { FALLBACK_CATEGORY_NAMES, normalizeImportText } from "@/lib/import-categories";
import { suggestCategoriesWithGemini } from "@/lib/gemini-categories";
import {
  ImportParseError,
  nextBreakdownInstallmentDescription,
  parseBreakdownInstallment,
  splitDescriptionDetails,
  type PdfImportResultState,
} from "@/lib/import-parse";
import { extractPdfInvoice, PdfImportError } from "@/lib/pdf-import";
import { RECURRENCE_FREQUENCIES } from "@/lib/types";
import type {
  ActionState,
  CategorySuggestion,
  ImportActionState,
  RecurrenceFrequency,
  SuggestCategoriesState,
} from "@/lib/types";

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

const FALLBACK_COLORS: Record<"income" | "expense", string> = {
  income: "#84cc16",
  expense: "#94a3b8",
};

async function ensureFallbackCategory(
  userId: string,
  kind: "income" | "expense",
): Promise<string> {
  const name = FALLBACK_CATEGORY_NAMES[kind];
  const existing = await sql`
    SELECT id FROM categories
    WHERE user_id = ${userId} AND kind = ${kind} AND lower(name) = lower(${name})
    LIMIT 1`;
  if (existing.length > 0) return String(existing[0].id);
  const inserted = await sql`
    INSERT INTO categories (user_id, name, kind, color)
    VALUES (${userId}, ${name}, ${kind}, ${FALLBACK_COLORS[kind]})
    ON CONFLICT DO NOTHING
    RETURNING id`;
  if (inserted.length > 0) return String(inserted[0].id);
  const again = await sql`
    SELECT id FROM categories
    WHERE user_id = ${userId} AND kind = ${kind} AND lower(name) = lower(${name})
    LIMIT 1`;
  if (again.length > 0) return String(again[0].id);
  throw new Error("Não foi possível obter a categoria padrão.");
}

function nextInstallmentDescription(description: string, number: number): string {
  return nextBreakdownInstallmentDescription(description, number);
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
  const recurrenceRaw = text(formData, "recurrence");
  let recurrence: RecurrenceFrequency | null = null;
  const skipMonths = [
    ...new Set(
      formData
        .getAll("skip_months")
        .map((value) => Number(value))
        .filter((value) => Number.isInteger(value) && value >= 1 && value <= 12),
    ),
  ].sort((a, b) => a - b);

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
    if (!RECURRENCE_FREQUENCIES.includes(recurrenceRaw as RecurrenceFrequency)) {
      if (recurrenceRaw) return fail("Recorrência inválida.");
      recurrence = null;
    } else {
      recurrence = recurrenceRaw as RecurrenceFrequency;
    }
    if (categoryId) {
      const rows = await sql`
        SELECT id FROM categories
        WHERE id = ${categoryId} AND user_id = ${user.id} AND kind = ${type} LIMIT 1`;
      if (rows.length === 0) return fail("Selecione uma categoria compatível com o tipo.");
    } else {
      categoryId = await ensureFallbackCategory(user.id, type as "income" | "expense");
    }
  }

  const categoryValue = categoryId || null;
  const transferValue = transferAccountId || null;
  const installment = type === "expense" ? parseBreakdownInstallment(description) : null;
  const hasInstallments = Boolean(installment && installment.total > installment.number);
  if (hasInstallments) recurrence = null;

  const isRecurring = recurrence !== null && (type === "income" || type === "expense");
  const effectiveSkipMonths = isRecurring ? skipMonths : [];
  let savedId: string;

  if (id) {
    const existing = await sql`
      SELECT recurrence_parent_id, breakdown_item_id FROM transactions
      WHERE id = ${id} AND user_id = ${user.id}
      LIMIT 1`;
    if (existing.length === 0) return fail("Lançamento não encontrado.");
    if (existing[0].breakdown_item_id) {
      return fail(
        "Esta despesa é gerada pelo detalhamento da receita. Edite ou exclua o item no detalhamento.",
      );
    }
    const existingParentId = existing[0].recurrence_parent_id
      ? String(existing[0].recurrence_parent_id)
      : null;
    const keepParentId =
      existingParentId && (recurrence || installment) ? existingParentId : null;
    const rows = await sql`
      UPDATE transactions
      SET type = ${type}, amount_cents = ${amount}, description = ${description},
          date = ${date}::date, account_id = ${accountId}, category_id = ${categoryValue},
          transfer_account_id = ${transferValue}, notes = ${notes}, recurrence = ${recurrence},
          recurrence_parent_id = ${keepParentId}::uuid
      WHERE id = ${id} AND user_id = ${user.id}
      RETURNING id`;
    if (rows.length === 0) return fail("Lançamento não encontrado.");
    savedId = String(rows[0].id);

    // Ao editar o lançamento principal, recria as ocorrências futuras sem duplicar.
    if (!existingParentId) {
      await sql`
        UPDATE transactions
        SET recurrence_skip_months = ARRAY(
          SELECT jsonb_array_elements_text(${JSON.stringify(effectiveSkipMonths)}::jsonb)::smallint
        )
        WHERE id = ${savedId}::uuid AND user_id = ${user.id}`;
      await sql`
        DELETE FROM transactions
        WHERE user_id = ${user.id} AND recurrence_parent_id = ${savedId}`;
      if (isRecurring && recurrence) {
        await createRecurringOccurrences(user.id, savedId, {
          type,
          amountCents: amount,
          description,
          date,
          accountId,
          categoryId: categoryValue,
          notes,
          recurrence,
          skipMonths: effectiveSkipMonths,
        });
      }
      if (hasInstallments && installment) {
        await createInstallmentOccurrences(user.id, savedId, {
          type,
          amountCents: amount,
          description,
          date,
          accountId,
          categoryId: categoryValue,
          notes,
          installmentNumber: installment.number,
          installmentTotal: installment.total,
        });
      }
    } else {
      // Editando uma ocorrência: se os meses pulados mudaram, atualiza a raiz e recria a série.
      const rootRows = await sql`
        SELECT id, type, amount_cents, description, to_char(date, 'YYYY-MM-DD') AS date,
          account_id, category_id, notes, recurrence, recurrence_skip_months
        FROM transactions
        WHERE id = ${existingParentId}::uuid AND user_id = ${user.id}
        LIMIT 1`;
      const root = rootRows[0];
      if (root) {
        const oldSkip = Array.isArray(root.recurrence_skip_months)
          ? (root.recurrence_skip_months as unknown[])
              .map(Number)
              .sort((a, b) => a - b)
          : [];
        const newSkip = root.recurrence ? effectiveSkipMonths : [];
        const changed =
          oldSkip.length !== newSkip.length ||
          oldSkip.some((value, index) => value !== newSkip[index]);
        if (changed) {
          await sql`
            UPDATE transactions
            SET recurrence_skip_months = ARRAY(
              SELECT jsonb_array_elements_text(${JSON.stringify(newSkip)}::jsonb)::smallint
            )
            WHERE id = ${existingParentId}::uuid AND user_id = ${user.id}`;
          await sql`
            DELETE FROM transactions
            WHERE user_id = ${user.id} AND recurrence_parent_id = ${existingParentId}::uuid`;
          if (root.recurrence) {
            await createRecurringOccurrences(user.id, existingParentId, {
              type: String(root.type),
              amountCents: Number(root.amount_cents),
              description: String(root.description),
              date: String(root.date),
              accountId: String(root.account_id),
              categoryId: root.category_id ? String(root.category_id) : null,
              notes: (root.notes as string | null) ?? null,
              recurrence: String(root.recurrence) as RecurrenceFrequency,
              skipMonths: newSkip,
            });
          }
        }
      }
    }
  } else {
    const inserted = await sql`
      INSERT INTO transactions
        (user_id, type, amount_cents, description, date, account_id, category_id,
         transfer_account_id, notes, recurrence, recurrence_skip_months)
      VALUES (${user.id}, ${type}, ${amount}, ${description}, ${date}::date,
              ${accountId}, ${categoryValue}, ${transferValue}, ${notes}, ${recurrence},
              ARRAY(
                SELECT jsonb_array_elements_text(${JSON.stringify(effectiveSkipMonths)}::jsonb)::smallint
              ))
      RETURNING id`;
    savedId = String(inserted[0].id);
    if (isRecurring && recurrence) {
      await createRecurringOccurrences(user.id, savedId, {
        type,
        amountCents: amount,
        description,
        date,
        accountId,
        categoryId: categoryValue,
        notes,
        recurrence,
        skipMonths: effectiveSkipMonths,
      });
    }
    if (hasInstallments && installment) {
      await createInstallmentOccurrences(user.id, savedId, {
        type,
        amountCents: amount,
        description,
        date,
        accountId,
        categoryId: categoryValue,
        notes,
        installmentNumber: installment.number,
        installmentTotal: installment.total,
      });
    }
  }
  await syncBreakdownDeductionTransactions(user.id);
  revalidatePath("/", "layout");
  return { ok: true };
}

export async function saveBreakdownItemAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const user = await requireUser();
  const id = text(formData, "id");
  const transactionId = text(formData, "transaction_id");
  const kind = text(formData, "kind");
  const description = text(formData, "description");
  const amount = parseAmountToCents(formData.get("amount"));
  const frequencyRaw = text(formData, "frequency");
  let categoryId = text(formData, "category_id");

  if (kind !== "earning" && kind !== "deduction") return fail("Tipo de item inválido.");
  if (!transactionId) return fail("Lançamento não informado.");
  if (description.length < 1 || description.length > 120) return fail("Informe uma descrição.");
  if (!Number.isFinite(amount) || amount <= 0) return fail("Informe um valor maior que zero.");

  const txRows = await sql`
    SELECT id, to_char(date, 'YYYY-MM-DD') AS date FROM transactions
    WHERE id = ${transactionId} AND user_id = ${user.id} AND type = 'income'
    LIMIT 1`;
  if (txRows.length === 0) return fail("Receita não encontrada.");
  const txDate = String(txRows[0].date);

  const detectedInstallment = parseBreakdownInstallment(description);
  const installmentNumber = detectedInstallment ? detectedInstallment.number : null;
  const installmentTotal = detectedInstallment ? detectedInstallment.total : null;
  const installmentEndDate = detectedInstallment
    ? addMonthsToDate(txDate, detectedInstallment.total - detectedInstallment.number)
    : null;
  const isInstallment = detectedInstallment !== null;
  const frequency = isInstallment
    ? "monthly"
    : frequencyRaw === "annual"
      ? "annual"
      : "monthly";

  if (kind === "deduction") {
    if (categoryId) {
      const categoryRows = await sql`
        SELECT id FROM categories
        WHERE id = ${categoryId} AND user_id = ${user.id} AND kind = 'expense'
        LIMIT 1`;
      if (categoryRows.length === 0) return fail("Categoria de desconto inválida.");
    } else {
      categoryId = await ensureFallbackCategory(user.id, "expense");
    }
  } else {
    categoryId = "";
  }
  const categoryValue = kind === "deduction" ? categoryId : null;

  if (id) {
    const existingRows = await sql`
      SELECT installment_parent_id FROM transaction_breakdown_items
      WHERE id = ${id} AND user_id = ${user.id} AND transaction_id = ${transactionId}
      LIMIT 1`;
    if (existingRows.length === 0) return fail("Item não encontrado.");
    const isChild = Boolean(existingRows[0].installment_parent_id);

    if (isChild) {
      // Parcelas futuras são geradas a partir da 1ª parcela; edição individual mantém o vínculo.
      await sql`
        UPDATE transaction_breakdown_items
        SET kind = ${kind}, description = ${description}, amount_cents = ${amount},
            frequency = ${frequency}, category_id = ${categoryValue}
        WHERE id = ${id} AND user_id = ${user.id} AND transaction_id = ${transactionId}`;
    } else {
      await sql`
        UPDATE transaction_breakdown_items
        SET kind = ${kind}, description = ${description}, amount_cents = ${amount},
            frequency = ${frequency}, category_id = ${categoryValue},
            installment_number = ${installmentNumber},
            installment_total = ${installmentTotal},
            installment_end_date = ${installmentEndDate}::date
        WHERE id = ${id} AND user_id = ${user.id} AND transaction_id = ${transactionId}
        RETURNING id`;
      await sql`
        DELETE FROM transaction_breakdown_items
        WHERE user_id = ${user.id} AND installment_parent_id = ${id}::uuid`;
      if (isInstallment) {
        await syncBreakdownInstallments(user.id, id);
      }
    }
  } else {
    const inserted = await sql`
      INSERT INTO transaction_breakdown_items
        (user_id, transaction_id, kind, description, amount_cents, frequency, category_id,
         installment_number, installment_total, installment_end_date)
      VALUES (${user.id}, ${transactionId}, ${kind}, ${description}, ${amount},
              ${frequency}, ${categoryValue},
              ${installmentNumber}, ${installmentTotal}, ${installmentEndDate}::date)
      RETURNING id`;
    if (isInstallment) {
      await syncBreakdownInstallments(user.id, String(inserted[0].id));
    }
  }
  await syncBreakdownDeductionTransactions(user.id);
  revalidatePath("/", "layout");
  return { ok: true };
}

export async function deleteBreakdownItemAction(formData: FormData): Promise<void> {
  const user = await requireUser();
  const id = text(formData, "id");
  await sql`
    DELETE FROM transaction_breakdown_items
    WHERE id = ${id} AND user_id = ${user.id}`;
  revalidatePath("/", "layout");
}

async function reconcileCardInvoicePayments(userId: string): Promise<void> {
  const invoices = await sql`
    SELECT id, account_id, to_char(due_date, 'YYYY-MM-DD') AS due_date, total_cents
    FROM credit_card_invoices
    WHERE user_id = ${userId}
      AND payment_transaction_id IS NULL
      AND due_date IS NOT NULL`;
  for (const invoice of invoices) {
    if (invoice.total_cents == null) continue;
    const dueDate = String(invoice.due_date);
    const invoiceId = String(invoice.id);
    const matches = await sql`
      SELECT t.id
      FROM transactions t
      JOIN accounts a ON a.id = t.account_id
      WHERE t.user_id = ${userId}
        AND a.type <> 'credit'
        AND t.type IN ('expense', 'transfer')
        AND t.exclude_from_balance = false
        AND t.amount_cents = ${Number(invoice.total_cents)}
        AND t.date >= ${dueDate}::date - interval '10 days'
        AND t.date <= ${dueDate}::date + interval '15 days'
        AND NOT EXISTS (
          SELECT 1 FROM credit_card_invoices other
          WHERE other.payment_transaction_id = t.id AND other.id <> ${invoiceId}::uuid
        )
      ORDER BY
        CASE WHEN t.description ~* '(pag|boleto|fatura|cartao|elo)' THEN 0 ELSE 1 END,
        abs(t.date - ${dueDate}::date),
        t.created_at DESC
      LIMIT 1`;
    const paymentId = matches[0]?.id ? String(matches[0].id) : "";
    if (!paymentId) continue;
    await sql`
      UPDATE credit_card_invoices
      SET payment_transaction_id = ${paymentId}::uuid
      WHERE id = ${invoiceId}::uuid AND user_id = ${userId}`;
  }
  await sql`
    UPDATE transactions t
    SET type = 'transfer', category_id = NULL, transfer_account_id = ci.account_id
    FROM credit_card_invoices ci
    WHERE ci.user_id = ${userId}
      AND ci.payment_transaction_id = t.id
      AND t.type = 'expense'
      AND t.exclude_from_balance = false`;
}

export async function importTransactionsAction(
  _prev: ImportActionState,
  formData: FormData,
): Promise<ImportActionState> {
  const user = await requireUser();
  const accountId = text(formData, "account_id");
  if (!(await ownedAccount(user.id, accountId))) return fail("Selecione uma conta válida.");

  const userCategories = await sql`
    SELECT id, kind FROM categories WHERE user_id = ${user.id}`;
  const categoryKind = new Map(
    userCategories.map((r) => [String(r.id), String(r.kind) as "income" | "expense"]),
  );
  const expenseCategoryId = text(formData, "category_expense_id");
  const incomeCategoryId = text(formData, "category_income_id");
  const defaultCategory = (type: "income" | "expense") => {
    const id = type === "expense" ? expenseCategoryId : incomeCategoryId;
    return id && categoryKind.get(id) === type ? id : null;
  };

  let parsed: unknown;
  try {
    parsed = JSON.parse(text(formData, "transactions"));
  } catch {
    return fail("Não foi possível ler os lançamentos do arquivo.");
  }
  if (!Array.isArray(parsed) || parsed.length === 0) return fail("Nenhum lançamento para importar.");
  if (parsed.length > 5000) return fail("Limite de 5000 lançamentos por importação.");

  const rows: {
    type: string;
    amount_cents: number;
    description: string;
    date: string;
    external_id: string;
    category_id: string | null;
    ignore_for_history: boolean;
    is_installment: boolean;
    recurrence: RecurrenceFrequency | null;
  }[] = [];
  for (const item of parsed) {
    const r = item as Record<string, unknown>;
    const type = String(r.type ?? "");
    const amount = Number(r.amount_cents);
    const date = String(r.date ?? "");
    const description = String(r.description ?? "").trim().slice(0, 120) || "Lançamento importado";
    if (!["income", "expense"].includes(type)) continue;
    if (!Number.isInteger(amount) || amount <= 0 || amount > 1_000_000_000_00) continue;
    if (!isValidISODate(date)) continue;
    const providedCategory = typeof r.category_id === "string" ? r.category_id.trim() : "";
    const categoryId =
      providedCategory && categoryKind.get(providedCategory) === type
        ? providedCategory
        : defaultCategory(type as "income" | "expense");
    const providedId = typeof r.external_id === "string" ? r.external_id.trim().slice(0, 180) : "";
    const ignoreForHistory = r.ignore_for_history === true;
    const insNumber = Number(r.installment_number);
    const insTotal = Number(r.installment_total);
    const isInstallment =
      type === "expense" &&
      Number.isInteger(insNumber) &&
      Number.isInteger(insTotal) &&
      insNumber >= 1 &&
      insTotal >= insNumber &&
      insTotal <= 48;
    const recurrenceRaw = typeof r.recurrence === "string" ? r.recurrence.trim() : "";
    const recurrence =
      !isInstallment && RECURRENCE_FREQUENCIES.includes(recurrenceRaw as RecurrenceFrequency)
        ? (recurrenceRaw as RecurrenceFrequency)
        : null;
    const hashId = (desc: string) =>
      `inst:${createHash("sha1")
        .update(`${type}|${amount}|${desc.toLowerCase()}`)
        .digest("hex")
        .slice(0, 32)}`;
    const externalId = isInstallment
      ? hashId(description)
      : providedId ||
        `txt:${createHash("sha1")
          .update(`${date}|${type}|${amount}|${description.toLowerCase()}`)
          .digest("hex")
          .slice(0, 32)}`;
    rows.push({
      type,
      amount_cents: amount,
      description,
      date,
      external_id: externalId,
      category_id: categoryId,
      ignore_for_history: ignoreForHistory,
      is_installment: isInstallment,
      recurrence,
    });

    if (isInstallment && insTotal > insNumber) {
      for (let k = insNumber + 1; k <= insTotal; k++) {
        const futureDescription = nextInstallmentDescription(description, k);
        rows.push({
          type,
          amount_cents: amount,
          description: futureDescription,
          date: addMonthsToDate(date, k - insNumber),
          external_id: hashId(futureDescription),
          category_id: categoryId,
          ignore_for_history: ignoreForHistory,
          is_installment: true,
          recurrence: null,
        });
      }
    }
  }
  if (rows.length === 0) return fail("Nenhum lançamento válido encontrado no arquivo.");

  const missingKinds = new Set<"income" | "expense">();
  for (const row of rows) {
    if (!row.category_id && (row.type === "income" || row.type === "expense")) {
      missingKinds.add(row.type);
    }
  }
  if (missingKinds.size > 0) {
    const fallbackByKind = new Map<"income" | "expense", string>();
    for (const kind of missingKinds) {
      fallbackByKind.set(kind, await ensureFallbackCategory(user.id, kind));
    }
    for (const row of rows) {
      if (!row.category_id && (row.type === "income" || row.type === "expense")) {
        row.category_id = fallbackByKind.get(row.type) ?? null;
      }
    }
  }

  // Concilia lançamentos importados com ocorrências recorrentes existentes de mesmo valor/mês,
  // mesmo quando a descrição do banco é diferente.
  const recurringRows = await sql`
    SELECT id, type, amount_cents, to_char(date, 'YYYY-MM-DD') AS date
    FROM transactions
    WHERE user_id = ${user.id} AND account_id = ${accountId}
      AND recurrence IS NOT NULL`;
  const recurringByKey = new Map<string, { id: string; date: string }[]>();
  for (const recurring of recurringRows) {
    const date = String(recurring.date);
    const key = `${String(recurring.type)}|${Number(recurring.amount_cents)}|${date.slice(0, 7)}`;
    const list = recurringByKey.get(key) ?? [];
    list.push({ id: String(recurring.id), date });
    recurringByKey.set(key, list);
  }
  const usedRecurring = new Set<string>();
  let reconciled = 0;
  const rowsToInsert = rows.filter((row) => {
    if (row.is_installment) return true;
    const key = `${row.type}|${row.amount_cents}|${row.date.slice(0, 7)}`;
    const candidates = recurringByKey.get(key);
    if (!candidates) return true;
    let best: { id: string; date: string } | null = null;
    let bestDiff = Infinity;
    for (const candidate of candidates) {
      if (usedRecurring.has(candidate.id)) continue;
      const diff = Math.abs(
        new Date(`${candidate.date}T00:00:00Z`).getTime() -
          new Date(`${row.date}T00:00:00Z`).getTime(),
      );
      if (diff < bestDiff) {
        best = candidate;
        bestDiff = diff;
      }
    }
    if (!best) return true;
    usedRecurring.add(best.id);
    reconciled += 1;
    return false;
  });

  const inserted = await sql.query(
    `INSERT INTO transactions
       (user_id, type, amount_cents, description, date, account_id, category_id, transfer_account_id, external_id, ignore_for_history, recurrence)
     SELECT $1, x.type, x.amount_cents, x.description, x.date::date, $2, x.category_id::uuid, NULL, x.external_id, x.ignore_for_history, x.recurrence
     FROM jsonb_to_recordset($3::jsonb) AS x(
       type text, amount_cents bigint, description text, date text, external_id text, category_id text, ignore_for_history boolean, recurrence text
     )
     ON CONFLICT (user_id, account_id, external_id) WHERE external_id IS NOT NULL DO NOTHING
     RETURNING id, external_id`,
    [user.id, accountId, JSON.stringify(rowsToInsert)],
  );
  const insertedRows = inserted as { id: string; external_id: string | null }[];
  const sourceByExternalId = new Map<string, (typeof rowsToInsert)[number]>();
  for (const row of rowsToInsert) {
    if (row.external_id) sourceByExternalId.set(row.external_id, row);
  }
  for (const insertedRow of insertedRows) {
    const source = insertedRow.external_id
      ? sourceByExternalId.get(insertedRow.external_id)
      : undefined;
    if (!source?.recurrence || source.is_installment) continue;
    await createRecurringOccurrences(user.id, String(insertedRow.id), {
      type: source.type,
      amountCents: source.amount_cents,
      description: source.description,
      date: source.date,
      accountId,
      categoryId: source.category_id,
      notes: null,
      recurrence: source.recurrence,
    });
  }
  const invoiceDueDate = text(formData, "invoice_due_date");
  const invoiceTotalRaw = text(formData, "invoice_total_cents");
  const invoiceTotal = Number(invoiceTotalRaw);
  if (
    isValidISODate(invoiceDueDate) &&
    invoiceTotalRaw !== "" &&
    Number.isInteger(invoiceTotal) &&
    invoiceTotal >= 0
  ) {
    const accountRows = await sql`
      SELECT type, credit_closing_day, credit_due_day
      FROM accounts
      WHERE id = ${accountId} AND user_id = ${user.id}
      LIMIT 1`;
    const account = accountRows[0];
    if (account && account.type === "credit") {
      const month = invoiceMonthForDueDate(
        invoiceDueDate,
        account.credit_closing_day == null ? null : Number(account.credit_closing_day),
        account.credit_due_day == null ? null : Number(account.credit_due_day),
      );
      const paymentRows = await sql`
        SELECT t.id
        FROM transactions t
        JOIN accounts a ON a.id = t.account_id
        WHERE t.user_id = ${user.id}
          AND a.type <> 'credit'
          AND t.type = 'expense'
          AND t.exclude_from_balance = false
          AND t.amount_cents = ${invoiceTotal}
          AND t.date >= ${invoiceDueDate}::date - interval '10 days'
          AND t.date <= ${invoiceDueDate}::date + interval '15 days'
        ORDER BY
          CASE WHEN t.description ~* '(pag|boleto|fatura|cartao|elo)' THEN 0 ELSE 1 END,
          abs(t.date - ${invoiceDueDate}::date),
          t.created_at DESC
        LIMIT 1`;
      const paymentTransactionId = paymentRows[0]?.id ? String(paymentRows[0].id) : "";
      await sql`
        INSERT INTO credit_card_invoices
          (user_id, account_id, month, due_date, total_cents, payment_transaction_id)
        VALUES (${user.id}, ${accountId}, ${month}, ${invoiceDueDate}::date, ${invoiceTotal},
                NULLIF(${paymentTransactionId}, '')::uuid)
        ON CONFLICT (account_id, month) DO UPDATE
        SET due_date = EXCLUDED.due_date,
            total_cents = EXCLUDED.total_cents,
            payment_transaction_id = COALESCE(
              EXCLUDED.payment_transaction_id,
              credit_card_invoices.payment_transaction_id
            )`;
    }
  }
  await reconcileCardInvoicePayments(user.id);
  revalidatePath("/", "layout");
  const imported = inserted.length;
  return {
    ok: true,
    imported,
    skipped: rowsToInsert.length - imported,
    reconciled,
  };
}

export async function parsePdfImportAction(
  formData: FormData,
): Promise<PdfImportResultState> {
  await requireUser();
  const file = formData.get("file");
  if (!file || typeof file === "string") {
    return { ok: false, error: "Selecione um arquivo PDF." };
  }
  if (file.size === 0) return { ok: false, error: "O arquivo está vazio." };
  if (file.size > 15 * 1024 * 1024) {
    return { ok: false, error: "O PDF deve ter no máximo 15 MB." };
  }

  const buffer = await file.arrayBuffer();
  const bytes = new Uint8Array(buffer);
  const hasPdfHeader =
    bytes.length >= 4 &&
    bytes[0] === 0x25 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x44 &&
    bytes[3] === 0x46;
  if (!hasPdfHeader && !file.name.toLowerCase().endsWith(".pdf")) {
    return { ok: false, error: "Envie um arquivo PDF válido." };
  }

  try {
    const result = await extractPdfInvoice(buffer, text(formData, "password") || undefined);
    return { ok: true, result };
  } catch (error) {
    if (error instanceof PdfImportError) {
      return { ok: false, error: error.message, code: error.code };
    }
    if (error instanceof ImportParseError) {
      return { ok: false, error: error.message };
    }
    console.error(error);
    return { ok: false, error: "Não foi possível ler a fatura em PDF. Tente novamente." };
  }
}

const AI_SUGGESTION_LIMIT = 200;

export async function suggestCategoriesAction(
  items: unknown,
): Promise<SuggestCategoriesState> {
  const user = await requireUser();
  if (!process.env.GEMINI_API_KEY) return { ok: true, suggestions: [] };
  if (!Array.isArray(items) || items.length === 0) return { ok: true, suggestions: [] };

  try {
    const requested: {
      index: number;
      type: "income" | "expense";
      description: string;
      city: string | null;
    }[] = [];
    for (let i = 0; i < items.length && i < 5000; i++) {
      const raw = (items[i] ?? {}) as Record<string, unknown>;
      const type = raw.type === "income" ? "income" : raw.type === "expense" ? "expense" : null;
      const city = typeof raw.city === "string" ? raw.city.trim().slice(0, 80) || null : null;
      const description = String(raw.description ?? "").replace(/\s+/g, " ").trim().slice(0, 120);
      if (!type || !description) continue;
      requested.push({ index: i, type, description, city });
    }
    if (requested.length === 0) return { ok: true, suggestions: [] };

    const categories = await getCategories(user.id);
    const categoryKind = new Map(categories.map((c) => [c.id, c.kind]));

    // Aprende com o histórico do próprio usuário: mesma descrição já categorizada.
    const historyRows = await sql`
      SELECT DISTINCT ON (lower(description)) description, category_id, type
      FROM transactions
      WHERE user_id = ${user.id} AND category_id IS NOT NULL
        AND ignore_for_history = false
      ORDER BY lower(description), created_at DESC
      LIMIT 1000`;
    const history = new Map<string, string>();
    for (const r of historyRows) {
      const categoryId = String(r.category_id);
      const type = String(r.type);
      if (type !== "income" && type !== "expense") continue;
      if (categoryKind.get(categoryId) !== type) continue;
      const rawDesc = String(r.description);
      const key = `${type}|${normalizeImportText(rawDesc)}`;
      history.set(key, categoryId);
      const split = splitDescriptionDetails(rawDesc);
      if (split.description) {
        history.set(`${type}|${normalizeImportText(split.description)}`, categoryId);
      }
    }

    const suggestions: CategorySuggestion[] = [];
    const pending = new Map<
      string,
      { type: "income" | "expense"; description: string; city: string | null; indexes: number[] }
    >();
    for (const item of requested) {
      const key = `${item.type}|${normalizeImportText(item.description)}`;
      const known = history.get(key);
      if (known) {
        suggestions.push({ index: item.index, category_id: known, confidence: "high" });
        continue;
      }
      const group = pending.get(key);
      if (group) {
        group.indexes.push(item.index);
      } else if (pending.size < AI_SUGGESTION_LIMIT) {
        pending.set(key, {
          type: item.type,
          description: item.description,
          city: item.city,
          indexes: [item.index],
        });
      }
    }

    const groups = [...pending.values()];
    if (groups.length > 0) {
      const results = await suggestCategoriesWithGemini(
        groups.map((g) => ({ type: g.type, description: g.description, city: g.city })),
        categories,
      );
      results.forEach((result, i) => {
        if (!result.categoryId) return;
        for (const index of groups[i].indexes) {
          suggestions.push({
            index,
            category_id: result.categoryId,
            confidence: result.confidence,
            explanation: result.explanation,
          });
        }
      });
    }

    return { ok: true, suggestions };
  } catch (error) {
    console.error("suggestCategoriesAction failed:", error);
    return { ok: false, error: "Não foi possível sugerir categorias." };
  }
}

export async function skipRecurringOccurrenceAction(formData: FormData): Promise<void> {
  const user = await requireUser();
  const id = text(formData, "id");
  const rows = await sql`
    SELECT id, recurrence_parent_id, external_id
    FROM transactions
    WHERE id = ${id} AND user_id = ${user.id}
    LIMIT 1`;
  if (rows.length === 0) return;
  const parentId = rows[0].recurrence_parent_id
    ? String(rows[0].recurrence_parent_id)
    : null;
  const stepMatch = String(rows[0].external_id ?? "").match(/:(\d+)$/);
  if (parentId && stepMatch) {
    await sql`
      INSERT INTO transaction_recurrence_skips (user_id, parent_id, step)
      VALUES (${user.id}, ${parentId}::uuid, ${Number(stepMatch[1])})
      ON CONFLICT (parent_id, step) DO NOTHING`;
    await sql`DELETE FROM transactions WHERE id = ${id} AND user_id = ${user.id}`;
    revalidatePath("/", "layout");
    return;
  }

  // Ocorrência inicial (raiz): promove a próxima ocorrência a nova raiz da série.
  const childRows = await sql`
    SELECT id, external_id FROM transactions
    WHERE user_id = ${user.id} AND recurrence_parent_id = ${id}::uuid
    ORDER BY date ASC
    LIMIT 1`;
  if (childRows.length === 0) {
    await sql`DELETE FROM transactions WHERE id = ${id} AND user_id = ${user.id}`;
    revalidatePath("/", "layout");
    return;
  }
  const newRootId = String(childRows[0].id);
  const promotedMatch = String(childRows[0].external_id ?? "").match(/:(\d+)$/);
  const promotedStep = promotedMatch ? Number(promotedMatch[1]) : 1;
  await sql`
    UPDATE transactions
    SET recurrence_parent_id = NULL, external_id = NULL
    WHERE id = ${newRootId}::uuid AND user_id = ${user.id}`;
  await sql`
    UPDATE transactions
    SET recurrence_parent_id = ${newRootId}::uuid,
        external_id = 'rec:' || ${newRootId} || ':' ||
          (CAST(substring(external_id from ':([0-9]+)$') AS integer) - ${promotedStep})
    WHERE user_id = ${user.id} AND recurrence_parent_id = ${id}::uuid`;
  await sql`
    DELETE FROM transaction_recurrence_skips
    WHERE user_id = ${user.id} AND parent_id = ${id}::uuid AND step <= ${promotedStep}`;
  await sql`
    UPDATE transaction_recurrence_skips
    SET parent_id = ${newRootId}::uuid, step = step - ${promotedStep}
    WHERE user_id = ${user.id} AND parent_id = ${id}::uuid`;
  await sql`DELETE FROM transactions WHERE id = ${id} AND user_id = ${user.id}`;
  revalidatePath("/", "layout");
}

export async function deleteTransactionAction(formData: FormData): Promise<void> {
  const user = await requireUser();
  const id = text(formData, "id");
  const rows = await sql`
    SELECT breakdown_item_id FROM transactions
    WHERE id = ${id} AND user_id = ${user.id}
    LIMIT 1`;
  const breakdownItemId = rows[0]?.breakdown_item_id ? String(rows[0].breakdown_item_id) : "";
  if (breakdownItemId) {
    // Excluir a despesa gerada equivale a excluir o desconto no detalhamento.
    await sql`
      DELETE FROM transaction_breakdown_items
      WHERE id = ${breakdownItemId}::uuid AND user_id = ${user.id}`;
  } else {
    await sql`DELETE FROM transactions WHERE id = ${id} AND user_id = ${user.id}`;
  }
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
