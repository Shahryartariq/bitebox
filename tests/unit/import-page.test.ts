import { createServer, type RequestListener, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { importRecipe } from "@/lib/import/import-recipe";
import { fetchPublicPage } from "@/lib/import/safe-fetch";

const net = vi.hoisted(() => ({ origin: "", dns: [] as Array<{ address: string; family: number }>, direct: false }));

vi.mock("next/cache", () => ({ unstable_cache: (fn: unknown) => fn }));
// "https://recipes.example/…" is answered by a small server on this computer, over a real connection.
vi.mock("undici", async (original) => {
  const real = await original<typeof import("undici")>();
  return {
    ...real,
    fetch: (url: URL, init: Parameters<typeof real.fetch>[1]) => {
      if (net.direct) return real.fetch(url, init);
      return real.fetch(net.origin + url.pathname + url.search, { ...init, dispatcher: undefined });
    },
  };
});
vi.mock("node:dns", async (original) => ({
  ...(await original<typeof import("node:dns")>()),
  lookup: (_host: string, _options: unknown, done: (e: null, list: unknown) => void) => done(null, net.dns),
}));

let server: Server;
let handler: RequestListener;
beforeAll(async () => {
  server = createServer((req, res) => handler(req, res));
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  net.origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(() => {
  server.closeAllConnections();
  server.close();
});
afterEach(() => {
  net.direct = false;
  vi.restoreAllMocks();
});

const page = (recipe: object) =>
  `<html><head><title>Dal</title><script type="application/ld+json">${JSON.stringify({ "@type": "Recipe", ...recipe })}</script></head></html>`;
const html = (body: string | Buffer, type = "text/html; charset=utf-8"): RequestListener => {
  return (_req, res) => void res.writeHead(200, { "content-type": type }).end(body);
};
const LINK = "https://recipes.example/dal";
const dal = { name: "Dal", recipeIngredient: ["1 cup lentils"], recipeInstructions: ["Boil.", "Serve."] };

describe("importing a page", () => {
  it("reads the recipe, following redirects", async () => {
    handler = (req, res) => {
      if (req.url === "/dal") res.writeHead(302, { location: "/dal/full" }).end();
      else html(page(dal))(req, res);
    };
    const result = await importRecipe(LINK);
    expect(result).toMatchObject({ ok: true, recipe: { title: "Dal", steps: ["Boil.", "Serve."] } });
    expect(result.ok && result.recipe.sourceUrl).toBe("https://recipes.example/dal/full");
  });

  it("refuses a redirect into a private network", async () => {
    handler = (_req, res) => void res.writeHead(302, { location: "http://169.254.169.254/latest" }).end();
    expect(await importRecipe(LINK)).toMatchObject({ ok: false, code: "blocked-address" });
  });

  it("gives up on endless redirects", async () => {
    handler = (_req, res) => void res.writeHead(302, { location: "/dal" }).end();
    expect(await importRecipe(LINK)).toMatchObject({ ok: false, code: "http-error" });
  });

  it.each([
    [403, /doesn't let other apps/],
    [404, /doesn't exist any more/],
    [429, /too many requests/],
    [503, /having problems/],
  ])("explains HTTP %i", async (status, message) => {
    handler = (_req, res) => void res.writeHead(status).end();
    const result = await importRecipe(LINK);
    expect(result).toMatchObject({ ok: false, code: "http-error" });
    expect(!result.ok && result.message).toMatch(message);
  });

  it("refuses files that aren't pages, and pages that are too large", async () => {
    handler = html("%PDF", "application/pdf");
    expect(await importRecipe(LINK)).toMatchObject({ code: "not-html" });
    handler = (_req, res) => {
      // No content-length, so only counting what arrives can stop it.
      res.writeHead(200, { "content-type": "text/html" });
      const chunk = Buffer.alloc(512 * 1024, 32);
      for (let i = 0; i < 8; i++) res.write(chunk);
      res.end();
    };
    expect(await importRecipe(LINK)).toMatchObject({ code: "too-large" });
  });

  it("offers the page's title when there's no recipe in it", async () => {
    handler = html(`<meta content="Nani's dal" property="og:title"><title>Blog</title>`);
    expect(await importRecipe(LINK)).toMatchObject({ code: "no-recipe", title: "Nani's dal" });
  });

  it("says the page couldn't be reached when the connection drops half way", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    handler = (_req, res) => {
      res.writeHead(200, { "content-type": "text/html", "content-length": "5000" });
      res.write("<html>");
      setTimeout(() => res.destroy(), 20);
    };
    expect(await importRecipe(LINK)).toMatchObject({ code: "network", message: "The page couldn't be reached." });
    expect(log).not.toHaveBeenCalled();
  });

  it("says a page that never finishes took too long", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const timer = new AbortController();
    vi.spyOn(AbortSignal, "timeout").mockReturnValue(timer.signal);
    handler = (_req, res) => {
      res.writeHead(200, { "content-type": "text/html" });
      res.write("<html>");
      setTimeout(() => timer.abort(new DOMException("slow", "TimeoutError")), 50);
    };
    expect(await importRecipe(LINK)).toMatchObject({ code: "timeout" });
  });

  it("reads pages in other character sets", async () => {
    const latin = Buffer.from(page({ ...dal, name: "Crème brûlée" }), "latin1");
    handler = html(latin, "text/html; charset=ISO-8859-1");
    expect(await importRecipe(LINK)).toMatchObject({ recipe: { title: "Crème brûlée" } });
    handler = html(Buffer.concat([Buffer.from(`<meta charset="windows-1252">`), latin]), "text/html");
    expect(await importRecipe(LINK)).toMatchObject({ recipe: { title: "Crème brûlée" } });
    handler = html(page({ ...dal, name: "Crème" }), "text/html; charset=made-up");
    expect(await importRecipe(LINK)).toMatchObject({ recipe: { title: "Crème" } });
  });
});

describe("a public name that points to a private address", () => {
  it.each([
    [{ address: "127.0.0.1", family: 4 }],
    [{ address: "10.1.2.3", family: 4 }],
    [{ address: "::1", family: 6 }],
  ])("is refused when connecting: %o", async (address) => {
    net.direct = true;
    net.dns = [address];
    await expect(fetchPublicPage("https://rebind.example/")).rejects.toMatchObject({ code: "blocked-address" });
  });
});
