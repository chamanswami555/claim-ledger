import type { Finding, ReasonCode, Settlement } from "../engine/types";

const SHORT: Record<ReasonCode, string> = {
  LIST_I_NOT_COVERED: "Not covered (List I)",
  LIST_II_PART_OF_ROOM: "Part of room charge (List II): ask hospital to remove",
  LIST_III_PART_OF_PROCEDURE: "Part of procedure charge (List III): ask hospital to remove",
  LIST_IV_PART_OF_TREATMENT: "Part of treatment cost (List IV): ask hospital to remove",
  ROOM_RENT_ABOVE_LIMIT: "Room above the daily limit",
  ICU_ABOVE_LIMIT: "ICU above the daily limit",
  PROPORTIONATE_DEDUCTION: "Paid at the eligible room's rate",
  SUB_LIMIT: "Sub-limit",
  AMBULANCE_LIMIT: "Ambulance limit",
  DEDUCTIBLE: "Deductible",
  COPAY: "Co-payment",
  SUM_INSURED_EXHAUSTED: "Above sum insured",
  HOSPITAL_DISCOUNT: "After the hospital discount",
};

export interface LedgerRow {
  id: string;
  description: string;
  billedPaise: number;
  payablePaise: number;
  notes: string[];
  refs: string[];
}

/** One row per bill line with the short reasons and clause references that cut it. */
export function ledgerRows(s: Settlement): LedgerRow[] {
  const byLine = new Map<string, Finding[]>();
  for (const f of s.findings) for (const id of f.lineIds) byLine.set(id, [...(byLine.get(id) ?? []), f]);
  return s.lines.map((l) => {
    const fs = byLine.get(l.line.id) ?? [];
    return {
      id: l.line.id,
      description: l.line.description,
      billedPaise: l.billedPaise,
      payablePaise: l.payablePaise,
      notes: fs.map((f) => SHORT[f.code]),
      refs: fs.map((f) =>
        f.code.startsWith("LIST_") && l.listItem
          ? `Annexure I, List ${["", "I", "II", "III", "IV"][l.listItem.list]}, item ${Number(l.listItem.id.slice(3))}`
          : f.citation.ref,
      ),
    };
  });
}

export function shortReason(code: ReasonCode): string {
  return SHORT[code];
}
