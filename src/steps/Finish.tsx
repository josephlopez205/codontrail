import { useEffect, useMemo, useRef, useState } from "react";
import { activeRows, size, treeState } from "../core/analysis";
import { getCode } from "../core/codes";
import { buildTree, Cancelled, runMeme } from "../core/engine";
import { caveats, exportZip, findings } from "../core/exports";
import { parseMeme, type Site } from "../core/meme";
import { isPristineExample, savedExampleResult } from "../core/start";
import { useStore } from "../core/store";
import { hasLengths, hasSupport, parseNewick, tips, type Match, type Node } from "../core/tree";
import { StepFoot, useRun } from "../pages/Analyze";
import { go } from "../router";
import { AlignmentGrid } from "../ui/AlignmentGrid";
import { FileButton, Notice, plural, StepHead, Why } from "../ui/bits";
import { formatP, SitePlot } from "../ui/SitePlot";
import { TreeView } from "../ui/TreeView";

const TREE = ".nwk,.newick,.tree,.tre,.treefile,.nex,.txt";
const message = (e: unknown) => (e instanceof Error ? e.message : "Something went wrong.");
export const duration = (s: number) => (s < 90 ? `${Math.max(1, Math.round(s))} s` : s < 5400 ? `${Math.round(s / 60)} min` : `${(s / 3600).toFixed(1)} h`);

