import type { Bill, PolicyTerms } from "../engine/types";
import { LIST_TITLES, STANDARD_ITEMS } from "../rules/standardLists";
import { FILED_WORDING_TEXT } from "./filedWordingText";

/**
 * Five sample cases for the demo. The bills are invented and labelled as
 * samples. Case "knee" uses a real public filed wording, so its clause
 * quotes are checked against real policy text at run time.
 */

export interface SampleCase {
  id: "knee" | "dengue" | "cataract" | "typhoid" | "pneumonia";
  title: string;
  story: string;
  billText: string;
  bill: Bill;
  policyText: string;
  policy: PolicyTerms;
  policyLabel: string;
}

function annexureText(): string {
  return ([1, 2, 3, 4] as const)
    .map((n) => `${LIST_TITLES[n]}\n${STANDARD_ITEMS.filter((i) => i.list === n).map((i) => `${i.serial} ${i.name}`).join("\n")}`)
    .join("\n\n");
}

const DEMO_WORDING = `DEMO FAMILY HEALTH PLAN - SAMPLE POLICY WORDING
This is a sample wording written for a demonstration. It is not a real insurance product.

Section C.1 Room rent: We will pay room rent, boarding and nursing charges up to 1% of the Sum Insured per day.
Section C.2 ICU: We will pay ICU charges up to 2% of the Sum Insured per day.
Section C.3 Proportionate deduction: If the Insured Person occupies a room with rent higher than the eligible limit, the Associated Medical Expenses shall be payable in the proportion that the eligible room rent bears to the actual room rent. Associated Medical Expenses means surgeon and doctor fees, nursing charges, operation theatre charges and procedure charges. Proportionate deduction shall not apply to pharmacy, consumables, implants, medical devices and diagnostics.
Section C.4 Cataract: Our liability for cataract treatment is limited to Rs. 40,000 per eye.
Section C.5 Ambulance: We will pay ambulance charges up to Rs. 2,000 per hospitalisation.
Section D.1 Co-payment: No co-payment applies to this policy.
Section E.1 Non-medical expenses: The expenses that are not covered in this policy are placed under List I of Annexure I. The expenses that are to be subsumed into room charges, procedure charges or costs of treatment are placed under List II, List III and List IV of Annexure I respectively.

ANNEXURE I
${annexureText()}
`;

const demoPolicy = (sumInsured: number): PolicyTerms => ({
  name: "Demo Family Health Plan (sample wording)",
  sumInsured,
  roomRent: {
    type: "percent_of_si",
    percent: 1,
    clause: { ref: "Section C.1", quote: "We will pay room rent, boarding and nursing charges up to 1% of the Sum Insured per day." },
  },
  roomIncludesNursing: true,
  icu: {
    type: "percent_of_si",
    percent: 2,
    clause: { ref: "Section C.2", quote: "We will pay ICU charges up to 2% of the Sum Insured per day." },
  },
  proportionate: {
    applies: true,
    appliesTo: ["surgeon_fees", "doctor_fees", "nursing", "ot_charges", "procedure_charges"],
    clause: {
      ref: "Section C.3",
      quote:
        "the Associated Medical Expenses shall be payable in the proportion that the eligible room rent bears to the actual room rent.",
    },
  },
  copayPercent: 0,
  copayClause: { ref: "Section D.1", quote: "No co-payment applies to this policy." },
  deductible: 0,
  subLimits: [
    {
      label: "cataract (per eye)",
      categories: [],
      keywords: ["cataract"],
      max: 40000,
      clause: { ref: "Section C.4", quote: "Our liability for cataract treatment is limited to Rs. 40,000 per eye." },
    },
  ],
  ambulanceLimit: 2000,
  ambulanceClause: { ref: "Section C.5", quote: "We will pay ambulance charges up to Rs. 2,000 per hospitalisation." },
  usesStandardLists: true,
  listsClause: {
    ref: "Section E.1",
    quote: "The expenses that are not covered in this policy are placed under List I of Annexure I.",
  },
});

