import { MODEL, aiConfigured, describeApiError } from "../ai/client";
import { extractBill, extractPolicy, type DocInput } from "../ai/extract";
import { ruleSummary, writeSummary, type SummaryResult } from "../ai/summary";
import { hospitalLetter, insurerLetter } from "../engine/letters";
import { wordingConflicts, type WordingConflict } from "./conflicts";
import { formatINR, toPaise } from "../engine/money";
import { computeSettlement, type SettleOptions } from "../engine/settle";
import { BillSchema, PolicyTermsSchema, type Bill, type Citation, type PolicyTerms, type Settlement } from "../engine/types";
import { getSample } from "../samples/cases";
import { checkSummaryFigures } from "../verify/summary";
import { verifyQuote } from "../verify/quotes";
import { applyHeadRules, type HeadChange } from "../rules/heads";
import { CGHS_SOURCE, PRICE_FACTOR, cghsPriceCheck, type PriceFlag } from "../rules/cghsRates";
import { sealState } from "../server/resume";
import { missingFacts, type DraftPolicy, type Question } from "./questions";

/** The bill lines against the total printed on the bill: set when they differ by a rupee or more. */
export function totalMismatchOf(bill: Bill): { linesPaise: number; printedPaise: number } | undefined {
  if (!bill.printedTotal) return undefined;
  const linesPaise = bill.lines.reduce((t, l) => t + toPaise(l.amount), 0);
  const printedPaise = toPaise(bill.printedTotal);
  return Math.abs(linesPaise - printedPaise) >= 100 ? { linesPaise, printedPaise } : undefined;
}

export type StepId = "bill" | "policy" | "ask" | "quotes" | "lists" | "prices" | "money" | "wording" | "whatif" | "summary";
export type StepStatus = "running" | "done" | "skipped" | "warn" | "error";

export type AgentEvent =
  | { type: "step"; id: StepId; status: StepStatus; title: string; detail?: string }
  | { type: "result"; result: AnalysisResult }
  /** The agent stopped to ask for facts the documents do not give. The token carries the signed state. */
  | { type: "question"; questions: Question[]; token: string }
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
  /** A letter to the insurer's grievance officer; null when nothing is cut. */
  insurerLetter: string | null;
  /** Heads on which two clauses of the wording disagree, with the payout under each reading. */
  wordingConflicts: WordingConflict[];
  /** What the family would pay with a room inside the limit; null when the room was within it. */
  roomWhatIf: { youPayPaise: number; payablePaise: number; costOfRoomPaise: number } | null;
  /** Policy terms that drive a cut in this result but whose quote was not found in the wording. */
  unconfirmedTerms: string[];
  /** Set when the bill lines do not add up to the total printed on the bill. */
  totalMismatch?: { linesPaise: number; printedPaise: number };
  /** Bill lines whose head the fixed rules changed from the model's reading. */
  headChanges: HeadChange[];
  /** Models that answered, when the AI read the documents. */
  models: string[];
  /** Facts the family gave when the agent asked, one line each. */
  answers: string[];
  /** Tests and visits priced above twice the CGHS rate. Information only: it does not change the payout. */
  priceCheck: { compared: number; flags: PriceFlag[]; source: typeof CGHS_SOURCE; factor: number };
  /** Extraction compared with the hand-labelled sample data, when a sample ran live. */
  extractionCheck?: { linesExpected: number; linesMatched: number; amountsMatched: number };
}

/** Shown when the person has no wording and the check uses the public filed wording instead. */
export const PUBLIC_WORDING_LABEL = "Public filed wording UIN NIAHLIP21275V022021, used because no wording was added. Your own policy can differ.";
const PUBLIC_WORDING_NOTE = "No wording was added, so this check uses a public filed wording (New India family floater). Your own policy can differ. ";

export type AnalysisInput =
  | { mode: "sample"; sampleId: string; live: boolean }
  | { mode: "upload"; bill: DocInput; policy: DocInput; policyText: string | null; sumInsured: number | null; publicWording?: boolean }
  | { mode: "resume"; paused: PausedCheck; notes: string[] };

