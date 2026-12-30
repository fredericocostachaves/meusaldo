import { sql } from "./db";
import { addMonths, addMonthsToDate, recurrenceStepDate, todayISO } from "./format";
import { nextBreakdownInstallmentDescription } from "./import-parse";
import { RECURRENCE_FREQUENCIES } from "./types";
import type {
  Account,
  Budget,
  Category,
  CategoryKind,
  CategoryTotal,
  Goal,
  MonthPoint,
  BreakdownFrequency,
  BreakdownKind,
  RecurrenceFrequency,
  Transaction,
  TransactionBreakdownItem,
  TxType,
} from "./types";

const n = (v: unknown) => Number(v ?? 0);

export async function getAccounts(userId: string): Promise<Account[]> {
  const today = todayISO();
  const rows = await sql`
    SELECT a.id, a.name, a.type, a.initial_balance_cents, a.color, a.archived,
      a.credit_limit_cents, a.credit_brand, a.credit_closing_day, a.credit_due_day,
      CASE WHEN a.type = 'credit' THEN inv.current_invoice_cents ELSE NULL END AS current_invoice_cents,
      (a.initial_balance_cents
        + COALESCE((SELECT SUM(t.amount_cents) FROM transactions t WHERE t.type = 'income' AND t.account_id = a.id AND t.exclude_from_balance = false), 0)
        - COALESCE((SELECT SUM(t.amount_cents) FROM transactions t WHERE t.type = 'expense' AND t.account_id = a.id AND t.exclude_from_balance = false), 0)
        + COALESCE((SELECT SUM(t.amount_cents) FROM transactions t WHERE t.type = 'transfer' AND t.transfer_account_id = a.id AND t.exclude_from_balance = false), 0)
        - COALESCE((SELECT SUM(t.amount_cents) FROM transactions t WHERE t.type = 'transfer' AND t.account_id = a.id AND t.exclude_from_balance = false), 0)
      ) AS balance_cents
    FROM accounts a
    LEFT JOIN LATERAL (
      SELECT COALESCE(
        SUM(CASE WHEN t.type = 'expense' THEN t.amount_cents ELSE -t.amount_cents END),
        0
      )::bigint AS current_invoice_cents
      FROM transactions t
      WHERE a.type = 'credit'
        AND t.account_id = a.id
        AND t.type IN ('income', 'expense')
        AND t.exclude_from_balance = false
        AND t.date <= ${today}::date
        AND t.date >= CASE
          WHEN a.credit_closing_day IS NULL THEN date_trunc('month', ${today}::date)::date
          WHEN EXTRACT(DAY FROM ${today}::date)::int > a.credit_closing_day THEN
            make_date(
              EXTRACT(YEAR FROM date_trunc('month', ${today}::date))::int,
              EXTRACT(MONTH FROM date_trunc('month', ${today}::date))::int,
              LEAST(
                a.credit_closing_day,
                EXTRACT(DAY FROM (date_trunc('month', ${today}::date) + interval '1 month - 1 day'))::int
              )
            ) + 1
          ELSE
            make_date(
              EXTRACT(YEAR FROM (date_trunc('month', ${today}::date) - interval '1 month'))::int,
              EXTRACT(MONTH FROM (date_trunc('month', ${today}::date) - interval '1 month'))::int,
              LEAST(
                a.credit_closing_day,
                EXTRACT(DAY FROM (date_trunc('month', ${today}::date) - interval '1 day'))::int
              )
            ) + 1
        END
    ) inv ON a.type = 'credit'
    WHERE a.user_id = ${userId}
    ORDER BY a.archived ASC, a.created_at ASC`;
  return rows.map((r) => ({
    id: String(r.id),
    name: String(r.name),
    type: r.type as Account["type"],
    initial_balance_cents: n(r.initial_balance_cents),
    color: String(r.color),
    archived: Boolean(r.archived),
    balance_cents: n(r.balance_cents),
    credit_limit_cents: r.credit_limit_cents == null ? null : n(r.credit_limit_cents),
    credit_brand: (r.credit_brand as string | null) ?? null,
    credit_closing_day: r.credit_closing_day == null ? null : Number(r.credit_closing_day),
    credit_due_day: r.credit_due_day == null ? null : Number(r.credit_due_day),
    current_invoice_cents: r.current_invoice_cents == null ? null : n(r.current_invoice_cents),
  }));
}

