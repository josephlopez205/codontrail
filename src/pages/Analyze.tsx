import { useEffect, useState, type ReactNode } from "react";
import { hasResult, reached, STEP_NAMES, STEPS, type Step } from "../core/analysis";
import { exportZip } from "../core/exports";
import { useStore } from "../core/store";
import { go, Link, usePath, useTitle } from "../router";
import { AlignStep, CheckStep, ImportStep, ReviewStep } from "../steps/Prepare";
import { ResultsStep, TestStep, TreeStep } from "../steps/Finish";

export function Analyze() {
  const { doc, log, ready, saveFailed } = useStore(), path = usePath();
  const wanted = path.split("/")[2] as Step | undefined, max = reached(doc);
  const at = STEPS.indexOf(wanted as Step), index = at < 0 ? 0 : Math.min(at, max), step = STEPS[index];
  useEffect(() => { if (ready && wanted !== step) go(`/analyze/${step}`, true); }, [ready, wanted, step]);
  useTitle(`${STEP_NAMES[step]} | CodonTrail`);
  if (!ready) return <main className="page" aria-busy="true" />;
  const Page = { import: ImportStep, check: CheckStep, align: AlignStep, review: ReviewStep, tree: TreeStep, test: TestStep, results: ResultsStep }[step];
  const opened = hasResult(doc) && !doc.seqs.length;
  return <>
    <nav aria-label="Steps"><ol className="trail">{STEPS.map((s, i) => {
      const state = i === index ? "here" : i < max || (i === max && i < index) ? "done" : "", can = i <= max && !(opened && i > 0 && i < 6);
      return <li key={s} className={opened && i < 6 ? "" : state}>{can && i !== index ? <Link to={`/analyze/${s}`}>{STEP_NAMES[s]}</Link> : <span aria-current={i === index ? "step" : undefined}>{STEP_NAMES[s]}</span>}</li>;
    })}</ol></nav>
    <p className="step-count">Step {index + 1} of 7</p>
    <main className="steps" key={step}><Page /></main>
    {saveFailed && <p className="small muted center">This browser couldn't save your progress. Export your work before closing the tab.</p>}
    {!!log.length && <aside className="log"><details><summary>Change log ({log.length})</summary>
      <ol>{log.map((l, i) => <li key={i}><time dateTime={l.time}>{new Date(l.time).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</time> {l.text}</li>)}</ol>
      <button className="btn" onClick={() => exportZip(doc, log)}>Download everything so far</button></details></aside>}
  </>;
}

/** The same place on every step: back, undo, then one main button and why it is off. */
export function StepFoot({ back, next, blocked, children }: { back?: Step; next?: { label: string; to?: Step; onClick?: () => void }; blocked?: string | null; children?: ReactNode }) {
  const { canUndo, undo } = useStore();
  return <div className="step-foot">
    <div className="row">{back && <Link className="btn quiet" to={`/analyze/${back}`}>Back</Link>}{canUndo && <button className="btn quiet" onClick={undo}>Undo last change</button>}</div>
    <div className="row end">{blocked && <span className="small" id="blocked">{blocked}</span>}{children}
      {next && <button className="btn primary" disabled={!!blocked} aria-describedby={blocked ? "blocked" : undefined} onClick={() => { next.onClick?.(); if (next.to) go(`/analyze/${next.to}`); }}>{next.label}</button>}</div>
  </div>;
}
/** Runs one tool at a time and stops it when the user leaves the step. */
export function useRun() {
  const [cancel, setCancel] = useState<{ stop: () => void } | null>(null), [error, setError] = useState("");
  useEffect(() => () => cancel?.stop(), [cancel]);
  return { busy: !!cancel, error, setError, begin: (stop: () => void) => { setError(""); setCancel({ stop }); }, end: () => setCancel(null), stop: () => cancel?.stop() };
}
