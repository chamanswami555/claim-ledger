import { describe, expect, it } from "vitest";
import { getSample } from "../samples/cases";
import { openState, sealState } from "../server/resume";
import { applyHeadRules } from "../rules/heads";
import { runAnalysis, type AgentEvent, type PausedCheck } from "./analyze";
import { applyAnswers, missingFacts } from "./questions";

const typhoid = getSample("typhoid")!;
const knee = getSample("knee")!;

async function collect(input: Parameters<typeof runAnalysis>[0]): Promise<AgentEvent[]> {
  const events: AgentEvent[] = [];
  await runAnalysis(input, (e) => events.push(e));
  return events;
}

describe("missing facts", () => {
  it("asks for the days of a room line that has none, when the policy has a per-day room limit", () => {
    const q = missingFacts(typhoid.bill, typhoid.policy);
    expect(q.map((x) => x.id)).toEqual(["days:b1"]);
  });

  it("does not ask when the policy has no room limit, because the days do not change the money", () => {
    const noCap = { ...typhoid.policy, roomRent: { type: "none" as const } };
    expect(missingFacts(typhoid.bill, noCap)).toEqual([]);
  });

  it("asks for the sum insured when the wording does not state it", () => {
    expect(missingFacts(knee.bill, { ...knee.policy, sumInsured: null }).map((x) => x.id)).toEqual(["sumInsured"]);
  });

  it("asks nothing for a complete sample", () => {
    expect(missingFacts(knee.bill, knee.policy)).toEqual([]);
  });

  it("a head rule that makes a line a room line keeps a missing day count missing", () => {
    const bill = { lines: [{ id: "x1", description: "Room charges - general ward", category: "other" as const, amount: 9000 }] };
    const line = applyHeadRules(bill).bill.lines[0];
    expect(line.category).toBe("room");
    expect(line.days).toBeUndefined();
  });
});

describe("answers", () => {
  const questions = missingFacts(typhoid.bill, typhoid.policy);

  it("puts the day count into the bill line", () => {
    const a = applyAnswers(typhoid.bill, typhoid.policy, questions, { "days:b1": 4 });
    expect(a.ok && a.bill.lines.find((l) => l.id === "b1")?.days).toBe(4);
  });

  it("refuses an answer to a question that was not asked", () => {
    expect(applyAnswers(typhoid.bill, typhoid.policy, questions, { "days:b1": 4, "days:b2": 3 }).ok).toBe(false);
  });

  it("refuses days that are not a whole number from 1 to 365", () => {
    for (const bad of [0, 2.5, 400, Number.NaN]) expect(applyAnswers(typhoid.bill, typhoid.policy, questions, { "days:b1": bad }).ok).toBe(false);
  });

  it("refuses a missing answer", () => {
    expect(applyAnswers(typhoid.bill, typhoid.policy, questions, {}).ok).toBe(false);
  });
});

describe("signed state", () => {
  const env = { RESUME_SECRET: "test-secret-for-unit-tests" };

  it("opens what it sealed", () => {
    const t = sealState({ a: 1 }, 1_000, env);
    expect(openState(t, 2_000, env)).toEqual({ ok: true, state: { a: 1 } });
  });

  it("refuses a token whose state was changed", () => {
    const t = sealState({ payable: 100 }, 1_000, env);
    const [body, mac] = t.split(".");
    const changed = Buffer.from(Buffer.from(body, "base64url").toString("utf8").replace("100", "999")).toString("base64url");
    expect(openState(`${changed}.${mac}`, 2_000, env)).toEqual({ ok: false, reason: "bad" });
  });

  it("refuses a token signed with another key", () => {
    const t = sealState({ a: 1 }, 1_000, { RESUME_SECRET: "another-key" });
    expect(openState(t, 2_000, env).ok).toBe(false);
  });

  it("refuses a token older than 30 minutes", () => {
    const t = sealState({ a: 1 }, 0, env);
    expect(openState(t, 31 * 60_000, env)).toEqual({ ok: false, reason: "expired" });
  });
});

describe("the agent stops, asks, and continues", () => {
  it("stops before any figure when the room days are missing", async () => {
    const events = await collect({ mode: "sample", sampleId: "typhoid", live: false });
    expect(events.some((e) => e.type === "result")).toBe(false);
    const q = events.find((e) => e.type === "question");
    expect(q && q.type === "question" && q.questions.map((x) => x.id)).toEqual(["days:b1"]);
    expect(events.some((e) => e.type === "step" && e.id === "ask" && e.status === "warn")).toBe(true);
  });

  it("the answer changes the money: 4 days is above the Rs 3,000 limit, 8 days is inside it", async () => {
    const events = await collect({ mode: "sample", sampleId: "typhoid", live: false });
    const q = events.find((e) => e.type === "question");
    if (!q || q.type !== "question") throw new Error("no question");
    const opened = openState<PausedCheck>(q.token);
    if (!opened.ok) throw new Error("token did not open");
    const p = opened.state;

    const payFor = async (days: number) => {
      const a = applyAnswers(p.bill, p.policy, p.questions, { "days:b1": days });
      if (!a.ok) throw new Error(a.message);
      const out = await collect({ mode: "resume", paused: { ...p, bill: a.bill, policy: a.policy }, notes: a.notes });
      const r = out.find((e) => e.type === "result");
      if (!r || r.type !== "result") throw new Error("no result");
      expect(out.some((e) => e.type === "step" && e.id === "ask" && e.status === "done")).toBe(true);
      expect(r.result.answers[0]).toContain(`${days} day(s)`);
      return r.result.settlement;
    };

    const four = await payFor(4);
    const eight = await payFor(8);
    expect(four.findings.some((f) => f.code === "ROOM_RENT_ABOVE_LIMIT")).toBe(true);
    expect(four.findings.some((f) => f.code === "PROPORTIONATE_DEDUCTION")).toBe(true);
    expect(eight.findings.some((f) => f.code === "ROOM_RENT_ABOVE_LIMIT")).toBe(false);
    expect(eight.payablePaise).toBeGreaterThan(four.payablePaise);
    expect(four.warnings.some((w) => w.includes("One day was assumed"))).toBe(false);
  });
});
