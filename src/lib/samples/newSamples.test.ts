import { describe, expect, it } from "vitest";
import { getSample } from "./cases";
import { computeSettlement } from "../engine/settle";
import { verifyQuote } from "../verify/quotes";
import { matchStandardItem } from "../rules/matcher";

const settle = (id: string) => {
  const c = getSample(id)!;
  return computeSettlement(c.bill, c.policy, { listItemInWording: (n) => verifyQuote(c.policyText, n).ok });
};

describe("chemo sample (real bill, names removed)", () => {
  const c = getSample("chemo")!;
  const s = settle("chemo");
  it("adds up to the printed total", () => {
    expect(s.billTotalPaise).toBe(23432598);
  });
  it("caps the monoclonal antibody drug at Rs 1 lakh under clause 2.13.5, although the bill names only the drug", () => {
    const sub = s.findings.find((f) => f.code === "SUB_LIMIT")!;
    expect(sub.lineIds).toEqual(["b5"]);
    expect(sub.amountPaise).toBe(9725000);
  });
  it("quotes clause 2.13.5 word for word", () => {
    expect(verifyQuote(c.policyText, c.policy.subLimits.at(-1)!.clause!.quote).ok).toBe(true);
  });
  it("finds the admission line in List IV", () => {
    expect(matchStandardItem("Admission")?.item.id).toBe("L4-01");
  });
  it("lets the family pay the bill after discount minus what the insurer pays", () => {
    expect(s.youPayPaise).toBe(s.billTotalPaise - 1721018 - s.payablePaise);
  });
});

describe("specimen sample (outside bill)", () => {
  it("pays the bill after the hospital discount, Rs 48,000", () => {
    expect(settle("specimen").payablePaise).toBe(4800000);
  });
});
