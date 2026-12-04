/** Reject credential-bearing URLs and cleartext public hosts before obtaining a token. */
export function validateApiOrigin(
  value: string,
  allowLocalHttp: boolean,
): string {
  const url = new URL(value.trim());
  const host = url.hostname.toLowerCase();
  const privateHost =
    host === "localhost" ||
    host === "127.0.0.1" ||
    host === "[::1]" ||
    host === "10.0.2.2" ||
    /^10\.\d+\.\d+\.\d+$/.test(host) ||
    /^192\.168\.\d+\.\d+$/.test(host) ||
    /^172\.(1[6-9]|2\d|3[01])\.\d+\.\d+$/.test(host);
  if (
    url.username ||
    url.password ||
    url.search ||
    url.hash ||
    url.pathname !== "/" ||
    (url.protocol !== "https:" &&
      !(allowLocalHttp && privateHost && url.protocol === "http:"))
  )
    throw new Error(
      "API must be an HTTPS origin, or a private development server.",
    );
  return url.origin;
}
