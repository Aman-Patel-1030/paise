/**
 * Mirrors the FastAPI response models in backend/app/schemas.py.
 *
 * Money arrives as a string, not a number: the API serialises NUMERIC exactly,
 * and parsing it into a JS float here would reintroduce the rounding error the
 * backend went to the trouble of avoiding. Formatting helpers take the string.
 */

export type TransactionStatus = "SUCCESS" | "FAILED" | "PENDING";
export type PaymentMethod = "UPI" | "Credit Card" | "Debit Card" | "Netbanking";
export type SortField = "date" | "amount";
export type SortDirection = "asc" | "desc";

export interface Transaction {
  id: number;
  external_id: string;
  occurred_at: string;
  merchant: string;
  category: string;
  amount: string;
  currency: string;
  status: TransactionStatus;
  method: PaymentMethod;
  coins_earned: number;
  /** Repairs the seed applied to this row, e.g. "timestamp:epoch_millis". */
  anomalies: string[];
}

export interface Page<T> {
  items: T[];
  total: number;
  page: number;
  page_size: number;
  total_pages: number;
}

export interface CategorySlice {
  category: string;
  total: string;
  count: number;
}

export interface MonthPoint {
  month: string;
  total: string;
  count: number;
}

export interface Analytics {
  by_category: CategorySlice[];
  by_month: MonthPoint[];
}

export interface Summary {
  total_spend: string;
  transaction_count: number;
  success_count: number;
  failed_count: number;
  pending_count: number;
  average_spend: string;
  refund_total: string;
  excluded_outliers: number;
}

export interface FilterOptions {
  categories: string[];
  methods: PaymentMethod[];
  statuses: TransactionStatus[];
  min_amount: string;
  max_amount: string;
  min_date: string | null;
  max_date: string | null;
}

export interface Balance {
  earned: number;
  spent: number;
  balance: number;
}

export interface Reward {
  id: number;
  slug: string;
  title: string;
  description: string;
  coin_cost: number;
  value_inr: string | null;
  icon: string;
  affordable: boolean;
}

export interface Redemption {
  id: number;
  reward_id: number;
  reward_title: string;
  coins_spent: number;
  created_at: string;
}

export interface RedeemResponse {
  redemption: Redemption;
  balance: Balance;
}

export type ApiErrorCode =
  | "reward_not_found"
  | "reward_inactive"
  | "insufficient_coins"
  | "validation_error"
  | "internal_error"
  | "network_error";

/** The filter state that drives the table, both charts and the summary. */
export interface Filters {
  search: string;
  categories: string[];
  statuses: TransactionStatus[];
  methods: PaymentMethod[];
  dateFrom: string | null;
  dateTo: string | null;
  amountMin: string | null;
  amountMax: string | null;
}

export const EMPTY_FILTERS: Filters = {
  search: "",
  categories: [],
  statuses: [],
  methods: [],
  dateFrom: null,
  dateTo: null,
  amountMin: null,
  amountMax: null,
};
