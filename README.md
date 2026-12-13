# Claim Ledger

**See what health insurance won't pay, before discharge.**

On three bills it had never seen, uploaded as PDFs and as tilted phone photos, it read **57 of 57 lines** and the insurer's payout matched the hand-labelled result **to the paisa in 6 of 6 runs** ([reading test](eval/reading)).

[![Claim Ledger: the bill, what the insurer pays and the clause for every cut](public/cover.png)](https://claim-ledger-alpha.vercel.app)

- Live demo: https://claim-ledger-alpha.vercel.app (try a sample bill, no sign-in)
- For other agents: MCP server at https://claim-ledger-alpha.vercel.app/api/mcp, tools `check_sample_claim`, `check_claim`, `continue_claim_check`

## The problem

In India, a family finds out what the health insurer cut only after discharge, when the claim is settled. By then it is too late to move to a cheaper room or to ask the hospital to remove items the policy does not pay. The rules are in a policy wording of 26 to 49 pages.

Claim Ledger checks the bill against the policy **before discharge**. It shows each deduction the insurer is likely to make, the clause behind it, and what the family can do now.

## Who can use it

- **Families**, at the billing desk on the day of discharge. This is who it is built and tested for.
- **Hospital insurance desks**, to check a bill before it goes to the insurer.
- **HR and broker desks**, to explain a cut with its clause.
- **Other apps and agents**, over MCP.

Only the first use is tested. The others are not yet tried with a hospital or a broker.

## Why an agent, not a calculator

With clean numbers, the settlement is plain arithmetic, and plain code does it here. At discharge there are no clean numbers: a printed bill or a phone photo in the hospital's own layout, and a policy wording that differs by insurer. The work is in the reading:

- **Read the bill.** Lines, amounts, days and room rent from a PDF or a phone photo: 57 of 57 lines on our test bills, 11 of 11 on an outside specimen bill.
- **Find the rule.** Match each line to the 146 standard list items, and find the clause in this wording that sets each limit.
- **Ask, do not guess.** If a fact that changes the money is missing (room days, sum insured), it stops and asks one question.
- **Prove each cut.** Each clause comes as an exact quote, and code checks each quote against the wording. When two clauses disagree, it shows both payouts.

Then the engine computes every rupee in paise. The model never does the arithmetic.

## How to use it

1. Open the live demo and go to **Check a bill**.
2. Try a **sample bill** (instant, no AI needed), or open **Your documents**.
3. Add the bill (PDF, photo or pasted text) and the policy wording. Only have the bill? Tick **I only have the bill**: the check then uses a public filed wording and says so on the result.
4. Watch the agent's steps. Answer its question if it asks one.
5. Read the result: what the insurer likely pays, every cut with its clause, a letter to the billing desk and a letter to the insurer.

## Example

A knee replacement, 5 days in a ₹7,500 room. The policy pays 1% of a ₹3,00,000 sum insured per day, which is ₹3,000.

| | Amount |
|---|---|
| Bill total | ₹2,79,200 |
| Insurer pays | ₹1,08,020 |
| Family pays | ₹1,71,180 |
| Items the hospital can remove from the bill | ₹4,550 |
| Family pays with a room inside the limit | ₹17,400 |

Most of the cut comes from the room: above the limit, the surgeon, the implant and the medicines are paid in proportion too. The policy text is the public filed wording UIN NIAHLIP21275V022021 (irdai.gov.in). The bill is invented.

## Measured results

| Check | Result |
|---|---|
| Reading test: 3 unseen synthetic bills, as PDF and as phone photo (6 runs) | 57 of 57 lines every run; payout equal to the hand labels in 6 of 6 |
| Same bills with a second insurer's wording (Oriental, 5 runs) | All lines read, 7 of 7 quotes; payout equal in 3 of 5 (in the other 2, the wording itself is unclear about oxygen) |
| An outside specimen bill (MediKloud, "made-up patients") | 11 of 11 lines, discount and printed total read; payout equal to the hand labels |
| A real chemotherapy bill, names removed (24 lines) | 24 of 24 amounts, 18 of 18 quotes; payout equal to the hand labels |
| List matcher on 127 unseen bill lines, first run | 83 of 85 listed items matched; 0 of 42 payable lines wrongly cut |
| CGHS rates used by the price check | 28 of 28 checked against the notified table |
| Unit tests | 193 pass (`npm test`) |

Every run, every defect the tests found and how it was fixed: [eval/RESULTS.md](eval/RESULTS.md).

## How it works: the model reads, the rules decide

```
 bill (PDF, photo, text) ─┐
                          ├─> 1. Claude reads: bill lines, policy terms, exact quotes
 policy wording ──────────┘          │
                                     ▼
                          2. Missing fact that changes the money? Ask, then continue
                                     ▼
                          3. Quote check: every quote must be in the policy text
                                     ▼
                          4. Rules engine (TypeScript, whole paise): lists, room and
                             ICU limits, proportionate deduction, sub-limits,
                             deductible, co-pay, sum insured; CGHS price check
                                     ▼
                          5. Summary: every number must come from the engine
                                     ▼
                          ledger, clauses, letters, discharge rights
```

- The model reads documents and writes the plain summary. It never computes money.
- Every line the model read is shown, and every term carries its quoted clause, so a misreading can be seen.
- Which head a line falls under (room, surgeon, pharmacy) is set by fixed rules in code when they match.
- The engine checks its own invariant on every run: bill total = insurer pays + all cuts. If it fails, no figure is shown.
- A paused check is not stored. Its state travels in a signed token (HMAC-SHA256) that expires after 30 minutes.

## Run it

Requires Node.js 22 or later.

```bash
npm install
npm test
npm run dev
```

Open http://localhost:3000. The sample bills run without an API key. To read your own documents, put a Claude API key in `.env.local`:

```bash
ANTHROPIC_API_KEY=your-key
```

Other commands: `npm run typecheck`, `npm run lint`, `npm run build`.

```
src/app/          page, styles, API routes (/api/analyze, /api/mcp)
src/components/   input and live trace, result
src/lib/ai/       model calls (extraction, summary)
src/lib/engine/   money in paise, settlement, letters, discharge rules
src/lib/rules/    146 list items, line matcher, head rules, CGHS rates
src/lib/verify/   quote check, summary figure check
src/lib/pipeline/ the agent run and its questions
eval/             reading test and full results
```

## Privacy and security

- Nothing is stored. Documents stay in memory for the request and are not logged. They are sent to the Anthropic API to be read.
- Uploads are checked by their first bytes (PDF, PNG, JPEG, WebP), up to 4 MB a file and 80 PDF pages. PDFs are parsed in a worker that is stopped after 8 seconds.
- Runs that call the model are rate limited per network. One deadline stops every model call.
- Text inside a document is treated as data; the model is told never to follow instructions in it.

## Known limitations

- **A prediction, not a decision.** The insurer and its TPA decide the claim.
- **Medical decisions are out of scope:** waiting periods, pre-existing disease and medical necessity.
- **The standard lists** come from one filed wording. For another wording, a list item is cut only when its name is found in that wording.
- **Scanned policies** without a text layer: quotes are marked "check by hand".
- **Bill only:** the public wording can differ from the family's own policy. The result says so.
- **CGHS prices** bind CGHS hospitals, not every hospital, so a flagged price is a question to ask, not an error.

## Sources

- IRDAI Master Circular on Health Insurance Business, 29 May 2024, IRDAI/HLT/CIR/PRO/84/5/2024: https://irdai.gov.in/document-detail?documentId=4942918
- Filed policy wording UIN NIAHLIP21275V022021 (irdai.gov.in): Annexure I lists, limits, sub-limits.
- CGHS rates, Office Memorandum of 3 October 2025, effective 13 October 2025: https://cghs.mohfw.gov.in
- Grievance routes: the insurer's grievance officer, then Bima Bharosa (https://bimabharosa.irdai.gov.in), then the Insurance Ombudsman (https://www.cioins.co.in).
