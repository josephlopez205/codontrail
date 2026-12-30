import { hasResult } from "../core/analysis";
import { BRANCH_P, branchCaveats, branchFindings, branchHoldSummary } from "../core/branches";
import { GENE_P, geneCaveats, geneFindings, geneHold } from "../core/gene";
import { methods } from "../core/methods";
import { caveats, findings } from "../core/exports";
import { holdSummary } from "../core/holdup";
import { recombinationText } from "../core/recombination";
import { useStore } from "../core/store";
import { Link, useTitle } from "../router";
import { plural } from "../ui/bits";
import { BranchTable, Legend, ResultTree } from "../steps/BranchTest";
import { BranchHoldTable, HoldTable } from "../steps/HoldUp";
import { GeneHoldTable, RateBars } from "../steps/GeneTest";
import { formatP, SitePlot } from "../ui/SitePlot";

export function Report() {
  const { doc, log, ready } = useStore(), r = doc.result;
  useTitle("Report | CodonTrail");
  if (!ready) return <main className="page" />;
  if (!hasResult(doc)) return <main className="page"><h1>There is no result to print yet</h1><Link className="btn primary" to="/analyze">Go to your analysis</Link></main>;
  const runs = doc.branchRuns, gene = doc.gene, s = (r ?? gene ?? runs[0]).settings, m = methods(doc), titles = [...(gene ? [geneFindings(gene.parsed)] : []), ...(r ? [findings(doc)] : []), ...runs.map(branchFindings)], refs = m?.refs, recomb = recombinationText(doc);
  const hits = r ? r.parsed.sites.filter((x) => x.p <= doc.threshold).sort((a, b) => a.p - b.p) : [], first = (r ?? gene ?? runs[0]).parsed;
  const facts: [string, string][] = [...(gene ? [["Whole-gene test", `${gene.parsed.method}, all branches, p ≤ ${GENE_P}`] as [string, string]] : []), ...(r ? [["Site test", `${r.parsed.method}, all branches, p ≤ ${doc.threshold}`] as [string, string]] : []), ...(runs.length ? [["Branch test", `${runs[0].parsed.method}, corrected p ≤ ${BRANCH_P}, ${plural(runs.length, "run")}`] as [string, string]] : []), ...(doc.recombination ? [["Recombination check", doc.recombination.parsed.method] as [string, string]] : []), ["Software", `HyPhy ${first.hyphy}`], ["Data", `${plural(first.sequences, "sequence")}, ${plural(first.codons, "codon")}${s.origin === "file" ? "" : `, ${s.masked} masked`}`], ["Genetic code", s.code], ["Tree", s.tree], ...(s.date ? [["Date", s.date] as [string, string]] : [])];
  return <main className="report">
    <div className="row no-print"><Link className="btn quiet" to="/analyze/results">Back to results</Link><button className="btn primary" onClick={() => print()}>Print or save as PDF</button></div>
    <article><p className="muted">CodonTrail report: {doc.title}</p><h1>{titles.length === 1 ? titles[0] : "Results of the selection tests"}</h1>
      {titles.length > 1 && <ul className="notes">{titles.map((t, i) => <li key={i}>{t}</li>)}</ul>}
      <p><strong>{recomb.title}.</strong> {recomb.text}</p>
      {gene && <section className="stack">{titles.length > 1 && <h2>{geneFindings(gene.parsed)}</h2>}<p>p = {formatP(gene.parsed.p)}, for the gene as a whole.</p><RateBars result={gene.parsed} width={640} />
        <h3>Does it hold up?</h3>{gene.checks?.length ? <><p>{geneHold(gene)!.text}</p><GeneHoldTable run={gene} /></> : <p>This result was not checked against another tree or alignment.</p>}<h3>How to read it</h3><ul className="notes">{geneCaveats(gene.parsed).map((c) => <li key={c}>{c}</li>)}</ul></section>}
      {r && <>
        {titles.length > 1 && <h2>{findings(doc)}</h2>}
        <SitePlot sites={r.parsed.sites.filter((x) => !doc.masked.includes(x.site))} threshold={doc.threshold} selected={null} width={720} />
        {!!hits.length && <><h3>Sites at or below the threshold</h3><div className="scroll"><table><thead><tr><th className="num">Site</th><th className="num">p-value</th><th className="num">Silent rate (α)</th><th className="num">Altering rate (β+)</th><th className="num">Share of branches</th></tr></thead><tbody>{hits.slice(0, 60).map((h) => <tr key={h.site}><td className="num">{h.site}</td><td className="num">{formatP(h.p)}</td><td className="num">{h.alpha.toFixed(2)}</td><td className="num">{h.betaPlus > 1000 ? ">1000" : h.betaPlus.toFixed(2)}</td><td className="num">{Math.round(h.share * 100)}%</td></tr>)}</tbody></table></div>{hits.length > 60 && <p>{hits.length - 60} more are in the site table of the download.</p>}</>}
        <h3>Does it hold up?</h3>{r.checks?.length ? <><p>{holdSummary(doc)}</p><HoldTable /></> : <p>This result was not checked against another tree or alignment.</p>}
        <h3>How to read it</h3><ul className="notes">{caveats(doc).map((c) => <li key={c}>{c}</li>)}</ul></>}
      {runs.map((run, i) => <section key={i} className="stack">{(titles.length > 1) && <h2>{runs.length > 1 ? `Branch test, run ${i + 1}: ` : ""}{branchFindings(run)}</h2>}
        <ResultTree run={run} /><Legend run={run} /><BranchTable run={run} /><h3>Does it hold up?</h3>{run.checks?.length ? <><p>{branchHoldSummary(run)}</p><BranchHoldTable run={run} /></> : <p>This result was not checked against another tree or alignment.</p>}<h3>How to read it</h3><ul className="notes">{branchCaveats(run).map((c) => <li key={c}>{c}</li>)}</ul></section>)}
      <h2>How it was done</h2><dl>{facts.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
      {!!log.length && <><h2>Changes made to the data</h2><ol className="notes">{log.map((l, i) => <li key={i}>{l.text}</li>)}</ol></>}
      <h2>Please cite</h2><ul className="notes small">{(refs ?? ["The paper for the test you used, listed on the About page.", "Kosakovsky Pond SL, et al. 2020. HyPhy 2.5. Molecular Biology and Evolution 37:295–299."]).map((c) => <li key={c}>{c}</li>)}</ul>
    </article></main>;
}
