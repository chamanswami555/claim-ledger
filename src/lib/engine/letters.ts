import { formatINR } from "./money";
import type { Settlement } from "./types";

export interface LetterContext {
  hospital?: string;
  policyName: string;
  policyUin?: string;
  patientName?: string;
  ipNumber?: string;
}

/**
 * A request to the hospital billing desk to take out items that the policy
 * treats as part of the room, procedure or treatment charge. Built by code
 * from the engine result, so every amount matches the screen.
 */
export function hospitalLetter(s: Settlement, ctx: LetterContext): string | null {
  const removable = s.findings.filter((f) => f.remedy === "ask_hospital_to_remove");
  if (removable.length === 0) return null;
  const byId = new Map(s.lines.map((l) => [l.line.id, l]));
  const rows = removable.map((f, i) => {
    const lr = byId.get(f.lineIds[0]);
    const listName = lr?.listItem ? ` (policy Annexure I, ${["", "List I", "List II", "List III", "List IV"][lr.listItem.list]}, item "${lr.listItem.name}")` : "";
    return `${i + 1}. ${lr?.line.description ?? f.title}: ${formatINR(f.amountPaise)}${listName}`;
  });
  const who = [ctx.patientName && `Patient: ${ctx.patientName}`, ctx.ipNumber && `IP number: ${ctx.ipNumber}`].filter(Boolean).join("\n");
  return [
    `To: The Billing Manager${ctx.hospital ? `, ${ctx.hospital}` : ""}`,
    "",
    "Subject: Request to remove separately billed items before discharge",
    who ? `\n${who}` : "",
    "",
    "Dear Sir or Madam,",
    "",
    `The patient is insured under "${ctx.policyName}"${ctx.policyUin ? ` (UIN ${ctx.policyUin})` : ""}. Annexure I of the policy wording lists items that are to be subsumed into room charges, procedure charges or costs of treatment. The bill shows these items as separate lines, so the insurer will not pay them:`,
    "",
    ...rows,
    "",
    `Total: ${formatINR(s.removablePaise)}`,
    "",
    "Please include these items in the room, procedure or treatment charges, or remove them from the final bill, before the discharge request goes to the insurer.",
    "",
    "Thank you.",
  ]
    .filter((line, i, arr) => !(line === "" && arr[i - 1] === ""))
    .join("\n");
}

/** IRDAI Master Circular, 29 May 2024, para 17(b): a partly disallowed claim must come with the policy terms behind it. */
export const PARTIAL_DISALLOWANCE_RULE = {
  ref: "Para 17(b)",
  quote:
    "In case, the claim is repudiated or disallowed partially, details shall be conveyed to the claimant along with full details giving reference to the specific terms and conditions of the policy document.",
} as const;

export interface InsurerLetterInput {
  /** Heads on which two clauses disagree, with the payout under each reading. */
  conflicts: { headLabel: string; includeClause: { ref: string; quote: string }; excludeClause: { ref: string; quote: string }; differencePaise: number }[];
  /** Terms that drive a cut but whose quote was not found in the wording. */
  unconfirmedTerms: string[];
}

/**
 * A letter to the insurer's grievance officer. It asks for the policy clause behind every deduction (IRDAI
 * para 17(b)), asks for the reading that pays where two clauses disagree, and asks for the clause where a
 * term could not be found in the wording. Built by code from the engine result. Null when nothing is cut.
 */
export function insurerLetter(s: Settlement, ctx: LetterContext, input: InsurerLetterInput): string | null {
  // The hospital's discount is not a deduction to question, so it is left out.
  const cut = s.findings.filter((f) => f.code !== "HOSPITAL_DISCOUNT").reduce((t, f) => t + f.amountPaise, 0);
  if (cut <= 0) return null;
  const policy = `"${ctx.policyName}"${ctx.policyUin ? ` (UIN ${ctx.policyUin})` : ""}`;
  const parts: string[] = [
    "To: The Grievance Redressal Officer",
    "",
    "Subject: Request for the policy clause behind each deduction on my claim",
    "",
    `Policy: ${policy}`,
    ...(ctx.hospital ? [`Hospital: ${ctx.hospital}`] : []),
    "Claim number:",
    "",
    "Dear Sir or Madam,",
    "",
    `The hospital bill is ${formatINR(s.billTotalPaise)}. By the policy wording, the deductions come to about ${formatINR(cut)}.`,
  ];
  let n = 0;
  for (const c of input.conflicts) {
    n += 1;
    parts.push(
      "",
      `${n}. ${c.headLabel}: two clauses of the wording disagree.`,
      `${c.includeClause.ref} says: "${c.includeClause.quote}"`,
      `${c.excludeClause.ref} says: "${c.excludeClause.quote}"`,
      `Under ${c.excludeClause.ref}, the claim pays ${formatINR(c.differencePaise)} more. Please apply that reading, or tell me in writing why it does not apply.`,
    );
  }
  if (input.unconfirmedTerms.length) {
    n += 1;
    parts.push("", `${n}. I could not find these terms word for word in the policy wording: ${input.unconfirmedTerms.join(", ")}. Please quote the clause for each.`);
  }
  n += 1;
  parts.push(
    "",
    `${n}. For every amount you deduct, please give the policy clause. The IRDAI Master Circular on Health Insurance Business of 29 May 2024 (IRDAI/HLT/CIR/PRO/84/5/2024), ${PARTIAL_DISALLOWANCE_RULE.ref}, says: "${PARTIAL_DISALLOWANCE_RULE.quote}"`,
    "",
    "If this is not resolved, I will take it to the Bima Bharosa portal and the Insurance Ombudsman.",
    "",
    "Thank you.",
  );
  return parts.filter((line, i, arr) => !(line === "" && arr[i - 1] === "")).join("\n");
}

/** Rules from the IRDAI Master Circular on Health Insurance Business, 29 May 2024 (IRDAI/HLT/CIR/PRO/84/5/2024). */
export const DISCHARGE_RIGHTS = [
  {
    ref: "Para 16(a)",
    text: "Final discharge approval within three hours.",
    quote:
      "Insurer shall grant final authorization within three hours of the receipt of discharge authorization request from the hospital. In no case, the policyholder shall be made to wait to be discharged from the Hospital.",
  },
  {
    ref: "Para 16(b)",
    text: "Past three hours, the insurer pays the extra charges.",
    quote:
      "If there is any delay beyond three hours, the additional amount if any charged by the hospital shall be borne by the insurer from shareholder's fund.",
  },
  {
    ref: "Para 15(b)",
    text: "A cashless request is decided within one hour.",
    quote: "Insurer shall decide on the request for cashless authorization immediately but not more than one hour of receipt of request.",
  },
] as const;

export const CIRCULAR = {
  title: "IRDAI Master Circular on Health Insurance Business, 29 May 2024",
  ref: "IRDAI/HLT/CIR/PRO/84/5/2024",
  url: "https://irdai.gov.in/document-detail?documentId=4942918",
};

export const ESCALATION = [
  { step: "Insurer's grievance officer", detail: "Write to the insurer first. Keep the reply." },
  { step: "Bima Bharosa (IRDAI grievance portal)", detail: "If the insurer does not resolve it.", url: "https://bimabharosa.irdai.gov.in/" },
  { step: "Insurance Ombudsman", detail: "Free. For claim disputes after the insurer's reply.", url: "https://www.cioins.co.in/" },
] as const;
