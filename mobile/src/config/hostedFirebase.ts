/** Public Firebase client configuration, fetched from this project's Hosting origin. */
export async function loadHostedFirebaseConfig(
  projectId: string,
  authDomain: string,
) {
  if (
    !/^[a-z][a-z0-9-]{4,28}[a-z0-9]$/.test(projectId) ||
    authDomain !== `${projectId}.firebaseapp.com`
  )
    throw new Error("Invalid Firebase project configuration.");
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10_000);
  try {
    const response = await fetch(
      `https://${projectId}.web.app/__/firebase/init.json`,
      { credentials: "omit", signal: controller.signal },
    );
    if (!response.ok)
      throw new Error("Public Firebase configuration is unavailable.");
    const data: unknown = await response.json();
    if (
      !data ||
      typeof data !== "object" ||
      !("apiKey" in data) ||
      typeof data.apiKey !== "string" ||
      !data.apiKey.trim() ||
      !("projectId" in data) ||
      data.projectId !== projectId ||
      !("authDomain" in data) ||
      data.authDomain !== authDomain
    )
      throw new Error("Firebase configuration does not match this build.");
    return { apiKey: data.apiKey, projectId, authDomain };
  } finally {
    clearTimeout(timer);
  }
}