export type CardInvoicePayment = {
  accountName: string;
  date: string;
  amountCents: number;
};

export async function getCardInvoiceTotal(
  userId: string,
  accountId: string,
  month: string,
): Promise<number | null> {
  const rows = await sql`
    SELECT total_cents
    FROM credit_card_invoices
    WHERE user_id = ${userId} AND account_id = ${accountId} AND month = ${month}
    LIMIT 1`;
  return rows.length > 0 ? n(rows[0].total_cents) : null;
}

export async function getCardInvoicePayment(
  userId: string,
  accountId: string,
  month: string,
): Promise<CardInvoicePayment | null> {
  const rows = await sql`
    SELECT a.name AS account_name, to_char(t.date, 'YYYY-MM-DD') AS date, t.amount_cents
    FROM credit_card_invoices ci
    JOIN transactions t ON t.id = ci.payment_transaction_id
    JOIN accounts a ON a.id = t.account_id
    WHERE ci.user_id = ${userId} AND ci.account_id = ${accountId} AND ci.month = ${month}
    LIMIT 1`;
  if (rows.length === 0) return null;
  const r = rows[0];
  return {
    accountName: String(r.account_name),
    date: String(r.date),
    amountCents: n(r.amount_cents),
  };
}

export async function getCategories(userId: string): Promise<Category[]> {
  const rows = await sql`
    SELECT id, name, kind, color, icon
    FROM categories
    WHERE user_id = ${userId}
    ORDER BY kind ASC, name ASC`;
  return rows.map((r) => ({
    id: String(r.id),
    name: String(r.name),
    kind: r.kind as CategoryKind,
    color: String(r.color),
    icon: String(r.icon),
  }));
}

export type CategoryHistory = Record<string, string>;

/** Categoria escolhida anteriormente pelo usuário para cada descrição. */
export async function getCategoryHistory(userId: string): Promise<CategoryHistory> {
  const rows = await sql`
    SELECT DISTINCT ON (lower(t.description), t.type)
      t.description, t.type, t.category_id
    FROM transactions t
    JOIN categories c ON c.id = t.category_id
    WHERE t.user_id = ${userId} AND t.type IN ('income', 'expense')
      AND t.ignore_for_history = false
    ORDER BY lower(t.description), t.type, t.created_at DESC, t.date DESC
    LIMIT 5000`;
  const history: CategoryHistory = {};
  for (const r of rows) {
    const type = String(r.type);
    if (type !== "income" && type !== "expense") continue;
    history[`${type}|${String(r.description).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim()}`] = String(r.category_id);
  }
  return history;
}

export type TransactionSort =
  | "date"
  | "description"
  | "category"
  | "account"
  | "amount"
  | "type";

export type TransactionSortDir = "asc" | "desc";

export type TransactionFilters = {
  month?: string;
  type?: TxType | "";
  accountId?: string;
  categoryId?: string;
  q?: string;
  fromDate?: string;
  toDate?: string;
  ids?: string[];
  sort?: TransactionSort;
  dir?: TransactionSortDir;
  limit?: number;
};

