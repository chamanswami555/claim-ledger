import { describe, expect, it } from "vitest";
import { getSample } from "../samples/cases";
import { computeSettlement } from "../engine/settle";
import { insurerLetter } from "../engine/letters";
import { formatINR } from "../engine/money";
import { wordingConflicts } from "./conflicts";

const s = getSample("pneumonia")!;

describe("wording conflicts", () => {
  it("finds the diagnostics conflict in the pneumonia sample and computes both payouts", () => {
    const [c, ...rest] = wordingConflicts(s.bill, s.policy, s.policyText);
    expect(rest).toHaveLength(0);
    expect(c.head).toBe("diagnostics");
    expect(c.shownReading).toBe("included");
    // Room pool: 3 days at Rs 6,000 plus nursing Rs 3,000 = Rs 21,000 billed, Rs 15,000 payable: ratio 5/7.
    // Diagnostics Rs 13,400 at 5/7 lose Rs 3,828.57 when they are included.
    expect(c.differencePaise).toBe(382857);
    expect(c.payableIfIncludedPaise).toBe(computeSettlement(s.bill, s.policy).payablePaise);
    expect(c.payableIfExcludedPaise - c.payableIfIncludedPaise).toBe(382857);
  });

  it("drops a conflict whose quote is not in the wording", () => {
    const disputed = s.policy.proportionate.disputed!.map((d) => ({ ...d, excludeClause: { ...d.excludeClause, quote: "Proportionate deduction shall not apply to diagnostics or oxygen." } }));
    const policy = { ...s.policy, proportionate: { ...s.policy.proportionate, disputed } };
    expect(wordingConflicts(s.bill, policy, s.policyText)).toHaveLength(0);
  });

  it("drops a conflict that does not change the payout, and never reports the head other", () => {
    const disputed = s.policy.proportionate.disputed!.map((d) => ({ ...d, head: "implants" as const }));
    const other = s.policy.proportionate.disputed!.map((d) => ({ ...d, head: "other" as const }));
    expect(wordingConflicts(s.bill, { ...s.policy, proportionate: { ...s.policy.proportionate, disputed } }, s.policyText)).toHaveLength(0);
    expect(wordingConflicts(s.bill, { ...s.policy, proportionate: { ...s.policy.proportionate, disputed: other } }, s.policyText)).toHaveLength(0);
  });

  it("never reports the room or the ICU, which are cut by their own limits", () => {
    for (const head of ["room", "icu"] as const) {
      const disputed = s.policy.proportionate.disputed!.map((d) => ({ ...d, head }));
      const policy = { ...s.policy, proportionate: { ...s.policy.proportionate, disputed } };
      expect(wordingConflicts(s.bill, policy, s.policyText)).toHaveLength(0);
    }
  });

  it("drops a conflict whose two sides are the same clause", () => {
    const disputed = s.policy.proportionate.disputed!.map((d) => ({ ...d, includeClause: d.excludeClause }));
    const policy = { ...s.policy, proportionate: { ...s.policy.proportionate, disputed } };
    expect(wordingConflicts(s.bill, policy, s.policyText)).toHaveLength(0);
  });

  it("finds nothing without the policy text, because the quotes cannot be checked", () => {
    expect(wordingConflicts(s.bill, s.policy, null)).toHaveLength(0);
  });
});

describe("letter to the insurer", () => {
  const settlement = computeSettlement(s.bill, s.policy);
  const conflicts = wordingConflicts(s.bill, s.policy, s.policyText);

  it("asks for the reading that pays, with both clauses and the amount", () => {
    const text = insurerLetter(settlement, { policyName: s.policy.name, hospital: s.bill.hospital }, { conflicts, unconfirmedTerms: [] })!;
    expect(text).toContain("Section C.3 says:");
    expect(text).toContain("Section C.4 says:");
    expect(text).toContain(`the claim pays ${formatINR(382857)} more`);
    expect(text).toContain("Para 17(b)");
    expect(text).toContain(formatINR(settlement.billTotalPaise - settlement.payablePaise));
  });

  it("asks for the clause of an unconfirmed term", () => {
    const text = insurerLetter(settlement, { policyName: "P" }, { conflicts: [], unconfirmedTerms: ["Room rent limit"] })!;
    expect(text).toContain("Room rent limit. Please quote the clause");
  });

  it("is null when nothing is cut", () => {
    const whole = { ...settlement, payablePaise: settlement.billTotalPaise, findings: [] };
    expect(insurerLetter(whole, { policyName: "P" }, { conflicts: [], unconfirmedTerms: [] })).toBeNull();
  });

  it("is null when the only deduction is the hospital's discount", () => {
    const discountOnly = { ...settlement, findings: settlement.findings.slice(0, 1).map((f) => ({ ...f, code: "HOSPITAL_DISCOUNT" as const })) };
    expect(insurerLetter(discountOnly, { policyName: "P" }, { conflicts: [], unconfirmedTerms: [] })).toBeNull();
  });
});
