import { getCode, splitCodons, translate, translateCodon } from "./codes";
import type { FastaRecord, Seq } from "./fasta";

/** One aligned sequence. codons[i] belongs to site i + 1, and "---" is a gap. */
export interface Row { id: string; name: string; codons: string[] }
export interface Region { from: number; to: number; reason: string }

export const GAP = "---";

/** Puts the original codons back under an aligned protein. Throws if any sequence changed. */
export function backTranslate(seqs: Seq[], aligned: FastaRecord[], codeId: number): Row[] {
  const byId = new Map(aligned.map((r) => [r.header.split(/\s+/)[0], r.seq]));
  const rows = seqs.map((s) => {
    const protein = byId.get(s.id);
    if (protein === undefined) throw new Error(`The aligner left out ${s.name}.`);
    if (protein.replace(/-/g, "") !== translate(s.dna, getCode(codeId))) throw new Error(`The aligner changed ${s.name}, so its codons can't be placed safely.`);
    const codons = splitCodons(s.dna);
    let next = 0;
    return { id: s.id, name: s.name, codons: [...protein].map((aa) => (aa === "-" ? GAP : codons[next++])) };
  });
  if (rows.some((r) => r.codons.length !== rows[0].codons.length)) throw new Error("The aligned sequences have different lengths.");
  return rows;
}

export const degap = (row: Row): string => row.codons.filter((c) => c !== GAP).join("");

/** Masking turns whole codons into gaps, so every site keeps its number. */
export const applyMask = (rows: Row[], masked: ReadonlySet<number>): Row[] =>
  masked.size ? rows.map((r) => ({ ...r, codons: r.codons.map((c, i) => (masked.has(i + 1) ? GAP : c)) })) : rows;

export const gapShare = (rows: Row[]): number[] =>
  (rows[0]?.codons ?? []).map((_, i) => rows.reduce((n, r) => n + Number(r.codons[i] === GAP), 0) / rows.length);

/** Share of sequence pairs with the same amino acid, per site. Null where fewer than two have one. */
export function agreement(rows: Row[], codeId: number): (number | null)[] {
  const code = getCode(codeId);
  return (rows[0]?.codons ?? []).map((_, i) => {
    const counts = new Map<string, number>();
    let n = 0;
    for (const r of rows) {
      const aa = translateCodon(r.codons[i], code);
      if (aa === "-" || aa === "X") continue;
      n++; counts.set(aa, (counts.get(aa) ?? 0) + 1);
    }
    if (n < 2) return null;
    let same = 0;
    for (const c of counts.values()) same += c * (c - 1);
    return same / (n * (n - 1));
  });
}

export const GAPPY = 0.25;
export const POOR = 0.3;

/** Regions worth a look: gappy sites, and runs of 5 or more sites where few sequences agree. */
export function doubtful(rows: Row[], codeId: number): Region[] {
  const gaps = gapShare(rows), same = agreement(rows, codeId), n = gaps.length;
  const gappy = gaps.map((g) => g >= GAPPY);
  const poor = new Array<boolean>(n).fill(false);
  for (let i = 0; i + 5 <= n; i++) {
    const window = same.slice(i, i + 5).map((v) => v ?? 0);
    if (window.reduce((a, b) => a + b, 0) / 5 < POOR) poor.fill(true, i, i + 5);
  }
  const regions: Region[] = [];
  for (let i = 0; i < n; i++) {
    if (!gappy[i] && !poor[i]) continue;
    let j = i, anyGap = false, anyPoor = false;
    while (j < n && (gappy[j] || poor[j])) { anyGap ||= gappy[j]; anyPoor ||= poor[j]; j++; }
    const worst = Math.round(Math.max(...gaps.slice(i, j)) * rows.length);
    const gapText = `up to ${worst} of ${rows.length} sequences have a gap`;
    regions.push({ from: i + 1, to: j, reason: anyGap && anyPoor ? `${gapText}, and few of the others agree` : anyGap ? gapText : "few sequences share the same amino acids" });
    i = j;
  }
  return regions;
}

/** Position of a site inside one original sequence, or null at a gap. */
export function codonNumber(row: Row, site: number): number | null {
  if (row.codons[site - 1] === GAP) return null;
  let n = 0;
  for (let i = 0; i < site; i++) if (row.codons[i] !== GAP) n++;
  return n;
}

/** Largest share of differing bases between any two sequences. */
export function divergence(rows: Row[]): number {
  let max = 0;
  const flat = rows.map((r) => r.codons.join(""));
  for (let a = 0; a < Math.min(flat.length, 60); a++)
    for (let b = a + 1; b < flat.length; b++) {
      let diff = 0, n = 0;
      for (let i = 0; i < flat[a].length; i++) {
        const x = flat[a][i], y = flat[b][i];
        if (x === "-" || y === "-") continue;
        n++; if (x !== y) diff++;
      }
      if (n) max = Math.max(max, diff / n);
    }
  return max;
}
