import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { getSample } from "./cases";
import { computeSettlement } from "../engine/settle";
import { verifyQuote } from "../verify/quotes";
import { applyHeadRules } from "../rules/heads";
import type { Bill, Category } from "../engine/types";

// The reading test in eval/reading compares the live model with these payouts. They must stay what the engine gives
// on the hand labels, with the New India wording (the knee sample's labelled terms) and sum insured Rs 5,00,000.
const DIR = join(__dirname, "../../../eval/reading");
const expected = JSON.parse(readFileSync(join(DIR, "expected_new_india.json"), "utf8")) as Record<string, { billTotal: number; payable: number }>;

interface LabelLine { description: string; amount: number; heads: Category[]; days?: number }

describe("eval/reading expected payouts", () => {
  const knee = getSample("knee")!;
  const policy = { ...knee.policy, sumInsured: 500000 };
  for (const key of ["appendix", "pneumonia", "gallbladder"]) {
    it(`${key}: the engine on the hand labels gives the recorded payout`, () => {
      const labels = JSON.parse(readFileSync(join(DIR, `${key}.labels.json`), "utf8")) as { hospital: string; total: number; lines: LabelLine[] };
      const bill: Bill = {
        hospital: labels.hospital,
        lines: labels.lines.map((l, i) => ({ id: `b${i + 1}`, description: l.description, category: l.heads[0], amount: l.amount, ...(l.days ? { days: l.days } : {}) })),
      };
      const s = computeSettlement(applyHeadRules(bill).bill, policy, { listItemInWording: (name) => verifyQuote(knee.policyText, name).ok });
      expect(s.billTotalPaise / 100).toBe(labels.total);
      expect(s.payablePaise / 100).toBe(expected[key].payable);
    });
  }
});
