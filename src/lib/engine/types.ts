import { z } from "zod";

/** Bill line heads. They follow the heads that Indian hospital bills and policy wordings use. */
export const CATEGORIES = [
  "room",
  "icu",
  "nursing",
  "doctor_fees",
  "surgeon_fees",
  "anaesthetist_fees",
  "ot_charges",
  "procedure_charges",
  "pharmacy",
  "consumables",
  "implants",
  "diagnostics",
  "blood_oxygen",
  "ambulance",
  "other",
] as const;

export const CategorySchema = z.enum(CATEGORIES);
export type Category = z.infer<typeof CategorySchema>;

export const CATEGORY_LABEL: Record<Category, string> = {
  room: "Room rent",
  icu: "ICU",
  nursing: "Nursing",
  doctor_fees: "Doctor visits",
  surgeon_fees: "Surgeon fee",
  anaesthetist_fees: "Anaesthetist fee",
  ot_charges: "Operation theatre",
  procedure_charges: "Procedure charges",
  pharmacy: "Pharmacy",
  consumables: "Consumables",
  implants: "Implants",
  diagnostics: "Diagnostics",
  blood_oxygen: "Blood and oxygen",
  ambulance: "Ambulance",
  other: "Other",
};

/** Rupee amount as typed on a bill: non-negative, at most 2 decimals, capped at 1 crore per line. */
const Rupees = z
  .number()
  .finite()
  .min(0)
  .max(10_000_000)
  .refine((v) => Math.abs(v * 100 - Math.round(v * 100)) < 1e-6, "at most 2 decimals");

export const BillLineSchema = z.object({
  id: z.string().min(1).max(40),
  description: z.string().min(1).max(200),
  category: CategorySchema,
  amount: Rupees,
  /** Days, for room and ICU lines only. */
  days: z.number().int().min(1).max(365).optional(),
});
export type BillLine = z.infer<typeof BillLineSchema>;

export const BillSchema = z.object({
  hospital: z.string().max(120).optional(),
  lines: z.array(BillLineSchema).min(1).max(400),
  /** A discount the hospital gives on the whole bill, in rupees. */
  discount: Rupees.optional(),
  /** The total of all charges as printed on the bill, before any discount, in rupees. Used only to check the lines. */
  printedTotal: Rupees.optional(),
});
export type Bill = z.infer<typeof BillSchema>;

/** A clause in the policy wording: where it is and its exact words. */
export const CitationSchema = z.object({
  ref: z.string().min(1).max(80),
  quote: z.string().min(1).max(1200),
});
export type Citation = z.infer<typeof CitationSchema>;

export const CapSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("none"), clause: CitationSchema.optional() }),
  z.object({ type: z.literal("percent_of_si"), percent: z.number().positive().max(100), clause: CitationSchema }),
  z.object({ type: z.literal("fixed"), perDay: Rupees, clause: CitationSchema }),
]);
export type Cap = z.infer<typeof CapSchema>;

export const SubLimitSchema = z.object({
  label: z.string().min(1).max(80),
  categories: z.array(CategorySchema).max(CATEGORIES.length).default([]),
  keywords: z.array(z.string().min(2).max(40)).max(10).default([]),
  max: Rupees,
  /** The limit covers every charge of the claim, not only the matching lines ("inclusive of all charges"). */
  wholeClaim: z.boolean().optional(),
  /** The limit applies once for each eye treated ("for each eye"). */
  perEye: z.boolean().optional(),
  clause: CitationSchema,
});
export type SubLimit = z.infer<typeof SubLimitSchema>;

export const PolicyTermsSchema = z.object({
  name: z.string().min(1).max(120),
  uin: z.string().max(40).optional(),
  /** Sum insured still available for this claim. */
  sumInsured: Rupees.refine((v) => v > 0, "must be above 0"),
  roomRent: CapSchema,
  /** The room limit covers nursing too ("room, boarding and nursing"), so a separate nursing line shares it. */
  roomIncludesNursing: z.boolean().optional(),
  icu: CapSchema,
  proportionate: z.object({
    applies: z.boolean(),
    /** Heads paid at the eligible-room rate when the room is above the limit. */
    appliesTo: z.array(CategorySchema).max(CATEGORIES.length),
    /** An ICU above its limit also starts the deduction (for example "as under 2.1 and 2.2"). */
    includesIcu: z.boolean().optional(),
    clause: CitationSchema.optional(),
    /** Heads on which two clauses of the wording disagree: one puts the head at the room rate, one leaves it out. */
    disputed: z
      .array(z.object({ head: CategorySchema, includeClause: CitationSchema, excludeClause: CitationSchema }))
      .max(5)
      .optional(),
  }),
  copayPercent: z.number().min(0).max(100).default(0),
  copayClause: CitationSchema.optional(),
  deductible: Rupees.default(0),
  deductibleClause: CitationSchema.optional(),
  subLimits: z.array(SubLimitSchema).max(20).default([]),
  /** Ambulance cover per claim, when the wording gives one. Overrides List I item AMBULANCE. */
  ambulanceLimit: Rupees.optional(),
  /** Ambulance cover as a percentage of the sum insured; the lower of this and ambulanceLimit applies. */
  ambulancePercentOfSi: z.number().positive().max(100).optional(),
  ambulanceClause: CitationSchema.optional(),
  /** True when the wording carries the standard Annexure I lists. */
  usesStandardLists: z.boolean(),
  listsClause: CitationSchema.optional(),
});
export type PolicyTerms = z.infer<typeof PolicyTermsSchema>;

export type ReasonCode =
  | "LIST_I_NOT_COVERED"
  | "LIST_II_PART_OF_ROOM"
  | "LIST_III_PART_OF_PROCEDURE"
  | "LIST_IV_PART_OF_TREATMENT"
  | "ROOM_RENT_ABOVE_LIMIT"
  | "ICU_ABOVE_LIMIT"
  | "PROPORTIONATE_DEDUCTION"
  | "SUB_LIMIT"
  | "AMBULANCE_LIMIT"
  | "DEDUCTIBLE"
  | "COPAY"
  | "SUM_INSURED_EXHAUSTED"
  | "HOSPITAL_DISCOUNT";

/** Who can act on a deduction. */
export type Remedy = "ask_hospital_to_remove" | "contract_limit" | "check_with_insurer";

export interface Finding {
  code: ReasonCode;
  /** Bill line ids this finding covers; empty for claim-level findings. */
  lineIds: string[];
  /** Deducted amount in paise. */
  amountPaise: number;
  title: string;
  explanation: string;
  /** The working, step by step, for a person to check by hand. */
  working: string;
  citation: { source: string; ref: string; quote?: string };
  remedy: Remedy;
}

export interface LineResult {
  line: BillLine;
  billedPaise: number;
  payablePaise: number;
  /** Standard-list item the line matched, if any. */
  listItem?: { id: string; list: 1 | 2 | 3 | 4; name: string; matchedText: string };
}

export interface Settlement {
  billTotalPaise: number;
  payablePaise: number;
  youPayPaise: number;
  /** The hospital's discount on the whole bill. The family pays bill total minus discount minus what the insurer pays. */
  discountPaise: number;
  /** Sum of deductions that the hospital can remove on request. */
  removablePaise: number;
  findings: Finding[];
  lines: LineResult[];
  /** Eligible room rent per day and actual, when a cap applies. */
  room?: { eligiblePerDayPaise: number; actualPerDayPaise: number; days: number; ratio: number };
  warnings: string[];
}
