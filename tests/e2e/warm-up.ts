import type { FullConfig } from "@playwright/test";

/**
 * A new server loads each route's code on its first visit. Do that once before ten browsers start at
 * the same moment, so the first tests measure the site and not a busy computer.
 */
export default async function warmUp(config: FullConfig) {
  const base = config.projects[0]!.use.baseURL!;
  const json = { "content-type": "application/json", "x-real-ip": "198.18.0.1" };
  const recipe = { kind: "bitebox", id: "pk-chicken-karahi" };
  const post = (path: string, body: unknown) =>
    fetch(`${base}/api/ai/${path}`, { method: "POST", headers: json, body: JSON.stringify(body) });
  const responses = [
    ...(await Promise.all(
      ["/", "/search?q=chicken", "/recipe/pk-chicken-karahi", "/create", "/import"].map((p) => fetch(base + p)),
    )),
    await post("substitute", { recipe, ingredient: { measure: "", name: "oil" } }),
    await post("ask", { recipe, messages: [{ role: "user", content: "Spicier?" }] }),
    await post("recipe", { prompt: "soup" }),
  ];
  for (const res of responses) {
    if (!res.ok) throw new Error(`${res.url} answered ${res.status}. Is this Bitebox, built with sample data?`);
    await res.arrayBuffer();
  }
}
