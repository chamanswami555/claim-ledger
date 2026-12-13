import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { verifyQuote } from "../verify/quotes";
import { DISCHARGE_RIGHTS, PARTIAL_DISALLOWANCE_RULE } from "./letters";

// Text of the IRDAI Master Circular on Health Insurance Business, 29 May 2024,
// extracted from the English PDF published on irdai.gov.in.
const circular = readFileSync(join(__dirname, "mc2024.circular.txt"), "utf8");

describe("discharge rights", () => {
  it.each(DISCHARGE_RIGHTS.map((r) => [r.ref, r.quote]))("%s is quoted word for word from the circular", (_ref, quote) => {
    expect(verifyQuote(circular, quote)).toEqual({ ok: true });
  });

  it("rejects a changed quote", () => {
    const changed = DISCHARGE_RIGHTS[0].quote.replace("three hours", "six hours");
    expect(verifyQuote(circular, changed).ok).toBe(false);
  });
});

describe("letter to the insurer", () => {
  it("para 17(b) is quoted word for word from the circular", () => {
    expect(verifyQuote(circular, PARTIAL_DISALLOWANCE_RULE.quote)).toEqual({ ok: true });
  });
});
