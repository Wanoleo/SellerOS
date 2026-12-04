import { TranslatedText } from "../components/translated-text";
import { useState, type FormEvent } from "react";
import type { GraphView } from "../lib/contracts";
import { useResource } from "../lib/resource";
import { useLanguage } from "../lib/i18n";
import { previewGraph } from "../lib/fixtures";
import { Empty, PageHeader, ResourceState } from "../components/common";
import { EvidenceMap } from "../components/evidence-map";
import { Button } from "../components/ui/button";

function Result({ reference }: { reference: string }) {
  const result = useResource<GraphView>(
    `/graph?txn_id=${encodeURIComponent(reference)}`,
    previewGraph,
  );
  return (
    <ResourceState
      loading={result.loading}
      error={result.error}
      retry={result.refresh}
    >
      {result.data ? (
        result.data.nodes.length === 0 &&
        result.data.explanations.length === 0 ? (
          <Empty text="No records yet" />
        ) : (
          <>
            {result.data.explanations.map((text, index) => (
              <p className="finding" key={index}>
                {text}
              </p>
            ))}
            <EvidenceMap graph={result.data} />
          </>
        )
      ) : null}
    </ResourceState>
  );
}
export function EvidenceExplorer() {
  const { t } = useLanguage();
  const [input, setInput] = useState("");
  const [reference, setReference] = useState("");
  function search(event: FormEvent) {
    event.preventDefault();
    setReference(input.trim());
  }
  return (
    <div className="page">
      <PageHeader
        title={t("Evidence explorer")}
        subtitle="Find related claims and orders within your workspace."
      />
      <section className="surface detail-section">
        <form onSubmit={search} className="form-stack">
          <label>
            <TranslatedText text={"Transaction reference"} />
            <input
              required
              maxLength={128}
              value={input}
              onChange={(event) => setInput(event.target.value)}
            />
          </label>
          <Button>{t("Search connected evidence")}</Button>
        </form>
      </section>
      {reference && (
        <section className="surface detail-section">
          <Result key={reference} reference={reference} />
        </section>
      )}
    </div>
  );
}
