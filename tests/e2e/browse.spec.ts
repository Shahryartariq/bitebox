import { expect, test } from "./fixtures";

test("filter search results", async ({ page }) => {
  await page.goto("/search?q=chicken");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("7 recipes for “chicken”");
  const filters = page.getByRole("navigation", { name: "Filter results" });
  await expect(filters.getByRole("link", { name: "All 7" })).toHaveAttribute("aria-current", "page");
  await filters.getByRole("link", { name: /^Pakistani \d+$/ }).click();
  await expect(page).toHaveURL(/only=pakistani/);
  await expect(page.getByText(/^\d+ Pakistani recipes, best matches first\.$/)).toBeVisible();
  const cards = page.getByRole("list", { name: "Recipes" }).getByRole("listitem");
  await expect(cards.first()).toBeVisible();
  for (const card of await cards.all()) await expect(card).toContainText("Pakistan");
  await expect(filters.getByRole("link", { name: /^Pakistani/ })).toHaveAttribute("aria-current", "page");
  await filters.getByRole("link", { name: "All 7" }).click();
  await expect(cards).toHaveCount(7);
});

test("cards show cooking time and what you have", async ({ page }) => {
  await page.goto("/cuisine/pakistan");
  await expect(page.getByRole("listitem").filter({ hasText: "Chicken Karahi" })).toContainText("45 min");
  await page.goto("/search?have=murgh,pyaz,tamatar");
  const first = page.getByRole("list", { name: "Recipes" }).getByRole("listitem").first();
  await expect(first).toContainText(/You have \d+ of \d+/);
  await expect(first).toContainText("Need:");
});

test("Roman Urdu finds recipes", async ({ page }) => {
  await page.goto("/search?q=aloo");
  await expect(page.getByRole("link", { name: "Aloo Gosht" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Aloo Paratha" })).toBeVisible();
  await page.goto("/search?q=murgh");
  await expect(page.getByRole("link", { name: "Chicken Karahi" })).toBeVisible();
});

test("recently viewed recipes show on home and Saved", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Recently viewed" })).toBeHidden();
  await page.goto("/recipe/pk-chicken-karahi");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Chicken Karahi");
  await page.goto("/recipe/52772-teriyaki-chicken-casserole");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Teriyaki Chicken Casserole");
  await page.goto("/");
  const recent = page.getByRole("list", { name: "Recently viewed" }).getByRole("link");
  await expect(recent).toHaveText(["Teriyaki Chicken Casserole", "Chicken Karahi"]);
  await recent.last().click();
  await expect(page).toHaveURL(/\/recipe\/pk-chicken-karahi$/);
  await page.goto("/saved");
  await expect(page.getByRole("list", { name: "Recently viewed" }).getByRole("link").first()).toHaveText(
    "Chicken Karahi",
  );
});

test("notes and 'I made it' are remembered", async ({ page }) => {
  await page.goto("/recipe/pk-chicken-karahi");
  await page.getByLabel("Your notes on Chicken Karahi").fill("Less chilli next time.");
  await page.reload();
  await expect(page.getByLabel("Your notes on Chicken Karahi")).toHaveValue("Less chilli next time.");

  await page.getByRole("button", { name: "Start cooking" }).first().click();
  const cook = page.getByRole("dialog", { name: "Chicken Karahi" });
  await expect(cook).toContainText("Your note: Less chilli next time.");
  const nav = cook.getByRole("navigation", { name: "Steps" });
  await nav.getByRole("button", { name: "Start" }).click();
  for (let i = 0; i < 5; i++) await nav.getByRole("button", { name: "Next" }).click();
  await nav.getByRole("button", { name: "Finish" }).click();
  await cook.getByRole("button", { name: "I made it" }).click();
  await expect(cook).toContainText("Saved. You've made this once.");
  await cook.getByLabel("Anything to remember next time?").fill("Less chilli. Needed 10 more minutes.");
  await cook.getByRole("button", { name: "Back to the recipe" }).click();
  await expect(cook).toBeHidden();

  await expect(page.getByText(/^You've made this once\. Last time:/)).toBeVisible();
  await expect(page.getByLabel("Your notes on Chicken Karahi")).toHaveValue("Less chilli. Needed 10 more minutes.");

  // Saved recipes show the note and how often it was made.
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await page.goto("/saved");
  const item = page.getByRole("list", { name: "Saved recipes" }).getByRole("listitem").first();
  await expect(item).toContainText("Made 1×");
  await expect(item).toContainText("Less chilli. Needed 10 more minutes.");

  await page.goto("/recipe/pk-chicken-karahi");
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(page.getByText(/^You've made this/)).toBeHidden();
});
