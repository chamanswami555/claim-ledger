import { z } from "zod";
import { runAnalysis, type AgentEvent, type AnalysisInput, type PausedCheck } from "@/lib/pipeline/analyze";
import { applyAnswers } from "@/lib/pipeline/questions";
import { openState } from "@/lib/server/resume";
import { InputError, MAX_FILE_BYTES, readDocField } from "@/lib/server/files";
import { aiConfigured } from "@/lib/ai/client";
import { allow, clientKey } from "@/lib/server/rateLimit";

export const maxDuration = 120;

/**
 * One deadline for the whole request, passed to every model call. On Vercel it ends the run
 * before the platform cuts the function at maxDuration, so the page gets a clear message.
 */
const DEADLINE_MS = process.env.VERCEL ? 110_000 : 300_000;

const WINDOW = 10 * 60_000;
/** Runs that call the paid model share one bucket per client, and one cap per server instance. */
function paidRunAllowed(ip: string): boolean {
  return allow(`paid:${ip}`, 6, WINDOW) && allow("paid:instance", 120, 60 * 60_000);
}

const SampleBody = z.object({ sampleId: z.enum(["knee", "dengue", "cataract", "typhoid"]), live: z.boolean().default(false) });
/** An answer to the agent's question: the signed state it sent, and one number per question. */
const ResumeBody = z.object({
  resume: z.string().min(10).max(1_500_000),
  answers: z.record(z.string().max(60), z.number()).refine((a) => Object.keys(a).length <= 10, "too many answers"),
});

function json(status: number, message: string) {
  return Response.json({ error: message }, { status });
}

export async function POST(request: Request): Promise<Response> {
  const length = Number(request.headers.get("content-length") ?? "0");
  if (length > 2 * MAX_FILE_BYTES + 100_000) return json(413, "The upload is too large. Keep each file under 4 MB.");

  const ip = clientKey(request.headers);
  const contentType = request.headers.get("content-type") ?? "";
  let input: AnalysisInput;

  try {
    if (contentType.startsWith("application/json")) {
      if (!request.headers.get("content-length")) return json(411, "The request must state its size.");
      const body: unknown = await request.json();
      const resume = ResumeBody.safeParse(body);
      if (resume.success) {
        const opened = openState<PausedCheck>(resume.data.resume);
        if (!opened.ok) return json(400, opened.reason === "expired" ? "The question expired after 30 minutes. Run the check again." : "The answer could not be matched to a check. Run the check again.");
        const paused = opened.state;
        const limitOk = paused.aiUsed ? paidRunAllowed(ip) : allow(`sample:${ip}`, 60, WINDOW);
        if (!limitOk) return json(429, "Too many runs from this network. Wait a few minutes.");
        const applied = applyAnswers(paused.bill, paused.policy, paused.questions, resume.data.answers);
        if (!applied.ok) return json(400, applied.message);
        input = { mode: "resume", paused: { ...paused, bill: applied.bill, policy: applied.policy }, notes: applied.notes };
      } else {
        const parsed = SampleBody.safeParse(body);
        if (!parsed.success) return json(400, "Unknown sample request.");
        const live = parsed.data.live && aiConfigured();
        const limitOk = live ? paidRunAllowed(ip) : allow(`sample:${ip}`, 60, WINDOW);
        if (!limitOk) return json(429, "Too many runs from this network. Wait a few minutes.");
        input = { mode: "sample", sampleId: parsed.data.sampleId, live: parsed.data.live };
      }
    } else if (contentType.startsWith("multipart/form-data")) {
      if (!aiConfigured()) return json(503, "Reading your own documents needs the AI service, which is not set up on this server. Try a sample bill.");
      if (!request.headers.get("content-length")) return json(411, "The upload must state its size.");
      if (!paidRunAllowed(ip)) return json(429, "Too many runs from this network. Wait a few minutes.");
      const form = await request.formData();
      const bill = await readDocField(form.get("billFile"), form.get("billText"), "bill");
      const policy = await readDocField(form.get("policyFile"), form.get("policyText"), "policy");
      const siRaw = form.get("sumInsured");
      const si = typeof siRaw === "string" && siRaw.trim() ? Number(siRaw.replace(/[, ]/g, "")) : null;
      if (si !== null && (!Number.isFinite(si) || si <= 0 || si > 100_000_000)) return json(400, "Enter the sum insured as a number in rupees.");
      input = { mode: "upload", bill: bill.doc, policy: policy.doc, policyText: policy.text, sumInsured: si };
    } else {
      return json(415, "Send JSON or a form.");
    }
  } catch (err) {
    if (err instanceof InputError) return json(400, err.message);
    return json(400, "The request could not be read.");
  }

  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const emit = (e: AgentEvent) => controller.enqueue(encoder.encode(JSON.stringify(e) + "\n"));
      try {
        await runAnalysis(input, emit, AbortSignal.any([request.signal, AbortSignal.timeout(DEADLINE_MS)]));
      } catch {
        // No document content goes to the log.
        console.error("analyze: unexpected failure");
        emit({ type: "error", message: "Something went wrong on the server. No figures were shown." });
      } finally {
        controller.close();
      }
    },
  });

  return new Response(stream, {
    headers: { "content-type": "application/x-ndjson; charset=utf-8", "cache-control": "no-store", "x-content-type-options": "nosniff" },
  });
}
