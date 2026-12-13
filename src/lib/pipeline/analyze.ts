import { aiConfigured, describeApiError } from "../ai/client";
import { extractBill, extractPolicy, type DocInput } from "../ai/extract";
import { ruleSummary, writeSummary, type SummaryResult } from "../ai/summary";
import { hospitalLetter } from "../engine/letters";
import { formatINR, toPaise } from "../engine/money";
import { computeSettlement } from "../engine/settle";
import { BillSchema, PolicyTermsSchema, type Bill, type Citation, type PolicyTerms, type Settlement } from "../engine/types";
import { getSample } from "../samples/cases";
import { checkSummaryFigures } from "../verify/summary";
import { verifyQuote } from "../verify/quotes";

export type StepId = "bill" | "policy" | "quotes" | "lists" | "money" | "whatif" | "summary";
export type StepStatus = "running" | "done" | "skipped" | "warn" | "error";

export type AgentEvent =
  | { type: "step"; id: StepId; status: StepStatus; title: string; detail?: string }
  | { type: "result"; result: AnalysisResult }
  | { type: "error"; message: string };

export interface ClauseCheck {
  term: string;
  ref: string;
  quote: string;
  verified: boolean;
}

export interface AnalysisResult {
  mode: "sample" | "upload";
  aiUsed: boolean;
  sampleId?: string;
  policyLabel: string;
  bill: Bill;
  policy: PolicyTerms;
  settlement: Settlement;
  clauseChecks: ClauseCheck[];
  summary: SummaryResult;
  hospitalLetter: string | null;
  /** What the family would pay with a room inside the limit; null when the room was within it. */
  roomWhatIf: { youPayPaise: number; payablePaise: number; costOfRoomPaise: number } | null;
  /** Extraction compared with the hand-labelled sample data, when a sample ran live. */
  extractionCheck?: { linesExpected: number; linesMatched: number; amountsMatched: number };
}

export type AnalysisInput =
  | { mode: "sample"; sampleId: string; live: boolean }
  | { mode: "upload"; bill: DocInput; policy: DocInput; policyText: string | null; sumInsured: number | null };

type Emit = (e: AgentEvent) => void;

function collectClauses(p: PolicyTerms): Array<{ term: string; clause: Citation }> {
  const out: Array<{ term: string; clause: Citation | undefined }> = [
    { term: "Room rent limit", clause: p.roomRent.clause },
    { term: "ICU limit", clause: p.icu.clause },
    { term: "Proportionate deduction", clause: p.proportionate.clause },
    { term: "Co-payment", clause: p.copayClause },
    { term: "Deductible", clause: p.deductibleClause },
    { term: "Ambulance cover", clause: p.ambulanceClause },
    { term: "Standard item lists", clause: p.listsClause },
    ...p.subLimits.map((s) => ({ term: `Sub-limit: ${s.label}`, clause: s.clause })),
  ];
  return out.filter((c): c is { term: string; clause: Citation } => Boolean(c.clause));
}

export function roomWhatIf(bill: Bill, policy: PolicyTerms, s: Settlement): AnalysisResult["roomWhatIf"] {
  // Any room line above the daily limit counts, even when the average day is inside it.
  if (!s.room || !s.findings.some((f) => f.code === "ROOM_RENT_ABOVE_LIMIT")) return null;
  const capRupees = s.room.eligiblePerDayPaise / 100;
  const adjusted: Bill = {
    ...bill,
    lines: bill.lines.map((l) =>
      l.category === "room" && l.amount / (l.days ?? 1) > capRupees ? { ...l, amount: capRupees * (l.days ?? 1) } : l,
    ),
  };
  const alt = computeSettlement(adjusted, policy);
  return { youPayPaise: alt.youPayPaise, payablePaise: alt.payablePaise, costOfRoomPaise: s.youPayPaise - alt.youPayPaise };
}

function compareExtraction(expected: Bill, got: Bill) {
  const pool = [...got.lines];
  let linesMatched = 0;
  let amountsMatched = 0;
  for (const e of expected.lines) {
    const i = pool.findIndex((g) => Math.abs(g.amount - e.amount) < 0.5);
    if (i >= 0) {
      amountsMatched++;
      if (pool[i].category === e.category) linesMatched++;
      pool.splice(i, 1);
    }
  }
  return { linesExpected: expected.lines.length, linesMatched, amountsMatched };
}

/**
 * The claim-check agent. Each step reports to the page as it runs.
 * The model reads documents and writes the summary; code verifies quotes,
 * matches lists, computes money and checks every figure the model writes.
 */
