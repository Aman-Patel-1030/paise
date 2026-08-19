"use client";

import { useMemo } from "react";

import { formatNumber } from "@/lib/format";
import { PAGE_SIZE_OPTIONS } from "@/lib/hooks/useFilters";
import styles from "./Pagination.module.css";

interface PaginationProps {
  page: number;
  pageSize: number;
  totalPages: number;
  totalItems: number;
  onPageChange: (page: number) => void;
  onPageSizeChange: (size: number) => void;
  disabled?: boolean;
}

/**
 * Page numbers with ellipses, always the same width.
 *
 * The window is fixed at 7 slots so the control does not resize as the user
 * moves between page 3 and page 300 -- a pager that grows and shrinks makes the
 * "next" button move out from under the cursor.
 */
function pageWindow(current: number, total: number): (number | "gap")[] {
  if (total <= 7) return Array.from({ length: total }, (_, index) => index + 1);

  if (current <= 4) return [1, 2, 3, 4, 5, "gap", total];
  if (current >= total - 3) {
    return [1, "gap", total - 4, total - 3, total - 2, total - 1, total];
  }
  return [1, "gap", current - 1, current, current + 1, "gap", total];
}

export function Pagination({
  page,
  pageSize,
  totalPages,
  totalItems,
  onPageChange,
  onPageSizeChange,
  disabled = false,
}: PaginationProps) {
  const pages = useMemo(() => pageWindow(page, totalPages), [page, totalPages]);

  const first = totalItems === 0 ? 0 : (page - 1) * pageSize + 1;
  const last = Math.min(page * pageSize, totalItems);

  return (
    <nav className={styles.bar} aria-label="Pagination">
      <p className={styles.status}>
        <span className={styles.strong}>
          {formatNumber(first)}&ndash;{formatNumber(last)}
        </span>{" "}
        of <span className={styles.strong}>{formatNumber(totalItems)}</span>
      </p>

      <div className={styles.controls}>
        <button
          type="button"
          className={styles.pageButton}
          onClick={() => onPageChange(page - 1)}
          disabled={disabled || page <= 1}
          aria-label="Previous page"
        >
          <span className={styles.arrow} aria-hidden="true">
            <svg width="14" height="14" viewBox="0 0 14 14" fill="none">
              <path
                d="M8.75 3.5 5.25 7l3.5 3.5"
                stroke="currentColor"
                strokeWidth="1.6"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </span>
        </button>

        <div className={styles.pages}>
          {pages.map((entry, index) =>
            entry === "gap" ? (
              <span key={`gap-${index}`} className={styles.ellipsis} aria-hidden="true">
                &hellip;
              </span>
            ) : (
              <button
                key={entry}
                type="button"
                className={[styles.pageButton, entry === page ? styles.pageCurrent : ""]
                  .filter(Boolean)
                  .join(" ")}
                onClick={() => onPageChange(entry)}
                disabled={disabled}
                aria-label={`Page ${entry}`}
                aria-current={entry === page ? "page" : undefined}
              >
                {entry}
              </button>
            ),
          )}
        </div>

        <span className={styles.mobilePosition}>
          {formatNumber(page)} / {formatNumber(totalPages)}
        </span>

        <button
          type="button"
          className={styles.pageButton}
          onClick={() => onPageChange(page + 1)}
          disabled={disabled || page >= totalPages}
          aria-label="Next page"
        >
          <span className={styles.arrow} aria-hidden="true">
            <svg width="14" height="14" viewBox="0 0 14 14" fill="none">
              <path
                d="M5.25 3.5 8.75 7l-3.5 3.5"
                stroke="currentColor"
                strokeWidth="1.6"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </span>
        </button>

        <label className={styles.sizeLabel}>
          <span className="srOnly">Rows per page</span>
          <select
            className={styles.sizeSelect}
            value={pageSize}
            onChange={(event) => onPageSizeChange(Number(event.target.value))}
            disabled={disabled}
          >
            {PAGE_SIZE_OPTIONS.map((size) => (
              <option key={size} value={size}>
                {size} / page
              </option>
            ))}
          </select>
        </label>
      </div>
    </nav>
  );
}
