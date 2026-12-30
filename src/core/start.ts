import { EMPTY, withAlignment, type Doc } from "./analysis";
import { inner, parseAbsrel, type BranchRun } from "./branches";
import { trimFinalStops } from "./checks";
import { getCode } from "./codes";
import { alignCodons } from "./engine";
import { parseFasta, prepare, type FastaRecord } from "./fasta";
import { isGenBank, parseGenBank, withSources, type GbRecord, type Picked } from "./genbank";
import { isBusted, parseBusted, type GeneRun } from "./gene";
import { parseMeme } from "./meme";
import { parseGard, type Recombination } from "./recombination";
import { parseNewick } from "./tree";

const stopNote = (names: string[]) => (names.length ? [`Removed the final stop codon from ${names.length} sequence${names.length === 1 ? "" : "s"}: ${names.join(", ")}.`] : []);
export const trimLog = (d: Pick<Doc, "seqs" | "excluded" | "codeId">) => stopNote(trimFinalStops(d.seqs.filter((s) => !d.excluded.includes(s.id)), d.codeId).trimmed);

export const fromFasta = (text: string, title: string, codeId: number) => fromRecords(parseFasta(text), title, codeId);
export function fromRecords(records: FastaRecord[], title: string, codeId: number): { doc: Doc; log: string[] } {
  const { seqs, log } = prepare(records);
  const doc = { ...EMPTY, title, codeId, seqs };
  return { doc, log: [`Imported ${seqs.length} sequence${seqs.length === 1 ? "" : "s"} from ${title}.`, ...log, ...trimLog(doc)] };
}

/** Sorts files by what they hold, whatever they are called. Every file must be of one kind. */
export function readSequences(files: { name: string; text: string }[]): { fasta: FastaRecord[] } | { genbank: GbRecord[] } {
  const inFile = <T,>(f: { name: string; text: string }, work: (t: string) => T): T => {
    try { return work(f.text); } catch (e) { throw files.length > 1 && e instanceof Error ? new Error(`${f.name}: ${e.message}`) : e; }
  };
  const gb = files.filter((f) => isGenBank(f.text));
  if (gb.length === files.length) return { genbank: gb.flatMap((f) => parseGenBank(f.text)) };
  const fasta = files.filter((f) => !gb.includes(f)).flatMap((f) => inFile(f, parseFasta));
  if (gb.length) throw new Error(`These files mix GenBank (${gb[0].name}) and FASTA (${files.find((f) => !gb.includes(f))!.name}). Choose one kind at a time.`);
  return { fasta };
}
export function fromGenBank(picked: Picked, title: string): { doc: Doc; log: string[] } {
  const { seqs, log } = prepare(picked.records), doc = { ...EMPTY, title, codeId: picked.codes[0], seqs: withSources(seqs, picked.sources) };
  return { doc, log: [`Imported ${seqs.length} coding sequence${seqs.length === 1 ? "" : "s"} from GenBank records.`, ...picked.log, ...(doc.codeId === 1 ? [] : [`Set the genetic code to ${getCode(doc.codeId).name}, as the records say.`]), ...log, ...trimLog(doc)] };
}

async function text(path: string): Promise<string> {
  const r = await fetch(path);
  if (!r.ok) throw new Error("The example could not be loaded. Check your connection and try again.");
  return r.text();
}
export const EXAMPLES = {
  lysozyme: { title: "Primate lysozyme example", file: "lysozyme", gene: "/example/busted.json", geneCheck: null, result: "/example/meme.json", check: null, branches: null, branchCheck: null, gard: null, sequences: 7, codons: 130, date: "2026-12-29" },
  globin: { title: "Vertebrate beta-globin example", file: "globin", gene: "/example/globin-busted.json", geneCheck: "/example/globin-busted-species-tree.json", result: "/example/globin-meme.json", check: "/example/globin-species-tree.json", branches: "/example/globin-absrel.json", branchCheck: "/example/globin-absrel-species-tree.json", gard: "/example/globin-gard.json", sequences: 17, codons: 144, date: "2026-12-29" },
} as const;
export type Example = keyof typeof EXAMPLES;

