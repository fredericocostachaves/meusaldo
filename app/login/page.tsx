import type { Metadata } from "next";
import { AuthLayout } from "@/components/AuthLayout";
import { LoginForm } from "@/components/AuthForms";

export const metadata: Metadata = { title: "Entrar" };
export const instant = false;

const GOOGLE_ERRORS: Record<string, string> = {
  google_config: "O login com Google ainda não está configurado neste ambiente.",
  google_cancelled: "Login com Google cancelado.",
  google_state: "Sua sessão de login expirou. Tente novamente.",
  google_token: "Não foi possível concluir o login com Google. Tente novamente.",
  google_profile: "Não foi possível obter seu e-mail do Google. Tente novamente.",
  google_unverified: "Seu e-mail do Google ainda não foi verificado.",
  google_error: "Ocorreu um erro ao entrar com Google. Tente novamente.",
};

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const { error } = await searchParams;
  const initialError = error
    ? GOOGLE_ERRORS[error] ?? "Não foi possível concluir o login com Google. Tente novamente."
    : undefined;

  return (
    <AuthLayout title="Bem-vindo de volta" subtitle="Entre para acessar seu painel financeiro.">
      <LoginForm initialError={initialError} />
    </AuthLayout>
  );
}
