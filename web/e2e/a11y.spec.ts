import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { expect, test } from "@playwright/test";
import { urduCopy } from "../../shared/urdu";

const requireLocal = createRequire(import.meta.url);
let axeSource: string;
test.beforeAll(() => {
  // Missing tooling fails the gate; never skip or claim a missing audit passed.
  try {
    axeSource = readFileSync(
      requireLocal.resolve("axe-core/axe.min.js"),
      "utf8",
    );
  } catch {
    throw new Error(
      "Required axe-core is unavailable. Accessibility gate has NOT run. Install the reviewed dependency before acceptance.",
    );
  }
});

for (const language of ["en", "ur"] as const) {
  test(`WCAG 2.1 A/AA key workspace pages (${language})`, async ({ page }) => {
    // Seven complete page audits share a bounded budget; startup still fails fast.
    test.setTimeout(90_000);
    await page.goto("/");
    await page
      .getByRole("button", { name: "Explore the design" })
      .click({ timeout: 10_000 });
    if (language === "ur")
      await page.getByRole("button", { name: "Switch to Urdu" }).click();
    await expect(page.locator("html")).toHaveAttribute(
      "dir",
      language === "ur" ? "rtl" : "ltr",
    );
    for (const route of [
      "/",
      "/orders",
      "/inventory",
      "/statements",
      "/copilot",
      "/activity",
      "/settings",
    ]) {
      const nav = page.locator(`aside a[href="${route}"]:not(.brand)`).first();
      if (!(await nav.isVisible())) {
        const label =
          language === "ur"
            ? (urduCopy["Open navigation"] ?? "Open navigation")
            : "Open navigation";
        await page
          .getByRole("button", { name: label, exact: true })
          .click({ timeout: 5_000 });
      }
      await nav.click({ timeout: 5_000 });
      await expect(page.locator(".crm-menu-toggle")).toHaveAttribute(
        "aria-expanded",
        "false",
      );
      await expect(page.locator("main h1")).toBeVisible();
      await page.addScriptTag({ content: axeSource });
      const findings = await page.evaluate(async () => {
        const axe = (
          window as unknown as {
            axe: {
              run: (
                context: Document,
                options: object,
              ) => Promise<{
                violations: Array<{
                  id: string;
                  impact: string;
                  nodes: {
                    target: string[];
                    html: string;
                    failureSummary?: string;
                  }[];
                }>;
              }>;
            };
          }
        ).axe;
        const result = await axe.run(document, {
          runOnly: {
            type: "tag",
            values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"],
          },
        });
        return result.violations.map(({ id, impact, nodes }) => ({
          id,
          impact,
          affected: nodes.length,
          nodes: nodes.map((node) => ({
            target: node.target,
            html: node.html,
            summary: node.failureSummary,
          })),
        }));
      });
      if (findings.length)
        await test
          .info()
          .attach(
            `axe-${language}-${route.replaceAll("/", "_") || "overview"}`,
            {
              body: JSON.stringify({ language, route, findings }, null, 2),
              contentType: "application/json",
            },
          );
      const violations = findings.map(({ id, impact, affected }) => ({
        id,
        impact,
        affected,
      }));
      // Collect all seven page failures in this case instead of concealing later issues.
      expect.soft(violations, `${language} ${route}`).toEqual([]);
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth - innerWidth,
        ),
      ).toBeLessThanOrEqual(1);
    }
  });
}
