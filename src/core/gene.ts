import type { Settings } from "./analysis";
import type { Plan } from "./holdup";

/** One group of sites and branches that change at a similar pace. omega is dN/dS. */
export interface RateClass { omega: number; share: number }
export interface GeneResult { p: number; lrt: number; classes: RateClass[]; sequences: number; codons: number; hyphy: string; method: string }
/** One BUSTED run with a single thing changed. */
export interface GeneCheck { kind: Plan["kind"]; label: string; masked: number[]; newick: string; json: string; parsed: GeneResult; seconds: number | null }
/** The whole-gene test. There is one main run, and every repeat of it is kept in checks. */
export interface GeneRun { json: string; parsed: GeneResult; settings: Settings; checks?: GeneCheck[] }

export const GENE_P = 0.05;
export const geneHit = (r: Pick<GeneResult, "p">) => r.p <= GENE_P;

/** Some HyPhy versions leave the test's own description empty, but all of them write the paper to cite. */
export const isBusted = (json: string) => /"info"\s*:\s*"BUSTED|"citation"\s*:\s*"[^"]*Gene-wide identification of episodic selection/.test(json);
/** Reads the JSON file HyPhy writes for BUSTED. Throws an Error written for the user. */
export function parseBusted(text: string): GeneResult {
  let d: any;
  try { d = JSON.parse(text); } catch { throw new Error("This isn't a complete HyPhy result. The file may be cut off, or it may be a different kind of file."); }
  if (!isBusted(text)) throw new Error("This HyPhy result comes from a different test.");
  const p = d["test results"]?.["p-value"], lrt = d["test results"]?.LRT, rates = d.fits?.["Unconstrained model"]?.["Rate Distributions"]?.Test;
  if (typeof p !== "number" || !Number.isFinite(p) || !rates) throw new Error("This BUSTED result has no p-value.");
  const classes = Object.values<any>(rates).map((c) => ({ omega: Number(c.omega), share: Number(c.proportion) })).filter((c) => Number.isFinite(c.omega) && c.share > 0).sort((a, b) => a.omega - b.omega);
  return { p, lrt: Number(lrt ?? 0), classes, sequences: Number(d.input?.["number of sequences"] ?? 0), codons: Number(d.input?.["number of sites"] ?? 0), hyphy: String(d.runtime ?? "unknown"), method: `BUSTED ${d.analysis?.version ?? ""}`.trim() };
}

const PHASES: [RegExp, string][] = [
  [/nucleotide GTR model/, "Fitting the tree"], [/global omega estimate/, "Estimating the average pace"], [/Improving branch lengths/, "Improving the tree"],
  [/Performing the full/, "Fitting a model with selection"], [/Performing the constrained/, "Fitting a model without selection"],
];
/** BUSTED fits five models in a row and gives no finer progress. */
export function geneProgress(line: string): { phase: string; done: number; total: number } | null {
  const i = PHASES.findIndex(([re]) => re.test(line));
  return i < 0 ? null : { phase: `${PHASES[i][1]}, step`, done: i + 1, total: PHASES.length };
}

export const geneFindings = (r: GeneResult) => (geneHit(r) ? "This gene shows evidence consistent with episodic selection" : "No clear evidence of episodic selection in this gene");
export const geneCaveats = (r: GeneResult): string[] => [
  geneHit(r) ? "This says that at least one site changed unusually fast on at least one branch. It doesn't say which site or branch. The other two tests look for those." : "This does not mean selection is absent. It may be too weak, too brief or limited to too few sites for this dataset to show.",
  "The test looks at the whole gene at once. It can find a weak signal spread over many sites, and it can miss a strong one at a single site. So it may disagree with the other tests.",
  "Misaligned codons can create a signal here too. This test can't point to them, so review the alignment.",
];

/** Null until the test has been repeated. */
export function geneHold(run: GeneRun): { holds: boolean; text: string } | null {
  if (!run.checks?.length) return null;
  const n = run.checks.length + 1, hits = [run.parsed, ...run.checks.map((c) => c.parsed)].filter(geneHit).length, all = n === 2 ? "both runs" : `all ${n} runs`;
  if (hits === n) return { holds: true, text: `The gene stays at or below p = ${GENE_P} in ${all}.` };
  if (!hits) return { holds: true, text: `The gene doesn't reach p ≤ ${GENE_P} in ${n === 2 ? "either run" : `any of the ${n} runs`}.` };
  return { holds: false, text: `The gene reaches p ≤ ${GENE_P} in ${hits} of ${n} runs, so the answer depends on a choice you changed.` };
}
export const geneCsv = (run: GeneRun): string =>
  ["run,p_value,LRT,at_or_below_0.05,dN_dS_by_group,share_by_group", ...[{ label: "Main result", parsed: run.parsed }, ...(run.checks ?? [])].map((r) => [`"${r.label.replace(/"/g, '""')}"`, r.parsed.p, r.parsed.lrt, geneHit(r.parsed) ? "yes" : "no", r.parsed.classes.map((c) => c.omega).join(" "), r.parsed.classes.map((c) => c.share).join(" ")].join(","))].join("\n") + "\n";
