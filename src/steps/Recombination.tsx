import { useMemo } from "react";
import { activeRows } from "../core/analysis";
import { runGard } from "../core/engine";
import { parseGard, recombinationText } from "../core/recombination";
import { EXAMPLES, isPristineExample, savedExampleGard, type Example } from "../core/start";
import { useStore } from "../core/store";
import { go } from "../router";
import { Notice } from "../ui/bits";
import { duration, gardEstimate, message, roughTime, type useTest } from "./useTest";

/** What is known about recombination, in the same words on every page. */
export function RecombinationNote({ offer }: { offer?: boolean }) {
  const { doc } = useStore(), t = recombinationText(doc);
  return <Notice level={t.level} title={t.title} actions={offer && !doc.recombination && !!doc.seqs.length && <button className="btn" onClick={() => go("/analyze/test")}>Check it on the Test step</button>}><p>{t.text}</p></Notice>;
}
/** The check itself, on the Test step. */
export function RecombinationPanel({ test }: { test: ReturnType<typeof useTest> }) {
  const { doc, edit } = useStore(), rows = useMemo(() => activeRows(doc), [doc]), guess = useMemo(() => gardEstimate(rows, new Set(doc.masked)), [rows, doc.masked]), saved = isPristineExample(doc) && EXAMPLES[doc.example as Example].gard;
  if (test.run.busy) return <section className="panel"><p className="muted">Checking for recombination</p>{test.view}</section>;
  if (doc.recombination) return <RecombinationNote />;
  const check = async () => {
    const r = await test.start((on) => runGard(rows, new Set(doc.masked), on), parseGard, "First it tries every place for one breakpoint. If that helps, it looks for more."); if (!r) return;
    const recombination = { ...r, date: new Date().toISOString().slice(0, 10) };
    edit("test", `Checked for recombination with ${r.parsed.method}. ${recombinationText({ recombination }).title}. It took ${duration(r.seconds)}.`, () => ({ recombination }));
  };
  const open = async () => { try { const recombination = await savedExampleGard(doc.example as Example); edit("test", "Opened the saved recombination check for this example.", () => ({ recombination })); } catch (e) { test.run.setError(message(e)); } };
  return <section className="panel"><h2>Check for recombination first</h2>
    <p>If parts of this gene have different histories, every test here can report false signals. This matters most for viruses, bacteria and immune genes. The check compares trees along the gene.</p>
    {test.run.error && <Notice level="stop" live title="The check didn't finish"><p>{test.run.error} Your alignment and tree are safe.</p></Notice>}
    <div className="row"><button className="btn" onClick={check}>Check for recombination</button>{saved && <button className="btn quiet" onClick={open}>Open the saved check</button>}<span className="small muted">Rough time: {roughTime(guess)}, or longer if it finds breakpoints. You can skip this, but your report will say so.</span></div></section>;
}
