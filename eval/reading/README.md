# Reading test

Three hospital bills that the model had not seen, used to measure how well the live app reads bills and policies. The bills are synthetic: they look like Indian hospital bills but no real patient is behind them.

## Files

| File | What it is |
|---|---|
| `appendix`, `pneumonia`, `gallbladder` `.html` | The bill source |
| `.pdf` | The bill as a text PDF |
| `.png` | The bill as a clean image |
| `.photo.jpg` | The bill as a phone-style photo: tilted, shaded on one side, blurred, with noise and JPEG loss |
| `.labels.json` | Hand labels: every line, its amount, the heads that are correct for it, and the days of room and ICU lines |
| `expected_new_india.json` | The payout the engine gives on the hand labels with the New India wording, sum insured Rs 5,00,000. A unit test (`src/lib/samples/readingEval.test.ts`) keeps it in step with the engine |
| `expected_oriental.json` | Hand-labelled terms of the Oriental wording and the payouts they give |

Each bill has traps on purpose: quantity and rate columns, section subtotals, and "advance paid", "amount received" or "balance due" rows that are not bill lines.

## Policies

- New India Assurance, Family Floater Mediclaim Policy, UIN NIAHLIP21275V022021, from irdai.gov.in (the link is in the main README, section "Sources").
- Oriental Insurance, Oriental Mediclaim Insurance Policy (Individual), UIN OICHLIP25048V052425. The PDF is not kept in this repository. The copy used was https://s3.ap-south-1.amazonaws.com/ditto-partners/Oriental_Mediclaim_Policy_Wording_87a86ab5bb.pdf

## Run it

Start the app with an API key (see the main README), then, from this folder:

```bash
python3 scripts/run.py http://localhost:3000 /path/to/policy.pdf 500000 runs appendix:pdf appendix:photo pneumonia:pdf pneumonia:photo gallbladder:pdf gallbladder:photo
python3 scripts/grade.py expected_new_india.json runs
```

`run.py` uploads each bill with the policy, exactly as a user does, and saves the raw reply. Each upload is a paid run, and a client gets 6 paid runs per 10 minutes. `grade.py` compares every line, head, day count, quote and the payout with the labels.

`scripts/make_bills.py` writes the HTML bills and labels; `scripts/photo.py` makes the phone-style photo from the PNG (needs Pillow). The PDF and PNG were printed from the HTML with headless Chromium.

## Results (13 December 2026)

See the main README, section "Measured results".
