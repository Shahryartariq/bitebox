import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";

/** Things the browser should hold on to: timers, the cook's place, amounts, AI recipes, lists. */

test("a timer keeps running on other pages and after a reload", async ({ page, isMobile }) => {
  await page.clock.install();
  await page.goto("/recipe/pk-chicken-karahi#cook");
  const cook = page.getByRole("dialog", { name: "Chicken Karahi" });
  await cook.getByRole("button", { name: "Start", exact: true }).click();
  await cook.getByRole("button", { name: "Start the 6 min timer" }).click();
  await cook.getByRole("button", { name: "Exit cook mode" }).click();

  const nav = page.getByRole("navigation", { name: isMobile ? "Tabs" : "Main" });
  await nav.getByRole("link", { name: isMobile ? "List" : "Shopping list" }).click();
  await expect(page).toHaveURL(/\/list$/);
  const bar = page.getByRole("complementary", { name: "Cooking timers" });
  await expect(bar).toContainText("Chicken Karahi");
  await expect(bar).toContainText(/Step 1 · [56]:\d\d/);

  await page.reload();
  await expect(bar).toContainText(/Step 1 · [56]:\d\d/);
  await page.clock.fastForward("06:01");
  await expect(bar).toContainText("Step 1 · Time's up");

  // The bar leads back to the step the cook was on.
  await bar.getByRole("button", { name: "Open cook mode" }).click();
  await expect(page).toHaveURL(/\/recipe\/pk-chicken-karahi#cook$/);
  await expect(cook).toContainText("Step 1 of 6");
  await cook.getByRole("button", { name: "Dismiss the step 1 timer" }).click();
  await cook.getByRole("button", { name: "Exit cook mode" }).click();
  await expect(cook).toBeHidden();
  await expect(bar).toBeHidden();
});

test("amounts, ticks and the current step survive leaving the page", async ({ page }) => {
  await page.goto("/recipe/pk-chicken-karahi");
  await page.getByRole("button", { name: "Double" }).click();
  await page.getByRole("checkbox", { name: /garam masala/ }).check();
  await page.getByRole("button", { name: "Start cooking" }).first().click();
  const cook = page.getByRole("dialog", { name: "Chicken Karahi" });
  await cook.getByRole("button", { name: "Start", exact: true }).click();
  await cook.getByRole("button", { name: "Next" }).click();
  await cook.getByRole("button", { name: "Exit cook mode" }).click();

  await page.goto("/list");
  await page.goto("/recipe/pk-chicken-karahi");
  await expect(page.getByRole("button", { name: "Double" })).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("checkbox", { name: /garam masala/ })).toBeChecked();
  await page.getByRole("button", { name: "Continue from step 2" }).first().click();
  await expect(cook).toContainText("Step 2 of 6");
  await cook.getByRole("button", { name: "Exit cook mode" }).click();

  await page.getByRole("button", { name: "Start over" }).click();
  await expect(page.getByRole("button", { name: "Normal" })).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("checkbox", { name: /garam masala/ })).not.toBeChecked();
  await expect(page.getByRole("button", { name: "Start cooking" }).first()).toBeVisible();
});

test("swiping moves between steps", async ({ page, isMobile }) => {
  test.skip(!isMobile, "Needs a touch screen.");
  await page.goto("/recipe/pk-chicken-karahi#cook");
  const cook = page.getByRole("dialog", { name: "Chicken Karahi" });
  await expect(cook).toContainText("Get these ready");
  // Real touches through the browser, so its own scrolling gets the first say.
  const client = await page.context().newCDPSession(page);
  const swipe = async (from: number, to: number) => {
    const point = (x: number) => [{ x, y: 420 }];
    await client.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: point(from) });
    for (let i = 1; i <= 8; i++) {
      await client.send("Input.dispatchTouchEvent", {
        type: "touchMove",
        touchPoints: point(from + ((to - from) * i) / 8),
      });
    }
    await client.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  };
  await swipe(340, 80);
  await expect(cook).toContainText("Step 1 of 6");
  await swipe(80, 340);
  await expect(cook).toContainText("Get these ready");
});