export async function runAnalysis(input: AnalysisInput, emit: Emit, signal?: AbortSignal): Promise<void> {
  const ai = aiConfigured();
  let bill: Bill;
  let policy: PolicyTerms;
  let policyText: string | null;
  let policyLabel: string;
  let aiUsed = false;
  let extractionCheck: AnalysisResult["extractionCheck"];

  if (input.mode === "sample") {
    const sample = getSample(input.sampleId);
    if (!sample) {
      emit({ type: "error", message: "Unknown sample." });
      return;
    }
    policyText = sample.policyText;
    policyLabel = sample.policyLabel;
    if (input.live && ai) {
      aiUsed = true;
      emit({ type: "step", id: "bill", status: "running", title: "Reading the hospital bill" });
      try {
        bill = (await extractBill({ kind: "text", text: sample.billText }, signal)).bill;
      } catch (err) {
        emit({ type: "step", id: "bill", status: "error", title: "Reading the hospital bill", detail: describeApiError(err) });
        emit({ type: "error", message: describeApiError(err) });
        return;
      }
      extractionCheck = compareExtraction(sample.bill, bill);
      emit({
        type: "step",
        id: "bill",
        status: "done",
        title: "Read the hospital bill",
        detail: `${bill.lines.length} lines. ${extractionCheck.amountsMatched} of ${extractionCheck.linesExpected} amounts match the hand-labelled sample.`,
      });
      emit({ type: "step", id: "policy", status: "running", title: "Reading the policy wording" });
      try {
        const ex = await extractPolicy({ kind: "text", text: sample.policyText }, signal);
        policy = { ...ex.terms, sumInsured: ex.terms.sumInsured ?? sample.policy.sumInsured };
      } catch (err) {
        emit({ type: "step", id: "policy", status: "error", title: "Reading the policy wording", detail: describeApiError(err) });
        emit({ type: "error", message: describeApiError(err) });
        return;
      }
      emit({ type: "step", id: "policy", status: "done", title: "Read the policy wording", detail: summarizeTerms(policy) });
    } else {
      bill = sample.bill;
      policy = sample.policy;
      const why = input.live ? "The AI service is not configured on this server." : "Instant mode: hand-labelled sample data.";
      emit({ type: "step", id: "bill", status: "skipped", title: "Bill lines loaded", detail: `${bill.lines.length} lines. ${why}` });
      emit({ type: "step", id: "policy", status: "skipped", title: "Policy terms loaded", detail: summarizeTerms(policy) });
    }
  } else {
    if (!ai) {
      emit({ type: "error", message: "Uploads need the AI service, which is not configured on this server. Try a sample case." });
      return;
    }
    aiUsed = true;
    policyText = input.policyText;
    policyLabel = "Uploaded policy wording";
    emit({ type: "step", id: "bill", status: "running", title: "Reading the hospital bill" });
    emit({ type: "step", id: "policy", status: "running", title: "Reading the policy wording" });
    const [b, p] = await Promise.allSettled([extractBill(input.bill, signal), extractPolicy(input.policy, signal)]);
    if (b.status === "rejected") {
      emit({ type: "step", id: "bill", status: "error", title: "Reading the hospital bill", detail: describeApiError(b.reason) });
      emit({ type: "error", message: describeApiError(b.reason) });
      return;
    }
    bill = b.value.bill;
    emit({
      type: "step",
      id: "bill",
      status: b.value.isItemised ? "done" : "warn",
      title: "Read the hospital bill",
      detail: b.value.isItemised
        ? `${bill.lines.length} lines, total ${formatINR(bill.lines.reduce((t, l) => t + toPaise(l.amount), 0))}.`
        : "This bill is not itemised. Ask the hospital for the itemised final bill: item checks need it.",
    });
    if (bill.lines.length === 0) {
      emit({ type: "error", message: "No bill lines were found in the file." });
      return;
    }
    if (p.status === "rejected") {
      emit({ type: "step", id: "policy", status: "error", title: "Reading the policy wording", detail: describeApiError(p.reason) });
      emit({ type: "error", message: describeApiError(p.reason) });
      return;
    }
    const si = input.sumInsured ?? p.value.terms.sumInsured;
    if (!si) {
      emit({ type: "step", id: "policy", status: "error", title: "Reading the policy wording", detail: "The sum insured is not in the document." });
      emit({ type: "error", message: "Enter the sum insured still available, then run again." });
      return;
    }
    policy = { ...p.value.terms, sumInsured: si };
    emit({ type: "step", id: "policy", status: "done", title: "Read the policy wording", detail: summarizeTerms(policy) });
  }

  // Validate both objects at the boundary between the model and the engine.
  const billOk = BillSchema.safeParse(bill);
  const policyOk = PolicyTermsSchema.safeParse(policy);
  if (!billOk.success || !policyOk.success) {
    emit({ type: "error", message: "The extracted data failed validation, so no figures were computed." });
    return;
  }
  bill = billOk.data;
  policy = policyOk.data;

  // Quotes.
  emit({ type: "step", id: "quotes", status: "running", title: "Checking every quoted clause against the policy text" });
  const clauseChecks: ClauseCheck[] = collectClauses(policy).map(({ term, clause }) => ({
    term,
    ref: clause.ref,
    quote: clause.quote,
    verified: verifyQuote(policyText, clause.quote).ok,
  }));
  const verified = clauseChecks.filter((c) => c.verified).length;
  emit({
    type: "step",
    id: "quotes",
    status: !policyText ? "warn" : verified === clauseChecks.length ? "done" : "warn",
    title: "Checked every quoted clause against the policy text",
    detail: !policyText
      ? "No text layer in the policy file, so quotes could not be checked. Check them by hand."
      : `${verified} of ${clauseChecks.length} quotes found word for word in the wording.`,
  });

  // Money.
  let settlement: Settlement;
  try {
    settlement = computeSettlement(bill, policy);
  } catch {
    emit({ type: "error", message: "The settlement check failed its own consistency test, so no figures are shown." });
    return;
  }
  const listed = settlement.lines.filter((l) => l.listItem).length;
  emit({
    type: "step",
    id: "lists",
    status: policy.usesStandardLists ? "done" : "warn",
    title: "Matched each line to the policy's Annexure I lists",
    detail: policy.usesStandardLists
      ? `${listed} of ${bill.lines.length} lines are in a list. ${formatINR(settlement.removablePaise)} can be removed by the hospital.`
      : "The wording has no standard lists. Item checks were skipped.",
  });
  emit({
    type: "step",
    id: "money",
    status: "done",
    title: "Computed the settlement with the policy rules",
    detail: `Insurer likely pays ${formatINR(settlement.payablePaise)} of ${formatINR(settlement.billTotalPaise)}. ${settlement.findings.length} deductions, each with a clause.`,
  });

  const whatIf = roomWhatIf(bill, policy, settlement);
  emit({
    type: "step",
    id: "whatif",
    status: whatIf ? "done" : "skipped",
    title: "Tested the room choice",
    detail: whatIf
      ? `A room inside the limit would have cut what you pay by ${formatINR(whatIf.costOfRoomPaise)}.`
      : "The room was inside the policy limit.",
  });

  // Summary.
  let summary: SummaryResult;
  if (aiUsed) {
    emit({ type: "step", id: "summary", status: "running", title: "Writing the plain-language summary" });
    try {
      summary = await writeSummary(settlement, signal);
    } catch (err) {
      const text = ruleSummary(settlement);
      summary = { text, source: "rules", check: checkSummaryFigures(text, settlement), note: describeApiError(err) };
    }
  } else {
    const text = ruleSummary(settlement);
    summary = { text, source: "rules", check: checkSummaryFigures(text, settlement) };
  }
  emit({
    type: "step",
    id: "summary",
    status: summary.note ? "warn" : "done",
    title: summary.source === "model" ? "Wrote the summary and checked every rupee in it" : "Wrote the summary from the rules",
    detail: summary.note ?? `${summary.check.checked} rupee figures checked against the engine. ${summary.check.unknown.length} unknown.`,
  });

  emit({
    type: "result",
    result: {
      mode: input.mode,
      aiUsed,
      sampleId: input.mode === "sample" ? input.sampleId : undefined,
      policyLabel,
      bill,
      policy,
      settlement,
      clauseChecks,
      summary,
      hospitalLetter: hospitalLetter(settlement, { hospital: bill.hospital, policyName: policy.name, policyUin: policy.uin }),
      roomWhatIf: whatIf,
      extractionCheck,
    },
  });
}

function summarizeTerms(p: PolicyTerms): string {
  const parts = [`Sum insured ${formatINR(toPaise(p.sumInsured))}`];
  if (p.roomRent.type === "percent_of_si") parts.push(`room ${p.roomRent.percent}% of SI per day`);
  if (p.roomRent.type === "fixed") parts.push(`room ${formatINR(toPaise(p.roomRent.perDay))} per day`);
  if (p.proportionate.applies) parts.push("proportionate deduction");
  if (p.copayPercent) parts.push(`${p.copayPercent}% co-pay`);
  if (p.subLimits.length) parts.push(`${p.subLimits.length} sub-limit(s)`);
  if (p.usesStandardLists) parts.push("standard item lists");
  return parts.join(", ") + ".";
}
