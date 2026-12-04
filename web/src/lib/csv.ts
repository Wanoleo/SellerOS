export type CsvPreview = { headers: string[]; rows: string[][] };

/** Structural preview only. Backend normalization/validation remains authoritative. */
export function previewCsv(source: string): CsvPreview {
  if (new TextEncoder().encode(source).length > 262144 || source.includes("\0"))
    throw new Error("CSV must be valid text no larger than 256 KiB.");
  const text = source.replace(/^\uFEFF/, "");
  const records: string[][] = [];
  let row: string[] = [],
    cell = "",
    quoted = false,
    endedQuote = false;
  function pushCell() {
    row.push(cell);
    cell = "";
    endedQuote = false;
  }
  function pushRow() {
    pushCell();
    if (row.some((v) => v.trim())) records.push(row);
    row = [];
    if (records.length > 101)
      throw new Error("CSV supports at most 100 records.");
  }
  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    if (quoted) {
      if (char === '"') {
        if (text[i + 1] === '"') {
          cell += '"';
          i++;
        } else {
          quoted = false;
          endedQuote = true;
        }
      } else cell += char;
    } else if (char === '"' && !cell && !endedQuote) quoted = true;
    else if (char === ",") pushCell();
    else if (char === "\r" || char === "\n") {
      if (char === "\r" && text[i + 1] === "\n") i++;
      pushRow();
    } else {
      if (endedQuote || char === '"')
        throw new Error("Malformed quoted CSV cell.");
      cell += char;
    }
  }
  if (quoted) throw new Error("CSV has an unclosed quoted cell.");
  if (cell || row.length || endedQuote) pushRow();
  const headers = records.shift();
  if (!headers || headers.length < 3 || headers.length > 32)
    throw new Error("CSV needs between 3 and 32 columns.");
  const aliases: Record<string, string> = {
    transactionid: "reference",
    txnid: "reference",
    reference: "reference",
    transactionreference: "reference",
    amount: "amount",
    credit: "amount",
    creditamount: "amount",
    timestamp: "timestamp",
    datetime: "timestamp",
    date: "timestamp",
    senderlast4: "last4",
    last4: "last4",
    direction: "direction",
    type: "direction",
  };
  const columns = headers.map((value) => {
    const name = value.toLowerCase().replace(/[ _-]/g, "");
    return aliases[name] ?? `ignored:${name}`;
  });
  if (
    new Set(columns).size !== columns.length ||
    !["reference", "amount", "timestamp"].every((c) => columns.includes(c))
  )
    throw new Error(
      "Unique reference, amount and timestamp columns are required.",
    );
  if (!records.length) throw new Error("CSV has no records.");
  if (records.some((cells) => cells.length !== headers.length))
    throw new Error(
      "Some rows have a different number of columns. Fix them before import.",
    );
  return { headers, rows: records };
}
