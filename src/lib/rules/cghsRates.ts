import type { Bill } from "../engine/types";
import { normaliseLine } from "./matcher";

/**
 * A price check against the central government's CGHS rates, for common tests and doctor visits.
 * It does not change what the insurer pays: CGHS rates bind CGHS hospitals, not every private
 * hospital. A line is shown only when its price per test or visit is above twice the highest CGHS
 * rate for it, so the family can ask the billing desk to explain.
 */

export const CGHS_SOURCE = {
  ref: "CGHS Office Memorandum F.No.5-16/CGHS(HQ)/HEC/2024(PartI), 3 October 2025, Annexure I",
  effective: "13 October 2025",
  basis: "Tier I (X) city, semi-private ward, super speciality column, the highest of the three",
  url: "https://cghs.mohfw.gov.in",
} as const;

/** How many times the CGHS rate a price must exceed before it is shown. */
export const PRICE_FACTOR = 2;

export interface CghsRate {
  code: string;
  name: string;
  /** Highest CGHS rate in rupees: Tier I city, super speciality column. */
  rupees: number;
  pattern: RegExp;
  /** A line that also matches this is a different test, so it is not compared. */
  exclude?: RegExp;
  unit: "test" | "visit";
}

/** Each rate was read from the notified Annexure I, Tier I table. Patterns match the normalised bill line. */
export const CGHS_RATES: readonly CghsRate[] = [
  { code: "CN002", name: "Consultation for inpatients", rupees: 350, unit: "visit", pattern: /\b(physician|doctor|consultant|specialist)s? visits?\b|\bconsultations?\b|\bvisit charges?\b/ },
  { code: "LB001", name: "Urine routine and microscopy", rupees: 100, unit: "test", pattern: /\burine (routine|r ?e|re)\b/ },
  { code: "LB012", name: "Complete haemogram (CBC)", rupees: 300, unit: "test", pattern: /\bcbc\b|\bcomplete (blood count|haemogram|hemogram)\b/ },
  { code: "LB013", name: "Platelet count", rupees: 100, unit: "test", pattern: /\bplatelet count\b/ },
  { code: "LB010", name: "ESR", rupees: 100, unit: "test", pattern: /\besr\b/ },
  { code: "LB026", name: "Malaria test (smear or rapid card)", rupees: 100, unit: "test", pattern: /\bmalaria\b/ },
  { code: "LB036", name: "Blood group and Rh type", rupees: 90, unit: "test", pattern: /\bblood group/ },
  { code: "LB042", name: "Hepatitis B surface antigen (HBsAg)", rupees: 300, unit: "test", pattern: /\bhbsag\b/, exclude: /\bquantitative\b/ },
  { code: "LB044", name: "HIV I and II", rupees: 385, unit: "test", pattern: /\bhiv\b/, exclude: /\bpcr\b|\bviral load\b/ },
  { code: "LB055", name: "Blood glucose (fasting, random or PP)", rupees: 40, unit: "test", pattern: /\bblood (sugar|glucose)\b|\bglucose (fasting|random|pp)\b/ },
  { code: "LB058", name: "Serum creatinine", rupees: 100, unit: "test", pattern: /\b(serum|sr) creatinine\b/ },
  { code: "LB070", name: "C-reactive protein (CRP), quantitative", rupees: 300, unit: "test", pattern: /\bcrp\b|\bc reactive protein\b/ },
  { code: "LB105", name: "Prothrombin time (PT/INR)", rupees: 250, unit: "test", pattern: /\bprothrombin time\b|\bpt ?inr\b/ },
  { code: "LB122", name: "Glycosylated haemoglobin (HbA1c)", rupees: 300, unit: "test", pattern: /\bhba1c\b/ },
  { code: "LB123", name: "Kidney function test (KFT)", rupees: 500, unit: "test", pattern: /\b(kft|rft)\b|\b(kidney|renal) function\b/ },
  { code: "LB124", name: "Liver function test (LFT)", rupees: 500, unit: "test", pattern: /\blft\b|\bliver function\b/ },
  { code: "LB125", name: "Lipid profile", rupees: 490, unit: "test", pattern: /\blipid profile\b/, exclude: /\bextended\b/ },
  { code: "LB160", name: "Thyroid function test (T3, T4, TSH)", rupees: 450, unit: "test", pattern: /\bthyroid function\b|\btft\b|\bt3 ?t4 ?tsh\b/ },
  { code: "LB203", name: "Bacterial culture and sensitivity, aerobic", rupees: 460, unit: "test", pattern: /\bculture\b/, exclude: /anaerobic|mycobacter|fungal|\bafb\b/ },
  { code: "LB268", name: "Widal test", rupees: 70, unit: "test", pattern: /\bwidal\b/ },
  { code: "LB269", name: "Dengue NS1 antigen", rupees: 400, unit: "test", pattern: /\bns1\b/ },
  { code: "RI001", name: "2D echocardiography", rupees: 1475, unit: "test", pattern: /\b2d echo|\bechocardiograph/, exclude: /transoesophageal|\btee\b|\bfetal\b/ },
  { code: "RI020", name: "Ultrasound, whole abdomen", rupees: 800, unit: "test", pattern: /\b(usg|ultrasound|sonography)\b.*\babdomen\b/ },
  { code: "RI034", name: "X-ray chest, one film", rupees: 230, unit: "test", pattern: /\bx ?ray chest\b|\bchest x ?ray\b/ },
  { code: "RI037", name: "X-ray of a limb or joint, two films", rupees: 380, unit: "test", pattern: /\bx ?ray\b.*\b(knee|hip|ankle|shoulder|wrist|hand|leg|foot|feet|elbow)\b/ },
  { code: "RI063", name: "CT head or brain, with contrast", rupees: 2200, unit: "test", pattern: /\bct\b.*\b(head|brain)\b/ },
  { code: "RI090", name: "MRI head or brain, with contrast", rupees: 5000, unit: "test", pattern: /\bmri\b.*\b(head|brain)\b/ },
  { code: "CI001", name: "Electrocardiogram (ECG)", rupees: 175, unit: "test", pattern: /\b(ecg|electrocardiogram)\b/ },
];

