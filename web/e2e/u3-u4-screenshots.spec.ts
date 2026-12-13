import { expect, test } from "@playwright/test";

test.skip(!process.env.U3_SHOTS, "set U3_SHOTS=1 to capture U3+U4 screenshots");

test("U3 and U4 decision, approval, reply, stable, and cases", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  await page.getByRole("button", { name: "Load the worked example" }).first().click();

  await expect(page.getByRole("heading", { name: /Interim pick: Supplier C/i })).toBeVisible();
  await page.waitForTimeout(1500);
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(200);
  await page.screenshot({ path: "docs/screenshots/u3-1440-decision-light.png", fullPage: true });

  // Sticker price toggle
  await page.getByRole("radio", { name: "Sticker price" }).click();
  await page.waitForTimeout(350);
  await page.screenshot({ path: "docs/screenshots/u3-1440-sticker-light.png" });
  await page.getByRole("radio", { name: "Delivered cost" }).click();

  // Draft message -> Gate 2 phone preview
  await page.getByRole("button", { name: "Draft the message" }).click();
  await expect(page.getByText("Contains only this supplier's own numbers")).toBeVisible();
  await page.waitForTimeout(300);
  await page.screenshot({ path: "docs/screenshots/u4-1440-approval-light.png", fullPage: true });

  // Approve -> Mark as sent -> Reply -> Stable
  await page.getByLabel("I have read this message").check();
  await page.getByRole("button", { name: "Approve" }).click();
  await page.getByRole("button", { name: "Mark as sent" }).click();
  await page.getByRole("button", { name: /Use sample reply/ }).click();
  await page.getByRole("button", { name: "Parse reply" }).click();
  await page.getByRole("button", { name: "Confirm and recalculate" }).click();
  await expect(
    page.getByRole("heading", { name: /Decision is stable: Supplier C/i }),
  ).toBeVisible();
  await page.waitForTimeout(1500);
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(200);
  await page.screenshot({ path: "docs/screenshots/u4-1440-stable-light.png", fullPage: true });

  // Cases list with mini strip thumbnail
  await page.goto("/cases");
  await page.waitForTimeout(350);
  await page.screenshot({ path: "docs/screenshots/u4-1440-cases-light.png", fullPage: true });

  // Mobile 390x844 decision
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole("button", { name: "Open", exact: true }).first().click();
  await page.waitForTimeout(1500);
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(200);
  await page.screenshot({ path: "docs/screenshots/u3-390-decision-light.png", fullPage: true });
});
