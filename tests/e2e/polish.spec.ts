import { expect, test } from "./fixtures";

const RECIPE = "/recipe/52772-teriyaki-chicken-casserole";

test("everything you tap is at least 24 pixels in both directions", async ({ page, isMobile }) => {
  test.skip(!isMobile, "Tap targets matter on phones.");
  await page.addInitScript(() => {
    localStorage.setItem("bitebox:pantry", JSON.stringify(["chicken", "rice"]));
    const recipe = { title: "Dal", href: "/recipe/pk-daal-chawal" };
    const item = { id: "a", text: "1 lemon", name: "lemon", done: false, recipe };
    localStorage.setItem("bitebox:list", JSON.stringify([item, { ...item, id: "b", done: true }]));
    localStorage.setItem("bitebox:saved", JSON.stringify([{ key: "k", savedAt: 1, ...recipe }]));
  });
  for (const path of ["/", "/search?have=chicken,rice", "/search?q=chicken", RECIPE, "/list", "/saved", "/about"]) {
    await page.goto(path);
    await expect(page.locator("h1")).toBeVisible();
    await page.waitForLoadState("networkidle");
    const small = await page.evaluate(() =>
      [...document.querySelectorAll<HTMLElement>("a, button, input, summary, textarea")].flatMap((el) => {
        const box = el.getBoundingClientRect();
        const style = getComputedStyle(el);
        // Links inside a sentence are exempt (WCAG 2.5.8), and so is what isn't on screen.
        if (!box.width || style.visibility === "hidden" || el.closest(".sr-only")) return [];
        if (style.display === "inline" && el.closest("p, figcaption, nav[aria-label=Breadcrumb]")) return [];
        // A card's link covers the whole card through ::after.
        if (getComputedStyle(el, "::after").position === "absolute") return [];
        const name = (el.getAttribute("aria-label") ?? el.textContent ?? el.id).trim() || el.id;
        return box.width < 24 || box.height < 24 ? [`${name} ${Math.round(box.width)}x${Math.round(box.height)}`] : [];
      }),
    );
    expect(small, path).toEqual([]);
  }
});

test("the menu marks the page that's open", async ({ page, isMobile }) => {
  test.skip(isMobile, "Phones have the tab bar.");
  const menu = page.getByRole("navigation", { name: "Main" });
  for (const [path, label] of [
    ["/search", "All recipes"],
    ["/cuisine/pakistan", "Pakistani"],
    ["/cuisine/india", "Cuisines"],
    ["/list", "Shopping list"],
  ] as const) {
    await page.goto(path);
    await expect(menu.locator('[aria-current="page"]')).toHaveText([label]);
  }
  await page.goto("/about");
  await expect(menu.locator('[aria-current="page"]')).toHaveCount(0);
});

test("a missing page says so in its title", async ({ page }) => {
  const res = await page.goto("/nope");
  expect(res?.status()).toBe(404);
  await expect(page).toHaveTitle("Page not found | Bitebox");
});

test("scrolling past the end of a sheet doesn't move the page behind it", async ({ page }) => {
  await page.goto(RECIPE);
  await page.getByRole("button", { name: "Ask AI", exact: true }).click();
  const sheet = page.getByRole("dialog", { name: "Ask AI about this recipe" }).locator("> div");
  await expect(sheet).toHaveCSS("overscroll-behavior-y", "contain");
});

test("pages open without console errors or warnings", async ({ page }) => {
  const messages: string[] = [];
  page.on("console", (m) => {
    if (["error", "warning"].includes(m.type())) messages.push(m.text());
  });
  page.on("pageerror", (e) => messages.push(e.message));
  for (const path of ["/", "/search?q=chicken", RECIPE, "/cuisine/pakistan", "/list", "/create"]) {
    await page.goto(path);
    await page.waitForLoadState("networkidle");
  }
  expect(messages).toEqual([]);
});

