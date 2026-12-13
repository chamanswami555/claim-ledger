import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { z } from "zod";
import { aiConfigured } from "../ai/client";
import { formatINR } from "../engine/money";
import { runAnalysis, type AgentEvent, type AnalysisInput, type AnalysisResult, type PausedCheck } from "../pipeline/analyze";
import { applyAnswers } from "../pipeline/questions";
import { openState } from "../server/resume";
import { freeRunAllowed, paidRunAllowed } from "../server/rateLimit";

/**
 * The claim check as MCP tools, so another agent can call it. The tools run the same pipeline as
 * the web page: the model reads, code checks quotes and computes, and the agent asks for facts
 * it cannot read instead of guessing.
 */

const MAX_TEXT = 200_000;

export interface McpContext {
  ip: string;
  signal?: AbortSignal;
}

type Run = { events: AgentEvent[] };

async function run(input: AnalysisInput, signal?: AbortSignal): Promise<Run> {
  const events: AgentEvent[] = [];
  await runAnalysis(input, (e) => events.push(e), signal);
  return { events };
}

function trace(events: AgentEvent[]): string[] {
  const last = new Map<string, string>();
  for (const e of events) if (e.type === "step" && e.status !== "running") last.set(e.id, `${e.title}${e.detail ? `: ${e.detail}` : ""}`);
  return [...last.values()];
}

function done(r: AnalysisResult, steps: string[]) {
  const s = r.settlement;
  const verified = new Map(r.clauseChecks.map((c) => [c.ref, c.verified]));
  return {
    status: "done" as const,
    bill_total: formatINR(s.billTotalPaise),
    hospital_discount: formatINR(s.discountPaise),
    insurer_likely_pays: formatINR(s.payablePaise),
    family_pays: formatINR(s.youPayPaise),
    hospital_can_remove: formatINR(s.removablePaise),
    deductions: s.findings.map((f) => ({
      title: f.title,
      amount: formatINR(f.amountPaise),
      clause: f.citation.ref,
      quote_found_in_wording: verified.get(f.citation.ref) ?? null,
      who_can_act: f.remedy,
      working: f.working,
    })),
    unconfirmed_terms: r.unconfirmedTerms,
    prices_to_ask_about: r.priceCheck.flags.map((f) => ({
      line: f.description,
      charged_each: formatINR(f.perUnitPaise),
      highest_cghs_rate: formatINR(f.cghs.rupees * 100),
      cghs_code: f.cghs.code,
      times: f.times,
    })),
    prices_note: `Compared with CGHS rates (${r.priceCheck.source.ref}). Information only: it does not change the payout.`,
    answers_used: r.answers,
    summary: r.summary.text,
    hospital_letter: r.hospitalLetter,
    wording_conflicts: r.wordingConflicts.map((c) => ({
      head: c.headLabel,
      include_clause: c.includeClause,
      exclude_clause: c.excludeClause,
      figures_use: c.shownReading === "included" ? "the clause that includes it" : "the clause that leaves it out",
      insurer_pays_if_included: formatINR(c.payableIfIncludedPaise),
      insurer_pays_if_excluded: formatINR(c.payableIfExcludedPaise),
    })),
    insurer_letter: r.insurerLetter,
    warnings: s.warnings,
    trace: steps,
    note: "A prediction from the policy wording, not legal advice. The insurer decides.",
  };
}

function toToolResult(r: Run): CallToolResult {
  const steps = trace(r.events);
  for (const e of r.events) {
    if (e.type === "question") {
      const out = {
        status: "needs_answers" as const,
        questions: e.questions.map((q) => ({ id: q.id, question: q.label, why: q.why })),
        resume_token: e.token,
        next: "Ask the family, then call continue_claim_check with resume_token and one number for each question id. The token expires after 30 minutes.",
        trace: steps,
      };
      return { content: [{ type: "text", text: JSON.stringify(out, null, 2) }], structuredContent: out };
    }
    if (e.type === "result") {
      const out = done(e.result, steps);
      return { content: [{ type: "text", text: JSON.stringify(out, null, 2) }], structuredContent: out };
    }
    if (e.type === "error") return failure(e.message);
  }
  return failure("The check ended without a result.");
}