function billText(hospital: string, header: string, bill: Bill): string {
  const rows = bill.lines.map((l, i) => {
    const days = l.days ? ` (${l.days} days)` : "";
    return `${String(i + 1).padStart(2, " ")}. ${l.description}${days} ........ Rs. ${l.amount.toLocaleString("en-IN")}`;
  });
  const total = bill.lines.reduce((s, l) => s + l.amount, 0);
  return `${hospital}\nSAMPLE BILL FOR DEMONSTRATION\n${header}\n\nITEMISED FINAL BILL\n${rows.join("\n")}\n\nGRAND TOTAL ........ Rs. ${total.toLocaleString("en-IN")}\n`;
}

const kneeBill: Bill = {
  hospital: "Sample Multispeciality Hospital, Pune",
  lines: [
    { id: "b1", description: "Room rent - Deluxe single room, incl. nursing (Rs. 7,500 per day)", category: "room", amount: 37500, days: 5 },
    { id: "b2", description: "Orthopaedic surgeon fee", category: "surgeon_fees", amount: 60000 },
    { id: "b3", description: "Anaesthetist fee", category: "anaesthetist_fees", amount: 15000 },
    { id: "b4", description: "OT charges", category: "ot_charges", amount: 25000 },
    { id: "b5", description: "Knee implant (cemented, single)", category: "implants", amount: 85000 },
    { id: "b6", description: "Pharmacy - medicines and drugs", category: "pharmacy", amount: 28400 },
    { id: "b7", description: "X-ray knee (AP/Lat)", category: "diagnostics", amount: 1200 },
    { id: "b8", description: "Blood tests (CBC, LFT, KFT)", category: "diagnostics", amount: 3600 },
    { id: "b9", description: "ECG", category: "diagnostics", amount: 600 },
    { id: "b10", description: "Physiotherapy (4 sessions)", category: "other", amount: 3000 },
    { id: "b11", description: "Surgical gloves (sterile) x 40", category: "consumables", amount: 2400 },
    { id: "b12", description: "N95 mask x 6", category: "consumables", amount: 450 },
    { id: "b13", description: "Admission kit", category: "consumables", amount: 1250 },
    { id: "b14", description: "Crepe bandage 10cm x 4", category: "consumables", amount: 650 },
    { id: "b15", description: "Knee brace (hinged)", category: "consumables", amount: 3200 },
    { id: "b16", description: "Cotton roll and gauze", category: "consumables", amount: 900 },
    { id: "b17", description: "Pulse oximeter charges", category: "other", amount: 1500 },
    { id: "b18", description: "Registration charges", category: "other", amount: 500 },
    { id: "b19", description: "Documentation charges", category: "other", amount: 400 },
    { id: "b20", description: "Attendant food", category: "other", amount: 2800 },
    { id: "b21", description: "Walker", category: "consumables", amount: 2100 },
    { id: "b22", description: "Thermometer", category: "consumables", amount: 250 },
    { id: "b23", description: "Ambulance (home to hospital)", category: "ambulance", amount: 3500 },
  ],
};

const kneePolicy: PolicyTerms = {
  name: "Family Floater Mediclaim Policy (public filed wording, 2020-21)",
  uin: "NIAHLIP21275V022021",
  sumInsured: 300000,
  roomRent: {
    type: "percent_of_si",
    percent: 1,
    clause: {
      ref: "Clause 2.1",
      quote:
        "Room, boarding and nursing expenses as provided by the Hospital not exceeding 1.0% of the sum insured per day or actual amount, whichever is less.",
    },
  },
  roomIncludesNursing: true,
  icu: {
    type: "percent_of_si",
    percent: 2,
    clause: {
      ref: "Clause 2.2",
      quote:
        "Intensive Care Unit (ICU) / Intensive Cardiac Care Unit (ICCU) expenses not exceeding 2.0% of the sum insured per day, or actual amount, whichever is less.",
    },
  },
  proportionate: {
    applies: true,
    appliesTo: ["surgeon_fees", "anaesthetist_fees", "doctor_fees", "ot_charges", "procedure_charges", "pharmacy", "implants", "diagnostics", "blood_oxygen"],
    includesIcu: true,
    clause: {
      ref: "Clause 2, Note 1",
      quote: "The amounts payable under 2.3 and 2.4 shall be at the rate applicable to the entitled room category.",
    },
  },
  copayPercent: 0,
  deductible: 0,
  subLimits: [
    {
      label: "cataract (per eye)",
      categories: [],
      keywords: ["cataract"],
      max: 24000,
      wholeClaim: true,
      perEye: true,
      clause: {
        ref: "Clause 2.7",
        quote:
          "Company's liability for payment of any claim relating to Cataract shall be limited to Actual or Rs.24000/- (inclusive of all charges, excluding service tax), for each eye, whichever is less.",
      },
    },
  ],
  ambulanceLimit: 2500,
  ambulancePercentOfSi: 1,
  ambulanceClause: {
    ref: "Clause 2.9",
    quote: "Ambulance services - 1.0% of the sum insured or actual, whichever is less, subject to maximum of Rs. 2,500/-",
  },
  usesStandardLists: true,
  listsClause: {
    ref: "Clause 20.0",
    quote: "The expenses that are not covered in this policy are placed under List-I of Annexure-I.",
  },
};

