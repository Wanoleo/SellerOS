import { useLanguage } from "../lib/i18n";
import { TranslatedText } from "./translated-text";
import {
  createContext,
  useContext,
  useEffect,
  useId,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { MoreVertical } from "lucide-react";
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

function dayLabel(date: string) {
  return new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "short",
    timeZone: "Asia/Karachi",
  }).format(new Date(`${date}T12:00:00Z`));
}
function useHistoryData() {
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
  const [selected, setSelected] = useState<number | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    setState({ session, days });
    setSelected(null);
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
          return {
            date,
            paisa: result.fulfilled_revenue_paisa,
            orders: result.order_count,
          };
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
  const index = selected ?? Math.max(0, points.length - 1);
  return {
    points,
    active: points[index],
    selected: index,
    setSelected,
    range,
    setRange,
    loading: !current.data && !current.error,
    error: current.error,
    refresh: () => setRevision((value) => value + 1),
    preview: !!session?.preview,
  };
}
const HistoryContext = createContext<ReturnType<typeof useHistoryData> | null>(
  null,
);
export function SalesHistoryProvider({ children }: { children: ReactNode }) {
  const data = useHistoryData();
  return (
    <HistoryContext.Provider value={data}>{children}</HistoryContext.Provider>
  );
}
function ChartDetails({ children }: { children: ReactNode }) {
  const { t } = useLanguage();

  return (
    <details className="chart-details">
      <summary aria-label={t("About this chart")}>
        <MoreVertical size={15} />
      </summary>
      <p>{children}</p>
    </details>
  );
}
export function SalesHistoryChart({
  variant = "area",
}: {
  variant?: "area" | "bar";
}) {
  const context = useContext(HistoryContext);
  if (!context)
    return (
      <SalesHistoryProvider>
        <HistoryChart variant={variant} />
      </SalesHistoryProvider>
    );
  return <HistoryChart variant={variant} />;
}
function HistoryChart({ variant }: { variant: "area" | "bar" }) {
  const { t } = useLanguage();

  const history = useContext(HistoryContext)!;
  const { points, active, selected, setSelected, range, setRange } = history;
  const gradientId = useId().replaceAll(":", "");
  const bar = variant === "bar";
  const value = (point: SalesPoint) =>
    bar ? (point.orders ?? 0) : point.paisa;
  const maximum = Math.max(...points.map(value), bar ? 1 : 10000);
  const periodTotal = points.reduce((sum, point) => sum + value(point), 0);
  const x = (index: number) =>
    20 + index * (300 / Math.max(points.length - 1, 1));
  const y = (amount: number) => 175 - (amount / maximum) * 130;
  const path = points
    .map(
      (point, index) => `${index ? "L" : "M"} ${x(index)} ${y(value(point))}`,
    )
    .join(" ");
  return (
    <section
      className={`analytics-panel ${bar ? "volume-panel" : "revenue-panel"}`}
    >
      <div className="panel-heading">
        <h2>{bar ? "Order volume" : "Revenue"}</h2>
        <ChartDetails>
          {bar
            ? "Recorded orders by confirmation date."
            : "Fulfilled sales by order confirmation date, not payment-received date."}{" "}
          <TranslatedText
            text={
              "Figures come from daily summaries in PKT. Preview figures are synthetic."
            }
          />
        </ChartDetails>
      </div>
      <ResourceState
        loading={history.loading}
        error={history.error}
        retry={history.refresh}
      >
        {bar ? (
          <p className="panel-subtitle">
            {active
              ? `${active.orders ?? 0} orders · ${dayLabel(active.date)}`
              : "No data"}
          </p>
        ) : (
          <div className="revenue-value">
            <strong>{active ? money(active.paisa) : "—"}</strong>
            <span>
              <TranslatedText text={"Fulfilled sales ·"} trailing />
              {active ? dayLabel(active.date) : ""}
            </span>
          </div>
        )}
        <div className="crm-chart-canvas">
          <svg
            viewBox="0 0 340 195"
            role="img"
            aria-label={
              bar
                ? `Recorded order volume, last ${range} days`
                : `Fulfilled sales by order confirmation date, last ${range} days`
            }
          >
            <defs>
              <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#d77738" stopOpacity=".20" />
                <stop offset="100%" stopColor="#d77738" stopOpacity=".05" />
              </linearGradient>
            </defs>
            {!bar && (
              <>
                <line x1="6" x2="334" y1="175" y2="175" stroke="#e9ecef" />
                <path
                  d={`${path} L 320 175 L 20 175 Z`}
                  fill={`url(#${gradientId})`}
                />
                <path
                  d={path}
                  fill="none"
                  stroke="#d77738"
                  strokeWidth="1.8"
                  strokeLinejoin="round"
                  strokeLinecap="round"
                />
              </>
            )}
            {points.map((point, index) => (
              <g key={point.date}>
                {bar ? (
                  <rect
                    x={x(index) - Math.min(10, 100 / points.length)}
                    y={y(value(point))}
                    width={Math.min(20, 200 / points.length)}
                    height={Math.max(
                      value(point) ? 3 : 1,
                      175 - y(value(point)),
                    )}
                    rx="1.5"
                    fill={selected === index ? "#ad4a13" : "#e7955e"}
                    onMouseEnter={() => setSelected(index)}
                  >
                    <title>{`${dayLabel(point.date)}: ${point.orders ?? 0} orders`}</title>
                  </rect>
                ) : (
                  <>
                    <rect
                      x={x(index) - 10}
                      y="15"
                      width="20"
                      height="162"
                      fill="transparent"
                      onMouseEnter={() => setSelected(index)}
                    >
                      <title>{`${dayLabel(point.date)}: ${money(point.paisa)}`}</title>
                    </rect>
                    {selected === index && (
                      <circle
                        cx={x(index)}
                        cy={y(point.paisa)}
                        r="3"
                        fill="#d77738"
                        stroke="white"
                        strokeWidth="1.5"
                      />
                    )}
                  </>
                )}
              </g>
            ))}
            {points
              .filter(
                (_, index) =>
                  index === 0 ||
                  index === Math.floor(points.length / 2) ||
                  index === points.length - 1,
              )
              .map((point) => {
                const index = points.indexOf(point);
                return (
                  <text
                    key={point.date}
                    x={x(index)}
                    y="192"
                    textAnchor={
                      index === 0
                        ? "start"
                        : index === points.length - 1
                          ? "end"
                          : "middle"
                    }
                    fill="currentColor"
                    fontSize="11"
                  >
                    {dayLabel(point.date)}
                  </text>
                );
              })}
          </svg>
        </div>
        <p className="chart-period-total">
          {bar
            ? `${periodTotal} orders recorded`
            : `${money(periodTotal)} in fulfilled sales`}{" "}
          <span>
            <TranslatedText text={"over"} trailing />
            {range} <TranslatedText text={"days"} leading />
          </span>
        </p>
        <div className="chart-controls">
          <div className="chart-range" aria-label={t("Sales chart range")}>
            {[7, 14].map((count) => (
              <button
                key={count}
                aria-pressed={count === range}
                onClick={() => setRange(count)}
              >
                {count} <TranslatedText text={"days"} leading />
              </button>
            ))}
          </div>
          <select
            aria-label={bar ? "Inspect daily orders" : "Inspect daily sales"}
            value={selected}
            onChange={(e) => setSelected(Number(e.target.value))}
          >
            {points.map((point, index) => (
              <option value={index} key={point.date}>
                {dayLabel(point.date)} ·{" "}
                {bar ? `${point.orders ?? 0} orders` : money(point.paisa)}
              </option>
            ))}
          </select>
        </div>
        <p className="chart-footnote">
          {history.preview ? "Synthetic preview · " : ""}
          <TranslatedText text={"By order date · PKT"} />
        </p>
      </ResourceState>
    </section>
  );
}
export function OrderStageChart({ metrics }: { metrics: Metrics }) {
  const segments = stageSegments(metrics);
  const total = segments.reduce((sum, segment) => sum + segment.count, 0);
  const [selected, setSelected] = useState<number | null>(null);
  const piePath = (start: number, sweep: number) => {
    const point = (angle: number) => [
      100 + 78 * Math.cos(angle),
      100 + 78 * Math.sin(angle),
    ];
    const a = point(start - Math.PI / 2);
    const b = point(start + sweep - Math.PI / 2);
    return `M 100 100 L ${a[0]} ${a[1]} A 78 78 0 ${sweep > Math.PI ? 1 : 0} 1 ${b[0]} ${b[1]} Z`;
  };
  return (
    <section className="analytics-panel stage-chart-panel">
      <div className="panel-heading">
        <h2>
          <TranslatedText text={"Order breakdown"} />
        </h2>
        <ChartDetails>
          <TranslatedText
            text={
              "All recorded orders grouped by fulfillment state. This does not classify a payment as verified."
            }
          />
        </ChartDetails>
      </div>
      <p className="panel-subtitle">
        <TranslatedText text={"Across all recorded periods"} />
      </p>
      <div className="crm-pie">
        <svg
          viewBox="0 0 200 200"
          role="img"
          aria-label={`Order stages: ${total} recorded orders`}
        >
          {!total && <circle cx="100" cy="100" r="78" fill="#efedf2" />}
          {segments.map((segment, index) => {
            if (!segment.count || !total) return null;
            const start =
              (segments
                .slice(0, index)
                .reduce((sum, item) => sum + item.count, 0) /
                total) *
              Math.PI *
              2;
            const sweep = (segment.count / total) * Math.PI * 2;
            const angle = start + sweep / 2 - Math.PI / 2;
            return (
              <g
                key={segment.label}
                opacity={selected === null || selected === index ? 1 : 0.3}
              >
                {segment.count === total ? (
                  <circle cx="100" cy="100" r="78" fill={segment.color} />
                ) : (
                  <path
                    d={piePath(start, sweep)}
                    fill={segment.color}
                    stroke="white"
                    strokeWidth="1.5"
                  />
                )}
                <text
                  x={100 + 48 * Math.cos(angle)}
                  y={104 + 48 * Math.sin(angle)}
                  textAnchor="middle"
                  fill="white"
                  fontSize="12"
                >
                  {Math.round((segment.count / total) * 100)}%
                </text>
              </g>
            );
          })}
          <circle className="donut-hole" cx="100" cy="100" r="57" />
          <text className="donut-total" x="100" y="103" textAnchor="middle">
            {total}
          </text>
          <text className="donut-caption" x="100" y="123" textAnchor="middle">
            <TranslatedText text={"orders"} />
          </text>
        </svg>
      </div>
      <div className="crm-pie-legend">
        {segments
          .filter((segment) => segment.count > 0)
          .map((segment) => {
            const index = segments.indexOf(segment);
            return (
              <button
                key={segment.label}
                aria-pressed={selected === index}
                onClick={() =>
                  setSelected((value) => (value === index ? null : index))
                }
              >
                <span style={{ background: segment.color }} />
                {segment.count} {segment.label.toLowerCase()}
              </button>
            );
          })}
      </div>
      <p className="chart-footnote">
        {selected === null
          ? `${total} recorded orders`
          : `${segments[selected]?.count} ${segments[selected]?.label.toLowerCase()}`}
      </p>
    </section>
  );
}
