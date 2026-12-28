import { CardsView } from "@/components/cards/CardsView";
import { requireUser } from "@/lib/auth";
import { getAccounts, getCategories } from "@/lib/data";

export const metadata = { title: "Cartões de crédito" };

export default async function CardsPage() {
  const user = await requireUser();
  const [accounts, categories] = await Promise.all([getAccounts(user.id), getCategories(user.id)]);
  return (
    <CardsView
      cards={accounts.filter((account) => account.type === "credit")}
      categories={categories}
    />
  );
}
