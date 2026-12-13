import { describe, expect, it } from "vitest";
import { computeSettlement } from "../engine/settle";
import { formatINR } from "../engine/money";
import { verifyQuote } from "../verify/quotes";
import { SAMPLE_CASES } from "./cases";
import type { PolicyTerms } from "../engine/types";

function clauses(p: PolicyTerms) {
  const out = [p.roomRent.clause, p.icu.clause, p.proportionate.clause, p.copayClause, p.deductibleClause, p.ambulanceClause, p.listsClause, ...p.subLimits.map((s) => s.clause)];
  return out.filter((c): c is { ref: string; quote: string } => Boolean(c));
}

describe.each(SAMPLE_CASES.map((c) => [c.id, c] as const))("sample %s", (_id, c) => {
  it("every clause quote is in the policy text", () => {
    for (const cl of clauses(c.policy)) expect(verifyQuote(c.policyText, cl.quote), cl.ref).toEqual({ ok: true });
  });
  it("bill text carries every line amount", () => {
    for (const l of c.bill.lines) expect(c.billText).toContain(l.amount.toLocaleString("en-IN"));
  });
  it("settles with the invariant", () => {
    const s = computeSettlement(c.bill, c.policy);
    expect(s.findings.reduce((t, f) => t + f.amountPaise, 0)).toBe(s.billTotalPaise - s.payablePaise);
    console.log(c.id, "bill", formatINR(s.billTotalPaise), "pays", formatINR(s.payablePaise), "you", formatINR(s.youPayPaise), "removable", formatINR(s.removablePaise), "|", s.findings.map((f) => `${f.code}:${f.amountPaise / 100}`).join(" "));
  });
});

it("rejects a quote that is not in the text", () => {
  expect(verifyQuote(SAMPLE_CASES[0].policyText, "Room rent is paid in full without any limit.").ok).toBe(false);
});