export async function getTransactions(
  userId: string,
  filters: TransactionFilters = {},
): Promise<Transaction[]> {
  const where: string[] = ["t.user_id = $1"];
  const params: unknown[] = [userId];
  if (filters.month) {
    params.push(filters.month);
    where.push(`to_char(t.date, 'YYYY-MM') = $${params.length}`);
  }
  if (filters.type) {
    params.push(filters.type);
    where.push(`t.type = $${params.length}`);
  }
  if (filters.accountId) {
    params.push(filters.accountId);
    where.push(`(t.account_id = $${params.length} OR t.transfer_account_id = $${params.length})`);
  }
  if (filters.categoryId === "__none__") {
    where.push("t.category_id IS NULL");
  } else if (filters.categoryId) {
    params.push(filters.categoryId);
    where.push(`t.category_id = $${params.length}`);
  }
  if (filters.q) {
    params.push(`%${filters.q}%`);
    where.push(`(t.description ILIKE $${params.length} OR COALESCE(t.notes, '') ILIKE $${params.length})`);
  }
  if (filters.fromDate) {
    params.push(filters.fromDate);
    where.push(`t.date >= $${params.length}::date`);
  }
  if (filters.toDate) {
    params.push(filters.toDate);
    where.push(`t.date <= $${params.length}::date`);
  }
  if (filters.ids && filters.ids.length > 0) {
    params.push(JSON.stringify(filters.ids));
    where.push(`t.id IN (SELECT jsonb_array_elements_text($${params.length}::jsonb)::uuid)`);
  }
  let limitSql = "";
  if (filters.limit) {
    params.push(filters.limit);
    limitSql = ` LIMIT $${params.length}`;
  }
  const sortExpressions: Record<TransactionSort, string> = {
    date: "t.date",
    description: "lower(t.description)",
    category: "lower(COALESCE(c.name, ''))",
    account: "lower(a.name)",
    amount: "t.amount_cents",
    type: "t.type",
  };
  const sortExpr = sortExpressions[filters.sort ?? "date"];
  const sortDir = filters.dir === "asc" ? "ASC" : "DESC";
  const text = `
    SELECT t.id, t.type, t.amount_cents, t.description, to_char(t.date, 'YYYY-MM-DD') AS date,
      t.notes, t.account_id, a.name AS account_name,
      t.category_id, c.name AS category_name, c.color AS category_color,
      t.transfer_account_id, ta.name AS transfer_account_name, t.recurrence,
      t.recurrence_parent_id,
      COALESCE(p.recurrence_skip_months, t.recurrence_skip_months, '{}') AS recurrence_skip_months,
      t.exclude_from_balance, t.breakdown_item_id
    FROM transactions t
    JOIN accounts a ON a.id = t.account_id
    LEFT JOIN categories c ON c.id = t.category_id
    LEFT JOIN accounts ta ON ta.id = t.transfer_account_id
    LEFT JOIN transactions p ON p.id = t.recurrence_parent_id
    WHERE ${where.join(" AND ")}
    ORDER BY ${sortExpr} ${sortDir}, t.date DESC, t.created_at DESC${limitSql}`;
  const rows = await sql.query(text, params);
  return rows.map((r) => ({
    id: String(r.id),
    type: r.type as TxType,
    amount_cents: n(r.amount_cents),
    description: String(r.description),
    date: String(r.date),
    notes: (r.notes as string | null) ?? null,
    account_id: String(r.account_id),
    account_name: String(r.account_name),
    category_id: r.category_id ? String(r.category_id) : null,
    category_name: (r.category_name as string | null) ?? null,
    category_color: (r.category_color as string | null) ?? null,
    transfer_account_id: r.transfer_account_id ? String(r.transfer_account_id) : null,
    transfer_account_name: (r.transfer_account_name as string | null) ?? null,
    recurrence: (r.recurrence as Transaction["recurrence"]) ?? null,
    recurrence_parent_id: r.recurrence_parent_id ? String(r.recurrence_parent_id) : null,
    recurrence_skip_months: Array.isArray(r.recurrence_skip_months)
      ? (r.recurrence_skip_months as unknown[]).map(Number)
      : [],
    exclude_from_balance: Boolean(r.exclude_from_balance),
    breakdown_item_id: r.breakdown_item_id ? String(r.breakdown_item_id) : null,
  }));
}

export async function getTransactionBreakdownItems(
  userId: string,
): Promise<TransactionBreakdownItem[]> {
  const rows = await sql`
    SELECT b.id, b.transaction_id, b.kind, b.description, b.amount_cents, b.frequency,
      b.category_id, c.name AS category_name, b.installment_parent_id,
      b.installment_number, b.installment_total,
      to_char(b.installment_end_date, 'YYYY-MM-DD') AS installment_end_date
    FROM transaction_breakdown_items b
    LEFT JOIN categories c ON c.id = b.category_id
    WHERE b.user_id = ${userId}
    ORDER BY b.kind DESC, b.created_at ASC`;
  return rows.map((r) => ({
    id: String(r.id),
    transaction_id: String(r.transaction_id),
    kind: r.kind as BreakdownKind,
    description: String(r.description),
    amount_cents: n(r.amount_cents),
    frequency: (r.frequency === "annual" ? "annual" : "monthly") as BreakdownFrequency,
    category_id: r.category_id ? String(r.category_id) : null,
    category_name: (r.category_name as string | null) ?? null,
    installment_parent_id: r.installment_parent_id ? String(r.installment_parent_id) : null,
    installment_number: r.installment_number == null ? null : Number(r.installment_number),
    installment_total: r.installment_total == null ? null : Number(r.installment_total),
    installment_end_date: (r.installment_end_date as string | null) ?? null,
  }));
}

