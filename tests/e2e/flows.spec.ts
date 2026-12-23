import { expect, test } from "./fixtures";

test("search by dish and open a recipe", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1, name: "Find a recipe for tonight" })).toBeVisible();
  await page.getByRole("searchbox", { name: "Dish, ingredient or recipe link" }).fill("teriyaki");
  await page.getByRole("button", { name: "Search", exact: true }).click();
  await expect(page).toHaveURL(/\/search\?q=teriyaki/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("2 recipes for “teriyaki”");
  await page.getByRole("link", { name: "Teriyaki Chicken Casserole" }).click();
  await expect(page).toHaveURL(/\/recipe\/52772-teriyaki-chicken-casserole$/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Teriyaki Chicken Casserole");
  await expect(page.getByRole("heading", { name: "Ingredients", exact: true })).toBeVisible();
});

test("short recipe URLs redirect to the full one", async ({ page }) => {
  await page.goto("/recipe/52772");
  await expect(page).toHaveURL(/\/recipe\/52772-teriyaki-chicken-casserole$/);
});

test("find recipes from what I have, and remember the list", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Use what I have" }).click();
  const input = page.getByLabel("Add an ingredient you have");
  await input.fill("chicken");
  await input.press("Enter");
  await input.fill("garlic, tomato");
  await input.press("Enter");
  await expect(page.getByRole("list", { name: "Your ingredients" }).getByRole("listitem")).toHaveCount(3);
  await page.getByRole("button", { name: "Find recipes" }).click();
  await expect(page).toHaveURL(/have=chicken%2Cgarlic%2Ctomato/);
  const first = page.getByRole("list", { name: "Recipes" }).getByRole("listitem").first();
  await expect(first).toContainText("Chicken Handi");
  await expect(first).toContainText("You have 3 of");

  // The list is kept for next time, and the recipe page ticks what you have.
  await page.goto("/recipe/52795-chicken-handi");
  await expect(page.getByRole("checkbox", { name: /Garlic/ })).toBeChecked();
  await expect(page.getByText("You have 3 of 16.")).toBeVisible();
});

