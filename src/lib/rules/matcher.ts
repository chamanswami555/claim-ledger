import { STANDARD_ITEMS, type StandardItem } from "./standardLists";

export interface ListMatch {
  item: StandardItem;
  /** The text in the bill line that the pattern matched. */
  matchedText: string;
}

/** Lower-case, keep letters, digits, "/", "-" and "'"; collapse spaces. */
export function normaliseLine(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9/'\- ]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Find the standard-list item that a bill line describes.
 *
 * When more than one item matches, the longest matched text wins, so
 * "oxygen mask" resolves to OXYGEN MASK and not to MASK, and "face mask"
 * resolves to FACE MASK (List II) and not to MASK (List I).
 * Returns null when nothing matches: the line is then treated as payable
 * by the rules, or sent to the model for a second opinion.
 */
export function matchStandardItem(description: string): ListMatch | null {
  const text = normaliseLine(description);
  if (!text) return null;
  let best: ListMatch | null = null;
  for (const item of STANDARD_ITEMS) {
    for (const pattern of item.patterns) {
      const m = pattern.exec(text);
      if (!m) continue;
      const matchedText = m[0].trim();
      if (!best || matchedText.length > best.matchedText.length) {
        best = { item, matchedText };
      }
    }
  }
  return best;
}
