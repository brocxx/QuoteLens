import { expect, test, type Page } from "@playwright/test";

test.skip(!process.env.U0_SHOTS, "set U0_SHOTS=1 to capture U0 foundation screenshots");

async function shot(page: Page, name: string) {
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(400);
  await page.screenshot({ path: `docs/screenshots/u0-${name}.png`, fullPage: true });
}

test("U0 foundations light and dark", async ({ page }) => {
  for (const vp of [
    { tag: "1440", width: 1440, height: 900 },
    { tag: "390", width: 390, height: 844 },
  ]) {
    await page.setViewportSize({ width: vp.width, height: vp.height });

    // Light mode
    await page.goto("/");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await shot(page, `${vp.tag}-landing-light`);

    await page.goto("/new");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await shot(page, `${vp.tag}-intake-light`);

    await page.goto("/cases");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await shot(page, `${vp.tag}-cases-light`);

    if (vp.tag === "1440") {
      await page.goto("/dev/styleguide");
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      await shot(page, "1440-styleguide");
    }

    // Dark mode
    await page.getByRole("button", { name: /Switch to dark mode/i }).click();
    await page.goto("/");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await shot(page, `${vp.tag}-landing-dark`);

    // Reset back to light for next viewport
    await page.getByRole("button", { name: /Switch to light mode/i }).click();
  }
});
