import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { InputError, pdfInWorker, pdfText, sniff } from "./files";

const pdf = new Uint8Array(readFileSync(join(__dirname, "fixtures", "three-pages.pdf")));

describe("PDF text layer", () => {
  it("parses in a worker thread, not in the request thread", async () => {
    const out = await pdfInWorker(pdf, 80, 5000);
    expect(out).toEqual({ pages: 3, text: expect.stringContaining("Room rent limit") });
  });

  it("stops the worker at the time limit", async () => {
    expect(await pdfInWorker(pdf, 80, 1)).toBe("timeout");
  });

  it("reads the text in the worker", async () => {
    const text = await pdfText(pdf, "policy");
    expect(text).toContain("2.1 Room rent limit: up to 1% of the sum insured per day.");
  });

  it("refuses a PDF above the page limit", async () => {
    await expect(pdfText(pdf, "policy", { maxPages: 2 })).rejects.toBeInstanceOf(InputError);
  });

  it("gives no text when the time limit passes, and does not hang", async () => {
    const started = Date.now();
    expect(await pdfText(pdf, "policy", { timeoutMs: 1 })).toBeNull();
    expect(Date.now() - started).toBeLessThan(2000);
  });

  it("gives no text for bytes that are not a readable PDF", async () => {
    expect(await pdfText(new TextEncoder().encode("%PDF-1.7 broken"), "policy")).toBeNull();
  });

  it("decides the type from the bytes", () => {
    expect(sniff(pdf)).toEqual({ kind: "pdf" });
    expect(sniff(new Uint8Array([1, 2, 3]))).toBeNull();
  });
});
