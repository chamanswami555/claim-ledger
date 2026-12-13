import type { DocInput } from "../ai/extract";

/** Below the 4.5 MB request body limit of serverless functions on Vercel. */
export const MAX_FILE_BYTES = 4 * 1024 * 1024;
export const MAX_TEXT_CHARS = 200_000;
/** A policy wording is about 20 to 60 pages. More pages cost CPU for no use. */
export const MAX_PDF_PAGES = 80;
const PDF_TEXT_TIMEOUT_MS = 8_000;

type Kind = { kind: "pdf" } | { kind: "image"; mediaType: "image/png" | "image/jpeg" | "image/webp" };

/** Decide the file type from its first bytes, never from its name or the browser's claim. */
export function sniff(bytes: Uint8Array): Kind | null {
  const b = bytes;
  if (b.length >= 5 && b[0] === 0x25 && b[1] === 0x50 && b[2] === 0x44 && b[3] === 0x46 && b[4] === 0x2d) return { kind: "pdf" };
  if (b.length >= 8 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return { kind: "image", mediaType: "image/png" };
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return { kind: "image", mediaType: "image/jpeg" };
  if (b.length >= 12 && b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 && b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50)
    return { kind: "image", mediaType: "image/webp" };
  return null;
}

export class InputError extends Error {}

/** Turn a form field (file or pasted text) into a document for the model, plus its text layer if any. */
export async function readDocField(file: FormDataEntryValue | null, text: FormDataEntryValue | null, label: string): Promise<{ doc: DocInput; text: string | null }> {
  if (file instanceof File && file.size > 0) {
    if (file.size > MAX_FILE_BYTES) throw new InputError(`The ${label} file is larger than 4 MB.`);
    const bytes = new Uint8Array(await file.arrayBuffer());
    const kind = sniff(bytes);
    if (!kind) throw new InputError(`The ${label} file must be a PDF, PNG, JPEG or WEBP.`);
    const base64 = Buffer.from(bytes).toString("base64");
    if (kind.kind === "pdf") return { doc: { kind: "pdf", base64 }, text: await pdfText(bytes, label) };
    return { doc: { kind: "image", base64, mediaType: kind.mediaType }, text: null };
  }
  if (typeof text === "string" && text.trim()) {
    if (text.length > MAX_TEXT_CHARS) throw new InputError(`The ${label} text is too long.`);
    return { doc: { kind: "text", text }, text };
  }
  throw new InputError(`Add the ${label}: a file or pasted text.`);
}

/**
 * The PDF's text layer, used only to check quotes word for word. Bounded in pages, time and length:
 * a PDF above the page limit is refused, and a slow or huge text layer gives no text (quotes are then
 * marked for a check by hand), never a stalled request.
 */
async function pdfText(bytes: Uint8Array, label: string): Promise<string | null> {
  const { extractText, getDocumentProxy } = await import("unpdf");
  let pdf: Awaited<ReturnType<typeof getDocumentProxy>>;
  try {
    pdf = await getDocumentProxy(bytes);
  } catch {
    return null;
  }
  if (pdf.numPages > MAX_PDF_PAGES) throw new InputError(`The ${label} PDF has more than ${MAX_PDF_PAGES} pages.`);
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const timeout = new Promise<null>((resolve) => {
      timer = setTimeout(() => resolve(null), PDF_TEXT_TIMEOUT_MS);
    });
    const result = await Promise.race([extractText(pdf, { mergePages: true }).then((r) => r.text), timeout]);
    if (!result || !result.trim()) return null;
    return result.length > MAX_TEXT_CHARS * 2 ? null : result;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}
