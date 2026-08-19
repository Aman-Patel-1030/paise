import type { HTMLAttributes, ReactNode } from "react";

import styles from "./Card.module.css";

interface CardProps extends HTMLAttributes<HTMLDivElement> {
  children: ReactNode;
  /** Adds uniform padding. Leave off when the card wraps a table or a chart. */
  padded?: boolean;
}

export function Card({ children, padded = false, className, ...rest }: CardProps) {
  return (
    <div
      className={[styles.card, padded ? styles.padded : "", className ?? ""]
        .filter(Boolean)
        .join(" ")}
      {...rest}
    >
      {children}
    </div>
  );
}

interface CardHeaderProps {
  title: ReactNode;
  subtitle?: ReactNode;
  actions?: ReactNode;
  /** Use when content below is edge-to-edge, e.g. a table. */
  flush?: boolean;
  /** Heading level, so a page keeps one h1 and a sane outline below it. */
  as?: "h2" | "h3";
}

export function CardHeader({
  title,
  subtitle,
  actions,
  flush = false,
  as: Heading = "h2",
}: CardHeaderProps) {
  return (
    <div className={[styles.header, flush ? styles.headerFlush : ""].filter(Boolean).join(" ")}>
      <div className={styles.titleGroup}>
        <Heading className={styles.title}>{title}</Heading>
        {subtitle ? <p className={styles.subtitle}>{subtitle}</p> : null}
      </div>
      {actions ? <div className={styles.actions}>{actions}</div> : null}
    </div>
  );
}

export function CardBody({
  children,
  flush = false,
}: {
  children: ReactNode;
  flush?: boolean;
}) {
  return <div className={flush ? styles.bodyFlush : styles.body}>{children}</div>;
}
