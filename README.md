# Claim Ledger

**See what health insurance won't pay, before discharge.**

Live demo: https://claim-ledger-alpha.vercel.app

Add the hospital bill and the policy wording. Claim Ledger predicts each deduction the insurer will make, shows the policy clause behind each one, and drafts a letter that asks the hospital to remove items it should not bill separately.

It is built for families in India who wait at the billing desk on the day of discharge and find out the cuts only after the insurer replies.

## What it does

- **Reads the bill and the policy.** Bill lines, room rent per day, the sum insured, room and ICU limits, sub-limits, co-pay and the deductible. Each policy term comes with the exact words of its clause.
- **Applies the policy's own rules, in code.**
  - The four standard item lists in Annexure I of the wording: List I (not covered) and Lists II, III and IV (part of room, procedure or treatment charges). 146 items.
  - The room-rent limit, the ICU limit and the proportionate deduction that follows a room above the limit.
  - Sub-limits by procedure, the ambulance limit, the deductible, co-pay and the sum insured.
- **Shows its work.** Every cut has a reason and the clause it comes from. Each policy term the model reads comes with the quoted words of its clause, and a program checks each of those quotes against the policy text and flags any quote that is not there word for word.
- **Says what the family can do now.**
  - A letter to the billing desk that lists the items that belong in room, procedure or treatment charges.
  - A "what if" for the room: what the family would pay with a room inside the limit.
  - The IRDAI discharge rules: the insurer must give final authorization within three hours of the hospital's request, and pays the extra charges for any delay past three hours (Master Circular on Health Insurance Business, 29 May 2024, paras 15 and 16).

## Example (sample bill on the real filed wording)

A knee replacement, 5 days in a Rs. 7,500 room. The policy limit is 1% of a Rs. 3,00,000 sum insured, which is Rs. 3,000 a day.

| | Amount |
|---|---|
| Bill total | ₹2,79,200 |
| Insurer pays | ₹1,08,020 |
| Family pays | ₹1,71,180 |
| Proportionate deduction caused by the room | ₹1,31,280 |
| Items the hospital can remove from the bill | ₹4,550 |
| Extra the family pays because the room is above the limit | ₹1,53,780 |
| Family pays with a room inside the limit | ₹17,400 |

The policy text here is the public filed wording of a family floater policy (UIN NIAHLIP21275V022021, from irdai.gov.in). The bill is invented for the demonstration.

## How it works: the model reads, the rules decide

```
 bill (PDF, photo or text) ──┐
                             ├─> 1. Claude reads ──> bill lines, policy terms + verbatim quotes
 policy wording (PDF/text) ──┘                         │
                                                      ▼  schema check (zod)
                                         2. Quote check: each quote must be in the policy text
                                                      ▼
                                         3. Rules engine (TypeScript, integer paise)
                                            lists → room and ICU limits → proportionate
                                            deduction → sub-limits → ambulance →
                                            deductible → co-pay → sum insured
                                                      ▼
                                         4. Summary: every number in it must come from
                                            the engine, or the plain rule summary is used
                                                      ▼
                                         ledger, findings, letter, discharge rights
```

- The language model only reads documents and writes the plain-language summary. It never computes money.
- The model never computes money: it reads amounts and terms, and code does the arithmetic. The model can still misread a document, so every line it read is shown in the ledger and every term carries its quoted clause, for the family to check against the paper.
- The head of a bill line (room, surgeon fees, pharmacy and so on) decides whether it is paid at the room ratio, so it is a rule, not a reading. Fixed rules in code (`src/lib/rules/heads.ts`) set the head whenever they match, and the trace lists every line whose head they changed.
- If a clause that drives a cut (room limit, ICU limit, proportionate deduction, co-pay, deductible, sub-limit, lists) is not found word for word in the wording, the result says so above the figures.
- For an uploaded wording, a list item is cut only when its printed name is found in that wording. Otherwise the line is not cut and a note asks for a check by hand.
- The trace names the model that answered each step, because the API's server-side fallback can answer a declined request with another model.
- Text inside a document is treated as data. The model is told never to follow instructions written in it, and the summary is written from reason codes and engine figures, not from bill text.
- The engine checks its own invariant on every run: bill total = insurer pays + the sum of all cuts. If this fails, the run stops with an error and shows no wrong figure.
- The agent's steps stream to the screen as they run (reading, quote check, list matching, money, summary), so the user sees what was checked.

## Measured results

