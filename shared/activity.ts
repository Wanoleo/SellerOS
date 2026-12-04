export interface AuditView {
  id: string;
  actor_id: string;
  action: string;
  target_id: string;
  created_at: string;
  sequence: number;
  correlation_id?: string | null;
  request_id?: string | null;
  run_id?: string | null;
  before_hash?: string | null;
  after_hash?: string | null;
}

export function parseAuditFrame(frame: string): AuditView | null {
  if (frame.length > 65_536)
    throw new Error("Activity event exceeds the supported size.");
  const lines = frame.split(/\r?\n/);
  if (!lines.includes("event: audit")) return null;
  const raw: unknown = JSON.parse(
    lines
      .filter((line) => line.startsWith("data:"))
      .map((line) => line.slice(5).trimStart())
      .join("\n"),
  );
  if (!raw || typeof raw !== "object")
    throw new Error("Invalid activity event.");
  const value = raw as Record<string, unknown>;
  for (const key of ["id", "actor_id", "action", "target_id", "created_at"])
    if (typeof value[key] !== "string" || value[key].length > 1024)
      throw new Error("Invalid activity event.");
  if (
    !Number.isSafeInteger(value.sequence) ||
    Number(value.sequence) < 1 ||
    !Number.isFinite(Date.parse(String(value.created_at)))
  )
    throw new Error("Invalid activity cursor.");
  const id = lines
    .find((line) => line.startsWith("id:"))
    ?.slice(3)
    .trim();
  if (id !== String(value.sequence))
    throw new Error("Activity cursor mismatch.");
  return {
    id: String(value.id),
    actor_id: String(value.actor_id),
    action: String(value.action),
    target_id: String(value.target_id),
    created_at: String(value.created_at),
    sequence: Number(value.sequence),
    ...Object.fromEntries(
      [
        "correlation_id",
        "request_id",
        "run_id",
        "before_hash",
        "after_hash",
      ].map((key) => [
        key,
        typeof value[key] === "string" && value[key].length <= 128
          ? value[key]
          : null,
      ]),
    ),
  };
}
