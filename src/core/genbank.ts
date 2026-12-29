import { CODES, getCode, translate } from "./codes";
import { safeName, type FastaRecord, type Seq, type Source } from "./fasta";

/** One stretch of a record, in reading order. Positions count from 1 on the strand as written in the file. */
export interface Piece { from: number; to: number; back: boolean }
export interface Coding {
  gene: string; product: string; pieces: Piece[];
  /** The coding bases in reading order, with incomplete codons at marked ends removed. */
  dna: string; codeId: number;
  /** What was adjusted, in words for the user. */
  notes: string[];
  /** How the result compares with the protein written in the record. */
  protein: "same" | "none" | number;
  /** Why this one can't be used, if so. */
  problem: string | null;
}
export interface GbRecord { accession: string; organism: string; length: number; codings: Coding[]; problem: string | null }

export const isGenBank = (text: string) => /^\uFEFF?\s*LOCUS\s/.test(text);

const PAIR: Record<string, string> = { A: "T", C: "G", G: "C", T: "A", R: "Y", Y: "R", K: "M", M: "K", B: "V", V: "B", D: "H", H: "D" };
export const reverseComplement = (dna: string) => [...dna].reverse().map((b) => PAIR[b] ?? b).join("");

/** Splits at commas that aren't inside brackets. */
function parts(text: string): string[] {
  const out: string[] = []; let depth = 0, start = 0;
  [...text].forEach((c, i) => { if (c === "(") depth++; else if (c === ")") depth--; else if (c === "," && !depth) { out.push(text.slice(start, i)); start = i + 1; } });
  return [...out, text.slice(start)];
}
/** Reads a location such as join(1..90,200..>310). Returns null for anything that can't be cut out exactly. */
export function parseLocation(text: string): { pieces: Piece[]; openStart: boolean; openEnd: boolean } | null {
  const t = text.replace(/\s+/g, ""), wrap = /^(join|complement)\((.*)\)$/.exec(t);
  if (wrap?.[1] === "complement") {
    const inside = parseLocation(wrap[2]);
    return inside && { pieces: inside.pieces.map((p) => ({ ...p, back: !p.back })).reverse(), openStart: inside.openEnd, openEnd: inside.openStart };
  }
  if (wrap) {
    const all = parts(wrap[2]).map(parseLocation);
    if (all.some((x) => !x)) return null;
    return { pieces: all.flatMap((x) => x!.pieces), openStart: all[0]!.openStart, openEnd: all[all.length - 1]!.openEnd };
  }
  const m = /^(<?)(\d+)(?:\.\.(>?)(\d+))?$/.exec(t);
  if (!m) return null;
  const from = Number(m[2]), to = Number(m[4] ?? m[2]);
  return from >= 1 && to >= from ? { pieces: [{ from, to, back: false }], openStart: !!m[1], openEnd: !!m[3] } : null;
}
const cut = (dna: string, pieces: Piece[]) => pieces.map((p) => { const s = dna.slice(p.from - 1, p.to); return p.back ? reverseComplement(s) : s; }).join("");

