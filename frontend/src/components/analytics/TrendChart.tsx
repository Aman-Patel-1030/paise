"use client";

/**
 * Monthly spend trend.
 *
 * An area chart rather than bars: the point is the shape of spending over 13
 * months, and a filled area reads as a continuous series while bars invite
 * month-to-month comparison the data does not really support (the first and
 * last months in this dataset are partial).
 *
 * Clicking a month filters the table to that month, mirroring the donut.
 */

import { useMemo } from "react";
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

import { formatCompactINR, formatCurrency, formatMonth } from "@/lib/format";
import type { MonthPoint } from "@/lib/types";
import styles from "./Charts.module.css";

interface TrendChartProps {
  data: MonthPoint[];
  /** The selected month as YYYY-MM, or null. */
  selectedMonth: string | null;
  onSelectMonth: (month: string) => void;
}

interface Point extends MonthPoint {
  value: number;
  label: string;
}

function TrendTooltip({ active, payload }: { active?: boolean; payload?: { payload: Point }[] }) {
  if (!active || !payload?.length) return null;
  const point = payload[0].payload;

  return (
    <div className={styles.tooltip}>
      <p className={styles.tooltipTitle}>{point.label}</p>
      <p className={styles.tooltipRow}>
        <span>Spend</span>
        <span className={styles.tooltipValue}>{formatCurrency(point.total)}</span>
      </p>
      <p className={styles.tooltipRow}>
        <span>Transactions</span>
        <span className={styles.tooltipValue}>{point.count}</span>
      </p>
      <p className={styles.tooltipHint}>Click to filter to this month</p>
    </div>
  );
}

export function TrendChart({ data, selectedMonth, onSelectMonth }: TrendChartProps) {
  const points = useMemo<Point[]>(
    () =>
      data.map((point) => ({
        ...point,
        value: Number(point.total),
        label: formatMonth(point.month),
      })),
    [data],
  );

  if (points.length === 0) {
    return <div className={styles.chartEmpty}>No spending matches the current filters.</div>;
  }

  return (
    <div className={styles.chartBox}>
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart
          data={points}
          margin={{ top: 8, right: 8, bottom: 0, left: 0 }}
          onClick={(state: { activePayload?: { payload: Point }[] }) => {
            const point = state?.activePayload?.[0]?.payload;
            if (point) onSelectMonth(point.month);
          }}
          className={styles.clickable}
        >
          <defs>
            <linearGradient id="trendFill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="var(--chart-1)" stopOpacity={0.32} />
              <stop offset="100%" stopColor="var(--chart-1)" stopOpacity={0.02} />
            </linearGradient>
          </defs>

          {/* Horizontal rules only: vertical grid lines add noise without
              helping anyone read a value off a time axis. */}
          <CartesianGrid
            vertical={false}
            stroke="var(--color-border)"
            strokeDasharray="3 3"
          />

          <XAxis
            dataKey="label"
            tickLine={false}
            axisLine={false}
            tick={{ fill: "var(--color-text-muted)", fontSize: 11 }}
            // Every other label below ~8 points, so 13 months never collide.
            interval={points.length > 8 ? 1 : 0}
            dy={6}
          />

          <YAxis
            tickLine={false}
            axisLine={false}
            width={54}
            tick={{ fill: "var(--color-text-muted)", fontSize: 11 }}
            tickFormatter={(value: number) => formatCompactINR(value)}
          />

          <Tooltip
            content={<TrendTooltip />}
            cursor={{ stroke: "var(--color-accent)", strokeWidth: 1, strokeDasharray: "3 3" }}
          />

          <Area
            type="monotone"
            dataKey="value"
            stroke="var(--chart-1)"
            strokeWidth={2}
            fill="url(#trendFill)"
            // The selected month gets an enlarged dot so the filtered state is
            // visible on the chart itself, not only in the filter chips.
            dot={(props: { cx?: number; cy?: number; payload?: Point; index?: number }) => {
              const isSelected = props.payload?.month === selectedMonth;
              return (
                <circle
                  key={props.index}
                  cx={props.cx}
                  cy={props.cy}
                  r={isSelected ? 5 : 2.5}
                  fill={isSelected ? "var(--chart-1)" : "var(--color-surface)"}
                  stroke="var(--chart-1)"
                  strokeWidth={2}
                />
              );
            }}
            activeDot={{ r: 5, strokeWidth: 2, stroke: "var(--color-surface)" }}
            isAnimationActive={false}
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}