test("switching to Double updates the shopping list", async ({ page }) => {
  await page.goto("/recipe/pk-chicken-karahi");
  await page.getByRole("button", { name: /^Add \d+ missing to my list$/ }).click();
  await page.getByRole("button", { name: "Double" }).click();
  await page.getByRole("button", { name: "Update amounts on my list" }).click();
  await expect(page.getByText(/^Updated \d+ amounts on your shopping list\.$/)).toBeVisible();
  await page.goto("/list");
  const meat = page.getByRole("region", { name: "Meat & fish" });
  await expect(meat).toContainText("2 kg chicken");
  await expect(meat.getByRole("listitem")).toHaveCount(1);

  await page.getByLabel("Add something else").fill("2 lemons");
  await page.getByRole("button", { name: "Add", exact: true }).click();
  await page.getByLabel("Add something else").fill("2 lemons");
  await page.getByRole("button", { name: "Add", exact: true }).click();
  await expect(page.getByText("“2 lemons” is already on your list.")).toBeVisible();
});

test("a removed recipe can be put back", async ({ page }) => {
  await page.goto("/recipe/52770-spaghetti-bolognese");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await page.goto("/saved");
  await page.getByRole("button", { name: "Remove Spaghetti Bolognese" }).click();
  await expect(page.getByRole("heading", { name: "Nothing saved yet" })).toBeVisible();
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(
    page.getByRole("list", { name: "Saved recipes" }).getByRole("link", { name: "Spaghetti Bolognese" }),
  ).toBeVisible();
});

test("an AI recipe is still there after leaving, without being written again", async ({ page }) => {
  let calls = 0;
  page.on("request", (r) => {
    if (r.url().endsWith("/api/ai/recipe")) calls++;
  });
  await page.goto("/create?q=moon%20cheese%20pie");
  const title = page.getByRole("heading", { level: 1, name: "Quick moon cheese pie" });
  await expect(title).toBeVisible();
  expect(calls).toBe(1);
  await page.reload();
  await expect(title).toBeVisible();
  expect(calls).toBe(1);

  // Its shopping list items lead back to it, although it was never saved.
  await page.getByRole("button", { name: /^Add \d+ missing to my list$/ }).click();
  await page.goto("/list");
  await page.getByRole("link", { name: "Quick moon cheese pie" }).click();
  await expect(title).toBeVisible();

  // Un-saving it while it's open doesn't make it vanish.
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await page.getByRole("button", { name: "Saved", exact: true }).click();
  await expect(title).toBeVisible();
  expect(calls).toBe(1);

  await page.goto("/create?q=moon%20cheese%20pie");
  await page.getByRole("button", { name: "Write a different version" }).click();
  await expect.poll(() => calls).toBe(2);
  await expect(title).toBeVisible();
});

test("long AI answers and long conversations stay whole", async ({ page }) => {
  const long = `${"Fry the onions slowly. ".repeat(80)}The very end.`;
  await page.route("**/api/ai/ask", (route) => route.fulfill({ status: 200, contentType: "text/plain", body: long }));
  await page.goto("/recipe/pk-chicken-karahi");
  const conversation = page.getByRole("list", { name: "Conversation" });
  for (let i = 1; i <= 6; i++) {
    await page.getByRole("textbox", { name: "Your question" }).fill(`Question ${i}`);
    await page.getByRole("button", { name: "Ask", exact: true }).click();
    await expect(conversation.getByText("The very end.")).toHaveCount(i);
  }
  await expect(conversation).toContainText("Question 1");
});