interface Feature { location: string; notes: Map<string, string[]> }
function readFeatures(lines: string[], key: string): Feature[] {
  const out: Feature[] = []; let open = false, name = "";
  for (const line of lines) {
    const head = /^ {2,8}(\S+)\s+(\S.*)$/.exec(line);
    if (head) { open = head[1] === key; name = ""; if (open) out.push({ location: head[2].trim(), notes: new Map() }); continue; }
    if (!open) continue;
    const f = out[out.length - 1], body = line.trim(), values = f.notes.get(name), last = values?.[values.length - 1];
    // A quoted value runs until its closing quote, so a line inside it may start with "/". Doubled quotes stand for one.
    const unfinished = last !== undefined && last[0] === '"' && (last.length < 2 || (last.match(/"/g)!.length % 2 === 1));
    const q = unfinished ? null : /^\/([\w-]+)(?:=(.*))?$/.exec(body);
    if (q) { name = q[1]; f.notes.set(name, [...(f.notes.get(name) ?? []), q[2] ?? ""]); }
    else if (!name) f.location += body;
    else values![values!.length - 1] += (name === "translation" || name === "transl_except" ? "" : " ") + body;
  }
  return out;
}
const first = (f: Feature, key: string) => (f.notes.get(key)?.[0] ?? "").replace(/^"|"$/g, "").replace(/""/g, '"').trim();

/** Table 11 (bacteria and plastids) reads every codon like the standard code. It differs only in how genes may start. */
const supported = (table: number) => (table === 11 ? 1 : CODES.some((c) => c.id === table) ? table : null);

/** How many amino acids differ. The first is skipped, because unusual start codons are written as M. */
export function compareProtein(dna: string, codeId: number, protein: string): Coding["protein"] {
  if (!protein) return "none";
  const ours = translate(dna, getCode(codeId)).replace(/\*$/, ""), theirs = protein.replace(/\*$/, "");
  let off = Math.abs(ours.length - theirs.length);
  for (let i = 1; i < Math.min(ours.length, theirs.length); i++) if (ours[i] !== theirs[i] && ours[i] !== "X" && !/[XUOBZJ]/.test(theirs[i])) off++;
  return off || "same";
}

function coding(f: Feature, dna: string): Coding {
  const product = first(f, "product"), gene = first(f, "gene") || product || first(f, "locus_tag") || "unnamed";
  const out: Coding = { gene, product, pieces: [], dna: "", codeId: 1, notes: [], protein: "none", problem: null };
  if (f.notes.has("pseudo") || f.notes.has("pseudogene")) return { ...out, problem: "marked as a pseudogene" };
  const table = Number(first(f, "transl_table") || 1), code = supported(table);
  if (!code) return { ...out, problem: `uses genetic code ${table}, which HyPhy can't use` };
  const place = parseLocation(f.location);
  if (!place) return { ...out, problem: "its position is unclear or lies in another record" };
  if (place.pieces.some((p) => p.to > dna.length)) return { ...out, problem: "it lies outside the bases in this file" };
  let seq = cut(dna, place.pieces);
  const start = Number(first(f, "codon_start") || 1) - 1, except = (f.notes.get("transl_except") ?? []).join(" "), bases = (n: number) => `${n} base${n === 1 ? "" : "s"}`;
  if (start === 1 || start === 2) { seq = seq.slice(start); out.notes.push(`Left out ${bases(start)} of an incomplete first codon, as the record says.`); }
  const rest = seq.length % 3;
  // Bases are removed only when the record itself says the end is unfinished. Any other leftover is for the Check step.
  if (rest && /aa:TERM/i.test(except)) { seq = seq.slice(0, -rest); out.notes.push(`Left out ${bases(rest)} of an unfinished stop codon, as the record says.`); }
  else if (rest && place.openEnd) { seq = seq.slice(0, -rest); out.notes.push(`Left out ${bases(rest)} of an incomplete last codon.`); }
  if (place.openStart || place.openEnd) out.notes.push(`The record is partial: the gene's ${place.openStart && place.openEnd ? "start and end are" : place.openStart ? "start is" : "end is"} missing.`);
  if (/aa:Sec/i.test(except)) out.notes.push("Uses a stop codon to code for selenocysteine. The Check step will report it, because the test can't read it.");
  if (!seq) return { ...out, problem: "it has no bases" };
  return { ...out, pieces: place.pieces, dna: seq, codeId: code, protein: compareProtein(seq, code, first(f, "translation").replace(/\s+/g, "").toUpperCase()) };
}

/** Throws an Error with a message written for the user. */
export function parseGenBank(text: string): GbRecord[] {
  return text.replace(/^\uFEFF/, "").split(/^\/\/[ \t]*\r?$/m).filter((t) => /^LOCUS\s/m.test(t)).map((raw) => {
    const lines = raw.slice(raw.search(/^LOCUS\s/m)).split(/\r?\n|\r/), at = (re: RegExp) => lines.findIndex((l) => re.test(l));
    const word = (re: RegExp) => { const l = lines[at(re)]; return l ? l.trim().split(/\s+/)[1] ?? "" : ""; };
    const features = at(/^FEATURES/), origin = at(/^ORIGIN/);
    const head = features < 0 ? lines : lines.slice(0, features), real = (v: string) => (v === "." ? "" : v);
    const table = features < 0 ? [] : lines.slice(features + 1).slice(0, Math.max(0, lines.slice(features + 1).findIndex((l) => /^\S/.test(l))) || undefined);
    const accession = real(word(/^VERSION\s/)) || real(word(/^ACCESSION\s/)) || word(/^LOCUS\s/) || "unnamed record";
    const source = readFeatures(table, "source")[0], line = head.find((l) => /^\s+ORGANISM\s/.test(l))?.replace(/^\s+ORGANISM\s+/, "").trim() ?? "";
    const organism = real((source && first(source, "organism")) || line);
    if (/^LOCUS\s.*\d\s+aa\b/.test(lines[0])) return { accession, organism, length: 0, codings: [], problem: "it is a protein record. Open the matching nucleotide record instead" };
    const dna = origin < 0 ? "" : lines.slice(origin + 1).map((l) => l.replace(/[\s\d]+/g, "")).join("").toUpperCase().replace(/U/g, "T");
    if (!dna) return { accession, organism, length: 0, codings: [], problem: "the file has no bases, only notes. On NCBI, choose “GenBank (full)” as the format and download it again" };
    const seen = new Set<string>();
    // Transcripts of one gene often share their coding part. One copy of it is enough.
    const codings = readFeatures(table, "CDS").filter((f) => { const k = f.location.replace(/\s+/g, ""); return !seen.has(k) && !!seen.add(k); }).map((f) => coding(f, dna));
    const usable = codings.some((c) => !c.problem);
    return { accession, organism, length: dna.length, codings, problem: usable ? null : codings.length ? `its coding sequence can't be used: ${codings[0].problem}` : "no coding sequence is marked in it" };
  });
}

const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();
/** The genes found, most widely shared first. */
export function geneList(records: GbRecord[]): { gene: string; records: number }[] {
  const by = new Map<string, { gene: string; records: number }>();
  for (const r of records) for (const g of new Map(r.codings.filter((c) => !c.problem).map((c) => [c.gene.toLowerCase(), c.gene]))) by.set(g[0], { gene: by.get(g[0])?.gene ?? g[1], records: (by.get(g[0])?.records ?? 0) + 1 });
  return [...by.values()].sort((a, b) => b.records - a.records || a.gene.localeCompare(b.gene));
}
/** The coding sequence to use from each record: a position in its list, "out", or null while the user must choose. */
export type Choice = number | "out" | null;
export function suggest(records: GbRecord[], gene: string | null): Choice[] {
  return records.map((r) => {
    if (r.problem) return "out";
    const usable = r.codings.flatMap((c, i) => (c.problem ? [] : [i]));
    if (usable.length === 1) return usable[0];
    const fits = gene === null ? [] : usable.filter((i) => same(r.codings[i].gene, gene));
    return fits.length === 1 ? fits[0] : null;
  });
}
/** The longest version of a gene, for records that list several. */
export const longest = (r: GbRecord, gene: string | null): Choice =>
  r.codings.flatMap((c, i) => (c.problem || (gene !== null && !same(c.gene, gene)) ? [] : [i])).sort((a, b) => r.codings[b].dna.length - r.codings[a].dna.length)[0] ?? null;

export const sayPieces = (pieces: Piece[], of?: number) => {
  const back = pieces.length > 0 && pieces.every((p) => p.back), n = (v: number) => v.toLocaleString("en");
  return `${pieces.length > 3 ? `${pieces.length} pieces between bases ${n(Math.min(...pieces.map((p) => p.from)))} and ${n(Math.max(...pieces.map((p) => p.to)))}` : `bases ${pieces.map((p) => `${n(p.from)} to ${n(p.to)}`).join(", ")}`}${of ? ` of ${n(of)}` : ""}${back ? ", read from the opposite strand" : ""}`;
};

export interface Picked { records: FastaRecord[]; sources: Source[]; codes: number[]; log: string[] }
/** Turns the choices into named sequences. Species names are used, with the accession added where a species repeats. */
export function pick(records: GbRecord[], choices: Choice[]): Picked {
  const used = records.flatMap((r, i) => { const c = choices[i]; return typeof c === "number" ? [{ r, c: r.codings[c] }] : []; });
  const base = (r: GbRecord) => safeName((r.organism || r.accession).trim().replace(/\s+/g, "_")), count = new Map<string, number>();
  for (const { r } of used) count.set(base(r).toLowerCase(), (count.get(base(r).toLowerCase()) ?? 0) + 1);
  const name = (r: GbRecord) => (r.organism && count.get(base(r).toLowerCase())! > 1 ? `${base(r)}_${safeName(r.accession)}` : base(r));
  return {
    records: used.map(({ r, c }) => ({ header: name(r), seq: c.dna })),
    sources: used.map(({ r, c }) => ({ accession: r.accession, organism: r.organism, gene: c.gene, where: sayPieces(c.pieces), of: r.length })),
    codes: [...new Set(used.map((x) => x.c.codeId))],
    log: [
      ...used.map(({ r, c }) => `${name(r)}: took the coding sequence of ${c.gene} from ${r.accession}, ${sayPieces(c.pieces, r.length)}.${c.notes.length ? ` ${c.notes.join(" ")}` : ""}${typeof c.protein === "number" ? ` Its translation differs from the record's own protein at ${c.protein} position${c.protein === 1 ? "" : "s"}.` : ""}`),
      ...records.flatMap((r, i) => (choices[i] === "out" ? [`Left out ${r.accession}${r.organism ? ` (${r.organism})` : ""}${r.problem ? `: ${r.problem}` : ""}.`] : [])),
    ],
  };
}
export const withSources = (seqs: Seq[], sources: Source[]): Seq[] => seqs.map((s, i) => ({ ...s, source: sources[i] }));
