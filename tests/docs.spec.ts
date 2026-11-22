import { expect, test } from "@playwright/test";

test("the landing links to all nine documentation pages", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("link", { name: "Docs", exact: true }).click();
  await expect(page).toHaveURL(/\/docs$/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    "Hermes documentation",
  );
  const nav = page.getByRole("navigation", { name: "Documentation" });
  await expect(nav.getByRole("link")).toHaveCount(9);
  for (const title of [
    "Getting started",
    "Gameplay",
    "Ranked play",
    "Privacy and FHE",
    "Architecture",
    "Smart contracts",
    "Security",
    "Verification",
  ]) {
    await nav.getByRole("link", { name: title, exact: true }).click();
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(title);
    await expect(nav.getByRole("link", { name: title })).toHaveAttribute(
      "aria-current",
      "page",
    );
  }
  await page.reload();
  await expect(
    page.getByRole("heading", { name: "Verification" }),
  ).toBeVisible();
  await page.goto("/docs/unknown");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    "Documentation page not found",
  );
});

test("documentation fits on a narrow phone", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.goto("/");
  await page.getByRole("link", { name: "Documentation", exact: true }).click();
  await page.goto("/docs/smart-contracts");
  await expect(
    page.getByRole("heading", { name: "Smart contracts" }),
  ).toBeVisible();
  expect(await page.locator("html").evaluate((root) => root.scrollWidth)).toBe(
    320,
  );
});
