import { CODES, getCode, translate } from "./codes";
import type { Seq } from "./fasta";

export type Level = "stop" | "caution" | "ok";
export type Fix =
  | { do: "exclude"; ids: string[]; label: string }
  | { do: "accept"; label: string }
  | { do: "code"; codeId: number; label: string };
export interface Issue { key: string; level: Level; title: string; why: string; fixes: Fix[]; ids: string[] }

const list = (names: string[]) =>
  names.length <= 3 ? names.join(names.length === 2 ? " and " : ", ") : `${names.slice(0, 3).join(", ")} and ${names.length - 3} more`;
const median = (v: number[]) => [...v].sort((a, b) => a - b)[Math.floor(v.length / 2)] ?? 0;

/** Removes a final stop codon where there is one. Returns the names that changed. */
export function trimFinalStops(seqs: Seq[], codeId: number): { seqs: Seq[]; trimmed: string[] } {
  const code = getCode(codeId), trimmed: string[] = [];
  const out = seqs.map((s) => {
    if (s.dna.length % 3 || s.dna.length < 6 || translate(s.dna.slice(-3), code) !== "*") return s;
    trimmed.push(s.name);
    return { ...s, dna: s.dna.slice(0, -3) };
  });
  return { seqs: out, trimmed };
}

const innerStops = (s: Seq, codeId: number) =>
  [...translate(s.dna, getCode(codeId))].flatMap((aa, i) => (aa === "*" ? [i + 1] : []));

