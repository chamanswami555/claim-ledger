import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { describe, expect, it } from "vitest";
import { buildMcpServer } from "./server";

async function connect(ip = "mcp-test") {
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
  await buildMcpServer({ ip }).connect(serverSide);
  const client = new Client({ name: "test-client", version: "1.0.0" });
  await client.connect(clientSide);
  return client;
}

type Out = Record<string, unknown> & { status?: string };
const out = (r: Awaited<ReturnType<Client["callTool"]>>) => r.structuredContent as Out;

describe("MCP tools", () => {
  it("lists the three tools", async () => {
    const c = await connect();
    const names = (await c.listTools()).tools.map((t) => t.name).sort();
    expect(names).toEqual(["check_claim", "check_sample_claim", "continue_claim_check"]);
  });

  it("checks the knee sample with the same figures as the web page", async () => {
    const c = await connect();
    const r = out(await c.callTool({ name: "check_sample_claim", arguments: { sample_id: "knee" } }));
    expect(r.status).toBe("done");
    expect(r.insurer_likely_pays).toBe("₹1,08,020");
    expect(r.bill_total).toBe("₹2,79,200");
    expect((r.deductions as unknown[]).length).toBeGreaterThan(5);
    expect(Array.isArray(r.prices_to_ask_about)).toBe(true);
  });

  it("asks for the room days on the typhoid sample, then continues with the answer", async () => {
    const c = await connect();
    const asked = out(await c.callTool({ name: "check_sample_claim", arguments: { sample_id: "typhoid" } }));
    expect(asked.status).toBe("needs_answers");
    expect((asked.questions as Array<{ id: string }>).map((q) => q.id)).toEqual(["days:b1"]);
    const four = out(await c.callTool({ name: "continue_claim_check", arguments: { resume_token: asked.resume_token, answers: { "days:b1": 4 } } }));
    const eight = out(await c.callTool({ name: "continue_claim_check", arguments: { resume_token: asked.resume_token, answers: { "days:b1": 8 } } }));
    expect(four.insurer_likely_pays).toBe("₹28,250");
    expect(eight.insurer_likely_pays).toBe("₹42,650");
  });

  it("refuses a changed token", async () => {
    const c = await connect();
    const asked = out(await c.callTool({ name: "check_sample_claim", arguments: { sample_id: "typhoid" } }));
    const token = String(asked.resume_token);
    const r = await c.callTool({ name: "continue_claim_check", arguments: { resume_token: `A${token.slice(1)}`, answers: { "days:b1": 4 } } });
    expect(r.isError).toBe(true);
  });

  it("rejects an unknown sample id at the schema", async () => {
    const c = await connect();
    const r = await c.callTool({ name: "check_sample_claim", arguments: { sample_id: "heart" } });
    expect(r.isError).toBe(true);
  });
});
