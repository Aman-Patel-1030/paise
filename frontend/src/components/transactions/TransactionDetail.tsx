"use client";

import { Badge, StatusBadge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { describeAnomaly, formatCurrencyPrecise, formatDateTime } from "@/lib/format";
import type { Transaction } from "@/lib/types";
import styles from "./TransactionDetail.module.css";

interface TransactionDetailProps {
  transaction: Transaction | null;
  onClose: () => void;
}

export function TransactionDetail({ transaction, onClose }: TransactionDetailProps) {
  // Kept mounted with `open` driving visibility so the Modal's own close
  // animation and focus restoration can run before the content disappears.
  const amount = transaction ? Number(transaction.amount) : 0;
  const isRefund = amount < 0;

  return (
    <Modal
      open={transaction !== null}
      onClose={onClose}
      title="Transaction details"
      description={transaction?.external_id}
      footer={
        <Button variant="secondary" onClick={onClose}>
          Close
        </Button>
      }
    >
      {transaction ? (
        <>
          <div className={styles.hero}>
            <span className={styles.avatar} aria-hidden="true">
              {transaction.merchant.charAt(0).toUpperCase()}
            </span>

            <div className={styles.heroText}>
              <p className={styles.merchant}>{transaction.merchant}</p>
              <p className={styles.date}>{formatDateTime(transaction.occurred_at)}</p>
            </div>

            <div className={styles.amountBlock}>
              <p
                className={[styles.amount, isRefund ? styles.refund : ""]
                  .filter(Boolean)
                  .join(" ")}
              >
                {isRefund ? "+" : ""}
                {formatCurrencyPrecise(Math.abs(amount))}
              </p>
              {isRefund ? <p className={styles.refundNote}>Refund</p> : null}
            </div>
          </div>

          <dl className={styles.details}>
            <dt className={styles.label}>Status</dt>
            <dd className={styles.value}>
              <StatusBadge status={transaction.status} />
            </dd>

            <dt className={styles.label}>Category</dt>
            <dd className={styles.value}>
              <Badge tone="accent" plain>
                {transaction.category}
              </Badge>
            </dd>

            <dt className={styles.label}>Paid with</dt>
            <dd className={styles.value}>{transaction.method}</dd>

            <dt className={styles.label}>Currency</dt>
            <dd className={styles.value}>{transaction.currency}</dd>

            <dt className={styles.label}>Reference</dt>
            <dd className={[styles.value, styles.mono].join(" ")}>{transaction.external_id}</dd>

            <dt className={styles.label}>Recorded</dt>
            <dd className={[styles.value, styles.mono].join(" ")}>
              {transaction.occurred_at}
            </dd>
          </dl>

          <div
            className={[styles.coinRow, transaction.coins_earned === 0 ? styles.noCoins : ""]
              .filter(Boolean)
              .join(" ")}
          >
            <svg width="15" height="15" viewBox="0 0 16 16" aria-hidden="true">
              <circle cx="8" cy="8" r="6.5" fill="currentColor" opacity="0.25" />
              <circle cx="8" cy="8" r="3.2" fill="currentColor" />
            </svg>
            {transaction.coins_earned > 0 ? (
              <span>
                Earned <span className={styles.coinValue}>{transaction.coins_earned} coins</span>{" "}
                on this payment
              </span>
            ) : (
              <span>
                {transaction.status !== "SUCCESS"
                  ? "No coins: only successful payments earn."
                  : isRefund
                    ? "No coins: refunds do not earn."
                    : "No coins on this payment."}
              </span>
            )}
          </div>

          {transaction.anomalies.length > 0 ? (
            <div className={styles.repairs}>
              <p className={styles.repairsTitle}>
                <svg width="12" height="12" viewBox="0 0 12 12" fill="none" aria-hidden="true">
                  <path d="M6 3.5v3M6 8.5h.01" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
                  <circle cx="6" cy="6" r="4.75" stroke="currentColor" strokeWidth="1.2" />
                </svg>
                Repaired on import
              </p>
              <ul className={styles.repairsList}>
                {transaction.anomalies.map((flag) => (
                  <li key={flag}>{describeAnomaly(flag)}</li>
                ))}
              </ul>
            </div>
          ) : null}
        </>
      ) : null}
    </Modal>
  );
}