function failure(message: string): CallToolResult {
  return { isError: true, content: [{ type: "text", text: message }] };
}

const LIMIT_MESSAGE = "Too many runs from this network. Wait a few minutes.";

export function buildMcpServer(ctx: McpContext): McpServer {
  const server = new McpServer({ name: "claim-ledger", version: "1.0.0" });

  server.registerTool(
    "check_sample_claim",
    {
      title: "Check a sample hospital bill",
      description:
        "Check one of seven sample Indian hospital bills against its health policy wording. Free and instant: uses hand-labelled data, no AI reading. Returns what the insurer will likely pay, each deduction with its policy clause, and letters to the hospital and to the insurer. The typhoid sample has no room day count, so it returns needs_answers first. The pneumonia sample has two clauses that disagree, so it returns both payouts. The chemo sample is a real bill with names removed; the specimen sample is a published sample bill with a hospital discount.",
      inputSchema: { sample_id: z.enum(["knee", "dengue", "cataract", "typhoid", "pneumonia", "specimen", "chemo"]).describe("Which sample bill to check.") },
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    async ({ sample_id }) => {
      if (!freeRunAllowed(ctx.ip)) return failure(LIMIT_MESSAGE);
      return toToolResult(await run({ mode: "sample", sampleId: sample_id, live: false }, ctx.signal));
    },
  );

  server.registerTool(
    "check_claim",
    {
      title: "Check a hospital bill against a health policy",
      description:
        "Check an itemised Indian hospital bill against the full health policy wording, before discharge. Claude reads both texts; code checks every quoted clause word for word and computes the settlement in whole paise (room rent limit, proportionate deduction, ICU limit, sub-limits, co-pay, deductible, the IRDAI standard item lists). If a fact that changes the money is missing (room days, sum insured), it returns needs_answers with a resume_token instead of guessing. Takes about a minute.",
      inputSchema: {
        bill_text: z.string().min(20).max(MAX_TEXT).describe("The itemised hospital bill as text, one line per charge with its amount."),
        policy_text: z.string().min(200).max(MAX_TEXT).describe("The full policy wording text, not only the schedule."),
        sum_insured: z.number().positive().max(100_000_000).optional().describe("Sum insured still available, in rupees, if the wording does not state it."),
      },
      annotations: { readOnlyHint: true, openWorldHint: true },
    },
    async ({ bill_text, policy_text, sum_insured }) => {
      if (!aiConfigured()) return failure("Reading documents needs the AI service, which is not set up on this server. Try check_sample_claim.");
      if (!paidRunAllowed(ctx.ip)) return failure(LIMIT_MESSAGE);
      return toToolResult(
        await run(
          { mode: "upload", bill: { kind: "text", text: bill_text }, policy: { kind: "text", text: policy_text }, policyText: policy_text, sumInsured: sum_insured ?? null },
          ctx.signal,
        ),
      );
    },
  );

  server.registerTool(
    "continue_claim_check",
    {
      title: "Answer the claim check's question and continue",
      description:
        "Continue a claim check that returned needs_answers. Give the resume_token it returned and one number for each question id, for example {\"days:b1\": 4}. The documents are not read again.",
      inputSchema: {
        resume_token: z.string().min(10).max(1_500_000),
        answers: z.record(z.string().max(60), z.number()).describe("One number for each question id."),
      },
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    async ({ resume_token, answers }) => {
      const opened = openState<PausedCheck>(resume_token);
      if (!opened.ok) return failure(opened.reason === "expired" ? "The token expired after 30 minutes. Run the check again." : "The token was not issued by this server, or it was changed.");
      const paused = opened.state;
      if (!(paused.aiUsed ? paidRunAllowed(ctx.ip) : freeRunAllowed(ctx.ip))) return failure(LIMIT_MESSAGE);
      const applied = applyAnswers(paused.bill, paused.policy, paused.questions, answers);
      if (!applied.ok) return failure(applied.message);
      return toToolResult(await run({ mode: "resume", paused: { ...paused, bill: applied.bill, policy: applied.policy }, notes: applied.notes }, ctx.signal));
    },
  );

  return server;
}
