import { expect, test } from "@playwright/test";

test.skip(!process.env.U2_SHOTS, "set U2_SHOTS=1 to capture U2 intake and verify screenshots");

test("U2 intake and verify split view", async ({ page }) => {
  for (const vp of [
    { tag: "1440", width: 1440, height: 900 },
    { tag: "390", width: 390, height: 844 },
  ]) {
    await page.setViewportSize({ width: vp.width, height: vp.height });

    await page.goto("/new");
    await page.getByRole("button", { name: "Use sample messages" }).click();
    await page.waitForTimeout(350);
    await page.screenshot({
      path: `docs/screenshots/u2-${vp.tag}-intake-light.png`,
      fullPage: true,
    });

    await page.getByRole("button", { name: "Extract and verify quotes" }).click();
    await expect(page.getByRole("heading", { name: "Verify extracted fields" })).toBeVisible();
    await page.waitForTimeout(350);
    await page.screenshot({
      path: `docs/screenshots/u2-${vp.tag}-verify-light.png`,
      fullPage: true,
    });
  }

  // Dark verify check at 1440
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.getByRole("button", { name: /Switch to dark mode/i }).click();
  await page.waitForTimeout(300);
  await page.screenshot({ path: "docs/screenshots/u2-1440-verify-dark.png", fullPage: true });
});
