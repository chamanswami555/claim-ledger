import Image from "next/image";
import Link from "next/link";
import type { CSSProperties } from "react";
import { CountDown } from "@/components/CountDown";
import { Workbench } from "@/components/Workbench";
import { BRAND } from "@/lib/brand";
import { CIRCULAR, DISCHARGE_RIGHTS, ESCALATION } from "@/lib/engine/letters";
import { formatINR } from "@/lib/engine/money";
import { computeSettlement } from "@/lib/engine/settle";
import { LISTS_SOURCE, STANDARD_ITEMS } from "@/lib/rules/standardLists";
import { CGHS_SOURCE } from "@/lib/rules/cghsRates";
import { getSample } from "@/lib/samples/cases";
import { ledgerRows } from "@/lib/view/ledger";

const HERO_ROWS = ["b1", "b2", "b11", "b13", "b23"];

/** The hero timeline, on the row animation clock. Keep these equal to --hero-cuts-at and --hero-cut-step in globals.css. */
const HERO_CUTS_AT_MS = 1100;
const HERO_CUT_STEP_MS = 260;

/** The public address, for the MCP snippet. */
const SITE_URL = "https://claim-ledger-alpha.vercel.app";

/** A fixed pixel pattern for the dark bar: 0 is empty, 1 to 3 are shades. Fixed, so the server and the page agree. */
const NOISE = [
  "00000000302110",
  "00000003012201",
  "00000000130112",
  "00000030201321",
  "00000001033012",
  "00000300120231",
];

function Mark() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" fill="currentColor">
      <rect x="0" y="0" width="8" height="8" />
      <rect x="8" y="0" width="8" height="8" />
      <rect x="16" y="0" width="8" height="8" />
      <rect x="8" y="8" width="8" height="8" />
      <rect x="16" y="8" width="8" height="8" />
      <rect x="16" y="16" width="8" height="8" />
    </svg>
  );
}

function heroData() {
  const sample = getSample("knee")!;
  const s = computeSettlement(sample.bill, sample.policy);
  const rows = ledgerRows(s).filter((r) => HERO_ROWS.includes(r.id));
  const shownBilled = rows.reduce((t, r) => t + r.billedPaise, 0);
  const shownPayable = rows.reduce((t, r) => t + r.payablePaise, 0);
  const otherLines = s.lines.length - rows.length;
  const cutOrder = rows.filter((r) => r.payablePaise < r.billedPaise).map((r) => r.id);
  return { s, rows, shownBilled, shownPayable, otherLines, cutOrder };
}

