import type { Metadata } from "next";
import { CreateRecipe } from "@/components/create-recipe";

export const metadata: Metadata = {
  title: "Write a recipe with AI",
  robots: { index: false, follow: false },
};

type Params = Promise<{ q?: string | string[]; have?: string | string[]; saved?: string | string[] }>;
const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";

export default async function CreatePage({ searchParams }: { searchParams: Params }) {
  const params = await searchParams;
  const have = first(params.have)
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean)
    .slice(0, 20);
  const prompt = first(params.q).slice(0, 140);
  const savedKey = first(params.saved) || undefined;
  // A new request starts clean instead of showing the previous recipe while it's being written.
  return (
    <CreateRecipe
      key={`${prompt}|${have.join(",")}|${savedKey ?? ""}`}
      prompt={prompt}
      have={have}
      savedKey={savedKey}
    />
  );
}
