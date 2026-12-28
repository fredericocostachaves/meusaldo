import { AccountsView } from "@/components/accounts/AccountsView";
import { requireUser } from "@/lib/auth";
import { getAccounts } from "@/lib/data";

export const metadata = { title: "Contas" };

export default async function AccountsPage() {
  const user = await requireUser();
  const accounts = await getAccounts(user.id);
  return <AccountsView accounts={accounts.filter((account) => account.type !== "credit")} />;
}