const dengueBill: Bill = {
  hospital: "Sample City Hospital, Jaipur",
  lines: [
    { id: "b1", description: "Room rent - Twin sharing (Rs. 3,500 per day)", category: "room", amount: 14000, days: 4 },
    { id: "b2", description: "Nursing charges", category: "nursing", amount: 2400 },
    { id: "b3", description: "Physician visits (8 visits)", category: "doctor_fees", amount: 6000 },
    { id: "b4", description: "Pharmacy - medicines and IV fluids", category: "pharmacy", amount: 18600 },
    { id: "b5", description: "Platelet count x 8", category: "diagnostics", amount: 2400 },
    { id: "b6", description: "Dengue NS1 antigen", category: "diagnostics", amount: 1100 },
    { id: "b7", description: "Dengue IgM antibody", category: "diagnostics", amount: 900 },
    { id: "b8", description: "CBC x 2", category: "diagnostics", amount: 1600 },
    { id: "b9", description: "Platelet transfusion (SDP)", category: "blood_oxygen", amount: 11000 },
    { id: "b10", description: "IV injection charges", category: "other", amount: 1200 },
    { id: "b11", description: "Examination gloves x 60", category: "consumables", amount: 1800 },
    { id: "b12", description: "Face mask x 20", category: "consumables", amount: 400 },
    { id: "b13", description: "Hand rub / sanitizer", category: "consumables", amount: 650 },
    { id: "b14", description: "Bed sheet and linen charges", category: "other", amount: 800 },
    { id: "b15", description: "Diet charges", category: "other", amount: 2000 },
    { id: "b16", description: "Glucose strips x 10", category: "consumables", amount: 700 },
    { id: "b17", description: "Service charges", category: "other", amount: 3000 },
    { id: "b18", description: "Discharge medicines", category: "pharmacy", amount: 1450 },
    { id: "b19", description: "Housekeeping charges", category: "other", amount: 1000 },
  ],
};

const cataractBill: Bill = {
  hospital: "Sample Eye Centre, Lucknow",
  lines: [
    { id: "b1", description: "Day care bed charges", category: "room", amount: 3000, days: 1 },
    { id: "b2", description: "Cataract surgery package, right eye (phaco)", category: "procedure_charges", amount: 38000 },
    { id: "b3", description: "Foldable IOL lens (cataract), right eye", category: "implants", amount: 22000 },
    { id: "b4", description: "Eye kit", category: "consumables", amount: 1500 },
    { id: "b5", description: "Eye drape", category: "consumables", amount: 600 },
    { id: "b6", description: "Pre-operative tests (blood sugar, ECG, CBC)", category: "diagnostics", amount: 2400 },
    { id: "b7", description: "Eye drops and medicines", category: "pharmacy", amount: 1800 },
  ],
};

/** The room line has no day count, as on many real bills. The agent must ask before it can apply the per-day limit. */
const typhoidBill: Bill = {
  hospital: "Sample General Hospital, Indore",
  lines: [
    { id: "b1", description: "Room rent - Private AC room", category: "room", amount: 24000 },
    { id: "b2", description: "Physician visits (6 visits)", category: "doctor_fees", amount: 4800 },
    { id: "b3", description: "Pharmacy - antibiotics and IV fluids", category: "pharmacy", amount: 9800 },
    { id: "b4", description: "Widal test", category: "diagnostics", amount: 600 },
    { id: "b5", description: "Blood culture and sensitivity", category: "diagnostics", amount: 1800 },
    { id: "b6", description: "CBC x 3", category: "diagnostics", amount: 1200 },
    { id: "b7", description: "IV cannula and infusion set", category: "consumables", amount: 450 },
    { id: "b8", description: "Examination gloves x 40", category: "consumables", amount: 1200 },
    { id: "b9", description: "Diet charges", category: "other", amount: 1600 },
    { id: "b10", description: "Registration charges", category: "other", amount: 300 },
    { id: "b11", description: "Thermometer", category: "consumables", amount: 200 },
  ],
};


