"use client";

import { Card } from "@/components/ui/Card";
import { Skeleton } from "@/components/ui/States";
import { formatCompactINR, formatCurrency, formatNumber } from "@/lib/format";
import type { Balance, Summary } from "@/lib/types";
import styles from "./StatTiles.module.css";

interface StatTilesProps {
  summary: Summary | undefined;
  balance: Balance | undefined;
  isLoading: boolean;
  filtered: boolean;
}

function Tile({
  label,
  children,
  icon,
}: {
  label: string;
  children: React.ReactNode;
  icon?: React.ReactNode;
}) {
  return (
    <Card>
      <div className={styles.tile}>
        <p className={styles.label}>
          {icon}
          {label}
        </p>
        {children}
      </div>
    </Card>
  );
}

export function StatTiles({ summary, balance, isLoading, filtered }: StatTilesProps) {
  if (isLoading || !summary) {
    return (
      <div className={styles.grid}>
        {Array.from({ length: 4 }, (_, index) => (
          <Card key={index}>
            <div className={styles.tile}>
              <Skeleton width="55%" height={11} />
              <Skeleton width="75%" height={26} />
              <Skeleton width="45%" height={11} />
            </div>
          </Card>
        ))}
      </div>
    );
  }

  return (
    <div className={styles.grid}>
      <Tile label={filtered ? "Filtered spend" : "Total spend"}>
        <p className={styles.value}>{formatCompactINR(summary.total_spend)}</p>
        <p className={styles.meta}>
          {formatCurrency(summary.total_spend)}
          {/* Say the quiet part out loud: the headline excludes rows we judged
              to be data errors, and the table still shows them. */}
          {summary.excluded_outliers > 0 ? (
            <>
              {" · "}
              <span className={styles.metaWarn}>
                {summary.excluded_outliers} outlier
                {summary.excluded_outliers === 1 ? "" : "s"} excluded
              </span>
            </>
          ) : null}
        </p>
      </Tile>

      <Tile label="Transactions">
        <p className={styles.value}>{formatNumber(summary.transaction_count)}</p>
        <p className={styles.breakdown}>
          <span className={styles.dotRow}>
            <span className={[styles.dot, styles.dotSuccess].join(" ")} />
            {formatNumber(summary.success_count)}
          </span>
          <span className={styles.dotRow}>
            <span className={[styles.dot, styles.dotFailed].join(" ")} />
            {formatNumber(summary.failed_count)}
          </span>
          <span className={styles.dotRow}>
            <span className={[styles.dot, styles.dotPending].join(" ")} />
            {formatNumber(summary.pending_count)}
          </span>
        </p>
      </Tile>

      <Tile label="Average payment">
        <p className={styles.value}>{formatCompactINR(summary.average_spend)}</p>
        <p className={styles.meta}>
          {Number(summary.refund_total) > 0
            ? `${formatCompactINR(summary.refund_total)} refunded`
            : "Successful payments only"}
        </p>
      </Tile>

      <Tile
        label="Coin balance"
        icon={
          <svg width="12" height="12" viewBox="0 0 16 16" aria-hidden="true">
            <circle cx="8" cy="8" r="6.5" fill="currentColor" opacity="0.3" />
            <circle cx="8" cy="8" r="3.2" fill="currentColor" />
          </svg>
        }
      >
        <p className={[styles.value, styles.coinValue].join(" ")}>
          {balance ? formatNumber(balance.balance) : <Skeleton width="70%" height={26} />}
        </p>
        <p className={styles.meta}>
          {balance
            ? `${formatNumber(balance.earned)} earned · ${formatNumber(balance.spent)} spent`
            : " "}
        </p>
      </Tile>
    </div>
  );
}
