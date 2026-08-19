"use client";

/**
 * Server-state hooks.
 *
 * React Query owns caching, in-flight dedupe and retries. The important detail
 * is `placeholderData: keepPreviousData` on the paged and filtered queries:
 * without it, every page change or keystroke unmounts the table and flashes a
 * skeleton. With it, the previous rows stay on screen, dimmed, until the new
 * ones land -- which is what makes 10k rows feel smooth.
 */

import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";

import { ApiError, api } from "@/lib/api";
import type { Balance, Filters, RedeemResponse, SortDirection, SortField } from "@/lib/types";

/** Query keys in one place so an invalidation cannot miss a cache entry. */
export const queryKeys = {
  transactions: (
    filters: Filters,
    page: number,
    pageSize: number,
    sort: SortField,
    direction: SortDirection,
  ) => ["transactions", filters, page, pageSize, sort, direction] as const,
  analytics: (filters: Filters) => ["analytics", filters] as const,
  summary: (filters: Filters) => ["summary", filters] as const,
  filterOptions: ["filter-options"] as const,
  balance: ["balance"] as const,
  rewards: ["rewards"] as const,
  redemptions: ["redemptions"] as const,
};

export function useTransactions(
  filters: Filters,
  page: number,
  pageSize: number,
  sort: SortField,
  direction: SortDirection,
) {
  return useQuery({
    queryKey: queryKeys.transactions(filters, page, pageSize, sort, direction),
    queryFn: () => api.transactions(filters, page, pageSize, sort, direction),
    placeholderData: keepPreviousData,
  });
}

export function useAnalytics(filters: Filters) {
  return useQuery({
    queryKey: queryKeys.analytics(filters),
    queryFn: () => api.analytics(filters),
    placeholderData: keepPreviousData,
  });
}

export function useSummary(filters: Filters) {
  return useQuery({
    queryKey: queryKeys.summary(filters),
    queryFn: () => api.summary(filters),
    placeholderData: keepPreviousData,
  });
}

export function useFilterOptions() {
  return useQuery({
    queryKey: queryKeys.filterOptions,
    queryFn: api.filterOptions,
    // Bounds come from the dataset and do not move while the app is open.
    staleTime: Infinity,
  });
}

export function useBalance() {
  return useQuery({ queryKey: queryKeys.balance, queryFn: api.balance });
}

export function useRewards() {
  return useQuery({ queryKey: queryKeys.rewards, queryFn: api.rewards });
}

export function useRedemptions() {
  return useQuery({ queryKey: queryKeys.redemptions, queryFn: api.redemptions });
}

/**
 * Redeem, with an optimistic balance update and a real rollback.
 *
 * The balance is deducted the moment the user confirms, so the UI responds
 * immediately. If the call fails for any reason -- not enough coins, reward
 * withdrawn, backend unreachable -- `onError` restores the exact snapshot
 * taken before the mutation, so a failed redeem can never leave the balance
 * showing a number the server does not agree with.
 *
 * On success we take the balance straight from the response rather than
 * trusting our own arithmetic, then refetch in the background to pick up
 * anything else that changed.
 */
export function useRedeem() {
  const queryClient = useQueryClient();

  return useMutation<
    RedeemResponse,
    ApiError,
    { rewardId: number; coinCost: number },
    { previousBalance: Balance | undefined }
  >({
    mutationFn: ({ rewardId }) => api.redeem(rewardId),

    onMutate: async ({ coinCost }) => {
      // Cancel in-flight balance reads first: one landing mid-mutation would
      // overwrite the optimistic value with a stale server number.
      await queryClient.cancelQueries({ queryKey: queryKeys.balance });

      const previousBalance = queryClient.getQueryData<Balance>(queryKeys.balance);

      if (previousBalance) {
        queryClient.setQueryData<Balance>(queryKeys.balance, {
          ...previousBalance,
          spent: previousBalance.spent + coinCost,
          balance: previousBalance.balance - coinCost,
        });
      }

      return { previousBalance };
    },

    onError: (_error, _variables, context) => {
      if (context?.previousBalance) {
        queryClient.setQueryData(queryKeys.balance, context.previousBalance);
      }
      // Affordability badges were computed against the optimistic balance.
      queryClient.invalidateQueries({ queryKey: queryKeys.rewards });
    },

    onSuccess: (data) => {
      queryClient.setQueryData(queryKeys.balance, data.balance);
    },

    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.balance });
      queryClient.invalidateQueries({ queryKey: queryKeys.rewards });
      queryClient.invalidateQueries({ queryKey: queryKeys.redemptions });
    },
  });
}
