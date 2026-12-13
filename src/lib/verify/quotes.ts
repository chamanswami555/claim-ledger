/**
 * A policy quote counts as verified only when its words appear, in order, in
 * the policy text. Spacing, line breaks, case, quote marks and dash styles are
 * ignored, because PDF text extraction changes them. Nothing else is ignored.
 *
 * If that fails, the check is run once more with every space removed. A PDF
 * reader can drop the space at a line break ("subject to a / maximum" read as
 * "amaximum"). Every letter, digit and mark must still match, in order.
 */

const cc = (...codes: number[]) => codes.map((c) => String.fromCharCode(c)).join("");
const SINGLE_QUOTES = new RegExp(`[${cc(0x2018, 0x2019, 0x201a, 0x201b, 0x2032)}]`, "g");
const DOUBLE_QUOTES = new RegExp(`[${cc(0x201c, 0x201d, 0x201e, 0x201f, 0x2033)}]`, "g");
const DASHES = new RegExp(`[${cc(0x2010, 0x2011, 0x2012, 0x2013, 0x2014, 0x2015, 0x2212)}]`, "g");
const NBSP = new RegExp(cc(0x00a0), "g");

function canon(text: string): string {
  return text
    .toLowerCase()
    .replace(SINGLE_QUOTES, "'")
    .replace(DOUBLE_QUOTES, '"')
    .replace(DASHES, "-")
    .replace(NBSP, " ")
    .replace(/[^a-z0-9%.,:;'"()/\- ]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export interface QuoteCheck {
  ok: boolean;
  reason?: "empty" | "not_found" | "no_source_text";
}

export function verifyQuote(sourceText: string | null, quote: string | undefined | null): QuoteCheck {
  if (!quote || !quote.trim()) return { ok: false, reason: "empty" };
  if (!sourceText || !sourceText.trim()) return { ok: false, reason: "no_source_text" };
  const src = canon(sourceText);
  const q = canon(quote);
  if (src.includes(q)) return { ok: true };
  // A reader can drop a space at a PDF line break, so try again without spaces. A space between two digits
  // stays: "1 5000" in a table is two numbers, not 15000.
  const squash = (s: string) => s.replace(/(?<!\d) | (?!\d)/g, "");
  return squash(src).includes(squash(q)) ? { ok: true } : { ok: false, reason: "not_found" };
}