/** Everything the agent read, kept so it can continue after an answer without reading again. */
export interface PausedCheck {
  mode: "sample" | "upload";
  sampleId?: string;
  aiUsed: boolean;
  bill: Bill;
  policy: DraftPolicy;
  policyText: string | null;
  policyLabel: string;
  headChanges: HeadChange[];
  models: string[];
  extractionCheck?: AnalysisResult["extractionCheck"];
  questions: Question[];
}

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

export function roomWhatIf(bill: Bill, policy: PolicyTerms, s: Settlement, opts: SettleOptions = {}): AnalysisResult["roomWhatIf"] {
  // Any room line above the daily limit counts, even when the average day is inside it.
  if (!s.room || !s.findings.some((f) => f.code === "ROOM_RENT_ABOVE_LIMIT")) return null;
  const capRupees = s.room.eligiblePerDayPaise / 100;
  const adjusted: Bill = {
    ...bill,
    lines: bill.lines.map((l) =>
      l.category === "room" && l.amount / (l.days ?? 1) > capRupees ? { ...l, amount: capRupees * (l.days ?? 1) } : l,
    ),
  };
  const alt = computeSettlement(adjusted, policy, opts);
  return { youPayPaise: alt.youPayPaise, payablePaise: alt.payablePaise, costOfRoomPaise: s.youPayPaise - alt.youPayPaise };
}

