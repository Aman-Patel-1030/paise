"use client";

/**
 * The dashboard: stat tiles, two charts, and the transaction table.
 *
 * Everything on this page reads from one filter object held in the URL, and
 * every query is keyed by it. That is what makes cross-filtering two-way for
 * free: the charts are drawn from the filtered analytics endpoint, so table
 * filters reshape them; and clicking a chart writes to the same filter object,
 * so the charts reshape the table. There is no separate "chart filter" state
 * that could drift out of step.
 */

import { useMemo, useState } from "react";

import { CategoryChart } from "@/components/analytics/CategoryChart";
import { StatTiles } from "@/components/analytics/StatTiles";
import { TrendChart } from "@/components/analytics/TrendChart";
import { FilterBar } from "@/components/transactions/FilterBar";
import { Pagination } from "@/components/transactions/Pagination";
import { TransactionDetail } from "@/components/transactions/TransactionDetail";
import { TransactionTable } from "@/components/transactions/TransactionTable";
import { PageHead } from "@/components/layout/AppShell";
import { Card, CardHeader } from "@/components/ui/Card";
import { Skeleton } from "@/components/ui/States";
import {
  useAnalytics,
  useBalance,
  useFilterOptions,
  useSummary,
  useTransactions,
} from "@/lib/hooks/useDashboardData";
import { useTableState } from "@/lib/hooks/useFilters";
import type { Transaction } from "@/lib/types";
import styles from "./Dashboard.module.css";

/** Last calendar day of a YYYY-MM month, for the month-click date range. */
function endOfMonth(month: string): string {
  const [year, m] = month.split("-").map(Number);
  return new Date(Date.UTC(year, m, 0)).toISOString().slice(0, 10);
}

export function Dashboard() {
  const {
    filters,
    page,
    pageSize,
    sort,
    direction,
    setFilters,
    setPage,
    setPageSize,
    toggleSort,
    resetFilters,
    toggleCategory,
    activeFilterCount,
  } = useTableState();

  const [selected, setSelected] = useState<Transaction | null>(null);

  const transactions = useTransactions(filters, page, pageSize, sort, direction);
  const analytics = useAnalytics(filters);
  const summary = useSummary(filters);
  const filterOptions = useFilterOptions();
  const balance = useBalance();

  /**
   * A month is "selected" only when the date range is exactly that month, so
   * the chart highlights a month the user picked from it and not an arbitrary
   * overlapping range typed into the date filter.
   */
  const selectedMonth = useMemo(() => {
    if (!filters.dateFrom || !filters.dateTo) return null;
    const month = filters.dateFrom.slice(0, 7);
    return filters.dateFrom === `${month}-01` && filters.dateTo === endOfMonth(month)
      ? month
      : null;
  }, [filters.dateFrom, filters.dateTo]);

  function handleMonthClick(month: string) {
    // Clicking the already-selected month clears it, matching the donut.
    if (selectedMonth === month) {
      setFilters({ dateFrom: null, dateTo: null });
      return;
    }
    setFilters({ dateFrom: `${month}-01`, dateTo: endOfMonth(month) });
  }

  const totalPages = transactions.data?.total_pages ?? 1;
  const totalItems = transactions.data?.total ?? 0;

  return (
    <>
      <PageHead
        title="Your spending"
        subtitle="Every card payment, what it cost, and the coins it earned."
      />

      <StatTiles
        summary={summary.data}
        balance={balance.data}
        isLoading={summary.isLoading}
        filtered={activeFilterCount > 0}
      />

      <div className={styles.chartGrid}>
        <Card>
          <CardHeader
            title="Spend by category"
            subtitle="Click a slice to filter the table"
            flush
          />
          {analytics.isLoading ? (
            <div className={styles.chartSkeleton}>
              <Skeleton height={200} radius="var(--radius-lg)" />
            </div>
          ) : (
            <CategoryChart
              data={analytics.data?.by_category ?? []}
              selected={filters.categories}
              onSelect={toggleCategory}
            />
          )}
        </Card>

        <Card>
          <CardHeader
            title="Monthly trend"
            subtitle="Click a month to filter the table"
            flush
          />
          {analytics.isLoading ? (
            <div className={styles.chartSkeleton}>
              <Skeleton height={200} radius="var(--radius-lg)" />
            </div>
          ) : (
            <TrendChart
              data={analytics.data?.by_month ?? []}
              selectedMonth={selectedMonth}
              onSelectMonth={handleMonthClick}
            />
          )}
        </Card>
      </div>

      <Card>
        <FilterBar
          filters={filters}
          options={filterOptions.data}
          onChange={setFilters}
          onReset={resetFilters}
          activeCount={activeFilterCount}
        />

        <TransactionTable
          transactions={transactions.data?.items ?? []}
          sort={sort}
          direction={direction}
          onSort={toggleSort}
          onSelect={setSelected}
          isLoading={transactions.isLoading}
          isRefetching={transactions.isFetching}
          error={transactions.error as Error | null}
          onRetry={() => transactions.refetch()}
          onClearFilters={resetFilters}
          hasFilters={activeFilterCount > 0}
          pageSize={pageSize}
        />

        {totalItems > 0 ? (
          <Pagination
            page={page}
            pageSize={pageSize}
            totalPages={totalPages}
            totalItems={totalItems}
            onPageChange={setPage}
            onPageSizeChange={setPageSize}
            disabled={transactions.isFetching}
          />
        ) : null}
      </Card>

      <TransactionDetail transaction={selected} onClose={() => setSelected(null)} />
    </>
  );
}
