import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";

test("persisted synthetic golden path, duplicate hold, human curveball and guarded dispatch", async ({
  page,
  request,
}) => {
  const email = process.env.SELLEROS_TEST_EMAIL;
  const password = process.env.SELLEROS_TEST_PASSWORD;
  const seller = process.env.SELLEROS_TEST_SELLER;
  const api = process.env.SELLEROS_TEST_API_URL ?? "http://127.0.0.1:8000";
  if (
    process.env.SELLEROS_SYNTHETIC_ACCEPTANCE !== "1" ||
    !email?.endsWith(".invalid") ||
    !password ||
    !seller?.match(/^(synthetic|demo)-[a-zA-Z0-9_-]+$/)
  )
    throw new Error(
      "Connected acceptance NOT configured. Explicit isolated synthetic account, .invalid email, synthetic seller and running worker/API required. No test skipped.",
    );
  const target = new URL(api);
  if (!["localhost", "127.0.0.1", "[::1]"].includes(target.hostname))
    throw new Error(
      "This acceptance entry point permits local synthetic services only.",
    );
  let bearer = "";
  page.on("request", (req) => {
    if (req.url().startsWith(`${api}/sellers/${seller}/`)) {
      const value = req.headers().authorization;
      if (value?.startsWith("Bearer ")) bearer = value;
    }
  });
  await page.goto("/");
  await page.locator('input[name="email"]').fill(email);
  await page.locator('input[name="password"]').fill(password);
  await page.locator('input[name="seller"]').fill(seller);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await page.locator('a[href="/settings"]').first().click();
  const workbench = page.locator('section[aria-labelledby="demo-title"]');
  await workbench.getByRole("checkbox").check();
  const preparedResponse = page.waitForResponse(
    (r) =>
      r.url().endsWith("/simulator/prepare") && r.request().method() === "POST",
  );
  await workbench
    .getByRole("button", { name: "Prepare connected demo", exact: true })
    .click();
  const response = await preparedResponse;
  expect(response.ok()).toBeTruthy();
  const prepared = await response.json();
  const stamp = response.request().postDataJSON().as_of;
  await expect.poll(() => bearer, { timeout: 10000 }).not.toBe("");
  async function call(path: string, method = "GET", body?: unknown) {
    const result = await request.fetch(`${api}/sellers/${seller}${path}`, {
      method,
      data: body,
      headers: { Authorization: bearer, "Idempotency-Key": randomUUID() },
    });
    expect(
      result.ok(),
      `${method} ${path} status ${result.status()}`,
    ).toBeTruthy();
    return result.json();
  }
  const refresh = () =>
    workbench
      .getByRole("button", { name: "Refresh connected demo", exact: true })
      .click();
  await expect
    .poll(
      async () => {
        await refresh();
        return workbench
          .getByRole("button", {
            name: "Confirm this synthetic customer's quoted order",
            exact: true,
          })
          .count();
      },
      { timeout: 60000, intervals: [2000] },
    )
    .toBe(3);
  for (let index = 0; index < 3; index++)
    await workbench
      .locator("article")
      .nth(index)
      .getByRole("button", {
        name: "Confirm this synthetic customer's quoted order",
        exact: true,
      })
      .click();
  await expect
    .poll(
      async () => {
        await refresh();
        return workbench.locator('article a[href^="/orders/"]').count();
      },
      { timeout: 60000, intervals: [2000] },
    )
    .toBe(3);
  const orderIds = await workbench
    .locator('article a[href^="/orders/"]')
    .evaluateAll((nodes) =>
      nodes.map((n) => n.getAttribute("href")!.split("/").pop()!),
    );
  for (let index = 0; index < 3; index++)
    await workbench
      .locator("article")
      .nth(index)
      .getByRole("button", {
        name:
          index === 2
            ? "Submit Bilal's synthetic receipt"
            : "Submit shared synthetic receipt",
        exact: true,
      })
      .click();
  await expect
    .poll(
      async () => {
        const values = await Promise.all(
          orderIds.map((id) => call(`/orders/${id}`)),
        );
        return values.map((v) => v.payment_status);
      },
      { timeout: 60000, intervals: [2000] },
    )
    .toEqual(["CONFLICT", "CONFLICT", "VERIFIED"]);
  let first = await call(`/orders/${orderIds[0]}`);
  const blocked = await request.post(
    `${api}/sellers/${seller}/orders/${first.id}/dispatch`,
    {
      data: { expected_version: first.version },
      headers: { Authorization: bearer, "Idempotency-Key": randomUUID() },
    },
  );
  expect([403, 409, 422]).toContain(blocked.status());
  const drafts = await call("/drafts?limit=100");
  const heldDrafts = drafts.filter((draft: { order_id: string }) =>
    orderIds.slice(0, 2).includes(draft.order_id),
  );
  expect(heldDrafts.length).toBeGreaterThanOrEqual(2);
  for (const draft of heldDrafts)
    await call(`/drafts/${draft.id}/approve`, "POST", {
      expected_version: draft.version,
    });
  const claims = await call("/claims?limit=100");
  const claim = claims.find(
    (value: { order_id: string }) => value.order_id === first.id,
  );
  expect(claim).toBeDefined();
  first = await call(`/orders/${first.id}`);
  await call(`/claims/${claim.id}/review`, "POST", {
    expected_version: claim.version,
    expected_order_version: first.version,
    reference: prepared.receipts[0].reference,
    amount_paisa: 500000,
    timestamp: stamp,
    sender_last4: "1234",
    reason:
      "Explicit human-reviewed synthetic curveball matched merchant sender last four.",
    confirmed: true,
  });
  await expect
    .poll(async () => (await call(`/orders/${first.id}`)).payment_status, {
      timeout: 60000,
      intervals: [2000],
    })
    .toBe("VERIFIED");
  for (const id of [orderIds[0], orderIds[2]]) {
    let order = await call(`/orders/${id}`);
    await call(`/orders/${id}/approve-dispatch`, "POST", {
      expected_version: order.version,
    });
    order = await call(`/orders/${id}`);
    const sent = await call(`/orders/${id}/dispatch`, "POST", {
      expected_version: order.version,
    });
    expect(sent.status).toBe("DISPATCHED");
    const shipment = await call(`/orders/${id}/shipment`);
    expect(shipment.simulated).toBe(true);
  }
  const loser = await call(`/orders/${orderIds[1]}`);
  expect(["CONFLICT", "UNVERIFIED"]).toContain(loser.payment_status);
  const audit = await call("/audit?limit=100");
  expect(audit.length).toBeGreaterThan(0);
});
