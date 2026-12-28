import { CategoriesView } from "@/components/categories/CategoriesView";
import { requireUser } from "@/lib/auth";
import { getCategories } from "@/lib/data";

export const metadata = { title: "Categorias" };

export default async function CategoriesPage() {
  const user = await requireUser();
  const categories = await getCategories(user.id);
  return <CategoriesView categories={categories} />;
}
