/**
 * The single place the app talks to the backend.
 *
 * Two jobs: build the query string that every filtered endpoint shares, and
 * turn any failure into an ApiError carrying the backend's `code`. Callers
 * branch on that code, never on a status number or an error message.
 */

import type {
  Analytics,
  ApiErrorCode,
  Balance,
  FilterOptions,
  Filters,
  Page,
  RedeemResponse,
  Redemption,
  Reward,
  SortDirection,
  SortField,
  Summary,
  Transaction,
} from "./types";

const BASE_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000";

export class ApiError extends Error {
  readonly code: ApiErrorCode;
  readonly status: number;
  readonly detail: Record<string, unknown> | null;

  constructor(
    code: ApiErrorCode,
    message: string,
    status: number,
    detail: Record<string, unknown> | null = null,
  ) {
    super(message);
    this.name = "ApiError";
    this.code = code;
    this.status = status;
    this.detail = detail;
  }
}

/**
 * Filters -> query string.
 *
 * Multi-selects repeat the key (`?category=Fuel&category=Travel`) rather than
 * inventing a delimiter, because FastAPI parses repeated keys into a list and
 * a comma-joined value would break the moment a category contains a comma.
 * Empty values are omitted so the URL stays readable and cache keys stay stable.
 */
export function buildQuery(
  filters: Filters,
  extra: Record<string, string | number | undefined> = {},
): string {
  const params = new URLSearchParams();

  if (filters.search.trim()) params.set("search", filters.search.trim());
  filters.categories.forEach((c) => params.append("category", c));
  filters.statuses.forEach((s) => params.append("status", s));
  filters.methods.forEach((m) => params.append("method", m));
  if (filters.dateFrom) params.set("date_from", filters.dateFrom);
  if (filters.dateTo) params.set("date_to", filters.dateTo);
  if (filters.amountMin) params.set("amount_min", filters.amountMin);
  if (filters.amountMax) params.set("amount_max", filters.amountMax);

  for (const [key, value] of Object.entries(extra)) {
    if (value !== undefined && value !== "") params.set(key, String(value));
  }

  return params.toString();
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  let response: Response;

  try {
    response = await fetch(`${BASE_URL}${path}`, {
      ...init,
      headers: { "Content-Type": "application/json", ...(init?.headers ?? {}) },
    });
  } catch (cause) {
    // A dead backend must not look like a validation problem: the UI shows a
    // retryable "can't reach the server" state for this code specifically.
    throw new ApiError(
      "network_error",
      "Could not reach the server. Check your connection and try again.",
      0,
      { cause: String(cause) },
    );
  }

  if (!response.ok) {
    let code: ApiErrorCode = "internal_error";
    let message = `Request failed (${response.status})`;
    let detail: Record<string, unknown> | null = null;

    try {
      const body = await response.json();
      if (typeof body?.code === "string") code = body.code as ApiErrorCode;
      if (typeof body?.message === "string") message = body.message;
      else if (typeof body?.detail === "string") message = body.detail;
      if (body?.detail && typeof body.detail === "object") detail = body.detail;
    } catch {
      // Non-JSON error body (a proxy timeout page, say). Keep the defaults.
    }

    throw new ApiError(code, message, response.status, detail);
  }

  return (await response.json()) as T;
}

export const api = {
  transactions: (
    filters: Filters,
    page: number,
    pageSize: number,
    sort: SortField,
    direction: SortDirection,
  ) =>
    request<Page<Transaction>>(
      `/api/transactions?${buildQuery(filters, {
        page,
        page_size: pageSize,
        sort,
        direction,
      })}`,
    ),

  transaction: (id: number) => request<Transaction>(`/api/transactions/${id}`),

  analytics: (filters: Filters) =>
    request<Analytics>(`/api/transactions/analytics?${buildQuery(filters)}`),

  summary: (filters: Filters) =>
    request<Summary>(`/api/transactions/summary?${buildQuery(filters)}`),

  filterOptions: () => request<FilterOptions>("/api/transactions/filters"),

  balance: () => request<Balance>("/api/balance"),

  rewards: () => request<Reward[]>("/api/rewards"),

  redemptions: () => request<Redemption[]>("/api/redemptions"),

  redeem: (rewardId: number) =>
    request<RedeemResponse>("/api/redeem", {
      method: "POST",
      body: JSON.stringify({ reward_id: rewardId }),
    }),
};
