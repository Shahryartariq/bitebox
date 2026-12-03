import type { Metadata } from "next";
import { ShoppingList } from "@/components/shopping-list";

export const metadata: Metadata = {
  title: "Shopping list",
  robots: { index: false, follow: true },
};

export default function ListPage() {
  return (
    <div className="mx-auto max-w-6xl px-4 pt-10 sm:px-6">
      <h1 className="text-4xl sm:text-5xl">Shopping list</h1>
      <p className="mt-3 max-w-prose text-muted">Saved in this browser. Tick things off as you shop.</p>
      <ShoppingList />
    </div>
  );
}
