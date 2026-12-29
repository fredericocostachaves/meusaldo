export type TxType = "income" | "expense" | "transfer";
export type CategoryKind = "income" | "expense";
export type AccountType = "checking" | "savings" | "cash" | "credit" | "investment";

export type RecurrenceFrequency =
  | "daily"
  | "weekly"
  | "biweekly"
  | "monthly"
  | "bimonthly"
  | "quarterly"
  | "semiannual"
  | "yearly";

export const RECURRENCE_LABELS: Record<RecurrenceFrequency, string> = {
  daily: "Diária",
  weekly: "Semanal",
  biweekly: "Quinzenal",
  monthly: "Mensal",
  bimonthly: "Bimestral",
  quarterly: "Trimestral",
  semiannual: "Semestral",
  yearly: "Anual",
};

export const RECURRENCE_FREQUENCIES = Object.keys(
  RECURRENCE_LABELS,
) as RecurrenceFrequency[];

export type User = {
  id: string;
  name: string;
  email: string;
};

export type Account = {
  id: string;
  name: string;
  type: AccountType;
  initial_balance_cents: number;
  color: string;
  archived: boolean;
  balance_cents: number;
  credit_limit_cents: number | null;
  credit_brand: string | null;
  credit_closing_day: number | null;
  credit_due_day: number | null;
  current_invoice_cents: number | null;
};

export type Category = {
  id: string;
  name: string;
  kind: CategoryKind;
  color: string;
  icon: string;
};

export type Transaction = {
  id: string;
  type: TxType;
  amount_cents: number;
  description: string;
  date: string;
  notes: string | null;
  account_id: string;
  account_name: string;
  category_id: string | null;
  category_name: string | null;
  category_color: string | null;
  transfer_account_id: string | null;
  transfer_account_name: string | null;
  recurrence: RecurrenceFrequency | null;
  recurrence_parent_id: string | null;
  recurrence_skip_months: number[];
  exclude_from_balance: boolean;
  breakdown_item_id: string | null;
};

export type BreakdownKind = "earning" | "deduction";
export type BreakdownFrequency = "monthly" | "annual";

export type TransactionBreakdownItem = {
  id: string;
  transaction_id: string;
  kind: BreakdownKind;
  description: string;
  amount_cents: number;
  frequency: BreakdownFrequency;
  category_id: string | null;
  category_name: string | null;
  installment_parent_id: string | null;
  installment_number: number | null;
  installment_total: number | null;
  installment_end_date: string | null;
};

export type Budget = {
  id: string;
  category_id: string;
  category_name: string;
  category_color: string;
  month: string;
  limit_cents: number;
  spent_cents: number;
};

export type Goal = {
  id: string;
  name: string;
  target_cents: number;
  saved_cents: number;
  deadline: string | null;
  color: string;
};

export type CategoryTotal = {
  category_id: string | null;
  category_name: string;
  category_color: string;
  total_cents: number;
};

export type MonthPoint = {
  month: string;
  income_cents: number;
  expense_cents: number;
};

export type ActionState = {
  ok?: boolean;
  error?: string;
};

export type ImportActionState = ActionState & {
  imported?: number;
  skipped?: number;
  reconciled?: number;
};

export type CategorySuggestion = {
  index: number;
  category_id: string;
  confidence: "high" | "medium" | "low";
  explanation?: string;
};

export type SuggestCategoriesState = {
  ok: boolean;
  suggestions?: CategorySuggestion[];
  error?: string;
};

export const ACCOUNT_TYPES: Record<AccountType, string> = {
  checking: "Conta corrente",
  savings: "Poupança",
  cash: "Dinheiro",
  credit: "Cartão de crédito",
  investment: "Investimentos",
};
