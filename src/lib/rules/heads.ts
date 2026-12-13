import type { Bill, Category } from "../engine/types";
import { normaliseLine } from "./matcher";

/**
 * Fixed rules that decide the head (category) of a bill line from its text.
 *
 * The head decides whether a line is paid at the room ratio, so it is a rule
 * decision, not a reading task. When a rule matches, it wins over the head the
 * model chose. When no rule matches, the model's head stays. Rules are written
 * to be specific: a rule that puts a line under the wrong head changes the money.
 * Order matters: the first rule that matches wins.
 */
const HEAD_RULES: ReadonlyArray<readonly [Category, RegExp]> = [
  ["icu", /\b(icu|iccu|nicu|picu|hdu)\b|\bintensive care\b/],
  ["room", /\broom rent\b|\broom charges?\b|(?<!\b(air|water|attendant|extra) )\bbed charges?\b/],
  ["ambulance", /\bambulance\b/],
  ["anaesthetist_fees", /\ban(a)?esthe(tist|siologist)s?\b/],
  ["surgeon_fees", /\bsurgeons?\b/],
  ["ot_charges", /\bot (charges?|rent)\b|\boperation theat(re|er)\b/],
  ["doctor_fees", /\bconsultation\b|\b(doctor|physician|consultant)'?s? (visits?|fees?|charges?)\b/],
  ["implants", /\bimplants?\b|\bstents?\b|\biol\b|\bintraocular lens\b|\bprosthe(sis|tic)\b/],
  ["blood_oxygen", /\boxygen (charges?|cylinder|supply)\b|\bblood (transfusion|bags?|units?)\b|\bplatelet transfusion\b|\b(sdp|rdp|prbc|ffp)\b/],
  ["diagnostics", /\bx-?ray\b|\bmri\b|\bct scan\b|\bultrasound\b|\busg\b|\becg\b|\becho\b|\blab(oratory)?\b|\bpathology\b|\bradiology\b|\bblood tests?\b|\bcbc\b/],
  ["pharmacy", /\bpharmacy\b|\bmedicines?\b|\bdrugs?\b/],
  // Physiotherapy is not a head that wordings name for proportionate deduction.
  ["other", /\bphysiotherapy\b|\bphysio\b/],
];

/** The head a fixed rule gives this line, or null when no rule matches. */
export function ruleHead(description: string): Category | null {
  const text = normaliseLine(description);
  for (const [head, re] of HEAD_RULES) if (re.test(text)) return head;
  return null;
}

export interface HeadChange {
  lineId: string;
  description: string;
  from: Category;
  to: Category;
}

/** Apply the head rules to a bill the model read. Returns the new bill and the lines whose head changed. */
export function applyHeadRules(bill: Bill): { bill: Bill; changes: HeadChange[] } {
  const changes: HeadChange[] = [];
  const lines = bill.lines.map((l) => {
    const head = ruleHead(l.description);
    if (!head || head === l.category) return l;
    changes.push({ lineId: l.id, description: l.description, from: l.category, to: head });
    // Days only mean something for room and ICU lines.
    const { days, ...rest } = l;
    // A missing day count stays missing, so the agent can ask for it instead of assuming one day.
    return head === "room" || head === "icu" ? { ...rest, category: head, ...(days !== undefined ? { days } : {}) } : { ...rest, category: head };
  });
  return { bill: { ...bill, lines }, changes };
}
