import { describe, expect, it } from "vitest";
import { computeSettlement } from "../engine/settle";
import { getSample } from "../samples/cases";
import { verifyQuote } from "../verify/quotes";
import { unconfirmedDrivingTerms, type ClauseCheck } from "./analyze";

const knee = getSample("knee")!;

describe("list items must be in the uploaded wording", () => {
  it("cuts every list item when the wording carries them all", () => {
    const all = computeSettlement(knee.bill, knee.policy);
    const checked = computeSettlement(knee.bill, knee.policy, { listItemInWording: (n) => verifyQuote(knee.policyText, n).ok });
    expect(checked.payablePaise).toBe(all.payablePaise);
    expect(checked.warnings.filter((w) => w.includes("is not in your policy wording"))).toEqual([]);
  });

  it("does not cut an item whose name is not in the wording, and says so", () => {
    const wordingWithoutGloves = knee.policyText.replace(/GLOVES/gi, "");
    const s = computeSettlement(knee.bill, knee.policy, { listItemInWording: (n) => verifyQuote(wordingWithoutGloves, n).ok });
    const gloves = s.lines.find((l) => /gloves/i.test(l.line.description))!;
    expect(gloves.listItem).toBeUndefined();
    expect(gloves.payablePaise).toBeGreaterThan(0);
    expect(s.warnings.some((w) => w.includes("Surgical gloves") && w.includes("is not in your policy wording"))).toBe(true);
  });
});

describe("figures that rest on an unconfirmed clause", () => {
  const s = computeSettlement(knee.bill, knee.policy);
  const check = (term: string, verified: boolean): ClauseCheck => ({ term, ref: "x", quote: "x", verified });

  it("names the room clause when its quote was not found and it drives a cut", () => {
    expect(unconfirmedDrivingTerms([check("Room rent limit", false), check("Proportionate deduction", true)], s)).toEqual(["Room rent limit"]);
  });

  it("ignores an unconfirmed clause that drives no cut in this bill", () => {
    expect(unconfirmedDrivingTerms([check("Co-payment", false), check("Deductible", false)], s)).toEqual([]);
  });

  it("is empty when every quote was found", () => {
    expect(unconfirmedDrivingTerms([check("Room rent limit", true), check("Standard item lists", true)], s)).toEqual([]);
  });
});