const CONFLICT_WORDING = `DEMO CARE HEALTH PLAN - SAMPLE POLICY WORDING
This is a sample wording written for a demonstration. It is not a real insurance product. Two of its clauses disagree on purpose, as real wordings sometimes do.

Section C.1 Room rent: We will pay room rent, boarding and nursing charges up to 1% of the Sum Insured per day.
Section C.2 ICU: We will pay ICU charges up to 2% of the Sum Insured per day.
Section C.3 Hospital expenses: Surgeon, anaesthetist and doctor fees, operation theatre charges and diagnostic tests shall be payable at the rate applicable to the eligible room category.
Section C.4 Proportionate deduction: If the Insured Person occupies a room with rent higher than the eligible limit, the Associated Medical Expenses shall be payable in the proportion that the eligible room rent bears to the actual room rent. Proportionate deduction shall not apply to pharmacy, consumables, implants and diagnostics.
Section C.5 Ambulance: We will pay ambulance charges up to Rs. 2,000 per hospitalisation.
Section D.1 Co-payment: No co-payment applies to this policy.
Section E.1 Non-medical expenses: The expenses that are not covered in this policy are placed under List I of Annexure I. The expenses that are to be subsumed into room charges, procedure charges or costs of treatment are placed under List II, List III and List IV of Annexure I respectively.

ANNEXURE I
${annexureText()}
`;

const C3 = {
  ref: "Section C.3",
  quote: "Surgeon, anaesthetist and doctor fees, operation theatre charges and diagnostic tests shall be payable at the rate applicable to the eligible room category.",
};
const C4 = { ref: "Section C.4", quote: "Proportionate deduction shall not apply to pharmacy, consumables, implants and diagnostics." };

/** The shown figures take the stricter reading (C.3); the conflict shows what C.4 would pay. */
const conflictPolicy: PolicyTerms = {
  name: "Demo Care Health Plan (sample wording)",
  sumInsured: 500000,
  roomRent: {
    type: "percent_of_si",
    percent: 1,
    clause: { ref: "Section C.1", quote: "We will pay room rent, boarding and nursing charges up to 1% of the Sum Insured per day." },
  },
  roomIncludesNursing: true,
  icu: { type: "percent_of_si", percent: 2, clause: { ref: "Section C.2", quote: "We will pay ICU charges up to 2% of the Sum Insured per day." } },
  proportionate: {
    applies: true,
    appliesTo: ["surgeon_fees", "anaesthetist_fees", "doctor_fees", "ot_charges", "procedure_charges", "diagnostics"],
    clause: {
      ref: "Section C.4",
      quote: "the Associated Medical Expenses shall be payable in the proportion that the eligible room rent bears to the actual room rent.",
    },
    disputed: [{ head: "diagnostics", includeClause: C3, excludeClause: C4 }],
  },
  copayPercent: 0,
  copayClause: { ref: "Section D.1", quote: "No co-payment applies to this policy." },
  deductible: 0,
  subLimits: [],
  ambulanceLimit: 2000,
  ambulanceClause: { ref: "Section C.5", quote: "We will pay ambulance charges up to Rs. 2,000 per hospitalisation." },
  usesStandardLists: true,
  listsClause: { ref: "Section E.1", quote: "The expenses that are not covered in this policy are placed under List I of Annexure I." },
};

