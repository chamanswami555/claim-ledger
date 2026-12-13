"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { AgentEvent, AnalysisResult, StepId, StepStatus } from "@/lib/pipeline/analyze";
import type { Question } from "@/lib/pipeline/questions";
import { Result } from "./Result";

const MAX_FILE_BYTES = 4 * 1024 * 1024;
const MAX_TOTAL_BYTES = 4_400_000;

const CASES = [
  { id: "knee", title: "Knee replacement, deluxe room", story: "Rs. 7,500 room, Rs. 3,000 limit. Real filed wording." },
  { id: "dengue", title: "Dengue, 4 days", story: "Many small lines that should not be billed." },
  { id: "cataract", title: "Cataract surgery, day care", story: "A per-eye sub-limit decides the payout." },
  { id: "typhoid", title: "Typhoid, days not on the bill", story: "The agent asks for the day count before it computes." },
  { id: "pneumonia", title: "Pneumonia, two clauses disagree", story: "Two clauses say different things. See both payouts." },
  { id: "chemo", title: "Chemotherapy, a real bill", story: "Names removed. A cancer drug capped at Rs. 1 lakh." },
  { id: "specimen", title: "Appendix surgery, outside bill", story: "A software maker's sample bill, with a discount." },
] as const;
type CaseId = (typeof CASES)[number]["id"];

const STEP_ORDER: StepId[] = ["bill", "policy", "ask", "quotes", "lists", "prices", "money", "wording", "whatif", "summary"];
const STATE_LABEL: Record<StepStatus, string> = { running: "Working", done: "Done", skipped: "Loaded", warn: "Check", error: "Failed" };

interface StepView {
  id: StepId;
  status: StepStatus;
  title: string;
  detail?: string;
}

type Phase =
  | { kind: "idle" }
  | { kind: "running" }
  | { kind: "error"; message: string }
  | { kind: "asking"; questions: Question[]; token: string }
  | { kind: "done" };

