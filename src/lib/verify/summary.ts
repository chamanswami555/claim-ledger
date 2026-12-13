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

export function checkSummaryFigures(summary: string, s: Settlement): SummaryCheck {
  const allowed = allowedFigures(s);
  const figures = extractRupeeFigures(summary);
  const unknown = figures.filter((f) => !allowed.has(f));
  return { ok: unknown.length === 0, unknown, checked: figures.length };
}