test("a shared ingredients link doesn't replace my own list", async ({ page }) => {
  const chips = page.getByRole("list", { name: "Your ingredients" }).getByRole("listitem");
  await page.goto("/search?have=chicken,garlic");
  await expect(chips).toHaveText(["chicken", "garlic"]);
  await page.goto("/search?have=potato,onion");
  await expect(chips).toHaveText(["chicken", "garlic"]);
  await expect(page.getByText(/^The results below are for potato, onion\./)).toBeVisible();
  await page.getByRole("button", { name: "Find recipes" }).click();
  await expect(page).toHaveURL(/have=chicken%2Cgarlic/);
  await expect(page.getByText(/^The results below are for/)).toBeHidden();
});

async function typeOnPhone(page: Page, text: string) {
  // Android keyboards send text without saying which key was pressed.
  const client = await page.context().newCDPSession(page);
  for (const char of text) await client.send("Input.insertText", { text: char });
}

test("a comma adds an ingredient on phone keyboards too", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Use what I have" }).click();
  await page.getByLabel("Add an ingredient you have").focus();
  await typeOnPhone(page, "chicken, rice, on");
  await expect(page.getByRole("list", { name: "Your ingredients" }).getByRole("listitem")).toHaveText([
    "chicken",
    "rice",
  ]);
  await expect(page.getByLabel("Add an ingredient you have")).toHaveValue("on");
});

test("typos still find recipes, and the page says so", async ({ page }) => {
  await page.goto("/search?q=biryanni");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("for “biryani”");
  await expect(page.getByText("Nothing matched “biryanni”, so these are results for biryani.")).toBeVisible();
  await expect(page.getByRole("link", { name: "Chicken Biryani" })).toBeVisible();
});

test("a slow search shows that it's working", async ({ page }) => {
  await page.goto("/");
  await page.route("**/search?**", async (route) => {
    await new Promise((r) => setTimeout(r, 1500));
    await route.continue();
  });
  await page.getByRole("searchbox", { name: "Dish, ingredient or recipe link" }).fill("teriyaki");
  await page.getByRole("button", { name: "Search", exact: true }).click();
  await expect(page.getByRole("button", { name: "Searching…" })).toBeVisible();
  await expect(page.getByText("Loading…")).toBeAttached();
  await expect(page).toHaveURL(/\/search\?q=teriyaki/);
  await expect(page.getByText("Loading…")).not.toBeAttached();
});

test("going offline is explained, and the page stays", async ({ page, context }) => {
  await page.goto("/");
  await context.setOffline(true);
  await expect(page.getByText(/^You're offline\./)).toBeVisible();
  await page.getByRole("searchbox", { name: "Dish, ingredient or recipe link" }).fill("teriyaki");
  await page.getByRole("button", { name: "Search", exact: true }).click();
  await expect(page.getByText(/^You're offline, so that page can't open\./)).toBeVisible();
  await page.getByRole("link", { name: "Chicken Karahi" }).first().click();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole("searchbox")).toHaveValue("teriyaki");
  await context.setOffline(false);
  await expect(page.getByText(/^You're offline/)).toBeHidden();
  await page.getByRole("button", { name: "Search", exact: true }).click();
  await expect(page).toHaveURL(/\/search\?q=teriyaki/);
});

test("the phone's address bar matches the dark theme", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("bitebox:theme", "dark"));
  await page.goto("/");
  const color = page.locator('meta[name="theme-color"]').first();
  await expect(color).toHaveAttribute("content", "#15110e");
  await page.getByRole("link", { name: "Browse all recipes" }).click();
  await expect(page).toHaveURL(/\/search$/);
  await expect(color).toHaveAttribute("content", "#15110e");
});

test("Double says that amounts inside the steps don't change", async ({ page, isMobile }) => {
  await page.goto("/recipe/52772-teriyaki-chicken-casserole");
  if (isMobile) await page.getByRole("button", { name: "Method", exact: true }).click();
  await expect(page.getByText(/^You chose Double\./)).toBeHidden();
  if (isMobile) await page.getByRole("button", { name: "Ingredients", exact: true }).click();
  await page.getByRole("button", { name: "Double" }).click();
  if (isMobile) await page.getByRole("button", { name: "Method", exact: true }).click();
  await expect(page.getByText(/^You chose Double\./)).toBeVisible();
});
