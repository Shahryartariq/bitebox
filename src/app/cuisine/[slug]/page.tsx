import type { Metadata } from "next";
import { notFound, permanentRedirect } from "next/navigation";
import { ListingPage } from "@/components/listing-page";
import { PAKISTAN_BANNER } from "@/data/pakistani";
import { CUISINE_WORDS } from "@/lib/cuisine-names";
import { unsplashAt } from "@/lib/images";
import { LOCAL_CUISINE, unsplashCredit, unsplashUrl } from "@/lib/local-recipes";
import { getCuisine } from "@/lib/mealdb";
import { pageMetadata } from "@/lib/page-metadata";
import { slugify } from "@/lib/text";

/** "/cuisine/indian" → "/cuisine/india", when the word belongs to exactly one country. */
function countryForWord(slug: string): string | undefined {
  const word = slug.replace(/-/g, " ");
  const matches = Object.entries(CUISINE_WORDS).filter(([, words]) => words.includes(word));
  return matches.length === 1 ? matches[0]![0] : undefined;
}

export const revalidate = 86400;
export const dynamicParams = true;
export function generateStaticParams() {
  return [];
}

type Params = Promise<{ slug: string }>;

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const data = await getCuisine((await params).slug).catch(() => null);
  if (!data) return { title: "Cuisine not found" };
  const { cuisine } = data;
  const isPakistan = cuisine.name === LOCAL_CUISINE;
  return pageMetadata({
    title: isPakistan ? "Pakistani recipes" : `${cuisine.name} recipes`,
    description: `${cuisine.count} ${cuisine.count === 1 ? "recipe" : "recipes"} from ${cuisine.name}, with swaps and tips from the AI kitchen helper.`,
    path: `/cuisine/${cuisine.slug}`,
    image: isPakistan ? { url: unsplashAt(unsplashUrl(PAKISTAN_BANNER.id), 1200, 630 / 1200), alt: "" } : undefined,
  });
}

export default async function CuisinePage({ params }: { params: Params }) {
  const { slug } = await params;
  const data = await getCuisine(slug);
  if (!data) {
    const country = countryForWord(slug);
    if (country) permanentRedirect(`/cuisine/${slugify(country)}`);
    notFound();
  }
  const { cuisine, recipes } = data;
  const isPakistan = cuisine.name === LOCAL_CUISINE;
  return (
    <ListingPage
      title={isPakistan ? "Pakistani recipes" : `${cuisine.name} recipes`}
      intro={
        isPakistan
          ? `${recipes.length} Pakistani recipes written for home kitchens: biryani, karahi, nihari, kebabs, daal and sweets. Every recipe has an AI helper for swaps and changes.`
          : `${recipes.length} ${recipes.length === 1 ? "recipe" : "recipes"} from ${cuisine.name}.`
      }
      banner={
        isPakistan
          ? { src: unsplashUrl(PAKISTAN_BANNER.id, 1600), credit: unsplashCredit(PAKISTAN_BANNER.by) }
          : undefined
      }
      recipes={recipes}
      crumbs={[
        { name: "Home", path: "/" },
        { name: "Cuisines", path: "/cuisines" },
        { name: cuisine.name, path: `/cuisine/${cuisine.slug}` },
      ]}
    />
  );
}