test("opening one page doesn't download another page's big photos", async ({ page, isMobile }) => {
  const photos: string[] = [];
  page.on("request", (r) => {
    if (/images\.unsplash\.com/.test(r.url())) photos.push(r.url());
  });
  await page.goto("/about");
  if (isMobile) await page.locator("summary").click();
  await page.waitForLoadState("networkidle");
  await page.waitForTimeout(500);
  expect(photos).toEqual([]);
});

test("phones get the small copy of card photos", async ({ page, isMobile }) => {
  test.skip(!isMobile, "Phones only.");
  await page.goto("/search?q=beef");
  const card = page.getByRole("list", { name: "Recipes" }).locator('img[src*="themealdb"]').first();
  await expect.poll(() => card.evaluate((img: HTMLImageElement) => img.currentSrc)).toMatch(/\/medium$/);
});

test("the pictures of dish types are small files", async ({ page }) => {
  await page.goto("/");
  const pictures = page.locator("section[aria-labelledby=types-title] img");
  expect(await pictures.count()).toBeGreaterThan(0);
  for (const src of await pictures.evaluateAll((all) => all.map((img) => (img as HTMLImageElement).srcset))) {
    // The original is a 100 KB PNG; Next makes a copy for the size on screen.
    expect(src).toMatch(/^\/_next\/image\?url=.*w=96.* 1x, .*w=256.* 2x$/);
  }
});

test("shared links carry a title, address, site name and picture", async ({ page }) => {
  for (const [path, title] of [
    ["/", "Bitebox: Find a recipe. Fix what's missing."],
    [RECIPE, "Teriyaki Chicken Casserole"],
    ["/cuisine/pakistan", "Pakistani recipes"],
    ["/category/chicken", "Chicken recipes"],
    ["/cuisines", "Recipes by cuisine"],
    ["/about", "About"],
  ] as const) {
    await page.goto(path);
    const og = (name: string) => page.locator(`meta[property="og:${name}"]`);
    await expect(og("title"), path).toHaveAttribute("content", title);
    await expect(og("site_name"), path).toHaveAttribute("content", "Bitebox");
    await expect(og("url"), path).toHaveAttribute("content", new RegExp(`${path === "/" ? "" : path}/?$`));
    await expect(og("image").first(), path).toHaveAttribute("content", /^https?:\/\//);
    await expect(og("description"), path).toHaveAttribute("content", /.{30}/);
  }
});

test("the home page names the site for search engines", async ({ page }) => {
  await page.goto("/");
  const blocks = await page.locator('script[type="application/ld+json"]').allTextContents();
  const graph = blocks.flatMap((b) => JSON.parse(b)["@graph"] ?? []);
  expect(graph.find((n) => n["@type"] === "WebSite")).toMatchObject({ name: "Bitebox" });
  expect(graph.find((n) => n["@type"] === "Organization")?.logo).toMatch(/\.png$/);
});

test("the app can be installed with sharp icons", async ({ request }) => {
  const manifest = await (await request.get("/manifest.webmanifest")).json();
  for (const [sizes, purpose] of [
    ["192x192", "any"],
    ["512x512", "any"],
    ["512x512", "maskable"],
  ]) {
    const icon = manifest.icons.find(
      (i: { sizes: string; purpose?: string }) => i.sizes === sizes && i.purpose === purpose,
    );
    const png = await (await request.get(icon.src)).body();
    expect(png.subarray(1, 4).toString()).toBe("PNG");
    expect(`${png.readUInt32BE(16)}x${png.readUInt32BE(20)}`).toBe(sizes);
  }
});

test("search engines may read the pages that ask not to be listed", async ({ request }) => {
  const robots = await (await request.get("/robots.txt")).text();
  // Blocking these would hide their "noindex". /create and /import stay blocked: each visit costs an AI call or a download.
  expect(robots).not.toMatch(/Disallow: \/(saved|list)/);
  expect(robots).toContain("Disallow: /create");
});
