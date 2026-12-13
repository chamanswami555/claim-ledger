import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { z } from "zod";
import { formatINR } from "../engine/money";
import type { Settlement } from "../engine/types";
import { checkSummaryFigures, type SummaryCheck } from "../verify/summary";
import { AiStepError, FALLBACK_BETA, MODEL, getClient } from "./client";

/** A summary written by code from the engine result. Used when the model is off or its figures fail the check. */
export function ruleSummary(s: Settlement): string {
  const parts = [
    `The hospital bill is ${formatINR(s.billTotalPaise)}. The insurer is likely to pay ${formatINR(s.payablePaise)}, so you pay ${formatINR(s.youPayPaise)}.`,
  ];
  if (s.removablePaise > 0) {
    parts.push(
      `${formatINR(s.removablePaise)} of that is for items the policy treats as part of the room, procedure or treatment charge. Ask the hospital to remove them before you pay.`,
    );
  }
  const top = [...s.findings].sort((a, b) => b.amountPaise - a.amountPaise)[0];
  if (top) parts.push(`The largest deduction is "${top.title}": ${formatINR(top.amountPaise)}.`);
  return parts.join(" ");
}

const SummaryOut = z.object({ summary: z.string() });

const SYSTEM = `You explain a predicted health insurance claim settlement to a worried family member at an Indian hospital discharge desk.
Write 3 to 5 short sentences in plain English. Use the active voice. One idea per sentence.
Say what they will likely pay, the biggest reasons, and the one action that saves the most money.
Use only rupee figures that appear in the JSON, written exactly as they appear there. Do not compute new figures. Do not promise an outcome.`;

/** Compact view of the engine result for the model: no line text from the user beyond descriptions. */
function compact(s: Settlement) {
  return {
    billTotal: formatINR(s.billTotalPaise),
    insurerLikelyPays: formatINR(s.payablePaise),
    youPay: formatINR(s.youPayPaise),
    hospitalCanRemove: formatINR(s.removablePaise),
    youPayIfHospitalRemovesItems: formatINR(s.youPayPaise - s.removablePaise),
    deductions: s.findings.map((f) => ({ reason: f.title, amount: formatINR(f.amountPaise), action: f.remedy })),
  };
}

export interface SummaryResult {
  text: string;
  source: "model" | "rules";
  check: SummaryCheck;
  note?: string;
}

export async function writeSummary(s: Settlement): Promise<SummaryResult> {
  const stream = getClient().beta.messages.stream({
    model: MODEL,
    max_tokens: 4000,
    betas: [FALLBACK_BETA],
    fallbacks: "default",
    output_config: { effort: "low", format: betaZodOutputFormat(SummaryOut) },
    system: SYSTEM,
    messages: [{ role: "user", content: JSON.stringify(compact(s)) }],
  });
  const message = await stream.finalMessage();
  if (message.stop_reason === "refusal") throw new AiStepError("The AI service declined to write the summary.", "refusal");
  const text = message.parsed_output?.summary?.trim();
  if (!text) throw new AiStepError("The AI summary was empty.", "parse");
  const check = checkSummaryFigures(text, s);
  if (!check.ok) {
    const fallback = ruleSummary(s);
    return {
      text: fallback,
      source: "rules",
      check: checkSummaryFigures(fallback, s),
      note: `The AI summary used ${check.unknown.length} figure(s) that the engine did not produce, so it was replaced by the rule summary.`,
    };
  }
  return { text, source: "model", check };
}
