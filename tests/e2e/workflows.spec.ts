import { expect, test } from "./fixtures";

const CHAI = "/recipe/pk-doodh-patti-chai";

test("the preview shows what goes in, and leads into cooking", async ({ page }) => {
  await page.goto(CHAI);
  await page.getByRole("button", { name: "Preview" }).click();
  await expect(page).toHaveURL(/#preview$/);
  // Cook mode is a dialog with the same name, so find the preview by what it is.
  const preview = page.locator("dialog.preview");
  const parts = preview.getByRole("list", { name: "Main ingredients, in the order they go in" });
  // Water is left out; the cardamom goes in first, the sugar last.
  await expect(parts.getByRole("listitem")).toHaveCount(5);
  await expect(parts.getByRole("listitem").first()).toContainText("green cardamom pods");
  await expect(parts.getByRole("listitem").last()).toContainText("sugar");
  await expect(preview).toContainText("6 ingredients · 5 steps · 12 min");

  // It comes apart by itself once, and goes back together on request.
  await expect(preview.getByRole("button", { name: "Put it together" })).toBeVisible();
  await preview.getByRole("button", { name: "Put it together" }).click();
  await expect(preview.getByRole("button", { name: "Take it apart" })).toBeVisible();

  // Back closes the preview and stays on the recipe.
  await page.goBack();
  await expect(preview).toBeHidden();
  await expect(page).toHaveURL(new RegExp(`${CHAI}$`));

  await page.getByRole("button", { name: "Preview" }).click();
  await preview.getByRole("button", { name: "Start cooking" }).click();
  await expect(page.getByRole("heading", { name: "Get these ready" })).toBeVisible();
  await expect(preview).toBeHidden();
});

test("the preview follows the amount the cook chose", async ({ page }) => {
  await page.goto(CHAI);
  await page.getByRole("button", { name: "Double" }).click();
  await page.getByRole("button", { name: "Preview" }).click();
  await expect(page.locator("dialog.preview")).toContainText("3 cups");
});

test("chai is found by its names, in Urdu too", async ({ page }) => {
  for (const q of ["chai", "tea", "چائے"]) {
    await page.goto(`/search?q=${encodeURIComponent(q)}`);
    await expect(page.getByRole("link", { name: "Doodh Patti Chai" })).toBeVisible();
  }
});

test("what's bought on the shopping list counts as in the kitchen", async ({ page }) => {
  await page.goto("/recipe/pk-chicken-karahi");
  await page.getByRole("button", { name: /^Add \d+ missing to my list$/ }).click();
  await page.goto("/list");
  await page.getByRole("checkbox", { name: /1 kg chicken/ }).check();

  await page.goto("/recipe/pk-chicken-karahi");
  await expect(page.getByRole("checkbox", { name: /chicken, bone-in/ })).toBeChecked();
  // Nothing is offered a second time.
  await expect(page.getByText("What you need is on your shopping list.")).toBeVisible();
  await expect(page.getByRole("button", { name: /missing to my list$/ })).toBeHidden();
});

test("the same thing for two recipes is one row on the list", async ({ page }) => {
  for (const recipe of ["pk-chicken-karahi", "pk-chicken-biryani"]) {
    await page.goto(`/recipe/${recipe}`);
    await page.getByRole("button", { name: /^Add \d+ missing to my list$/ }).click();
    await expect(page.getByText("What you need is on your shopping list.")).toBeVisible();
  }
  await page.goto("/list");
  const veg = page.getByRole("region", { name: "Vegetables & fruit" });
  await expect(veg).toContainText("4 medium + 3 tomatoes");
  await expect(veg).toContainText("Chicken Karahi + Chicken Biryani");
  // One tick buys it for both, and removing one recipe leaves the other's amount.
  await veg.getByRole("checkbox", { name: /4 medium \+ 3 tomatoes/ }).check();
  await expect(veg.getByRole("checkbox", { name: /4 medium \+ 3 tomatoes/ })).toBeChecked();
  await page.getByRole("button", { name: "Remove Chicken Karahi from the list" }).click();
  await expect(veg).toContainText("3 tomatoes");
  await expect(veg).not.toContainText("4 medium");
});

test("a recipe can be pasted as text when its site can't be read", async ({ page }) => {
  await page.goto("/import");
  await page.getByLabel("Recipe text").fill("this is not a recipe");
  await page.getByRole("button", { name: "Read this recipe" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "couldn't tell the ingredients" })).toBeVisible();

  await page
    .getByLabel("Recipe text")
    .fill(
      "Masala Chai\n\nIngredients\n2 cups water\n2 tsp tea leaves\n1 cup milk\n\nMethod\n1. Boil the water with the tea leaves for 2 minutes.\n2. Add the milk and simmer for 5 minutes.",
    );
  await page.getByRole("button", { name: "Read this recipe" }).click();
  await expect(page).toHaveURL(/\/create\?saved=own/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Masala Chai");
  await expect(page.getByText("Pasted by you")).toBeVisible();
  await expect(page.getByRole("checkbox", { name: /tea leaves/ })).toBeVisible();

  // It's kept like any other recipe, and still there after a reload.
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await page.reload();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Masala Chai");
  await page.goto("/saved");
  await expect(page.getByRole("list", { name: "Saved recipes" })).toContainText("Pasted by you");
});

test("a saved imported recipe still opens when its site stops answering", async ({ page }) => {
  const url = "https://bitebox-test.invalid/chai";
  await page.addInitScript((address) => {
    const recipe = {
      source: { kind: "web", url: address, site: "bitebox-test.invalid" },
      title: "Grandmother's Chai",
      tags: [],
      ingredients: [
        { measure: "2 cups", name: "water" },
        { measure: "2 tsp", name: "tea leaves" },
      ],
      steps: ["Boil everything for 5 minutes."],
    };
    const href = `/import?url=${encodeURIComponent(address)}`;
    localStorage.setItem(
      "bitebox:saved",
      JSON.stringify([{ key: `web:${address}`, title: recipe.title, href, savedAt: 1, recipe }]),
    );
  }, url);
  await page.goto(`/import?url=${encodeURIComponent(url)}`);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Grandmother's Chai");
  await expect(page.getByText("this is the copy you saved")).toBeVisible();

  // The helper answers from the browser's copy, because the server can't load the page either.
  await page
    .getByRole("region", { name: "Ask AI about this recipe" })
    .getByRole("button", { name: "Make it spicier" })
    .click();
  // A question and its answer; no "couldn't be loaded".
  await expect(page.getByRole("list", { name: "Conversation" }).locator("> li")).toHaveCount(2);
  await expect(page.getByText("couldn't be loaded")).toBeHidden();
});

test("a link that can't be imported offers to read pasted text", async ({ page }) => {
  await page.goto(`/import?url=${encodeURIComponent("https://bitebox-test.invalid/nothing")}`);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("That link didn't work");
  await expect(page.getByLabel("Recipe text")).toBeVisible();
});

test("questions and answers are still there after a reload", async ({ page }) => {
  await page.goto(CHAI);
  const helper = page.getByRole("region", { name: "Ask AI about this recipe" });
  await helper.getByRole("button", { name: "Make it spicier" }).click();
  const talk = helper.getByRole("list", { name: "Conversation" });
  // The answer has bullet points of its own, so count the turns, not every list item.
  await expect(helper.getByRole("button", { name: "Clear this conversation" })).toBeVisible();
  await expect(talk.locator("> li")).toHaveCount(2);

  await page.reload();
  await expect(talk.locator("> li")).toHaveCount(2);
  await expect(talk).toContainText("Make it spicier");
  await helper.getByRole("button", { name: "Clear this conversation" }).click();
  await expect(talk).toBeHidden();
  await page.reload();
  await expect(talk).toBeHidden();
});

test("a shared recipe link opens the recipe, and a damaged one says so", async ({ page }) => {
  // A pasted recipe, packed the way Share packs it (plain form, for browsers without compression).
  const packed = {
    k: "pasted",
    t: "Shared Chai",
    i: [
      ["2 cups", "water"],
      ["2 tsp", "tea leaves"],
    ],
    p: ["Boil for 5 minutes.", "Strain and serve."],
  };
  const code = `j${Buffer.from(JSON.stringify(packed)).toString("base64url")}`;
  await page.goto(`/create?r=${code}`);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Shared Chai");
  await expect(page.getByRole("checkbox", { name: /tea leaves/ })).toBeVisible();

  await page.goto("/create?r=zAAAA");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("This link is incomplete");
});

test("the browser refusing to keep things is said out loud", async ({ page }) => {
  await page.addInitScript(() => {
    Storage.prototype.setItem = () => {
      throw new DOMException("full", "QuotaExceededError");
    };
  });
  await page.goto(CHAI);
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText("Your browser isn't letting Bitebox keep things")).toBeVisible();
  // It still works for this visit.
  await expect(page.getByRole("button", { name: "Saved" })).toBeVisible();
});

test("a step without a time can still have a timer, and marking it made counts once", async ({ page }) => {
  await page.goto(`${CHAI}#cook`);
  const cook = page.getByRole("dialog", { name: "Doodh Patti Chai" });
  await cook.getByRole("button", { name: "Start" }).click();
  await cook.getByLabel("Your own timer").fill("3");
  await cook.getByRole("button", { name: "Start", exact: true }).click();
  await expect(cook.getByRole("list", { name: "Timers" })).toContainText(/Step 1 · 2:5\d/);
  await expect(cook.getByText("Keep Bitebox open while a timer runs.")).toBeVisible();

  for (let step = 1; step <= 5; step++) await cook.getByRole("button", { name: /^(Next|Finish)$/ }).click();
  await cook.getByRole("button", { name: "I made it" }).click();
  await expect(cook.getByText("You've made this once.")).toBeVisible();
  // Stepping back and forward isn't a second meal.
  await cook.getByRole("button", { name: "Back", exact: true }).click();
  await cook.getByRole("button", { name: "Finish" }).click();
  await expect(cook.getByRole("button", { name: "I made it" })).toBeHidden();
  await expect(cook.getByText("You've made this once.")).toBeVisible();
});
