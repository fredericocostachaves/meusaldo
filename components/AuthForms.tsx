"use client";

import Link from "next/link";
import { useActionState } from "react";
import { loginAction, registerAction } from "@/app/actions";
import { AuthDivider, GoogleButton } from "@/components/GoogleButton";
import { FormError, SubmitButton } from "@/components/ui";
import type { ActionState } from "@/lib/types";

const initial: ActionState = {};

export function LoginForm({ initialError }: { initialError?: string }) {
  const [state, formAction] = useActionState(loginAction, initial);
  return (
    <div>
      <FormError error={initialError} />
      <div className={initialError ? "mt-4" : ""}>
        <GoogleButton />
      </div>
      <AuthDivider />
      <form action={formAction} className="space-y-4">
        <FormError error={state.error} />
        <div>
          <label className="label" htmlFor="email">E-mail</label>
          <input id="email" name="email" type="email" required autoComplete="email" placeholder="voce@email.com" className="input" />
        </div>
        <div>
          <label className="label" htmlFor="password">Senha</label>
          <input id="password" name="password" type="password" required autoComplete="current-password" placeholder="••••••••" className="input" />
        </div>
        <SubmitButton className="btn-primary w-full py-3" pendingLabel="Entrando...">
          Entrar
        </SubmitButton>
        <p className="text-center text-sm text-slate-600">
          Ainda não tem conta?{" "}
          <Link href="/register" className="font-semibold text-emerald-600 hover:text-emerald-700">
            Cadastre-se grátis
          </Link>
        </p>
      </form>
    </div>
  );
}

export function RegisterForm() {
  const [state, formAction] = useActionState(registerAction, initial);
  return (
    <div>
      <GoogleButton label="Cadastrar com Google" />
      <AuthDivider />
      <form action={formAction} className="space-y-4">
        <FormError error={state.error} />
        <div>
          <label className="label" htmlFor="name">Nome</label>
          <input id="name" name="name" type="text" required autoComplete="name" placeholder="Seu nome" className="input" />
        </div>
        <div>
          <label className="label" htmlFor="email">E-mail</label>
          <input id="email" name="email" type="email" required autoComplete="email" placeholder="voce@email.com" className="input" />
        </div>
        <div>
          <label className="label" htmlFor="password">Senha</label>
          <input id="password" name="password" type="password" required minLength={6} autoComplete="new-password" placeholder="Mínimo de 6 caracteres" className="input" />
        </div>
        <SubmitButton className="btn-primary w-full py-3" pendingLabel="Criando conta...">
          Criar minha conta
        </SubmitButton>
        <p className="text-center text-sm text-slate-600">
          Já possui uma conta?{" "}
          <Link href="/login" className="font-semibold text-emerald-600 hover:text-emerald-700">
            Entrar
          </Link>
        </p>
      </form>
    </div>
  );
}
