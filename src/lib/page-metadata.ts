import type { Metadata } from "next";
import { SITE_NAME } from "./site";

/**
 * Title, description, address and sharing card of a public page. Next replaces the whole
 * `openGraph` object of the layout with the page's own, so each page has to give all of it.
 */
export function pageMetadata({
  title,
  description,
  path,
  shareTitle = title,
  image,
  type = "website",
}: {
  title?: string;
  description: string;
  path: string;
  /** The title on the sharing card, when it differs from the browser tab's. */
  shareTitle?: string;
  image?: { url: string; alt: string };
  type?: "website" | "article";
}): Metadata {
  return {
    ...(title ? { title } : {}),
    description,
    alternates: { canonical: path },
    openGraph: {
      type,
      siteName: SITE_NAME,
      locale: "en_US",
      title: shareTitle,
      description,
      url: path,
      images: [image ?? { url: "/opengraph-image", width: 1200, height: 630, alt: SITE_NAME }],
    },
  };
}
