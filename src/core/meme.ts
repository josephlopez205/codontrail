export interface Site { site: number; alpha: number; betaPlus: number; share: number; lrt: number; p: number }
export interface MemeResult { sites: Site[]; sequences: number; codons: number; hyphy: string; method: string; tree: string }

/** Reads the JSON file HyPhy writes for MEME. Throws an Error written for the user. */
export function parseMeme(text: string): MemeResult {
  let d: any;
  try { d = JSON.parse(text); } catch { throw new Error("This isn't a complete HyPhy result. The file may be cut off, or it may be a different kind of file."); }
  const info = String(d?.analysis?.info ?? "");
  const headers: string[] | undefined = d?.MLE?.headers?.map((h: unknown) => String(Array.isArray(h) ? h[0] : h));
  if (!headers || !d.MLE.content) throw new Error("This file doesn't contain site results from HyPhy.");
  if (!/MEME/.test(info)) throw new Error("This HyPhy result comes from a different test. CodonTrail can open results from MEME.");
  const parts = Object.keys(d.MLE.content);
  if (parts.length > 1) throw new Error("This result was split into several parts, which CodonTrail can't show yet.");
  const col = (...names: string[]) => {
    const i = headers.findIndex((h) => names.includes(h.replace(/<\/?sup>/g, "")));
    if (i < 0) throw new Error("This MEME result comes from a HyPhy version that CodonTrail can't read.");
    return i;
  };
  const p = col("p-value"), a = col("&alpha;"), b = col("&beta;+"), w = col("p+"), l = col("LRT");
  const rows: number[][] = d.MLE.content[parts[0]];
  const coverage: number[] | undefined = d["data partitions"]?.[parts[0]]?.coverage?.[0];
  const sites = rows.map((r, i) => ({ site: (coverage?.[i] ?? i) + 1, alpha: r[a], betaPlus: r[b], share: r[w], lrt: r[l], p: r[p] }));
  if (!sites.length || sites.some((s) => !Number.isFinite(s.p))) throw new Error("Some sites in this result have no p-value.");
  return {
    sites, sequences: Number(d.input?.["number of sequences"] ?? 0), codons: Number(d.input?.["number of sites"] ?? sites.length),
    hyphy: String(d.runtime ?? "unknown"), method: `MEME ${d.analysis?.version ?? ""}`.trim(), tree: String(Object.values(d.input?.trees ?? {})[0] ?? ""),
  };
}

/** Finds "site pattern 12/81" in HyPhy's progress messages. */
export function readProgress(line: string): { done: number; total: number } | null {
  const m = /site pattern\s+(\d+)\s*\/\s*(\d+)/.exec(line);
  return m ? { done: Number(m[1]), total: Number(m[2]) } : null;
}

export const sitesCsv = (sites: Site[], threshold: number, masked: number[] = []): string =>
  ["site,p_value,LRT,alpha,beta_plus,p_plus,below_threshold,masked", ...sites.map((s) => [s.site, s.p, s.lrt, s.alpha, s.betaPlus, s.share, s.p <= threshold ? "yes" : "no", masked.includes(s.site) ? "yes" : "no"].join(","))].join("\n") + "\n";
