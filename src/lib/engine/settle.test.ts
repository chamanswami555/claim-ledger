import { describe, expect, it } from "vitest";
import { computeSettlement } from "./settle";
import type { Bill, PolicyTerms } from "./types";

const cite = (ref: string) => ({ ref, quote: `quote for ${ref}` });

/** A policy shaped like an older filed wording: room 1% of SI, ICU 2%, heads 2.3 and 2.4 at the room rate. */
const olderWording: PolicyTerms = {
  name: "Test Floater",
  sumInsured: 300000,
  roomRent: { type: "percent_of_si", percent: 1, clause: cite("Clause 2.1") },
  icu: { type: "percent_of_si", percent: 2, clause: cite("Clause 2.2") },
  proportionate: {
    applies: true,
    appliesTo: ["surgeon_fees", "ot_charges", "pharmacy", "diagnostics", "implants"],
    clause: cite("Clause 2, Note 1"),
  },
  copayPercent: 10,
  deductible: 0,
  subLimits: [],
  usesStandardLists: true,
};

const paise = (r: number) => Math.round(r * 100);

describe("computeSettlement, hand-worked case A (older wording)", () => {
  // Bill total = 20,000 + 8,000 + 40,000 + 15,000 + 12,000 + 6,000 + 1,200 + 800 + 500 + 1,500 + 30,000 = 1,35,000
  const bill: Bill = {
    lines: [
      { id: "1", description: "Deluxe room rent", category: "room", amount: 20000, days: 4 },
      { id: "2", description: "ICU charges", category: "icu", amount: 8000, days: 1 },
      { id: "3", description: "Surgeon fee", category: "surgeon_fees", amount: 40000 },
      { id: "4", description: "OT charges", category: "ot_charges", amount: 15000 },
      { id: "5", description: "Pharmacy", category: "pharmacy", amount: 12000 },
      { id: "6", description: "CT scan", category: "diagnostics", amount: 6000 },
      { id: "7", description: "Surgical gloves (sterile)", category: "consumables", amount: 1200 },
      { id: "8", description: "Admission kit", category: "consumables", amount: 800 },
      { id: "9", description: "Registration charges", category: "other", amount: 500 },
      { id: "10", description: "Attendant food", category: "other", amount: 1500 },
      { id: "11", description: "Knee implant", category: "implants", amount: 30000 },
    ],
  };
  const s = computeSettlement(bill, olderWording);
  const byCode = (c: string) => s.findings.filter((f) => f.code === c).reduce((t, f) => t + f.amountPaise, 0);

  it("totals the bill", () => expect(s.billTotalPaise).toBe(paise(135000)));
  // Lists: gloves (I) 1,200 + attendant food (I) 1,500; admission kit (II) 800; registration (IV) 500
  it("removes list items", () => {
    expect(byCode("LIST_I_NOT_COVERED")).toBe(paise(2700));
    expect(byCode("LIST_II_PART_OF_ROOM")).toBe(paise(800));
    expect(byCode("LIST_IV_PART_OF_TREATMENT")).toBe(paise(500));
    expect(s.removablePaise).toBe(paise(1300));
  });
  // Room cap 1% of 3,00,000 = 3,000/day; billed 5,000/day x 4; payable 12,000; excess 8,000; ratio 0.6
  it("caps room rent", () => {
    expect(byCode("ROOM_RENT_ABOVE_LIMIT")).toBe(paise(8000));
    expect(s.room?.ratio).toBeCloseTo(0.6, 10);
  });
  // ICU cap 2% = 6,000/day; billed 8,000 x 1; excess 2,000
  it("caps ICU", () => expect(byCode("ICU_ABOVE_LIMIT")).toBe(paise(2000)));
  // Heads 40,000 + 15,000 + 12,000 + 6,000 + 30,000 = 1,03,000; x 0.6 = 61,800; deduction 41,200
  it("applies proportionate deduction", () => expect(byCode("PROPORTIONATE_DEDUCTION")).toBe(paise(41200)));
  // Admissible = 12,000 + 6,000 + 61,800 = 79,800; co-pay 10% = 7,980; payable 71,820
  it("applies co-pay and returns payable", () => {
    expect(byCode("COPAY")).toBe(paise(7980));
    expect(s.payablePaise).toBe(paise(71820));
    expect(s.youPayPaise).toBe(paise(63180));
  });
  it("keeps the invariant", () => {
    expect(s.findings.reduce((t, f) => t + f.amountPaise, 0)).toBe(s.billTotalPaise - s.payablePaise);
  });
  it("cites a clause for every finding", () => {
    for (const f of s.findings) expect(f.citation.ref.length).toBeGreaterThan(0);
  });
});

