import { validateApiOrigin } from "../src/config/apiOrigin";
import { loadHostedFirebaseConfig } from "../src/config/hostedFirebase";

test("only HTTPS origins or explicit private development origins can receive tokens", () => {
  expect(validateApiOrigin("https://api.example.test/", false)).toBe(
    "https://api.example.test",
  );
  expect(validateApiOrigin("http://10.0.2.2:8000", true)).toBe(
    "http://10.0.2.2:8000",
  );
  for (const url of [
    "http://api.example.test",
    "https://user:password@api.example.test",
    "https://api.example.test/path",
    "https://api.example.test?token=value",
    "https://api.example.test#fragment",
  ])
    expect(() => validateApiOrigin(url, true)).toThrow();
  expect(() => validateApiOrigin("http://10.0.2.2:8000", false)).toThrow();
});

test("hosted Firebase configuration must match both project and domain", async () => {
  const previous = global.fetch;
  try {
    const fetchMock = jest.fn(async () => ({
      ok: true,
      json: async () => ({
        apiKey: "synthetic-public-client-config",
        projectId: "wrong-project",
        authDomain: "selleros-test.firebaseapp.com",
      }),
    }));
    global.fetch = fetchMock as unknown as typeof fetch;
    await expect(
      loadHostedFirebaseConfig(
        "selleros-test",
        "selleros-test.firebaseapp.com",
      ),
    ).rejects.toThrow("does not match");
    expect(fetchMock.mock.calls).toHaveLength(1);
    expect(fetchMock).toHaveBeenCalledWith(
      "https://selleros-test.web.app/__/firebase/init.json",
      expect.objectContaining({ credentials: "omit" }),
    );
    await expect(
      loadHostedFirebaseConfig("selleros-test", "other.example.test"),
    ).rejects.toThrow("Invalid Firebase");
    expect(fetchMock.mock.calls).toHaveLength(1);
  } finally {
    global.fetch = previous;
  }
});
