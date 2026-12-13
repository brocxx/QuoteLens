import { expect, test, type Page } from "@playwright/test";

// Visual QA captures. Not part of the normal run: SCREENSHOTS=1 npx playwright test screenshots --project=desktop
test.skip(!process.env.SCREENSHOTS, "set SCREENSHOTS=1 to capture docs/screenshots");

const WIDTHS = [
  { name: "1440", width: 1440, height: 900 },
  { name: "768", width: 768, height: 1024 },
  { name: "390", width: 390, height: 844 },
];

async function shot(page: Page, name: string) {
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(700); // let entrance animations settle
  await page.screenshot({ path: `docs/screenshots/${name}.png`, fullPage: true });
}

for (const w of WIDTHS) {
  test(`screens at ${w.name}px`, async ({ page }) => {
    test.setTimeout(120_000);
    await page.setViewportSize({ width: w.width, height: w.height });

    await page.goto("/");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await shot(page, `${w.name}-01-landing`);

    await page.goto("/new");
    await page.getByRole("button", { name: "Use sample messages" }).click();
    await shot(page, `${w.name}-02-intake`);

    await page.getByRole("button", { name: "Extract and verify quotes" }).click();
    await expect(page.getByRole("heading", { name: "Verify extracted fields" })).toBeVisible();
    await shot(page, `${w.name}-03-verify`);

    await page.goto("/");
    await page.getByRole("button", { name: "Load the worked example" }).click();
    await expect(page.getByRole("heading", { name: /Interim pick: Supplier C/ })).toBeVisible();
    await expect(page.getByText("Explain in plain words")).toBeVisible();
    await page.waitForTimeout(1600); // mock explain latency
    await shot(page, `${w.name}-04-decision`);

    await page.getByRole("button", { name: "Draft the message" }).click();
    await expect(page.getByText("Contains only this supplier's own numbers")).toBeVisible();
    await shot(page, `${w.name}-05-approval`);

    await page.getByLabel("I have read this message").check();
    await page.getByRole("button", { name: "Approve" }).click();
    await page.getByRole("button", { name: "Mark as sent" }).click();
    await page.getByRole("button", { name: /Use sample reply/ }).click();
    await page.getByRole("button", { name: "Parse reply" }).click();
    await page.getByRole("button", { name: "Confirm and recalculate" }).click();
    await expect(page.getByText("Decision is stable")).toBeVisible();
    await page.waitForTimeout(1600);
    await shot(page, `${w.name}-06-stable`);

    await page.goto("/cases");
    await shot(page, `${w.name}-07-cases`);

    if (w.name === "1440") {
      await page.goto("/dev/styleguide");
      await shot(page, `${w.name}-08-styleguide`);
      await page.getByRole("button", { name: /Switch to dark mode/ }).click();
      await page.goto("/");
      await shot(page, `${w.name}-09-landing-dark`);
      await page.goto("/cases");
      await page
        .getByRole("link", { name: /Polypropylene/ })
        .first()
        .click();
      await page.waitForTimeout(1600);
      await shot(page, `${w.name}-10-decision-dark`);
    }
  });
}
