import type { Metadata } from "next";
import { AuthLayout } from "@/components/AuthLayout";
import { LoginForm } from "@/components/AuthForms";

export const metadata: Metadata = { title: "Entrar" };

export default function LoginPage() {
  return (
    <AuthLayout title="Bem-vindo de volta" subtitle="Entre para acessar seu painel financeiro.">
      <LoginForm />
    </AuthLayout>
  );
}
