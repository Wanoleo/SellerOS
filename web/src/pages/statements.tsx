import { useLanguage } from "../lib/i18n";
import { TranslatedText } from "../components/translated-text";
import { useRef, useState, type ChangeEvent } from "react";
import { FileText, Upload } from "lucide-react";
import type { StatementImportView } from "../lib/contracts";
import { previewCsv, type CsvPreview } from "../lib/csv";
import { useResource } from "../lib/resource";
import { useSession } from "../lib/session";
import { useOnline } from "../lib/online";
import { errorMessage } from "../lib/api";
import {
  Empty,
  PageHeader,
  Pagination,
  ResourceState,
} from "../components/common";
import { Button } from "../components/ui/button";
import { MerchantMessage } from "../components/merchant-message";

const emptyImports: StatementImportView[] = [];
export function Statements() {
  const { t } = useLanguage();

  const fileSelection = useRef(0);
  const { session } = useSession();
  const online = useOnline();
  const [cursor, setCursor] = useState<string | null>(null);
  const history = useResource<StatementImportView[]>(
    `/statements?limit=20${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`,
    emptyImports,
  );
  const [source, setSource] = useState("");
  const [preview, setPreview] = useState<CsvPreview>();
  const [confirmed, setConfirmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<StatementImportView>();
  async function choose(event: ChangeEvent<HTMLInputElement>) {
    const selection = ++fileSelection.current;
    const file = event.target.files?.[0];
    setError("");
    setPreview(undefined);
    setSource("");
    setConfirmed(false);
    setResult(undefined);
    if (!file) return;
    try {
      if (file.size > 262144) throw new Error("CSV exceeds 256 KiB.");
      const text = new TextDecoder("utf-8", { fatal: true }).decode(
        await file.arrayBuffer(),
      );
      if (selection !== fileSelection.current) return;
      setPreview(previewCsv(text));
      setSource(text);
    } catch (e) {
      setError(errorMessage(e));
    }
  }
  async function submit() {
    if (!session?.api || !preview || !confirmed || busy || !online) return;
    setBusy(true);
    setError("");
    try {
      const response = await session.api.request<StatementImportView>(
        "/statements/import",
        { method: "POST", body: { source: "csv", csv_text: source } },
      );
      setResult(response);
      setPreview(undefined);
      setSource("");
      setConfirmed(false);
      history.refresh();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="page">
      <PageHeader
        title={t("Bank records")}
        subtitle="Upload your bank or wallet records to check customer payments."
      />
      <div className="info-banner">
        <FileText size={22} />
        <p>
          <TranslatedText
            text={
              "Upload the merchant's own statement, never a customer's screenshot. CSV values are previewed locally and validated by the server on confirmation. This does not automatically approve dispatch."
            }
          />
        </p>
      </div>
      <section className="surface detail-section">
        <h2>
          <TranslatedText text={"Import a statement"} />
        </h2>
        <p className="muted">
          <TranslatedText
            text={
              "Required columns: reference, amount (PKR), timestamp (ISO with timezone). Optional: sender_last4 and direction. Maximum 100 records / 256 KiB."
            }
          />
        </p>
        <label className="upload-label">
          <Upload size={19} />
          <span>
            <TranslatedText text={"Choose UTF-8 CSV"} />
            <input
              type="file"
              accept=".csv,text/csv"
              onChange={choose}
              disabled={busy || !!session?.preview}
            />
          </span>
        </label>
        {session?.preview && (
          <p className="muted">
            <TranslatedText
              text={
                "Read-only synthetic preview. Sign in to import merchant records."
              }
            />
          </p>
        )}
        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
        {preview && (
          <>
            <h3 className="spaced">
              <TranslatedText text={"Preview ·"} trailing />
              {preview.rows.length} <TranslatedText text={"rows"} leading />
            </h3>
            <p className="muted">
              <TranslatedText
                text={
                  "Structural preview only. Invalid financial values or duplicates can be rejected/skipped by the server. Review the result after import."
                }
              />
            </p>
            <div className="table-scroll">
              <table>
                <thead>
                  <tr>
                    {preview.headers.map((header, i) => (
                      <th key={i}>{header}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {preview.rows.map((row, i) => (
                    <tr key={i}>
                      {row.map((cell, j) => (
                        <td key={j}>{cell}</td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <label className="checkbox-label">
              <input
                type="checkbox"
                checked={confirmed}
                onChange={(e) => setConfirmed(e.target.checked)}
                disabled={busy}
              />
              <TranslatedText
                text={
                  "I confirm these are merchant-provided records and authorize importing this exact file."
                }
              />
            </label>
            <Button disabled={!confirmed || busy || !online} onClick={submit}>
              {busy ? "Importing…" : "Confirm merchant import"}
            </Button>
          </>
        )}
        {result && (
          <div className="import-result" role="status">
            <h3>
              <TranslatedText text={"Server import result"} />
            </h3>
            <p>
              {result.imported_rows}{" "}
              <TranslatedText text={"imported ·"} leading trailing />
              {result.duplicate_rows}{" "}
              <TranslatedText text={"duplicates ·"} trailing />
              {result.row_errors.length}{" "}
              <TranslatedText text={"rejected rows"} leading />
            </p>
            {result.row_errors.map((row, i) => (
              <p key={i}>
                <TranslatedText text={"Row"} trailing />
                {row.row}: {row.code}
              </p>
            ))}
          </div>
        )}
      </section>
      <MerchantMessage imported={history.refresh} />
      <section className="surface detail-section">
        <h2>
          <TranslatedText text={"Import history"} />
        </h2>
        <ResourceState
          loading={history.loading}
          error={history.error}
          retry={history.refresh}
        >
          {history.data?.length ? (
            history.data.map((record) => (
              <div className="audit-row" key={record.id}>
                <FileText size={19} />
                <div>
                  <strong>{record.id}</strong>
                  <p>
                    {record.source} · {record.status}
                  </p>
                </div>
                <span>
                  {record.imported_rows}{" "}
                  <TranslatedText text={"imported rows"} leading />
                </span>
              </div>
            ))
          ) : (
            <Empty />
          )}
        </ResourceState>
        <Pagination
          cursor={cursor}
          next={history.data?.length === 20 ? history.data.at(-1)?.id : null}
          onChange={setCursor}
        />
      </section>
    </div>
  );
}
