import { scaleMeasure } from "./ingredients";
import type { Scale } from "./ai/quick-asks";
import type { Ingredient } from "./types";

/** What the AI is told about an ingredient the cook left out. */
export const LEFT_OUT = "left out";

/** The swap the cook picked: what to use and how much. */
export interface ChosenSwap {
  swap: string;
  amount: string;
}

/** A swap the cook applied, remembered with the amount setting it was suggested for. */
export interface AppliedSwap extends ChosenSwap {
  scale: Scale;
}

const LEAVE = /^(?:leave|omit|skip|nothing|none|do without|go without)\b/i;
const LEAVE_ONLY = /^(?:(?:leave|omit|skip) (?:it|them)(?: out| entirely)?|leave out|omit|nothing|none)$/i;
const NO_AMOUNT = /^(?:[-–—0.\s]*|none|nothing|n\/a|zero|omit|skip)$/i;

/** "Leave it out" is a choice too, but not something to put in the pan. */
export function isLeftOut({ swap, amount }: ChosenSwap): boolean {
  return LEAVE_ONLY.test(swap.trim()) || (LEAVE.test(swap.trim()) && !hasAmount({ amount }));
}

/** False for the "—" or "none" the AI writes when there's nothing to measure. */
export function hasAmount({ amount }: Pick<ChosenSwap, "amount">): boolean {
  return !NO_AMOUNT.test(amount.trim());
}

/** One line of the ingredient list in cook mode and in shared text. */
export function swapItem(swap: AppliedSwap, ingredient: Ingredient, scale: Scale): string {
  if (isLeftOut(swap)) return `Leave out the ${ingredient.name}`;
  return `${swapText(swap, scale)} (instead of ${ingredient.name})`;
}

/** The swap's amount, following any later change to Half/Double/Triple. */
export function swapText(swap: AppliedSwap, scale: Scale): string {
  if (!hasAmount(swap)) return swap.swap;
  const amount = swap.scale === scale ? swap.amount : scaleMeasure(swap.amount, scale / swap.scale);
  // The amount usually names the swap ("⅓ cup melted butter"); add the name when it doesn't.
  const said = amount.toLowerCase();
  const named = swap.swap
    .toLowerCase()
    .split(/[^a-z]+/)
    .some((word) => word.length >= 4 && said.includes(word));
  return named ? amount : `${amount} ${swap.swap}`.trim();
}