describe("computeSettlement, hand-worked case B (newer wording, exempt heads, deductible)", () => {
  const policy: PolicyTerms = {
    ...olderWording,
    roomRent: { type: "fixed", perDay: 4000, clause: cite("Section C.1") },
    icu: { type: "none" },
    proportionate: { applies: true, appliesTo: ["surgeon_fees", "ot_charges", "doctor_fees", "nursing"], clause: cite("Section C.1 note") },
    copayPercent: 0,
    deductible: 5000,
  };
  // Total = 18,000 + 30,000 + 3,000 + 10,000 + 2,000 = 63,000
  const bill: Bill = {
    lines: [
      { id: "r", description: "Private room", category: "room", amount: 18000, days: 3 },
      { id: "s", description: "Surgeon charges", category: "surgeon_fees", amount: 30000 },
      { id: "n", description: "Nursing charges", category: "nursing", amount: 3000 },
      { id: "p", description: "Medicines", category: "pharmacy", amount: 10000 },
      { id: "x", description: "Service charges", category: "other", amount: 2000 },
    ],
  };
  const s = computeSettlement(bill, policy);
  // Service charges (I, item 21) apply because a nursing line exists: 2,000
  // Room 6,000/day vs 4,000/day: payable 12,000, excess 6,000, ratio 2/3
  // Surgeon 30,000 -> 20,000; nursing 3,000 -> 2,000; pharmacy exempt; deduction 11,000
  // Admissible 12,000 + 20,000 + 2,000 + 10,000 = 44,000; deductible 5,000; payable 39,000
  it("matches the hand calculation", () => {
    const amounts = Object.fromEntries(s.findings.map((f) => [f.code, f.amountPaise]));
    expect(amounts.LIST_I_NOT_COVERED).toBe(paise(2000));
    expect(amounts.ROOM_RENT_ABOVE_LIMIT).toBe(paise(6000));
    expect(amounts.PROPORTIONATE_DEDUCTION).toBe(paise(11000));
    expect(amounts.DEDUCTIBLE).toBe(paise(5000));
    expect(s.payablePaise).toBe(paise(39000));
  });
});

describe("computeSettlement, edge rules", () => {
  const base: PolicyTerms = { ...olderWording, roomRent: { type: "none" }, icu: { type: "none" }, copayPercent: 0 };

  it("does not apply service charges when no nursing line exists", () => {
    const s = computeSettlement({ lines: [{ id: "a", description: "Service charges", category: "other", amount: 1000 }] }, base);
    expect(s.payablePaise).toBe(paise(1000));
  });

  it("caps at the available sum insured", () => {
    const s = computeSettlement(
      { lines: [{ id: "a", description: "Medicines", category: "pharmacy", amount: 80000 }] },
      { ...base, sumInsured: 50000 },
    );
    expect(s.payablePaise).toBe(paise(50000));
    expect(s.findings.map((f) => f.code)).toEqual(["SUM_INSURED_EXHAUSTED"]);
  });

  it("applies a keyword sub-limit exactly", () => {
    const s = computeSettlement(
      {
        lines: [
          { id: "a", description: "Cataract surgery package (right eye)", category: "procedure_charges", amount: 33333.33 },
          { id: "b", description: "Cataract lens", category: "implants", amount: 21666.67 },
        ],
      },
      { ...base, subLimits: [{ label: "cataract", categories: [], keywords: ["cataract"], max: 40000, clause: cite("Clause 2.7") }] },
    );
    expect(s.payablePaise).toBe(paise(40000));
  });

  it("pays ambulance up to the policy limit instead of treating it as List I", () => {
    const line = { lines: [{ id: "a", description: "Ambulance charges", category: "ambulance" as const, amount: 3500 }] };
    const withLimit = computeSettlement(line, { ...base, ambulanceLimit: 2000, ambulanceClause: cite("Clause 2.8") });
    expect(withLimit.payablePaise).toBe(paise(2000));
    expect(withLimit.findings[0].code).toBe("AMBULANCE_LIMIT");
    const without = computeSettlement(line, base);
    expect(without.payablePaise).toBe(0);
    expect(without.findings[0].code).toBe("LIST_I_NOT_COVERED");
  });

  it("skips list checks when the wording has no standard lists, and says so", () => {
    const s = computeSettlement(
      { lines: [{ id: "a", description: "Gloves", category: "consumables", amount: 500 }] },
      { ...base, usesStandardLists: false },
    );
    expect(s.payablePaise).toBe(paise(500));
    expect(s.warnings.length).toBe(1);
  });

  it("warns when a room line has no day count", () => {
    const s = computeSettlement(
      { lines: [{ id: "a", description: "Room", category: "room", amount: 9000 }] },
      { ...base, roomRent: { type: "fixed", perDay: 3000, clause: cite("C1") } },
    );
    expect(s.payablePaise).toBe(paise(3000));
    expect(s.warnings[0]).toMatch(/no day count/);
  });
});

