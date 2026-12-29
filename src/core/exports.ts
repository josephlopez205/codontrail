import { strToU8, zipSync } from "fflate";
import { activeRows, branchTree, namedNewick, type Doc } from "./analysis";
import { branchCaveats, branchCsv, branchFindings, branchNewick, hitsOf, runNames, testedOf, type BranchRun } from "./branches";
import { methodsFile } from "./methods";
import { holdCsv, holdRows, holdSummary, VERDICT } from "./holdup";
import { parseNewick, toNewick } from "./tree";
import { applyMask } from "./align";
import { getCode } from "./codes";
import { toFasta } from "./fasta";
import { sitesCsv } from "./meme";
import type { LogEntry } from "./store";

export function download(name: string, data: string | Uint8Array, type = "text/plain") {
  const url = URL.createObjectURL(new Blob([data as BlobPart], { type }));
  const a = Object.assign(document.createElement("a"), { href: url, download: name });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
export const baseName = (d: Doc) => (d.title || "analysis").replace(/\.[^.]*$/, "").replace(/[^\w-]+/g, "_").slice(0, 60) || "analysis";
export const alignmentFasta = (d: Doc, masked: boolean) =>
  toFasta((masked ? applyMask(activeRows(d), new Set(d.masked)) : activeRows(d)).map((r) => ({ name: r.name, dna: r.codons.join("") })));

const quote = (v: string) => `"${v.replace(/"/g, '""').replace(/^([=+\-@])/, "'$1")}"`;
export const logCsv = (log: LogEntry[]) => "time,step,change\n" + log.map((l) => [l.time, l.step, l.text].map(quote).join(",")).join("\n") + "\n";

/** HyPhy's file plus the species names, so CodonTrail can show them when the file is opened again. */
const withNames = (run: BranchRun) => JSON.stringify({ ...JSON.parse(run.json), codontrail: { names: run.names } }, null, 1);

export function command(d: Doc): string {
  return `hyphy meme --code ${getCode(d.codeId).hyphy} --alignment alignment.fasta --tree tree.nwk --branches All --pvalue ${d.threshold} --output meme.json`;
}
export function findings(d: Doc): string {
  const n = d.result!.parsed.sites.filter((s) => s.p <= d.threshold).length;
  return n ? `${n} site${n === 1 ? " shows" : "s show"} evidence consistent with episodic selection` : "No site shows clear evidence of episodic selection";
}
export function caveats(d: Doc): string[] {
  const hits = d.result!.parsed.sites.some((s) => s.p <= d.threshold);
  return [
    hits ? "Look at the codons around every reported site. Gaps or messy columns nearby can mean a misalignment." : "This does not mean selection is absent. It may be too weak, too old or too brief for this dataset to show.",
    `MEME tests every site separately, so some can fall below ${d.threshold} by chance.`,
    "If your samples come from one species, dN/dS tests are less effective, because many differences are temporary variation.",
  ];
}
function summary(d: Doc, log: LogEntry[]): string {
  const r = d.result, out = [`CodonTrail analysis: ${d.title}`, ""];
  if (r) {
    out.push(findings(d) + ".", `Sites at p <= ${d.threshold}: ${r.parsed.sites.filter((s) => s.p <= d.threshold).map((s) => s.site).join(", ") || "none"}`, "",
      `Test: ${r.parsed.method}, all branches. HyPhy ${r.parsed.hyphy}.`, `Sequences: ${r.parsed.sequences}. Codons: ${r.parsed.codons}. Masked codons: ${r.settings.masked}.`, `Genetic code: ${r.settings.code}. Tree: ${r.settings.tree}.`, "",
      "Recombination was not checked.", ...caveats(d));
    if (r.checks?.length) out.push("", "Does the result hold up?", holdSummary(d), ...r.checks.map((c, i) => `Check ${i + 1}: ${c.label}.`), ...holdRows(d).map((h) => `Site ${h.site}: ${VERDICT[h.verdict]}`));
    else out.push("", "The result was not checked against another tree or alignment.");
  }
  d.branchRuns.forEach((run, i) => {
    const { of } = runNames(run), names = (l: { name: string }[]) => l.map((b) => of.get(b.name) ?? b.name).join("; ") || "none";
    if (r || i) out.push("");
    out.push(`Branch test, run ${i + 1}: ${branchFindings(run)}.`, `Test: ${run.parsed.method}. HyPhy ${run.parsed.hyphy}. Corrected p <= 0.05.`, run.all ? `Tested: all ${testedOf(run).length} branches` : `Tested: ${names(testedOf(run))}`, `At or below the cut-off: ${names(hitsOf(run))}`, "Recombination was not checked.", ...branchCaveats(run));
  });
  if (!r && !d.branchRuns.length) out.push("The selection test has not been run yet.");
  if (log.length) out.push("", "Changes made:", ...log.map((l) => `- ${l.text}`));
  return out.join("\r\n") + "\r\n";
}

/** chosen asks for branch-test files as well: a set of branch names, or null for every branch. */
export function exportZip(d: Doc, log: LogEntry[], chosen?: ReadonlySet<string> | null) {
  const files: Record<string, string> = { "summary.txt": summary(d, log) };
  if (log.length) files["change_log.csv"] = logCsv(log);
  if (activeRows(d).length) {
    files["alignment.fasta"] = alignmentFasta(d, true);
    if (d.masked.length) files["alignment_before_masking.fasta"] = alignmentFasta(d, false);
  }
  const tree = namedNewick(d);
  if (tree) {
    files["tree.nwk"] = tree;
    const full = namedNewick(d, true);
    if (full !== tree) files["tree_with_support.nwk"] = full;
    files["run_with_hyphy.txt"] = `To run the same test with HyPhy on a computer or server:\r\n\r\n1. Install HyPhy: https://hyphy.org/installation/\r\n2. Open a terminal in this folder and run:\r\n\r\n${chosen === undefined ? command(d) : `hyphy absrel --code ${getCode(d.codeId).hyphy} --alignment alignment.fasta --tree tree_branches.nwk --branches ${chosen ? "Foreground" : "All"} --output absrel.json`}\r\n\r\n3. In CodonTrail, go to the Import step, open "Already have a result from HyPhy?" and pick ${chosen === undefined ? "meme.json" : "absrel.json"}.\r\n`;
    if (chosen !== undefined) { const names = new Map(d.seqs.map((s) => [s.id, s.name])); files["tree_branches.nwk"] = branchNewick(branchTree(d)!, chosen ?? undefined, (t) => names.get(t) ?? t) + "\n"; }
  }
  if (d.result) { files["meme.json"] = d.result.json; files["sites.csv"] = sitesCsv(d.result.parsed.sites, d.threshold, d.masked); }
  if (d.result?.checks?.length) {
    const names = new Map(d.seqs.map((s) => [s.id, s.name]));
    files["holds_up.csv"] = holdCsv(d);
    d.result.checks.forEach((c, i) => {
      files[`check_${i + 1}/meme.json`] = c.json;
      files[`check_${i + 1}/tree.nwk`] = toNewick(parseNewick(c.newick), (l) => names.get(l) ?? l) + "\n";
      files[`check_${i + 1}/alignment.fasta`] = alignmentFasta({ ...d, masked: c.masked }, true);
    });
  }
  d.branchRuns.forEach((run, i) => { files[`branches_run_${i + 1}/absrel.json`] = withNames(run); files[`branches_run_${i + 1}/branches.csv`] = branchCsv(run); });
  const text = methodsFile(d);
  if (text) files["methods.txt"] = text;
  download(`${baseName(d)}_codontrail.zip`, zipSync(Object.fromEntries(Object.entries(files).map(([k, v]) => [k, strToU8(v)]))), "application/zip");
}
