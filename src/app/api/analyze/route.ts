import { z } from "zod";
import { runAnalysis, type AgentEvent, type AnalysisInput } from "@/lib/pipeline/analyze";
import { InputError, MAX_FILE_BYTES, readDocField } from "@/lib/server/files";
import { allow, clientKey } from "@/lib/server/rateLimit";

export const maxDuration = 120;

const SampleBody = z.object({ sampleId: z.enum(["knee", "dengue", "cataract"]), live: z.boolean().default(false) });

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
      const parsed = SampleBody.safeParse(await request.json());
      if (!parsed.success) return json(400, "Unknown sample request.");
      const limitOk = parsed.data.live ? allow(`live:${ip}`, 6, 10 * 60_000) : allow(`sample:${ip}`, 60, 10 * 60_000);
      if (!limitOk) return json(429, "Too many runs from this network. Wait a few minutes.");
      input = { mode: "sample", sampleId: parsed.data.sampleId, live: parsed.data.live };
    } else if (contentType.startsWith("multipart/form-data")) {
      if (!allow(`upload:${ip}`, 6, 10 * 60_000)) return json(429, "Too many runs from this network. Wait a few minutes.");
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
        await runAnalysis(input, emit);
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