| Check | Result |
|---|---|
| List matcher on 127 bill lines it had not seen (85 listed items, 42 payable lines), first run | 83 of 85 matched to the exact Annexure item; 0 of 42 payable lines wrongly cut |
| Clause quotes in the three samples | All found word for word in the policy text |
| IRDAI discharge-rule quotes | All found word for word in the circular text |
| Live reading of the knee sample by the model (three runs, 13 Dec 2026) | All runs: all 23 bill amounts match the hand labels and every policy quote was found word for word (18 of 18, 17 of 17, 17 of 17). Before the head rules: ₹1,08,020 in one run and ₹1,06,220 in the other, because the model put physiotherapy under a treatment head that clause 2.4 reduces in proportion. After the head rules: the model again read physiotherapy as procedure charges, the rule set it back to "other", and the insurer pays ₹1,08,020, the same as the hand labels |
| Unit tests | 105 pass (`npm test`) |

The matcher's two first-run misses were then fixed, and a review later added 8 more lines (6 payable lines that broad patterns had cut, and 2 listed items). From that point the set is a regression guard, not a blind test. The labels were written by the team from the Annexure text, not by an outside reviewer. Each rule fix was proven by removing it and watching its test fail.

## Run it

Requires Node.js 22 or later (tested on Node.js 26).

```bash
npm install
npm test
npm run dev
```

Open http://localhost:3000. The three sample bills run without an API key, using hand-labelled data.

To read your own documents, or to let the model read the samples live, put a Claude API key in `.env.local`:

```bash
ANTHROPIC_API_KEY=your-key
```

Other commands: `npm run typecheck`, `npm run lint`, `npm run build`.

## Project layout

```
src/
  app/                  page, layout, styles, API route (POST /api/analyze, NDJSON stream)
  components/           Workbench (input and live trace), Result (ledger, findings, letter)
  lib/
    ai/                 model calls: extraction with structured output, summary
    engine/             types, money in paise, settlement engine, letter, discharge rules
    rules/              Annexure I lists (146 items) and the line matcher, with the evaluation set
    verify/             quote check and summary figure check
    pipeline/           the step-by-step agent run
    samples/            sample bills and the filed policy wording text
    server/             upload checks (type by magic bytes, size limits), rate limit
```

## Privacy and security

- This app stores nothing. Documents are held in memory for the request only, and document content is not logged. To be read, documents are sent to the Anthropic API, where they are handled under Anthropic's API data terms.
- Uploads are checked by their first bytes (PDF, PNG, JPEG, WebP), limited to 4 MB per file, 80 PDF pages and 200,000 characters of pasted text. The page also checks that both files together stay under 4.4 MB. A PDF is parsed in a worker thread that is stopped after 8 seconds.
- Runs that call the model are limited to 6 per client network in 10 minutes and 120 per server instance in an hour. The client address is read from one trusted header only: `x-vercel-forwarded-for` on Vercel, `x-real-ip` behind your own proxy (set `TRUSTED_IP_HEADER` to change it). Your proxy must set `X-Real-IP` itself. Security headers deny framing.
- One deadline covers the whole request (110 seconds on Vercel) and stops every model call when it passes.
- The API key stays on the server. Text inside an uploaded document is treated as data, and the model is told never to follow instructions written in it.

## Known limitations

- **A prediction, not a decision.** The insurer and its TPA decide the claim. The tool shows what the policy wording says and what follows from it.
- **The standard lists.** The 146 items are taken from one filed wording (UIN NIAHLIP21275V022021). For an uploaded policy, the model reports whether the wording carries the standard lists; if it does, the engine cuts a matched item only when the item's printed name is found in the uploaded wording. IRDAI's 2020 standardisation circular (IRDAI/HLT/REG/CIR/193/07/2020) set the lists for all insurers; the Master Circular of 29 May 2024 supersedes it (Annexure-6, item 1), and wordings filed with the lists still carry them as contract terms. A wording that changed the lists would need a check by hand, and a policy without the annexure gets no list cuts.
- **Scanned policies.** If a policy PDF has no text layer, quotes cannot be checked word for word. Each such quote is marked "Not found: check by hand".
- **Medical decisions are out of scope:** waiting periods, exclusions for pre-existing disease and medical necessity are not judged.
- **The live AI path needs an API key.** The engine, the lists, the quote check and the samples run without one.
- **Rate limit** is in memory, so it applies per server instance.
- **Upload size.** Some hosts cap a request body at about 4.5 MB, so a bill and a policy uploaded together must stay under 4.4 MB. The page checks this before upload.
- **Head rules** cover common bill wording. A line they do not match keeps the head the model chose.

## Sources

- IRDAI, Master Circular on Health Insurance Business, 29 May 2024, IRDAI/HLT/CIR/PRO/84/5/2024: https://irdai.gov.in/document-detail?documentId=4942918
- Filed policy wording, Family Floater Mediclaim Policy, UIN NIAHLIP21275V022021 (irdai.gov.in): Annexure I lists, room and ICU limits, sub-limits.
- Grievance routes: the insurer's grievance officer, then Bima Bharosa (https://bimabharosa.irdai.gov.in), then the Insurance Ombudsman (https://www.cioins.co.in).
