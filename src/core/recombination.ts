import type { Doc } from "./analysis";

/** Stretches of the gene that GARD fitted with their own tree, in codons. Trees use sequence ids. */
export interface Section { from: number; to: number; newick: string }
/** treeGain is the lead over the best model with a single tree, whether or not that model has sections. */
export interface GardResult { sections: Section[]; treeGain: number; sequences: number; codons: number; method: string }
/** One GARD run on the alignment as it was tested, with masked sites hidden. */
export interface Recombination { json: string; parsed: GardResult; seconds: number | null; date: string }

/** An evidence ratio of 100, the level HyPhy's authors suggest before calling the trees different. */
export const TREE_GAIN = 2 * Math.log(100);

/** Reads the JSON file GARD writes for a nucleotide run. Breakpoints move to the nearest codon edge. */
export function parseGard(text: string): GardResult {
  let d: any;
  try { d = JSON.parse(text); } catch { throw new Error("The recombination check didn't return a complete result."); }
  if (!/^GARD/.test(String(d?.analysis?.info ?? ""))) throw new Error("This isn't a result of the recombination check.");
  const bases = Number(d.input?.["number of sites"] ?? 0), codons = Math.round(bases / 3), best = Number(d.bestModelAICc ?? d.baselineScore);
  const parts = Object.values<any>(d.breakpointData ?? {}).map((p) => ({ end: Number(p.bps?.[0]?.[1] ?? bases), newick: `${String(p.tree ?? "").replace(/;?\s*$/, "")};` })).sort((a, b) => a.end - b.end);
  const sections: Section[] = [];
  for (const [i, p] of parts.entries()) {
    const from = (sections[sections.length - 1]?.to ?? 0) + 1, to = i === parts.length - 1 ? codons : Math.round(p.end / 3);
    if (to >= from) sections.push({ from, to, newick: p.newick });
  }
  if (!sections.length) sections.push({ from: 1, to: codons, newick: "" });
  return { sections, treeGain: sections.length > 1 ? Math.max(0, Math.min(Number(d.singleTreeAICc), Number(d.baselineScore)) - best) || 0 : 0, sequences: Number(d.input?.["number of sequences"] ?? 0), codons, method: `GARD ${d.analysis?.version ?? ""}`.trim() };
}

/** none: one tree fits. same: sections differ, but not clearly in their tree. trees: sections have different trees. */
export const verdict = (g: GardResult): "none" | "same" | "trees" => (g.sections.length < 2 ? "none" : g.treeGain >= TREE_GAIN ? "trees" : "same");
/** Shorter sections hold too little information to be tested alone. */
export const MIN_SECTION = 20;
export const testable = (g: GardResult): boolean => g.sections.every((s) => s.to - s.from + 1 >= MIN_SECTION);
export const breaks = (g: GardResult): number[] => g.sections.slice(0, -1).map((s) => s.to);
export const sayBreaks = (g: GardResult): string => { const b = breaks(g); return b.length === 1 ? `codon ${b[0]}` : `codons ${b.slice(0, -1).join(", ")} and ${b[b.length - 1]}`; };

/** The same words in the app, the report and the download. */
export function recombinationText(d: Pick<Doc, "recombination">): { level: "ok" | "caution"; title: string; text: string } {
  const g = d.recombination?.parsed;
  if (!g) return { level: "caution", title: "Recombination was not checked", text: "Recombination can produce false signals of selection." };
  const v = verdict(g);
  if (v === "none") return { level: "ok", title: "No sign of recombination was found", text: "One tree fits the whole gene best. Short or very similar sequences can still hide recombination." };
  if (v === "same") return { level: "ok", title: "No clear sign of recombination was found", text: `The gene seems to change its pace after ${sayBreaks(g)}, but the sections don't clearly have different trees. Uneven rates along the gene can cause this too.` };
  return { level: "caution", title: "Parts of this gene may have different histories", text: `The tree seems to change after ${sayBreaks(g)}. Recombination can cause this, but so can misaligned stretches, or chance in short sections. A test that uses one tree can then report false signals.` };
}

/** Follows GARD's messages. It tries every place for one breakpoint, then searches for more. */
export function gardProgress(line: string): { phase: string; done: number; total: number } | null {
  const one = /Breakpoint\s+(\d+) of (\d+)/.exec(line);
  if (one) return { phase: "Trying one breakpoint, place", done: Number(one[1]), total: Number(one[2]) };
  const more = /\]\s*(\d+) breakpoints \[.*?(\d+)% converged/.exec(line);
  return more ? { phase: `Trying ${more[1]} breakpoints, percent`, done: Math.min(100, Number(more[2])), total: 100 } : null;
}