/** Sincroniza todas as despesas vinculadas aos descontos do detalhamento do usuário. */
export async function syncBreakdownDeductionTransactions(userId: string): Promise<void> {
  await sql`
    DELETE FROM transactions tx
    USING transaction_breakdown_items b
    WHERE tx.breakdown_item_id = b.id
      AND tx.user_id = ${userId}
      AND (
        b.kind <> 'deduction'
        OR NOT EXISTS (
          SELECT 1 FROM transactions src
          WHERE src.id = b.transaction_id AND src.type = 'income'
        )
      )`;
  await sql`
    INSERT INTO transactions
      (user_id, type, amount_cents, description, date, account_id, category_id,
       exclude_from_balance, ignore_for_history, breakdown_item_id)
    SELECT b.user_id, 'expense', b.amount_cents, b.description, t.date, t.account_id,
      COALESCE(
        CASE WHEN c.kind = 'expense' THEN b.category_id END,
        (
          SELECT fc.id FROM categories fc
          WHERE fc.user_id = b.user_id AND fc.kind = 'expense'
            AND lower(fc.name) = 'outras despesas'
          LIMIT 1
        )
      ),
      true, true, b.id
    FROM transaction_breakdown_items b
    JOIN transactions t ON t.id = b.transaction_id AND t.type = 'income'
    LEFT JOIN categories c ON c.id = b.category_id AND c.user_id = b.user_id
    WHERE b.user_id = ${userId} AND b.kind = 'deduction'
    ON CONFLICT (breakdown_item_id) DO UPDATE
    SET type = 'expense',
        amount_cents = EXCLUDED.amount_cents,
        description = EXCLUDED.description,
        date = EXCLUDED.date,
        account_id = EXCLUDED.account_id,
        category_id = EXCLUDED.category_id,
        exclude_from_balance = true,
        ignore_for_history = true`;
}

function monthDiff(fromMonth: string, toMonth: string): number {
  const [fromYear, fromMonthNumber] = fromMonth.split("-").map(Number);
  const [toYear, toMonthNumber] = toMonth.split("-").map(Number);
  return (toYear - fromYear) * 12 + (toMonthNumber - fromMonthNumber);
}

/**
 * Gera as parcelas futuras de um item do detalhamento (ex.: empréstimo consignado),
 * vinculando cada parcela à receita recorrente correspondente do mesmo mês.
 */
