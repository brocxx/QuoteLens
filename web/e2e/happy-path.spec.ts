import { expect, test } from "@playwright/test";

// landing -> intake -> verify -> decision -> draft -> reply -> stable, with the mock API layer.
test("owner compares quotes, asks one question and reaches a stable decision", async ({ page }) => {
  const consoleErrors: string[] = [];
  page.on("console", (msg) => {
    if (msg.type() === "error") consoleErrors.push(msg.text());
  });
  page.on("pageerror", (err) => consoleErrors.push(err.message));

  await page.goto("/");
  await expect(
    page.getByRole("heading", { name: /Know which missing detail changes your decision\./i }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Compare quotes" }).first().click();

  // Intake
  await expect(page).toHaveURL(/\/new$/);
  await page.getByRole("button", { name: "Use sample messages" }).click();
  await expect(page.locator("#pasted-quotes")).toHaveValue(/freight actual alag se/);
  await page.getByRole("button", { name: "Extract and verify quotes" }).click();

  // Gate 1: split-view verification (supplier tabs A, B, C)
  await expect(page).toHaveURL(/\/case\/.+\/verify$/);
  await expect(page.getByRole("heading", { name: "Verify extracted fields" })).toBeVisible();
  const calculate = page.getByRole("button", { name: /Confirm all fields and calculate/ });
  await expect(calculate).toBeDisabled();

  for (const quoteId of ["A", "B", "C"]) {
    await page.getByRole("button", { name: new RegExp(`^Supplier ${quoteId}`) }).click();
    await page.getByRole("textbox", { name: `Grade for ${quoteId}` }).fill("Homopolymer");

    if (quoteId === "B") {
      await page
        .getByRole("radiogroup", { name: "Supplier B freight mode" })
        .getByRole("radio", { name: "Range" })
        .click();
      await page.getByLabel("Supplier B freight minimum").fill("8");
      await page.getByLabel("Supplier B freight maximum").fill("14");
      await page
        .getByLabel("Supplier B freight provenance reference")
        .fill("Transporter rate card");
    }

    const confirmButtons = page.getByRole("button", { name: "Needs review · Confirm" });
    while ((await confirmButtons.count()) > 0) {
      await confirmButtons.first().click();
    }
  }

  await expect(calculate).toBeEnabled();
  await calculate.click();

  // Decision
  await expect(page).toHaveURL(/\/case\/[^/]+$/);
  await expect(page.getByRole("heading", { name: /Interim pick: Supplier C/ })).toBeVisible();
  await expect(
    page.getByText("Ask Supplier B: what is your exact freight per kg to our factory?"),
  ).toBeVisible();
  await expect(page.getByText(/break-even 9/)).toBeVisible();

  // Gate 2: draft, read, approve, mark as sent
  await page.getByRole("button", { name: "Draft the message" }).click();
  await expect(page.getByText("Contains only this supplier's own numbers").first()).toBeVisible();
  const approve = page.getByRole("button", { name: "Approve" });
  await expect(approve).toBeDisabled();
  await page.getByLabel("I have read this message").check();
  await approve.click();
  await expect(page.getByRole("link", { name: "Open in WhatsApp" })).toHaveAttribute(
    "href",
    /^https:\/\/wa\.me\/\?text=/,
  );
  await page.getByRole("button", { name: "Mark as sent" }).click();

  // Reply loop
  await page.getByRole("button", { name: /Use sample reply/ }).click();
  await page.getByRole("button", { name: "Parse reply" }).click();
  await expect(page.getByText(/Parsed freight:/)).toBeVisible();
  await page.getByRole("button", { name: "Confirm and recalculate" }).click();

  await expect(
    page.getByRole("heading", { name: /Decision is stable: Supplier C/i }),
  ).toBeVisible();
  await expect(page.getByRole("heading", { name: /Confirmed pick: Supplier C/ })).toBeVisible();

  expect(consoleErrors).toEqual([]);
});