/** Clause terms whose cut appears in the settlement, so an unconfirmed quote for them changes the figures. */
export function unconfirmedDrivingTerms(checks: ClauseCheck[], s: Settlement): string[] {
  const codes = new Set(s.findings.map((f) => f.code));
  const drives = (term: string): boolean => {
    if (term === "Room rent limit") return codes.has("ROOM_RENT_ABOVE_LIMIT");
    if (term === "ICU limit") return codes.has("ICU_ABOVE_LIMIT");
    if (term === "Proportionate deduction") return codes.has("PROPORTIONATE_DEDUCTION");
    if (term === "Co-payment") return codes.has("COPAY");
    if (term === "Deductible") return codes.has("DEDUCTIBLE");
    if (term === "Ambulance cover") return codes.has("AMBULANCE_LIMIT");
    if (term === "Standard item lists") return [...codes].some((c) => c.startsWith("LIST_"));
    if (term.startsWith("Sub-limit")) return codes.has("SUB_LIMIT");
    return false;
  };
  return checks.filter((c) => !c.verified && drives(c.term)).map((c) => c.term);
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
  if (input.mode === "resume") {
    const q = input.paused.questions;
    emit({
      type: "step",
      id: "ask",
      status: "done",
      title: `Asked you ${q.length === 1 ? "one question" : `${q.length} questions`}, then continued`,
      detail: `${input.notes.join(" ")} The documents were not read again.`,
    });
    return computeAndReport(input.paused, input.notes, emit, signal);
  }
  let bill: Bill;
  let policy: DraftPolicy;
  let policyText: string | null;
  let policyLabel: string;
  let aiUsed = false;
  let headChanges: HeadChange[] = [];
  const models = new Set<string>();
  const modelNote = (m: string) => (m === MODEL ? `Read by ${m}.` : `Answered by the fallback model ${m}, not ${MODEL}.`);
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
      let billModel = MODEL;
      try {
        const read = await extractBill({ kind: "text", text: sample.billText }, signal);
        models.add(read.model);
        ({ bill, changes: headChanges } = applyHeadRules(read.bill));
        billModel = read.model;
      } catch (err) {
        emit({ type: "step", id: "bill", status: "error", title: "Reading the hospital bill", detail: describeApiError(err, signal) });
        emit({ type: "error", message: describeApiError(err, signal) });
        return;
      }
      extractionCheck = compareExtraction(sample.bill, bill);
      emit({
        type: "step",
        id: "bill",
        status: billModel === MODEL ? "done" : "warn",
        title: "Read the hospital bill",
        detail: `${bill.lines.length} lines. ${extractionCheck.amountsMatched} of ${extractionCheck.linesExpected} amounts match the hand-labelled sample.${headNote(headChanges)} ${modelNote(billModel)}`,
      });
      emit({ type: "step", id: "policy", status: "running", title: "Reading the policy wording" });
      let policyModel = MODEL;
      try {
        const ex = await extractPolicy({ kind: "text", text: sample.policyText }, signal);
        models.add(ex.model);
        policy = { ...ex.terms, sumInsured: ex.terms.sumInsured ?? sample.policy.sumInsured };
        policyModel = ex.model;
      } catch (err) {
        emit({ type: "step", id: "policy", status: "error", title: "Reading the policy wording", detail: describeApiError(err, signal) });
        emit({ type: "error", message: describeApiError(err, signal) });
        return;
      }
      emit({
        type: "step",
        id: "policy",
        status: policyModel === MODEL ? "done" : "warn",
        title: "Read the policy wording",
        detail: `${summarizeTerms(policy)} ${modelNote(policyModel)}`,
      });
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
    policyLabel = input.publicWording ? PUBLIC_WORDING_LABEL : "Uploaded policy wording";
    emit({ type: "step", id: "bill", status: "running", title: "Reading the hospital bill" });
    emit({ type: "step", id: "policy", status: "running", title: "Reading the policy wording" });
    const [b, p] = await Promise.allSettled([extractBill(input.bill, signal), extractPolicy(input.policy, signal)]);
    if (b.status === "rejected") {
      emit({ type: "step", id: "bill", status: "error", title: "Reading the hospital bill", detail: describeApiError(b.reason, signal) });
      emit({ type: "error", message: describeApiError(b.reason, signal) });
      return;
    }
    models.add(b.value.model);
    ({ bill, changes: headChanges } = applyHeadRules(b.value.bill));
    // The lines must add up to the total printed on the bill. If they do not, a line was misread or missed.
    const linesPaise = bill.lines.reduce((t, l) => t + toPaise(l.amount), 0);
    const printedPaise = bill.printedTotal ? toPaise(bill.printedTotal) : null;
    const totalMismatch = totalMismatchOf(bill);
    const totalNote =
      printedPaise === null ? "" : totalMismatch ? ` The bill prints ${formatINR(printedPaise)}: the lines do not add up to it.` : " Equal to the total printed on the bill.";
    const discountNote = bill.discount ? ` Hospital discount ${formatINR(toPaise(bill.discount))}.` : "";
    emit({
      type: "step",
      id: "bill",
      status: b.value.isItemised && b.value.model === MODEL && !totalMismatch ? "done" : "warn",
      title: "Read the hospital bill",
      detail: `${
        b.value.isItemised
          ? `${bill.lines.length} lines, total ${formatINR(linesPaise)}.${totalNote}${discountNote}`
          : "This bill is not itemised. Ask the hospital for the itemised final bill: item checks need it."
      }${headNote(headChanges)} ${modelNote(b.value.model)}`,
    });
    if (bill.lines.length === 0) {
      emit({ type: "error", message: "No bill lines were found in the file." });
      return;
    }
    if (p.status === "rejected") {
      emit({ type: "step", id: "policy", status: "error", title: "Reading the policy wording", detail: describeApiError(p.reason, signal) });
      emit({ type: "error", message: describeApiError(p.reason, signal) });
      return;
    }
    policy = { ...p.value.terms, sumInsured: input.sumInsured ?? p.value.terms.sumInsured ?? null };
    models.add(p.value.model);
    emit({
      type: "step",
      id: "policy",
      status: p.value.model === MODEL && !input.publicWording ? "done" : "warn",
      title: "Read the policy wording",
      detail: `${input.publicWording ? PUBLIC_WORDING_NOTE : ""}${summarizeTerms(policy)} ${modelNote(p.value.model)}`,
    });
  }

  const paused: PausedCheck = {
    mode: input.mode,
    sampleId: input.mode === "sample" ? input.sampleId : undefined,
    aiUsed,
    bill,
    policy,
    policyText,
    policyLabel,
    headChanges,
    models: [...models],
    extractionCheck,
    questions: missingFacts(bill, policy),
  };
  if (paused.questions.length) {
    // Ask, do not guess: a wrong day count or sum insured changes the money.
    emit({
      type: "step",
      id: "ask",
      status: "warn",
      title: "Stopped to ask you",
      detail: paused.questions.map((q) => q.why).filter((w, i, a) => a.indexOf(w) === i).join(" "),
    });
    emit({ type: "question", questions: paused.questions, token: sealState(paused) });
    return;
  }
  return computeAndReport(paused, [], emit, signal);
}

