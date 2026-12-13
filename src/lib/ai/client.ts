import Anthropic from "@anthropic-ai/sdk";

export const MODEL = "claude-opus-5-5";

/** Server-side fallback when the model declines a request (beta). */
export const FALLBACK_BETA = "server-side-fallback-2026-07-01";

let client: Anthropic | null = null;

/** True when the server has a credential for the Claude API. */
export function aiConfigured(): boolean {
  return Boolean(process.env.ANTHROPIC_API_KEY);
}

export function getClient(): Anthropic {
  if (!aiConfigured()) throw new Error("ANTHROPIC_API_KEY is not set");
  // One retry per call. The route also sets one deadline for the whole request (see route.ts).
  client ??= new Anthropic({ timeout: 120_000, maxRetries: 1 });
  return client;
}

export class AiStepError extends Error {
  constructor(
    message: string,
    readonly kind: "refusal" | "max_tokens" | "parse" | "api",
  ) {
    super(message);
  }
}

/** Map SDK errors to a short message a person can act on. Never include document content. */
export function describeApiError(err: unknown, signal?: AbortSignal): string {
  if (signal?.aborted && signal.reason instanceof DOMException && signal.reason.name === "TimeoutError") {
    return "The check took longer than the time limit. Try again, or use a shorter document.";
  }
  if (err instanceof AiStepError) return err.message;
  if (err instanceof Anthropic.AuthenticationError) return "The AI service rejected the server key.";
  if (err instanceof Anthropic.RateLimitError) return "The AI service is busy. Try again in a minute.";
  if (err instanceof Anthropic.BadRequestError) return "The AI service could not read this file.";
  if (err instanceof Anthropic.APIConnectionError) return "The server could not reach the AI service.";
  if (err instanceof Anthropic.APIError) return `The AI service returned an error (${err.status}).`;
  return "The AI step failed.";
}
