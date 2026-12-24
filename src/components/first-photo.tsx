"use client";

import type { ComponentProps } from "react";

/**
 * A photo to load right away. It's a client component on purpose: Next sends "download this now"
 * hints for eager photos in server components along with every page it fetches ahead, so visitors
 * would download the big photos of pages they never open. The page itself still gets the hint.
 */
export function FirstPhoto(props: ComponentProps<"img">) {
  // eslint-disable-next-line jsx-a11y/alt-text -- the caller gives the alt text
  return <img fetchPriority="high" {...props} />;
}