export async function syncBreakdownInstallments(
  userId: string,
  rootId: string,
): Promise<void> {
  const rootRows = await sql`
    SELECT b.id, b.transaction_id, b.kind, b.description, b.amount_cents, b.frequency,
      b.category_id, b.installment_number, b.installment_total,
      to_char(b.installment_end_date, 'YYYY-MM-DD') AS installment_end_date
    FROM transaction_breakdown_items b
    WHERE b.id = ${rootId} AND b.user_id = ${userId}
      AND b.installment_parent_id IS NULL
      AND b.installment_end_date IS NOT NULL
    LIMIT 1`;
  if (rootRows.length === 0) return;
  const root = rootRows[0];
  const endDate = String(root.installment_end_date);
  const endMonth = endDate.slice(0, 7);
  const startNumber = root.installment_number == null ? 1 : Number(root.installment_number);
  const total = root.installment_total == null ? 0 : Number(root.installment_total);
  if (total <= startNumber) return;
  const anchorRows = await sql`
    SELECT id, account_id, description, to_char(date, 'YYYY-MM-DD') AS date,
      recurrence, recurrence_parent_id
    FROM transactions
    WHERE id = ${String(root.transaction_id)} AND user_id = ${userId} AND type = 'income'
    LIMIT 1`;
  if (anchorRows.length === 0) return;
  const anchor = anchorRows[0];
  const anchorDate = String(anchor.date);
  const anchorMonth = anchorDate.slice(0, 7);

  const seriesAnchorId = anchor.recurrence_parent_id
    ? String(anchor.recurrence_parent_id)
    : anchor.recurrence
      ? String(anchor.id)
      : null;

  let targets: { id: string; date: string }[];
  if (seriesAnchorId) {
    const rows = await sql`
      SELECT id, to_char(date, 'YYYY-MM-DD') AS date
      FROM transactions
      WHERE user_id = ${userId} AND type = 'income'
        AND date > ${anchorDate}::date
        AND to_char(date, 'YYYY-MM') <= ${endMonth}
        AND (id = ${seriesAnchorId}::uuid OR recurrence_parent_id = ${seriesAnchorId}::uuid)
      ORDER BY date ASC`;
    targets = rows.map((r) => ({ id: String(r.id), date: String(r.date) }));
  } else {
    const rows = await sql`
      SELECT DISTINCT ON (to_char(date, 'YYYY-MM'))
        id, to_char(date, 'YYYY-MM-DD') AS date
      FROM transactions
      WHERE user_id = ${userId} AND type = 'income'
        AND account_id = ${String(anchor.account_id)}::uuid
        AND lower(description) = lower(${String(anchor.description)})
        AND date > ${anchorDate}::date
        AND to_char(date, 'YYYY-MM') <= ${endMonth}
      ORDER BY to_char(date, 'YYYY-MM'), date ASC`;
    targets = rows.map((r) => ({ id: String(r.id), date: String(r.date) }));
  }

  const occurrences = targets
    .map((target) => {
      const installmentNumber = startNumber + monthDiff(anchorMonth, target.date.slice(0, 7));
      return {
        transaction_id: target.id,
        installment_number: installmentNumber,
        description: nextBreakdownInstallmentDescription(
          String(root.description),
          installmentNumber,
        ),
      };
    })
    .filter((o) => o.installment_number > startNumber && o.installment_number <= total);
  if (occurrences.length === 0) return;

  const categoryId = root.category_id ? String(root.category_id) : null;
  await sql.query(
    `INSERT INTO transaction_breakdown_items
       (user_id, transaction_id, kind, description, amount_cents, frequency, category_id,
        installment_parent_id, installment_number, installment_total, installment_end_date)
     SELECT $1, x.transaction_id::uuid, $2, x.description, $3, $4, $5::uuid, $6::uuid,
            x.installment_number, $7, $8::date
     FROM jsonb_to_recordset($9::jsonb) AS x(transaction_id text, description text, installment_number integer)
     ON CONFLICT DO NOTHING`,
    [
      userId,
      String(root.kind),
      Number(root.amount_cents),
      String(root.frequency),
      categoryId,
      rootId,
      total,
      endDate,
      JSON.stringify(occurrences),
    ],
  );
  await syncBreakdownDeductionTransactions(userId);
}

/** Garante que itens parcelados do detalhamento tenham as parcelas futuras já criadas. */
export async function ensureBreakdownInstallments(userId: string): Promise<void> {
  const roots = await sql`
    SELECT id FROM transaction_breakdown_items
    WHERE user_id = ${userId}
      AND installment_parent_id IS NULL
      AND installment_end_date IS NOT NULL`;
  for (const root of roots) {
    await syncBreakdownInstallments(userId, String(root.id));
  }
  await syncBreakdownDeductionTransactions(userId);
}

const RECURRENCE_FUTURE_COUNT = 12;
const RECURRENCE_HORIZON_MONTHS = 12;
const MAX_RECURRENCE_STEPS_PER_LOAD = 20000;

type RecurringOccurrenceInput = {
  type: string;
  amount_cents: number;
  description: string;
  date: string;
  category_id: string | null;
  notes: string | null;
  recurrence: RecurrenceFrequency;
  external_id: string;
};

async function insertRecurringOccurrences(
  userId: string,
  accountId: string,
  parentId: string,
  occurrences: RecurringOccurrenceInput[],
): Promise<void> {
  if (occurrences.length === 0) return;
  await sql.query(
    `INSERT INTO transactions
       (user_id, type, amount_cents, description, date, account_id, category_id,
        transfer_account_id, notes, recurrence, external_id, recurrence_parent_id, ignore_for_history)
     SELECT $1, x.type, x.amount_cents, x.description, x.date::date, $2, NULLIF(x.category_id, '')::uuid,
            NULL, x.notes, x.recurrence, x.external_id, $3::uuid, true
     FROM jsonb_to_recordset($4::jsonb) AS x(
       type text, amount_cents bigint, description text, date text,
       category_id text, notes text, recurrence text, external_id text
     )
     ON CONFLICT (user_id, account_id, external_id) WHERE external_id IS NOT NULL DO NOTHING`,
    [
      userId,
      accountId,
      parentId,
      JSON.stringify(
        occurrences.map((o) => ({ ...o, category_id: o.category_id ?? "" })),
      ),
    ],
  );
}

