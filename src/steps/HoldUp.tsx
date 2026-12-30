import { useMemo, useState, type ReactNode } from "react";
import { activeRows, size, treeState } from "../core/analysis";
import { BRANCH_P, BRANCH_VERDICT, branchHold, branchHoldSummary, branchNewick, nameBranches, parseAbsrel, sameBranches, testedOf, type BranchCheck, type BranchRun } from "../core/branches";
import { buildTree, Cancelled, parseSections, runAbsrel, runMeme, runSections } from "../core/engine";
import { holdRows, holdSummary, maskPlans, sameBranching, VERDICT, type Check, type Plan } from "../core/holdup";
import { parseMeme } from "../core/meme";
import { MIN_SECTION, sayBreaks, testable, verdict } from "../core/recombination";
import { useStore } from "../core/store";
import { matchNames, parseNewick, prune, tips, toNewick } from "../core/tree";
import { useRun } from "../pages/Analyze";
import { FileButton, Notice, plural } from "../ui/bits";
import { formatP } from "../ui/SitePlot";
import { branchEstimate, duration, estimate, isLarge, message, roughTime, useTest } from "./useTest";

const TREE = ".nwk,.newick,.tree,.tre,.treefile,.nex,.txt";
const TITLE = "Does this result hold up?";

/** Offers one change at a time: another tree, or another choice of masked sites. The caller runs the test. */
export function HoldPanel({ intro, checks, test, onPlan, said, seconds, guess, results, extra }: {
  intro: string; checks: Pick<Check, "kind" | "label" | "newick">[]; test: ReturnType<typeof useTest>; onPlan: (p: Plan) => void | Promise<void>; said?: string; seconds?: number | null; guess: number; results: ReactNode; extra?: ReactNode;
}) {
  const { doc } = useStore(), tree = useRun(), [same, setSame] = useState(""), rows = activeRows(doc), main = useMemo(() => treeState(doc).newick, [doc]), s = useMemo(() => size(doc), [doc]);
  if (!doc.seqs.length || !main) return <section className="panel"><h2>{TITLE}</h2><p>This compares runs made with a different alignment or tree. It needs the sequences and tree, so it works for analyses done in CodonTrail, not for an opened result file.</p></section>;
  const tryTree = (newick: string, label: string) => {
    if (sameBranching(newick, main)) { setSame(`${label} has the same branching order as the tree you used, so the test would give the same answer. That is a good sign for your tree.`); return; }
    if (checks.some((c) => c.kind === "tree" && sameBranching(newick, c.newick))) { setSame("You already ran the test with this branching order."); return; }
    return onPlan({ kind: "tree", label, masked: doc.masked, newick });
  };
  const build = async () => {
    setSame(""); const r = buildTree(rows); tree.begin(r.cancel);
    let newick: string;
    try { newick = toNewick(parseNewick(await r.result)); } catch (e) { if (!(e instanceof Cancelled)) tree.setError(message(e)); return; } finally { tree.end(); }
    await tryTree(newick, "FastTree tree");
  };
  const upload = async (f: File) => {
    setSame(""); tree.setError(""); let newick: string;
    try {
      const node = parseNewick(await f.text()), found = matchNames(tips(node).map((t) => t.label), rows, Object.fromEntries(doc.seqs.map((q) => [q.id, q.original])), {});
      const ids = new Map(found.filter((m) => m.state === "exact").map((m) => [m.tip, m.row!.id])), missing = rows.filter((r) => ![...ids.values()].includes(r.id));
      if (found.some((m) => m.state === "repeated")) throw new Error("A name appears more than once in this tree.");
      if (missing.length) throw new Error(`This tree has no exact match for ${missing.slice(0, 5).map((r) => r.name).join(", ")}${missing.length > 5 ? ` and ${missing.length - 5} more` : ""}. Use the same names as in your alignment.`);
      newick = toNewick(prune(node, (l) => ids.has(l))!, (l) => ids.get(l)!);
    } catch (e) { tree.setError(message(e)); return; }
    await tryTree(newick, `Tree from ${f.name}`);
  };
  const plans = maskPlans(doc), open = plans.filter((p) => !checks.some((c) => c.kind === p.kind));
  const built = doc.treeSource === "fasttree" || checks.some((c) => c.label === "FastTree tree"), error = test.run.error || tree.error, note = same || said;
  return <section className="panel holdup"><h2>{TITLE}</h2>
    <p>{intro}</p>
    {!!checks.length && <>{results}
      <p className="small muted">A p-value just above the threshold is not very different from one just below it. Report every run, not only the one you prefer. All of them are in the download and the report.</p></>}
    {error && <Notice level="stop" live title="That run didn't work"><p>{error} Your result is unchanged.</p></Notice>}
    {note && <Notice level="ok" live title="No need to run it"><p>{note}</p></Notice>}
    {test.run.busy ? <div className="stack">{test.view}<p className="small muted">Stay on this step until it finishes.</p></div> : tree.busy ? <div className="stack"><progress aria-label="Building the tree" /><button className="btn" onClick={tree.stop}>Cancel</button></div>
      : <><div className="choices">
        <div className="stack"><h3>A different tree</h3><p className="muted">{built ? "Add another plausible tree, such as a published one for your group." : "Swap your tree for one built from the alignment, or for another plausible tree."}</p>
          <div className="row">{!built && <button className="btn" onClick={build}>Try a FastTree tree</button>}<FileButton label="Try another tree file" accept={TREE} onFile={upload} /></div></div>
        <div className="stack"><h3>A stricter or looser alignment</h3>
          {open.length ? open.map((p) => <div key={p.kind} className="stack"><p className="muted">{p.kind === "mask" ? "You kept some regions that were flagged as doubtful. See what happens without them." : "See whether the masking changed the answer."}</p><div className="row"><button className="btn" onClick={() => { setSame(""); void onPlan(p); }}>{p.kind === "mask" ? `Mask the ${plural(p.masked.length - doc.masked.length, "doubtful site")}` : `Put back the ${plural(doc.masked.length, "masked site")}`}</button></div></div>)
            : <p className="muted">{plans.length ? "Done. The comparison is above." : "Nothing to try. No doubtful regions were flagged in this alignment."}</p>}</div>{extra}</div>
        <p className="small muted">Rough time for each run: {seconds ? `about ${duration(seconds)}, like the first one` : roughTime(guess)}.{isLarge(s, guess) && " This is a large analysis, so it may run out of memory."}</p></>}
  </section>;
}

