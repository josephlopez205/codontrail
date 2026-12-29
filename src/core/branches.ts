import type { Settings } from "./analysis";
import type { HoldRow, Plan } from "./holdup";
import { hasLengths, parseNewick, tips, type Node } from "./tree";

export interface Branch { name: string; tested: boolean; p: number | null; corrected: number | null; lrt: number | null; omega: number; share: number; classes: number; length?: number | null }
export interface AbsrelResult { branches: Branch[]; sequences: number; codons: number; hyphy: string; method: string; tree: string; names: Record<string, string> }
/** One aBSREL run. The tree uses the names HyPhy saw, and names holds what to show for each tip. */
export interface BranchRun { newick: string; names: Record<string, string>; all: boolean; json: string; parsed: AbsrelResult; settings: Settings; checks?: BranchCheck[] }
/** One of the runs repeated with a single thing changed. The tree has a name on every branch. */
export interface BranchCheck { kind: Plan["kind"]; label: string; masked: number[]; newick: string; json: string; parsed: AbsrelResult; seconds: number | null }

/** aBSREL's own cut-off, after correcting for the number of branches tested. */
export const BRANCH_P = 0.05;
export const isHit = (b: Branch) => b.tested && b.corrected !== null && b.corrected <= BRANCH_P;

/** A root with two children is one branch drawn as two. This joins it, as HyPhy does. */
export function unroot(n: Node): Node {
  if (n.children.length !== 2) return n;
  const i = n.children[0].children.length ? 0 : 1, gone = n.children[i], other = n.children[1 - i];
  if (!gone.children.length) return n;
  const length = gone.length === null && other.length === null ? null : (gone.length ?? 0) + (other.length ?? 0);
  return { label: "", length: null, children: i ? [{ ...other, length }, ...gone.children] : [...gone.children, { ...other, length }] };
}
/** The unrooted tree with sequence ids at the tips and n1, n2… inside, which HyPhy repeats in its results. */
export function nameBranches(root: Node, idOf: (label: string) => string): Node {
  let k = 0;
  const go = (n: Node, top: boolean): Node => {
    const label = n.children.length ? (top ? "" : `n${++k}`) : idOf(n.label);
    return { label, length: n.length, children: n.children.map((c) => go(c, false)) };
  };
  return go(unroot(root), true);
}
export const inner = (root: Node): Node[] => root.children.flatMap((c) => [c, ...inner(c)]);

/** Newick with branch names, marking the chosen ones the way HyPhy expects. */
export function branchNewick(root: Node, chosen: ReadonlySet<string> = new Set(), nameOf: (tip: string) => string = (t) => t): string {
  const go = (n: Node): string => (n.children.length ? `(${n.children.map(go).join(",")})` : "") + (n.children.length ? n.label : nameOf(n.label))
    + (chosen.has(n.label) ? "{Foreground}" : "") + (n.length === null ? "" : `:${Number(Math.max(0, n.length).toFixed(8))}`);
  return `(${root.children.map(go).join(",")});`;
}
/** The same words everywhere for a branch, such as "Branch to cow and sheep". */
export function branchName(n: Node, nameOf: (tip: string) => string): string {
  if (!n.children.length) return nameOf(n.label);
  const t = tips(n).map((x) => nameOf(x.label));
  return `Branch to ${t.length === 2 ? t.join(" and ") : t.length === 3 ? `${t[0]}, ${t[1]} and ${t[2]}` : `${t[0]}, ${t[1]} and ${t.length - 2} more`}`;
}
export function runNames(run: Pick<BranchRun, "newick" | "names">): { root: Node; tip: (label: string) => string; of: Map<string, string> } {
  const root = parseNewick(run.newick), tip = (l: string) => run.names[l] ?? l;
  return { root, tip, of: new Map(inner(root).map((n) => [n.label, branchName(n, tip)])) };
}

