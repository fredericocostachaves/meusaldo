import { TransactionsView } from "@/components/transactions/TransactionsView";
import { requireUser } from "@/lib/auth";
import {
  ensureBreakdownInstallments,
  ensureRecurringOccurrences,
  getAccounts,
  getCategories,
  getCategoryHistory,
  getTransactionBreakdownItems,
  getTransactions,
} from "@/lib/data";
import { currentMonth, isValidMonth } from "@/lib/format";
import type { TxType } from "@/lib/types";
import type { TransactionSort, TransactionSortDir } from "@/lib/data";

export const metadata = { title: "Lançamentos" };

export default async function TransactionsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const user = await requireUser();
  await ensureRecurringOccurrences(user.id);
  await ensureBreakdownInstallments(user.id);
  const sp = await searchParams;
  const first = (key: string) => {
    const value = sp[key];
    return Array.isArray(value) ? value[0] : value;
  };

  const monthParam = first("month");
  const month = isValidMonth(monthParam) ? monthParam : currentMonth();
  const typeParam = first("type");
  const type: TxType | "" =
    typeParam === "income" || typeParam === "expense" || typeParam === "transfer" ? typeParam : "";
  const [accounts, categories, categoryHistory] = await Promise.all([
    getAccounts(user.id),
    getCategories(user.id),
    getCategoryHistory(user.id),
  ]);
  const accountId = first("account") ?? "";
  const categoryId = first("category") ?? "";
  const q = (first("q") ?? "").trim();
  const sortParam = first("sort");
  const sort: TransactionSort =
    sortParam === "description" ||
    sortParam === "category" ||
    sortParam === "account" ||
    sortParam === "amount" ||
    sortParam === "type"
      ? sortParam
      : "date";
  const dir: TransactionSortDir = first("dir") === "asc" ? "asc" : "desc";

  const validAccount = accounts.some((a) => a.id === accountId) ? accountId : "";
  const validCategory =
    categoryId === "__none__"
      ? "__none__"
      : categories.some((c) => c.id === categoryId)
        ? categoryId
        : "";

  const [transactions, breakdownItems] = await Promise.all([
    getTransactions(user.id, {
      month,
      type,
      accountId: validAccount || undefined,
      categoryId: validCategory || undefined,
      q: q || undefined,
      sort,
      dir,
    }),
    getTransactionBreakdownItems(user.id),
  ]);
  const breakdownByTxId: Record<string, typeof breakdownItems> = {};
  const sourceIdByItemId = new Map<string, string>();
  for (const item of breakdownItems) {
    (breakdownByTxId[item.transaction_id] ??= []).push(item);
    sourceIdByItemId.set(item.id, item.transaction_id);
  }
  const sourceIds = [
    ...new Set(
      transactions
        .map((tx) => (tx.breakdown_item_id ? sourceIdByItemId.get(tx.breakdown_item_id) : undefined))
        .filter((id): id is string => Boolean(id)),
    ),
  ];
  const sourceTransactions =
    sourceIds.length > 0 ? await getTransactions(user.id, { ids: sourceIds }) : [];
  const sourceById = new Map(sourceTransactions.map((tx) => [tx.id, tx]));
  const breakdownSourceByItemId: Record<string, (typeof sourceTransactions)[number]> = {};
  for (const item of breakdownItems) {
    if (item.kind !== "deduction") continue;
    const source = sourceById.get(item.transaction_id);
    if (source) breakdownSourceByItemId[item.id] = source;
  }

  return (
    <TransactionsView
      month={month}
      filters={{ month, type, account: validAccount, category: validCategory, q, sort, dir }}
      transactions={transactions}
      accounts={accounts}
      categories={categories}
      categoryHistory={categoryHistory}
      breakdownByTxId={breakdownByTxId}
      breakdownSourceByItemId={breakdownSourceByItemId}
      openNew={first("new") === "1"}
    />
  );
}