export interface PriceFlag {
  lineId: string;
  description: string;
  quantity: number;
  perUnitPaise: number;
  cghs: { code: string; name: string; rupees: number; unit: CghsRate["unit"] };
  /** Price per unit divided by the CGHS rate, to one decimal. */
  times: number;
}

/** The count printed on a line: "x 8", "(6 visits)", "8 tests". One when none is printed. */
export function quantityOf(description: string): number {
  const d = description.toLowerCase();
  const m = d.match(/\bx\s*(\d{1,3})\b/) ?? d.match(/\(?\b(\d{1,3})\s*(visits?|tests?|times|sessions?)\b/);
  const n = m ? Number(m[1]) : 1;
  return n >= 1 && n <= 365 ? n : 1;
}

/** The one CGHS rate a line names, or null when it names none or several (a bundle of tests). */
export function cghsRateFor(description: string): CghsRate | null {
  const text = normaliseLine(description).replace(/[/'-]/g, " ").replace(/\s+/g, " ");
  const hits = CGHS_RATES.filter((r) => r.pattern.test(text) && !r.exclude?.test(text));
  return hits.length === 1 ? hits[0] : null;
}

export function cghsPriceCheck(bill: Bill): { compared: number; flags: PriceFlag[] } {
  let compared = 0;
  const flags: PriceFlag[] = [];
  for (const l of bill.lines) {
    const rate = cghsRateFor(l.description);
    if (!rate) continue;
    compared++;
    const quantity = quantityOf(l.description);
    const perUnitPaise = Math.round((l.amount * 100) / quantity);
    const ceilingPaise = rate.rupees * 100;
    if (perUnitPaise > PRICE_FACTOR * ceilingPaise) {
      flags.push({
        lineId: l.id,
        description: l.description,
        quantity,
        perUnitPaise,
        cghs: { code: rate.code, name: rate.name, rupees: rate.rupees, unit: rate.unit },
        times: Math.round((perUnitPaise / ceilingPaise) * 10) / 10,
      });
    }
  }
  return { compared, flags };
}
