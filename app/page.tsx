import Link from "next/link";
import { CONTACT_EMAIL, CONTACT_MAILTO } from "@/lib/contact";

const FEATURES = [
  {
    title: "Visão completa do seu dinheiro",
    description:
      "Saldo total, receitas, despesas e taxa de economia do mês em um painel claro e objetivo.",
    icon: "M3 13h8V3H3v10Zm10 8h8V11h-8v10ZM3 21h8v-6H3v6Zm10-18v6h8V3h-8Z",
  },
  {
    title: "Lançamentos sem complicação",
    description:
      "Registre receitas, despesas e transferências entre contas com categorias personalizadas.",
    icon: "M7 7h10M7 12h10M7 17h6M4 3h16a1 1 0 0 1 1 1v16a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1Z",
  },
  {
    title: "Orçamentos mensais",
    description:
      "Defina limites por categoria e acompanhe em tempo real o quanto ainda pode gastar.",
    icon: "M12 3a9 9 0 1 0 9 9h-9V3Z",
  },
  {
    title: "Metas financeiras",
    description:
      "Crie objetivos como reserva de emergência ou viagem e acompanhe o progresso de cada um.",
    icon: "M12 21s-7-4.3-7-10a7 7 0 1 1 14 0c0 5.7-7 10-7 10Zm0-8a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5Z",
  },
  {
    title: "Relatórios e gráficos",
    description:
      "Compare receitas e despesas ao longo dos meses e descubra para onde seu dinheiro está indo.",
    icon: "M4 20V10m6 10V4m6 16v-7m4 7H2",
  },
  {
    title: "Contas organizadas",
    description:
      "Contas correntes, poupança, carteira, cartão de crédito e investimentos em um só lugar.",
    icon: "M3 7a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7Zm0 4h18M16 15h2",
  },
];

const STEPS = [
  { n: "1", title: "Crie sua conta", text: "Cadastro gratuito em menos de um minuto, com categorias prontas para começar." },
  { n: "2", title: "Registre seus lançamentos", text: "Adicione suas contas, receitas e despesas do dia a dia." },
  { n: "3", title: "Acompanhe e economize", text: "Use orçamentos, metas e relatórios para tomar melhores decisões." },
];

