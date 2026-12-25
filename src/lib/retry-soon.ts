import "server-only";
import { unstable_cache } from "next/cache";

const marker = unstable_cache(async () => true, ["retry-soon"], { revalidate: 300 });

/**
 * Call this when a page is made without its real content because a service is down. A page is kept
 * for as long as the shortest-lived thing it used, so this one is made again after five minutes.
 */
export async function retrySoon(): Promise<void> {
  await marker();
}
