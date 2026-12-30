import { useEffect, useMemo, useRef, useState } from "react";
import { activeRows, size } from "../core/analysis";
import { runBusted } from "../core/engine";
import { baseName, exportZip } from "../core/exports";
import { GENE_P, geneCaveats, geneFindings, geneHit, geneHold, parseBusted, type GeneCheck, type GeneResult, type GeneRun } from "../core/gene";
import type { Plan } from "../core/holdup";
import { useStore } from "../core/store";
import { StepFoot } from "../pages/Analyze";
import { go } from "../router";
import { Notice, plural, StepHead } from "../ui/bits";
import { FigureButtons } from "../ui/Figure";
import { formatP, sayP } from "../ui/SitePlot";
import { HoldPanel } from "./HoldUp";
import { MethodsPanel } from "./Methods";
import { RecombinationNote } from "./Recombination";
import { duration, geneEstimate, useTest } from "./useTest";

const percent = (share: number) => (share < 0.001 ? "less than 0.1%" : `${(share * 100).toFixed(share < 0.1 ? 1 : 0)}%`);
const sayOmega = (w: number) => (w > 1000 ? "over 1,000" : w.toFixed(2));
const pace = (w: number) => (w > 1.1 ? "Protein changes faster than silent changes" : w >= 0.9 ? "Protein changes at about the same pace" : w < 0.1 ? "Protein hardly changes" : "Protein changes more slowly");

/** How much of the gene falls in each group. The fast group is in color only when the test supports it. */
export function RateBars({ result, width }: { result: GeneResult; width?: number }) {
  const ref = useRef<HTMLDivElement>(null), [seen, setSeen] = useState(width ?? 640);
  useEffect(() => { if (width) return; const o = new ResizeObserver(([e]) => setSeen(e.contentRect.width)); o.observe(ref.current!); return () => o.disconnect(); }, [width]);
  // On a phone the numbers go under the words, so the text keeps its size.
  const w = width ?? Math.max(240, seen), narrow = w < 500, top = narrow ? 44 : 26, row = top + 32, H = result.classes.length * row, hit = geneHit(result);
  return <div className="plot" ref={ref}><svg viewBox={`0 0 ${w} ${H}`} width={w} height={H} role="img" aria-label={`Estimated share of the gene by pace of change. ${result.classes.map((c) => `${pace(c.omega)}, dN/dS ${sayOmega(c.omega)}: ${percent(c.share)}`).join(". ")}.`}>
    {result.classes.map((c, i) => <g key={i} transform={`translate(0 ${i * row})`}><text className="name" x="0" y="18">{pace(c.omega)}</text><text x={narrow ? 0 : w} y={narrow ? 36 : 18} textAnchor={narrow ? "start" : "end"}>{percent(c.share)}, dN/dS {sayOmega(c.omega)}</text>
      <rect className="bar-track" x="0" y={top} width={w} height="16" rx="3" /><rect className={hit && c.omega > 1.005 ? "bar-hit" : "bar-rest"} x="0" y={top} width={Math.max(3, c.share * w)} height="16" rx="3" /></g>)}</svg></div>;
}

export function GeneResults() {
  const { doc, log } = useStore(), run = doc.gene!, g = run.parsed, s = run.settings, held = geneHold(run), hit = geneHit(g);
  return <>
    <StepHead title={geneFindings(g)}>{g.method}, p ≤ {GENE_P}, all branches. HyPhy {g.hyphy}. {plural(g.sequences, "sequence")}, {plural(g.codons, "codon")}{s.masked ? `, ${s.masked} masked` : ""}.{s.origin === "example" ? " Saved example result." : ""}</StepHead>
    <div className="two"><section className="panel">
      <p className="site-card"><strong>Whole gene, {sayP(g.p)}.</strong> {hit ? "A model that allows selection fits better than one that doesn't." : g.classes.some((c) => c.omega > 1.005) ? "Allowing selection doesn't clearly improve the fit." : "The model found no group of sites that changes faster than silent changes do."}</p>
      {held && !held.holds && <Notice level="caution" title="This answer changes between runs"><p>{held.text}</p></Notice>}
      <h2>How fast the protein changes</h2><p className="muted">HyPhy sorts all sites and branches into up to three groups. dN/dS compares changes that alter the protein with silent ones. Above 1 hints at selection, but only the p-value tests it.</p>
      <RateBars result={g} />
      <FigureButtons name={`${baseName(doc)}_gene`} width={640} figure={<RateBars result={g} width={640} />} notes={[`Estimated share of sites and branches by dN/dS. ${geneFindings(g)} (${sayP(g.p)}). ${g.method}, HyPhy ${g.hyphy}.`]} />
    </section><section className="stack">
        <RecombinationNote offer />
        <div className="panel"><h2>Before you report this</h2><ul className="notes">{geneCaveats(g).map((c) => <li key={c}>{c}</li>)}</ul></div>
        <div className="row"><button className="btn primary" onClick={() => exportZip(doc, log)}>Download everything</button><button className="btn" onClick={() => go("/analyze/report")}>Printable report</button></div>
        <p className="small muted">The download holds the alignment, tree, every HyPhy result, tables, methods text and change log.</p></section></div>
    <GeneHoldUp />
    <MethodsPanel />
    <StepFoot back={doc.seqs.length ? "test" : undefined}>{!doc.seqs.length && <button className="btn quiet" onClick={() => go("/analyze/import")}>Start a new analysis</button>}</StepFoot>
  </>;
}
function GeneHoldUp() {
  const { doc, edit } = useStore(), test = useTest(), s = useMemo(() => size(doc), [doc]), run = doc.gene!, held = geneHold(run);
  const again = async (plan: Plan) => {
    const r = await test.start((on) => runBusted(activeRows(doc), new Set(plan.masked), plan.newick, doc.codeId, on), parseBusted, "Step 4 takes most of the time and shows no movement until it ends. That is normal."); if (!r) return;
    const check: GeneCheck = { ...plan, ...r };
    edit("results", `Ran the whole-gene test again to see if the result holds up: ${plan.label}. It took ${duration(r.seconds)}.`, (d) => (d.gene ? { gene: { ...d.gene, checks: [...(d.gene.checks ?? []), check] } } : {}));
  };
  return <HoldPanel intro="Run the same test again with one thing changed. An answer that stays is safer to build on than one that changes. A tree that fits poorly can take ten times longer than the first run." checks={run.checks ?? []} test={test} onPlan={again} guess={geneEstimate(s)}
    results={<><p><strong role="status">{held?.text}</strong></p><GeneHoldTable run={run} /></>} />;
}
export function GeneHoldTable({ run }: { run: GeneRun }) {
  return <div className="scroll"><table><thead><tr><th>Run</th><th className="num">p-value</th><th>Evidence</th></tr></thead><tbody>{[{ label: "Your result", parsed: run.parsed }, ...(run.checks ?? [])].map((r, i) => <tr key={i}><td>{r.label}</td><td className="num">{formatP(r.parsed.p)}</td><td>{geneHit(r.parsed) ? <span className="tag ok">At or below {GENE_P}</span> : <span className="muted">Not clear</span>}</td></tr>)}</tbody></table></div>;
}
