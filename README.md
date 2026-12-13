# Claim Ledger

**See what health insurance won't pay, before discharge.**

On three bills it had never seen, uploaded as PDFs and as tilted phone photos, it read **57 of 57 lines** and the insurer's payout matched the hand-labelled result **to the paisa in 6 of 6 runs** ([reading test](eval/reading)).

[![Claim Ledger: the bill, what the insurer pays and the clause for every cut](public/cover.png)](https://claim-ledger-alpha.vercel.app)

- Live demo: https://claim-ledger-alpha.vercel.app (try a sample bill, no sign-in)
- For other agents: MCP server at https://claim-ledger-alpha.vercel.app/api/mcp, tools `check_sample_claim`, `check_claim`, `continue_claim_check`

Add the hospital bill and the policy wording. With only the bill at hand, tick "I only have the bill": the check then uses a public filed wording (New India family floater) and says so on every result. Claim Ledger predicts each deduction the insurer will make, shows the policy clause behind each one, and drafts a letter that asks the hospital to remove items it should not bill separately.

It is built for families in India who wait at the billing desk on the day of discharge and find out the cuts only after the insurer replies. Hospital insurance desks can run the same check before a bill goes to the insurer, HR and broker desks can explain a cut with its clause, and other apps can call it over MCP. These uses are not yet tried with a hospital or a broker.

## Why an agent, not a calculator

With clean numbers, the settlement is plain arithmetic, and plain code does it here. At discharge there are no clean numbers. There is a printed bill or a phone photo in the hospital's own layout, and a policy wording that differs by insurer (26 and 49 pages for the two we tested). The work is in the reading:

- **Read the bill.** Lines, amounts, days and room rent from a PDF or a tilted phone photo. Result: 57 of 57 lines on our test bills and 11 of 11 on an outside specimen bill ([reading test](eval/reading)).
- **Find the rule.** Match each line to the 146 standard list items and find the clause in this wording that sets each limit.
- **Ask, do not guess.** If a fact that changes the money is missing, it asks one question.
- **Prove each cut.** Each clause comes as an exact quote, and code checks each quote against the wording. When two clauses disagree, it shows both payouts (it found one in a real Oriental wording: clause 3.1 A(a) against 5.31).

Then the engine computes every rupee in paise. The model never does the arithmetic.

## What it does

- **Reads the bill and the policy.** Bill lines, room rent per day, the sum insured, room and ICU limits, sub-limits, co-pay and the deductible. Each policy term comes with the exact words of its clause.
- **Applies the policy's own rules, in code.**
  - The four standard item lists in Annexure I of the wording: List I (not covered) and Lists II, III and IV (part of room, procedure or treatment charges). 146 items.
  - The room-rent limit, the ICU limit and the proportionate deduction that follows a room above the limit.
  - Sub-limits by procedure, the ambulance limit, the deductible, co-pay and the sum insured.
- **Asks instead of guessing.** If the bill gives no day count for a room or ICU line, or the wording gives no sum insured, the agent stops and asks one clear question. It asks only when the fact changes the money (a day count matters only under a per-day limit). It then continues without reading the documents again. On the typhoid sample, 4 days gives ₹28,250 from the insurer and 8 days gives ₹42,650, which is why it does not guess.
- **Checks test prices against CGHS rates.** 28 rates (20 lab tests, 6 scans, the ECG and the inpatient doctor visit) are compared with the CGHS rate list notified on 3 October 2025 (effective 13 October 2025), Tier I city, super speciality column, the highest of the three. A line is shown when it costs more than twice that rate per test or visit. This is information for the family to ask about; it does not change what the insurer pays. Lines that name several tests at once are not compared.
- **Shows both payouts when the wording contradicts itself.** Some wordings put a head (for example diagnostics or oxygen) at the room rate in one clause and exempt it in another. The model reports both clauses; code keeps the conflict only if both quotes are found word for word in the wording, then computes what the insurer pays under each reading. The pneumonia sample shows one: ₹84,828.57 under one clause, ₹88,657.14 under the other.
- **Works from other agents.** The same check is an MCP server at `/api/mcp` (Streamable HTTP, stateless) with three tools: `check_sample_claim`, `check_claim` and `continue_claim_check`.
- **Shows its work.** Every cut has a reason and the clause it comes from. Each policy term the model reads comes with the quoted words of its clause, and a program checks each of those quotes against the policy text and flags any quote that is not there word for word.
- **Says what the family can do now.**
  - A letter to the billing desk that lists the items that belong in room, procedure or treatment charges.
  - A letter to the insurer's grievance officer. It asks for the policy clause behind every deduction, quoting IRDAI's rule that a partly disallowed claim must come with "full details giving reference to the specific terms and conditions of the policy document" (Master Circular, 29 May 2024, para 17(b)). Where two clauses disagree, it asks for the reading that pays and states the amount.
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
                                                      ▼  head rules in code, schema check (zod)
                                         1a. Missing fact that changes the money (room days,
                                             sum insured)? Stop and ask; continue from a
                                             signed token, without reading again
                                                      ▼
                                         2. Quote check: each quote must be in the policy text
                                                      ▼
                                         3. Rules engine (TypeScript, integer paise)
                                            lists → room and ICU limits → proportionate
                                            deduction → sub-limits → ambulance →
                                            deductible → co-pay → sum insured
                                            + CGHS price check (information only)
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
- A paused check is not stored on the server. Its state goes to the page in a token signed with HMAC-SHA256 (key derived from `RESUME_SECRET`, or from the API key when that is not set). The server refuses a changed or foreign token, and a token older than 30 minutes.
- The agent's steps stream to the screen as they run (reading, quote check, list matching, money, summary), so the user sees what was checked.

## Measured results

| Check | Result |
|---|---|
| List matcher on 127 bill lines it had not seen (85 listed items, 42 payable lines), first run | 83 of 85 matched to the exact Annexure item; 0 of 42 payable lines wrongly cut |
| Clause quotes in the seven samples | All found word for word in the policy text |
| IRDAI discharge-rule quotes | All found word for word in the circular text |
| Live reading of the knee sample by the model (three runs, 13 Dec 2026) | All runs: all 23 bill amounts match the hand labels and every policy quote was found word for word (18 of 18, 17 of 17, 17 of 17). Before the head rules: ₹1,08,020 in one run and ₹1,06,220 in the other, because the model put physiotherapy under a treatment head that clause 2.4 reduces in proportion. After the head rules: the model again read physiotherapy as procedure charges, the rule set it back to "other", and the insurer pays ₹1,08,020, the same as the hand labels |
| Live reading of the typhoid bill through the MCP tool `check_claim` (13 Dec 2026, local and live site) | The model found no day count and no sum insured, so the agent asked for both. With 4 days and ₹3,00,000 the insurer pays ₹28,250, the same as the hand-labelled data |
| CGHS rates used by the price check | 28 of 28 rates checked by a script against the text of the notified Annexure I, Tier I table: 0 mismatches |
| Reading test: 3 bills the model had not seen, each uploaded as a text PDF and as a tilted, shaded, blurred phone-style photo, with the New India wording PDF and sum insured ₹5,00,000 (6 runs, 13 Dec 2026) | Every run read every line: 57 of 57 lines and amounts, 57 of 57 heads, all room and ICU days. No subtotal, "advance paid" or "balance due" row was taken as a line. The insurer's payout equals the result on the hand labels to the paisa in 6 of 6 runs |
| The same bills with a second insurer's wording: Oriental Mediclaim Insurance Policy (Individual), UIN OICHLIP25048V052425 (5 runs) | Every line and head read; 7 of 7 quotes found in each run. The payout equals the hand labels in 3 of 5 runs. In 2 runs of the pneumonia bill the model also paid oxygen at the room rate (₹1,714 more cut). The wording supports both readings: clause 3.1(a) puts "Blood, Oxygen" under the room rate, while clause 5.31 and the list in 5.35 do not name oxygen |
| Clauses that disagree, on the Oriental wording with the pneumonia bill (PDF and photo, 2 runs) | Both runs reported the same real conflict: clause 3.1 A(a) puts diagnostics at the room rate, clause 5.31 exempts them. Both quotes were found word for word, and the two readings differ by ₹3,828.57 (₹83,114.28 or ₹86,942.85). Neither run reported oxygen as a conflict |
| Same bills, two policies | The insurer pays a different amount under each wording (for example ₹1,09,038 under New India and ₹1,10,208 under Oriental for the appendix bill), which is why the check reads the family's own policy |
| Live site, phone-style photo of the gallbladder bill with the New India wording PDF (13 Dec 2026) | 18 of 18 lines, 17 of 17 quotes, payout equal to the hand labels (₹65,130.78) after the fix below |
| A bill the team did not make: the filled final-bill specimen from MediKloud, a hospital billing software maker ("made-up patients and sample charges"), page 4 of [their free format PDF](https://www.medikloud.com/hospital-billing-format), with a "SAMPLE" watermark across the lines; as the PDF page and as a phone-style photo, New India wording, sum insured ₹5,00,000 (2 runs, 13 Dec 2026, local) | Both runs: 11 of 11 lines and amounts, the room days, the printed total (₹48,500) and the hospital discount (₹500) read; 19 of 19 and 17 of 17 quotes found. The insurer pays ₹48,000, equal to the engine on the hand labels. The file is not in this repository (no licence is stated); the link is above |
| A real bill: a day-care chemotherapy bill that a family posted publicly, with the name, numbers, dates, doctors, hospital and brand names removed (24 lines), as text, New India wording with sum insured ₹5,00,000 (13 Dec 2026, local) | 24 of 24 amounts match the hand labels and 18 of 18 quotes found. The wording caps monoclonal antibodies at ₹1,00,000 (clause 2.13.5); the bill names the drug only as Pembrolizumab, so a rule now treats a drug name that ends in "-mab" as a monoclonal antibody. The insurer pays ₹1,35,775.66, equal to the hand labels. It is a sample on the live site; the source is not linked, so the patient cannot be traced |
| Bill only, live site (13 Dec 2026): the specimen photo with "I only have the bill" ticked | The agent read the bill, used the public wording with a warning, asked for the sum insured, and with ₹5,00,000 gave ₹48,000, the same as with the wording uploaded |
| Unit tests | 193 pass (`npm test`) |

The matcher's two first-run misses were then fixed, and a review later added 8 more lines (6 payable lines that broad patterns had cut, and 2 listed items). From that point the set is a regression guard, not a blind test. The labels were written by the team from the Annexure text, not by an outside reviewer. Each rule fix was proven by removing it and watching its test fail.

The reading test is in `eval/reading`, with the bills, the labels and the scripts to run it again. The bills are synthetic: they are made to look like Indian hospital bills, with quantity columns, section subtotals and payment rows as traps, but they are not real bills. The reading test found one defect, now fixed: the quote check marked 2 of 17 New India quotes as not found in every run, because the model dropped the space at a PDF line break ("subject to a / maximum" read as "amaximum"). The check now also compares the text with spaces removed (a space between two digits stays, so two numbers from a table never join into one); every letter and digit must still match. After the fix: 17 of 17.

The outside specimen bill found two gaps, now fixed. First, a discount on the whole bill was ignored, so the check said the insurer pays ₹48,500 on a bill of ₹48,000 after discount; the model now reads the discount and the engine never lets the insurer pay more than the bill after it. Second, the line "Admission and registration" did not match List IV item 1 (ADMISSION/REGISTRATION CHARGES); the pattern now matches it. The model also reads the printed total, and the check warns when the lines do not add up to it.

The first live run found a second defect, now fixed: the model listed the head "other" among the heads paid at the room rate, so a food line was cut by ₹323.08. "Other" holds lines that fit no named head, so no wording can name it; the engine now never applies the deduction to it.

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
  app/                  page, layout, styles, API routes (POST /api/analyze, NDJSON stream; POST /api/mcp)
  components/           Workbench (input and live trace), Result (ledger, findings, letter)
  lib/
    ai/                 model calls: extraction with structured output, summary
    engine/             types, money in paise, settlement engine, letter, discharge rules
    rules/              Annexure I lists (146 items), the line matcher, head rules, CGHS rates
    mcp/                MCP server: the three tools
    verify/             quote check and summary figure check
    pipeline/           the step-by-step agent run, and the questions it asks
    samples/            sample bills and the filed policy wording text
    server/             upload checks (type by magic bytes, size limits), rate limit, signed resume token
eval/reading/           reading test: 3 synthetic bills (PDF, photo), hand labels, scripts to run and grade it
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
- **CGHS price check** covers 28 rates: 20 lab tests, 6 scans, the ECG and the inpatient doctor visit. CGHS rates bind CGHS hospitals, not every private hospital, so a flagged price is a question to ask, not an error.
- **MCP tools** use the same rate limits as the page. `check_claim` takes text, not files.
- **Wordings that say two things.** A conflict is shown only when the model reports it and both quotes are found in the wording. Conflicts are checked for the heads paid at the room rate (the proportionate deduction), not for other terms. The headline figures use one reading; the other is shown beside it.
- **Head rules** cover common bill wording. A line they do not match keeps the head the model chose.

## Sources

- IRDAI, Master Circular on Health Insurance Business, 29 May 2024, IRDAI/HLT/CIR/PRO/84/5/2024: https://irdai.gov.in/document-detail?documentId=4942918
- Filed policy wording, Family Floater Mediclaim Policy, UIN NIAHLIP21275V022021 (irdai.gov.in): Annexure I lists, room and ICU limits, sub-limits.
- CGHS rates: Office Memorandum F.No.5-16/CGHS(HQ)/HEC/2024(PartI), 3 October 2025, Annexure I, effective 13 October 2025 (https://cghs.mohfw.gov.in). The copy read for this project was the government mirror at https://www.clri.org/docs/2025/misc/New_CGHS_rates.pdf.
- Grievance routes: the insurer's grievance officer, then Bima Bharosa (https://bimabharosa.irdai.gov.in), then the Insurance Ombudsman (https://www.cioins.co.in).
