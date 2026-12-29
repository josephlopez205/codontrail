import { EMPTY, withAlignment, type Doc } from "./analysis";
import { trimFinalStops } from "./checks";
import { alignCodons } from "./engine";
import { parseFasta, prepare } from "./fasta";
import { parseMeme } from "./meme";
import { parseNewick } from "./tree";

const stopNote = (names: string[]) => (names.length ? [`Removed the final stop codon from ${names.length} sequence${names.length === 1 ? "" : "s"}: ${names.join(", ")}.`] : []);
export const trimLog = (d: Pick<Doc, "seqs" | "excluded" | "codeId">) => stopNote(trimFinalStops(d.seqs.filter((s) => !d.excluded.includes(s.id)), d.codeId).trimmed);

export function fromFasta(text: string, title: string, codeId: number): { doc: Doc; log: string[] } {
  const { seqs, log } = prepare(parseFasta(text));
  const doc = { ...EMPTY, title, codeId, seqs };
  return { doc, log: [`Imported ${seqs.length} sequence${seqs.length === 1 ? "" : "s"} from ${title}.`, ...log, ...trimLog(doc)] };
}

async function text(path: string): Promise<string> {
  const r = await fetch(path);
  if (!r.ok) throw new Error("The example could not be loaded. Check your connection and try again.");
  return r.text();
}
export const EXAMPLES = {
  lysozyme: { title: "Primate lysozyme example", file: "lysozyme", result: "/example/meme.json", check: null, sequences: 7, codons: 130, date: "2026-12-29" },
  globin: { title: "Vertebrate beta-globin example", file: "globin", result: "/example/globin-meme.json", check: "/example/globin-species-tree.json", sequences: 17, codons: 144, date: "2026-12-29" },
} as const;
export type Example = keyof typeof EXAMPLES;

export async function exampleInput(which: Example): Promise<{ doc: Doc; log: string[] }> {
  const e = EXAMPLES[which], [fasta, tree] = await Promise.all([text(`/example/${e.file}.fasta`), text(`/example/${e.file}.nwk`)]);
  const { doc, log } = fromFasta(fasta, e.title, 1);
  return { doc: { ...doc, example: which, tree: parseNewick(tree), treeSource: "yours" }, log: [...log, "Added the example's tree."] };
}
export async function savedExampleResult(which: Example): Promise<NonNullable<Doc["result"]>> {
  const e = EXAMPLES[which], [json, extra] = await Promise.all([text(e.result), e.check ? text(e.check) : null]);
  const settings = { sequences: e.sequences, codons: e.codons, masked: 0, tree: "from the example", code: "Standard (most nuclear genes)", seconds: null, date: e.date, origin: "example" as const };
  if (!extra) return { json, parsed: parseMeme(json), settings };
  const c: { newick: string; meme: unknown } = JSON.parse(extra), again = JSON.stringify(c.meme);
  return { json, parsed: parseMeme(json), settings, checks: [{ kind: "tree", label: "Species tree", masked: [], newick: c.newick, json: again, parsed: parseMeme(again), seconds: null }] };
}
/** The saved result is offered only while the example is exactly as it was when HyPhy ran. */
export const isPristineExample = (d: Doc) => d.example !== false && d.codeId === 1 && !d.excluded.length && !d.dropped.length && !d.masked.length && d.treeSource === "yours" && !Object.keys(d.decisions).length;
export async function exampleFinished(which: Example): Promise<{ doc: Doc; log: string[] }> {
  const { doc, log } = await exampleInput(which);
  const [rows, result] = await Promise.all([alignCodons(doc.seqs, 1).result, savedExampleResult(which)]);
  return { doc: { ...withAlignment(doc, rows), result }, log: [...log, `Aligned ${rows.length} sequences as codons.`, "Opened the saved MEME result for this example.", ...(result.checks ? ["Opened a second saved run that uses the accepted species tree."] : [])] };
}

/** Opens a MEME file made elsewhere, with its alignment when the user has it. */
export function fromResult(json: string, title: string, fasta?: string): { doc: Doc; log: string[] } {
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