export async function exampleInput(which: Example): Promise<{ doc: Doc; log: string[] }> {
  const e = EXAMPLES[which], [fasta, tree] = await Promise.all([text(`/example/${e.file}.fasta`), text(`/example/${e.file}.nwk`)]);
  const { doc, log } = fromFasta(fasta, e.title, 1);
  return { doc: { ...doc, example: which, tree: parseNewick(tree), treeSource: "yours" }, log: [...log, "Added the example's tree."] };
}
const savedSettings = (which: Example) => { const e = EXAMPLES[which]; return { sequences: e.sequences, codons: e.codons, masked: 0, tree: "from the example", code: "Standard (most nuclear genes)", seconds: null, date: e.date, origin: "example" as const }; };
function branchRun(json: string, settings: BranchRun["settings"]): BranchRun {
  const parsed = parseAbsrel(json), newick = parsed.tree.replace(/;?\s*$/, ";"), known = new Set(inner(parseNewick(newick)).map((n) => n.label));
  if (parsed.branches.some((b) => !known.has(b.name))) throw new Error("The branches in this result don't match its tree.");
  return { newick, names: parsed.names, all: parsed.branches.every((b) => b.tested), json, parsed, settings };
}
/** The saved run of every branch, for examples that have one. */
export async function savedExampleBranches(which: Example): Promise<BranchRun[]> {
  const { branches, branchCheck } = EXAMPLES[which];
  if (!branches) return [];
  const [json, again] = await Promise.all([text(branches), text(branchCheck)]), run = branchRun(json, savedSettings(which)), other = branchRun(again, run.settings);
  return [{ ...run, checks: [{ kind: "tree", label: "Species tree", masked: [], newick: other.newick, json: again, parsed: other.parsed, seconds: null }] }];
}
/** The saved whole-gene test. Beta-globin also has a run on the accepted species tree. */
export async function savedExampleGene(which: Example): Promise<GeneRun> {
  const e = EXAMPLES[which], [json, extra] = await Promise.all([text(e.gene), e.geneCheck ? text(e.geneCheck) : null]), run = { json, parsed: parseBusted(json), settings: savedSettings(which) };
  if (!extra) return run;
  const c: { newick: string; busted: unknown } = JSON.parse(extra), again = JSON.stringify(c.busted);
  return { ...run, checks: [{ kind: "tree", label: "Species tree", masked: [], newick: c.newick, json: again, parsed: parseBusted(again), seconds: null }] };
}
/** The saved recombination check, for examples that have one. */
export async function savedExampleGard(which: Example): Promise<Recombination> {
  const json = await text(EXAMPLES[which].gard!);
  return { json, parsed: parseGard(json), seconds: null, date: EXAMPLES[which].date };
}
export async function savedExampleResult(which: Example): Promise<NonNullable<Doc["result"]>> {
  const e = EXAMPLES[which], [json, extra] = await Promise.all([text(e.result), e.check ? text(e.check) : null]);
  const settings = savedSettings(which);
  if (!extra) return { json, parsed: parseMeme(json), settings };
  const c: { newick: string; meme: unknown } = JSON.parse(extra), again = JSON.stringify(c.meme);
  return { json, parsed: parseMeme(json), settings, checks: [{ kind: "tree", label: "Species tree", masked: [], newick: c.newick, json: again, parsed: parseMeme(again), seconds: null }] };
}
/** The saved result is offered only while the example is exactly as it was when HyPhy ran. */
export const isPristineExample = (d: Doc) => d.example !== false && d.codeId === 1 && !d.excluded.length && !d.dropped.length && !d.masked.length && d.treeSource === "yours" && !Object.keys(d.decisions).length;
export async function exampleFinished(which: Example): Promise<{ doc: Doc; log: string[] }> {
  const { doc, log } = await exampleInput(which);
  const [rows, result, gene, branchRuns, recombination] = await Promise.all([alignCodons(doc.seqs, 1).result, savedExampleResult(which), savedExampleGene(which), savedExampleBranches(which), EXAMPLES[which].gard ? savedExampleGard(which) : null]);
  return { doc: { ...withAlignment(doc, rows), result, gene, branchRuns, recombination }, log: [...log, `Aligned ${rows.length} sequences as codons.`, "Opened the saved MEME result for this example.", "Opened the saved BUSTED result for this example.", ...(result.checks ? ["Opened a second saved run that uses the accepted species tree."] : []), ...(branchRuns.length ? ["Opened the saved aBSREL results for this example."] : []), ...(recombination ? ["Opened the saved recombination check for this example."] : [])] };
}

const isAbsrel = (json: string) => /"info"\s*:\s*"aBSREL/.test(json);
/** These results bring no alignment of their own, so they open at once. */
export const standsAlone = (json: string) => isAbsrel(json) || isBusted(json);
/** Opens a MEME, BUSTED or aBSREL file made elsewhere. MEME can bring its alignment. */
export function fromResult(json: string, title: string, fasta?: string): { doc: Doc; log: string[] } {
  if (isAbsrel(json)) {
    const parsed = parseAbsrel(json), settings = { sequences: parsed.sequences, codons: parsed.codons, masked: 0, tree: "from the file", code: "not recorded in the file", seconds: null, date: "", origin: "file" as const };
    return { doc: { ...EMPTY, title, branchRuns: [branchRun(json, settings)] }, log: [`Opened a saved aBSREL result, ${title}.`] };
  }
  if (isBusted(json)) {
    const parsed = parseBusted(json), settings = { sequences: parsed.sequences, codons: parsed.codons, masked: 0, tree: "from the file", code: "not recorded in the file", seconds: null, date: "", origin: "file" as const };
    return { doc: { ...EMPTY, title, gene: { json, parsed, settings } }, log: [`Opened a saved BUSTED result, ${title}.`] };
  }
  const parsed = parseMeme(json);
  let rows: Doc["rows"] = null;
  if (fasta) {
    const records = parseFasta(fasta).map((r) => ({ ...r, seq: r.seq.toUpperCase().replace(/U/g, "T") }));
    if (records.some((r) => r.seq.length !== parsed.codons * 3)) throw new Error(`This alignment doesn't fit the result. The result has ${parsed.codons} sites, so every aligned sequence should have ${parsed.codons * 3} bases, gaps included.`);
    if (parsed.sequences && records.length !== parsed.sequences) throw new Error(`This alignment has ${records.length} sequences, but the result was made from ${parsed.sequences}.`);
    rows = records.map((r, i) => ({ id: `t${i + 1}`, name: r.header.split(/\s+/)[0], codons: r.seq.match(/.{3}/g) ?? [] }));
  }
  return {
    doc: { ...EMPTY, title, rows, result: { json, parsed, settings: { sequences: parsed.sequences, codons: parsed.codons, masked: 0, tree: "from the file", code: "not recorded in the file", seconds: null, date: "", origin: "file" } } },
    log: [`Opened a saved MEME result, ${title}.`],
  };
}