/** Reads the JSON file HyPhy writes for aBSREL. Throws an Error written for the user. */
export function parseAbsrel(text: string): AbsrelResult {
  let d: any;
  try { d = JSON.parse(text); } catch { throw new Error("This isn't a complete HyPhy result. The file may be cut off, or it may be a different kind of file."); }
  if (!/aBSREL/i.test(String(d?.analysis?.info ?? ""))) throw new Error("This HyPhy result comes from a different test.");
  const parts = Object.keys(d["branch attributes"] ?? {}).filter((k) => /^\d+$/.test(k));
  if (parts.length !== 1) throw new Error("This result was split into several parts, which CodonTrail can't show yet.");
  const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : null);
  const branches = Object.entries<any>(d["branch attributes"][parts[0]]).map(([name, a]): Branch => {
    const rates: [number, number][] = a["Rate Distributions"] ?? [], [omega, share] = rates.length ? rates.reduce((m, r) => (r[0] > m[0] ? r : m)) : [0, 0];
    return { name, tested: d.tested?.[parts[0]]?.[name] === "test", p: num(a["Uncorrected P-value"]), corrected: num(a["Corrected P-value"]), lrt: num(a.LRT), omega, share, classes: Number(a["Rate classes"] ?? 1), length: num(a["Nucleotide GTR"]) };
  });
  if (!branches.some((b) => b.tested) || branches.some((b) => b.tested && b.corrected === null)) throw new Error("Some branches in this result have no p-value.");
  return { branches, sequences: Number(d.input?.["number of sequences"] ?? 0), codons: Number(d.input?.["number of sites"] ?? 0), hyphy: String(d.runtime ?? "unknown"), method: `aBSREL ${d.analysis?.version ?? ""}`.trim(), tree: String(d.input?.trees?.[parts[0]] ?? ""), names: Object.fromEntries(Object.entries(d.codontrail?.names ?? {}).map(([k, v]) => [k, String(v)])) };
}

/** Follows aBSREL's messages. It visits every branch twice: to choose its model, then to test it. */
export function branchProgress(total: number): (line: string) => { phase: string; done: number; total: number } | null {
  let phase = "", seen = new Set<string>();
  return (line) => {
    const next = /Determining the optimal number/.test(line) ? "Choosing a model for each branch" : /Testing selected branches/.test(line) ? "Testing the branches" : "";
    if (next && next !== phase) { phase = next; seen = new Set(); return { phase, done: 0, total }; }
    const row = /^\|\s+(\S+)\s+\|\s+[\d.]+\s+\|/.exec(line.trim());
    if (!phase || !row || seen.has(row[1])) return null;
    seen.add(row[1]); return { phase, done: Math.min(seen.size, total), total };
  };
}

