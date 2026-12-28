# MeuSaldo — Controle financeiro pessoal

🌐 **Produção:** https://meusaldo-rouge.vercel.app

Aplicação completa de controle financeiro pessoal construída com **Next.js 16**, **React 19**, **Tailwind CSS 4** e **PostgreSQL (Neon)**.

## Funcionalidades

- **Autenticação** com cadastro, login, **login com Google (OAuth 2.0)**, sessão em cookie httpOnly e senhas com hash scrypt.
- **Visão geral (dashboard)**: saldo total, receitas, despesas, taxa de poupança, gráfico de receitas x despesas (6 meses), despesas por categoria, lançamentos recentes, orçamentos e metas.
- **Lançamentos**: receitas, despesas e transferências entre contas, com filtros por mês, tipo, conta, categoria e busca; criação, edição e exclusão.
- **Importação**: extratos bancários em TXT, OFX e OFC e faturas de cartão de crédito em PDF, com suporte a PDFs protegidos por senha (solicitada na tela de importação) e sugestão automática de categorias.
- **Contas**: conta corrente, poupança, dinheiro e investimentos, com saldo inicial, cor, arquivamento e saldo calculado automaticamente.
- **Cartões de crédito**: cadastro com bandeira, limite total, dia de fechamento e vencimento, cor e arquivamento, com acompanhamento da fatura atual e do limite disponível (despesas lançadas no cartão compõem a fatura e não entram no saldo total).
- **Categorias**: categorias de receita e despesa personalizáveis (com categorias padrão criadas no cadastro).
- **Orçamentos**: limites mensais por categoria com acompanhamento de gastos e alerta de estouro.
- **Metas**: objetivos financeiros com valor alvo, prazo, progresso e aportes rápidos.
- **Relatórios**: série de 12 meses, resumo mensal em tabela, despesas/receitas por categoria e saldos por conta.
- **Landing page** pública e layout responsivo (desktop e mobile).

## Login com Google (OAuth 2.0)

O botão **Continuar com Google** aparece nas telas de login e cadastro e usa o fluxo Authorization Code do Google, sem dependências externas.

### Variáveis de ambiente

| Variável | Obrigatória | Descrição |
| --- | --- | --- |
| `GOOGLE_CLIENT_ID` | Sim | ID do cliente OAuth 2.0 (aplicativo Web) |
| `GOOGLE_CLIENT_SECRET` | Sim | Secret do cliente OAuth 2.0 |
| `GOOGLE_REDIRECT_URI` | Não | Sobrescreve a URL de callback. Por padrão é `<origem>/api/auth/callback/google` |

### Configuração no Google Cloud Console

1. Acesse **APIs e serviços → Tela de consentimento OAuth**:
   - Tipo de usuário: **Externo**;
   - Preencha nome do app, e-mail de suporte e e-mail do desenvolvedor;
   - Escopos: `openid`, `email`, `profile` (não sensíveis);
   - Em **Usuários de teste** (enquanto o app estiver em modo de teste), adicione os e-mails que poderão entrar.
2. Acesse **APIs e serviços → Credenciais → Criar credenciais → ID do cliente OAuth → Aplicativo Web**.
3. Em **URIs de redirecionamento autorizados**, adicione exatamente:

```
https://meusaldo-rouge.vercel.app/api/auth/callback/google
http://localhost:3000/api/auth/callback/google
```

4. Copie o **Client ID** e o **Client Secret** para `GOOGLE_CLIENT_ID` e `GOOGLE_CLIENT_SECRET` (no `.env.local` e nas variáveis de ambiente da Vercel em Production/Preview).

### Como funciona

- `GET /api/auth/google` gera um `state` aleatório (cookie httpOnly de 10 minutos) e redireciona para o consentimento do Google.
- `GET /api/auth/callback/google` valida o `state`, troca o código por um token, obtém o perfil em `openidconnect.googleapis.com/userinfo`, cria a conta (com categorias e conta padrão) ou vincula o login Google a uma conta existente com o mesmo e-mail, e abre a sessão.
- Contas criadas apenas com Google não têm senha; o login por e-mail orienta a usar o botão do Google.
- Falhas retornam para `/login?error=...` com uma mensagem amigável.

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
