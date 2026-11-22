import { test, expect } from "@playwright/test";
test("launch, education, private allocation and configured deployment state", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("/tactical");
  await expect(page).toHaveTitle("Hermes · Confidential air combat");
  await expect(
    page.getByRole("link", { name: "Fly arcade practice" }),
  ).toHaveAttribute("href", "/practice");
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
  await page.goto("/?match=23");
  await expect(
    page.getByRole("heading", { name: "Airspace 23" }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Airspace 23" }),
  ).toBeVisible();
  expect(errors).toEqual([]);
});
test("mobile layout has no horizontal overflow", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/tactical");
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
    await page.goto("/tactical");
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

test("radar drill teaches range, acquiring a lock, and breaking it", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/tactical");
  await page.getByRole("link", { name: /try radar drill/i }).click();
  const drill = page.getByRole("region", { name: "Run the radar drill" });
  await expect(drill.getByText("RANGE 7", { exact: true })).toBeVisible();
  await drill.getByRole("button", { name: "Fly to square C04" }).click();
  await expect(drill.getByText("RANGE 6", { exact: true })).toBeVisible();
  await expect(
    drill.getByRole("button", { name: "Scan contact" }),
  ).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(drill.getByRole("status")).toContainText(
    "Private lock acquired",
  );
  await drill.getByRole("button", { name: "Break lock" }).click();
  await expect(drill.getByRole("status")).toContainText("Lock cleared");
  await expect(
    drill.getByRole("button", { name: "Fire secondary" }),
  ).toHaveCount(0);
  await drill.getByRole("button", { name: "Scan contact" }).click();
  await drill.getByRole("button", { name: "Fire secondary" }).click();
  await expect(
    drill.getByRole("heading", { name: "Drill complete." }),
  ).toBeVisible();
  await expect(drill.locator(".drill-tracer")).toHaveCount(0);
  await drill.getByRole("button", { name: "Restart drill" }).click();
  await expect(drill.getByText("RANGE 7", { exact: true })).toBeVisible();
});

test("sound is opt-in and mute stops new cues", async ({ page }) => {
  await page.addInitScript(() => {
    const createOscillator = AudioContext.prototype.createOscillator;
    AudioContext.prototype.createOscillator = function () {
      const root = document.documentElement;
      root.dataset.tones = String(Number(root.dataset.tones || "0") + 1);
      return createOscillator.call(this);
    };
  });
  await page.goto("/tactical");
  const toggle = page.getByRole("button", { name: "Game sound" });
  const toneCount = () =>
    page.locator("html").evaluate((el) => Number(el.dataset.tones || "0"));
  await expect(toggle).toHaveAttribute("aria-pressed", "false");
  const drill = page.getByRole("region", { name: "Run the radar drill" });
  await drill.getByRole("button", { name: "Move to C04" }).click();
  expect(await toneCount()).toBe(0);
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-pressed", "true");
  const initialTones = await toneCount();
  expect(initialTones).toBeGreaterThan(0);
  await drill.getByRole("button", { name: "Scan contact" }).click();
  expect(await toneCount()).toBeGreaterThan(initialTones);
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-pressed", "false");
  const mutedTones = await toneCount();
  await drill.getByRole("button", { name: "Fire secondary" }).click();
  expect(await toneCount()).toBe(mutedTones);
});
