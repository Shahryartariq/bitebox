import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "./fixtures";

test("add what's missing to the shopping list and shop from it", async ({ page, isMobile }) => {
  await page.goto("/recipe/pk-chicken-karahi");
  // Already have garam masala; salt, pepper and oil-type basics are left out too.
  await page.getByRole("checkbox", { name: /garam masala/ }).check();
  const add = page.getByRole("button", { name: /^Add \d+ missing to my list$/ });
  await expect(add).toHaveText("Add 14 missing to my list");
  await add.click();
  await expect(page.getByText("Added 14 to your shopping list.")).toBeVisible();
  await expect(page.getByText("What you need is on your shopping list.")).toBeVisible();

  if (isMobile) {
    await page.getByRole("navigation", { name: "Tabs" }).getByRole("link", { name: "List, 14 to buy" }).click();
  } else {
    await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Shopping list" }).click();
  }
  await expect(page).toHaveURL(/\/list$/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Shopping list");
  await expect(page.getByText("14 to buy", { exact: true })).toBeVisible();
  await expect(page.getByRole("region", { name: "Meat & fish" })).toContainText("1 kg chicken");
  const spices = page.getByRole("region", { name: "Spices" });
  await expect(spices).toContainText("1/2 tsp turmeric");
  await expect(spices).not.toContainText("garam masala");
  await expect(spices).not.toContainText("salt");
  await expect(page.getByRole("region", { name: "Vegetables & fruit" })).toContainText("4 medium tomatoes");

  const whatsapp = page.getByRole("link", { name: "Send on WhatsApp" });
  await expect(whatsapp).toHaveAttribute("href", /^https:\/\/wa\.me\/\?text=Shopping%20list%20\(Bitebox\)/);

  const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "best-practice"]).analyze();
  expect(results.violations.map((v) => v.id)).toEqual([]);

  // Tick things off, then clear them.
  await page.getByRole("checkbox", { name: /1 kg chicken/ }).check();
  await expect(page.getByText(/^13 to buy/)).toBeVisible();
  await page.getByRole("button", { name: "Clear ticked (1)" }).click();
  await expect(page.getByRole("region", { name: "Meat & fish" })).toBeHidden();

  // Add something that isn't from a recipe.
  await page.getByLabel("Add something else").fill("2 lemons");
  await page.getByRole("button", { name: "Add", exact: true }).click();
  await expect(page.getByRole("region", { name: "Vegetables & fruit" })).toContainText("2 lemons");

  // Remove the recipe's items in one go; the extra item stays.
  await page.getByRole("button", { name: "Remove Chicken Karahi from the list" }).click();
  await expect(page.getByText(/^1 to buy/)).toBeVisible();
  await expect(page.getByRole("region", { name: "Vegetables & fruit" })).toContainText("2 lemons");

  // The list is kept for next time.
  await page.reload();
  await expect(page.getByText("2 lemons")).toBeVisible();
});

test("amounts on the list follow the amount setting", async ({ page }) => {
  await page.goto("/recipe/pk-chicken-karahi");
  await page.getByRole("button", { name: "Double" }).click();
  await page.getByRole("button", { name: /^Add \d+ missing to my list$/ }).click();
  await page.goto("/list");
  await expect(page.getByRole("region", { name: "Meat & fish" })).toContainText("2 kg chicken");
});

test("an empty list explains how to fill it", async ({ page }) => {
  await page.goto("/list");
  await expect(page.getByRole("heading", { name: "Your list is empty" })).toBeVisible();
  await page.getByRole("link", { name: "Find a recipe" }).click();
  await expect(page).toHaveURL(/\/search$/);
});

test("the phone tab bar reaches the main places", async ({ page, isMobile }) => {
  test.skip(!isMobile, "Wide screens use the header links.");
  await page.goto("/");
  const tabs = page.getByRole("navigation", { name: "Tabs" });
  await expect(tabs.getByRole("link", { name: "Home" })).toHaveAttribute("aria-current", "page");
  await tabs.getByRole("link", { name: "Search" }).click();
  await expect(page).toHaveURL(/\/search$/);
  await expect(tabs.getByRole("link", { name: "Search" })).toHaveAttribute("aria-current", "page");

  await page.goto("/recipe/52770-spaghetti-bolognese");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await tabs.getByRole("link", { name: "Saved, 1 recipe" }).click();
  await expect(page).toHaveURL(/\/saved$/);
  await expect(
    page.getByRole("list", { name: "Saved recipes" }).getByRole("link", { name: "Spaghetti Bolognese" }),
  ).toBeVisible();
});