export default function Home() {
  const { s, rows, otherLines, cutOrder } = heroData();
  const totalAtMs = HERO_CUTS_AT_MS + cutOrder.length * HERO_CUT_STEP_MS + 200;
  return (
    <>
      <header className="topbar">
        <div className="container">
          <Link className="wordmark" href="/">
            <Mark />
            {BRAND.name}
          </Link>
          <nav aria-label="Main">
            <a href="#how" className="hide-narrow">
              How it works
            </a>
            <a className="btn btn--small" href="#check">
              Check a bill
            </a>
          </nav>
        </div>
      </header>

      <main id="main">
        <section className="hero-band" aria-labelledby="hero-title">
          <div className="container">
            <div className="hero-top">
              <p className="chip">
                <span className="chip-sq" aria-hidden="true" />
                <span className="chip-text">A health claim check, before discharge</span>
              </p>
              <div className="pixel-word" aria-hidden="true">
                <span>Claim</span>
                <span className="px-slash">
                  <i />
                  <i />
                  <i />
                  <i />
                  <i />
                </span>
                <span>Ledger</span>
              </div>
              <div className="hero-by">
                <span>
                  <span className="label">reads</span>the hospital bill and your policy wording
                </span>
                <span>
                  <span className="label">rules</span>IRDAI circular of 29 May 2024
                </span>
              </div>
            </div>
            <div className="hero-grid">
            <div className="hero-copy">
              <h1 id="hero-title">See what insurance won&rsquo;t pay, before discharge.</h1>
              <p className="lead">Add the bill and the policy. Every cut shows its clause.</p>
              <div className="hero-actions">
                <a className="btn btn--primary" href="?case=knee#check">
                  Try the sample bill
                </a>
                <a className="btn" href="?tab=upload#check">
                  Check your own bill
                </a>
              </div>
            </div>

            <figure className="hero-sheet sheet" aria-label="Sample bill checked against a policy wording">
              <div className="sheet-head">
                <h2>Knee replacement, 5 days</h2>
                <span className="num">{formatINR(s.billTotalPaise)}</span>
              </div>
              <div className="table-scroll">
                <table className="ledger ledger-stack">
                  <thead>
                    <tr>
                      <th scope="col">Bill line</th>
                      <th scope="col" className="num">
                        Billed
                      </th>
                      <th scope="col" className="num">
                        Insurer pays
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((r, i) => {
                      const cut = r.payablePaise < r.billedPaise;
                      const c = cut ? cutOrder.indexOf(r.id) : 0;
                      return (
                        <tr
                          key={r.id}
                          className={`${cut ? "cut" : ""} ${r.id === "b1" ? "point" : ""}`}
                          style={{ "--i": i, "--c": c } as CSSProperties}
                        >
                          <td>
                            <div className="desc">{r.description.replace(/ - Deluxe single room, incl\. nursing \(Rs\. 7,500 per day\)/, ", deluxe single")}</div>
                            {cut && (
                              <div className="why">
                                <span className="clause">
                                  {r.notes[0].replace(/ \(List [IV]+\)(:.*)?$/, "")}, {r.refs[0].replace("Annexure I, ", "")}
                                </span>
                              </div>
                            )}
                          </td>
                          <td className="num">
                            <span className="amt">{formatINR(r.billedPaise)}</span>
                          </td>
                          <td className="num payable">{formatINR(r.payablePaise)}</td>
                        </tr>
                      );
                    })}
                    <tr className="total" style={{ "--n": cutOrder.length } as CSSProperties}>
                      <td>All {s.lines.length} lines</td>
                      <td className="num">{formatINR(s.billTotalPaise)}</td>
                      <td className="num">
                        <CountDown from={s.billTotalPaise} to={s.payablePaise} delayMs={totalAtMs} durationMs={1400} />
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
              <figcaption className="sheet-foot">
                <span>
                  {otherLines} more lines in the full check.
                </span>
              </figcaption>
            </figure>
            </div>
          </div>
        </section>

        <section className="section" id="why" aria-labelledby="why-title">
          <div className="container">
            <div className="why-grid">
              <figure className="why-photo">
                <Image
                  src="/why-bill.jpg"
                  width={800}
                  height={1017}
                  sizes="(max-width: 60rem) 100vw, 480px"
                  alt="A phone photo of a printed 18-line hospital bill, made for testing"
                />
                <figcaption>Test bill, phone photo. Live run: 18 of 18 lines, 17 of 17 quotes, payout equal to the hand check.</figcaption>
              </figure>
              <div className="why-copy">
                <h2 id="why-title">A calculator needs clean numbers. Discharge gives you this.</h2>
                <ol className="why-list">
                  <li><b>Reads the mess</b><span>PDF or phone photo, any layout. 57 of 57 lines on our test bills, 11 of 11 on an outside specimen.</span></li>
                  <li><b>Finds the rule</b><span>Which of {STANDARD_ITEMS.length} standard list items, which clause of your wording.</span></li>
                  <li><b>Asks, never guesses</b><span>No day count on the bill? It asks you.</span></li>
                  <li><b>Proves each cut</b><span>Every quote checked word for word. Clauses that disagree: both payouts.</span></li>
                </ol>
                <p className="muted">Then plain code does the arithmetic, exact to the paisa.</p>
              </div>
            </div>
          </div>
        </section>

        <section className="section" id="check" aria-labelledby="check-title">
          <div className="container">
            <div className="section-head">
              <div>
                <h2 id="check-title">Check a bill</h2>
              </div>
              <p className="muted">
                Nothing is stored here. Claude reads the documents through the Anthropic API.
              </p>
            </div>
            <Workbench />
          </div>
        </section>

        <section className="section" aria-labelledby="rights-title">
          <div className="container">
            <div className="rights-card">
              <div className="rights-head">
                <h2 id="rights-title">The insurer has three hours.</h2>
                <div className="px-noise" aria-hidden="true">
                  {NOISE.flatMap((row, y) => [...row].map((t, x) => <i key={`${y}-${x}`} data-t={t} />))}
                </div>
              </div>
              <div className="rights">
                {DISCHARGE_RIGHTS.map((r) => (
                  <div className="right" key={r.ref}>
                    <a className="ref" href={CIRCULAR.url}>{r.ref}</a>
                    <h3>{r.text}</h3>
                  </div>
                ))}
              </div>
            </div>
            <p className="rights-source">
              Source: <a href={CIRCULAR.url}>{CIRCULAR.ref}</a>. If a claim is cut unfairly:{" "}
              {ESCALATION.map((e, i) => (
                <span key={e.step}>
                  {i > 0 && ", then "}
                  {"url" in e ? <a href={e.url}>{e.step}</a> : e.step}
                </span>
              ))}
              .
            </p>
          </div>
        </section>

        <section className="section" id="how" aria-labelledby="how-title">
          <div className="container">
            <div className="section-head">
              <div>
                <h2 id="how-title">The model reads. The rules decide.</h2>
              </div>
              <p className="muted">The model never computes the money.</p>
            </div>
            <div className="flow">
              <ol className="flow-steps" aria-label="How one check runs">
                <li><b>Bill and policy</b><span>PDF, photo or text</span></li>
                <li><b>Claude reads</b><span>lines, terms, exact quotes</span></li>
                <li><b>Asks you</b><span>only if a fact is missing</span></li>
                <li><b>Quote check</b><span>word for word in the policy</span></li>
                <li><b>Engine</b><span>every rupee, in paise</span></li>
                <li><b>Ledger</b><span>each cut with its clause</span></li>
              </ol>
              <div className="flow-track" aria-hidden="true">
                <span className="flow-packet"><i /></span>
                <span className="flow-packet"><i /></span>
                <span className="flow-packet"><i /></span>
              </div>
            </div>
            <div className="method">
              <div>
                <span className="step-no">01</span>
                <h3>Claude reads the documents</h3>
                <p>It lists each bill line and copies each clause word for word.</p>
              </div>
              <div>
                <span className="step-no">02</span>
                <h3>It asks, it does not guess</h3>
                <p>A missing day count or sum insured: it stops and asks you.</p>
              </div>
              <div>
                <span className="step-no">03</span>
                <h3>Code checks every quote</h3>
                <p>A quote not in the policy is flagged.</p>
              </div>
              <div>
                <span className="step-no">04</span>
                <h3>Code computes the settlement</h3>
                <p>
                  {STANDARD_ITEMS.length} standard items, room limits and co-pay, in paise. Test prices against CGHS rates.
                </p>
              </div>
            </div>
          </div>
        </section>

        <section className="section" id="agents" aria-labelledby="agents-title">
          <div className="container">
            <div className="section-head">
              <div>
                <h2 id="agents-title">Call it from your own agent.</h2>
              </div>
              <p className="muted">The same check, as an MCP server. Stateless: a paused check travels in a signed token.</p>
            </div>
            <div className="mcp-grid">
              <pre className="letter mcp-endpoint" tabIndex={0} aria-label="MCP endpoint">{`{
  "mcpServers": {
    "claim-ledger": {
      "type": "http",
      "url": "${SITE_URL}/api/mcp"
    }
  }
}`}</pre>
              <ul className="mcp-tools">
                <li>
                  <code>check_sample_claim</code>
                  <span>Seven sample bills. Free and instant.</span>
                </li>
                <li>
                  <code>check_claim</code>
                  <span>Your bill and policy text. Claude reads; code computes.</span>
                </li>
                <li>
                  <code>continue_claim_check</code>
                  <span>Answer the agent&rsquo;s question with the token it returned.</span>
                </li>
              </ul>
            </div>
          </div>
        </section>
      </main>

      <footer className="footer">
        <div className="container footer-grid">
          <div>
            <p className="wordmark">
              <Mark />
              {BRAND.name}
            </p>
            <p className="muted small" style={{ marginTop: "var(--space-sm)" }}>
              A prediction, not legal advice. The insurer decides.
            </p>
          </div>
          <div>
            <p className="footer-label">Sources</p>
            <ul>
              <li>
                <a href={CIRCULAR.url}>{CIRCULAR.ref}</a>, IRDAI, 29 May 2024
              </li>
              <li>
                <a href={LISTS_SOURCE.url}>Filed wording NIAHLIP21275V022021</a>: lists and knee sample
              </li>
              <li>
                <a href={CGHS_SOURCE.url}>CGHS rates</a>, Office Memorandum of 3 October 2025, effective {CGHS_SOURCE.effective}: price check
              </li>
              <li>Sample bills are invented.</li>
            </ul>
          </div>
        </div>
      </footer>
    </>
  );
}