export async function createRecurringOccurrences(
  userId: string,
  parentId: string,
  base: {
    type: string;
    amountCents: number;
    description: string;
    date: string;
    accountId: string;
    categoryId: string | null;
    notes: string | null;
    recurrence: RecurrenceFrequency;
    skipMonths?: number[];
  },
): Promise<void> {
  const skipRows = await sql`
    SELECT step FROM transaction_recurrence_skips
    WHERE user_id = ${userId} AND parent_id = ${parentId}::uuid`;
  const skipped = new Set(skipRows.map((r) => Number(r.step)));
  const skipMonths = new Set(base.skipMonths ?? []);
  const occurrences: RecurringOccurrenceInput[] = [];
  for (let step = 1; step <= RECURRENCE_FUTURE_COUNT; step++) {
    if (skipped.has(step)) continue;
    const date = recurrenceStepDate(base.date, base.recurrence, step);
    if (skipMonths.has(Number(date.slice(5, 7)))) continue;
    occurrences.push({
      type: base.type,
      amount_cents: base.amountCents,
      description: base.description,
      date,
      category_id: base.categoryId,
      notes: base.notes,
      recurrence: base.recurrence,
      external_id: `rec:${parentId}:${step}`,
    });
  }
  await insertRecurringOccurrences(userId, base.accountId, parentId, occurrences);
}

/** Gera as parcelas futuras de uma compra parcelada (ex.: "Jeep 8/39" -> 9/39 ... 39/39). */
export async function createInstallmentOccurrences(
  userId: string,
  parentId: string,
  base: {
    type: string;
    amountCents: number;
    description: string;
    date: string;
    accountId: string;
    categoryId: string | null;
    notes: string | null;
    installmentNumber: number;
    installmentTotal: number;
  },
): Promise<void> {
  const occurrences: {
    type: string;
    amount_cents: number;
    description: string;
    date: string;
    category_id: string;
    notes: string | null;
    external_id: string;
  }[] = [];
  for (let k = base.installmentNumber + 1; k <= base.installmentTotal; k++) {
    occurrences.push({
      type: base.type,
      amount_cents: base.amountCents,
      description: nextBreakdownInstallmentDescription(base.description, k),
      date: addMonthsToDate(base.date, k - base.installmentNumber),
      category_id: base.categoryId ?? "",
      notes: base.notes,
      external_id: `inst:${parentId}:${k}`,
    });
  }
  if (occurrences.length === 0) return;
  await sql.query(
    `INSERT INTO transactions
       (user_id, type, amount_cents, description, date, account_id, category_id,
        transfer_account_id, notes, recurrence, external_id, recurrence_parent_id)
     SELECT $1, x.type, x.amount_cents, x.description, x.date::date, $2,
            NULLIF(x.category_id, '')::uuid, NULL, x.notes, NULL, x.external_id, $3::uuid
     FROM jsonb_to_recordset($4::jsonb) AS x(
       type text, amount_cents bigint, description text, date text,
       category_id text, notes text, external_id text
     )
     WHERE NOT EXISTS (
       SELECT 1 FROM transactions t
       WHERE t.user_id = $1 AND t.account_id = $2
         AND t.description = x.description AND t.date = x.date::date
         AND t.amount_cents = x.amount_cents
         AND t.exclude_from_balance = false
     )
     ON CONFLICT (user_id, account_id, external_id) WHERE external_id IS NOT NULL DO NOTHING`,
    [userId, base.accountId, parentId, JSON.stringify(occurrences)],
  );
}

/**
 * Estende as séries recorrentes existentes: garante que cada lançamento
 * principal recorrente tenha ocorrências futuras até os próximos 12 meses
 * a partir de hoje, sem recriar as já existentes.
 */
