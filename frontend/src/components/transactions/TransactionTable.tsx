"use client";

/**
 * The transactions table. Built from semantic table markup, no table library.
 *
 * Accessibility decisions worth naming:
 *   - real <table>/<thead>/<th scope="col">, so screen readers announce the
 *     column a cell belongs to;
 *   - `aria-sort` on the sorted header, so the sort state is exposed rather
 *     than only drawn;
 *   - rows are keyboard reachable (tabIndex 0, Enter/Space to open), because a
 *     click-only row is invisible to anyone not using a mouse;
 *   - a live region announces result counts as filters change.
 */

import { memo } from "react";

import { StatusBadge } from "@/components/ui/Badge";
import { EmptyState, ErrorState, Skeleton } from "@/components/ui/States";
import { formatCurrency, formatDate, formatDateTime } from "@/lib/format";
import type { SortDirection, SortField, Transaction } from "@/lib/types";
import styles from "./TransactionTable.module.css";

interface TransactionTableProps {
  transactions: Transaction[];
  sort: SortField;
  direction: SortDirection;
  onSort: (field: SortField) => void;
  onSelect: (transaction: Transaction) => void;
  isLoading: boolean;
  isRefetching: boolean;
  error: Error | null;
  onRetry: () => void;
  onClearFilters: () => void;
  hasFilters: boolean;
  pageSize: number;
}

