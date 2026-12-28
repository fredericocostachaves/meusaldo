import { GoalsView } from "@/components/goals/GoalsView";
import { requireUser } from "@/lib/auth";
import { getGoals } from "@/lib/data";

export const metadata = { title: "Metas" };

export default async function GoalsPage() {
  const user = await requireUser();
  const goals = await getGoals(user.id);
  return <GoalsView goals={goals} />;
}
