import { describe, expect, it } from "vitest";
import { computeSettlement } from "../engine/settle";
import { SAMPLE_CASES, getSample } from "../samples/cases";
import { EVAL_LINES } from "./matcher.eval.data";
import { applyHeadRules, ruleHead } from "./heads";

describe("head rules", () => {
  it("agree with every hand-labelled head in the samples whenever a rule matches", () => {
    let matched = 0;
    for (const c of SAMPLE_CASES) {
      for (const l of c.bill.lines) {
        const head = ruleHead(l.description);
        if (head === null) continue;
        matched++;
        expect({ line: l.description, head }).toEqual({ line: l.description, head: l.category });
      }
    }
    expect(matched).toBeGreaterThanOrEqual(20);
  });

  it("never put a listed item under room or ICU, which would skip the list check", () => {
    for (const [line, expected] of EVAL_LINES) {
      if (expected === null) continue;
      const head = ruleHead(line);
      expect({ line, head: head === "room" || head === "icu" ? head : "ok" }).toEqual({ line, head: "ok" });
    }
  });

  it("puts physiotherapy back under other when the model reads it as a treatment head", () => {
    const knee = getSample("knee")!;
    const misread = {
      ...knee.bill,
      lines: knee.bill.lines.map((l) => (/physiotherapy/i.test(l.description) ? { ...l, category: "procedure_charges" as const } : l)),
    };
    // The misread changes the money: this is the live-run difference.
    expect(computeSettlement(misread, knee.policy).payablePaise).toBe(10622000);
    const { bill, changes } = applyHeadRules(misread);
    expect(changes).toEqual([expect.objectContaining({ from: "procedure_charges", to: "other" })]);
    expect(computeSettlement(bill, knee.policy).payablePaise).toBe(10802000);
  });

  it("leaves the model's head when no rule matches", () => {
    expect(ruleHead("Cataract surgery package, right eye (phaco)")).toBeNull();
    expect(ruleHead("Platelet count x 8")).toBeNull();
  });
});