export function TreeStep() {
  const { doc, edit } = useStore(), run = useRun(), state = useMemo(() => treeState(doc), [doc]), rows = activeRows(doc);
  const build = async () => {
    const r = buildTree(rows); run.begin(r.cancel);
    try {
      const names = new Map(rows.map((x) => [x.id, x.name])), tree = parseNewick(await r.result);
      tips(tree).forEach((t) => { t.label = names.get(t.label) ?? t.label; });
      edit("tree", `Built a tree of ${rows.length} sequences with FastTree 2.2.0 (GTR model).`, () => ({ tree, treeSource: "fasttree", decisions: {}, result: null }));
    } catch (e) { if (!(e instanceof Cancelled)) run.setError(message(e)); } finally { run.end(); }
  };
  const upload = async (f: File) => { run.setError(""); try { const tree = parseNewick(await f.text()); edit("tree", `Added a tree with ${tips(tree).length} tips from ${f.name}.`, () => ({ tree, treeSource: "yours", decisions: {}, result: null })); } catch (e) { run.setError(message(e)); } };
  const ask = state.matches.filter((m) => m.state !== "exact" && m.state !== "removed"), exact = state.matches.filter((m) => m.state === "exact").length, suggested = ask.filter((m) => m.state === "suggested");
  const approve = (list: Match[]) => edit("tree", list.map((m) => `Matched tree name "${m.tip}" to sequence ${m.row!.name}.`), (d) => ({ decisions: { ...d.decisions, ...Object.fromEntries(list.map((m) => [m.tip, { use: m.row!.id }])) }, result: null }));
  const remove = (list: Match[]) => edit("tree", `Removed ${list.map((m) => m.tip).join(", ")} from the tree.`, (d) => ({ decisions: { ...d.decisions, ...Object.fromEntries(list.map((m) => [m.tip, { remove: true as const }])) }, result: null }));
  const missing = ask.filter((m) => m.state === "missing"), open = ask.filter((m) => m.state !== "approved").length + state.lonely.length;
  const shown = state.node, nameOf = (t: string) => state.matches.find((m) => m.tip === t)?.row?.name ?? t;
  return <>
    <StepHead title={!doc.tree ? "Add a family tree" : state.ready ? "Tree and sequences match" : "Match the names"}>{!doc.tree ? "The test follows changes along the branches that connect your species." : state.ready ? "Every sequence has its place in the tree." : `${plural(open, "name")} ${open === 1 ? "needs" : "need"} your decision. CodonTrail never pairs different names on its own.`}</StepHead>
    {run.error && <Notice level="stop" live title="That tree didn't work"><p>{run.error}</p></Notice>}
    {!doc.tree && <div className="choices">
      <section className="panel"><h2>Build one for me</h2><p>FastTree estimates a tree from your alignment, usually in seconds. A good choice if you don't have a published tree.</p>{run.busy ? <><progress aria-label="Building the tree" /><button className="btn" onClick={run.stop}>Cancel</button></> : <button className="btn primary" onClick={build}>Build a tree</button>}</section>
      <section className="panel"><h2>Use my own</h2><p>Best if there is a trusted species tree. Use a Newick file, often ending in .nwk or .tre.</p><FileButton label="Choose a tree file" accept={TREE} onFile={upload} /></section></div>}
    {doc.tree && !state.ready && <section className="panel">
      <p><strong>{exact}</strong> of {state.matches.length} tree names match exactly.</p>
      {suggested.length > 1 && <button className="btn" onClick={() => approve(suggested)}>Approve all {suggested.length} suggested pairs</button>}
      {missing.length > 1 && !state.lonely.length && <button className="btn" onClick={() => remove(missing)}>Remove all {missing.length} tips without a sequence</button>}
      <div className="scroll"><table className="names"><thead><tr><th>In the tree</th><th>In the alignment</th><th>Difference</th><th>Decision</th></tr></thead><tbody>
        {ask.map((m, i) => <tr key={`${m.tip}${i}`}><td className="mono" data-l="In the tree">{m.tip}</td>
          <td data-l="In the alignment">{m.state === "missing" && state.lonely.length ? <select aria-label={`Sequence for ${m.tip}`} value="" onChange={(e) => { const row = rows.find((r) => r.id === e.target.value); if (row) approve([{ ...m, row }]); }}><option value="">Choose a sequence…</option>{state.lonely.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}</select> : m.row ? <span className="mono">{m.row.name}</span> : <span className="muted">No sequence</span>}</td>
          <td data-l="Difference"><span className={`tag ${m.state === "approved" ? "ok" : m.state === "suggested" ? "caution" : "stop"}`}>{m.why}</span></td>
          <td>{m.state === "suggested" && <button className="btn" onClick={() => approve([m])}>Approve</button>} {m.state !== "approved" && <button className="btn quiet" onClick={() => remove([m])}>Remove from tree</button>}</td></tr>)}
        {state.lonely.map((r) => <tr key={r.id}><td className="muted" data-l="In the tree">Not in the tree</td><td className="mono" data-l="In the alignment">{r.name}</td><td data-l="Difference"><span className="tag stop">Only in the alignment</span></td><td><button className="btn" disabled={rows.length <= 3} onClick={() => edit("tree", `Left ${r.name} out of the test. It isn't in the tree.`, (d) => ({ dropped: [...d.dropped, r.id], result: null }))}>Leave out of the test</button></td></tr>)}
      </tbody></table></div></section>}
    {shown && <section className="panel"><TreeView root={shown} nameOf={nameOf} unit={doc.treeSource === "fasttree" ? "substitutions per site" : "branch length"} /><TreeNotes root={shown} built={doc.treeSource === "fasttree"} /></section>}
    {doc.tree && <div className="row"><FileButton label="Use another tree file" accept={TREE} onFile={upload} />{(doc.treeSource !== "fasttree" || (shown && tips(shown).length > 3 && !hasSupport(shown))) && (run.busy ? <button className="btn" onClick={run.stop}>Cancel</button> : <button className="btn quiet" onClick={build}>{doc.treeSource === "fasttree" ? "Build it again with support values" : "Build one from the alignment instead"}</button>)}</div>}
    <Why title="Does the tree have to be perfect?"><p>No, but a badly wrong tree can create false signals. If a published species tree exists for your group, use it. Branch lengths don't matter, because the test estimates its own. Support values aren't used either: the test takes the branching order as given, so check weakly supported splits yourself.</p></Why>
    <StepFoot back="review" next={{ label: "Continue to the test", to: "test" }} blocked={!doc.tree ? "Add or build a tree first." : state.ready ? null : `Settle ${plural(open, "name")} first.`} />
  </>;
}

