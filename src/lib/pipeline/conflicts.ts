import { computeSettlement, type SettleOptions } from "../engine/settle";
import { CATEGORY_LABEL, type Bill, type Category, type Citation, type PolicyTerms } from "../engine/types";
import { verifyQuote } from "../verify/quotes";

/** A head on which two clauses of the wording disagree, with what the insurer pays under each reading. */
export interface WordingConflict {
  head: Category;
  headLabel: string;
  /** The clause that puts the head at the room rate. */
  includeClause: Citation;
  /** The clause that leaves the head out. */
  excludeClause: Citation;
  /** Whether the figures on screen use the reading that includes the head. */
  shownReading: "included" | "excluded";
  payableIfIncludedPaise: number;
  payableIfExcludedPaise: number;
  /** How much more the insurer pays under the reading that leaves the head out. */
  differencePaise: number;
}

/**
 * Turns the model's list of disputed heads into checked conflicts. A conflict is kept only when both quotes
 * are found word for word in the policy text and the two readings give a different payout. Code computes
 * both payouts with the same engine, so the model never states an amount.
 */
const same = (a: string | undefined, b: string | undefined) =>
  !!a && !!b && a.replace(/\s+/g, " ").trim().toLowerCase() === b.replace(/\s+/g, " ").trim().toLowerCase();

export function wordingConflicts(bill: Bill, policy: PolicyTerms, policyText: string | null, opts: SettleOptions = {}): WordingConflict[] {
  const disputed = policy.proportionate.disputed ?? [];
  if (!policy.proportionate.applies || !policyText || disputed.length === 0) return [];
  const out: WordingConflict[] = [];
  const seen = new Set<Category>();
  for (const d of disputed) {
    // "other" never takes the deduction, the room and ICU are capped by their own limits, and a head is reported once.
    if (d.head === "other" || d.head === "room" || d.head === "icu" || seen.has(d.head)) continue;
    // Two sides of a conflict must be two different clauses.
    if (same(d.includeClause.quote, d.excludeClause.quote) || same(d.includeClause.ref, d.excludeClause.ref)) continue;
    if (!verifyQuote(policyText, d.includeClause.quote).ok || !verifyQuote(policyText, d.excludeClause.quote).ok) continue;
    const base = policy.proportionate.appliesTo.filter((h) => h !== d.head);
    const withHead = { ...policy, proportionate: { ...policy.proportionate, appliesTo: [...base, d.head] } };
    const withoutHead = { ...policy, proportionate: { ...policy.proportionate, appliesTo: base } };
    let inc: number;
    let exc: number;
    try {
      inc = computeSettlement(bill, withHead, opts).payablePaise;
      exc = computeSettlement(bill, withoutHead, opts).payablePaise;
    } catch {
      continue;
    }
    if (inc === exc) continue;
    seen.add(d.head);
    out.push({
      head: d.head,
      headLabel: CATEGORY_LABEL[d.head],
      includeClause: d.includeClause,
      excludeClause: d.excludeClause,
      shownReading: policy.proportionate.appliesTo.includes(d.head) ? "included" : "excluded",
      payableIfIncludedPaise: inc,
      payableIfExcludedPaise: exc,
      differencePaise: Math.abs(exc - inc),
    });
  }
  return out;
}
