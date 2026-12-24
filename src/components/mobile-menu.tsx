"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";
import { activeLink, type NavLink } from "@/lib/nav";

/**
 * The phone menu. It's a <details> element, so it opens without JavaScript; the script closes it
 * after a link is followed (the header stays on screen between pages), on Escape, and on a tap
 * outside it.
 */
export function MobileMenu({ links }: { links: NavLink[] }) {
  const ref = useRef<HTMLDetailsElement>(null);
  const pathname = usePathname();
  const active = activeLink(pathname);

  useEffect(() => {
    if (ref.current) ref.current.open = false;
  }, [pathname]);

  useEffect(() => {
    const close = (event: Event) => {
      const menu = ref.current;
      if (!menu?.open) return;
      if (event instanceof KeyboardEvent) {
        if (event.key !== "Escape") return;
        menu.open = false;
        menu.querySelector("summary")?.focus();
        return;
      }
      if (!menu.contains(event.target as Node)) menu.open = false;
    };
    document.addEventListener("keydown", close);
    document.addEventListener("pointerdown", close);
    return () => {
      document.removeEventListener("keydown", close);
      document.removeEventListener("pointerdown", close);
    };
  }, []);

  return (
    <details ref={ref} className="relative md:hidden">
      <summary className="grid size-10 cursor-pointer list-none place-items-center rounded-full hover:bg-surface-3 [&::-webkit-details-marker]:hidden">
        <span className="sr-only">Menu</span>
        <svg viewBox="0 0 20 20" className="size-5" aria-hidden="true">
          <path d="M3 5.5h14M3 10h14M3 14.5h14" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
        </svg>
      </summary>
      <nav
        aria-label="Menu"
        className="absolute right-0 top-12 w-56 rounded-2xl border border-line bg-surface p-2 shadow-xl"
      >
        {links.map((link) => (
          <Link
            key={link.href}
            href={link.href}
            onClick={() => {
              if (ref.current) ref.current.open = false;
            }}
            aria-current={active === link.href ? "page" : undefined}
            className="block rounded-xl px-4 py-3 font-semibold hover:bg-surface-3 aria-[current=page]:text-brand"
          >
            {link.label}
          </Link>
        ))}
      </nav>
    </details>
  );
}
