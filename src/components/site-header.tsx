import Link from "next/link";
import { NAV_LINKS } from "@/lib/nav";
import { LogoMark } from "./logo";
import { MainNav } from "./main-nav";
import { MobileMenu } from "./mobile-menu";
import { ThemeToggle } from "./theme-toggle";

export function SiteHeader() {
  return (
    <header data-site-header className="sticky top-0 z-40 border-b border-line bg-bg/95 backdrop-blur">
      <div className="mx-auto flex max-w-6xl items-center gap-2 px-4 py-2.5 sm:px-6">
        <Link href="/" className="mr-auto flex items-center gap-2 rounded-md" aria-label="Bitebox home">
          <LogoMark className="size-8" />
          <span className="text-[1.35rem] font-extrabold tracking-tight">Bitebox</span>
        </Link>

        <MainNav />

        <ThemeToggle />

        <MobileMenu links={NAV_LINKS} />
      </div>
    </header>
  );
}
