import { TranslatedText } from "./TranslatedText";
import { formatOrderCode } from "../../src/utils/displayLabels";
import React, { useMemo, useState } from "react";

import { Pressable, StyleSheet, Text, View } from "react-native";

import Svg, {
  Circle,
  Defs,
  Line,
  LinearGradient,
  Path,
  Stop,
} from "react-native-svg";

import { MetricsView, OrderView } from "../api/types";

import { orderNeedsPaymentReview } from "../domain/guards";

import { useI18n } from "../i18n/context";

import { colors, radius, spacing, typography } from "../theme/tokens";

import { formatPkr } from "../utils/money";

type ChartView = "split" | "curve";

interface SplitSlice {
  id: "dispatched" | "delivered" | "approved" | "ready" | "held" | "all";

  label: string;

  count: number;

  color: string;
}

/**

 * Fintech-grade SVG visualizations computed strictly from real server/preview

 * MetricsView & OrderView[] (integer paisa & real status cohorts — zero invented analytics).

 */

export function OverviewCharts({
  metrics,

  orders,

  onSelectFilter,
}: {
  metrics?: MetricsView;

  orders: OrderView[];

  onSelectFilter: (
    filter: "all" | "held" | "ready" | "approved" | "dispatched" | "delivered",
  ) => void;
}) {
  const { isRtl } = useI18n();

  const [view, setView] = useState<ChartView>("split");

  const [selectedOrderIdx, setSelectedOrderIdx] = useState<number>(0);

  const slices: SplitSlice[] = useMemo(() => {
    const byStatus = metrics?.counts_by_status;

    const count = (status: OrderView["status"]) =>
      byStatus
        ? (byStatus[status] ?? 0)
        : orders.filter((o) => o.status === status).length;

    const dispatched = count("DISPATCHED");

    const delivered = count("DELIVERED");

    const ready = count("READY_FOR_APPROVAL");

    const approved = count("APPROVED");

    const held = metrics
      ? metrics.held_count
      : orders.filter(orderNeedsPaymentReview).length;

    const fresh = byStatus
      ? (byStatus.CONFIRMED ?? 0) + (byStatus.DRAFT ?? 0)
      : orders.filter((o) => o.status === "CONFIRMED" || o.status === "DRAFT")
          .length;

    return [
      {
        id: "ready",
        label: "Awaiting approval",
        count: ready,
        color: "#10B981",
      },

      {
        id: "dispatched",
        label: "Dispatched",
        count: dispatched,
        color: "#0F1115",
      },

      {
        id: "approved",
        label: "Approved for dispatch",
        count: approved,
        color: "#2B50D8",
      },

      {
        id: "delivered",
        label: "Delivered",
        count: delivered,
        color: "#067647",
      },

      { id: "held", label: "Held for match", count: held, color: "#F59E0B" },

      { id: "all", label: "New / awaiting", count: fresh, color: "#94A3B8" },
    ];
  }, [metrics, orders]);

  const totalOrders = useMemo(
    () => slices.reduce((sum, s) => sum + s.count, 0),

    [slices],
  );

  // Donut Ring Geometry (pure polar SVG <Path> arcs — zero transform-origin warnings)

  const ringSize = 104;

  const strokeW = 12;

  const cx = ringSize / 2;

  const cy = ringSize / 2;

  const r = (ringSize - strokeW) / 2;

  const activeSlices = useMemo(
    () => slices.filter((s) => s.count > 0),

    [slices],
  );

  const ringArcs = useMemo(() => {
    if (activeSlices.length <= 1) {
      return [];
    }

    const safeTotal = Math.max(1, totalOrders);

    const padAngle = (strokeW * 0.62) / r;

    let cursorAngle = -Math.PI / 2;

    return activeSlices.map((s) => {
      const sectorSweep = (s.count / safeTotal) * Math.PI * 2;

      const innerSweep = Math.max(0.06, sectorSweep - padAngle * 2);

      const halfPad = (sectorSweep - innerSweep) / 2;

      const a1 = cursorAngle + halfPad;

      const a2 = a1 + innerSweep;

      cursorAngle += sectorSweep;

      const x1 = cx + r * Math.cos(a1);

      const y1 = cy + r * Math.sin(a1);

      const x2 = cx + r * Math.cos(a2);

      const y2 = cy + r * Math.sin(a2);

      const largeArc = innerSweep > Math.PI ? 1 : 0;

      const d = `M ${x1.toFixed(2)} ${y1.toFixed(2)} A ${r} ${r} 0 ${largeArc} 1 ${x2.toFixed(2)} ${y2.toFixed(2)}`;

      return { ...s, d };
    });
  }, [activeSlices, totalOrders, cx, cy, r, strokeW]);

  // Smooth SVG Area Curve from actual loaded orders (oldest -> newest)

  const chronologicalOrders = useMemo(
    () => [...orders].slice(0, 6).reverse(),

    [orders],
  );

  const curveGeometry = useMemo(() => {
    const w = 330;

    const h = 108;

    const padX = 14;

    const padY = 16;

    const list = chronologicalOrders;

    if (list.length === 0) {
      return null;
    }

    const maxPaisa = Math.max(100000, ...list.map((o) => o.total_paisa));

    const points = list.map((o, idx) => {
      const x =
        list.length === 1
          ? w / 2
          : padX + (idx / (list.length - 1)) * (w - padX * 2);

      const y = h - padY - (o.total_paisa / maxPaisa) * (h - padY * 2);

      return { x, y, order: o };
    });

    const firstPt = points[0]!;

    let linePath = `M ${firstPt.x.toFixed(1)} ${firstPt.y.toFixed(1)}`;

    for (let i = 0; i < points.length - 1; i += 1) {
      const curr = points[i]!;

      const next = points[i + 1]!;

      const cx = ((curr.x + next.x) / 2).toFixed(1);

      linePath += ` C ${cx} ${curr.y.toFixed(1)}, ${cx} ${next.y.toFixed(1)}, ${next.x.toFixed(1)} ${next.y.toFixed(1)}`;
    }

    const lastPt = points[points.length - 1]!;

    const areaPath = `${linePath} L ${lastPt.x.toFixed(1)} ${h} L ${firstPt.x.toFixed(1)} ${h} Z`;

    return { w, h, points, linePath, areaPath };
  }, [chronologicalOrders]);

  const activePoint =
    curveGeometry?.points[
      Math.min(
        selectedOrderIdx,
        Math.max(0, (curveGeometry?.points.length ?? 1) - 1),
      )
    ] ?? null;

  return (
    <View style={styles.card}>
      {/* Top Header + Segmented Pill Switch */}

      <View style={[styles.headerRow, isRtl && styles.rowRtl]}>
        <View>
          <Text style={styles.cardTitle}>
            <TranslatedText text={"Live Flow"} />
          </Text>

          <Text style={styles.cardSub}>
            {view === "split"
              ? "Current order states"
              : "Loaded page only · up to 6 order values"}
          </Text>
        </View>

        <View style={styles.segmentTrack}>
          <Pressable
            onPress={() => setView("split")}

            accessibilityRole="tab"

            accessibilityState={{ selected: view === "split" }}

            style={[styles.segBtn, view === "split" && styles.segBtnActive]}
          >
            <Text
              style={[styles.segText, view === "split" && styles.segTextActive]}
            >
              <TranslatedText text={"Pipeline"} />
            </Text>
          </Pressable>

          <Pressable
            onPress={() => setView("curve")}

            accessibilityRole="tab"

            accessibilityState={{ selected: view === "curve" }}

            style={[styles.segBtn, view === "curve" && styles.segBtnActive]}
          >
            <Text
              style={[styles.segText, view === "curve" && styles.segTextActive]}
            >
              <TranslatedText text={"PKR Value"} />
            </Text>
          </Pressable>
        </View>
      </View>

      {view === "split" ? (
        <View style={[styles.splitBody, isRtl && styles.rowRtl]}>
          {/* Multi-Arc SVG Donut Gauge */}

          <View style={styles.donutWrap}>
            <Svg width={ringSize} height={ringSize}>
              <Circle
                cx={cx}

                cy={cy}

                r={r}

                stroke="#F1F3F7"

                strokeWidth={strokeW}

                fill="none"
              />

              {activeSlices.length === 1 && activeSlices[0] ? (
                <Circle
                  cx={cx}

                  cy={cy}

                  r={r}

                  stroke={activeSlices[0].color}

                  strokeWidth={strokeW}

                  fill="none"
                />
              ) : (
                ringArcs.map((arc) => (
                  <Path
                    key={arc.id}

                    d={arc.d}

                    stroke={arc.color}

                    strokeWidth={strokeW}

                    strokeLinecap="round"

                    fill="none"
                  />
                ))
              )}
            </Svg>

            <View pointerEvents="none" style={styles.donutCenter}>
              <Text style={styles.donutTotal}>{totalOrders}</Text>

              <Text style={styles.donutCaption}>
                <TranslatedText text={"Orders"} />
              </Text>
            </View>
          </View>

          {/* Interactive Legend Rows */}

          <View style={styles.legendStack}>
            {slices.map((s) => (
              <Pressable
                key={s.id}

                onPress={() => onSelectFilter(s.id)}

                accessibilityRole="button"

                accessibilityLabel={`${s.label}: ${s.count} orders`}

                style={({ hovered, pressed }) => [
                  styles.legendRow,

                  isRtl && styles.rowRtl,

                  hovered && styles.legendRowHover,

                  pressed && styles.pressed,
                ]}
              >
                <View style={[styles.dotAndLabel, isRtl && styles.rowRtl]}>
                  <View
                    style={[styles.legendDot, { backgroundColor: s.color }]}
                  />

                  <Text style={styles.legendLabel} numberOfLines={1}>
                    {s.label}
                  </Text>
                </View>

                <Text style={styles.legendCount}>{s.count}</Text>
              </Pressable>
            ))}
          </View>
        </View>
      ) : (
        <View style={styles.curveBody}>
          {activePoint ? (
            <View style={[styles.curveInfoBar, isRtl && styles.rowRtl]}>
              <Text style={styles.curveOrderCode}>
                {formatOrderCode(activePoint.order.id)} ·{" "}
                {activePoint.order.payment_status}
              </Text>

              <Text style={styles.curveOrderValue}>
                {formatPkr(activePoint.order.total_paisa)}
              </Text>
            </View>
          ) : null}

          {curveGeometry ? (
            <View style={styles.svgCurveWrap}>
              <View
                style={[styles.chartCanvasWrap, { height: curveGeometry.h }]}
              >
                <Svg
                  width="100%"

                  height={curveGeometry.h}

                  viewBox={`0 0 ${curveGeometry.w} ${curveGeometry.h}`}
                >
                  <Defs>
                    <LinearGradient id="areaGrad" x1="0" y1="0" x2="0" y2="1">
                      <Stop
                        offset="0%"
                        stopColor="#0F1115"
                        stopOpacity="0.16"
                      />

                      <Stop
                        offset="100%"
                        stopColor="#0F1115"
                        stopOpacity="0.0"
                      />
                    </LinearGradient>
                  </Defs>

                  <Line
                    x1="0"

                    y1={curveGeometry.h * 0.35}

                    x2={curveGeometry.w}

                    y2={curveGeometry.h * 0.35}

                    stroke="#EEF0F5"

                    strokeDasharray="4 4"

                    strokeWidth="1"
                  />

                  <Line
                    x1="0"

                    y1={curveGeometry.h * 0.72}

                    x2={curveGeometry.w}

                    y2={curveGeometry.h * 0.72}

                    stroke="#EEF0F5"

                    strokeDasharray="4 4"

                    strokeWidth="1"
                  />

                  <Path d={curveGeometry.areaPath} fill="url(#areaGrad)" />

                  <Path
                    d={curveGeometry.linePath}

                    fill="none"

                    stroke="#0F1115"

                    strokeWidth="2.4"

                    strokeLinecap="round"
                  />

                  {curveGeometry.points.map((pt, idx) => {
                    const isSelected = idx === selectedOrderIdx;

                    const dotColor =
                      pt.order.payment_status === "VERIFIED"
                        ? "#10B981"
                        : pt.order.payment_status === "CONFLICT"
                          ? "#EF4444"
                          : "#F59E0B";

                    return (
                      <Circle
                        key={pt.order.id}

                        cx={pt.x}

                        cy={pt.y}

                        r={isSelected ? 6 : 4.5}

                        fill={dotColor}

                        stroke="#FFFFFF"

                        strokeWidth={2}
                      />
                    );
                  })}
                </Svg>

                {curveGeometry.points.map((pt, idx) => (
                  <Pressable
                    key={`hit-${pt.order.id}`}

                    onPress={() => setSelectedOrderIdx(idx)}

                    accessibilityRole="button"

                    accessibilityLabel={`Select ${pt.order.id}`}

                    style={[
                      styles.pointHitTarget,

                      {
                        left: `${(pt.x / curveGeometry.w) * 100}%`,

                        top: pt.y - 14,
                      },
                    ]}
                  />
                ))}
              </View>

              {/* Tappable Order Chips beneath curve */}

              <View style={styles.curveChipsRow}>
                {curveGeometry.points.map((pt, idx) => {
                  const active = idx === selectedOrderIdx;

                  return (
                    <Pressable
                      key={pt.order.id}

                      onPress={() => setSelectedOrderIdx(idx)}

                      accessibilityRole="button"

                      style={[
                        styles.curveChip,
                        active && styles.curveChipActive,
                      ]}
                    >
                      <Text
                        style={[
                          styles.curveChipText,

                          active && styles.curveChipTextActive,
                        ]}
                      >
                        {formatOrderCode(pt.order.id)}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>
          ) : (
            <Text style={styles.cardSub}>
              <TranslatedText text={"No orders recorded yet."} />
            </Text>
          )}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.surface,

    borderRadius: 20,

    borderWidth: 1,

    borderColor: "#E7E9F0",

    padding: 16,

    gap: 14,
  },

  headerRow: {
    flexDirection: "row",

    alignItems: "center",

    justifyContent: "space-between",

    gap: spacing.xs,
  },

  rowRtl: {
    flexDirection: "row-reverse",
  },

  cardTitle: {
    ...typography.cardTitle,

    fontWeight: "700",

    color: colors.textPrimary,
  },

  cardSub: {
    ...typography.micro,

    color: colors.textSecondary,

    marginTop: 1,
  },

  segmentTrack: {
    flexDirection: "row",

    backgroundColor: colors.tray,

    borderRadius: radius.pill,

    padding: 3,

    gap: 2,
  },

  segBtn: {
    paddingHorizontal: 10,

    minHeight: 44,

    paddingVertical: 8,

    borderRadius: radius.pill,
  },

  segBtnActive: {
    backgroundColor: colors.surface,

    borderWidth: 1,

    borderColor: colors.border,
  },

  segText: {
    ...typography.micro,

    color: colors.textSecondary,

    fontWeight: "600",
  },

  segTextActive: {
    color: colors.ink,

    fontWeight: "700",
  },

  splitBody: {
    flexDirection: "row",

    alignItems: "center",

    gap: 16,
  },

  donutWrap: {
    width: 104,

    height: 104,

    alignItems: "center",

    justifyContent: "center",

    position: "relative",
  },

  donutCenter: {
    position: "absolute",

    alignItems: "center",

    justifyContent: "center",
  },

  donutTotal: {
    fontSize: 18,

    lineHeight: 24,

    fontWeight: "700",

    color: colors.textPrimary,
  },

  donutCaption: {
    fontSize: 11,

    lineHeight: 16,

    fontWeight: "600",

    color: colors.textSecondary,
  },

  legendStack: {
    flex: 1,

    gap: 4,
  },

  legendRow: {
    flexDirection: "row",

    alignItems: "center",

    justifyContent: "space-between",

    minHeight: 44,

    paddingVertical: 8,

    paddingHorizontal: 8,

    borderRadius: 10,
  },

  legendRowHover: {
    backgroundColor: colors.tray,
  },

  dotAndLabel: {
    flexDirection: "row",

    alignItems: "center",

    gap: 8,

    flex: 1,
  },

  legendDot: {
    width: 8,

    height: 8,

    borderRadius: 4,
  },

  legendLabel: {
    ...typography.caption,

    color: colors.textSecondary,

    fontWeight: "500",

    flexShrink: 1,
  },

  legendCount: {
    ...typography.caption,

    fontWeight: "700",

    color: colors.textPrimary,
  },

  curveBody: {
    gap: 8,
  },

  curveInfoBar: {
    flexDirection: "row",

    alignItems: "center",

    justifyContent: "space-between",

    backgroundColor: colors.tray,

    borderRadius: 12,

    paddingHorizontal: 12,

    paddingVertical: 7,
  },

  curveOrderCode: {
    ...typography.caption,

    fontWeight: "600",

    color: colors.textSecondary,
  },

  curveOrderValue: {
    ...typography.cardTitle,

    fontWeight: "700",

    color: colors.textPrimary,
  },

  svgCurveWrap: {
    gap: 6,
  },

  chartCanvasWrap: {
    position: "relative",

    width: "100%",
  },

  pointHitTarget: {
    position: "absolute",

    width: 28,

    height: 28,

    marginLeft: -14,

    borderRadius: 14,
  },

  curveChipsRow: {
    flexWrap: "wrap",
    flexDirection: "row",

    justifyContent: "space-between",

    gap: 4,
  },

  curveChip: {
    paddingHorizontal: 7,

    minHeight: 44,

    justifyContent: "center",

    paddingVertical: 8,

    borderRadius: radius.pill,

    backgroundColor: colors.tray,
  },

  curveChipActive: {
    backgroundColor: colors.ink,
  },

  curveChipText: {
    fontSize: 11,

    fontWeight: "600",

    color: colors.textSecondary,
  },

  curveChipTextActive: {
    color: colors.textOnPrimary,
  },

  pressed: {
    opacity: 0.78,
  },
});
