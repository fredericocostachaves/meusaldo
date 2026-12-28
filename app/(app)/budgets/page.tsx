import { BudgetsView } from "@/components/budgets/BudgetsView";
import { requireUser } from "@/lib/auth";
import { getBudgets, getCategories } from "@/lib/data";
import { currentMonth, isValidMonth } from "@/lib/format";

export const metadata = { title: "Orçamentos" };

export default async function BudgetsPage({
  searchParams,
}: {
  searchParams: Promise<{ month?: string }>;
}) {
  const user = await requireUser();
  const params = await searchParams;
  const month = isValidMonth(params.month) ? params.month : currentMonth();
  const [budgets, categories] = await Promise.all([
    getBudgets(user.id, month),
    getCategories(user.id),
  ]);
  return (
    <BudgetsView
      month={month}
      budgets={budgets}
      categories={categories.filter((c) => c.kind === "expense")}
    />
  );
}
