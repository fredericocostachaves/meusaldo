CREATE TABLE IF NOT EXISTS users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  email text NOT NULL UNIQUE,
  password_hash text,
  google_id text,
  avatar_url text,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE users ADD COLUMN IF NOT EXISTS google_id text;
ALTER TABLE users ADD COLUMN IF NOT EXISTS avatar_url text;
ALTER TABLE users ALTER COLUMN password_hash DROP NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS users_google_id_idx ON users (google_id) WHERE google_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS sessions (
  token_hash text PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS accounts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name text NOT NULL,
  type text NOT NULL DEFAULT 'checking' CHECK (type IN ('checking','savings','cash','credit','investment')),
  initial_balance_cents bigint NOT NULL DEFAULT 0,
  color text NOT NULL DEFAULT '#10b981',
  archived boolean NOT NULL DEFAULT false,
  credit_limit_cents bigint,
  credit_brand text,
  credit_closing_day smallint,
  credit_due_day smallint,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE accounts ADD COLUMN IF NOT EXISTS credit_limit_cents bigint;
ALTER TABLE accounts ADD COLUMN IF NOT EXISTS credit_brand text;
ALTER TABLE accounts ADD COLUMN IF NOT EXISTS credit_closing_day smallint;
ALTER TABLE accounts ADD COLUMN IF NOT EXISTS credit_due_day smallint;

CREATE TABLE IF NOT EXISTS categories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name text NOT NULL,
  kind text NOT NULL CHECK (kind IN ('income','expense')),
  color text NOT NULL DEFAULT '#6366f1',
  icon text NOT NULL DEFAULT 'circle',
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS categories_user_kind_name_idx
  ON categories (user_id, kind, lower(name));

CREATE TABLE IF NOT EXISTS transactions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  account_id uuid NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  category_id uuid REFERENCES categories(id) ON DELETE SET NULL,
  type text NOT NULL CHECK (type IN ('income','expense','transfer')),
  amount_cents bigint NOT NULL CHECK (amount_cents > 0),
  description text NOT NULL,
  date date NOT NULL,
  notes text,
  transfer_account_id uuid REFERENCES accounts(id) ON DELETE SET NULL,
  external_id text,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE transactions ADD COLUMN IF NOT EXISTS external_id text;
ALTER TABLE transactions ADD COLUMN IF NOT EXISTS ignore_for_history boolean NOT NULL DEFAULT false;
ALTER TABLE transactions ADD COLUMN IF NOT EXISTS recurrence text;
ALTER TABLE transactions ADD COLUMN IF NOT EXISTS recurrence_parent_id uuid REFERENCES transactions(id) ON DELETE CASCADE;
ALTER TABLE transactions ADD COLUMN IF NOT EXISTS recurrence_skip_months smallint[] NOT NULL DEFAULT '{}';
CREATE INDEX IF NOT EXISTS transactions_user_date_idx ON transactions (user_id, date DESC);
CREATE INDEX IF NOT EXISTS transactions_user_category_idx ON transactions (user_id, category_id);
CREATE UNIQUE INDEX IF NOT EXISTS transactions_import_dedupe_idx
  ON transactions (user_id, account_id, external_id) WHERE external_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS transaction_recurrence_skips (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  parent_id uuid NOT NULL REFERENCES transactions(id) ON DELETE CASCADE,
  step integer NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (parent_id, step)
);

CREATE TABLE IF NOT EXISTS credit_card_invoices (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  account_id uuid NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  month text NOT NULL CHECK (month ~ '^[0-9]{4}-[0-9]{2}$'),
  due_date date,
  total_cents bigint NOT NULL CHECK (total_cents >= 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (account_id, month)
);

ALTER TABLE credit_card_invoices
  ADD COLUMN IF NOT EXISTS payment_transaction_id uuid REFERENCES transactions(id) ON DELETE SET NULL;

CREATE TABLE IF NOT EXISTS transaction_breakdown_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  transaction_id uuid NOT NULL REFERENCES transactions(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('earning', 'deduction')),
  description text NOT NULL,
  amount_cents bigint NOT NULL CHECK (amount_cents > 0),
  category_id uuid REFERENCES categories(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE transaction_breakdown_items
  ADD COLUMN IF NOT EXISTS frequency text NOT NULL DEFAULT 'monthly'
  CHECK (frequency IN ('monthly', 'annual'));

ALTER TABLE transaction_breakdown_items
  ADD COLUMN IF NOT EXISTS installment_parent_id uuid REFERENCES transaction_breakdown_items(id) ON DELETE CASCADE;
ALTER TABLE transaction_breakdown_items ADD COLUMN IF NOT EXISTS installment_number integer;
ALTER TABLE transaction_breakdown_items ADD COLUMN IF NOT EXISTS installment_total integer;
ALTER TABLE transaction_breakdown_items ADD COLUMN IF NOT EXISTS installment_end_date date;

CREATE INDEX IF NOT EXISTS transaction_breakdown_items_tx_idx
  ON transaction_breakdown_items (transaction_id);
CREATE INDEX IF NOT EXISTS transaction_breakdown_items_parent_idx
  ON transaction_breakdown_items (installment_parent_id);
CREATE UNIQUE INDEX IF NOT EXISTS transaction_breakdown_items_installment_idx
  ON transaction_breakdown_items (installment_parent_id, transaction_id)
  WHERE installment_parent_id IS NOT NULL;

ALTER TABLE transactions ADD COLUMN IF NOT EXISTS exclude_from_balance boolean NOT NULL DEFAULT false;
ALTER TABLE transactions ADD COLUMN IF NOT EXISTS breakdown_item_id uuid
  REFERENCES transaction_breakdown_items(id) ON DELETE CASCADE;
CREATE UNIQUE INDEX IF NOT EXISTS transactions_breakdown_item_idx
  ON transactions (breakdown_item_id);

-- Cria as despesas vinculadas aos descontos já cadastrados no detalhamento da receita.
INSERT INTO transactions
  (user_id, type, amount_cents, description, date, account_id, category_id,
   exclude_from_balance, ignore_for_history, breakdown_item_id)
SELECT b.user_id, 'expense', b.amount_cents, b.description, t.date, t.account_id,
  COALESCE(
    CASE WHEN c.kind = 'expense' THEN b.category_id END,
    (
      SELECT fc.id FROM categories fc
      WHERE fc.user_id = b.user_id AND fc.kind = 'expense'
        AND lower(fc.name) = 'outras despesas'
      LIMIT 1
    )
  ),
  true, true, b.id
FROM transaction_breakdown_items b
JOIN transactions t ON t.id = b.transaction_id AND t.type = 'income'
LEFT JOIN categories c ON c.id = b.category_id AND c.user_id = b.user_id
WHERE b.kind = 'deduction'
ON CONFLICT (breakdown_item_id) DO UPDATE
SET amount_cents = EXCLUDED.amount_cents,
    description = EXCLUDED.description,
    date = EXCLUDED.date,
    account_id = EXCLUDED.account_id,
    category_id = EXCLUDED.category_id,
    exclude_from_balance = true,
    ignore_for_history = true;

CREATE TABLE IF NOT EXISTS budgets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  category_id uuid NOT NULL REFERENCES categories(id) ON DELETE CASCADE,
  month text NOT NULL CHECK (month ~ '^[0-9]{4}-[0-9]{2}$'),
  limit_cents bigint NOT NULL CHECK (limit_cents > 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, category_id, month)
);

CREATE TABLE IF NOT EXISTS goals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name text NOT NULL,
  target_cents bigint NOT NULL CHECK (target_cents > 0),
  saved_cents bigint NOT NULL DEFAULT 0 CHECK (saved_cents >= 0),
  deadline date,
  color text NOT NULL DEFAULT '#8b5cf6',
  created_at timestamptz NOT NULL DEFAULT now()
);

-- Categoria padrão "Mercado" para todos os usuários.
INSERT INTO categories (user_id, name, kind, color)
SELECT u.id, 'Mercado', 'expense', '#eab308' FROM users u
ON CONFLICT DO NOTHING;

-- Categorias de fallback garantidas para todos os usuários.
INSERT INTO categories (user_id, name, kind, color)
SELECT u.id, f.name, f.kind, f.color
FROM users u
CROSS JOIN (
  VALUES
    ('Outras receitas', 'income', '#84cc16'),
    ('Outras despesas', 'expense', '#94a3b8')
) AS f(name, kind, color)
ON CONFLICT DO NOTHING;

UPDATE transactions t
SET category_id = c.id
FROM categories c
WHERE t.category_id IS NULL
  AND t.type IN ('income', 'expense')
  AND c.user_id = t.user_id
  AND c.kind = t.type
  AND lower(c.name) = CASE WHEN t.type = 'income' THEN 'outras receitas' ELSE 'outras despesas' END;
