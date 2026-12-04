import { TranslatedText } from "./translated-text";
import { useMemo, useState } from "react";
import type { GraphView } from "../lib/contracts";
import { useLanguage } from "../lib/i18n";

export function EvidenceMap({ graph }: { graph: GraphView }) {
  const { t } = useLanguage();
  const [selected, setSelected] = useState<string>();
  const [search, setSearch] = useState("");
  const [zoom, setZoom] = useState(1);
  const nodes = useMemo(
    () =>
      graph.nodes
        .filter((node) =>
          `${node.label} ${node.kind} ${node.ref_id}`
            .toLowerCase()
            .includes(search.toLowerCase()),
        )
        .slice(0, 80),
    [graph.nodes, search],
  );
  const positions = new Map(
    nodes.map((node, index) => [
      node.id,
      { x: 120 + (index % 4) * 240, y: 48 + Math.floor(index / 4) * 100 },
    ]),
  );
  const related = new Set(
    graph.edges
      .filter((edge) => edge.from_id === selected || edge.to_id === selected)
      .flatMap((edge) => [edge.from_id, edge.to_id]),
  );
  const detail = graph.nodes.find((node) => node.id === selected);
  const edges = graph.edges.filter(
    (edge) => positions.has(edge.from_id) && positions.has(edge.to_id),
  );
  const height = Math.max(150, Math.ceil(nodes.length / 4) * 100);
  return (
    <section
      aria-label={t("Interactive evidence graph")}
      className="evidence-map"
    >
      <h3>{t("Connected evidence")}</h3>
      <div className="form-grid">
        <label>
          {t("Find evidence")}
          <input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder={t("Type, label or identifier")}
          />
        </label>
        <label>
          {t("Graph zoom")}
          <input
            aria-label={t("Graph zoom")}
            type="range"
            min="0.75"
            max="2"
            step="0.25"
            value={zoom}
            onChange={(event) => setZoom(Number(event.target.value))}
          />
        </label>
      </div>
      <p className="muted">
        {nodes.length} of {graph.nodes.length}{" "}
        <TranslatedText
          text={
            "nodes displayed. Select a node to inspect its facts and relationships. Search narrows the view; at most 80 nodes are drawn."
          }
          leading
        />
      </p>
      {nodes.length === 0 ? (
        <p role="status" className="muted">
          {t("No evidence nodes match this search.")}
        </p>
      ) : (
        <div
          style={{
            overflow: "auto",
            maxHeight: 540,
            border: "1px solid var(--border, #d9dce3)",
            borderRadius: 12,
          }}
        >
          <svg
            width={960 * zoom}
            height={height * zoom}
            viewBox={`0 0 960 ${height}`}
            role="group"
            aria-label={t("Payment evidence connections")}
          >
            <title>
              <TranslatedText
                text={
                  "Evidence nodes and factual relationships; select a node for details"
                }
              />
            </title>
            {edges.map((edge) => {
              const a = positions.get(edge.from_id)!,
                b = positions.get(edge.to_id)!;
              return (
                <line
                  key={edge.id}
                  x1={a.x}
                  y1={a.y}
                  x2={b.x}
                  y2={b.y}
                  stroke={
                    selected &&
                    related.has(edge.from_id) &&
                    related.has(edge.to_id)
                      ? "#f07b35"
                      : "#a6a8b8"
                  }
                  strokeWidth={
                    selected &&
                    (edge.from_id === selected || edge.to_id === selected)
                      ? 3
                      : 1
                  }
                  opacity={
                    selected &&
                    edge.from_id !== selected &&
                    edge.to_id !== selected
                      ? 0.15
                      : 0.65
                  }
                >
                  <title>{edge.kind}</title>
                </line>
              );
            })}
            {nodes.map((node) => {
              const pos = positions.get(node.id)!;
              return (
                <g
                  key={node.id}
                  role="button"
                  tabIndex={0}
                  aria-label={`${node.kind}: ${node.label}`}
                  aria-pressed={selected === node.id}
                  onClick={() => setSelected(node.id)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter" || event.key === " ") {
                      event.preventDefault();
                      setSelected(node.id);
                    }
                  }}
                  style={{
                    cursor: "pointer",
                    opacity:
                      selected && !related.has(node.id) && selected !== node.id
                        ? 0.5
                        : 1,
                  }}
                >
                  <rect
                    x={pos.x - 105}
                    y={pos.y - 28}
                    width={210}
                    height={56}
                    rx={10}
                    fill={selected === node.id ? "#f07b35" : "#222535"}
                    stroke={selected === node.id ? "#ad4c0e" : "#74728c"}
                    strokeWidth={2}
                  />
                  <text
                    x={pos.x}
                    y={pos.y - 4}
                    textAnchor="middle"
                    fill="#ffffff"
                    fontSize={12}
                  >
                    {node.label.slice(0, 27)}
                  </text>
                  <text
                    x={pos.x}
                    y={pos.y + 15}
                    textAnchor="middle"
                    fill="#e0dfe8"
                    fontSize={10}
                  >
                    {node.kind} · {node.source}
                  </text>
                </g>
              );
            })}
          </svg>
        </div>
      )}
      {detail && (
        <div className="surface detail-section" aria-live="polite">
          <h3>{detail.label}</h3>
          <p>
            {detail.kind} · {detail.source} ·{" "}
            <time dateTime={detail.ts}>
              {new Date(detail.ts).toLocaleString()}
            </time>
          </p>
          <dl>
            {Object.entries(detail.data).map(([key, value]) => (
              <div key={key}>
                <dt>{key.replaceAll("_", " ")}</dt>
                <dd>
                  <bdi>{String(value ?? "Unknown")}</bdi>
                </dd>
              </div>
            ))}
          </dl>
          <h4>
            <TranslatedText text={"Relationships"} />
          </h4>
          <ul>
            {graph.edges
              .filter(
                (edge) =>
                  edge.from_id === detail.id || edge.to_id === detail.id,
              )
              .map((edge) => (
                <li key={edge.id}>
                  {edge.kind.replaceAll("_", " ")} — {edge.basis} ({edge.source}
                  )
                </li>
              ))}
          </ul>
        </div>
      )}
    </section>
  );
}