export default function LandingPage() {
  return (
    <div className="min-h-screen overflow-hidden bg-white">
      <div className="pointer-events-none absolute inset-x-0 top-0 h-[560px] bg-gradient-to-b from-emerald-50 via-teal-50/40 to-transparent" />

      <header className="relative mx-auto flex w-full max-w-6xl items-center justify-between px-4 py-5 sm:px-6">
        <span className="flex items-center gap-2.5">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-600 text-white shadow-sm">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M3 7a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v1" />
              <path d="M3 7v10a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-6a2 2 0 0 0-2-2H5a2 2 0 0 1-2-2Z" />
              <circle cx="16" cy="14" r="1" fill="currentColor" />
            </svg>
          </span>
          <span className="text-lg font-bold tracking-tight text-slate-900">
            Meu<span className="text-emerald-600">Saldo</span>
          </span>
        </span>
        <nav className="flex items-center gap-2">
          <Link href="/login" className="btn-ghost text-sm">
            Entrar
          </Link>
          <Link href="/register" className="btn-primary text-sm">
            Criar conta grátis
          </Link>
        </nav>
      </header>

      <main className="relative">
        <section className="mx-auto grid w-full max-w-6xl items-center gap-12 px-4 pb-20 pt-10 sm:px-6 lg:grid-cols-2 lg:pt-16">
          <div className="animate-fade-up">
            <span className="badge bg-emerald-100 text-emerald-700">
              Controle financeiro pessoal
            </span>
            <h1 className="mt-5 text-4xl font-extrabold leading-[1.1] tracking-tight text-slate-900 sm:text-5xl">
              Seu dinheiro, suas metas,{" "}
              <span className="text-emerald-600">tudo em equilíbrio.</span>
            </h1>
            <p className="mt-5 max-w-lg text-base leading-relaxed text-slate-600 sm:text-lg">
              O MeuSaldo reúne contas, lançamentos, orçamentos e metas em um painel
              simples e bonito. Entenda para onde vai cada real e conquiste seus
              objetivos financeiros.
            </p>
            <div className="mt-8 flex flex-wrap items-center gap-3">
              <Link href="/register" className="btn-primary px-6 py-3 text-base">
                Começar agora — é grátis
              </Link>
              <Link href="/login" className="btn-secondary px-6 py-3 text-base">
                Já tenho conta
              </Link>
            </div>
            <ul className="mt-7 flex flex-wrap gap-x-6 gap-y-2 text-sm text-slate-500">
              <li className="flex items-center gap-1.5">
                <span className="text-emerald-600">✓</span> Categorias prontas
              </li>
              <li className="flex items-center gap-1.5">
                <span className="text-emerald-600">✓</span> Gráficos automáticos
              </li>
              <li className="flex items-center gap-1.5">
                <span className="text-emerald-600">✓</span> Dados protegidos
              </li>
            </ul>
          </div>

          <div className="animate-fade-up relative">
            <div className="card relative overflow-hidden p-5 sm:p-6">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">Saldo total</p>
                  <p className="mt-1 text-3xl font-extrabold text-slate-900">R$ 24.580,00</p>
                </div>
                <span className="badge bg-emerald-50 text-emerald-700">+12,4% no mês</span>
              </div>
              <div className="mt-5 grid grid-cols-2 gap-3">
                <div className="rounded-xl bg-emerald-50 p-3.5">
                  <p className="text-xs font-medium text-emerald-700">Receitas</p>
                  <p className="mt-1 text-lg font-bold text-emerald-700">R$ 7.200,00</p>
                </div>
                <div className="rounded-xl bg-rose-50 p-3.5">
                  <p className="text-xs font-medium text-rose-700">Despesas</p>
                  <p className="mt-1 text-lg font-bold text-rose-700">R$ 4.310,00</p>
                </div>
              </div>
              <div className="mt-5">
                <div className="mb-3 flex items-center justify-between">
                  <p className="text-sm font-semibold text-slate-700">Despesas por categoria</p>
                  <span className="text-xs text-slate-400">Este mês</span>
                </div>
                <div className="space-y-3">
                  {[
                    { name: "Moradia", pct: 82, color: "#6366f1", value: "R$ 1.800,00" },
                    { name: "Alimentação", pct: 58, color: "#f97316", value: "R$ 1.120,00" },
                    { name: "Transporte", pct: 34, color: "#0ea5e9", value: "R$ 640,00" },
                    { name: "Lazer", pct: 22, color: "#ec4899", value: "R$ 420,00" },
                  ].map((row) => (
                    <div key={row.name}>
                      <div className="mb-1 flex justify-between text-xs">
                        <span className="font-medium text-slate-600">{row.name}</span>
                        <span className="font-semibold text-slate-800">{row.value}</span>
                      </div>
                      <div className="h-2 overflow-hidden rounded-full bg-slate-100">
                        <div className="h-full rounded-full" style={{ width: `${row.pct}%`, background: row.color }} />
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
            <div className="card absolute -bottom-7 -right-3 hidden w-56 p-4 sm:block">
              <p className="text-xs font-semibold text-slate-500">Meta: Reserva de emergência</p>
              <p className="mt-1 text-lg font-bold text-slate-900">R$ 8.400 / R$ 10.000</p>
              <div className="mt-2 h-2 overflow-hidden rounded-full bg-slate-100">
                <div className="h-full w-[84%] rounded-full bg-violet-500" />
              </div>
            </div>
          </div>
        </section>

        <section className="border-y border-slate-100 bg-slate-50/70 py-20">
          <div className="mx-auto w-full max-w-6xl px-4 sm:px-6">
            <div className="mx-auto max-w-2xl text-center">
              <h2 className="text-3xl font-extrabold tracking-tight text-slate-900">
                Tudo o que você precisa para cuidar das suas finanças
              </h2>
              <p className="mt-3 text-slate-600">
                Ferramentas completas, sem planilhas complicadas.
              </p>
            </div>
            <div className="mt-12 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {FEATURES.map((f) => (
                <div key={f.title} className="card p-6">
                  <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600">
                    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <path d={f.icon} />
                    </svg>
                  </span>
                  <h3 className="mt-4 text-base font-bold text-slate-900">{f.title}</h3>
                  <p className="mt-2 text-sm leading-relaxed text-slate-600">{f.description}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section className="py-20">
          <div className="mx-auto w-full max-w-6xl px-4 sm:px-6">
            <div className="mx-auto max-w-2xl text-center">
              <h2 className="text-3xl font-extrabold tracking-tight text-slate-900">
                Comece em três passos simples
              </h2>
            </div>
            <div className="mt-12 grid gap-5 md:grid-cols-3">
              {STEPS.map((s) => (
                <div key={s.n} className="card p-6">
                  <span className="flex h-10 w-10 items-center justify-center rounded-full bg-emerald-600 text-base font-bold text-white">
                    {s.n}
                  </span>
                  <h3 className="mt-4 text-base font-bold text-slate-900">{s.title}</h3>
                  <p className="mt-2 text-sm leading-relaxed text-slate-600">{s.text}</p>
                </div>
              ))}
            </div>
            <div className="mt-12 text-center">
              <Link href="/register" className="btn-primary px-7 py-3 text-base">
                Quero organizar minhas finanças
              </Link>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-slate-200 py-8">
        <div className="mx-auto flex w-full max-w-6xl flex-col items-center justify-between gap-3 px-4 text-sm text-slate-500 sm:flex-row sm:px-6">
          <span>© MeuSaldo. Controle financeiro pessoal.</span>
          <span className="flex flex-wrap items-center justify-center gap-4">
            <a
              href={CONTACT_MAILTO}
              className="inline-flex items-center gap-1.5 hover:text-slate-800"
              title={`Entre em contato: ${CONTACT_EMAIL}`}
            >
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M4 6h16a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1Zm0 1 8 6 8-6" />
              </svg>
              {CONTACT_EMAIL}
            </a>
            <Link href="/login" className="hover:text-slate-800">Entrar</Link>
            <Link href="/register" className="hover:text-slate-800">Criar conta</Link>
          </span>
        </div>
      </footer>
    </div>
  );
}