/** Runs MEME again with one choice changed. Every run is kept, so none can be hidden. */
export function HoldUp({ onSelect }: { onSelect: (site: number) => void }) {
  const { doc, edit } = useStore(), test = useTest(), s = useMemo(() => size(doc), [doc]), checks = doc.result?.checks ?? [], g = doc.recombination?.parsed;
  const keep = (plan: Plan, r: { json: string; parsed: Check["parsed"]; seconds: number }) => edit("results", `Ran the test again to see if the result holds up: ${plan.label}. It took ${duration(r.seconds)}.`, (d) => (d.result ? { result: { ...d.result, checks: [...(d.result.checks ?? []), { ...plan, ...r }] } } : {}));
  const go = async (plan: Plan) => { const r = await test.start((on) => runMeme(activeRows(doc), new Set(plan.masked), plan.newick, doc.codeId, doc.threshold, on), parseMeme); if (r) keep(plan, r); };
  const sections = async () => {
    const r = await test.start((on) => runSections(activeRows(doc), new Set(doc.masked), g!.sections, doc.codeId, doc.threshold, on), parseSections, "Each section is tested by itself, with its own tree.");
    if (r) keep({ kind: "sections", label: "A tree for each section", masked: doc.masked, newick: treeState(doc).newick! }, r);
  };
  const extra = g && verdict(g) === "trees" && !checks.some((c) => c.kind === "sections") && <div className="stack"><h3>A tree for each section</h3><p className="muted">The recombination check found that the tree seems to change after {sayBreaks(g)}. {testable(g) ? "Test each section with its own tree." : `Some sections are shorter than ${MIN_SECTION} codons, which is too short to test alone.`}</p>{testable(g) && <div className="row"><button className="btn" onClick={sections}>Test the {g.sections.length} sections</button></div>}</div>;
  return <HoldPanel intro="Run the same test again with one thing changed. Sites that stay are safer to build on than sites that come and go." checks={checks} test={test} onPlan={go} seconds={doc.result?.settings.seconds} guess={estimate(s)} extra={extra}
    results={<><p><strong role="status">{holdSummary(doc)}</strong></p><HoldTable onSelect={onSelect} /></>} />;
}

