import type { AuditView } from "./contracts";
import { parseAuditFrame } from "./activity-stream.ts";

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly requestId: string;
  constructor(status: number, code: string, message: string, requestId = "") {
    super(message);
    this.status = status;
    this.code = code;
    this.requestId = requestId;
  }
}

export class ApiClient {
  private keys = new Map<string, string>();
  private origin: string;
  readonly seller: string;
  private token: () => Promise<string>;
  constructor(origin: string, seller: string, token: () => Promise<string>) {
    this.origin = origin;
    this.seller = seller;
    this.token = token;
  }
  async watchActivity(
    after: number,
    signal: AbortSignal,
    receive: (event: AuditView) => void,
    connected?: () => void,
  ): Promise<void> {
    if (!Number.isSafeInteger(after) || after < 0)
      throw new Error("Invalid activity cursor");
    const response = await fetch(
      `${this.origin}/sellers/${encodeURIComponent(this.seller)}/feed?after=${after}`,
      {
        headers: {
          Authorization: `Bearer ${await this.token()}`,
          Accept: "text/event-stream",
        },
        signal,
        cache: "no-store",
        redirect: "error",
      },
    );
    if (!response.ok)
      throw new ApiError(
        response.status,
        "feed_unavailable",
        "Live activity is unavailable. History remains available below.",
      );
    if (
      !response.body ||
      !response.headers.get("content-type")?.includes("text/event-stream")
    )
      throw new Error("Invalid activity response.");
    if (!signal.aborted) connected?.();
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";
    try {
      while (!signal.aborted) {
        const chunk = await reader.read();
        if (chunk.done) break;
        buffer += decoder.decode(chunk.value, { stream: true });
        if (buffer.length > 131_072)
          throw new Error("Activity buffer exceeds the supported size.");
        let separator: RegExpExecArray | null;
        while ((separator = /\r?\n\r?\n/.exec(buffer))) {
          const event = parseAuditFrame(buffer.slice(0, separator.index));
          buffer = buffer.slice(separator.index + separator[0].length);
          if (event && !signal.aborted) receive(event);
        }
      }
    } finally {
      await reader.cancel().catch(() => undefined);
      reader.releaseLock();
    }
  }
  async request<T>(
    path: string,
    options: {
      method?: string;
      body?: unknown;
      binary?: Blob;
      response?: "json" | "blob";
      signal?: AbortSignal;
    } = {},
  ): Promise<T> {
    let decodedPath: string;
    try {
      decodedPath = decodeURIComponent(path.split("?", 1)[0] ?? "");
    } catch {
      throw new Error("Invalid seller API path");
    }
    if (
      !path.startsWith("/") ||
      decodedPath.startsWith("//") ||
      decodedPath.includes("..") ||
      decodedPath.split("/").includes(".") ||
      decodedPath.includes("\\") ||
      /%[0-9a-f]{2}/i.test(decodedPath) ||
      path.includes("#") ||
      [...path].some(
        (char) => char.charCodeAt(0) <= 32 || char.charCodeAt(0) === 127,
      ) ||
      [...decodedPath].some(
        (char) => char.charCodeAt(0) < 32 || char.charCodeAt(0) === 127,
      )
    )
      throw new Error("Invalid seller API path");
    const method = options.method ?? "GET";
    if (options.binary && options.body !== undefined)
      throw new Error("Choose a JSON or binary request body.");
    const body =
      options.binary ??
      (options.body === undefined ? undefined : JSON.stringify(options.body));
    const digest = options.binary
      ? Array.from(
          new Uint8Array(
            await crypto.subtle.digest(
              "SHA-256",
              await options.binary.arrayBuffer(),
            ),
          ),
        )
          .map((b) => b.toString(16).padStart(2, "0"))
          .join("")
      : (body ?? "");
    const fingerprint = `${method}:${path}:${options.binary?.type ?? "json"}:${digest}`;
    const headers: Record<string, string> = {
      Authorization: `Bearer ${await this.token()}`,
    };
    if (method !== "GET") {
      if (typeof navigator !== "undefined" && navigator.onLine === false)
        throw new ApiError(
          0,
          "offline",
          "Reconnect before submitting an action.",
        );
      const key = this.keys.get(fingerprint) ?? crypto.randomUUID();
      this.keys.set(fingerprint, key);
      headers["Idempotency-Key"] = key;
    }
    if (body !== undefined)
      headers["Content-Type"] = options.binary
        ? options.binary.type
        : "application/json";
    const controller = new AbortController();
    const relay = () => controller.abort();
    options.signal?.addEventListener("abort", relay, { once: true });
    if (options.signal?.aborted) controller.abort();
    const timeout = setTimeout(() => controller.abort(), 15_000);
    try {
      const response = await fetch(
        `${this.origin}/sellers/${encodeURIComponent(this.seller)}${path}`,
        {
          method,
          headers,
          body,
          signal: controller.signal,
          cache: "no-store",
          redirect: "error",
        },
      );
      if (!response.ok) {
        if (
          response.status >= 400 &&
          response.status < 500 &&
          ![408, 429].includes(response.status)
        )
          this.keys.delete(fingerprint);
        // Proxies may return HTML, an empty body, or null. Keep the HTTP status
        // and retry semantics; never expose raw gateway diagnostics to the UI.
        const data: unknown = await response.json().catch(() => null);
        const error =
          data && typeof data === "object"
            ? (data as Record<string, unknown>)
            : {};
        throw new ApiError(
          response.status,
          typeof error.code === "string" ? error.code : "request_failed",
          typeof error.message === "string"
            ? error.message
            : "The request could not be completed.",
          typeof error.request_id === "string"
            ? error.request_id
            : (response.headers.get("X-Request-ID") ?? ""),
        );
      }
      const data: unknown =
        response.status === 204 || response.status === 205
          ? undefined
          : options.response === "blob"
            ? await response.blob()
            : await response.json();
      this.keys.delete(fingerprint);
      return data as T;
    } catch (error) {
      if (error instanceof ApiError) throw error;
      throw new ApiError(
        0,
        "network_error",
        method === "GET"
          ? "Unable to reach SellerOS. Check your connection and retry."
          : "No confirmed response. Refresh the record, then retry the same action if needed; its retry key has been retained.",
      );
    } finally {
      clearTimeout(timeout);
      options.signal?.removeEventListener("abort", relay);
    }
  }
}

export function errorMessage(error: unknown): string {
  if (error instanceof ApiError)
    return `${error.status === 409 ? "This record changed. Refresh before taking another action. " : ""}${error.message}${error.requestId ? ` · Request ${error.requestId}` : ""}`;
  return error instanceof Error
    ? error.message
    : "Something went wrong. Please retry.";
}

export function isAmbiguous(error: unknown): boolean {
  return (
    error instanceof ApiError &&
    (error.status === 0 ||
      error.status === 408 ||
      error.status === 429 ||
      error.status >= 500)
  );
}
