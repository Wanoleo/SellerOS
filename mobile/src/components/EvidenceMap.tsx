import { useI18n } from "../i18n/context";
import { TranslatedText } from "./TranslatedText";
import { useState } from "react";
import { Pressable, ScrollView, Text, TextInput, View } from "react-native";
import Svg, { Circle, Line, Text as SvgText } from "react-native-svg";
import type { GraphView } from "../api/types";
import { colors } from "../theme/tokens";

export function EvidenceMap({ graph }: { graph: GraphView }) {
  const { copy } = useI18n();

  const [selected, setSelected] = useState("");
  const [search, setSearch] = useState("");
  const nodes = graph.nodes.slice(0, 80);
  const positions = new Map(
    nodes.map((node, i) => [
      node.id,
      { x: 80 + (i % 4) * 150, y: 50 + Math.floor(i / 4) * 100 },
    ]),
  );
  const edges = graph.edges.filter(
    (edge) => positions.has(edge.from_id) && positions.has(edge.to_id),
  );
  const node = nodes.find((item) => item.id === selected);
  const height = Math.max(150, Math.ceil(nodes.length / 4) * 100);
  const matches = nodes.filter((item) =>
    `${item.id} ${item.kind} ${item.source}`
      .toLowerCase()
      .includes(search.toLowerCase()),
  );
  return (
    <View style={{ gap: 10 }}>
      <Text style={{ color: colors.textPrimary, fontWeight: "700" }}>
        <TranslatedText text={"Evidence relationships"} />
      </Text>
      <Text style={{ color: colors.textSecondary }}>
        <TranslatedText text={"Showing"} trailing />
        {nodes.length} of {graph.nodes.length}{" "}
        <TranslatedText
          text={
            "nodes. Use the list below to inspect source and time. The map can be scrolled."
          }
          leading
        />
      </Text>
      <ScrollView horizontal style={{ maxHeight: 320 }}>
        <ScrollView style={{ height: 320 }}>
          <Svg
            width={620}
            height={height}
            accessibilityLabel={copy("Evidence relationship map")}
          >
            {edges.map((edge) => {
              const a = positions.get(edge.from_id)!;
              const b = positions.get(edge.to_id)!;
              return (
                <Line
                  key={edge.id}
                  x1={a.x}
                  y1={a.y}
                  x2={b.x}
                  y2={b.y}
                  stroke={colors.textMuted}
                  strokeWidth={1}
                />
              );
            })}
            {nodes.map((item) => {
              const p = positions.get(item.id)!;
              return (
                <Circle
                  key={item.id}
                  cx={p.x}
                  cy={p.y}
                  r={selected === item.id ? 20 : 15}
                  fill={
                    selected === item.id ? colors.textPrimary : colors.textMuted
                  }
                  onPress={() => setSelected(item.id)}
                />
              );
            })}
            {nodes.map((item) => {
              const p = positions.get(item.id)!;
              return (
                <SvgText
                  key={item.id}
                  x={p.x}
                  y={p.y + 34}
                  textAnchor="middle"
                  fontSize={11}
                  fill={colors.textPrimary}
                >
                  {item.kind.slice(0, 20)}
                </SvgText>
              );
            })}
          </Svg>
        </ScrollView>
      </ScrollView>
      <TextInput
        accessibilityLabel={copy("Find an evidence node")}
        placeholder={copy("Find kind, identifier or source")}
        placeholderTextColor={colors.textMuted}
        style={{ minHeight: 44, padding: 10, color: colors.textPrimary }}
        value={search}
        onChangeText={setSearch}
        maxLength={128}
      />
      <ScrollView style={{ maxHeight: 220 }}>
        {matches.map((item) => (
          <Pressable
            key={item.id}
            accessibilityRole="button"
            accessibilityState={{ selected: selected === item.id }}
            onPress={() => setSelected(item.id)}
            style={{ minHeight: 44, padding: 10 }}
          >
            <Text style={{ color: colors.textPrimary }}>
              {item.kind} · {item.id.slice(0, 12)}
            </Text>
          </Pressable>
        ))}
      </ScrollView>
      {node && (
        <View style={{ gap: 8 }}>
          <Text selectable style={{ color: colors.textPrimary }}>
            {node.kind}: {node.id}
          </Text>
          <Text style={{ color: colors.textSecondary }}>
            <TranslatedText text={"Source:"} trailing />
            {node.source} · {node.ts}
          </Text>
          {graph.edges
            .filter(
              (edge) => edge.from_id === node.id || edge.to_id === node.id,
            )
            .map((edge) => (
              <Text
                selectable
                key={edge.id}
                style={{ color: colors.textSecondary }}
              >
                {edge.kind} · {edge.source} · {edge.ts}
                {"\n"}
                {edge.from_id} → {edge.to_id}
              </Text>
            ))}
        </View>
      )}
      {graph.explanations.map((text, index) => (
        <Text key={index} style={{ color: colors.textSecondary }}>
          {text}
        </Text>
      ))}
    </View>
  );
}
