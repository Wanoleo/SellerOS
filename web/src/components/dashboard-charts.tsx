import { useLanguage } from "../lib/i18n";
import { TranslatedText } from "./translated-text";
import { useEffect, useId, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { Activity, BarChart3, ChevronRight, TrendingUp } from "lucide-react";
import type { Metrics } from "../lib/contracts";
import {
  dayRange,
  pktDay,
  previewSales,
  stageSegments,
  type SalesPoint,
} from "../lib/analytics";
import { previewOrders } from "../lib/fixtures";
import { useSession } from "../lib/session";
import { money } from "../lib/money";
import { ResourceState } from "./common";

function dayLabel(date: string, long = false) {
  return new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: long ? "long" : "short",
    timeZone: "Asia/Karachi",
  }).format(new Date(`${date}T12:00:00Z`));
}
function axisLabel(value: number) {
  return `Rs ${(value / 100).toLocaleString("en-PK", { maximumFractionDigits: 0 })}`;
}

export function SalesHistoryChart() {
  const { t } = useLanguage();

  const { session } = useSession();
  const [range, setRange] = useState(7);
  const [revision, setRevision] = useState(0);
  const today = pktDay(new Date());
  const days = useMemo(() => dayRange(today, range), [today, range]);
  const [state, setState] = useState<{
    session?: typeof session;
    days?: string[];
    data?: SalesPoint[];
    error?: unknown;
  }>({});
  const [hovered, setHovered] = useState<number | null>(null);
  const gradientId = useId().replaceAll(":", "");
  useEffect(() => {
    const controller = new AbortController();
    setState({ session, days });
    setHovered(null);
    if (session?.preview) {
      setState({
        session,
        days,
        data: previewSales(days, previewOrders.items),
      });
      return () => controller.abort();
    }
    if (session?.api)
      Promise.all(
        days.map(async (date) => {
          const result = await session.api!.request<Metrics>(
            `/summary/daily?day=${date}`,
            { signal: controller.signal },
          );
          return { date, paisa: result.fulfilled_revenue_paisa };
        }),
      ).then(
        (data) => {
          if (!controller.signal.aborted) setState({ session, days, data });
        },
        (error) => {
          if (!controller.signal.aborted) setState({ session, days, error });
        },
      );
    return () => controller.abort();
  }, [days, session, revision]);
  const current = state.session === session && state.days === days ? state : {};
  const points = current.data ?? [];
  const selected = hovered ?? Math.max(points.length - 1, 0);
  const active = points[selected];
  const maximum = Math.max(...points.map((point) => point.paisa), 10000);
  const top = Math.ceil(maximum / 10000) * 10000;
  const x = (index: number) =>
    85 + index * (640 / Math.max(points.length - 1, 1));
  const y = (value: number) => 205 - (value / top) * 155;
  const line = points
    .map(
      (point, index) =>
        `${index === 0 ? "M" : "L"} ${x(index)} ${y(point.paisa)}`,
    )
    .join(" ");
  return (
    <section className="analytics-panel sales-chart-panel">
      <div className="chart-heading">
        <div>
          <span className="chart-eyebrow">
            <TrendingUp size={14} />{" "}
            <TranslatedText text={"SALES PERFORMANCE"} leading />
          </span>
          <h2>
            <TranslatedText text={"Every order tells a story."} />
          </h2>
        </div>
        <div className="chart-range" aria-label={t("Sales chart range")}>
          {[7, 14].map((count) => (
            <button
              type="button"
              key={count}
              aria-pressed={range === count}
              onClick={() => setRange(count)}
            >
              {count} <TranslatedText text={"days"} leading />
            </button>
          ))}
        </div>
      </div>
      <ResourceState
        loading={!current.data && !current.error}
        error={current.error}
        retry={() => setRevision((v) => v + 1)}
      >
        <div className="chart-value">
          <strong>{active ? money(active.paisa) : "—"}</strong>
          <span>
            {active ? dayLabel(active.date, true) : ""}
            <span className="chart-value-separator"> / </span>
            <TranslatedText text={"fulfilled sales"} />
          </span>
        </div>
        <div className="sales-svg-wrap">
          <svg
            className="sales-svg"
            viewBox="0 0 760 260"
            role="img"
            aria-label={`Fulfilled sales by order confirmation date, last ${range} days. Use the date buttons below to inspect exact values.`}
          >
            <defs>
              <linearGradient
                id={`${gradientId}-area`}
                x1="0"
                y1="0"
                x2="0"
                y2="1"
              >
                <stop offset="0%" stopColor="#7974ed" stopOpacity=".28" />
                <stop offset="100%" stopColor="#7974ed" stopOpacity=".015" />
              </linearGradient>
              <linearGradient id={`${gradientId}-stroke`} x1="0" x2="1">
                <stop stopColor="#8896f5" />
                <stop offset="100%" stopColor="#6354dd" />
              </linearGradient>
            </defs>
            {[0, 0.5, 1].map((ratio) => (
              <g key={ratio}>
                <line
                  x1="85"
                  x2="725"
                  y1={y(top * ratio)}
                  y2={y(top * ratio)}
                  stroke="#dce2f1"
                  strokeDasharray="3 6"
                />
                <text
                  x="70"
                  y={y(top * ratio) + 4}
                  textAnchor="end"
                  className="axis-label"
                >
                  {axisLabel(top * ratio)}
                </text>
              </g>
            ))}
            {points.length > 0 && (
              <>
                <path
                  d={`${line} L 725 205 L 85 205 Z`}
                  fill={`url(#${gradientId}-area)`}
                />
                <path
                  d={line}
                  fill="none"
                  stroke={`url(#${gradientId}-stroke)`}
                  strokeWidth="3.5"
                  strokeLinejoin="round"
                  strokeLinecap="round"
                />
                {active && (
                  <g>
                    <line
                      x1={x(selected)}
                      x2={x(selected)}
                      y1="40"
                      y2="205"
                      stroke="#9389e0"
                      strokeDasharray="4 5"
                      opacity=".5"
                    />
                    <circle
                      cx={x(selected)}
                      cy={y(active.paisa)}
                      r="11"
                      fill="#8274e9"
                      opacity=".12"
                    />
                    <circle
                      cx={x(selected)}
                      cy={y(active.paisa)}
                      r="5"
                      fill="#7162da"
                      stroke="white"
                      strokeWidth="2.5"
                    />
                  </g>
                )}
                {points.map((point, index) => (
                  <g key={point.date}>
                    <rect
                      x={x(index) - 18}
                      y="35"
                      width="36"
                      height="180"
                      fill="transparent"
                      onMouseEnter={() => setHovered(index)}
                    >
                      <title>{`${dayLabel(point.date)}: ${money(point.paisa)}`}</title>
                    </rect>
                    {(range === 7 ||
                      index % 2 === 0 ||
                      index === points.length - 1) && (
                      <text
                        x={x(index)}
                        y="239"
                        textAnchor="middle"
                        className="axis-label"
                      >
                        {dayLabel(point.date)}
                      </text>
                    )}
                  </g>
                ))}
              </>
            )}
          </svg>
        </div>
        <div className="chart-inspect" aria-label={t("Inspect daily sales")}>
          {points.map((point, index) => (
            <button
              type="button"
              className={selected === index ? "selected" : ""}
              key={point.date}
              onFocus={() => setHovered(index)}
              onClick={() => setHovered(index)}
              aria-label={`${dayLabel(point.date, true)}: ${money(point.paisa)}`}
              aria-pressed={selected === index}
            >
              <span />
              {dayLabel(point.date)}
            </button>
          ))}
        </div>
        <p className="chart-footnote">
          <span className="legend-line" />
          <TranslatedText
            text={"Fulfilled orders, grouped by confirmation date · PKT"}
          />
          {session?.preview ? " · Synthetic data" : ""}
        </p>
      </ResourceState>
    </section>
  );
}