test("scale amounts and tick ingredients", async ({ page }) => {
  await page.goto("/recipe/52772-teriyaki-chicken-casserole");
  await expect(page.getByText("3/4 cup", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Double" }).click();
  await expect(page.getByText("1½ cup", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Half" }).click();
  await expect(page.getByText("⅜ cup", { exact: true })).toBeVisible();
  await page.getByRole("checkbox", { name: /brown sugar/ }).check();
  await expect(page.getByText("You have 1 of 8.")).toBeVisible();
});

test("swap an ingredient", async ({ page }) => {
  await page.goto("/recipe/52772-teriyaki-chicken-casserole");
  await page.getByRole("button", { name: "Don't have brown sugar?" }).click();
  const dialog = page.getByRole("dialog", { name: "1/4 cup brown sugar" });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByText("Sample swap for brown sugar")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
});

test("use a swap in the ingredient list, then undo it", async ({ page }) => {
  await page.goto("/recipe/52772-teriyaki-chicken-casserole");
  await page.getByRole("button", { name: "Don't have brown sugar?" }).click();
  const dialog = page.getByRole("dialog", { name: "1/4 cup brown sugar" });
  await dialog.getByRole("button", { name: "Use Sample swap for brown sugar instead" }).click();
  await expect(dialog).toBeHidden();
  const row = page.getByRole("listitem").filter({ hasText: "instead of 1/4 cup brown sugar" });
  await expect(row).toContainText("Same amount of sample swap");
  await expect(row.getByRole("checkbox")).toBeChecked();
  await expect(page.getByText("You have 1 of 8.")).toBeVisible();

  // The kitchen helper is told about the swap and the amount setting.
  await page.getByRole("button", { name: "Double" }).click();
  const request = page.waitForRequest("**/api/ai/ask");
  await page.getByRole("button", { name: "Make it spicier" }).click();
  const body = (await request).postDataJSON() as { cooking: { scale: number; swaps: Array<{ from: string }> } };
  expect(body.cooking.scale).toBe(2);
  expect(body.cooking.swaps).toEqual([{ from: "brown sugar", to: expect.stringContaining("sample swap") }]);

  await page.getByRole("button", { name: "Undo the swap for brown sugar" }).click();
  await expect(page.getByRole("button", { name: "Don't have brown sugar?" })).toBeVisible();
});

test("servings follow the amount setting", async ({ page }) => {
  await page.goto("/recipe/pk-chicken-karahi");
  const facts = page.getByRole("list", { name: "Recipe facts" });
  await expect(facts).toContainText("4 servings");
  await page.getByRole("button", { name: "Double" }).click();
  await expect(facts).toContainText("8 servings");
  await page.getByRole("button", { name: "Half" }).click();
  await expect(facts).toContainText("2 servings");
});

test("ask the kitchen helper", async ({ page }) => {
  await page.goto("/recipe/52772-teriyaki-chicken-casserole");
  await page.getByRole("button", { name: "Make it spicier" }).click();
  const conversation = page.getByRole("list", { name: "Conversation" });
  await expect(conversation).toContainText("Make it spicier");
  await expect(conversation).toContainText("1 tsp chilli flakes");
  await page.getByRole("textbox", { name: "Your question" }).fill("Can I cook it without oil?");
  await page.getByRole("button", { name: "Ask", exact: true }).click();
  await expect(conversation).toContainText("2–3 tbsp water or stock");
});

test("save a recipe and remove it", async ({ page }) => {
  await page.goto("/recipe/52770-spaghetti-bolognese");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByRole("button", { name: "Saved" })).toHaveAttribute("aria-pressed", "true");
  await page.goto("/saved");
  await expect(
    page.getByRole("list", { name: "Saved recipes" }).getByRole("link", { name: "Spaghetti Bolognese" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Remove" }).click();
  await expect(page.getByRole("heading", { name: "Nothing saved yet" })).toBeVisible();
});

test("nothing found offers an AI recipe", async ({ page }) => {
  await page.goto("/search?q=moon%20cheese%20pie");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Nothing found for “moon cheese pie”");
  await page.getByRole("link", { name: "Write it with AI" }).click();
  await expect(page).toHaveURL(/\/create\?q=moon/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Quick moon cheese pie");
  await expect(page.getByText("Written by AI for you")).toBeVisible();
  // AI recipes can be saved and opened again from this browser.
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await page.goto("/saved");
  await page.getByRole("list", { name: "Saved recipes" }).getByRole("link", { name: "Quick moon cheese pie" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Quick moon cheese pie");
});

test("pasting a link opens the importer, which refuses private addresses", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("searchbox", { name: "Dish, ingredient or recipe link" }).fill("http://127.0.0.1/recipe");
  await page.getByRole("button", { name: "Search", exact: true }).click();
  await expect(page).toHaveURL(/\/import\?url=http%3A%2F%2F127\.0\.0\.1%2Frecipe/);
  await expect(page.getByRole("main").getByRole("alert")).toHaveText("That address isn't on the public internet.");
});

test("theme choice sticks", async ({ page, isMobile }) => {
  await page.goto("/");
  if (isMobile) {
    await page.getByRole("button", { name: /Theme: Match device/ }).click(); // → light
    await page.getByRole("button", { name: /Theme: Light/ }).click(); // → dark
  } else {
    await page.getByRole("button", { name: "Dark theme" }).click();
  }
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
});

test("browse Pakistani recipes and ask about one", async ({ page, isMobile }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Pakistani favourites" })).toBeVisible();
  if (isMobile) {
    await page.locator("summary").filter({ hasText: "Menu" }).click();
    await page.getByRole("navigation", { name: "Menu" }).getByRole("link", { name: "Pakistani" }).click();
  } else {
    await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Pakistani" }).click();
  }
  await expect(page).toHaveURL(/\/cuisine\/pakistan$/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Pakistani recipes");
  await expect(page.getByRole("list", { name: "Pakistani recipes" }).getByRole("listitem")).toHaveCount(15);

  await page.getByRole("link", { name: "Chicken Karahi" }).click();
  await expect(page).toHaveURL(/\/recipe\/pk-chicken-karahi$/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Chicken Karahi");
  await expect(page.getByText("45 min")).toBeVisible();
  await expect(page.getByRole("link", { name: "@rimshaj123" })).toHaveAttribute("href", /unsplash\.com\/@rimshaj123/);

  await page.getByRole("button", { name: "Make it spicier" }).click();
  await expect(page.getByRole("list", { name: "Conversation" })).toContainText("Chicken Karahi");
  await page.getByRole("button", { name: "Don't have green chillies, slit?" }).click();
  await expect(page.getByRole("dialog")).toContainText("Sample swap for green chillies, slit");
});

test("all recipes can be browsed page by page", async ({ page, isMobile }) => {
  await page.goto("/");
  if (isMobile) {
    await page.locator("summary").filter({ hasText: "Menu" }).click();
    await page.getByRole("navigation", { name: "Menu" }).getByRole("link", { name: "All recipes" }).click();
    // The phone menu closes once the new page opens.
    await expect(page.getByRole("navigation", { name: "Menu" })).toBeHidden();
  } else {
    await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "All recipes" }).click();
  }
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("All recipes");
  await expect(page.getByText("Showing 1–24 of 30, A to Z.")).toBeVisible();
  await expect(page.getByRole("list", { name: "All recipes" }).getByRole("listitem")).toHaveCount(24);
  await expect(page.getByRole("list", { name: "Types of dish" }).getByRole("link", { name: /Chicken/ })).toBeVisible();
  await page.getByRole("navigation", { name: "Pages" }).getByRole("link", { name: "Next" }).click();
  await expect(page).toHaveURL(/\/search\?page=2$/);
  await expect(page.getByText("Showing 25–30 of 30, A to Z.")).toBeVisible();
  await expect(page.getByRole("list", { name: "All recipes" }).getByRole("listitem")).toHaveCount(6);
});

test("search finds a country's recipes by its adjective", async ({ page }) => {
  await page.goto("/search?q=indian");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("3 recipes for “indian”");
  await expect(page.getByRole("link", { name: "Dal fry" })).toBeVisible();
  await page.goto("/search?q=american");
  await expect(page.getByRole("link", { name: "Vegan Chocolate Cake" })).toBeVisible();
  await page.goto("/cuisine/indian");
  await expect(page).toHaveURL(/\/cuisine\/india$/);
});

test("addresses from the old site lead somewhere useful", async ({ page }) => {
  await page.goto("/meals");
  await expect(page).toHaveURL(/\/search$/);
  await page.goto("/meals/share");
  await expect(page).toHaveURL(/\/create$/);
});

test("other spellings find Pakistani dishes", async ({ page }) => {
  await page.goto("/search?q=kabab");
  await expect(page.getByRole("link", { name: "Chapli Kebab" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Seekh Kebab" })).toBeVisible();
});
