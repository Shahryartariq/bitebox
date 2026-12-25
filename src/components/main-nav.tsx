"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { activeLink, NAV_LINKS } from "@/lib/nav";

/** The menu on wide screens. */
export function MainNav() {
  const active = activeLink(usePathname());
  return (
    <nav aria-label="Main" className="hidden items-center gap-1 font-semibold md:flex">
      {NAV_LINKS.map((link) => (
        <Link
          key={link.href}
          href={link.href}
          aria-current={link.href === active ? "page" : undefined}
          className="rounded-full px-3.5 py-2 hover:bg-surface-3 aria-[current=page]:bg-brand-soft aria-[current=page]:text-brand"
        >
          {link.label}
        </Link>
      ))}
    </nav>
  );
}
