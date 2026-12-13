import { formatINR } from "../engine/money";
import type { Settlement } from "../engine/types";

/**
 * Every rupee figure in a model-written summary must be a figure the engine
 * produced. This stops the model from stating a number it made up.
 */
export function allowedFigures(s: Settlement): Set<string> {
  const values = [
    s.billTotalPaise,
    s.payablePaise,
    s.youPayPaise,
    s.removablePaise,
    s.youPayPaise - s.removablePaise,
    ...s.findings.map((f) => f.amountPaise),
  ];
  if (s.discountPaise > 0) values.push(s.discountPaise, s.billTotalPaise - s.discountPaise);
  if (s.room) values.push(s.room.eligiblePerDayPaise, s.room.actualPerDayPaise);
  // Group totals per reason code are also legitimate figures.
  const byCode = new Map<string, number>();
  for (const f of s.findings) byCode.set(f.code, (byCode.get(f.code) ?? 0) + f.amountPaise);
  values.push(...byCode.values());
  return new Set(values.map((p) => canonFigure(formatINR(p))));
}

/** Small facts the summary may state. They are given to the model with the figures. */
export function summaryFacts(s: Settlement): { roomDaysBilled: number; deductionCount: number; removableItemCount: number } {
  return {
    roomDaysBilled: s.lines.filter((l) => l.line.category === "room").reduce((t, l) => t + (l.line.days ?? 1), 0),
    deductionCount: s.findings.length,
    removableItemCount: s.lines.filter((l) => l.listItem && l.listItem.list !== 1 && l.payablePaise === 0).length,
  };
}

/**
 * Numbers under 100 that the summary may use: the small facts above, and any number in
 * text the engine wrote (finding titles, explanations, working, clause references).
 */
export function allowedSmallNumbers(s: Settlement): { any: Set<string>; days: Set<string>; percents: Set<string> } {
  const facts = summaryFacts(s);
  const any = new Set(Object.values(facts).map(String));
  const days = new Set([String(facts.roomDaysBilled)]);
  const percents = new Set<string>();
  for (const f of s.findings) {
    const text = [f.title, f.explanation, f.working, f.citation.ref].join(" ");
    for (const m of text.matchAll(/([0-9]+(?:\.[0-9]+)?)(\s*%|\s*(?:days?|nights?)\b)?/gi)) {
      const n = canonFigure(m[1]);
      any.add(n);
      if (m[2]?.includes("%")) percents.add(n);
      else if (m[2]) days.add(n);
    }
  }
  return { any, days, percents };
}

function canonFigure(text: string): string {
  return text.replace(/[^0-9.]/g, "").replace(/\.00$/, "");
}

/** Find "₹1,234", "Rs. 1,234", "INR 1,234" and similar figures in text. */
export function extractRupeeFigures(text: string): string[] {
  const re = /(?:₹|\bRs\.?|\bINR)\s?([0-9][0-9,]*(?:\.[0-9]{1,2})?)/gi;
  const out: string[] = [];
  for (const m of text.matchAll(re)) out.push(canonFigure(m[1]));
  return out;
}

export interface SummaryCheck {
  ok: boolean;
  unknown: string[];
  checked: number;
}

/**
 * Check every number in the summary, with or without a rupee sign, and refuse amounts in words
 * such as "lakh" or "crore". A number of 100 or more must be a rupee figure the engine produced.
 * A smaller number (days, a percentage, a count, a clause number) must be one of the engine's
 * small facts or appear in text the engine wrote. Any other number fails the check.
 */
export function checkSummaryFigures(summary: string, s: Settlement): SummaryCheck {
  const allowed = allowedFigures(s);
  const small = allowedSmallNumbers(s);
  const unknown: string[] = [];
  let checked = 0;
  for (const m of summary.matchAll(/(?<![0-9.,])[0-9][0-9,]*(?:\.[0-9]+)?/g)) {
    const figure = canonFigure(m[0].replace(/[.,]$/, ""));
    if (!figure) continue;
    checked++;
    const after = summary.slice((m.index ?? 0) + m[0].length);
    let ok: boolean;
    if (Number(figure) >= 100) ok = allowed.has(figure);
    else if (/^\s*(%|per ?cent\b)/i.test(after)) ok = small.percents.has(figure);
    else if (/^\s*(days?|nights?)\b/i.test(after)) ok = small.days.has(figure);
    else ok = small.any.has(figure) || allowed.has(figure);
    if (!ok) unknown.push(figure);
  }
  for (const m of summary.matchAll(/\b(lakhs?|lacs?|crores?)\b/gi)) unknown.push(m[0].toLowerCase());
  return { ok: unknown.length === 0, unknown, checked };
}
