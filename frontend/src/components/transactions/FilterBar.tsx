"use client";

/**
 * The filter bar: search, three multi-selects, a date range and an amount range.
 *
 * Two things worth calling out:
 *
 * 1. The search input is *locally* controlled and debounced before it reaches
 *    the URL. Driving it straight from the URL would move the caret on every
 *    keystroke as the router re-rendered; debouncing only the committed value
 *    keeps typing instant and the request count sane.
 *
 * 2. Active filters are echoed back as removable chips. With six combinable
 *    filters it is otherwise very easy to forget one is on and conclude the
 *    data is wrong.
 */

import { useEffect, useRef, useState, type ReactNode } from "react";

import { Button } from "@/components/ui/Button";
import { useDebounced } from "@/lib/hooks/useDebounced";
import { formatCurrency } from "@/lib/format";
import type { Filters, FilterOptions, PaymentMethod, TransactionStatus } from "@/lib/types";
import styles from "./FilterBar.module.css";

interface FilterBarProps {
  filters: Filters;
  options: FilterOptions | undefined;
  onChange: (patch: Partial<Filters>) => void;
  onReset: () => void;
  activeCount: number;
}

/** Closes a dropdown on outside click or Escape, and returns focus to the trigger. */
function useDismiss(onDismiss: () => void, active: boolean) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!active) return;

    function onPointerDown(event: PointerEvent) {
      if (ref.current && !ref.current.contains(event.target as Node)) onDismiss();
    }

    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        onDismiss();
        // Focus goes back to the trigger, not to the top of the document.
        ref.current?.querySelector("button")?.focus();
      }
    }

    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [active, onDismiss]);

  return ref;
}

