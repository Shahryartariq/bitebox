import { expect, test } from "./fixtures";

const RECIPE = "/recipe/pk-chicken-karahi";

test("damaged data in the browser doesn't stop any page", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.addInitScript(() => {
    if (sessionStorage.getItem("damaged")) return;
    sessionStorage.setItem("damaged", "1");
    for (const name of ["saved", "pantry", "list", "recent", "notes", "cooked", "ai", "cooking", "timers"])
      localStorage.setItem(`bitebox:${name}`, name.length % 2 ? "[null,5,{}]" : "null");
  });
  for (const path of ["/", "/saved", "/list", "/search?q=chicken", "/create"]) {
    await page.goto(path);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  }
  await page.goto(RECIPE);
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByRole("button", { name: "Saved", exact: true })).toBeVisible();
  await page.getByRole("button", { name: /Add \d+ missing to my list/ }).click();
  await expect(page.getByText(/Added \d+ to your shopping list/)).toBeVisible();
  expect(errors).toEqual([]);
});

test("swaps: errors and odd answers are explained, and can be tried again", async ({ page }) => {
  const answers = [
    { status: 429, body: JSON.stringify({ error: "You've asked a lot in a short time. Try again in 40 seconds." }) },
    { status: 200, body: "{}" },
    { status: 502, body: "<h1>Bad gateway</h1>" },
  ];
  await page.route("**/api/ai/substitute", async (route) => {
    const answer = answers.shift();
    if (answer) await route.fulfill({ ...answer, contentType: "application/json" });
    else await route.continue();
  });
  await page.goto(RECIPE);
  await page.getByRole("button", { name: "Don't have garam masala?" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("alert")).toContainText("Try again in 40 seconds");
  await dialog.getByRole("button", { name: "Try again" }).click();
  await expect(dialog.getByRole("alert")).toContainText("incomplete");
  await dialog.getByRole("button", { name: "Try again" }).click();
  await expect(dialog.getByRole("alert")).toContainText("Something went wrong");
  await dialog.getByRole("button", { name: "Try again" }).click();
  await expect(dialog).toContainText("Sample swap for garam masala");
});

test("asking AI while offline keeps the question", async ({ page, context }) => {
  await page.goto(RECIPE);
  const section = page.getByRole("region", { name: "Ask AI about this recipe" });
  await section.getByLabel("Your question").fill("Can I freeze it?");
  await context.setOffline(true);
  await section.getByRole("button", { name: "Ask", exact: true }).click();
  await expect(section.getByRole("alert")).toContainText("offline");
  await expect(section.getByLabel("Your question")).toHaveValue("Can I freeze it?");
  await context.setOffline(false);
  await section.getByRole("button", { name: "Ask", exact: true }).click();
  await expect(section.getByRole("list", { name: "Conversation" })).toContainText("tip for Chicken Karahi");
});

test("writing a recipe explains a failure and can be tried again", async ({ page }) => {
  let failed = false;
  await page.route("**/api/ai/recipe", async (route) => {
    if (failed) return route.continue();
    failed = true;
    await route.fulfill({ status: 200, contentType: "application/json", body: '{"title":"Half"}' });
  });
  await page.goto("/create?q=lentil+soup");
  await expect(page.getByRole("alert").filter({ hasText: "incomplete" })).toBeVisible();
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Quick lentil soup");
});

test("the browser refuses to store anything: the site still works for this visit", async ({ page }) => {
  await page.addInitScript(() => {
    Storage.prototype.setItem = () => {
      throw new DOMException("full", "QuotaExceededError");
    };
  });
  await page.goto(RECIPE);
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByRole("button", { name: "Saved", exact: true })).toBeVisible();
});
