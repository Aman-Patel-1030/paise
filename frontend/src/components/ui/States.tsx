import type { ReactNode } from "react";

import { Button } from "./Button";
import styles from "./States.module.css";

export function Skeleton({
  width = "100%",
  height = 14,
  radius,
}: {
  width?: string | number;
  height?: string | number;
  radius?: string;
}) {
  return (
    <span
      className={styles.skeleton}
      style={{ width, height, borderRadius: radius, display: "block" }}
      aria-hidden="true"
    />
  );
}

interface StateProps {
  title: string;
  message?: ReactNode;
  action?: { label: string; onClick: () => void };
  icon?: ReactNode;
}

export function EmptyState({ title, message, action, icon }: StateProps) {
  return (
    <div className={styles.state}>
      <span className={styles.icon} aria-hidden="true">
        {icon ?? (
          <svg width="20" height="20" viewBox="0 0 20 20" fill="none">
            <circle cx="9" cy="9" r="6.25" stroke="currentColor" strokeWidth="1.5" />
            <path d="m13.5 13.5 3.5 3.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
          </svg>
        )}
      </span>
      <p className={styles.title}>{title}</p>
      {message ? <p className={styles.message}>{message}</p> : null}
      {action ? (
        <div className={styles.actions}>
          <Button variant="secondary" size="sm" onClick={action.onClick}>
            {action.label}
          </Button>
        </div>
      ) : null}
    </div>
  );
}

/**
 * `role="alert"` so the failure is announced rather than silently appearing,
 * and the retry is always offered: an error the user cannot act on is a
 * dead end.
 */
export function ErrorState({ title, message, action }: StateProps) {
  return (
    <div className={styles.state} role="alert">
      <span className={[styles.icon, styles.iconDanger].join(" ")} aria-hidden="true">
        <svg width="20" height="20" viewBox="0 0 20 20" fill="none">
          <path
            d="M10 6.5v4M10 13.5h.01"
            stroke="currentColor"
            strokeWidth="1.6"
            strokeLinecap="round"
          />
          <circle cx="10" cy="10" r="7.25" stroke="currentColor" strokeWidth="1.5" />
        </svg>
      </span>
      <p className={styles.title}>{title}</p>
      {message ? <p className={styles.message}>{message}</p> : null}
      {action ? (
        <div className={styles.actions}>
          <Button variant="secondary" size="sm" onClick={action.onClick}>
            {action.label}
          </Button>
        </div>
      ) : null}
    </div>
  );
}