export function check(input: Seq[], codeId: number): Issue[] {
  const issues: Issue[] = [];
  const add = (level: Level, key: string, title: string, why: string, ids: string[], fixes: Fix[] = []) =>
    issues.push({ level, key: `${key}:${ids.join(",")}`, title, why, ids, fixes });
  const exclude = (s: Seq): Fix => ({ do: "exclude", ids: [s.id], label: `Exclude ${s.name}` });
  const usable: Seq[] = [];

  if (input.length < 3)
    add("stop", "few", `Only ${input.length} sequence${input.length === 1 ? "" : "s"}`, "A selection test compares species, so it needs at least 3 sequences. Ten or more gives it a fairer chance of finding a signal.", []);
  else if (input.length < 10)
    add("caution", "small", `${input.length} sequences is a small dataset`, "The test will run, but it may miss real selection. If related species are available, consider adding them.", [], [{ do: "accept", label: "Continue anyway" }]);

  const protein = input.filter((s) => s.dna.length > 10 && (s.dna.match(/[EFILPQZ]/g)?.length ?? 0) / s.dna.length > 0.08);
  if (protein.length)
    add("stop", "protein", `${list(protein.map((s) => s.name))} look${protein.length === 1 ? "s" : ""} like protein`, "This test needs the DNA that codes for the protein. Look for a “CDS” or “coding sequence” download for the same gene.", protein.map((s) => s.id), [{ do: "exclude", ids: protein.map((s) => s.id), label: `Exclude ${protein.length}` }]);

  for (const s of input) {
    if (protein.includes(s)) continue;
    if (!s.dna) { add("stop", "empty", `${s.name} has no bases`, "The name line is there but no sequence follows it.", [s.id], [exclude(s)]); continue; }
    const bad = [...new Set(s.dna.replace(/[ACGTRYKMSWBDHVN]/g, ""))];
    if (bad.length) {
      const at = [...s.dna].findIndex((c) => bad.includes(c)) + 1;
      add("stop", "chars", `${s.name} contains characters that aren't bases: ${bad.slice(0, 6).join(" ")}`, `The first one is at base ${at}. Check the file for stray text, then import it again.`, [s.id], [exclude(s)]);
      continue;
    }
    if (s.dna.length % 3) {
      add("stop", "frame", `${s.name} doesn't divide into whole codons`, `It has ${s.dna.length} bases, ${s.dna.length % 3} more than a multiple of 3. It may be incomplete, or bases may be missing. CodonTrail won't guess the fix. MACSE, a free aligner that handles frameshifts, can help you find it.${s.source ? "" : " If this is a whole mRNA, import its GenBank file instead, and CodonTrail will cut out the coding part."}`, [s.id], [exclude(s)]);
      continue;
    }
    usable.push(s);
  }

  const stops = usable.map((s) => ({ s, at: innerStops(s, codeId) })).filter((x) => x.at.length);
  if (stops.length > 1 && stops.length >= usable.length / 2) {
    const better = CODES.find((c) => c.id !== codeId && usable.every((s) => !innerStops(trimFinalStops([s], c.id).seqs[0], c.id).length));
    if (better)
      add("caution", "code", "The genetic code may be wrong", `${stops.length} of ${usable.length} sequences have stop codons inside them, but none do with the code “${better.name}”. Use it only if it fits your organisms and gene.`, [], [{ do: "code", codeId: better.id, label: "Switch the genetic code" }, { do: "accept", label: "Keep the current code" }]);
  }
  for (const { s, at } of stops)
    add("stop", "stop", `Stop codon inside ${s.name}, codon ${at.slice(0, 3).join(", ")}${at.length > 3 ? ` and ${at.length - 3} more` : ""}`, `A working gene should not stop here. The sequence may be a pseudogene, start in the wrong frame, or use a different genetic code.${s.source ? " A few proteins, called selenoproteins, use the stop codon TGA for an extra amino acid, which this test can't read." : " If this is a whole mRNA, import its GenBank file instead, and CodonTrail will cut out the coding part."}`, [s.id], [exclude(s)]);

  const by = (key: (s: Seq) => string) => {
    const groups = new Map<string, Seq[]>();
    for (const s of input) if (s.dna) groups.set(key(s), [...(groups.get(key(s)) ?? []), s]);
    return [...groups.values()].filter((g) => g.length > 1);
  };
  for (const g of by((s) => s.name.toLowerCase()))
    add("stop", "name", `${g.length} sequences are called ${g[0].name}`, "Each sequence needs its own name, or it can't be matched to the tree. You can keep the first one, or rename them in your file and import it again.", g.map((s) => s.id), [{ do: "exclude", ids: g.slice(1).map((s) => s.id), label: "Keep the first" }]);
  for (const g of by((s) => s.dna))
    add("caution", "same", `${list(g.map((s) => s.name))} are identical`, "Duplicates add running time but no information about selection.", g.map((s) => s.id), [{ do: "exclude", ids: g.slice(1).map((s) => s.id), label: "Keep one" }, { do: "accept", label: "Keep all" }]);

  const mid = median(usable.map((s) => s.dna.length));
  const short = usable.filter((s) => s.dna.length < mid * 0.6);
  if (short.length)
    add("caution", "short", `${list(short.map((s) => s.name))} ${short.length === 1 ? "is" : "are"} much shorter than the rest`, `The middle length is ${mid / 3} codons. Partial sequences add gaps, and gaps make the alignment less certain.`, short.map((s) => s.id), [{ do: "exclude", ids: short.map((s) => s.id), label: `Exclude ${short.length}` }, { do: "accept", label: "Keep" }]);
  const vague = usable.filter((s) => (s.dna.match(/[^ACGT]/g)?.length ?? 0) / s.dna.length > 0.05);
  if (vague.length)
    add("caution", "vague", `${list(vague.map((s) => s.name))} ${vague.length === 1 ? "has" : "have"} many uncertain bases`, "More than 5% of the bases are letters such as N, which stand for “not sure”. They carry little information.", vague.map((s) => s.id), [{ do: "exclude", ids: vague.map((s) => s.id), label: `Exclude ${vague.length}` }, { do: "accept", label: "Keep" }]);

  return issues.sort((a, b) => Number(b.level === "stop") - Number(a.level === "stop"));
}
