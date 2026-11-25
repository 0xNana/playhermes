import { expect, test } from "@playwright/test";

for (const width of [320, 768, 1440]) {
  test(`landing footer fits at ${width}px and links to play and docs`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 850 });
    await page.goto("/");
    const footer = page.getByRole("contentinfo");
    await expect(
      footer
        .getByRole("navigation", { name: "Game links" })
        .getByRole("link", { name: "Play Now" }),
    ).toHaveAttribute("href", "/ranked");
    await expect(
      footer.getByRole("link", { name: "Practice" }),
    ).toHaveAttribute("href", "/practice");
    await expect(footer.locator('a[href^="/ranked/"]')).toHaveCount(0);
    expect(
      await page.locator("html").evaluate((root) => root.scrollWidth),
    ).toBe(width);
    await footer.getByRole("link", { name: "Documentation" }).click();
    await expect(
      page.getByRole("heading", { name: "Hermes documentation" }),
    ).toBeVisible();
  });
}
