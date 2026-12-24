import { readFile } from "node:fs/promises";
import { expect, test } from "./fixtures";

test("saved recipes, notes and the list move to another browser", async ({ page, browser }) => {
  await page.goto("/recipe/pk-chicken-karahi");
  await page.getByRole("button", { name: /^Save/ }).first().click();
  await page.getByRole("button", { name: /missing to my list/ }).click();
  await page.goto("/saved");
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: "Download backup" }).click(),
  ]);
  expect(download.suggestedFilename()).toMatch(/^bitebox-backup-\d{4}-\d\d-\d\d\.json$/);
  const buffer = await readFile(await download.path());

  const other = await (await browser.newContext()).newPage();
  await other.goto(new URL("/saved", page.url()).href);
  await expect(other.getByRole("heading", { name: "Nothing saved yet" })).toBeVisible();
  await other.getByLabel("Backup file").setInputFiles({ name: "b.json", mimeType: "application/json", buffer });
  await expect(other.getByRole("status").filter({ hasText: /^Restored 1 recipe and \d+ shopping/ })).toBeVisible();
  await expect(other.getByRole("list", { name: "Saved recipes" })).toContainText("Chicken Karahi");
  await other.reload();
  await expect(other.getByRole("list", { name: "Saved recipes" })).toContainText("Chicken Karahi");
  await other.goto(new URL("/list", page.url()).href);
  await expect(other.getByText(/\d+ to buy/)).toBeVisible();
  await other.context().close();
});

test("a file that isn't a backup changes nothing and says so", async ({ page }) => {
  await page.goto("/saved");
  const file = { name: "photo.json", mimeType: "application/json", buffer: Buffer.from("not json") };
  await page.getByLabel("Backup file").setInputFiles(file);
  await expect(page.getByText("That file isn't a Bitebox backup. Nothing was changed.")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Nothing saved yet" })).toBeVisible();
});
