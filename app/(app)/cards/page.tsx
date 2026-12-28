import { CardsView } from "@/components/cards/CardsView";
import { requireUser } from "@/lib/auth";
import { getAccounts } from "@/lib/data";

export const metadata = { title: "Cartões de crédito" };

export default async function CardsPage() {
  const user = await requireUser();
  const accounts = await getAccounts(user.id);
  return <CardsView cards={accounts.filter((account) => account.type === "credit")} />;
}