export async function ensureRecurringOccurrences(userId: string): Promise<void> {
  const anchors = await sql`
    SELECT id, type, amount_cents, description, to_char(date, 'YYYY-MM-DD') AS date,
      account_id, category_id, notes, recurrence, recurrence_skip_months
    FROM transactions
    WHERE user_id = ${userId}
      AND recurrence IS NOT NULL
      AND recurrence_parent_id IS NULL
      AND type IN ('income', 'expense')`;
  if (anchors.length === 0) return;

  const children = await sql`
    SELECT recurrence_parent_id, external_id
    FROM transactions
    WHERE user_id = ${userId} AND recurrence_parent_id IS NOT NULL`;
  const maxStepByParent = new Map<string, number>();
  for (const child of children) {
    const parentId = String(child.recurrence_parent_id);
    const match = String(child.external_id ?? "").match(/:(\d+)$/);
    const step = match ? Number(match[1]) : 0;
    if (step > (maxStepByParent.get(parentId) ?? 0)) {
      maxStepByParent.set(parentId, step);
    }
  }

  const skipRows = await sql`
    SELECT parent_id, step FROM transaction_recurrence_skips
    WHERE user_id = ${userId}`;
  const skippedByParent = new Map<string, Set<number>>();
  for (const row of skipRows) {
    const parentId = String(row.parent_id);
    let set = skippedByParent.get(parentId);
    if (!set) {
      set = new Set<number>();
      skippedByParent.set(parentId, set);
    }
    set.add(Number(row.step));
  }

  const today = todayISO();
  const horizon = addMonthsToDate(today, RECURRENCE_HORIZON_MONTHS);

  for (const anchor of anchors) {
    const recurrence = String(anchor.recurrence) as RecurrenceFrequency;
    if (!RECURRENCE_FREQUENCIES.includes(recurrence)) continue;
    const anchorId = String(anchor.id);
    const baseDate = String(anchor.date);
    const skipMonths = new Set(
      Array.isArray(anchor.recurrence_skip_months)
        ? (anchor.recurrence_skip_months as unknown[]).map(Number)
        : [],
    );
    let step = maxStepByParent.get(anchorId) ?? 0;
    const missing: RecurringOccurrenceInput[] = [];
    let scanned = 0;

    while (scanned < MAX_RECURRENCE_STEPS_PER_LOAD) {
      step += 1;
      scanned += 1;
      const date = recurrenceStepDate(baseDate, recurrence, step);
      if (date > horizon) break;
      if (skippedByParent.get(anchorId)?.has(step)) continue;
      if (skipMonths.has(Number(date.slice(5, 7)))) continue;
      if (date < today) continue;
      missing.push({
        type: String(anchor.type),
        amount_cents: Number(anchor.amount_cents),
        description: String(anchor.description),
        date,
        category_id: anchor.category_id ? String(anchor.category_id) : null,
        notes: (anchor.notes as string | null) ?? null,
        recurrence,
        external_id: `rec:${anchorId}:${step}`,
      });
    }

    await insertRecurringOccurrences(
      userId,
      String(anchor.account_id),
      anchorId,
      missing,
    );
  }
}

export async function getBudgets(userId: string, month: string): Promise<Budget[]> {
  const rows = await sql`
    SELECT b.id, b.category_id, c.name AS category_name, c.color AS category_color,
      b.month, b.limit_cents,
      COALESCE((
        SELECT SUM(t.amount_cents) FROM transactions t
        WHERE t.user_id = b.user_id AND t.category_id = b.category_id
          AND t.type = 'expense' AND to_char(t.date, 'YYYY-MM') = b.month
      ), 0) AS spent_cents
    FROM budgets b
    JOIN categories c ON c.id = b.category_id
    WHERE b.user_id = ${userId} AND b.month = ${month}
    ORDER BY c.name ASC`;
  return rows.map((r) => ({
    id: String(r.id),
    category_id: String(r.category_id),
    category_name: String(r.category_name),
    category_color: String(r.category_color),
    month: String(r.month),
    limit_cents: n(r.limit_cents),
    spent_cents: n(r.spent_cents),
  }));
}

export async function getGoals(userId: string): Promise<Goal[]> {
  const rows = await sql`
    SELECT id, name, target_cents, saved_cents, to_char(deadline, 'YYYY-MM-DD') AS deadline, color
    FROM goals
    WHERE user_id = ${userId}
    ORDER BY created_at ASC`;
  return rows.map((r) => ({
    id: String(r.id),
    name: String(r.name),
    target_cents: n(r.target_cents),
    saved_cents: n(r.saved_cents),
    deadline: (r.deadline as string | null) ?? null,
    color: String(r.color),
  }));
}

export type PeriodSummary = {
  income_cents: number;
  expense_cents: number;
  transfer_cents: number;
  count: number;
};

