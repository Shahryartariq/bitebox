import { expect, test } from "./fixtures";

test("cook a recipe step by step, with a timer", async ({ page }) => {
  await page.clock.install();
  await page.goto("/recipe/pk-chicken-karahi");
  await page.getByRole("button", { name: "Double" }).click();
  await page.getByRole("button", { name: "Start cooking" }).first().click();

  const cook = page.getByRole("dialog", { name: "Chicken Karahi" });
  await expect(cook).toBeVisible();
  await expect(page).toHaveURL(/#cook$/);
  await expect(cook.getByRole("heading", { name: "Get these ready" })).toBeVisible();
  // Amounts follow the Double setting.
  await expect(cook).toContainText("2 kg chicken, bone-in, cut into small pieces");

  await cook.getByRole("button", { name: "Start" }).click();
  await expect(cook).toContainText("Step 1 of 6");
  const forStep = cook
    .locator("div")
    .filter({ has: page.getByRole("heading", { name: "For this step" }) })
    .last();
  await expect(forStep).toContainText("⅔ cup oil or ghee");
  await expect(forStep).toContainText("2 kg chicken");

  await cook.getByRole("button", { name: "Start the 6 min timer" }).click();
  const timers = cook.getByRole("list", { name: "Timers" });
  await expect(timers).toContainText("Step 1 · 6:00");
  await page.clock.fastForward("06:01");
  await expect(timers).toContainText("Step 1 · Time's up");

  // Arrow keys move between steps.
  await page.keyboard.press("ArrowRight");
  await expect(cook).toContainText("Step 2 of 6");
  await expect(cook).toContainText("2 tbsp ginger paste");

  // The phone's Back button closes cook mode and stays on the recipe.
  await page.goBack();
  await expect(cook).toBeHidden();
  await expect(page).toHaveURL(/\/recipe\/pk-chicken-karahi$/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Chicken Karahi");

  // The finished timer stays on screen, and cook mode opens where the cook left off.
  await page.getByRole("button", { name: "Open cook mode" }).click();
  await expect(cook).toContainText("Step 2 of 6");
  await cook.getByRole("button", { name: "Dismiss the step 1 timer" }).click();
  await cook.getByRole("button", { name: "Exit cook mode" }).click();
  await expect(cook).toBeHidden();
  await expect(page).toHaveURL(/\/recipe\/pk-chicken-karahi$/);
});

test("the last step ends cook mode", async ({ page }) => {
  await page.goto("/recipe/52772-teriyaki-chicken-casserole#cook");
  const cook = page.getByRole("dialog", { name: "Teriyaki Chicken Casserole" });
  await expect(cook).toBeVisible();
  const next = cook.getByRole("navigation", { name: "Steps" });
  await next.getByRole("button", { name: "Start" }).click();
  while (!(await next.getByRole("button", { name: "Finish" }).isVisible())) {
    await next.getByRole("button", { name: "Next" }).click();
  }
  await next.getByRole("button", { name: "Finish" }).click();
  await expect(cook.getByRole("heading", { name: "That's it. Enjoy your Teriyaki Chicken Casserole!" })).toBeVisible();
  await cook.getByRole("button", { name: "Back to the recipe" }).click();
  await expect(cook).toBeHidden();
  await expect(page).toHaveURL(/\/recipe\/52772-teriyaki-chicken-casserole$/);
});

test("swaps carry into cook mode", async ({ page }) => {
  await page.goto("/recipe/52772-teriyaki-chicken-casserole");
  await page.getByRole("button", { name: "Don't have brown sugar?" }).click();
  await page.getByRole("button", { name: "Use Sample swap for brown sugar instead" }).click();
  await page.getByRole("button", { name: "Start cooking" }).first().click();
  await expect(page.getByRole("dialog", { name: "Teriyaki Chicken Casserole" })).toContainText(
    "Same amount of sample swap (instead of brown sugar)",
  );
});

test("ask AI from anywhere on the page", async ({ page }) => {
  await page.goto("/recipe/pk-chicken-karahi");
  await page.getByRole("button", { name: "Ask AI", exact: true }).click();
  const sheet = page.getByRole("dialog", { name: "Ask AI about this recipe" });
  await expect(sheet).toBeVisible();
  await sheet.getByRole("button", { name: "Make it spicier" }).click();
  await expect(sheet.getByRole("list", { name: "Conversation" })).toContainText("Chicken Karahi");
  await sheet.getByRole("button", { name: "Close" }).click();
  await expect(sheet).toBeHidden();

  // The same conversation is in the section at the end of the page.
  const section = page.getByRole("region", { name: "Ask AI about this recipe" });
  await section.scrollIntoViewIfNeeded();
  await expect(section.getByRole("list", { name: "Conversation" })).toContainText("Make it spicier");
});

test("phones switch between ingredients and method", async ({ page, isMobile }) => {
  test.skip(!isMobile, "Wide screens show both side by side.");
  await page.goto("/recipe/pk-chicken-karahi");
  await expect(page.getByRole("heading", { name: "Ingredients", exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Method", exact: true })).toBeHidden();
  await page.getByRole("button", { name: "Method", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Method", exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Ingredients", exact: true })).toBeHidden();
  await page.getByRole("button", { name: "Ingredients", exact: true }).click();
  await expect(page.getByRole("checkbox", { name: /garam masala/ })).toBeVisible();
});

test("cook mode and the AI sheet have no accessibility violations", async ({ page }) => {
  const { default: AxeBuilder } = await import("@axe-core/playwright");
  const check = async () => {
    const results = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21aa", "best-practice"])
      .analyze();
    expect(results.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`)).toEqual([]);
  };
  await page.goto("/recipe/pk-chicken-karahi#cook");
  const cook = page.getByRole("dialog", { name: "Chicken Karahi" });
  await expect(cook).toBeVisible();
  await check();
  await cook.getByRole("button", { name: "Start", exact: true }).click();
  await cook.getByRole("button", { name: "Start the 6 min timer" }).click();
  await check();
  await cook.getByRole("button", { name: "Ask AI" }).click();
  await expect(page.getByRole("dialog", { name: "Ask AI about this recipe" })).toBeVisible();
  await check();
});
