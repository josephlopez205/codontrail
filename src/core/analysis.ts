import { doubtful, GAP, type Region, type Row } from "./align";
import { check, trimFinalStops, type Issue } from "./checks";
import type { Seq } from "./fasta";
import { nameBranches, type BranchRun } from "./branches";
import type { GeneRun } from "./gene";
import type { Check } from "./holdup";
import type { MemeResult } from "./meme";
import type { Recombination } from "./recombination";
import { matchNames, prune, tips, toNewick, type Decision, type Match, type Node } from "./tree";

export const STEPS = ["import", "check", "align", "review", "tree", "test", "results"] as const;
export type Step = (typeof STEPS)[number];
export const STEP_NAMES: Record<Step, string> = { import: "Import", check: "Check", align: "Align", review: "Review", tree: "Tree", test: "Test", results: "Results" };

export interface Settings { sequences: number; codons: number; masked: number; tree: string; code: string; seconds: number | null; date: string; origin: "run" | "example" | "file" }
/** Everything about one analysis. Replaced as a whole on each edit, which is what makes undo simple. */
export interface Doc {
  title: string; example: false | "lysozyme" | "globin"; codeId: number;
  seqs: Seq[]; excluded: string[]; accepted: string[];
  rows: Row[] | null; dropped: string[]; regions: Region[]; decided: string[]; masked: number[];
  tree: Node | null; treeSource: "yours" | "fasttree" | null; decisions: Record<string, Decision>;
  threshold: number; result: { json: string; parsed: MemeResult; settings: Settings; checks?: Check[] } | null;
  /** Every aBSREL run, oldest first. None is ever replaced, so a result can't be picked and the rest hidden. */
  branchRuns: BranchRun[];
  /** The whole-gene test (BUSTED). */
  gene: GeneRun | null;
  /** The recombination check. It depends on the alignment and masking, but not on the tree. */
  recombination: Recombination | null;
}
export const EMPTY: Doc = {
  title: "", example: false, codeId: 1, seqs: [], excluded: [], accepted: [], rows: null, dropped: [], regions: [], decided: [], masked: [],
  tree: null, treeSource: null, decisions: {}, threshold: 0.1, result: null, gene: null, branchRuns: [], recombination: null,
};

export const noResult: Pick<Doc, "result" | "gene" | "branchRuns"> = { result: null, gene: null, branchRuns: [] };
export const hasResult = (d: Doc) => !!d.result || !!d.gene || d.branchRuns.length > 0;
const noTree = { ...noResult };
/** What must be cleared when an earlier step changes. An uploaded tree survives; a built one does not. */
export const resetAlignment = (d: Doc): Partial<Doc> => ({
  rows: null, dropped: [], regions: [], decided: [], masked: [], recombination: null, ...noTree,
  ...(d.treeSource === "fasttree" ? { tree: null, treeSource: null, decisions: {} } : {}),
});
export const resetResult = (d: Doc): Partial<Doc> => ({ ...noResult, recombination: null, ...(d.treeSource === "fasttree" ? { tree: null, treeSource: null, decisions: {} } : {}) });

export const working = (d: Doc): Seq[] => trimFinalStops(d.seqs.filter((s) => !d.excluded.includes(s.id)), d.codeId).seqs;
export const openIssues = (d: Doc): Issue[] => check(working(d), d.codeId).filter((i) => !d.accepted.includes(i.key));
export const regionKey = (r: Region) => `${r.from}-${r.to}`;
export const withAlignment = (d: Doc, rows: Row[]): Doc => ({ ...d, ...resetAlignment(d), rows, regions: doubtful(rows, d.codeId) });
export const undecided = (d: Doc) => d.regions.filter((r) => !d.decided.includes(regionKey(r)));
export const activeRows = (d: Doc): Row[] => (d.rows ?? []).filter((r) => !d.dropped.includes(r.id));

export interface TreeState { matches: Match[]; lonely: Row[]; ready: boolean; newick: string | null; node: Node | null }
export function treeState(d: Doc): TreeState {
  const rows = activeRows(d);
  if (!d.tree) return { matches: [], lonely: [], ready: false, newick: null, node: null };
  const originals = Object.fromEntries(d.seqs.map((s) => [s.id, s.original]));
  const matches = matchNames(tips(d.tree).map((t) => t.label), rows, originals, d.decisions);
  const used = new Set(matches.map((m) => m.row?.id));
  const lonely = rows.filter((r) => !used.has(r.id));
  const ready = rows.length >= 3 && !lonely.length && matches.every((m) => m.state === "exact" || m.state === "approved" || m.state === "removed");
  if (!ready) return { matches, lonely, ready, newick: null, node: null };
  const ids = new Map(matches.filter((m) => m.row).map((m) => [m.tip, m.row!]));
  const kept = prune(d.tree, (l) => ids.has(l));
  return { matches, lonely, ready, node: kept, newick: kept && toNewick(kept, (l) => ids.get(l)!.id) };
}
/** The tree for the branch test: unrooted, with a name on every branch. */
export function branchTree(d: Doc): Node | null {
  const s = treeState(d), ids = new Map(s.matches.filter((m) => m.row).map((m) => [m.tip, m.row!.id]));
  return s.node ? nameBranches(s.node, (l) => ids.get(l) ?? l) : null;
}
/** The same tree with readable names, for export and display. */
export function namedNewick(d: Doc, withSupport = false): string {
  const s = treeState(d), names = new Map(s.matches.filter((m) => m.row).map((m) => [m.tip, m.row!.name]));
  return s.node ? toNewick(s.node, (l) => names.get(l) ?? l, withSupport) + "\n" : "";
}

/** The furthest step the user may open. */
export function reached(d: Doc): number {
  if (hasResult(d) && !d.seqs.length) return 6;
  if (!d.seqs.length) return 0;
  if (openIssues(d).some((i) => i.level === "stop")) return 1;
  if (!d.rows) return 2;
  if (undecided(d).length) return 3;
  if (!treeState(d).ready) return 4;
  return hasResult(d) ? 6 : 5;
}

export function size(d: Doc): { sequences: number; codons: number; patterns: number } {
  const rows = activeRows(d), codons = rows[0]?.codons.length ?? 0, seen = new Set<string>(), hidden = new Set(d.masked);
  for (let i = 0; i < codons; i++) {
    if (hidden.has(i + 1)) continue;
    const column = rows.map((r) => r.codons[i]);
    if (column.some((c) => c !== GAP)) seen.add(column.join(""));
  }
  return { sequences: rows.length, codons, patterns: seen.size };
}
