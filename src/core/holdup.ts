import { regionKey, treeState, type Doc } from "./analysis";
import type { MemeResult, Site } from "./meme";
import { parseNewick, splits } from "./tree";

/** One extra MEME run with a single thing changed. Trees use sequence ids as tip names. */
export interface Check { kind: "mask" | "unmask" | "tree" | "sections"; label: string; masked: number[]; newick: string; json: string; parsed: MemeResult; seconds: number | null }
export type Plan = Pick<Check, "kind" | "label" | "masked" | "newick">;

/** Flagged sites the user kept, so they were part of the test. */
export const keptDoubtful = (d: Doc): number[] => {
  const masked = new Set(d.masked), out = new Set<number>();
  for (const r of d.regions) if (d.decided.includes(regionKey(r))) for (let s = r.from; s <= r.to; s++) if (!masked.has(s)) out.add(s);
  return [...out].sort((a, b) => a - b);
};
const count = (n: number) => `${n} site${n === 1 ? "" : "s"}`;
export function maskPlans(d: Doc): Plan[] {
  const newick = treeState(d).newick, kept = keptDoubtful(d), plans: Plan[] = [];
  if (!newick) return [];
  if (kept.length && d.masked.length + kept.length < (d.rows?.[0]?.codons.length ?? 0)) plans.push({ kind: "mask", label: `${kept.length} more site${kept.length === 1 ? "" : "s"} masked`, masked: [...d.masked, ...kept].sort((a, b) => a - b), newick });
  if (d.masked.length) plans.push({ kind: "unmask", label: "Nothing masked", masked: [], newick });
  return plans;
}
/** True when both trees join the same groups. Root position and branch lengths don't change the test. */
export function sameBranching(a: string, b: string): boolean {
  const x = splits(parseNewick(a)), y = splits(parseNewick(b));
  return x.size === y.size && [...x].every((s) => y.has(s));
}

/** Null means the site was masked in that run. */
export interface HoldRow { site: number; p: (number | null)[]; verdict: "holds" | "changes" | "untested" }
/** Every site that reaches the threshold in at least one run. The first column is the main result. */
export function compare(main: Site[], masked: number[], checks: Pick<Check, "parsed" | "masked">[], threshold: number): HoldRow[] {
  const runs = [{ sites: main, masked }, ...checks.map((c) => ({ sites: c.parsed.sites, masked: c.masked }))].map((r) => {
    const hidden = new Set(r.masked);
    return new Map(r.sites.map((s) => [s.site, hidden.has(s.site) ? null : s.p]));
  });
  return main.flatMap(({ site }): HoldRow[] => {
    const p = runs.map((r) => r.get(site) ?? null), hit = p.filter((v) => v !== null && v <= threshold).length;
    if (!hit) return [];
    const tested = p.filter((v) => v !== null).length;
    return [{ site, p, verdict: hit < tested ? "changes" : tested < p.length ? "untested" : "holds" }];
  });
}
export const holdRows = (d: Doc): HoldRow[] => (d.result?.checks?.length ? compare(d.result.parsed.sites, d.masked, d.result.checks, d.threshold) : []);

export function holdSummary(d: Doc): string {
  const rows = holdRows(d), runs = (d.result?.checks?.length ?? 0) + 1, n = (v: HoldRow["verdict"]) => rows.filter((r) => r.verdict === v).length;
  if (!rows.length) return `No site reaches p ≤ ${d.threshold} in ${runs === 2 ? "either run" : `any of the ${runs} runs`}.`;
  const lost = n("changes"), out = [`${n("holds")} of ${count(rows.length)} ${n("holds") === 1 ? "stays" : "stay"} at or below p = ${d.threshold} in ${runs === 2 ? "both runs" : `all ${runs} runs`}.`];
  if (lost) out.push(`${lost} ${lost === 1 ? "depends" : "depend"} on a choice you changed.`);
  if (n("untested")) out.push(`${n("untested")} ${n("untested") === 1 ? "was" : "were"} masked in at least one run, so ${n("untested") === 1 ? "it" : "they"} couldn't be compared there.`);
  return out.join(" ");
}
export const VERDICT: Record<HoldRow["verdict"], string> = { holds: "Holds in every run", changes: "Changes", untested: "Masked in a run" };
export const holdCsv = (d: Doc): string =>
  [["site", "main_p_value", ...d.result!.checks!.map((_, i) => `check_${i + 1}_p_value`), "verdict"], ...holdRows(d).map((r) => [r.site, ...r.p.map((v) => v ?? "masked"), VERDICT[r.verdict]])].map((l) => l.join(",")).join("\n") + "\n";
