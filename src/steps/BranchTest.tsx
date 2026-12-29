import { useMemo, useState } from "react";
import { branchTree, type Doc } from "../core/analysis";
import { BRANCH_P, branchCaveats, branchFindings, branchName, inner, isHit, runNames, testedOf, type Branch, type BranchRun } from "../core/branches";
import { exportZip } from "../core/exports";
import { tips, type Node } from "../core/tree";
import { useStore } from "../core/store";
import { StepFoot } from "../pages/Analyze";
import { go } from "../router";
import { Notice, plural, StepHead } from "../ui/bits";
import { formatP, sayP } from "../ui/SitePlot";
import { BranchTree } from "../ui/TreeView";
import { MethodsPanel } from "./Methods";

/** What the user has marked on the Test step. It outlives the step, but not the page. */
export const plan: { question: "sites" | "branches"; all: boolean; keys: string[] } = { question: "sites", all: false, keys: [] };
/** The same key for a branch even if the tree is rebuilt: the sequences on its far side. */
const keyOf = (n: Node) => tips(n).map((t) => t.label).sort().join(" ");
export const chosenNames = (tree: Node | null, keys: string[]) => (tree ? inner(tree).filter((n) => keys.includes(keyOf(n))).map((n) => n.label) : []);
const rowName = (d: Doc) => { const m = new Map((d.rows ?? []).map((r) => [r.id, r.name])); return (l: string) => m.get(l) ?? l; };

export function BranchChooser({ all, setAll, keys, setKeys }: { all: boolean; setAll: (v: boolean) => void; keys: string[]; setKeys: (k: string[]) => void }) {
  const { doc } = useStore(), root = useMemo(() => branchTree(doc), [doc]), nameOf = rowName(doc), [last, setLast] = useState<Node | null>(null);
  if (!root) return null;
  const nodes = inner(root), chosen = nodes.filter((n) => keys.includes(keyOf(n))), title = (n: Node) => branchName(n, nameOf);
  const toggle = (n: Node) => { const k = keyOf(n), on = keys.includes(k); setKeys(on ? keys.filter((x) => x !== k) : [...keys, k]); setLast(on ? null : n); };
  const group = last ? inner(last).filter((n) => !keys.includes(keyOf(n))) : [];
  return <section className="panel"><fieldset><legend>Which branches do you want to test?</legend>
      <label className="option"><input type="radio" name="branches" checked={!all} onChange={() => setAll(false)} /><span><strong>Branches I choose</strong><br /><span className="muted">Best when you have a question, such as “did this gene change when leaf-eating evolved?” Fewer branches give a stronger test.</span></span></label>
      <label className="option"><input type="radio" name="branches" checked={all} onChange={() => setAll(true)} /><span><strong>Every branch</strong><br /><span className="muted">A search without a question in mind. Real signals are harder to find, because {nodes.length} tests need a stricter cut-off.</span></span></label></fieldset>
    {!all && <><p>Select a branch to mark it. A branch stands for the changes that happened between two splits, or on the way to one species.</p>
      <BranchTree mode="choose" root={root} nameOf={nameOf} titleOf={title} unit={doc.treeSource === "fasttree" ? "substitutions per site" : "branch length"} onPick={toggle} look={(n) => ({ state: keys.includes(keyOf(n)) ? "on" : "off" })} />
      <div role="status"><p><strong>{chosen.length ? `${plural(chosen.length, "branch", "branches")} chosen` : "No branches chosen yet"}</strong></p>{!!chosen.length && <ul className="notes">{chosen.slice(0, 8).map((n) => <li key={n.label}>{title(n)}</li>)}{chosen.length > 8 && <li>and {chosen.length - 8} more</li>}</ul>}</div>
      <div className="row">{!!group.length && <button className="btn" onClick={() => setKeys([...keys, ...group.map(keyOf)])}>Add the {plural(group.length, "branch", "branches")} beyond it</button>}{!!chosen.length && <button className="btn quiet" onClick={() => { setKeys([]); setLast(null); }}>Clear the choice</button>}</div></>}
  </section>;
}

