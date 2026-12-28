# MeuSaldo — Controle financeiro pessoal

🌐 **Produção:** https://meusaldo-rouge.vercel.app

Aplicação completa de controle financeiro pessoal construída com **Next.js 16**, **React 19**, **Tailwind CSS 4** e **PostgreSQL (Neon)**.

## Funcionalidades

- **Autenticação** com cadastro, login, sessão em cookie httpOnly e senhas com hash scrypt.
- **Visão geral (dashboard)**: saldo total, receitas, despesas, taxa de poupança, gráfico de receitas x despesas (6 meses), despesas por categoria, lançamentos recentes, orçamentos e metas.
- **Lançamentos**: receitas, despesas e transferências entre contas, com filtros por mês, tipo, conta, categoria e busca; criação, edição e exclusão.
- **Contas**: conta corrente, poupança, dinheiro, cartão de crédito e investimentos, com saldo inicial, cor, arquivamento e saldo calculado automaticamente.
- **Categorias**: categorias de receita e despesa personalizáveis (com categorias padrão criadas no cadastro).
- **Orçamentos**: limites mensais por categoria com acompanhamento de gastos e alerta de estouro.
- **Metas**: objetivos financeiros com valor alvo, prazo, progresso e aportes rápidos.
- **Relatórios**: série de 12 meses, resumo mensal em tabela, despesas/receitas por categoria e saldos por conta.
- **Landing page** pública e layout responsivo (desktop e mobile).

## Stack

- Next.js 16 (App Router, Server Actions, Cache Components)
- React 19 + TypeScript
- Tailwind CSS 4
- Neon Serverless Postgres (`@neondatabase/serverless`)

## Como rodar localmente

1. Instale as dependências:

```bash
npm install
```

2. Configure a variável `DATABASE_URL` em `.env.local` (ou rode `vercel env pull` para baixar as variáveis do projeto na Vercel).

3. Crie as tabelas:

```bash
npm run db:migrate
```

4. Inicie o servidor de desenvolvimento:

```bash
npm run dev
```

Acesse [http://localhost:3000](http://localhost:3000).

## Estrutura

```
app/
  page.tsx                 Landing page pública
  login/, register/        Autenticação
  (app)/                   Área autenticada (dashboard, lançamentos, contas, orçamentos, metas, relatórios, categorias)
  actions.ts               Server Actions de autenticação, contas e categorias
  finance-actions.ts       Server Actions de lançamentos, orçamentos e metas
components/                Componentes de UI, gráficos SVG e views
lib/                       Acesso a dados, autenticação, formatação e tipos
db/schema.sql              Esquema do banco
scripts/migrate.mjs        Migração idempotente
```

## Banco de dados

O esquema fica em `db/schema.sql` e pode ser aplicado com `npm run db:migrate`. Todas as tabelas usam `CREATE TABLE IF NOT EXISTS`, então a migração pode ser executada novamente com segurança.

## Deploy

O projeto está configurado para deploy na Vercel com banco Neon integrado ao projeto. As variáveis de ambiente (`DATABASE_URL`, etc.) são gerenciadas pela integração Neon na Vercel.