const pneumoniaBill: Bill = {
  hospital: "Sample Care Hospital, Jaipur",
  lines: [
    { id: "b1", description: "ICU charges", category: "icu", amount: 18000, days: 2 },
    { id: "b2", description: "Room rent - Single room", category: "room", amount: 18000, days: 3 },
    { id: "b3", description: "Nursing charges", category: "nursing", amount: 3000 },
    { id: "b4", description: "Pulmonologist visits", category: "doctor_fees", amount: 6000 },
    { id: "b5", description: "Intensivist visits", category: "doctor_fees", amount: 3000 },
    { id: "b6", description: "Pharmacy", category: "pharmacy", amount: 26400 },
    { id: "b7", description: "Oxygen charges (hours)", category: "blood_oxygen", amount: 6000 },
    { id: "b8", description: "Nebulization", category: "procedure_charges", amount: 2000 },
    { id: "b9", description: "Chest X-ray", category: "diagnostics", amount: 900 },
    { id: "b10", description: "CT chest (plain)", category: "diagnostics", amount: 6500 },
    { id: "b11", description: "Blood culture", category: "diagnostics", amount: 1200 },
    { id: "b12", description: "CBC", category: "diagnostics", amount: 1200 },
    { id: "b13", description: "Arterial blood gas (ABG)", category: "diagnostics", amount: 3600 },
    { id: "b14", description: "Pulse oximeter charges", category: "other", amount: 1000 },
    { id: "b15", description: "Nebulizer mask kit", category: "consumables", amount: 350 },
    { id: "b16", description: "Examination gloves", category: "consumables", amount: 750 },
    { id: "b17", description: "Thermometer", category: "consumables", amount: 200 },
    { id: "b18", description: "Attendant bed charges", category: "other", amount: 1500 },
    { id: "b19", description: "Ambulance (home to hospital)", category: "ambulance", amount: 2000 },
  ],
};

export const SAMPLE_CASES: readonly SampleCase[] = [
  {
    id: "knee",
    title: "Knee replacement, deluxe room",
    story: "5 days in a Rs. 7,500 room on a policy that pays Rs. 3,000 a day. Real public policy wording.",
    bill: kneeBill,
    billText: billText(kneeBill.hospital!, "Patient: Sample Patient A | Procedure: Total knee replacement | Stay: 5 days", kneeBill),
    policy: kneePolicy,
    policyText: FILED_WORDING_TEXT,
    policyLabel: "Public filed wording UIN NIAHLIP21275V022021 (irdai.gov.in)",
  },
  {
    id: "dengue",
    title: "Dengue, 4 days",
    story: "A short stay with many small consumable lines. Some of them the hospital should not bill at all.",
    bill: dengueBill,
    billText: billText(dengueBill.hospital!, "Patient: Sample Patient B | Diagnosis: Dengue fever | Stay: 4 days", dengueBill),
    policy: demoPolicy(500000),
    policyText: DEMO_WORDING,
    policyLabel: "Demo wording written for this app",
  },
  {
    id: "cataract",
    title: "Cataract surgery, day care",
    story: "A day-care procedure where a per-eye sub-limit decides the payout.",
    bill: cataractBill,
    billText: billText(cataractBill.hospital!, "Patient: Sample Patient C | Procedure: Cataract surgery, right eye | Day care", cataractBill),
    policy: demoPolicy(300000),
    policyText: DEMO_WORDING,
    policyLabel: "Demo wording written for this app",
  },
  {
    id: "typhoid",
    title: "Typhoid, days not on the bill",
    story: "The room line gives no day count. The agent asks for it before it applies the per-day limit.",
    bill: typhoidBill,
    billText: billText(typhoidBill.hospital!, "Patient: Sample Patient D | Diagnosis: Typhoid fever", typhoidBill),
    policy: demoPolicy(300000),
    policyText: DEMO_WORDING,
    policyLabel: "Demo wording written for this app",
  },
  {
    id: "pneumonia",
    title: "Pneumonia, two clauses disagree",
    story: "One clause pays diagnostics at the room rate, another exempts them. The check shows both payouts and drafts the letter to the insurer.",
    bill: pneumoniaBill,
    billText: billText(pneumoniaBill.hospital!, "Patient: Sample Patient E | Diagnosis: Pneumonia | ICU 2 days, room 3 days", pneumoniaBill),
    policy: conflictPolicy,
    policyText: CONFLICT_WORDING,
    policyLabel: "Demo wording written for this app, with two clauses that disagree",
  },
];

export function getSample(id: string): SampleCase | undefined {
  return SAMPLE_CASES.find((c) => c.id === id);
}
