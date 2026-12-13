import { expect, test, type Page } from "@playwright/test";

// Regressions from real use of the Verify page (mock API layer).
async function toVerify(page: Page) {
  await page.goto("/new");
  await page.getByRole("button", { name: "Use sample messages" }).click();
  await page.getByRole("button", { name: "Extract and verify quotes" }).click();
  await expect(page.getByRole("heading", { name: "Verify extracted fields" })).toBeVisible();
}

async function confirmAll(page: Page) {
  for (const id of ["A", "B", "C"]) {
    await page.getByRole("button", { name: new RegExp(`^Supplier ${id}`) }).click();
    const buttons = page.getByRole("button", { name: "Needs review · Confirm" });
    while ((await buttons.count()) > 0) await buttons.first().click();
  }
}

test("a blank grade blocks calculating instead of silently excluding the supplier", async ({
  page,
}) => {
  await toVerify(page);
  await confirmAll(page);
  await expect(
    page.getByRole("button", { name: /Confirm all fields and calculate/ }),
  ).toBeDisabled();
  await expect(page.getByRole("alert")).toContainText("Enter a grade for Supplier A");
});

test("switching freight back to Exact restores the extracted value", async ({ page }) => {
  await toVerify(page);
  const mode = page.getByRole("radiogroup", { name: "Supplier A freight mode" });
  await mode.getByRole("radio", { name: "Range" }).click();
  await page.getByLabel("Supplier A freight minimum").fill("8");
  await page.getByLabel("Supplier A freight maximum").fill("14");
  await mode.getByRole("radio", { name: "Exact" }).click();
  await expect(page.getByLabel("Supplier A freight exact value")).toHaveValue("6");
});

test("Edit inputs reopens with the values verified last time", async ({ page }) => {
  await toVerify(page);
  for (const id of ["A", "B", "C"]) {
    await page.getByRole("button", { name: new RegExp(`^Supplier ${id}`) }).click();
    await page.getByRole("textbox", { name: `Grade for ${id}` }).fill("Homopolymer");
    if (id === "B") {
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
  }
  await confirmAll(page);
  await page.getByRole("button", { name: /Confirm all fields and calculate/ }).click();
  await expect(page.getByRole("heading", { name: /Interim pick: Supplier C/ })).toBeVisible();

  await page.getByRole("button", { name: "Edit inputs" }).click();
  await expect(page.getByRole("heading", { name: "Verify extracted fields" })).toBeVisible();
  await page.getByRole("button", { name: /^Supplier B/ }).click();
  await expect(page.getByRole("textbox", { name: "Grade for B" })).toHaveValue("Homopolymer");
  await expect(page.getByLabel("Supplier B freight minimum")).toHaveValue("8");
  await expect(page.getByLabel("Supplier B freight maximum")).toHaveValue("14");
  await expect(
    page.getByRole("button", { name: /Confirm all fields and calculate/ }),
  ).toBeEnabled();
});
