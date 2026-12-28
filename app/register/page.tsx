import type { Metadata } from "next";
import { AuthLayout } from "@/components/AuthLayout";
import { RegisterForm } from "@/components/AuthForms";

export const metadata: Metadata = { title: "Criar conta" };

export default function RegisterPage() {
  return (
    <AuthLayout
      title="Crie sua conta"
      subtitle="Comece a organizar suas finanças em poucos minutos. É grátis."
    >
      <RegisterForm />
    </AuthLayout>
  );
}