/** The same for one aBSREL run. Branches are matched by the species on each side, so trees can differ. */
export function BranchHoldUp({ index, onSelect }: { index: number; onSelect: (name: string) => void }) {
  const { doc, edit } = useStore(), test = useTest(), s = useMemo(() => size(doc), [doc]), run = doc.branchRuns[index], checks = run.checks ?? [], [said, setSaid] = useState("");
  const go = async (plan: Plan) => {
    setSaid(""); const tree = nameBranches(parseNewick(plan.newick), (l) => l), chosen = run.all ? null : sameBranches(parseNewick(run.newick), testedOf(run).map((b) => b.name), tree);
    if (chosen && !chosen.length) { setSaid("None of the branches you tested exists in that tree, so there is nothing to compare."); return; }
    const r = await test.start((on) => runAbsrel(activeRows(doc), new Set(plan.masked), tree, chosen && new Set(chosen), doc.codeId, on), parseAbsrel); if (!r) return;
    const check: BranchCheck = { ...plan, newick: branchNewick(tree), ...r };
    edit("results", `Ran branch test ${index + 1} again to see if the result holds up: ${plan.label}. It took ${duration(r.seconds)}.`, (d) => ({ branchRuns: d.branchRuns.map((x, i) => (i === index ? { ...x, checks: [...(x.checks ?? []), check] } : x)) }));
  };
  return <HoldPanel intro="Run the same test again with one thing changed. Branches that stay are safer to build on than branches that come and go." checks={checks} test={test} onPlan={go} said={said} seconds={run.settings.seconds} guess={branchEstimate(s)}
    results={<><p><strong role="status">{branchHoldSummary(run)}</strong></p><BranchHoldTable run={run} onSelect={onSelect} /></>} />;
}
export function BranchHoldTable({ run, onSelect }: { run: BranchRun; onSelect?: (name: string) => void }) {
  const rows = branchHold(run);
  if (!rows.length) return null;
  return <div className="scroll" tabIndex={onSelect ? 0 : undefined} role="region" aria-label="Comparison of branch runs"><table><thead><tr><th>Branch</th><th className="num">Your result</th>{run.checks!.map((c, i) => <th key={i} className="num">{c.label}</th>)}<th>Across runs</th></tr></thead>
    <tbody>{rows.map((r) => <tr key={r.key}><td>{onSelect && r.name ? <button className="link" onClick={() => onSelect(r.name!)}>{r.title}</button> : r.title}</td>
      {r.p.map((p, i) => <td key={i} className="num">{p === null ? <span className="muted">No such branch</span> : p <= BRANCH_P ? <strong>{formatP(p)}</strong> : <span className="muted">{formatP(p)}</span>}</td>)}
      <td><Verdict v={r.verdict} words={BRANCH_VERDICT} /></td></tr>)}</tbody></table></div>;
}
const Verdict = ({ v, words }: { v: "holds" | "changes" | "untested"; words: Record<"holds" | "changes" | "untested", string> }) => <span className={`tag ${v === "holds" ? "ok" : v === "changes" ? "caution" : ""}`}>{words[v]}</span>;

export function HoldTable({ onSelect }: { onSelect?: (site: number) => void }) {
  const { doc } = useStore(), rows = holdRows(doc), checks = doc.result?.checks ?? [];
  if (!rows.length) return null;
  return <div className="scroll" tabIndex={onSelect ? 0 : undefined} role="region" aria-label="Comparison of runs"><table><thead><tr><th className="num">Site</th><th className="num">Your result</th>{checks.map((c, i) => <th key={i} className="num">{c.label}</th>)}<th>Across runs</th></tr></thead>
    <tbody>{rows.map((r) => <tr key={r.site}><td className="num">{onSelect ? <button className="link" onClick={() => onSelect(r.site)}>{r.site}</button> : r.site}</td>
      {r.p.map((p, i) => <td key={i} className="num">{p === null ? <span className="muted">Masked</span> : p <= doc.threshold ? <strong>{formatP(p)}</strong> : <span className="muted">{formatP(p)}</span>}</td>)}
      <td><Verdict v={r.verdict} words={VERDICT} /></td></tr>)}</tbody></table></div>;
}
