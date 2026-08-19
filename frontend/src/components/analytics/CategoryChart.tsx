"use client";

/**
 * Spend by category, as a donut with a clickable legend.
 *
 * Two-way cross-filtering: this chart is drawn from the *filtered* analytics
 * endpoint, so table filters reshape it; and clicking a slice or a legend row
 * filters the table. Clicking the active slice again clears the filter, so the
 * interaction is a toggle rather than a trap.
 *
 * A donut over a pie because the hole gives somewhere honest to put the total,
 * and the eye compares arc lengths better than it compares wedge areas.
 */

import { useMemo } from "react";
import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from "recharts";

import { formatCompactINR, formatCurrency } from "@/lib/format";
import type { CategorySlice } from "@/lib/types";
import styles from "./Charts.module.css";

const SERIES = [
  "var(--chart-1)",
  "var(--chart-2)",
  "var(--chart-3)",
  "var(--chart-4)",
  "var(--chart-5)",
  "var(--chart-6)",
  "var(--chart-7)",
  "var(--chart-8)",
  "var(--chart-9)",
  "var(--chart-10)",
  "var(--chart-11)",
];

interface CategoryChartProps {
  data: CategorySlice[];
  selected: string[];
  onSelect: (category: string) => void;
}

interface Slice extends CategorySlice {
  value: number;
  colour: string;
  share: number;
}

function CategoryTooltip({ active, payload }: { active?: boolean; payload?: { payload: Slice }[] }) {
  if (!active || !payload?.length) return null;
  const slice = payload[0].payload;

  return (
    <div className={styles.tooltip}>
      <p className={styles.tooltipTitle}>{slice.category}</p>
      <p className={styles.tooltipRow}>
        <span>Spend</span>
        <span className={styles.tooltipValue}>{formatCurrency(slice.total)}</span>
      </p>
      <p className={styles.tooltipRow}>
        <span>Transactions</span>
        <span className={styles.tooltipValue}>{slice.count}</span>
      </p>
      <p className={styles.tooltipRow}>
        <span>Share</span>
        <span className={styles.tooltipValue}>{slice.share.toFixed(1)}%</span>
      </p>
      <p className={styles.tooltipHint}>Click to filter the table</p>
    </div>
  );
}

export function CategoryChart({ data, selected, onSelect }: CategoryChartProps) {
  const { slices, total } = useMemo(() => {
    const sum = data.reduce((acc, slice) => acc + Number(slice.total), 0);
    return {
      total: sum,
      slices: data.map((slice, index) => ({
        ...slice,
        value: Number(slice.total),
        colour: SERIES[index % SERIES.length],
        share: sum > 0 ? (Number(slice.total) / sum) * 100 : 0,
      })),
    };
  }, [data]);

  if (slices.length === 0) {
    return <div className={styles.chartEmpty}>No spending matches the current filters.</div>;
  }

  const hasSelection = selected.length > 0;

  return (
    <>
      <div className={styles.chartBox}>
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie
              data={slices}
              dataKey="value"
              nameKey="category"
              innerRadius="58%"
              outerRadius="86%"
              paddingAngle={1.5}
              stroke="none"
              onClick={(entry: unknown) => {
                const slice = entry as Slice;
                if (slice?.category) onSelect(slice.category);
              }}
              className={styles.clickable}
              isAnimationActive={false}
            >
              {slices.map((slice) => (
                <Cell
                  key={slice.category}
                  fill={slice.colour}
                  // Unselected slices fade rather than disappear, so the whole
                  // still reads as a whole while one part is emphasised.
                  opacity={!hasSelection || selected.includes(slice.category) ? 1 : 0.22}
                />
              ))}
            </Pie>

            <Tooltip content={<CategoryTooltip />} />

            {/* Total in the hole, so the donut answers "how much overall?"
                without the user reading the legend. */}
            <text x="50%" y="47%" textAnchor="middle" className={styles.centreValue}>
              {formatCompactINR(total)}
            </text>
            <text x="50%" y="59%" textAnchor="middle" className={styles.centreCaption}>
              {hasSelection ? "filtered spend" : "total spend"}
            </text>
          </PieChart>
        </ResponsiveContainer>
      </div>

      {/* The legend is the accessible route to the same interaction: real
          buttons, keyboard reachable, with the selection state announced. */}
      <div className={styles.legend}>
        {slices.map((slice) => {
          const isActive = selected.includes(slice.category);
          return (
            <button
              key={slice.category}
              type="button"
              className={[styles.legendItem, isActive ? styles.legendActive : ""]
                .filter(Boolean)
                .join(" ")}
              onClick={() => onSelect(slice.category)}
              aria-pressed={isActive}
            >
              <span
                className={styles.swatch}
                style={{ background: slice.colour }}
                aria-hidden="true"
              />
              <span className={styles.legendLabel}>{slice.category}</span>
              <span className={styles.legendValue}>{formatCompactINR(slice.total)}</span>
              <span className={styles.legendShare}>{slice.share.toFixed(1)}%</span>
            </button>
          );
        })}
      </div>
    </>
  );
}
