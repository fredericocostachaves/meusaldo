import { CardsView, type CardInvoice } from "@/components/cards/CardsView";
import { requireUser } from "@/lib/auth";
import {
  getAccounts,
  getCardInvoicePayment,
  getCardInvoiceTotal,
  getCategories,
  getTransactions,
} from "@/lib/data";
import { currentMonth, invoiceCycleForMonth, isValidMonth } from "@/lib/format";

export const metadata = { title: "Cartões de crédito" };

export default async function CardsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const user = await requireUser();
  const sp = await searchParams;
  const first = (key: string) => {
    const value = sp[key];
    return Array.isArray(value) ? value[0] : value;
  };

  const [accounts, categories] = await Promise.all([
    getAccounts(user.id),
    getCategories(user.id),
  ]);
  const cards = accounts.filter((account) => account.type === "credit");

  const selectedCard =
    cards.find((card) => card.id === first("card")) ?? cards[0] ?? null;
  const monthParam = first("month");
  const month = isValidMonth(monthParam) ? monthParam : currentMonth();

  let invoice: CardInvoice | undefined;
  if (selectedCard) {
    const cycle = invoiceCycleForMonth(month, selectedCard.credit_closing_day);
    const [rows, invoiceTotalCents, payment] = await Promise.all([
      getTransactions(user.id, {
        accountId: selectedCard.id,
        fromDate: cycle.start,
        toDate: cycle.end,
      }),
      getCardInvoiceTotal(user.id, selectedCard.id, month),
      getCardInvoicePayment(user.id, selectedCard.id, month),
    ]);
    invoice = {
      cardId: selectedCard.id,
      month,
      cycleStart: cycle.start,
      cycleEnd: cycle.end,
      transactions: rows.filter((row) => row.type === "income" || row.type === "expense"),
      invoiceTotalCents,
      payment,
    };
  }

  return <CardsView cards={cards} categories={categories} invoice={invoice} />;
}
