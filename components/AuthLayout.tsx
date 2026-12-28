import Link from "next/link";
import type { ReactNode } from "react";
import { CONTACT_EMAIL, CONTACT_MAILTO } from "@/lib/contact";

export function AuthLayout({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle: string;
  children: ReactNode;
}) {
  return (
    <div className="relative flex min-h-screen items-center justify-center overflow-hidden bg-[#f5f7fa] px-4 py-10">
      <div className="pointer-events-none absolute inset-x-0 top-0 h-72 bg-gradient-to-b from-emerald-100/70 to-transparent" />
      <div className="animate-fade-up relative w-full max-w-md">
        <div className="mb-6 flex justify-center">
          <Link href="/" className="flex items-center gap-2.5">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-600 text-white shadow-sm">
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M3 7a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v1" />
                <path d="M3 7v10a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-6a2 2 0 0 0-2-2H5a2 2 0 0 1-2-2Z" />
                <circle cx="16" cy="14" r="1" fill="currentColor" />
              </svg>
            </span>
            <span className="text-xl font-bold tracking-tight text-slate-900">
              Meu<span className="text-emerald-600">Saldo</span>
            </span>
          </Link>
        </div>
        <div className="card p-6 sm:p-8">
          <h1 className="text-2xl font-extrabold tracking-tight text-slate-900">{title}</h1>
          <p className="mb-6 mt-1.5 text-sm text-slate-600">{subtitle}</p>
          {children}
        </div>
        <p className="mt-6 text-center text-xs text-slate-500">
          Precisa de ajuda?{" "}
          <a href={CONTACT_MAILTO} className="font-medium text-emerald-700 hover:underline">
            {CONTACT_EMAIL}
          </a>
        </p>
      </div>
    </div>
  );
}