/** The code half of the agent: validate, check quotes, compute, test the room, write the summary. */
async function computeAndReport(ctx: PausedCheck, answers: string[], emit: Emit, signal?: AbortSignal): Promise<void> {
  const { aiUsed, policyText, policyLabel, headChanges, extractionCheck } = ctx;
  const models = new Set(ctx.models);
  // Validate both objects at the boundary between the model and the engine.
  const billOk = BillSchema.safeParse(ctx.bill);
  const policyOk = PolicyTermsSchema.safeParse(ctx.policy);
  if (!billOk.success || !policyOk.success) {
    emit({ type: "error", message: "The extracted data failed validation, so no figures were computed." });
    return;
  }
  const bill: Bill = billOk.data;
  const policy: PolicyTerms = policyOk.data;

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

  // Money. For an uploaded wording, a list item is cut only when its printed name is in that wording.
  const uploadText = ctx.mode === "upload" ? policyText : null;
  const settleOpts: SettleOptions = uploadText ? { listItemInWording: (name) => verifyQuote(uploadText, name).ok } : {};
  let settlement: Settlement;
  try {
    settlement = computeSettlement(bill, policy, settleOpts);
  } catch {
    emit({ type: "error", message: "The settlement check failed its own consistency test, so no figures are shown." });
    return;
  }
  const listed = settlement.lines.filter((l) => l.listItem).length;
  const notInWording = settlement.warnings.filter((w) => w.includes("is not in your policy wording")).length;
  const unconfirmedTerms = unconfirmedDrivingTerms(clauseChecks, settlement);
  emit({
    type: "step",
    id: "lists",
    status: policy.usesStandardLists ? "done" : "warn",
    title: "Matched each line to the policy's Annexure I lists",
    detail: policy.usesStandardLists
      ? `${listed} of ${bill.lines.length} lines are in a list. ${formatINR(settlement.removablePaise)} can be removed by the hospital.${
          notInWording ? ` ${notInWording} line(s) look like list items that are not in your wording, so they were not cut.` : ""
        }`
      : "The wording has no standard lists. Item checks were skipped.",
  });
  const prices = cghsPriceCheck(bill);
  emit({
    type: "step",
    id: "prices",
    status: prices.flags.length ? "warn" : prices.compared ? "done" : "skipped",
    title: "Compared test and visit prices with CGHS rates",
    detail: prices.compared
      ? `${prices.compared} line(s) compared with the CGHS rate list of 13 October 2025. ${prices.flags.length} priced above ${PRICE_FACTOR} times the highest CGHS rate. This does not change the payout.`
      : "No line names a test or visit on the CGHS list used here.",
  });
  emit({
    type: "step",
    id: "money",
    status: unconfirmedTerms.length ? "warn" : "done",
    title: "Computed the settlement with the policy rules",
    detail: `Insurer likely pays ${formatINR(settlement.payablePaise)} of ${formatINR(settlement.billTotalPaise)}. ${settlement.findings.length} deductions, each with a clause.${
      unconfirmedTerms.length ? ` These figures depend on a clause not found in the wording: ${unconfirmedTerms.join(", ")}.` : ""
    }`,
  });

  const conflicts = wordingConflicts(bill, policy, policyText, settleOpts);
  emit({
    type: "step",
    id: "wording",
    status: !policy.proportionate.applies ? "skipped" : conflicts.length ? "warn" : "done",
    title: "Looked for clauses that disagree",
    detail: !policy.proportionate.applies
      ? "The wording has no proportionate deduction."
      : conflicts.length
        ? conflicts
            .map(
              (c) =>
                `${c.headLabel}: ${c.includeClause.ref} puts it at the room rate, ${c.excludeClause.ref} leaves it out. The other reading pays ${formatINR(c.differencePaise)} ${c.shownReading === "included" ? "more" : "less"}.`,
            )
            .join(" ")
        : "No two clauses disagree on what is paid at the room rate.",
  });

  const whatIf = roomWhatIf(bill, policy, settlement, settleOpts);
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
      if (summary.model) models.add(summary.model);
    } catch (err) {
      const text = ruleSummary(settlement);
      summary = { text, source: "rules", check: checkSummaryFigures(text, settlement), note: describeApiError(err, signal) };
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
    detail: summary.note ?? `${summary.check.checked} numbers checked against the engine. ${summary.check.unknown.length} unknown.`,
  });
  if (unconfirmedTerms.length) {
    // Added by code after the check: the family must know the figures rest on an unconfirmed clause.
    summary = {
      ...summary,
      text: `${summary.text} These figures depend on a policy clause that was not found word for word in the wording (${unconfirmedTerms.join(", ")}). Check it by hand before you rely on them.`,
    };
  }

  emit({
    type: "result",
    result: {
      mode: ctx.mode,
      aiUsed,
      sampleId: ctx.sampleId,
      policyLabel,
      bill,
      policy,
      settlement,
      clauseChecks,
      summary,
      hospitalLetter: hospitalLetter(settlement, { hospital: bill.hospital, policyName: policy.name, policyUin: policy.uin }),
      insurerLetter: insurerLetter(
        settlement,
        { hospital: bill.hospital, policyName: policy.name, policyUin: policy.uin },
        { conflicts: conflicts.filter((c) => c.shownReading === "included"), unconfirmedTerms },
      ),
      wordingConflicts: conflicts,
      roomWhatIf: whatIf,
      unconfirmedTerms,
      ...(totalMismatchOf(bill) ? { totalMismatch: totalMismatchOf(bill) } : {}),
      headChanges,
      models: [...models],
      answers,
      priceCheck: { ...prices, source: CGHS_SOURCE, factor: PRICE_FACTOR },
      extractionCheck,
    },
  });
}

function headNote(changes: HeadChange[]): string {
  if (!changes.length) return "";
  return ` ${changes.length} line head(s) set by the fixed rules, not the model: ${changes
    .slice(0, 3)
    .map((c) => `"${c.description.slice(0, 40)}" to ${c.to.replace(/_/g, " ")}`)
    .join("; ")}${changes.length > 3 ? "; and more" : ""}.`;
}

function summarizeTerms(p: DraftPolicy): string {
  const parts = [p.sumInsured ? `Sum insured ${formatINR(toPaise(p.sumInsured))}` : "Sum insured not stated"];
  if (p.roomRent.type === "percent_of_si") parts.push(`room ${p.roomRent.percent}% of SI per day`);
  if (p.roomRent.type === "fixed") parts.push(`room ${formatINR(toPaise(p.roomRent.perDay))} per day`);
  if (p.proportionate.applies) parts.push("proportionate deduction");
  if (p.copayPercent) parts.push(`${p.copayPercent}% co-pay`);
  if (p.subLimits.length) parts.push(`${p.subLimits.length} sub-limit(s)`);
  if (p.usesStandardLists) parts.push("standard item lists");
  return parts.join(", ") + ".";
}
