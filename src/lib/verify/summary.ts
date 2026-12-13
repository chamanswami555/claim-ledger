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
  if (s.room) values.push(s.room.eligiblePerDayPaise, s.room.actualPerDayPaise);
  // Group totals per reason code are also legitimate figures.
  const byCode = new Map<string, number>();
  for (const f of s.findings) byCode.set(f.code, (byCode.get(f.code) ?? 0) + f.amountPaise);
  values.push(...byCode.values());
  return new Set(values.map((p) => canonFigure(formatINR(p))));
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
 * Check every number of 100 or more in the summary, with or without a rupee sign, and refuse
 * amounts in words such as "lakh" or "crore". Small numbers (days, percentages, clause and item
 * numbers) are allowed. A number the engine did not produce fails the check.
 */
export function checkSummaryFigures(summary: string, s: Settlement): SummaryCheck {
  const allowed = allowedFigures(s);
  const unknown: string[] = [];
  let checked = 0;
  for (const m of summary.matchAll(/(?<![0-9.,])[0-9][0-9,]*(?:\.[0-9]+)?/g)) {
    const figure = canonFigure(m[0].replace(/[.,]$/, ""));
    if (!figure || Number(figure) < 100) continue;
    checked++;
    if (!allowed.has(figure)) unknown.push(figure);
  }
  for (const m of summary.matchAll(/\b(lakhs?|lacs?|crores?)\b/gi)) unknown.push(m[0].toLowerCase());
  return { ok: unknown.length === 0, unknown, checked };
}
