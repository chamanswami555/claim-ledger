"use client";

import { useState } from "react";
import { CIRCULAR, DISCHARGE_RIGHTS } from "@/lib/engine/letters";
import { formatINR } from "@/lib/engine/money";
import { CATEGORY_LABEL } from "@/lib/engine/types";
import type { AnalysisResult } from "@/lib/pipeline/analyze";
import { ledgerRows } from "@/lib/view/ledger";

export function Result({ result }: { result: AnalysisResult }) {
  const { settlement: s, summary, roomWhatIf, clauseChecks } = result;
  const rows = ledgerRows(s);
  const verified = clauseChecks.filter((c) => c.verified).length;
  const findings = [...s.findings].sort((a, b) => b.amountPaise - a.amountPaise);

  return (
    <section className="result" aria-labelledby="result-title">
      <h2 id="result-title" className="visually-hidden">
        Result
      </h2>

      <div className="figures">
        <div>
          <div className="figure-label">Hospital bill</div>
          <div className="figure-value">{formatINR(s.billTotalPaise)}</div>
          {s.discountPaise > 0 && (
            <div className="figure-label">
              {formatINR(s.billTotalPaise - s.discountPaise)} after the hospital&rsquo;s discount of {formatINR(s.discountPaise)}
            </div>
          )}
        </div>
        <div>
          <div className="figure-label">Insurer likely pays</div>
          <div className="figure-value">{formatINR(s.payablePaise)}</div>
        </div>
        <div>
          <div className="figure-label">You pay</div>
          <div className="figure-value accent">{formatINR(s.youPayPaise)}</div>
        </div>
      </div>

      {result.totalMismatch && (
        <p className="caution" role="note">
          The bill lines add up to {formatINR(result.totalMismatch.linesPaise)}, but the bill prints a total of {formatINR(result.totalMismatch.printedPaise)}. A line may be misread
          or missing. Check the lines in the ledger against the bill before you rely on the figures.
        </p>
      )}

      {result.unconfirmedTerms.length > 0 && (
        <p className="caution" role="note">
          These figures depend on a policy clause that was not found word for word in the wording: {result.unconfirmedTerms.join(", ")}. Check
          that clause by hand before you rely on the figures.
        </p>
      )}

      {result.wordingConflicts.length > 0 && (
        <div className="conflicts" role="note">
          <h3>The policy wording says two things</h3>
          {result.wordingConflicts.map((c) => (
            <div key={c.head} className="conflict">
              <p>
                <strong>{c.headLabel}.</strong> One clause pays it at the room rate, another leaves it out. The figures above use{" "}
                {c.shownReading === "included" ? c.includeClause.ref : c.excludeClause.ref}.
              </p>
              <div className="conflict-pair">
                <figure>
                  <blockquote className="quote">{c.includeClause.quote}</blockquote>
                  <figcaption className="small muted">
                    {c.includeClause.ref}: insurer pays <span className="num">{formatINR(c.payableIfIncludedPaise)}</span>
                  </figcaption>
                </figure>
                <figure>
                  <blockquote className="quote">{c.excludeClause.quote}</blockquote>
                  <figcaption className="small muted">
                    {c.excludeClause.ref}: insurer pays <span className="num">{formatINR(c.payableIfExcludedPaise)}</span>
                  </figcaption>
                </figure>
              </div>
            </div>
          ))}
          <p className="small muted">
            Both quotes were found word for word in the wording.
            {result.wordingConflicts.some((c) => c.shownReading === "included") && " The letter to the insurer below asks for the reading that pays."}
          </p>
        </div>
      )}

      {(roomWhatIf || s.removablePaise > 0) && (
        <div className="callout">
          {roomWhatIf ? (
            <>
              <span className="num">{formatINR(roomWhatIf.costOfRoomPaise)}</span>
              <p>
                is what the room choice costs. The room was {formatINR(s.room!.actualPerDayPaise)} a day; the policy pays{" "}
                {formatINR(s.room!.eligiblePerDayPaise)}. With a room inside the limit you would pay {formatINR(roomWhatIf.youPayPaise)}. If the
                patient is still admitted, ask about moving to an eligible room.
              </p>
            </>
          ) : (
            <>
              <span className="num">{formatINR(s.removablePaise)}</span>
              <p>
                can come off the bill. The policy treats these items as part of the room, procedure or treatment charge, so the hospital
                should not bill them separately. Ask the billing desk before discharge; the letter below lists them.
              </p>
            </>
          )}
        </div>
      )}

      <div>
        <p className="summary">{summary.text}</p>
        <p className="provenance">
          {summary.source === "model"
            ? `Written by Claude. ${summary.check.checked} numbers in it were checked against the engine: all match.`
            : "Written by code from the engine result."}
          {result.models.length ? ` Model: ${result.models.join(", ")}.` : ""}
          {summary.note ? ` ${summary.note}` : ""} {result.aiUsed ? "" : "This run used hand-labelled sample data, not the AI reading."}
          {result.answers.length ? ` Based on your answers: ${result.answers.join(" ")}` : ""}
        </p>
      </div>

      <div className="sheet">
        <div className="sheet-head">
          <h3>{result.bill.hospital ?? "Hospital bill"}, line by line</h3>
          <span className="muted small">{result.policyLabel}</span>
        </div>
        <div className="table-scroll">
          <table className="ledger ledger-stack">
            <thead>
              <tr>
                <th scope="col">Bill line</th>
                <th scope="col" className="hide-narrow">
                  Head
                </th>
                <th scope="col" className="num">
                  Billed
                </th>
                <th scope="col" className="num">
                  Insurer pays
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => {
                const line = s.lines.find((l) => l.line.id === r.id)!.line;
                const cut = r.payablePaise < r.billedPaise;
                return (
                  <tr key={r.id} className={cut ? "cut" : ""}>
                    <td>
                      <div className="desc">{r.description}</div>
                      {cut && (
                        <div className="why">
                          {r.notes.map((n, i) => (
                            <span key={i}>
                              {i > 0 && "; "}
                              {n}, {r.refs[i]}
                            </span>
                          ))}
                        </div>
                      )}
                    </td>
                    <td className="hide-narrow muted">{CATEGORY_LABEL[line.category]}</td>
                    <td className="num">{formatINR(r.billedPaise)}</td>
                    <td className="num payable">{formatINR(r.payablePaise)}</td>
                  </tr>
                );
              })}
              <tr className="total">
                <td>Admissible before claim-level terms</td>
                <td className="hide-narrow" />
                <td className="num">{formatINR(s.billTotalPaise)}</td>
                <td className="num">{formatINR(rows.reduce((t, r) => t + r.payablePaise, 0))}</td>
              </tr>
            </tbody>
          </table>
        </div>
        <div className="sheet-foot">
          <span>Claim-level terms (deductible, co-pay, sum insured) are in the deductions below.</span>
          <span>{s.findings.length} deductions</span>
        </div>
      </div>

      <div>
        <div className="block-head">
          <h3>Every deduction, with its clause</h3>
          <span className="muted small">Open one to see the working.</span>
        </div>
        <div className="findings">
          {findings.map((f, i) => (
            <details className="finding" key={`${f.code}-${i}`}>
              <summary>
                <span>
                  <span className="finding-title">{f.title}</span>
                  <br />
                  <span className="finding-meta">
                    {f.citation.ref}
                    {f.remedy === "ask_hospital_to_remove" ? ". Ask the hospital to remove it." : ""}
                  </span>
                </span>
                <span className="num">{formatINR(f.amountPaise)}</span>
              </summary>
              <div className="finding-body">
                <p>{f.explanation}</p>
                {f.citation.quote && <blockquote className="quote">{f.citation.quote}</blockquote>}
                <p className="working">{f.working}</p>
                <p className="working">Source: {f.citation.source}</p>
              </div>
            </details>
          ))}
        </div>
      </div>

      {result.priceCheck.flags.length > 0 && (
        <div>
          <div className="block-head">
            <h3>Prices to ask about</h3>
            <span className="muted small">Compared with CGHS rates. This does not change the payout.</span>
          </div>
          <div className="table-scroll">
            <table className="ledger">
              <thead>
                <tr>
                  <th scope="col">Bill line</th>
                  <th scope="col" className="num">
                    Charged each
                  </th>
                  <th scope="col" className="num">
                    Highest CGHS rate
                  </th>
                  <th scope="col" className="num">
                    Times
                  </th>
                </tr>
              </thead>
              <tbody>
                {result.priceCheck.flags.map((f) => (
                  <tr key={f.lineId}>
                    <td>
                      <div className="desc">{f.description}</div>
                      <div className="why">
                        {f.cghs.code}, {f.cghs.name}
                        {f.quantity > 1 ? `. ${f.quantity} ${f.cghs.unit}s on the bill` : ""}
                      </div>
                    </td>
                    <td className="num">{formatINR(f.perUnitPaise)}</td>
                    <td className="num">{formatINR(f.cghs.rupees * 100)}</td>
                    <td className="num">{f.times}x</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="provenance">
            CGHS is the central government health scheme. Its rates bind CGHS hospitals, not every private hospital, so a higher price is not
            wrong by itself. Each line shown costs more than {result.priceCheck.factor} times the highest CGHS rate for it ({result.priceCheck.source.basis}). Ask the billing desk to explain it. Source: {result.priceCheck.source.ref}, effective {result.priceCheck.source.effective}.
          </p>
        </div>
      )}

      <div className="two-col">
        <div>
          <div className="block-head">
            <h3>Quote check</h3>
            <span className="muted small">
              {verified} of {clauseChecks.length} found word for word
            </span>
          </div>
          <table className="ledger">
            <thead>
              <tr>
                <th scope="col">Term</th>
                <th scope="col">Clause</th>
                <th scope="col">In the wording</th>
              </tr>
            </thead>
            <tbody>
              {clauseChecks.map((c) => (
                <tr key={`${c.term}-${c.ref}`}>
                  <td className="desc">{c.term}</td>
                  <td className="muted">{c.ref}</td>
                  <td className={c.verified ? "status-ok" : "status-bad"}>{c.verified ? "Found" : "Not found: check by hand"}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {s.warnings.length > 0 && (
            <ul className="small muted" style={{ marginTop: "var(--space-md)" }}>
              {s.warnings.map((w) => (
                <li key={w}>{w}</li>
              ))}
            </ul>
          )}
        </div>
        <div>
          {result.hospitalLetter ? (
            <LetterBlock title="Letter to the billing desk" text={result.hospitalLetter} />
          ) : (
            <p className="muted">No items for the hospital to remove.</p>
          )}
          {result.insurerLetter && (
            <div className="letter-gap">
              <LetterBlock title="Letter to the insurer" text={result.insurerLetter} />
            </div>
          )}
          <div className="rights-quoted">
            <h4>At discharge, show these</h4>
            {DISCHARGE_RIGHTS.map((r) => (
              <figure key={r.ref}>
                <blockquote className="quote">{r.quote}</blockquote>
                <figcaption className="small muted">
                  {r.ref}, <a href={CIRCULAR.url}>{CIRCULAR.ref}</a>
                </figcaption>
              </figure>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}

function LetterBlock({ title, text }: { title: string; text: string }) {
  const [copied, setCopied] = useState<"idle" | "done" | "failed">("idle");
  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setCopied("done");
    } catch {
      setCopied("failed");
    }
  }
  return (
    <>
      <div className="block-head">
        <h3>{title}</h3>
        <button type="button" className="btn btn--small" onClick={copy}>
          {copied === "done" ? "Copied" : copied === "failed" ? "Copy failed: select the text" : "Copy letter"}
        </button>
      </div>
      <pre className="letter" tabIndex={0} aria-label={`${title}, text`}>
        {text}
      </pre>
    </>
  );
}
