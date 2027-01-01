import { formatNumber, ingredientWords, parseQuantity } from "./ingredients";

/** Shop sections, in the order most people walk a shop. */
export const AISLES = [
  "Vegetables & fruit",
  "Meat & fish",
  "Dairy & eggs",
  "Rice, flour & grains",
  "Spices",
  "Oil, sauces & tins",
  "Baking & sweet",
  "Other",
] as const;
export type Aisle = (typeof AISLES)[number];

const words = (list: string) => new Set(list.split(" "));

const PRODUCT = words(
  "paste puree sauce ketchup stock broth bouillon cube tinned canned can tin vinegar oil ghee mayonnaise mustard chutney pickle achar jam syrup",
);
const SPICE = words(
  "salt pepper peppercorn turmeric haldi cumin zeera jeera coriander paprika cinnamon cardamom elaichi clove nutmeg mace saffron fenugreek methi ajwain fennel saunf bay oregano thyme rosemary sage spice masala seasoning curry chaat anise star mustard nigella kalonji sumac",
);
const SPICE_FORMS = words("minced seed dried");
const DAIRY = words("milk cream yogurt curd butter cheese paneer egg buttermilk khoya malai lassi");
const MEAT = words(
  "chicken beef mutton lamb goat meat keema mince fish prawn salmon tuna cod haddock bacon sausage pork turkey duck ham chorizo anchovy squid mussel crab lobster",
);
const VEG = words(
  "onion garlic ginger tomato potato carrot chilli coriander mint lemon lime spinach palak cabbage cauliflower pepper aubergine courgette pea bean mushroom apple banana avocado cucumber lettuce okra bhindi parsley basil dill spring leek celery broccoli corn sweetcorn pumpkin squash beetroot radish turnip mango orange berry strawberry blueberry raspberry grape pear peach plum cherry date fig pomegranate kale rocket shallot chive scallion fruit vegetable salad herb",
);
const GRAIN = words(
  "rice flour atta maida besan gram pasta spaghetti penne macaroni noodle bread naan roti chapati paratha bun tortilla wrap oat oats lentil dal daal chickpea semolina sooji suji couscous quinoa barley breadcrumb vermicelli",
);
const BAKING = words(
  "sugar honey chocolate cocoa vanilla baking yeast gelatin icing jaggery gur condensed custard sprinkle raisin almond cashew pistachio walnut peanut nut coconut cornstarch cornflour",
);

/** Which shop section an ingredient is usually in. */
export function aisleFor(name: string): Aisle {
  const w = ingredientWords(shoppingName(name));
  const has = (set: Set<string>) => w.some((x) => set.has(x));
  if (w.includes("coconut") && w.includes("milk")) return "Oil, sauces & tins";
  if (w.some((x) => x === "baking" || x === "cocoa" || x === "custard" || x === "icing")) return "Baking & sweet";
  if (has(PRODUCT) && !w.includes("butter")) return "Oil, sauces & tins";
  // "red chilli flakes", "garlic powder", "ground ginger": dried, so on the spice shelf. ("Ground beef" is meat.)
  const ground = /\bground\b/i.test(name) && !has(MEAT);
  if (w.includes("powder") || w.includes("flake") || ground) return "Spices";
  if (has(SPICE) && (has(SPICE_FORMS) || !has(VEG) || w.includes("salt") || w.includes("black"))) return "Spices";
  if (has(DAIRY) && !w.includes("peanut")) return "Dairy & eggs";
  if (has(MEAT)) return "Meat & fish";
  if (has(VEG)) return "Vegetables & fruit";
  if (has(GRAIN)) return "Rice, flour & grains";
  if (has(BAKING)) return "Baking & sweet";
  if (has(SPICE)) return "Spices";
  return "Other";
}

/** What to buy, without the prep: "tomatoes, chopped" → "tomatoes". */
export function shoppingName(name: string): string {
  return (name.split(",")[0] ?? name).trim();
}

