export interface NavLink {
  href: string;
  label: string;
}

export const NAV_LINKS: NavLink[] = [
  { href: "/search", label: "All recipes" },
  { href: "/cuisine/pakistan", label: "Pakistani" },
  { href: "/cuisines", label: "Cuisines" },
  { href: "/saved", label: "Saved" },
  { href: "/list", label: "Shopping list" },
];

/** The menu link for the page that's open: other cuisines belong to "Cuisines", types of dish to "All recipes". */
export function activeLink(pathname: string): string | undefined {
  if (NAV_LINKS.some((l) => l.href === pathname)) return pathname;
  if (pathname.startsWith("/cuisine/")) return "/cuisines";
  if (pathname.startsWith("/category/")) return "/search";
  return undefined;
}
