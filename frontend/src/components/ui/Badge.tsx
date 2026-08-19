import type { ReactNode } from "react";

import type { TransactionStatus } from "@/lib/types";
import styles from "./Badge.module.css";

type Tone = "neutral" | "success" | "danger" | "warning" | "info" | "accent";

interface BadgeProps {
  children: ReactNode;
  tone?: Tone;
  /** Shows a coloured dot, so status is not carried by colour alone. */
  dot?: boolean;
  /** Sentence case instead of the uppercase tracking treatment. */
  plain?: boolean;
}

export function Badge({ children, tone = "neutral", dot = false, plain = false }: BadgeProps) {
  return (
    <span
      className={[styles.badge, styles[tone], plain ? styles.plain : ""]
        .filter(Boolean)
        .join(" ")}
    >
      {dot ? <span className={styles.dot} aria-hidden="true" /> : null}
      {children}
    </span>
  );
}

const STATUS_TONE: Record<TransactionStatus, Tone> = {
  SUCCESS: "success",
  FAILED: "danger",
  PENDING: "warning",
};

const STATUS_LABEL: Record<TransactionStatus, string> = {
  SUCCESS: "Success",
  FAILED: "Failed",
  PENDING: "Pending",
};

export function StatusBadge({ status }: { status: TransactionStatus }) {
  return (
    <Badge tone={STATUS_TONE[status]} dot>
      {STATUS_LABEL[status]}
    </Badge>
  );
}