const PREP =
  /\b(?:(?:very\s+)?(?:finely|roughly|thinly|coarsely|freshly)\s+)?(?:chopped|sliced|diced|minced|grated|crushed|shredded|peeled|cubed|beaten|melted|softened|halved)\b/gi;

/** One line for the list: "4 medium tomatoes". TheMealDB puts prep in the amount ("8 cloves chopped"), so that goes. */
export function shoppingText(measure: string, name: string): string {
  const amount = measure.replace(PREP, " ").replace(/\s+/g, " ").trim();
  return [amount, shoppingName(name).toLowerCase()].filter(Boolean).join(" ");
}

export interface ShareableItem {
  text: string;
  aisle: Aisle;
}

/** Plain text that reads well in WhatsApp or a notes app. */
export function listAsText(items: ShareableItem[]): string {
  const lines = ["Shopping list (Bitebox)"];
  for (const aisle of AISLES) {
    const inAisle = items.filter((i) => i.aisle === aisle);
    if (!inAisle.length) continue;
    lines.push("", aisle, ...inAisle.map((i) => `• ${i.text}`));
  }
  return lines.join("\n");
}

interface Listed {
  id: string;
  text: string;
  name: string;
  done: boolean;
  recipe?: { title: string; href: string };
}

/** One row of the shopping list: the same thing needed by one or more recipes. */
export interface ListLine<T extends Listed> {
  key: string;
  /** "3 onions", or "2 cups + 100 g flour" when the amounts can't be added up. */
  text: string;
  items: T[];
}

/** "2 large onions" for "onions" → "2 large". */
function amountOf(item: Listed): string {
  const name = shoppingName(item.name).toLowerCase();
  const text = item.text.trim();
  return name && text.toLowerCase().endsWith(name) ? text.slice(0, text.length - name.length).trim() : "";
}

/** Adds up amounts with the same unit: ["2", "1"] → "3"; ["1 cup", "100 g"] → "1 cup + 100 g". */
export function addAmounts(amounts: string[]): string {
  const totals = new Map<string, { sum: number; unit: string }>();
  const other: string[] = [];
  for (const amount of amounts) {
    const q = parseQuantity(amount);
    if (!q || q.high !== undefined) {
      if (amount) other.push(amount);
      continue;
    }
    const unit = q.rest.trim();
    const key = unit.toLowerCase().replace(/s$/, "");
    const entry = totals.get(key) ?? { sum: 0, unit };
    entry.sum += q.low;
    totals.set(key, entry);
  }
  return [...[...totals.values()].map((t) => `${formatNumber(t.sum)} ${t.unit}`.trim()), ...other].join(" + ");
}

/**
 * The list as the shopper needs it: onions for two recipes become one row with the amounts added
 * up. Things already ticked stay in rows of their own.
 */
export function combineLines<T extends Listed>(items: T[]): ListLine<T>[] {
  const groups = new Map<string, T[]>();
  for (const item of items) {
    const words = ingredientWords(shoppingName(item.name)).join(" ") || item.name.toLowerCase();
    const key = `${item.done ? "done" : "todo"}|${words}`;
    groups.set(key, [...(groups.get(key) ?? []), item]);
  }
  return [...groups.entries()].map(([key, group]) => {
    if (group.length === 1) return { key, text: group[0]!.text, items: group };
    const amounts = group.map(amountOf);
    // A line typed by hand ("2 lemons") has no separate amount; show such rows as they were written.
    if (amounts.some((a) => !a)) return { key, text: group.map((i) => i.text).join(" + "), items: group };
    const name = shoppingName(group[0]!.name)
      .replace(/\([^)]*\)/g, " ")
      .replace(/\s+/g, " ")
      .trim()
      .toLowerCase();
    return { key, text: `${addAmounts(amounts)} ${name}`, items: group };
  });
}
