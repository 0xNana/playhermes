import { test, expect } from "@playwright/test";
test("launch, education, private allocation and configured deployment state", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("/");
  await expect(page).toHaveTitle("Hermes · Confidential air combat");
  await expect(page.getByRole("button", { name: "Hermes home" })).toBeVisible();
  await expect(
    page.getByRole("heading", { name: /See the aircraft/ }),
  ).toBeVisible();
  await expect(
    page.getByText("HYPOTHETICAL COMPARISON", { exact: false }),
  ).toBeVisible();
  await expect
    .poll(() =>
      page
        .locator(".hero-art img")
        .evaluate((img: HTMLImageElement) => img.naturalWidth),
    )
    .toBeGreaterThan(0);
  await page.screenshot({ path: "test-results/landing.png", fullPage: true });
  await page.getByRole("button", { name: /enter airspace/i }).click();
  await expect(
    page.getByRole("heading", { name: "Configure your advantage." }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Create match" }),
  ).toBeDisabled();
  await page.screenshot({ path: "test-results/hangar.png", fullPage: true });
  await page.getByRole("button", { name: /Spectre/ }).click();
  await expect(page.getByRole("link", { name: "Spectre" })).toBeVisible();
  await page.getByRole("slider", { name: "Armor 4" }).fill("8");
  await expect(page.getByText(/Over budget/)).toBeVisible();
  await page.getByRole("textbox", { name: "Match ID" }).fill("abc");
  await expect(
    page.getByRole("button", { name: "Open airspace" }),
  ).toBeDisabled();
  await page.getByRole("textbox", { name: "Match ID" }).fill("23");
  await page.getByRole("textbox", { name: "Match ID" }).press("Enter");
  await expect(page).toHaveURL(/match=23/);
  await page.reload();
  await page.screenshot({ path: "test-results/refresh.png", fullPage: true });
  expect(errors).toEqual([]);
  await expect(
    page.getByRole("heading", { name: "Airspace 23" }),
  ).toBeVisible();
  expect(errors).toEqual([]);
});
test("mobile layout has no horizontal overflow", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await page
    .locator(".hero-art img")
    .evaluate((img: HTMLImageElement) => img.decode());
  await page.screenshot({ path: "test-results/landing-mobile.png" });
  await page.getByRole("button", { name: /enter airspace/i }).click();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBeTruthy();
  await page.screenshot({
    path: "test-results/setup-mobile.png",
    fullPage: true,
  });
});

for (const width of [320, 768, 1440])
  test(`layout fits ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/");
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth,
      ),
    ).toBeTruthy();
    await page.getByRole("button", { name: /enter airspace/i }).click();
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth,
      ),
    ).toBeTruthy();
  });
