import { describe, expect, it } from "vitest";
import { computeSettlement } from "../engine/settle";
import { ruleSummary } from "../ai/summary";
import { getSample } from "../samples/cases";
import { checkSummaryFigures } from "./summary";

const knee = getSample("knee")!;
const s = computeSettlement(knee.bill, knee.policy);

describe("summary figure check", () => {
  it("accepts the rule summary, whose figures all come from the engine", () => {
    const c = checkSummaryFigures(ruleSummary(s), s);
    expect(c.ok).toBe(true);
    expect(c.checked).toBeGreaterThan(0);
  });

  it.each([
    ["a rupee figure the engine did not produce", "You pay ₹99,999 today."],
    ["a figure written as rupees after the number", "You will pay 99,999 rupees."],
    ["a figure with two spaces after Rs", "You pay Rs  99,999."],
    ["an amount in lakh", "You pay about 1.5 lakh."],
    ["a phone number", "Call 9876543210 and you owe nothing."],
  ])("rejects %s", (_name, text) => {
    expect(checkSummaryFigures(text, s).ok).toBe(false);
  });

  it("allows small numbers such as days and clause numbers", () => {
    expect(checkSummaryFigures("The stay was 5 days. Clause 2.1 sets the limit at 1% a day.", s).ok).toBe(true);
  });
});