function SortIcon() {
  return (
    <svg
      className={styles.sortIcon}
      width="11"
      height="11"
      viewBox="0 0 12 12"
      fill="none"
      aria-hidden="true"
    >
      <path
        d="M6 2.5v7M3.25 6.75 6 9.5l2.75-2.75"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

interface SortableHeaderProps {
  label: string;
  field: SortField;
  activeSort: SortField;
  direction: SortDirection;
  onSort: (field: SortField) => void;
  align?: "left" | "right";
  className?: string;
}

function SortableHeader({
  label,
  field,
  activeSort,
  direction,
  onSort,
  align = "left",
  className,
}: SortableHeaderProps) {
  const isActive = activeSort === field;
  const isAscending = isActive && direction === "asc";

  return (
    <th
      scope="col"
      className={className}
      style={{ textAlign: align }}
      // aria-sort is how assistive tech reports which column is sorted and
      // which way; the arrow alone conveys nothing to a screen reader.
      aria-sort={isActive ? (isAscending ? "ascending" : "descending") : "none"}
    >
      <button
        type="button"
        onClick={() => onSort(field)}
        className={[
          styles.sortButton,
          isActive ? styles.sortActive : "",
          isAscending ? styles.sortAsc : "",
        ]
          .filter(Boolean)
          .join(" ")}
      >
        {label}
        <SortIcon />
      </button>
    </th>
  );
}

/**
 * memo'd: the parent re-renders on every keystroke in the search box, and a
 * row's props only change when the row itself changes.
 */
const TransactionRow = memo(function TransactionRow({
  transaction,
  onSelect,
}: {
  transaction: Transaction;
  onSelect: (transaction: Transaction) => void;
}) {
  const amount = Number(transaction.amount);
  const isRefund = amount < 0;
  const repaired = transaction.anomalies.length > 0;

  return (
    <tr
      className={styles.row}
      tabIndex={0}
      onClick={() => onSelect(transaction)}
      onKeyDown={(event) => {
        // Space would otherwise scroll the page instead of opening the row.
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          onSelect(transaction);
        }
      }}
      aria-label={`${transaction.merchant}, ${formatCurrency(transaction.amount)}, ${formatDate(
        transaction.occurred_at,
      )}. Open details.`}
    >
      <td className={styles.dateCell}>
        {formatDate(transaction.occurred_at)}
        <span className={styles.dateTime}>
          {formatDateTime(transaction.occurred_at).split(", ").slice(-1)[0]}
        </span>
      </td>

      <td>
        <div className={styles.merchantCell}>
          <span className={styles.avatar} aria-hidden="true">
            {transaction.merchant.charAt(0).toUpperCase()}
          </span>
          <span className={styles.merchantText}>
            <span className={styles.merchantName}>
              {transaction.merchant}
              {repaired ? (
                <span
                  className={styles.flag}
                  title={`${transaction.anomalies.length} field${
                    transaction.anomalies.length === 1 ? "" : "s"
                  } repaired on import`}
                >
                  !
                </span>
              ) : null}
            </span>
            <span className={styles.merchantMeta}>{transaction.external_id}</span>
            {/* Below 560px the status column is dropped and the badge moves
                here instead -- at that width a separate status column is too
                narrow to hold the label without colliding with the amount. */}
            <span className={styles.merchantStatus}>
              <StatusBadge status={transaction.status} />
            </span>
          </span>
        </div>
      </td>

      <td className={[styles.categoryCell, styles.cellCategory].join(" ")}>
        {transaction.category}
      </td>
      <td className={styles.cellMethod}>{transaction.method}</td>

      <td className={styles.cellStatus}>
        <StatusBadge status={transaction.status} />
      </td>

      <td className={[styles.amountCell, isRefund ? styles.refund : ""].filter(Boolean).join(" ")}>
        {isRefund ? "+" : ""}
        {formatCurrency(Math.abs(amount))}
      </td>

      <td className={[styles.coinsCell, styles.cellCoins].join(" ")}>
        {transaction.coins_earned > 0 ? (
          <span className={styles.coins}>
            <svg width="11" height="11" viewBox="0 0 12 12" aria-hidden="true">
              <circle cx="6" cy="6" r="5" fill="currentColor" opacity="0.25" />
              <circle cx="6" cy="6" r="2.5" fill="currentColor" />
            </svg>
            {transaction.coins_earned}
          </span>
        ) : (
          <span className={styles.coinsZero}>&mdash;</span>
        )}
      </td>
    </tr>
  );
});

function LoadingRows({ rows }: { rows: number }) {
  return (
    <>
      {Array.from({ length: rows }, (_, index) => (
        <tr key={index} className={styles.row} style={{ cursor: "default" }}>
          <td>
            <Skeleton width="70%" />
          </td>
          <td>
            <div className={styles.merchantCell}>
              <Skeleton width={30} height={30} radius="var(--radius-md)" />
              <Skeleton width="60%" />
            </div>
          </td>
          <td className={[styles.categoryCell, styles.cellCategory].join(" ")}>
            <Skeleton width="65%" />
          </td>
          <td className={styles.cellMethod}>
            <Skeleton width="70%" />
          </td>
          <td className={styles.cellStatus}>
            <Skeleton width={62} height={18} radius="var(--radius-full)" />
          </td>
          <td className={styles.amountCell}>
            <Skeleton width="70%" />
          </td>
          <td className={[styles.coinsCell, styles.cellCoins].join(" ")}>
            <Skeleton width="45%" />
          </td>
        </tr>
      ))}
    </>
  );
}

export function TransactionTable({
  transactions,
  sort,
  direction,
  onSort,
  onSelect,
  isLoading,
  isRefetching,
  error,
  onRetry,
  onClearFilters,
  hasFilters,
  pageSize,
}: TransactionTableProps) {
  if (error) {
    return (
      <ErrorState
        title="Could not load transactions"
        message={error.message}
        action={{ label: "Try again", onClick: onRetry }}
      />
    );
  }

  if (!isLoading && transactions.length === 0) {
    return hasFilters ? (
      <EmptyState
        title="No transactions match these filters"
        message="Try widening the date or amount range, or clearing a filter."
        action={{ label: "Clear all filters", onClick: onClearFilters }}
      />
    ) : (
      <EmptyState
        title="No transactions yet"
        message="Once payments start coming in, they will show up here."
      />
    );
  }

  return (
    <div className={styles.wrapper}>
      {/* A thin bar during refetch, so the table can stay populated and still
          signal that newer data is on its way. */}
      {isRefetching && !isLoading ? <div className={styles.progressBar} aria-hidden="true" /> : null}

      {/* Announced politely so filter results are reported to screen readers
          without interrupting whatever the user is typing. */}
      <p className="srOnly" role="status" aria-live="polite">
        {isLoading
          ? "Loading transactions"
          : `${transactions.length} transactions shown, sorted by ${sort}, ${
              direction === "asc" ? "ascending" : "descending"
            }`}
      </p>

      <table className={styles.table}>
        <caption className="srOnly">
          Transactions, sortable by date and amount. Select a row to view full details.
        </caption>

        <colgroup>
          <col className={styles.colDate} />
          <col className={styles.colMerchant} />
          <col className={styles.colCategory} />
          <col className={styles.colMethod} />
          <col className={styles.colStatus} />
          <col className={styles.colAmount} />
          <col className={styles.colCoins} />
        </colgroup>

        <thead className={styles.thead}>
          <tr>
            <SortableHeader
              label="Date"
              field="date"
              activeSort={sort}
              direction={direction}
              onSort={onSort}
            />
            <th scope="col">Merchant</th>
            <th scope="col" className={styles.cellCategory}>
              Category
            </th>
            <th scope="col" className={styles.cellMethod}>
              Method
            </th>
            <th scope="col" className={styles.cellStatus}>
              Status
            </th>
            <SortableHeader
              label="Amount"
              field="amount"
              activeSort={sort}
              direction={direction}
              onSort={onSort}
              align="right"
            />
            <th scope="col" style={{ textAlign: "right" }} className={styles.cellCoins}>
              Coins
            </th>
          </tr>
        </thead>

        <tbody className={isRefetching && !isLoading ? styles.refetching : undefined}>
          {isLoading ? (
            <LoadingRows rows={Math.min(pageSize, 12)} />
          ) : (
            transactions.map((transaction) => (
              <TransactionRow
                key={transaction.id}
                transaction={transaction}
                onSelect={onSelect}
              />
            ))
          )}
        </tbody>
      </table>
    </div>
  );
}
