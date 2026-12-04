import { afterEach, describe, expect, it, vi } from "vitest";
import { loadHostedFirebaseConfig } from "../lib/firebase-config";

const project = "selleros-test-project";
const domain = `${project}.firebaseapp.com`;

afterEach(() => vi.unstubAllGlobals());

describe("hosted Firebase configuration", () => {
  it("loads the same-origin configuration for the expected project", async () => {
    const fetcher = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        projectId: project,
        authDomain: domain,
        apiKey: "public-test-config",
      }),
    });
    vi.stubGlobal("fetch", fetcher);
    await expect(loadHostedFirebaseConfig(project, domain)).resolves.toEqual({
      projectId: project,
      authDomain: domain,
      apiKey: "public-test-config",
    });
    expect(fetcher).toHaveBeenCalledWith(
      "/__/firebase/init.json",
      expect.objectContaining({ credentials: "omit" }),
    );
  });

  it.each([
    {
      projectId: "another-project",
      authDomain: domain,
      apiKey: "public-test-config",
    },
    {
      projectId: project,
      authDomain: "another-project.firebaseapp.com",
      apiKey: "public-test-config",
    },
    { projectId: project, authDomain: domain },
    null,
  ])("rejects missing or foreign project configuration", async (body) => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({ ok: true, json: async () => body }),
    );
    await expect(loadHostedFirebaseConfig(project, domain)).rejects.toThrow();
  });

  it("fails closed when Hosting has no configuration endpoint", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: false }));
    await expect(loadHostedFirebaseConfig(project, domain)).rejects.toThrow();
  });
});
