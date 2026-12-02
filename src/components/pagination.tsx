import Link from "next/link";

/** Page numbers to show: first, last, and two either side of the current page. */
export function pageList(page: number, pages: number): Array<number | "gap"> {
  const wanted = new Set([1, pages, page - 2, page - 1, page, page + 1, page + 2]);
  const list: Array<number | "gap"> = [];
  let last = 0;
  for (let n = 1; n <= pages; n++) {
    if (!wanted.has(n)) continue;
    if (n - last > 1) list.push("gap");
    list.push(n);
    last = n;
  }
  return list;
}

export function Pagination({ page, pages, href }: { page: number; pages: number; href: (page: number) => string }) {
  if (pages <= 1) return null;
  const item = "grid min-w-10 place-items-center rounded-full px-3 py-2 text-sm font-bold";
  return (
    <nav aria-label="Pages" className="mt-12 flex flex-wrap items-center justify-center gap-1">
      {page > 1 ? (
        <Link href={href(page - 1)} className={`${item} border border-line hover:border-ink`} rel="prev">
          Previous
        </Link>
      ) : null}
      {pageList(page, pages).map((n, i) =>
        n === "gap" ? (
          <span key={`gap-${i}`} className="px-1 text-muted" aria-hidden="true">
            …
          </span>
        ) : n === page ? (
          <span key={n} className={`${item} bg-ink text-bg`} aria-current="page">
            <span className="sr-only">Page </span>
            {n}
          </span>
        ) : (
          <Link key={n} href={href(n)} className={`${item} hover:bg-surface-3`}>
            <span className="sr-only">Page </span>
            {n}
          </Link>
        ),
      )}
      {page < pages ? (
        <Link href={href(page + 1)} className={`${item} border border-line hover:border-ink`} rel="next">
          Next
        </Link>
      ) : null}
    </nav>
  );
}