function TreeNotes({ root, built }: { root: Node; built: boolean }) {
  const s = hasSupport(root), l = hasLengths(root);
  return <div className="tree-notes small muted">
    {s && <p>{built ? "Numbers at the splits are support values from FastTree, from 0 to 1. Higher is better supported. Treat a group below about 0.8 as uncertain." : "Numbers at the splits come from your tree file. They are usually support values."}</p>}
    {!s && !built && <p>{l ? "This tree file has no support values." : "This tree file gives only the branching order, without support values or branch lengths."} To see them, build a tree from the alignment.</p>}
    {built && <p>The tree has no root, so the split on the far left isn't necessarily the oldest.</p>}
  </div>;
}

/* Rough seconds per site pattern and branch, measured in Chrome on the two test datasets. */
const PACE = 0.1;
export function TestStep() {
  const { doc, edit } = useStore(), run = useRun(), s = useMemo(() => size(doc), [doc]), state = useMemo(() => treeState(doc), [doc]);
  const [progress, setProgress] = useState<{ done: number; total: number; at: number } | null>(null), [now, setNow] = useState(0), began = useRef(0), first = useRef(0);
  const guess = s.patterns * (2 * s.sequences - 3) * PACE, large = s.sequences > 50 || guess > 1800;
  useEffect(() => {
    if (!run.busy) return;
    const t = setInterval(() => setNow(Date.now()), 1000), warn = (e: BeforeUnloadEvent) => e.preventDefault();
    addEventListener("beforeunload", warn);
    let lock: { release: () => Promise<void> } | undefined, over = false;
    navigator.wakeLock?.request("screen").then((l) => { if (over) l.release(); else lock = l; }, () => {});
    return () => { clearInterval(t); removeEventListener("beforeunload", warn); over = true; lock?.release().catch(() => {}); document.title = "Test | CodonTrail"; };
  }, [run.busy]);
  const start = async () => {
    began.current = Date.now(); first.current = 0; setNow(Date.now()); setProgress(null);
    const r = runMeme(activeRows(doc), new Set(doc.masked), state.newick!, doc.codeId, doc.threshold, (done, total) => { if (!first.current) first.current = Date.now(); setProgress({ done, total, at: Date.now() }); document.title = `${Math.round((done / total) * 100)}% tested | CodonTrail`; });
    run.begin(r.cancel);
    try {
      const json = await r.result, parsed = parseMeme(json), seconds = Math.round((Date.now() - began.current) / 1000);
      const settings = { sequences: s.sequences, codons: s.codons, masked: doc.masked.length, tree: doc.treeSource === "fasttree" ? "built with FastTree 2.2.0" : "provided by the user", code: getCode(doc.codeId).name, seconds, date: new Date().toISOString().slice(0, 10), origin: "run" as const };
      edit("test", `Ran MEME on all branches with HyPhy ${parsed.hyphy}, threshold p = ${doc.threshold}. It took ${duration(seconds)}.`, () => ({ result: { json, parsed, settings } }));
      go("/analyze/results");
    } catch (e) { if (!(e instanceof Cancelled)) run.setError(message(e)); } finally { run.end(); }
  };
  const elapsed = (now - began.current) / 1000, done = progress ? progress.done - 1 : 0;
  const remaining = progress && done > 4 ? (((progress.at - first.current) / 1000 / done) * (progress.total - done)) - (now - progress.at) / 1000 : null;
  return <>
    <StepHead title={run.busy ? "The test is running" : "Which sites show episodic selection?"}>{run.busy ? "Keep this tab open. You can work in other tabs meanwhile." : "MEME looks for sites where some species kept changing the protein faster than expected."}</StepHead>
    {run.error && <Notice level="stop" live title="The test didn't finish" actions={<button className="btn" onClick={() => exportZip(doc, [])}>Get files for command-line HyPhy</button>}><p>{run.error} Your alignment and tree are safe.</p></Notice>}
    {run.busy ? <section className="panel"><h2 role="status">{progress ? `Testing site pattern ${progress.done} of ${progress.total}` : "Preparing the model"}</h2>
      <progress aria-label="Test progress" value={progress ? done : undefined} max={progress?.total} />
      <p className="muted">Running for {duration(elapsed)}.{remaining !== null && remaining > 5 ? ` About ${duration(remaining)} left.` : ""} Sites with identical codons are tested together.</p><div className="row"><button className="btn" onClick={run.stop}>Cancel the test</button></div></section>
      : <>
        <section className="panel"><dl className="facts"><div><dt>Sequences</dt><dd>{s.sequences}</dd></div><div><dt>Codon sites</dt><dd>{s.codons.toLocaleString("en")}</dd></div><div><dt>Masked</dt><dd>{doc.masked.length}</dd></div><div><dt>Rough time</dt><dd>{guess < 45 ? "Under 1 min" : `${duration(guess * 0.6)} to ${duration(guess * 2.5)}`}</dd></div></dl>
          <fieldset><legend>How strict should the test be?</legend>
            {[[0.1, "Standard (p ≤ 0.1)", "HyPhy's default for MEME."], [0.05, "Stricter (p ≤ 0.05)", "Fewer chance findings, but more real ones missed."]].map(([v, t, why]) => <label key={v} className="option"><input type="radio" name="p" checked={doc.threshold === v} onChange={() => edit("test", `Set the threshold to p = ${v}.`, () => ({ threshold: v as number }))} /><span><strong>{t}</strong><br /><span className="muted">{why}</span></span></label>)}</fieldset></section>
        {large && <Notice level="caution" title="This is a large analysis for a browser" actions={<button className="btn" onClick={() => exportZip(doc, [])}>Get files for command-line HyPhy</button>}><p>It could take hours or run out of memory. You can still try and cancel at any time. For a sure result, ask a colleague to run the exported files with HyPhy, then open the result here.</p></Notice>}
        <Notice level="caution" title="Recombination is not checked"><p>If parts of this gene have different histories, the test can report false signals. This matters most for viruses, bacteria and immune genes.</p></Notice>
        {doc.result && <Notice level="ok" title="This test has already been run" actions={<button className="btn" onClick={() => go("/analyze/results")}>See the results</button>} />}
        {isPristineExample(doc) && !doc.result && <Notice level="ok" title="Short on time?" actions={<button className="btn" onClick={async () => { try { const result = await savedExampleResult(); edit("test", "Opened the saved MEME result for this example.", () => ({ result })); go("/analyze/results"); } catch (e) { run.setError(message(e)); } }}>Open the saved result</button>}><p>This example was run in advance with the same settings.</p></Notice>}
      </>}
    <Why title="What does the test actually do?"><p>Some DNA changes alter the protein and some don't. If changes that alter the protein build up faster than silent ones at a site, that is evidence that selection favored them. MEME allows this to happen in only some branches of the tree. That is the “episodic” part.</p></Why>
    {!run.busy && <StepFoot back="tree" next={{ label: doc.result ? "Run the test again" : "Run the test", onClick: start }} />}
  </>;
}

type SortKey = "site" | "p" | "alpha" | "betaPlus" | "share";
export function ResultsStep() {
  const { doc, log, edit } = useStore(), r = doc.result!, rows = activeRows(doc), sites = r.parsed.sites;
  const hits = useMemo(() => sites.filter((s) => s.p <= doc.threshold), [sites, doc.threshold]), best = useMemo(() => [...sites].sort((a, b) => a.p - b.p)[0], [sites]);
  const [selected, setSelected] = useState<number | null>(best?.site ?? null), current = sites.find((s) => s.site === selected);
  const hitSet = useMemo(() => new Set(hits.map((s) => s.site)), [hits]), masked = useMemo(() => new Set(doc.masked), [doc.masked]);
  const from = r.settings, tested = useMemo(() => sites.filter((s) => !masked.has(s.site)), [sites, masked]);
  return <>
    <StepHead title={findings(doc)}>{r.parsed.method}, p ≤ {doc.threshold}, all branches. HyPhy {r.parsed.hyphy}. {plural(r.parsed.sequences, "sequence")}, {plural(r.parsed.codons, "codon")}{from.masked ? `, ${from.masked} masked` : ""}.{from.origin === "example" ? " Saved example result." : ""}</StepHead>
    <div className="two"><section className="panel">
      <SitePlot sites={tested} threshold={doc.threshold} selected={selected} onSelect={setSelected} />
      {current && <SiteCard site={current} threshold={doc.threshold} masked={masked.has(current.site)} />}
      {rows.length ? <AlignmentGrid rows={rows} codeId={doc.codeId} masked={masked} hits={hitSet} selected={selected} onSelect={setSelected} /> : <p className="muted">This file doesn't include the alignment. To see the codons, open the result again and add the alignment.</p>}
    </section><section className="stack">
        <Notice level="caution" title="Recombination was not checked."><p>Recombination can produce false signals of selection.</p></Notice>
        <div className="panel"><h2>Before you report this</h2><ul className="notes">{caveats(doc).map((c) => <li key={c}>{c}</li>)}</ul></div>
        <div className="row"><button className="btn primary" onClick={() => exportZip(doc, log)}>Download everything</button><button className="btn" onClick={() => go("/analyze/report")}>Printable report</button></div>
        <p className="small muted">The download holds the alignment, tree, HyPhy result, site table and change log.</p>
        <label className="field"><span>Threshold</span><select value={doc.threshold} onChange={(e) => edit("results", `Set the threshold to p = ${e.target.value}.`, () => ({ threshold: Number(e.target.value) }))}>{[0.1, 0.05, 0.01].map((t) => <option key={t} value={t}>p ≤ {t}</option>)}</select></label>
        <p className="small muted">Choose the threshold before looking at the results. Changing it afterwards to get the answer you hoped for makes the finding unreliable.</p>
      </section></div>
    <SiteTable sites={sites} masked={masked} threshold={doc.threshold} selected={selected} onSelect={setSelected} />
    <StepFoot back={doc.seqs.length ? "test" : undefined}>{!doc.seqs.length && <button className="btn quiet" onClick={() => go("/analyze/import")}>Start a new analysis</button>}</StepFoot>
  </>;
}
function SiteCard({ site: s, threshold, masked }: { site: Site; threshold: number; masked: boolean }) {
  const hit = s.p <= threshold, n = Math.round(s.share * 100);
  return <p className="site-card" aria-live="polite"><strong>Site {s.site}, p = {formatP(s.p)}.</strong> {masked ? "This site was masked, so it wasn't tested." : hit ? `Evidence consistent with episodic selection, on an estimated ${n < 1 ? "less than 1" : n}% of the tree's branches.` : "No clear evidence of episodic selection at this site."}</p>;
}
function SiteTable({ sites, masked, threshold, selected, onSelect }: { sites: Site[]; masked: ReadonlySet<number>; threshold: number; selected: number | null; onSelect: (n: number) => void }) {
  const [key, setKey] = useState<SortKey>("p"), [up, setUp] = useState(true), [count, setCount] = useState(25);
  const sorted = useMemo(() => [...sites].sort((a, b) => (a[key] - b[key]) * (up ? 1 : -1) || a.site - b.site), [sites, key, up]);
  const cols: [SortKey, string, string][] = [["site", "Site", "Position in the alignment"], ["p", "p-value", "Smaller means stronger evidence"], ["alpha", "Silent rate (α)", "Rate of changes that keep the protein the same"], ["betaPlus", "Altering rate (β+)", "Highest rate of changes that alter the protein"], ["share", "Share of branches (p+)", "Estimated part of the tree with the higher rate"]];
  return <details className="panel"><summary>Table of all {sites.length} sites</summary><div className="scroll"><table><thead><tr>{cols.map(([k, t, hint]) => <th key={k} className="num" aria-sort={k === key ? (up ? "ascending" : "descending") : undefined}><button title={hint} onClick={() => { if (k === key) setUp(!up); else { setKey(k); setUp(k === "site" || k === "p"); } }}>{t}{k === key ? (up ? " ↑" : " ↓") : ""}</button></th>)}<th>Evidence</th></tr></thead>
    <tbody>{sorted.slice(0, count).map((s) => <tr key={s.site} className={s.site === selected ? "on" : ""}><td className="num"><button className="link" onClick={() => onSelect(s.site)}>{s.site}</button></td><td className="num">{formatP(s.p)}</td><td className="num">{s.alpha.toFixed(2)}</td><td className="num">{s.betaPlus > 1000 ? ">1000" : s.betaPlus.toFixed(2)}</td><td className="num">{Math.round(s.share * 100)}%</td><td>{masked.has(s.site) ? <span className="tag">Masked, not tested</span> : s.p <= threshold ? <span className="tag ok">At or below {threshold}</span> : ""}</td></tr>)}</tbody></table></div>
    {count < sites.length && <button className="btn quiet" onClick={() => setCount(count + 100)}>Show more</button>}</details>;
}
