import { describe, expect, it } from "vitest";
import { roomWhatIf } from "../pipeline/analyze";
import { getSample } from "../samples/cases";
import { computeSettlement, eyesTreated } from "./settle";
import type { Bill, BillLine, PolicyTerms } from "./types";

// The filed wording (UIN NIAHLIP21275V022021), sum insured Rs. 3,00,000:
// room 1% = Rs. 3,000 a day, ICU 2% = Rs. 6,000 a day, cataract Rs. 24,000 per eye all charges included,
// ambulance 1% of SI up to Rs. 2,500. Expected values are worked by hand from clauses 2.1 to 2.9.
const nia: PolicyTerms = getSample("knee")!.policy;
const bill = (...lines: Omit<BillLine, "id">[]): Bill => ({ lines: lines.map((l, i) => ({ id: `t${i + 1}`, ...l })) });
const pays = (b: Bill, p: PolicyTerms = nia) => computeSettlement(b, p).payablePaise / 100;

describe("rules from the filed wording", () => {
  it("an ICU above its limit starts the proportionate deduction (Note 1: 'as under 2.1 and 2.2')", () => {
    // ICU 20,000 for 2 days: payable 6,000 x 2 = 12,000. Ratio 0.6. Surgeon 50,000 x 0.6 = 30,000.
    expect(pays(bill({ description: "ICU charges", category: "icu", amount: 20000, days: 2 }, { description: "Surgeon fee", category: "surgeon_fees", amount: 50000 }))).toBe(42000);
  });

  it("without the ICU link, the ICU cap alone does not cut other heads", () => {
    const p: PolicyTerms = { ...nia, proportionate: { ...nia.proportionate, includesIcu: false } };
    expect(pays(bill({ description: "ICU charges", category: "icu", amount: 20000, days: 2 }, { description: "Surgeon fee", category: "surgeon_fees", amount: 50000 }), p)).toBe(62000);
  });

  it("a nursing line billed apart shares the room limit (2.1: 'Room, boarding and nursing')", () => {
    // Room 15,000 for 5 days fills the 3,000 x 5 limit, so nursing 5,000 is not payable.
    // Ratio = 15,000 / 20,000 = 0.75. Surgeon 20,000 x 0.75 = 15,000. Total 30,000.
    const s = computeSettlement(
      bill(
        { description: "Room rent", category: "room", amount: 15000, days: 5 },
        { description: "Nursing charges", category: "nursing", amount: 5000 },
        { description: "Surgeon fee", category: "surgeon_fees", amount: 20000 },
      ),
      nia,
    );
    expect(s.payablePaise / 100).toBe(30000);
    expect(s.room?.ratio).toBe(0.75);
  });

  it("the cataract limit covers all charges of the claim (2.7: 'inclusive of all charges')", () => {
    const b = bill(
      { description: "Cataract surgery (phaco) with IOL, right eye", category: "procedure_charges", amount: 30000 },
      { description: "Day care bed", category: "room", amount: 3000, days: 1 },
      { description: "Pre-op tests", category: "diagnostics", amount: 2400 },
      { description: "Moxifloxacin eye drops", category: "pharmacy", amount: 1800 },
    );
    expect(pays(b)).toBe(24000);
  });

  it("the cataract limit applies for each eye (2.7: 'for each eye')", () => {
    const b = bill(
      { description: "Cataract surgery, left eye", category: "procedure_charges", amount: 20000 },
      { description: "Cataract surgery, right eye", category: "procedure_charges", amount: 20000 },
    );
    expect(pays(b)).toBe(40000);
    expect(eyesTreated(["Cataract surgery, both eyes"])).toBe(2);
    expect(eyesTreated(["Cataract surgery, right eye"])).toBe(1);
  });

  it("the ambulance limit is the lower of 1% of SI and Rs. 2,500 (2.9)", () => {
    const b = bill({ description: "Ambulance (home to hospital)", category: "ambulance", amount: 3500 });
    expect(pays(b, { ...nia, sumInsured: 100000 })).toBe(1000);
    expect(pays(b)).toBe(2500);
  });

  it("ambulance equipment stays a List I item even on an ambulance line", () => {
    expect(pays(bill({ description: "Ambulance equipment charges", category: "ambulance", amount: 2000 }))).toBe(0);
  });

  it("the room what-if runs when one room line is above the limit and the average is not", () => {
    // Ward 8,000 for 4 days (2,000 a day), deluxe 5,000 for 1 day: average 2,600, inside 3,000.
    const b = bill(
      { description: "Ward", category: "room", amount: 8000, days: 4 },
      { description: "Deluxe room", category: "room", amount: 5000, days: 1 },
      { description: "Surgeon fee", category: "surgeon_fees", amount: 20000 },
    );
    const s = computeSettlement(b, nia);
    const w = roomWhatIf(b, nia, s);
    expect(w).not.toBeNull();
    expect(w!.youPayPaise).toBe(0);
    expect(w!.costOfRoomPaise).toBe(s.youPayPaise);
  });

  it("a disease sub-limit fires on its own words, not on a broad expense head (found in a live run)", () => {
    // The model returned the cataract limit with categories ["other"]; the knee bill has "other" lines.
    const knee = getSample("knee")!;
    const p: PolicyTerms = {
      ...nia,
      subLimits: [{ ...nia.subLimits[0], categories: ["other"], keywords: ["cataract", "phaco", "IOL", "lens"] }],
    };
    expect(computeSettlement(knee.bill, p).payablePaise / 100).toBe(108020);
    // Whole words only: "iol" must not match inside another word.
    expect(pays(bill({ description: "Physiology consult", category: "doctor_fees", amount: 30000 }), p)).toBe(30000);
  });
});
