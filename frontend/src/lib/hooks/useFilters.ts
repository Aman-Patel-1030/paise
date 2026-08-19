"use client";

/**
 * Filter, sort and pagination state, stored in the URL.
 *
 * The URL is the single source of truth rather than a store, and that is a
 * deliberate product call: a filtered dashboard view is something people share
 * and bookmark, back/forward should undo a filter, and a refresh should not
 * silently reset the view. It also means no state can drift out of sync with
 * what the charts and table are showing -- there is only one copy of it.
 */

import { useCallback, useMemo } from "react";
import { useRouter, useSearchParams } from "next/navigation";

import type {
  Filters,
  PaymentMethod,
  SortDirection,
  SortField,
  TransactionStatus,
} from "@/lib/types";

export const PAGE_SIZE_OPTIONS = [25, 50, 100] as const;
const DEFAULT_PAGE_SIZE = 50;

export interface TableState {
  filters: Filters;
  page: number;
  pageSize: number;
  sort: SortField;
  direction: SortDirection;
}

function parseState(params: URLSearchParams): TableState {
  const pageSize = Number(params.get("size"));
  return {
    filters: {
      search: params.get("q") ?? "",
      categories: params.getAll("category"),
      statuses: params.getAll("status") as TransactionStatus[],
      methods: params.getAll("method") as PaymentMethod[],
      dateFrom: params.get("from"),
      dateTo: params.get("to"),
      amountMin: params.get("min"),
      amountMax: params.get("max"),
    },
    page: Math.max(1, Number(params.get("page")) || 1),
    pageSize: PAGE_SIZE_OPTIONS.includes(pageSize as 25 | 50 | 100)
      ? pageSize
      : DEFAULT_PAGE_SIZE,
    sort: params.get("sort") === "amount" ? "amount" : "date",
    direction: params.get("dir") === "asc" ? "asc" : "desc",
  };
}

function serialise(state: TableState): string {
  const params = new URLSearchParams();
  const { filters } = state;

  if (filters.search.trim()) params.set("q", filters.search.trim());
  filters.categories.forEach((c) => params.append("category", c));
  filters.statuses.forEach((s) => params.append("status", s));
  filters.methods.forEach((m) => params.append("method", m));
  if (filters.dateFrom) params.set("from", filters.dateFrom);
  if (filters.dateTo) params.set("to", filters.dateTo);
  if (filters.amountMin) params.set("min", filters.amountMin);
  if (filters.amountMax) params.set("max", filters.amountMax);

  // Defaults are left out of the URL so a clean view has a clean address.
  if (state.page > 1) params.set("page", String(state.page));
  if (state.pageSize !== DEFAULT_PAGE_SIZE) params.set("size", String(state.pageSize));
  if (state.sort !== "date") params.set("sort", state.sort);
  if (state.direction !== "desc") params.set("dir", state.direction);

  return params.toString();
}

export function useTableState() {
  const router = useRouter();
  const searchParams = useSearchParams();

  const state = useMemo(
    () => parseState(new URLSearchParams(searchParams.toString())),
    [searchParams],
  );

  const commit = useCallback(
    (next: TableState) => {
      const query = serialise(next);
      // replace, not push: typing in the search box would otherwise stack one
      // history entry per keystroke and make Back unusable.
      router.replace(query ? `?${query}` : "?", { scroll: false });
    },
    [router],
  );

  /**
   * Any change to a filter resets to page 1. Staying on page 40 of a result
   * set that just shrank to 3 pages shows an empty table, which reads as a
   * bug even though the filter worked.
   */
  const setFilters = useCallback(
    (update: Partial<Filters> | ((current: Filters) => Partial<Filters>)) => {
      const patch = typeof update === "function" ? update(state.filters) : update;
      commit({ ...state, filters: { ...state.filters, ...patch }, page: 1 });
    },
    [commit, state],
  );

  const setPage = useCallback(
    (page: number) => commit({ ...state, page }),
    [commit, state],
  );

  const setPageSize = useCallback(
    (pageSize: number) => commit({ ...state, pageSize, page: 1 }),
    [commit, state],
  );

  /** Clicking the active sort column flips direction; a new column starts desc. */
  const toggleSort = useCallback(
    (field: SortField) => {
      const direction: SortDirection =
        state.sort === field && state.direction === "desc" ? "asc" : "desc";
      commit({ ...state, sort: field, direction, page: 1 });
    },
    [commit, state],
  );

  const resetFilters = useCallback(() => {
    commit({ ...state, filters: parseState(new URLSearchParams()).filters, page: 1 });
  }, [commit, state]);

  /**
   * Chart-to-table filtering. Clicking the already-selected slice clears it,
   * so a click is a toggle and the user is never stuck inside a filter they
   * cannot see how to leave.
   */
  const toggleCategory = useCallback(
    (category: string) => {
      const isOnlySelection =
        state.filters.categories.length === 1 && state.filters.categories[0] === category;
      setFilters({ categories: isOnlySelection ? [] : [category] });
    },
    [setFilters, state.filters.categories],
  );

  const activeFilterCount = useMemo(() => {
    const { filters } = state;
    return (
      (filters.search.trim() ? 1 : 0) +
      filters.categories.length +
      filters.statuses.length +
      filters.methods.length +
      (filters.dateFrom || filters.dateTo ? 1 : 0) +
      (filters.amountMin || filters.amountMax ? 1 : 0)
    );
  }, [state]);

  return {
    ...state,
    setFilters,
    setPage,
    setPageSize,
    toggleSort,
    resetFilters,
    toggleCategory,
    activeFilterCount,
  };
}
