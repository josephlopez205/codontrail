import { caveats, findings } from "../core/exports";
import { holdSummary } from "../core/holdup";
import { useStore } from "../core/store";
import { Link, useTitle } from "../router";
import { plural } from "../ui/bits";
import { HoldTable } from "../steps/HoldUp";
import { formatP, SitePlot } from "../ui/SitePlot";

export function Report() {
  const { doc, log, ready } = useStore(), r = doc.result;
  useTitle("Report | CodonTrail");
  if (!ready) return <main className="page" />;
  if (!r) return <main className="page"><h1>There is no result to print yet</h1><Link className="btn primary" to="/analyze">Go to your analysis</Link></main>;
  const hits = r.parsed.sites.filter((s) => s.p <= doc.threshold).sort((a, b) => a.p - b.p), s = r.settings;
  const facts: [string, string][] = [["Test", `${r.parsed.method}, all branches`], ["Threshold", `p ≤ ${doc.threshold}`], ["Software", `HyPhy ${r.parsed.hyphy}`], ["Data", `${plural(r.parsed.sequences, "sequence")}, ${plural(r.parsed.codons, "codon")}${s.origin === "file" ? "" : `, ${s.masked} masked`}`], ["Genetic code", s.code], ["Tree", s.tree], ...(s.date ? [["Date", s.date] as [string, string]] : [])];
  return <main className="report">
    <div className="row no-print"><Link className="btn quiet" to="/analyze/results">Back to results</Link><button className="btn primary" onClick={() => print()}>Print or save as PDF</button></div>
    <article><p className="muted">CodonTrail report: {doc.title}</p><h1>{findings(doc)}</h1>
      <p><strong>Recombination was not checked.</strong> It can produce false signals of selection.</p>
      <SitePlot sites={r.parsed.sites.filter((x) => !doc.masked.includes(x.site))} threshold={doc.threshold} selected={null} width={720} />
      {!!hits.length && <><h2>Sites at or below the threshold</h2><table><thead><tr><th className="num">Site</th><th className="num">p-value</th><th className="num">Silent rate (α)</th><th className="num">Altering rate (β+)</th><th className="num">Share of branches</th></tr></thead><tbody>{hits.slice(0, 60).map((h) => <tr key={h.site}><td className="num">{h.site}</td><td className="num">{formatP(h.p)}</td><td className="num">{h.alpha.toFixed(2)}</td><td className="num">{h.betaPlus > 1000 ? ">1000" : h.betaPlus.toFixed(2)}</td><td className="num">{Math.round(h.share * 100)}%</td></tr>)}</tbody></table>{hits.length > 60 && <p>{hits.length - 60} more are in the site table of the download.</p>}</>}
      <h2>Does it hold up?</h2>{r.checks?.length ? <><p>{holdSummary(doc)}</p><HoldTable /></> : <p>This result was not checked against another tree or alignment.</p>}
      <h2>How it was done</h2><dl>{facts.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
      <h2>How to read it</h2><ul className="notes">{caveats(doc).map((c) => <li key={c}>{c}</li>)}</ul>
      {!!log.length && <><h2>Changes made to the data</h2><ol className="notes">{log.map((l, i) => <li key={i}>{l.text}</li>)}</ol></>}
      <h2>Please cite</h2><p className="small">Murrell et al. 2012, PLoS Genetics 8:e1002764 (MEME). Kosakovsky Pond et al. 2020, Mol. Biol. Evol. 37:295 (HyPhy 2.5). {s.origin !== "file" && "Lassmann 2020, Bioinformatics 36:1928 (Kalign 3). "}{(s.tree.includes("FastTree") || r.checks?.some((c) => c.label === "FastTree tree")) && "Price et al. 2010, PLoS ONE 5:e9490 (FastTree 2)."}</p>
    </article></main>;
}
