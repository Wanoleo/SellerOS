import { test, expect } from "@playwright/test";

test("preview navigation, held order guard, narrow-phone overflow, Urdu RTL and sign-out", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Explore the design" }).click();
  await expect(
    page.getByRole("heading", { name: "A clear view. A better day." }),
  ).toBeVisible();

  // Check zero horizontal overflow on Overview (desktop & Pixel 7 narrow phone)
  const overviewOverflow = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth,
  );
  expect(overviewOverflow).toBeLessThanOrEqual(1);

  await page.getByRole("link", { name: "#10488", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Approve dispatch", exact: true }),
  ).toBeDisabled();

  // Check zero horizontal overflow on Order Detail in English
  const detailOverflowEn = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth,
  );
  expect(detailOverflowEn).toBeLessThanOrEqual(1);

  // Switch to Urdu RTL and verify dir="rtl" + no horizontal overflow
  const mobileMenuBtn = page.getByRole("button", { name: "Open navigation" });
  if (await mobileMenuBtn.isVisible()) {
    await mobileMenuBtn.click();
  }
  await page.getByRole("button", { name: "Switch to Urdu" }).click();
  await expect(page.locator("html")).toHaveAttribute("dir", "rtl");

  const detailOverflowUr = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth,
  );
  expect(detailOverflowUr).toBeLessThanOrEqual(1);

  if (await mobileMenuBtn.isVisible()) {
    const signOutBtn = page.getByRole("button", { name: "سائن آؤٹ" });
    if (!(await signOutBtn.isVisible())) {
      await mobileMenuBtn.click();
    }
  }
  await page.getByRole("button", { name: "سائن آؤٹ" }).click();
  await expect(
    page.getByRole("heading", { name: "اپنی ورک اسپیس میں سائن ان کریں" }),
  ).toBeVisible();
});