export function BranchResults() {
  const { doc, log } = useStore(), runs = doc.branchRuns, [at, setAt] = useState(runs.length - 1), run = runs[Math.min(at, runs.length - 1)];
  const view = useMemo(() => runNames(run), [run]), by = useMemo(() => new Map(run.parsed.branches.map((b) => [b.name, b])), [run]), s = run.settings;
  const tested = useMemo(() => testedOf(run).sort((a, b) => a.corrected! - b.corrected! || a.p! - b.p!), [run]);
  const [picked, setPicked] = useState<string | null>(null), selected = picked && by.has(picked) ? picked : tested[0].name, current = by.get(selected)!;
  return <>
    <StepHead title={branchFindings(run)}>{run.parsed.method}, corrected p ≤ {BRANCH_P}. HyPhy {run.parsed.hyphy}. {plural(run.parsed.sequences, "sequence")}, {plural(run.parsed.codons, "codon")}{s.masked ? `, ${s.masked} masked` : ""}.{s.origin === "example" ? " Saved example result." : ""}</StepHead>
    {runs.length > 1 && <div className="field"><label htmlFor="run">You ran this test {runs.length} times. Report all of them.</label><select id="run" value={at} onChange={(e) => { setAt(Number(e.target.value)); setPicked(null); }}>{runs.map((r, i) => <option key={i} value={i}>Run {i + 1}: {r.all ? "every branch" : plural(testedOf(r).length, "chosen branch", "chosen branches")}</option>)}</select></div>}
    <div className="two"><section className="panel">
      <ResultTree run={run} selected={selected} onSelect={setPicked} />
      <Legend /><BranchCard b={current} title={view.of.get(selected) ?? selected} />
    </section><section className="stack">
        <Notice level="caution" title="Recombination was not checked."><p>Recombination can produce false signals of selection.</p></Notice>
        <div className="panel"><h2>Before you report this</h2><ul className="notes">{branchCaveats(run).map((c) => <li key={c}>{c}</li>)}</ul></div>
        <div className="row"><button className="btn primary" onClick={() => exportZip(doc, log)}>Download everything</button><button className="btn" onClick={() => go("/analyze/report")}>Printable report</button></div>
        <p className="small muted">The download holds the alignment, tree, every HyPhy result, tables, methods text and change log.</p></section></div>
    <section className="panel"><h2>Tested branches</h2><BranchTable run={run} onSelect={setPicked} selected={selected} /></section>
    <MethodsPanel />
    <StepFoot back={doc.seqs.length ? "test" : undefined}>{!doc.seqs.length && <button className="btn quiet" onClick={() => go("/analyze/import")}>Start a new analysis</button>}</StepFoot>
  </>;
}
const omega = (b: Branch) => (b.omega > 1000 ? ">1000" : b.omega.toFixed(2));
export function ResultTree({ run, selected, onSelect }: { run: BranchRun; selected?: string | null; onSelect?: (name: string) => void }) {
  const view = useMemo(() => runNames(run), [run]), by = new Map(run.parsed.branches.map((b) => [b.name, b]));
  return <BranchTree mode="result" root={view.root} nameOf={view.tip} titleOf={(n) => view.of.get(n.label) ?? n.label} unit="branch length" selected={selected} onPick={onSelect && ((n) => { if (by.has(n.label)) onSelect(n.label); })}
    look={(n) => { const b = by.get(n.label); return !b?.tested ? { state: "off", note: "not tested" } : isHit(b) ? { state: "hit", note: `evidence of selection, corrected ${sayP(b.corrected!)}` } : { state: "on", note: `no clear evidence, corrected ${sayP(b.corrected!)}` }; }} />;
}
const LOOKS = [["hit", "Evidence of selection"], ["on", "Tested, no clear evidence"], ["off", "Not tested"]];
export const Legend = () => <ul className="branch-key">{LOOKS.map(([k, t]) => <li key={k}><svg className={`branch ${k}`} width="34" height="12" aria-hidden="true"><path d="M2 6H32" /></svg>{t}</li>)}</ul>;
function BranchCard({ b, title }: { b: Branch; title: string }) {
  const n = Math.round(b.share * 100);
  return <p className="site-card" aria-live="polite"><strong>{title}{b.tested ? `, corrected ${sayP(b.corrected!)}` : ""}.</strong> {!b.tested ? "This branch wasn't tested." : isHit(b) ? `Evidence consistent with episodic selection, at an estimated ${n < 1 ? "less than 1" : n}% of the sites.` : "No clear evidence of episodic selection on this branch."}</p>;
}
export function BranchTable({ run, onSelect, selected }: { run: BranchRun; onSelect?: (name: string) => void; selected?: string }) {
  const { of } = runNames(run), rows = testedOf(run).sort((a, b) => a.corrected! - b.corrected! || a.p! - b.p!), [count, setCount] = useState(25), shown = onSelect ? rows.slice(0, count) : rows;
  return <><div className="scroll" tabIndex={onSelect ? 0 : undefined} role="region" aria-label="Tested branches"><table><thead><tr><th>Branch</th><th className="num">Corrected p</th><th className="num">p before correction</th><th className="num">Highest dN/dS</th><th className="num">Share of sites</th><th>Evidence</th></tr></thead><tbody>
    {shown.map((b) => <tr key={b.name} className={b.name === selected ? "on" : ""}><td>{onSelect ? <button className="link" onClick={() => onSelect(b.name)}>{of.get(b.name) ?? b.name}</button> : of.get(b.name) ?? b.name}</td><td className="num">{formatP(b.corrected!)}</td><td className="num">{formatP(b.p!)}</td><td className="num">{omega(b)}</td><td className="num">{Math.round(b.share * 100)}%</td><td>{isHit(b) ? <span className="tag ok">At or below {BRANCH_P}</span> : <span className="muted">Not clear</span>}</td></tr>)}</tbody></table></div>
    {shown.length < rows.length && <button className="btn quiet" onClick={() => setCount(count + 100)}>Show more</button>}
    <p className="small muted">A dN/dS above 1 hints at selection, but only the p-value tests it. “&gt;1000” means almost no silent changes were found, which is common on short branches.</p></>;
}
