import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

// WCAG 2.1 AA checks (axe, the engine behind Lighthouse's accessibility score) on every screen of
// the happy path, in light and dark themes. Uses the mock API layer.
async function expectNoViolations(page: Page, screen: string) {
  await page.waitForTimeout(500); // entrance animations
  const results = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
    .analyze();
  const summary = results.violations.map(
    (v) =>
      `${screen}: ${v.id} (${v.nodes.length}) ${v.nodes[0]?.target.join(" ")} ${v.nodes[0]?.failureSummary ?? ""}`,
  );
  expect(summary).toEqual([]);
}

for (const theme of ["light", "dark"] as const) {
  test(`every screen meets WCAG AA in ${theme} mode`, async ({ page }) => {
    test.setTimeout(120_000);
    await page.addInitScript((t) => window.localStorage.setItem("quotelens.theme.v1", t), theme);

    await page.goto("/");
    await expectNoViolations(page, "landing");

    await page.goto("/new");
    await page.getByRole("button", { name: "Use sample messages" }).click();
    await expectNoViolations(page, "intake");

    await page.getByRole("button", { name: "Extract and verify quotes" }).click();
    await expect(page.getByRole("heading", { name: "Verify extracted fields" })).toBeVisible();
    await expectNoViolations(page, "verify");

    await page.goto("/");
    await page.getByRole("button", { name: "Load the worked example" }).click();
    await expect(page.getByRole("heading", { name: /Interim pick: Supplier C/ })).toBeVisible();
    await page.waitForTimeout(1600);
    await expectNoViolations(page, "decision");

    await page.getByRole("button", { name: "Draft the message" }).click();
    await expect(page.getByText("Contains only this supplier's own numbers")).toBeVisible();
    await expectNoViolations(page, "approval");

    await page.getByRole("button", { name: "How this was calculated" }).click();
    await expectNoViolations(page, "audit drawer");
    await page.keyboard.press("Escape");

    await page.goto("/cases");
    await expectNoViolations(page, "cases");
  });
}

test("the main path works with the keyboard alone", async ({ page }) => {
  await page.goto("/");
  const compare = page.getByRole("button", { name: "Compare quotes" }).first();
  for (let i = 0; i < 15 && !(await compare.evaluate((el) => el === document.activeElement)); i++) {
    await page.keyboard.press("Tab");
  }
  await expect(compare).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/new$/);

  const sample = page.getByRole("button", { name: "Use sample messages" });
  await sample.focus();
  await page.keyboard.press("Enter");
  await expect(page.locator("#pasted-quotes")).toHaveValue(/freight actual alag se/);

  // "?" opens the keyboard shortcuts help, Escape closes it.
  await page.locator("body").click({ position: { x: 5, y: 5 } });
  await page.keyboard.press("Shift+Slash");
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toBeHidden();
});