export const hitsOf = (run: BranchRun) => run.parsed.branches.filter(isHit);
export const testedOf = (run: BranchRun) => run.parsed.branches.filter((b) => b.tested);
/** Tested branches, strongest evidence first. The markers on the tree number the hits in this order. */
export const ranked = (run: BranchRun) => testedOf(run).sort((a, b) => a.corrected! - b.corrected! || a.p! - b.p!);
export const markers = (run: BranchRun) => new Map(ranked(run).filter(isHit).map((b, i) => [b.name, i + 1]));
/** The tree to draw. One without lengths gets those HyPhy estimated, in substitutions per site. */
export function drawnTree(run: BranchRun): { root: Node; estimated: boolean } {
  const root = parseNewick(run.newick), by = new Map(run.parsed.branches.map((b) => [b.name, b.length ?? null]));
  if (hasLengths(root) || inner(root).some((n) => by.get(n.label) == null)) return { root, estimated: false };
  const fill = (n: Node, top: boolean): Node => ({ ...n, length: top ? null : by.get(n.label)!, children: n.children.map((c) => fill(c, false)) });
  return { root: fill(root, true), estimated: true };
}
export function branchFindings(run: BranchRun): string {
  const n = hitsOf(run).length, m = testedOf(run).length;
  if (n) return `${n} of ${m} tested branch${m === 1 ? "" : "es"} ${n === 1 ? "shows" : "show"} evidence consistent with episodic selection`;
  return m === 1 ? "The tested branch shows no clear evidence of episodic selection" : `None of the ${m} tested branches shows clear evidence of episodic selection`;
}
export function branchCaveats(run: BranchRun): string[] {
  const m = testedOf(run).length;
  return [
    hitsOf(run).length ? `This says that some sites changed unusually fast on ${hitsOf(run).length === 1 ? "that branch" : "those branches"}. It doesn't say which sites, or why.` : "This does not mean selection is absent. It may be too weak, too old or too brief for this dataset to show.",
    run.all ? `Every branch was tested, so each p-value was corrected for ${m} tests. That makes real signals harder to find than testing a few branches chosen in advance.` : `The p-values are corrected for the ${m === 1 ? "one branch" : `${m} branches`} you chose. That is only fair if you chose before seeing any result.`,
    "Short branches carry few changes, so the test can rarely say much about them.",
  ];
}
/** A branch as the group of tips on one side, so that it can be found again in another tree. */
export function branchKeys(root: Node): Map<string, string> {
  const all = tips(root).map((t) => t.label).sort();
  return new Map(inner(root).map((n) => { const mine = new Set(tips(n).map((t) => t.label)), flip = mine.has(all[0]); return [n.label, all.filter((t) => mine.has(t) !== flip).join(" ")]; }));
}
/** The names these branches have in another tree. Branches that tree doesn't have are left out. */
export function sameBranches(from: Node, names: string[], to: Node): string[] {
  const a = branchKeys(from), wanted = new Set(names.map((n) => a.get(n)));
  return [...branchKeys(to)].filter(([, k]) => wanted.has(k)).map(([n]) => n);
}
export interface BranchHold { key: string; title: string; name: string | null; p: (number | null)[]; verdict: HoldRow["verdict"] }
/** Every branch at or below the cut-off in at least one run. Null means the tree of that run lacks the branch, or it wasn't tested. */
export function branchHold(run: BranchRun): BranchHold[] {
  const tip = (l: string) => run.names[l] ?? l;
  const runs = [run, ...(run.checks ?? [])].map((r) => { const root = parseNewick(r.newick), keys = branchKeys(root), nodes = new Map(inner(root).map((n) => [n.label, n]));
    return new Map(r.parsed.branches.filter((b) => b.tested && keys.has(b.name)).map((b) => [keys.get(b.name)!, { b, title: branchName(nodes.get(b.name)!, tip) }])); });
  return [...new Set(runs.flatMap((r) => [...r].filter(([, x]) => isHit(x.b)).map(([k]) => k)))].map((key): BranchHold => {
    const found = runs.map((r) => r.get(key)), p = found.map((x) => x?.b.corrected ?? null), tested = p.filter((v) => v !== null);
    return { key, title: found.find(Boolean)!.title, name: found[0]?.b.name ?? null, p, verdict: tested.some((v) => v > BRANCH_P) ? "changes" : tested.length < p.length ? "untested" : "holds" };
  });
}
export const BRANCH_VERDICT: Record<HoldRow["verdict"], string> = { holds: "Holds in every run", changes: "Changes", untested: "Not in every tree" };
export function branchHoldSummary(run: BranchRun): string {
  const rows = branchHold(run), runs = (run.checks?.length ?? 0) + 1, n = (v: HoldRow["verdict"]) => rows.filter((r) => r.verdict === v).length;
  if (!rows.length) return `No branch reaches p ≤ ${BRANCH_P} in ${runs === 2 ? "either run" : `any of the ${runs} runs`}.`;
  const out = [`${n("holds")} of ${rows.length} branch${rows.length === 1 ? "" : "es"} ${n("holds") === 1 ? "stays" : "stay"} at or below p = ${BRANCH_P} in ${runs === 2 ? "both runs" : `all ${runs} runs`}.`];
  if (n("changes")) out.push(`${n("changes")} ${n("changes") === 1 ? "depends" : "depend"} on a choice you changed.`);
  if (n("untested")) out.push(`${n("untested")} ${n("untested") === 1 ? "doesn't" : "don't"} exist in every tree, so ${n("untested") === 1 ? "it" : "they"} couldn't be compared everywhere.`);
  return out.join(" ");
}
export const branchHoldCsv = (run: BranchRun): string =>
  [["branch", "main_corrected_p", ...run.checks!.map((_, i) => `check_${i + 1}_corrected_p`), "verdict"], ...branchHold(run).map((r) => [`"${r.title.replace(/"/g, '""')}"`, ...r.p.map((v) => v ?? "not in tree or not tested"), BRANCH_VERDICT[r.verdict]])].map((l) => l.join(",")).join("\n") + "\n";
export function branchCsv(run: BranchRun): string {
  const { of } = runNames(run), quote = (v: string) => `"${v.replace(/"/g, '""')}"`;
  return ["branch,name_in_json,tested,corrected_p,uncorrected_p,LRT,max_dN_dS,share_of_sites,rate_classes,at_or_below_0.05", ...run.parsed.branches.map((b) => [quote(of.get(b.name) ?? b.name), b.name, b.tested ? "yes" : "no", b.corrected ?? "", b.p ?? "", b.lrt ?? "", b.omega, b.share, b.classes, b.tested ? (isHit(b) ? "yes" : "no") : ""].join(","))].join("\n") + "\n";
}
