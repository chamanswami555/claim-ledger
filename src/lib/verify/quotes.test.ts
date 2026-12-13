import { describe, expect, test } from "vitest";
import { verifyQuote } from "./quotes";

// Text as unpdf extracts it from the New India wording, row 2.13.3 (line break after "a").
const SOURCE = "2.13.3 Deep Brain stimulation. Upto 50% of Sum Insured subject to a\nmaximum upto Rs. 1.5 Lakh\n2.13.4 Oral chemotherapy.";

describe("verifyQuote", () => {
  test("finds a quote that matches word for word", () => {
    expect(verifyQuote(SOURCE, "Deep Brain stimulation. Upto 50% of Sum Insured subject to a maximum upto Rs. 1.5 Lakh").ok).toBe(true);
  });

  test("finds a quote whose reader dropped the space at a line break", () => {
    expect(verifyQuote(SOURCE, "Deep Brain stimulation. Upto 50% of Sum Insured subject to amaximum upto Rs. 1.5 Lakh").ok).toBe(true);
  });

  test("still refuses a changed figure, letter or word", () => {
    expect(verifyQuote(SOURCE, "Upto 60% of Sum Insured subject to amaximum upto Rs. 1.5 Lakh").ok).toBe(false);
    expect(verifyQuote(SOURCE, "Upto 50% of Sum Insured subject to amaximum upto Rs. 2.5 Lakh").ok).toBe(false);
    expect(verifyQuote(SOURCE, "Upto 50% of Sum Insured subject to aminimum upto Rs. 1.5 Lakh").ok).toBe(false);
    expect(verifyQuote(SOURCE, "Upto 50% of Sum Insured subject to maximum upto Rs. 1.5 Lakh").ok).toBe(false);
  });

  test("refuses an empty quote or a missing source", () => {
    expect(verifyQuote(SOURCE, "  ")).toEqual({ ok: false, reason: "empty" });
    expect(verifyQuote(null, "Deep Brain")).toEqual({ ok: false, reason: "no_source_text" });
  });
});

describe("verifyQuote without spaces", () => {
  test("does not join two numbers from table columns into one", () => {
    expect(verifyQuote("limit of Rs 1 5000 per day", "limit of Rs 15000 per day").ok).toBe(false);
  });
});
