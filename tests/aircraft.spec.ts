import { expect, test } from "@playwright/test";

for (const { width, height, environment } of [
  { width: 1280, height: 800, environment: "Golden Hour" },
  { width: 390, height: 700, environment: "Blue Hour" },
]) {
  test(`aircraft render at flight distance in ${environment} at ${width}px`, async ({
    page,
  }, info) => {
    await page.setViewportSize({ width, height });
    await page.goto("/practice");
    const result = await page.evaluate(async (palette) => {
      const path = "/test-fixtures/aircraft-preview.ts";
      const { preview } = await import(path);
      return preview(palette);
    }, environment);
    expect(result.enemies).toBeGreaterThanOrEqual(2);
    const { sizes } = result;
    expect(sizes.heavy.width).toBeGreaterThan(sizes.interceptor.width * 1.5);
    expect(sizes.interceptor.length).toBeGreaterThan(sizes.interceptor.width);
    expect(sizes.pilot.height).toBeGreaterThan(0.5);
    const canvas = page.locator("canvas");
    await expect(canvas).toBeVisible();
    await canvas.screenshot({ path: info.outputPath("aircraft.png") });
  });
}