export function OrderStageChart({ metrics }: { metrics: Metrics }) {
  const segments = stageSegments(metrics);
  const [selected, setSelected] = useState<number | null>(null);
  const total = segments.reduce((sum, segment) => sum + segment.count, 0);
  const circumference = 2 * Math.PI * 68;
  return (
    <section className="analytics-panel stage-chart-panel">
      <div className="chart-heading">
        <div>
          <span className="chart-eyebrow">
            <Activity size={14} />{" "}
            <TranslatedText text={"ORDER FLOW"} leading />
          </span>
          <h2>
            <TranslatedText text={"A clear view of what’s moving."} />
          </h2>
        </div>
        <span className="chart-corner-icon">
          <BarChart3 size={18} />
        </span>
      </div>
      <div className="stage-body">
        <div className="donut-wrap">
          <svg
            viewBox="0 0 180 180"
            role="img"
            aria-label={`Order stages: ${total} recorded orders`}
          >
            <circle
              cx="90"
              cy="90"
              r="68"
              fill="none"
              stroke="#e9edf7"
              strokeWidth="13"
            />
            {segments.map((segment, index) => {
              const length = total
                ? (segment.count / total) * circumference
                : 0;
              const start = total
                ? (segments
                    .slice(0, index)
                    .reduce((sum, value) => sum + value.count, 0) /
                    total) *
                  circumference
                : 0;
              return (
                <circle
                  key={segment.label}
                  cx="90"
                  cy="90"
                  r="68"
                  fill="none"
                  stroke={segment.color}
                  strokeWidth={selected === index ? 17 : 13}
                  strokeDasharray={`${Math.max(0, length - (length ? 6 : 0))} ${circumference}`}
                  strokeDashoffset={-start}
                  transform="rotate(-90 90 90)"
                  className="donut-segment"
                  opacity={selected === null || selected === index ? 1 : 0.28}
                />
              );
            })}
          </svg>
          <div className="donut-center">
            <strong>
              {selected === null ? total : (segments[selected]?.count ?? 0)}
            </strong>
            <span>
              {selected === null ? "total orders" : segments[selected]?.label}
            </span>
          </div>
        </div>
        <div className="stage-legend">
          {segments.map((segment, index) => (
            <button
              type="button"
              key={segment.label}
              aria-pressed={selected === index}
              onClick={() =>
                setSelected((value) => (value === index ? null : index))
              }
            >
              <span
                className="legend-dot"
                style={{ background: segment.color }}
              />
              <span>{segment.label}</span>
              <strong>{segment.count}</strong>
            </button>
          ))}
        </div>
      </div>
      <div className="chart-card-footer">
        <span>
          <TranslatedText text={"Across all recorded periods"} />
        </span>
        <Link to="/orders">
          <TranslatedText text={"Explore orders"} />
          <ChevronRight size={14} />
        </Link>
      </div>
    </section>
  );
}
