import { useMemo, useState } from "react";
import { activeRows, size, treeState } from "../core/analysis";
import { buildTree, Cancelled, runMeme } from "../core/engine";
import { holdRows, holdSummary, maskPlans, sameBranching, VERDICT, type Check, type Plan } from "../core/holdup";
import { parseMeme } from "../core/meme";
import { useStore } from "../core/store";
import { matchNames, parseNewick, prune, tips, toNewick } from "../core/tree";
import { useRun } from "../pages/Analyze";
import { FileButton, Notice, plural } from "../ui/bits";
import { formatP } from "../ui/SitePlot";
import { duration, estimate, isLarge, message, roughTime, useTest } from "./useTest";

const TREE = ".nwk,.newick,.tree,.tre,.treefile,.nex,.txt";

/** Runs the same test again with one choice changed. Every run is kept, so none can be hidden. */
export function HoldUp({ onSelect }: { onSelect: (site: number) => void }) {
  const { doc, edit } = useStore(), meme = useTest(), tree = useRun(), [same, setSame] = useState("");
  const rows = activeRows(doc), main = useMemo(() => treeState(doc).newick, [doc]), checks = doc.result?.checks ?? [], s = useMemo(() => size(doc), [doc]);
  if (!doc.seqs.length || !main) return <section className="panel"><h2>Does this result hold up?</h2><p>This compares runs made with a different alignment or tree. It needs the sequences and tree, so it works for analyses done in CodonTrail, not for an opened result file.</p></section>;

  const go = async (plan: Plan) => {
    setSame("");
    const r = await meme.start((on) => runMeme(rows, new Set(plan.masked), plan.newick, doc.codeId, doc.threshold, on), parseMeme); if (!r) return;
    const check: Check = { ...plan, ...r };
    edit("results", `Ran the test again to see if the result holds up: ${plan.label}. It took ${duration(r.seconds)}.`, (d) => (d.result ? { result: { ...d.result, checks: [...(d.result.checks ?? []), check] } } : {}));
  };
  const tryTree = (newick: string, label: string) => {
    if (sameBranching(newick, main)) { setSame(`${label} has the same branching order as the tree you used, so the test would give the same answer. That is a good sign for your tree.`); return; }
    if (checks.some((c) => c.kind === "tree" && sameBranching(newick, c.newick))) { setSame(`You already ran the test with this branching order.`); return; }
    return go({ kind: "tree", label, masked: doc.masked, newick });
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
  const built = doc.treeSource === "fasttree" || checks.some((c) => c.label === "FastTree tree"), error = meme.run.error || tree.error;
  return <section className="panel holdup"><h2>Does this result hold up?</h2>
    <p>Run the same test again with one thing changed. Sites that stay are safer to build on than sites that come and go.</p>
    {!!checks.length && <><p><strong role="status">{holdSummary(doc)}</strong></p><HoldTable onSelect={onSelect} />
      <p className="small muted">A p-value just above the threshold is not very different from one just below it. Report every run, not only the one you prefer. All of them are in the download and the report.</p></>}
    {error && <Notice level="stop" live title="That run didn't work"><p>{error} Your result is unchanged.</p></Notice>}
    {same && <Notice level="ok" live title="No need to run it"><p>{same}</p></Notice>}
    {meme.run.busy ? <div className="stack">{meme.view}<p className="small muted">Stay on this step until it finishes.</p></div> : tree.busy ? <div className="stack"><progress aria-label="Building the tree" /><button className="btn" onClick={tree.stop}>Cancel</button></div>
      : <><div className="choices">
        <div className="stack"><h3>A different tree</h3><p className="muted">{built ? "Add another plausible tree, such as a published one for your group." : "Swap your tree for one built from the alignment, or for another plausible tree."}</p>
          <div className="row">{!built && <button className="btn" onClick={build}>Try a FastTree tree</button>}<FileButton label="Try another tree file" accept={TREE} onFile={upload} /></div></div>
        <div className="stack"><h3>A stricter or looser alignment</h3>
          {open.length ? open.map((p) => <div key={p.kind} className="stack"><p className="muted">{p.kind === "mask" ? "You kept some regions that were flagged as doubtful. See what happens without them." : "See whether the masking changed the answer."}</p><div className="row"><button className="btn" onClick={() => go(p)}>{p.kind === "mask" ? `Mask the ${plural(p.masked.length - doc.masked.length, "doubtful site")}` : `Put back the ${plural(doc.masked.length, "masked site")}`}</button></div></div>)
            : <p className="muted">{plans.length ? "Done. The comparison is above." : "Nothing to try. No doubtful regions were flagged in this alignment."}</p>}</div></div>
        <p className="small muted">Rough time for each run: {doc.result?.settings.seconds ? `about ${duration(doc.result.settings.seconds)}, like the first one` : roughTime(estimate(s))}.{isLarge(s) && " This is a large analysis, so it may run out of memory."}</p></>}
  </section>;
}

export function HoldTable({ onSelect }: { onSelect?: (site: number) => void }) {
  const { doc } = useStore(), rows = holdRows(doc), checks = doc.result?.checks ?? [];
  if (!rows.length) return null;
  return <div className="scroll" tabIndex={onSelect ? 0 : undefined} role="region" aria-label="Comparison of runs"><table><thead><tr><th className="num">Site</th><th className="num">Your result</th>{checks.map((c, i) => <th key={i} className="num">{c.label}</th>)}<th>Across runs</th></tr></thead>
    <tbody>{rows.map((r) => <tr key={r.site}><td className="num">{onSelect ? <button className="link" onClick={() => onSelect(r.site)}>{r.site}</button> : r.site}</td>
      {r.p.map((p, i) => <td key={i} className="num">{p === null ? <span className="muted">Masked</span> : p <= doc.threshold ? <strong>{formatP(p)}</strong> : <span className="muted">{formatP(p)}</span>}</td>)}
      <td><span className={`tag ${r.verdict === "holds" ? "ok" : r.verdict === "changes" ? "caution" : ""}`}>{VERDICT[r.verdict]}</span></td></tr>)}</tbody></table></div>;
}
