"use client";

import { useState, useEffect, useCallback } from "react";
import {
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
} from "recharts";

type Period = "1D" | "7D" | "30D" | "90D" | "1Y" | "4Y";
type DataPoint = { label: string; count: number };

const PERIODS: { value: Period; label: string }[] = [
  { value: "1D", label: "1D" },
  { value: "7D", label: "7D" },
  { value: "30D", label: "30D" },
  { value: "90D", label: "90D" },
  { value: "1Y", label: "1Y" },
  { value: "4Y", label: "4Y" },
];

// Navy from the design system — reads as analytical/BI, avoids "decoration" tone
const CHART_COLOR = "#2c4a6e";

function tickInterval(period: Period): number {
  switch (period) {
    case "1D":  return 3;  // every 3 hrs → 8 labels
    case "7D":  return 0;  // all 7
    case "30D": return 4;  // every 5 days → 6 labels
    case "90D": return 0;  // all 13 weeks
    case "1Y":  return 0;  // all 12 months
    case "4Y":  return 5;  // every 6 months → 8 labels
  }
}

function formatXTick(label: string, period: Period): string {
  if (period === "7D" || period === "30D" || period === "90D") {
    const d = new Date(label);
    if (isNaN(d.getTime())) return label;
    return d.toLocaleDateString("en-GB", { month: "short", day: "numeric" });
  }
  return label;
}

export default function JobsCompletedChart() {
  const [period, setPeriod] = useState<Period>("30D");
  const [data, setData] = useState<DataPoint[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);

  const fetchData = useCallback(async (p: Period) => {
    setLoading(true);
    try {
      const res = await fetch(`/api/dashboard/completed-jobs?period=${p}`);
      if (res.ok) {
        const json = await res.json();
        setData(json.data);
        setTotal(json.total);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { fetchData(period); }, [period, fetchData]);

  const allZero = data.every((d) => d.count === 0);

  return (
    <div className="border border-[var(--color-border)] bg-[var(--color-surface)] p-5">
      {/* Header row */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-xs font-semibold tracking-wide text-[var(--color-text-subtle)] uppercase">
            Jobs Completed
          </p>
          <p className="mt-1 font-display text-4xl font-bold tabular-nums text-[var(--color-text)]">
            {loading ? "—" : total.toLocaleString()}
          </p>
          <p className="mt-0.5 text-xs text-[var(--color-text-subtle)]">
            {loading ? "" : `Delivered in the selected period`}
          </p>
        </div>

        {/* Period selector — segmented control */}
        <div
          role="group"
          aria-label="Time period"
          className="flex gap-0.5 rounded border border-[var(--color-border)] bg-[var(--color-surface-muted)] p-0.5"
        >
          {PERIODS.map(({ value, label }) => (
            <button
              key={value}
              type="button"
              onClick={() => setPeriod(value)}
              aria-pressed={period === value}
              className={`min-h-8 min-w-10 rounded px-2.5 py-1 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-primary)] ${
                period === value
                  ? "bg-[var(--color-surface)] text-[var(--color-text)] shadow-sm"
                  : "text-[var(--color-text-subtle)] hover:text-[var(--color-text)]"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* Chart area */}
      <div className="mt-6 h-56">
        {loading ? (
          <div className="flex h-full items-center justify-center">
            <span className="text-sm text-[var(--color-text-subtle)]">Loading…</span>
          </div>
        ) : allZero ? (
          <div className="flex h-full flex-col items-center justify-center gap-1 text-center">
            <p className="text-sm font-medium text-[var(--color-text-muted)]">No completed jobs in this period</p>
            <p className="text-xs text-[var(--color-text-subtle)]">
              Jobs reach this chart once their status is set to Delivered.
            </p>
          </div>
        ) : (
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={data} margin={{ top: 4, right: 4, left: -16, bottom: 0 }}>
              <defs>
                <linearGradient id="jobGradient" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%"  stopColor={CHART_COLOR} stopOpacity={0.2} />
                  <stop offset="95%" stopColor={CHART_COLOR} stopOpacity={0}   />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" stroke="#d4cdc0" vertical={false} />
              <XAxis
                dataKey="label"
                tick={{ fill: "#6b7789", fontSize: 11 }}
                tickLine={false}
                axisLine={false}
                interval={tickInterval(period)}
                tickFormatter={(v) => formatXTick(v, period)}
              />
              <YAxis
                tick={{ fill: "#6b7789", fontSize: 11 }}
                tickLine={false}
                axisLine={false}
                allowDecimals={false}
                width={28}
              />
              <Tooltip
                contentStyle={{
                  background: "#fffcf7",
                  border: "1px solid #d4cdc0",
                  borderRadius: "6px",
                  fontSize: "12px",
                  color: "#1a2332",
                  boxShadow: "0 2px 8px rgba(0,0,0,0.08)",
                }}
                cursor={{ stroke: CHART_COLOR, strokeWidth: 1, strokeDasharray: "4 2" }}
                formatter={(value) => [value ?? 0, "Completed jobs"]}
                labelFormatter={(label) => formatXTick(String(label), period)}
              />
              <Area
                type="monotone"
                dataKey="count"
                stroke={CHART_COLOR}
                strokeWidth={2}
                fill="url(#jobGradient)"
                dot={false}
                activeDot={{ r: 4, fill: CHART_COLOR, strokeWidth: 0 }}
              />
            </AreaChart>
          </ResponsiveContainer>
        )}
      </div>
    </div>
  );
}
