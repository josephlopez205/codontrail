import { hasResult, type Doc } from "./analysis";
import { branchFindings, hitsOf, runNames, testedOf } from "./branches";
import { findings } from "./exports";
import { holdSummary } from "./holdup";

const REFS = {
  meme: "Murrell B, et al. 2012. Detecting individual sites subject to episodic diversifying selection. PLoS Genetics 8:e1002764.",
  absrel: "Smith MD, et al. 2015. Less is more: an adaptive branch-site random effects model for efficient detection of episodic diversifying selection. Molecular Biology and Evolution 32:1342–1353.",
  hyphy: "Kosakovsky Pond SL, et al. 2020. HyPhy 2.5. Molecular Biology and Evolution 37:295–299.",
  kalign: "Lassmann T. 2020. Kalign 3: multiple sequence alignment of large datasets. Bioinformatics 36:1928–1929.",
  fasttree: "Price MN, Dehal PS, Arkin AP. 2010. FastTree 2. PLoS ONE 5:e9490.",
};
const some = (n: number, one: string, many = one + "s") => `${n} ${n === 1 ? one : many}`;

/** Text for a paper, built only from what was actually done. Brackets mark what the author must fill in. */
export function methods(d: Doc): { text: string; refs: string[] } | null {
  if (!hasResult(d) || !d.seqs.length || !d.rows) return null;
  const r = d.result, runs = d.branchRuns, first = r?.settings ?? runs[0].settings, version = r?.parsed.hyphy ?? runs[0].parsed.hyphy, out: string[] = [];
  const checks = r?.checks ?? [], usesFastTree = d.treeSource === "fasttree" || checks.some((c) => c.label === "FastTree tree");
  out.push(`We analyzed ${some(first.sequences, "coding sequence")} of [gene] from [species and accession numbers].`);
  const out1 = [...d.excluded, ...d.dropped].length;
  if (out1) out.push(`${some(out1, "sequence")} ${out1 === 1 ? "was" : "were"} left out before testing [reasons are in the change log].`);
  out.push(`Sequences were translated with the ${d.codeId === 1 ? "standard genetic code" : `“${first.code}” genetic code`}, aligned as proteins with Kalign 4.0.0 and converted back to the original codons, giving an alignment of ${some(first.codons, "codon")}.`);
  if (d.masked.length) out.push(`${some(d.masked.length, "codon site")} ${d.masked.length === 1 ? "was" : "were"} masked after inspecting the alignment.`);
  out.push(d.treeSource === "fasttree" ? "A maximum-likelihood tree was estimated from the codon alignment with FastTree 2.2.0 under the GTR model." : "The tree was taken from [source of the tree].");
  if (r) {
    out.push(`Sites under episodic diversifying selection were tested with ${r.parsed.method} on all branches in HyPhy ${version}, with a threshold of p ≤ ${d.threshold}. ${findings(d)}.`);
    if (checks.length) out.push(`To see how far the result depended on these choices, the test was repeated ${checks.length === 1 ? "once" : `${checks.length} times`} (${checks.map((c) => (c.kind === "tree" ? `with a different tree: ${c.label}` : c.label.toLowerCase())).join("; ")}). ${holdSummary(d)}`);
  }
  runs.forEach((run, i) => {
    const { of } = runNames(run), names = (list: { name: string }[]) => list.map((b) => of.get(b.name) ?? b.name).join("; "), tested = testedOf(run), hits = hitsOf(run);
    out.push(`${i ? "In a further run, we used" : "Branches were tested for episodic diversifying selection with"} ${run.parsed.method} in HyPhy ${run.parsed.hyphy}${run.all ? `, testing all ${tested.length} branches` : `, testing ${some(tested.length, "chosen branch", "chosen branches")} (${tested.length > 12 ? "listed in the supplement" : names(tested)})`}, with Holm-Bonferroni correction and a threshold of p ≤ 0.05. ${branchFindings(run)}${hits.length ? ` (${names(hits)})` : ""}.`);
  });
  out.push("Recombination was not checked. The analysis was run in the browser with CodonTrail 0.3.");
  return { text: out.join(" "), refs: [...(r ? [REFS.meme] : []), ...(runs.length ? [REFS.absrel] : []), REFS.hyphy, REFS.kalign, ...(usesFastTree ? [REFS.fasttree] : [])] };
}
export const methodsFile = (d: Doc): string | null => {
  const m = methods(d);
  return m && `Draft methods text. Fill in the [brackets] and check every statement.\r\n\r\n${m.text}\r\n\r\nReferences\r\n${m.refs.map((x) => `- ${x}`).join("\r\n")}\r\n`;
};
