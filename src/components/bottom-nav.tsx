"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useSaved, useShoppingList } from "@/lib/client/storage";
import { useHydrated } from "@/lib/client/use-hydrated";

type Tab = { href: string; label: string; icon: React.ReactNode; match: (path: string) => boolean };

const stroke = {
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 1.8,
  strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const,
};

const TABS: Tab[] = [
  {
    href: "/",
    label: "Home",
    match: (p) => p === "/",
    icon: <path {...stroke} d="M3 9.5L10 3.5l7 6V17a.5.5 0 0 1-.5.5H12.5v-5h-5v5H3.5A.5.5 0 0 1 3 17z" />,
  },
  {
    href: "/search",
    label: "Search",
    match: (p) => /^\/(search|cuisines?|category)(\/|$)/.test(p),
    icon: (
      <>
        <circle {...stroke} cx="8.5" cy="8.5" r="5.5" />
        <path {...stroke} d="M13 13l4.5 4.5" />
      </>
    ),
  },
  {
    href: "/saved",
    label: "Saved",
    match: (p) => p === "/saved",
    icon: <path {...stroke} d="M5 2.5h10a1 1 0 0 1 1 1V18l-6-3.6L4 18V3.5a1 1 0 0 1 1-1z" />,
  },
  {
    href: "/list",
    label: "List",
    match: (p) => p === "/list",
    icon: <path {...stroke} d="M7.5 5.5h9M7.5 10h9M7.5 14.5h9M3.5 5.5h.01M3.5 10h.01M3.5 14.5h.01" />,
  },
];

/** Phone tab bar: the four places people go most, one thumb away. */
export function BottomNav() {
  const pathname = usePathname();
  const { saved } = useSaved();
  const { items } = useShoppingList();
  const mounted = useHydrated();
  const counts: Record<string, number> = {
    "/saved": mounted ? saved.length : 0,
    "/list": mounted ? items.filter((i) => !i.done).length : 0,
  };

  return (
    <nav
      aria-label="Tabs"
      data-print="hide"
      className="fixed inset-x-0 bottom-0 z-40 border-t border-line bg-bg/95 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden"
    >
      <ul className="grid grid-cols-4">
        {TABS.map((tab) => {
          const active = tab.match(pathname);
          const count = counts[tab.href] ?? 0;
          const detail = tab.href === "/list" ? `${count} to buy` : `${count} ${count === 1 ? "recipe" : "recipes"}`;
          return (
            <li key={tab.href}>
              <Link
                href={tab.href}
                aria-current={active ? "page" : undefined}
                aria-label={count ? `${tab.label}, ${detail}` : undefined}
                className="flex flex-col items-center gap-0.5 pt-2 pb-1.5 text-xs font-bold text-muted aria-[current=page]:text-brand"
              >
                <span className="relative">
                  <svg viewBox="0 0 20 20" className="size-6" aria-hidden="true">
                    {tab.icon}
                  </svg>
                  {count ? (
                    <span
                      className="absolute -top-1.5 -right-3 min-w-5 rounded-full bg-brand px-1 text-center text-[0.7rem] leading-5 text-on-brand"
                      aria-hidden="true"
                    >
                      {count > 99 ? "99+" : count}
                    </span>
                  ) : null}
                </span>
                {tab.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
