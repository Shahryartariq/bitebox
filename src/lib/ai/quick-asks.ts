// Kept apart from the zod schemas so the browser bundle doesn't pull in zod.

export const QUICK_ASKS = {
  spicier: "Make it spicier. Tell me what to add, how much, and at which step.",
  creamier: "Make it creamier. Tell me what to add or change, how much, and at which step.",
  "no-oil": "How do I cook this without oil? Keep it from sticking or drying out.",
  "no-salt": "How do I make this without salt and still keep it tasty?",
  vegetarian: "Make this vegetarian. What should I swap and how do the steps change?",
  lighter: "Make this lighter and healthier without losing the main flavour.",
  faster: "How can I make this faster on a weeknight?",
  serve: "What should I serve with this?",
} as const;

export type QuickAsk = keyof typeof QUICK_ASKS;

/** The amounts the cook can pick on a recipe page. */
export const SCALES = [0.5, 1, 2, 3] as const;
export type Scale = (typeof SCALES)[number];
