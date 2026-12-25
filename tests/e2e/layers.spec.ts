import { expect, test } from "./fixtures";

const RECIPE = "/recipe/52772-teriyaki-chicken-casserole";

test("Back closes the swap dialog and stays on the recipe", async ({ page }) => {
  await page.goto("/search?q=teriyaki");
  await page
    .getByRole("link", { name: /Teriyaki Chicken Casserole/ })
    .first()
    .click();
  await expect(page).toHaveURL(new RegExp(`${RECIPE}$`));
  await page.getByRole("button", { name: "Don't have brown sugar?" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByText("Sample swap for brown sugar", { exact: true })).toBeVisible();
  await page.goBack();
  await expect(dialog).toBeHidden();
  await expect(page).toHaveURL(new RegExp(`${RECIPE}$`));

  // Closing it with its own button leaves no extra step behind either.
  await page.getByRole("button", { name: "Don't have brown sugar?" }).click();
  await dialog.getByRole("button", { name: "Close" }).click();
  await expect(page).toHaveURL(new RegExp(`${RECIPE}$`));
  await page.goBack();
  await expect(page).toHaveURL(/\/search\?q=teriyaki$/);
});

test("Back closes Ask AI first, then cook mode", async ({ page }) => {
  await page.goto(RECIPE);
  await page.getByRole("button", { name: "Start cooking" }).first().click();
  const cook = page.getByRole("dialog", { name: "Teriyaki Chicken Casserole" });
  await cook.getByRole("button", { name: "Ask AI" }).click();
  const sheet = page.getByRole("dialog", { name: "Ask AI about this recipe" });
  await expect(sheet).toBeVisible();
  await page.goBack();
  await expect(sheet).toBeHidden();
  await expect(cook).toBeVisible();
  await page.goBack();
  await expect(cook).toBeHidden();
  await expect(page).toHaveURL(new RegExp(`${RECIPE}$`));
});

test("Escape closes only the sheet on top", async ({ page }) => {
  await page.goto(RECIPE);
  await page.getByRole("button", { name: "Start cooking" }).first().click();
  const cook = page.getByRole("dialog", { name: "Teriyaki Chicken Casserole" });
  await cook.getByRole("button", { name: "Ask AI" }).click();
  const sheet = page.getByRole("dialog", { name: "Ask AI about this recipe" });
  await expect(sheet).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(sheet).toBeHidden();
  await expect(cook).toBeVisible();
});

test("reloading with the swap dialog open shows the recipe, ready to use", async ({ page }) => {
  await page.goto(RECIPE);
  await page.getByRole("button", { name: "Don't have brown sugar?" }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.reload();
  await expect(page).toHaveURL(new RegExp(`${RECIPE}$`));
  await page.getByRole("button", { name: "Don't have brown sugar?" }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
});

test("an ingredient can be left out", async ({ page }) => {
  await page.goto(RECIPE);
  await page.getByRole("button", { name: "Don't have brown sugar?" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Leave it out" }).click();
  const list = page.getByRole("region", { name: "Ingredients" });
  await expect(list).toContainText(/Left out: .*brown sugar/);
  await expect(list).not.toContainText("—");
  await page.getByRole("button", { name: "Start cooking" }).first().click();
  await expect(page.getByRole("dialog")).toContainText("Leave out the brown sugar");
});