describe("computeSettlement, proportionate deduction never reaches the head other", () => {
  it("leaves an 'other' line whole even when the policy lists 'other' among the heads", () => {
    const policy: PolicyTerms = { ...olderWording, copayPercent: 0, proportionate: { ...olderWording.proportionate, appliesTo: ["surgeon_fees", "other"] } };
    const bill: Bill = {
      lines: [
        { id: "r", description: "Deluxe room rent", category: "room", amount: 12000, days: 2 },
        { id: "s", description: "Surgeon fee", category: "surgeon_fees", amount: 20000 },
        { id: "f", description: "Physiotherapy (2 sessions)", category: "other", amount: 900 },
      ],
    };
    // Room limit 3,000 a day for 2 days = 6,000 of 12,000: ratio 50%. Surgeon 20,000 -> 10,000. Physiotherapy stays 900.
    const s = computeSettlement(bill, policy);
    const line = (id: string) => s.lines.find((l) => l.line.id === id)!;
    expect(line("s").payablePaise).toBe(paise(10000));
    expect(line("f").payablePaise).toBe(paise(900));
    expect(s.payablePaise).toBe(paise(6000 + 10000 + 900));
  });
  it("does not cut the room twice when the wording lists the room among the heads", () => {
    const policy: PolicyTerms = { ...olderWording, copayPercent: 0, proportionate: { ...olderWording.proportionate, appliesTo: ["surgeon_fees", "room"] } };
    const bill: Bill = {
      lines: [
        { id: "r", description: "Deluxe room rent", category: "room", amount: 12000, days: 2 },
        { id: "s", description: "Surgeon fee", category: "surgeon_fees", amount: 20000 },
      ],
    };
    // Room capped at 3,000 a day for 2 days = 6,000 (ratio 50%). The room stays 6,000, not 3,000. Surgeon 10,000.
    const s = computeSettlement(bill, policy);
    expect(s.lines.find((l) => l.line.id === "r")!.payablePaise).toBe(paise(6000));
    expect(s.payablePaise).toBe(paise(6000 + 10000));
  });
  it("never pays more than the bill after the hospital's discount", () => {
    const policy: PolicyTerms = { ...olderWording, copayPercent: 0, proportionate: { ...olderWording.proportionate, applies: false } };
    const bill: Bill = {
      discount: 500,
      lines: [
        { id: "r", description: "Ward bed", category: "room", amount: 3600, days: 3 },
        { id: "s", description: "Surgeon fee", category: "surgeon_fees", amount: 18000 },
      ],
    };
    // Bill 21,600, nothing cut, discount 500: the insurer pays 21,100 and the family pays nothing.
    const s = computeSettlement(bill, policy);
    expect(s.payablePaise).toBe(paise(21100));
    expect(s.youPayPaise).toBe(0);
    expect(s.findings.map((f) => f.code)).toEqual(["HOSPITAL_DISCOUNT"]);
  });
});
