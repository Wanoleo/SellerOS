type HostedFirebaseConfig = {
  apiKey: string;
  projectId: string;
  authDomain: string;
};

export async function loadHostedFirebaseConfig(
  projectId: string,
  authDomain: string,
): Promise<HostedFirebaseConfig> {
  const response = await fetch("/__/firebase/init.json", {
    credentials: "omit",
    signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok)
    throw new Error("Firebase Hosting configuration unavailable.");
  const data: unknown = await response.json();
  if (
    !data ||
    typeof data !== "object" ||
    !("projectId" in data) ||
    data.projectId !== projectId ||
    !("authDomain" in data) ||
    data.authDomain !== authDomain ||
    !("apiKey" in data) ||
    typeof data.apiKey !== "string" ||
    !data.apiKey.trim()
  ) {
    throw new Error("Firebase Hosting configuration does not match this app.");
  }
  return { projectId, authDomain, apiKey: data.apiKey };
}