function Chevron({ open }: { open: boolean }) {
  return (
    <svg
      className={[styles.chevron, open ? styles.chevronOpen : ""].filter(Boolean).join(" ")}
      width="11"
      height="11"
      viewBox="0 0 12 12"
      fill="none"
      aria-hidden="true"
    >
      <path
        d="m3 4.5 3 3 3-3"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

interface DropdownProps {
  label: string;
  count: number;
  children: ReactNode;
  wide?: boolean;
  alignRight?: boolean;
}

function Dropdown({ label, count, children, wide = false, alignRight = false }: DropdownProps) {
  const [open, setOpen] = useState(false);
  const ref = useDismiss(() => setOpen(false), open);

  return (
    <div className={styles.filterGroup} ref={ref}>
      <button
        type="button"
        className={[styles.trigger, count > 0 ? styles.triggerActive : ""]
          .filter(Boolean)
          .join(" ")}
        onClick={() => setOpen((value) => !value)}
        aria-expanded={open}
        aria-haspopup="true"
      >
        {label}
        {count > 0 ? <span className={styles.count}>{count}</span> : null}
        <Chevron open={open} />
      </button>

      {open ? (
        <div
          className={[
            styles.panel,
            wide ? styles.panelWide : "",
            alignRight ? styles.panelRight : "",
          ]
            .filter(Boolean)
            .join(" ")}
        >
          {children}
        </div>
      ) : null}
    </div>
  );
}

function CheckOption({
  label,
  checked,
  onToggle,
}: {
  label: string;
  checked: boolean;
  onToggle: () => void;
}) {
  return (
    <button
      type="button"
      className={styles.option}
      onClick={onToggle}
      role="checkbox"
      aria-checked={checked}
    >
      <span
        className={[styles.checkbox, checked ? styles.checkboxChecked : ""]
          .filter(Boolean)
          .join(" ")}
        aria-hidden="true"
      >
        <svg width="10" height="10" viewBox="0 0 12 12" fill="none">
          <path
            d="m2.5 6.2 2.3 2.3 4.7-4.7"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </span>
      {label}
    </button>
  );
}

const STATUS_LABELS: Record<TransactionStatus, string> = {
  SUCCESS: "Success",
  FAILED: "Failed",
  PENDING: "Pending",
};

export function FilterBar({ filters, options, onChange, onReset, activeCount }: FilterBarProps) {
  // Local mirror of the search box, debounced before it reaches the URL.
  const [searchDraft, setSearchDraft] = useState(filters.search);
  const debouncedSearch = useDebounced(searchDraft, 300);

  useEffect(() => {
    if (debouncedSearch !== filters.search) onChange({ search: debouncedSearch });
    // Intentionally keyed on the debounced value only: including `filters.search`
    // would re-fire this whenever the URL round-trips the same value back.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [debouncedSearch]);

  // Keep the box in step when the URL changes from elsewhere, e.g. Clear all
  // or the browser Back button.
  useEffect(() => {
    setSearchDraft((draft) => (draft === filters.search ? draft : filters.search));
  }, [filters.search]);

  function toggle<T extends string>(list: T[], value: T): T[] {
    return list.includes(value) ? list.filter((item) => item !== value) : [...list, value];
  }

  const dateCount = filters.dateFrom || filters.dateTo ? 1 : 0;
  const amountCount = filters.amountMin || filters.amountMax ? 1 : 0;

  return (
    <div className={styles.bar}>
      <div className={styles.topRow}>
        <div className={styles.search}>
          <span className={styles.searchIcon} aria-hidden="true">
            <svg width="15" height="15" viewBox="0 0 16 16" fill="none">
              <circle cx="7.2" cy="7.2" r="4.8" stroke="currentColor" strokeWidth="1.5" />
              <path d="m11 11 2.8 2.8" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
            </svg>
          </span>

          <input
            type="search"
            className={styles.searchInput}
            placeholder="Search merchants..."
            value={searchDraft}
            onChange={(event) => setSearchDraft(event.target.value)}
            aria-label="Search merchants"
          />

          {searchDraft ? (
            <button
              type="button"
              className={styles.clearSearch}
              onClick={() => setSearchDraft("")}
              aria-label="Clear search"
            >
              <svg width="11" height="11" viewBox="0 0 12 12" fill="none">
                <path d="M9 3 3 9M3 3l6 6" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
              </svg>
            </button>
          ) : null}
        </div>

        <Dropdown label="Category" count={filters.categories.length}>
          {(options?.categories ?? []).map((category) => (
            <CheckOption
              key={category}
              label={category}
              checked={filters.categories.includes(category)}
              onToggle={() => onChange({ categories: toggle(filters.categories, category) })}
            />
          ))}
        </Dropdown>

        <Dropdown label="Status" count={filters.statuses.length}>
          {(options?.statuses ?? []).map((status) => (
            <CheckOption
              key={status}
              label={STATUS_LABELS[status]}
              checked={filters.statuses.includes(status)}
              onToggle={() => onChange({ statuses: toggle(filters.statuses, status) })}
            />
          ))}
        </Dropdown>

        <Dropdown label="Method" count={filters.methods.length}>
          {(options?.methods ?? []).map((method) => (
            <CheckOption
              key={method}
              label={method}
              checked={filters.methods.includes(method)}
              onToggle={() => onChange({ methods: toggle(filters.methods, method as PaymentMethod) })}
            />
          ))}
        </Dropdown>

        <Dropdown label="Date" count={dateCount} wide>
          <div className={styles.rangeGrid}>
            <label className={styles.field}>
              <span className={styles.fieldLabel}>From</span>
              <input
                type="date"
                className={styles.input}
                value={filters.dateFrom ?? ""}
                min={options?.min_date ?? undefined}
                max={filters.dateTo ?? options?.max_date ?? undefined}
                onChange={(event) => onChange({ dateFrom: event.target.value || null })}
              />
            </label>
            <label className={styles.field}>
              <span className={styles.fieldLabel}>To</span>
              <input
                type="date"
                className={styles.input}
                value={filters.dateTo ?? ""}
                min={filters.dateFrom ?? options?.min_date ?? undefined}
                max={options?.max_date ?? undefined}
                onChange={(event) => onChange({ dateTo: event.target.value || null })}
              />
            </label>
            {options?.min_date ? (
              <p className={styles.hint}>
                Data runs {options.min_date} to {options.max_date}
              </p>
            ) : null}
          </div>
          {dateCount > 0 ? (
            <div className={styles.panelFooter}>
              <Button
                size="sm"
                variant="ghost"
                onClick={() => onChange({ dateFrom: null, dateTo: null })}
              >
                Clear dates
              </Button>
            </div>
          ) : null}
        </Dropdown>

        <Dropdown label="Amount" count={amountCount} wide alignRight>
          <div className={styles.rangeGrid}>
            <label className={styles.field}>
              <span className={styles.fieldLabel}>Min</span>
              <input
                type="number"
                inputMode="decimal"
                className={styles.input}
                placeholder="0"
                value={filters.amountMin ?? ""}
                onChange={(event) => onChange({ amountMin: event.target.value || null })}
              />
            </label>
            <label className={styles.field}>
              <span className={styles.fieldLabel}>Max</span>
              <input
                type="number"
                inputMode="decimal"
                className={styles.input}
                placeholder="Any"
                value={filters.amountMax ?? ""}
                onChange={(event) => onChange({ amountMax: event.target.value || null })}
              />
            </label>
            {options ? (
              <p className={styles.hint}>
                {formatCurrency(options.min_amount)} to {formatCurrency(options.max_amount)}.
                Negative values are refunds.
              </p>
            ) : null}
          </div>
          {amountCount > 0 ? (
            <div className={styles.panelFooter}>
              <Button
                size="sm"
                variant="ghost"
                onClick={() => onChange({ amountMin: null, amountMax: null })}
              >
                Clear amounts
              </Button>
            </div>
          ) : null}
        </Dropdown>

        <span className={styles.spacer} />

        {activeCount > 0 ? (
          <button type="button" className={styles.clearAll} onClick={onReset}>
            Clear all
          </button>
        ) : null}
      </div>

      {activeCount > 0 ? (
        <div className={styles.chips}>
          {filters.search.trim() ? (
            <Chip label={`"${filters.search.trim()}"`} onRemove={() => setSearchDraft("")} />
          ) : null}

          {filters.categories.map((category) => (
            <Chip
              key={`cat-${category}`}
              label={category}
              onRemove={() =>
                onChange({ categories: filters.categories.filter((c) => c !== category) })
              }
            />
          ))}

          {filters.statuses.map((status) => (
            <Chip
              key={`status-${status}`}
              label={STATUS_LABELS[status]}
              onRemove={() => onChange({ statuses: filters.statuses.filter((s) => s !== status) })}
            />
          ))}

          {filters.methods.map((method) => (
            <Chip
              key={`method-${method}`}
              label={method}
              onRemove={() => onChange({ methods: filters.methods.filter((m) => m !== method) })}
            />
          ))}

          {dateCount > 0 ? (
            <Chip
              label={`${filters.dateFrom ?? "Any"} to ${filters.dateTo ?? "Any"}`}
              onRemove={() => onChange({ dateFrom: null, dateTo: null })}
            />
          ) : null}

          {amountCount > 0 ? (
            <Chip
              label={`${filters.amountMin ?? "Any"} to ${filters.amountMax ?? "Any"}`}
              onRemove={() => onChange({ amountMin: null, amountMax: null })}
            />
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

function Chip({ label, onRemove }: { label: string; onRemove: () => void }) {
  return (
    <span className={styles.chip}>
      {label}
      <button
        type="button"
        className={styles.chipRemove}
        onClick={onRemove}
        aria-label={`Remove filter ${label}`}
      >
        <svg width="9" height="9" viewBox="0 0 12 12" fill="none" aria-hidden="true">
          <path d="M9 3 3 9M3 3l6 6" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
        </svg>
      </button>
    </span>
  );
}
