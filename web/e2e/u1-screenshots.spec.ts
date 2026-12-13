import { expect, test } from "@playwright/test";

test.skip(!process.env.U1_SHOTS, "set U1_SHOTS=1 to capture U1 landing screenshots");

test("U1 landing hero and 5-scene story sequence", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await page.waitForTimeout(500);
  await page.screenshot({ path: "docs/screenshots/u1-1440-hero-light.png" });

  // Capture scenes 1..5 in ScrollStory
  const story = page.locator("#worked-story");
  await story.scrollIntoViewIfNeeded();
  for (let i = 0; i < 5; i++) {
    await story.locator("button").nth(i).click();
    await page.waitForTimeout(350);
    await page.screenshot({ path: `docs/screenshots/u1-1440-scene-${i + 1}.png` });
  }

  // Dark hero
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.getByRole("button", { name: /Switch to dark mode/i }).click();
  await page.waitForTimeout(400);
  await page.screenshot({ path: "docs/screenshots/u1-1440-hero-dark.png" });

  // Mobile 390x844
  await page.getByRole("button", { name: /Switch to light mode/i }).click();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await page.waitForTimeout(400);
  await page.screenshot({ path: "docs/screenshots/u1-390-hero-light.png", fullPage: true });
});
