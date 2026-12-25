import type { MetadataRoute } from "next";
import { countCuisines, getCatalog, getCategories, getLocalCatalog } from "@/lib/mealdb";
import { retrySoon } from "@/lib/retry-soon";
import { absoluteUrl } from "@/lib/site";
import type { Category } from "@/lib/types";

export const revalidate = 86400;

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const pages: MetadataRoute.Sitemap = [
    { url: absoluteUrl("/"), changeFrequency: "daily", priority: 1 },
    { url: absoluteUrl("/cuisines"), changeFrequency: "weekly", priority: 0.7 },
    { url: absoluteUrl("/about"), changeFrequency: "yearly", priority: 0.3 },
    { url: absoluteUrl("/privacy"), changeFrequency: "yearly", priority: 0.2 },
  ];
  let records = getLocalCatalog().records;
  let categories: Category[] = [];
  try {
    [records, categories] = await Promise.all([getCatalog().then((c) => c.records), getCategories()]);
  } catch (error) {
    console.error("[sitemap] recipe library unavailable, listing Bitebox's own recipes", error);
    await retrySoon();
  }
  for (const c of countCuisines(records))
    pages.push({ url: absoluteUrl(`/cuisine/${c.slug}`), changeFrequency: "weekly", priority: 0.6 });
  for (const c of categories)
    pages.push({ url: absoluteUrl(`/category/${c.slug}`), changeFrequency: "weekly", priority: 0.6 });
  for (const r of records)
    pages.push({ url: absoluteUrl(`/recipe/${r.summary.slug}`), changeFrequency: "monthly", priority: 0.8 });
  return pages;
}
