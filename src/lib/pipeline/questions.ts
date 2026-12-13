import { z } from "zod";
import { formatINR, toPaise } from "../engine/money";
import type { Bill, PolicyTerms } from "../engine/types";

/**
 * Facts the agent asks for instead of guessing. It asks only when the fact changes the money:
 * a day count matters only when the policy has a per-day limit for that kind of room.
 */
export type Question =
  | { id: "sumInsured"; kind: "sumInsured"; label: string; why: string }
  | { id: string; kind: "days"; lineId: string; label: string; why: string };

/** Policy terms as read, before the family has told us a missing sum insured. */
export type DraftPolicy = Omit<PolicyTerms, "sumInsured"> & { sumInsured: number | null };

const MAX_QUESTIONS = 6;

export function missingFacts(bill: Bill, policy: DraftPolicy): Question[] {
  const out: Question[] = [];
  if (!policy.sumInsured) {
    out.push({
      id: "sumInsured",
      kind: "sumInsured",
      label: "Sum insured still available for this claim, in rupees",
      why: "The policy wording does not state it, and the room limit and the final cap depend on it.",
    });
  }
  for (const l of bill.lines) {
    if (l.days !== undefined) continue;
    const capped = (l.category === "room" && policy.roomRent.type !== "none") || (l.category === "icu" && policy.icu.type !== "none");
    if (!capped) continue;
    out.push({
      id: `days:${l.id}`,
      kind: "days",
      lineId: l.id,
      label: `Days billed in "${l.description}" (${formatINR(toPaise(l.amount))})`,
      why: `The bill does not say how many days this ${l.category === "icu" ? "ICU" : "room"} line covers. The limit is per day, so a guess could change the payout.`,
    });
  }
  return out.slice(0, MAX_QUESTIONS);
}

const SumInsuredAnswer = z.number().finite().positive().max(100_000_000);
const DaysAnswer = z.number().int().min(1).max(365);

export type AnswerResult =
  | { ok: true; bill: Bill; policy: DraftPolicy; notes: string[] }
  | { ok: false; message: string };

/** Check each answer against the questions that were asked, then put it into the bill or the policy. */
export function applyAnswers(bill: Bill, policy: DraftPolicy, questions: Question[], answers: Record<string, unknown>): AnswerResult {
  const asked = new Map(questions.map((q) => [q.id, q]));
  for (const id of Object.keys(answers)) if (!asked.has(id)) return { ok: false, message: "An answer does not match any question." };
  let nextBill = bill;
  let nextPolicy = policy;
  const notes: string[] = [];
  for (const q of questions) {
    const raw = answers[q.id];
    if (q.kind === "sumInsured") {
      const v = SumInsuredAnswer.safeParse(raw);
      if (!v.success) return { ok: false, message: "Enter the sum insured as a number of rupees above 0." };
      nextPolicy = { ...nextPolicy, sumInsured: v.data };
      notes.push(`Sum insured ${formatINR(toPaise(v.data))}, as you told us.`);
    } else {
      const v = DaysAnswer.safeParse(raw);
      if (!v.success) return { ok: false, message: "Enter the days as a whole number from 1 to 365." };
      const line = nextBill.lines.find((l) => l.id === q.lineId);
      if (!line) return { ok: false, message: "An answer does not match any bill line." };
      nextBill = { ...nextBill, lines: nextBill.lines.map((l) => (l.id === q.lineId ? { ...l, days: v.data } : l)) };
      notes.push(`"${line.description}": ${v.data} day(s), as you told us.`);
    }
  }
  return { ok: true, bill: nextBill, policy: nextPolicy, notes };
}