export function Workbench() {
  const [tab, setTab] = useState<"samples" | "upload">("samples");
  const [caseId, setCaseId] = useState<CaseId>("knee");
  const [live, setLive] = useState(false);
  const [noWording, setNoWording] = useState(false);
  const [steps, setSteps] = useState<StepView[]>([]);
  const [phase, setPhase] = useState<Phase>({ kind: "idle" });
  const [result, setResult] = useState<AnalysisResult | null>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const resultRef = useRef<HTMLDivElement>(null);
  const abortRef = useRef<AbortController | null>(null);

  const run = useCallback(async (body: { kind: "json"; payload: unknown } | { kind: "form"; form: FormData }, keepSteps = false) => {
    abortRef.current?.abort();
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    if (!keepSteps) setSteps([]);
    setResult(null);
    setPhase({ kind: "running" });
    try {
      const res = await fetch("/api/analyze", {
        method: "POST",
        signal: ctrl.signal,
        ...(body.kind === "json"
          ? { headers: { "content-type": "application/json" }, body: JSON.stringify(body.payload) }
          : { body: body.form }),
      });
      if (!res.ok || !res.body) {
        const msg = await res.json().then((j: { error?: string }) => j.error).catch(() => null);
        setPhase({ kind: "error", message: msg ?? `The server answered ${res.status}.` });
        return;
      }
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      let finished = false;
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        let nl: number;
        while ((nl = buffer.indexOf("\n")) >= 0) {
          const line = buffer.slice(0, nl).trim();
          buffer = buffer.slice(nl + 1);
          if (!line) continue;
          const e = JSON.parse(line) as AgentEvent;
          if (e.type === "step") {
            setSteps((prev) => {
              const next = prev.filter((s) => s.id !== e.id);
              next.push({ id: e.id, status: e.status, title: e.title, detail: e.detail });
              return next.sort((a, b) => STEP_ORDER.indexOf(a.id) - STEP_ORDER.indexOf(b.id));
            });
          } else if (e.type === "question") {
            finished = true;
            setPhase({ kind: "asking", questions: e.questions, token: e.token });
          } else if (e.type === "result") {
            finished = true;
            setResult(e.result);
            setPhase({ kind: "done" });
          } else {
            finished = true;
            setPhase({ kind: "error", message: e.message });
          }
        }
      }
      if (!finished) setPhase({ kind: "error", message: "The connection closed before the check finished. Try again." });
    } catch (err) {
      if ((err as Error).name === "AbortError") return;
      setPhase({ kind: "error", message: "The server could not be reached. Check the connection and try again." });
    }
  }, []);

  const runSample = useCallback((id: CaseId, withAi: boolean) => run({ kind: "json", payload: { sampleId: id, live: withAi } }), [run]);

  // Deep links: /?case=knee#check runs a sample; /?tab=upload#check opens the upload form.
  useEffect(() => {
    const t = window.setTimeout(() => {
      const params = new URLSearchParams(window.location.search);
      const c = params.get("case");
      if (params.get("tab") === "upload") setTab("upload");
      else if (c && CASES.some((x) => x.id === c)) {
        setCaseId(c as CaseId);
        void runSample(c as CaseId, false);
      }
    }, 0);
    return () => window.clearTimeout(t);
  }, [runSample]);

  useEffect(() => {
    if (phase.kind === "done") resultRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [phase.kind]);

  function selectTab(next: "samples" | "upload") {
    setTab(next);
    const url = new URL(window.location.href);
    url.searchParams.delete("case");
    if (next === "upload") url.searchParams.set("tab", "upload");
    else url.searchParams.delete("tab");
    window.history.replaceState(null, "", url);
  }

  function onSubmitUpload(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    let total = 0;
    for (const k of ["billFile", "policyFile"]) {
      const f = form.get(k);
      if (!(f instanceof File)) continue;
      if (f.size === 0) {
        form.delete(k);
        continue;
      }
      if (f.size > MAX_FILE_BYTES) {
        setPhase({ kind: "error", message: `The ${k === "billFile" ? "bill" : "policy"} file is larger than 4 MB. Use a smaller photo or paste the text.` });
        return;
      }
      total += f.size;
    }
    // The host refuses a request above about 4.5 MB before the app can answer, so check the total here.
    if (total > MAX_TOTAL_BYTES) {
      setPhase({ kind: "error", message: "Together the two files must be under 4.4 MB. Use smaller photos, or paste the policy text instead of the file." });
      return;
    }
    void run({ kind: "form", form });
  }

  function onSubmitAnswers(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (phase.kind !== "asking") return;
    const form = new FormData(e.currentTarget);
    const answers: Record<string, number> = {};
    for (const q of phase.questions) answers[q.id] = Number(String(form.get(q.id) ?? "").replace(/[, ]/g, ""));
    void run({ kind: "json", payload: { resume: phase.token, answers } }, true);
  }

  const busy = phase.kind === "running";

  return (
    <div>
      <div className="tabs" role="tablist" aria-label="Choose what to check">
        <button type="button" role="tab" id="tab-samples" aria-selected={tab === "samples"} aria-controls="panel-samples" className="tab" onClick={() => selectTab("samples")}>
          Sample bills
        </button>
        <button type="button" role="tab" id="tab-upload" aria-selected={tab === "upload"} aria-controls="panel-upload" className="tab" onClick={() => selectTab("upload")}>
          Your documents
        </button>
      </div>

      <div className="bench">
        <div className="bench-input">
          {tab === "samples" ? (
            <div role="tabpanel" id="panel-samples" aria-labelledby="tab-samples" className="bench-input">
              <fieldset className="cases" style={{ border: 0, padding: 0, margin: 0 }}>
                <legend className="visually-hidden">Sample case</legend>
                {CASES.map((c) => (
                  <label className="case" key={c.id}>
                    <input type="radio" name="case" value={c.id} checked={caseId === c.id} onChange={() => setCaseId(c.id)} />
                    <span>
                      <span className="case-title">{c.title}</span>
                      <br />
                      <span className="case-story">{c.story}</span>
                    </span>
                  </label>
                ))}
              </fieldset>
              <label className="toggle">
                <input type="checkbox" checked={live} onChange={(e) => setLive(e.target.checked)} />
                <span>
                  Let the AI read the sample documents live
                  <br />
                  <span className="muted small">About a minute. Off: instant, hand-labelled data.</span>
                </span>
              </label>
              <div>
                <button type="button" className="btn btn--primary" onClick={() => runSample(caseId, live)} disabled={busy} aria-busy={busy}>
                  {busy ? "Checking" : "Check this bill"}
                </button>
              </div>
            </div>
          ) : (
            <form role="tabpanel" id="panel-upload" aria-labelledby="tab-upload" ref={formRef} className="bench-input" onSubmit={onSubmitUpload}>
              <div className="field">
                <label className="field-label" htmlFor="billFile">
                  1. Itemised hospital bill
                </label>
                <input className="file" id="billFile" name="billFile" type="file" accept="application/pdf,image/png,image/jpeg,image/webp" />
                <span className="field-hint">PDF or photo, up to 4 MB. Or paste the text below.</span>
                <textarea className="textarea" name="billText" aria-label="Bill text" placeholder="Paste the bill lines here if you have no file." />
              </div>
              <div className="field">
                <label className="field-label" htmlFor={noWording ? undefined : "policyFile"}>
                  2. Policy wording
                </label>
                {!noWording && (
                  <>
                    <input className="file" id="policyFile" name="policyFile" type="file" accept="application/pdf,image/png,image/jpeg,image/webp" />
                    <span className="field-hint">The full wording PDF, not the schedule. A PDF with text lets us check every quote.</span>
                    <textarea className="textarea" name="policyText" aria-label="Policy text" placeholder="Or paste the wording text." />
                  </>
                )}
                <label className="toggle">
                  <input type="checkbox" name="policyChoice" value="public" checked={noWording} onChange={(e) => setNoWording(e.target.checked)} />
                  <span>
                    I only have the bill
                    <br />
                    <span className="muted small">Check it against a public filed wording for now. Your own policy can differ.</span>
                  </span>
                </label>
              </div>
              <div className="field">
                <label className="field-label" htmlFor="sumInsured">
                  3. Sum insured still available, in rupees
                </label>
                <input className="input" id="sumInsured" name="sumInsured" inputMode="numeric" autoComplete="off" placeholder="For example 500000" />
                <span className="field-hint">{noWording ? "From your policy card or schedule. Leave empty and the agent asks." : "Leave empty if the wording states it."}</span>
              </div>
              <div>
                <button type="submit" className="btn btn--primary" disabled={busy} aria-busy={busy}>
                  {busy ? "Checking" : "Check my bill"}
                </button>
              </div>
            </form>
          )}
        </div>

        <div className="bench-trace" aria-live="polite">
          <div className="block-head">
            <h3>What the agent is doing</h3>
          </div>
          {phase.kind === "idle" && steps.length === 0 && (
            <div className="empty">
              <p>Start a check to see each step as it runs.</p>
            </div>
          )}
          {(steps.length > 0 || busy) && (
            <ol className="trace">
              {steps.map((s) => (
                <li className="step" key={s.id} data-status={s.status}>
                  <span className="step-state">{s.id === "ask" && s.status === "warn" ? "Asking" : STATE_LABEL[s.status]}</span>
                  <span>
                    <span className="step-title">{s.title}</span>
                    {s.detail && <span className="step-detail"> {s.detail}</span>}
                  </span>
                </li>
              ))}
              {busy && (
                <li className="step" data-status="running">
                  <span className="step-state">Working</span>
                  <span className="skeleton" aria-hidden="true" />
                </li>
              )}
            </ol>
          )}
          {phase.kind === "asking" && (
            <form className="ask-card" onSubmit={onSubmitAnswers} aria-labelledby="ask-title">
              <h4 id="ask-title">The agent needs {phase.questions.length === 1 ? "one answer" : `${phase.questions.length} answers`} from you</h4>
              <p className="muted small">It will not guess a fact that changes the money. Your answer goes into the check; the documents are not read again.</p>
              {phase.questions.map((q) => (
                <div className="field" key={q.id}>
                  <label className="field-label" htmlFor={`q-${q.id}`}>
                    {q.label}
                  </label>
                  <input
                    className="input"
                    id={`q-${q.id}`}
                    name={q.id}
                    inputMode="numeric"
                    autoComplete="off"
                    required
                    pattern={q.kind === "days" ? "[0-9]{1,3}" : "[0-9, ]{1,13}"}
                    placeholder={q.kind === "days" ? "For example 4" : "For example 500000"}
                  />
                </div>
              ))}
              <div>
                <button type="submit" className="btn btn--primary">
                  Continue the check
                </button>
              </div>
            </form>
          )}
          {phase.kind === "error" && (
            <div className="error-box" role="alert">
              <p>{phase.message}</p>
              <p className="muted small">No figures are shown when a step fails, so nothing on screen is a guess.</p>
            </div>
          )}
        </div>
      </div>

      <div ref={resultRef} style={{ scrollMarginTop: "var(--space-lg)" }}>
        {result && <Result result={result} />}
      </div>
    </div>
  );
}