export async function getPeriodSummary(userId: string, month: string): Promise<PeriodSummary> {
  const rows = await sql`
    SELECT
      COALESCE(SUM(CASE WHEN type = 'income' OR (type = 'expense' AND exclude_from_balance)
        THEN amount_cents END), 0) AS income_cents,
      COALESCE(SUM(CASE WHEN type = 'expense' THEN amount_cents END), 0) AS expense_cents,
      COALESCE(SUM(CASE WHEN type = 'transfer' THEN amount_cents END), 0) AS transfer_cents,
      COUNT(*) AS count
    FROM transactions
    WHERE user_id = ${userId} AND to_char(date, 'YYYY-MM') = ${month}`;
  const r = rows[0] ?? {};
  return {
    income_cents: n(r.income_cents),
    expense_cents: n(r.expense_cents),
    transfer_cents: n(r.transfer_cents),
    count: n(r.count),
  };
}

export async function getCategoryTotals(
  userId: string,
  kind: CategoryKind,
  month: string,
): Promise<CategoryTotal[]> {
  const rows = await sql`
    WITH fallback AS (
      SELECT id FROM categories
      WHERE user_id = ${userId} AND kind = ${kind}
        AND lower(name) = CASE WHEN ${kind} = 'income' THEN 'outras receitas' ELSE 'outras despesas' END
      LIMIT 1
    ),
    items AS (
      SELECT COALESCE(t.category_id, (SELECT id FROM fallback)) AS category_id, t.amount_cents
      FROM transactions t
      WHERE t.user_id = ${userId} AND t.type = ${kind}
        AND to_char(t.date, 'YYYY-MM') = ${month}
      UNION ALL
      SELECT COALESCE(src.category_id, (SELECT id FROM fallback)) AS category_id, t.amount_cents
      FROM transactions t
      JOIN transaction_breakdown_items b ON b.id = t.breakdown_item_id
      JOIN transactions src ON src.id = b.transaction_id
      WHERE ${kind} = 'income'
        AND t.user_id = ${userId}
        AND t.type = 'expense'
        AND t.exclude_from_balance = true
        AND b.kind = 'deduction'
        AND src.type = 'income'
        AND to_char(t.date, 'YYYY-MM') = ${month}
    )
    SELECT i.category_id,
      COALESCE(c.name, CASE WHEN ${kind} = 'income' THEN 'Outras receitas' ELSE 'Outras despesas' END) AS category_name,
      COALESCE(c.color, CASE WHEN ${kind} = 'income' THEN '#84cc16' ELSE '#94a3b8' END) AS category_color,
      SUM(i.amount_cents) AS total_cents
    FROM items i
    LEFT JOIN categories c ON c.id = i.category_id
    GROUP BY i.category_id, c.name, c.color
    ORDER BY total_cents DESC`;
  return rows.map((r) => ({
    category_id: r.category_id ? String(r.category_id) : null,
    category_name: String(r.category_name),
    category_color: String(r.category_color),
    total_cents: n(r.total_cents),
  }));
}

export async function getMonthlySeries(userId: string, months: string[]): Promise<MonthPoint[]> {
  if (months.length === 0) return [];
  const start = `${months[0]}-01`;
  const end = `${addMonths(months[months.length - 1], 1)}-01`;
  const rows = await sql`
    SELECT to_char(date, 'YYYY-MM') AS month,
      COALESCE(SUM(CASE WHEN type = 'income' OR (type = 'expense' AND exclude_from_balance)
        THEN amount_cents END), 0) AS income_cents,
      COALESCE(SUM(CASE WHEN type = 'expense' THEN amount_cents END), 0) AS expense_cents
    FROM transactions
    WHERE user_id = ${userId} AND date >= ${start}::date AND date < ${end}::date
    GROUP BY 1`;
  const map = new Map(rows.map((r) => [String(r.month), r]));
  return months.map((m) => {
    const r = map.get(m);
    return {
      month: m,
      income_cents: n(r?.income_cents),
      expense_cents: n(r?.expense_cents),
    };
  });
}

export async function getTotalBalance(userId: string): Promise<number> {
  const accounts = await getAccounts(userId);
  return accounts
    .filter((a) => !a.archived && a.type !== "credit")
    .reduce((sum, a) => sum + a.balance_cents, 0);
}
