import type { MetadataRoute } from "next";
import { absoluteUrl } from "@/lib/site";

export default function robots(): MetadataRoute.Robots {
  return {
    // /saved and /list aren't here: search engines must open them to see that they ask not to be
    // listed. /create and /import are, because opening one costs an AI call or a download.
    rules: [{ userAgent: "*", allow: "/", disallow: ["/api/", "/create", "/import"] }],
    sitemap: absoluteUrl("/sitemap.xml"),
  };
}
