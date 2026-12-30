import { applyMask, backTranslate, type Row } from "./align";
import { branchNewick, branchProgress, inner } from "./branches";
import { geneProgress } from "./gene";
import { getCode, translate } from "./codes";
import { parseFasta, toFasta, type Seq } from "./fasta";
import { parseMeme, readProgress, type MemeResult } from "./meme";
import { gardProgress, type Section } from "./recombination";
import type { Node } from "./tree";

/** Changes whenever a file in public/tools does. Set in vite.config.ts. */
declare const __TOOLS__: string;

export interface Run<T> { result: Promise<T>; cancel: () => void }
export class Cancelled extends Error { constructor() { super("Cancelled"); } }
interface Job { tool: "hyphy" | "kalign" | "fasttree"; args: string[]; files: Record<string, string>; outputs: string[] }

/** Starts one program in its own worker, so the page stays responsive and Cancel always works. */
function run(job: Job, onLine: (line: string) => void = () => {}): Run<Record<string, string | null>> {
  const worker = new Worker(`/tools/tool-worker.js?v=${__TOOLS__}`);
  let cancel = () => {};
  const result = new Promise<Record<string, string | null>>((resolve, reject) => {
    const tail: string[] = [];
    const end = (act: () => void) => { worker.terminate(); act(); };
    const line = (text: string) => { tail.push(text); if (tail.length > 30) tail.shift(); onLine(text); };
    cancel = () => end(() => reject(new Cancelled()));
    worker.onmessage = ({ data }) => {
      if (data.type === "log") line(data.line);
      else if (data.type === "biowasm") { if (data.value.type === "update") line(String(data.value.text)); }
      else if (data.type === "failed") end(() => reject(new Error(/memory|out of bounds/i.test(data.message) ? "The browser ran out of memory." : `The program stopped: ${data.message}`)));
      else if (data.type === "done") {
        const missing = job.outputs.some((o) => !data.files[o]);
        if (data.exitCode || missing) {
          const why = tail.filter((l) => /error|fail|invalid|unable/i.test(l)).slice(-2).join(" ");
          end(() => reject(new Error(why || "The program stopped before it finished.")));
        } else end(() => resolve(data.files));
      }
    };
    worker.onerror = (e) => end(() => reject(new Error(e.message || "The program could not be loaded. Check your connection and try again.")));
    worker.postMessage(job);
  });
  return { result, cancel: () => cancel() };
}
const then = <A, B>(r: Run<A>, f: (a: A) => B): Run<B> => ({ result: r.result.then(f), cancel: r.cancel });

/** Aligns the proteins with Kalign, then puts the original codons back. */
export function alignCodons(seqs: Seq[], codeId: number): Run<Row[]> {
  const code = getCode(codeId);
  const input = toFasta(seqs.map((s) => ({ name: s.id, dna: translate(s.dna, code) })));
  return then(run({ tool: "kalign", args: ["-i", "/in.fa", "-f", "fasta", "-o", "/out.fa"], files: { "/in.fa": input }, outputs: ["/out.fa"] }),
    (f) => backTranslate(seqs, parseFasta(f["/out.fa"]!), codeId));
}

const idFasta = (rows: Row[]) => toFasta(rows.map((r) => ({ name: r.id, dna: r.codons.join("") })));

/** Builds a tree whose tips are sequence ids. Inner labels are FastTree's SH-like support, from 0 to 1. */
export const buildTree = (rows: Row[]): Run<string> =>
  then(run({ tool: "fasttree", args: ["-nt", "-gtr", "-out", "/out.nwk", "/in.fa"], files: { "/in.fa": idFasta(rows) }, outputs: ["/out.nwk"] }), (f) => f["/out.nwk"]!);

export interface Progress { phase: string; done: number; total: number }

export function runMeme(rows: Row[], masked: ReadonlySet<number>, newick: string, codeId: number, threshold: number, onProgress: (p: Progress) => void): Run<string> {
  return then(run({
    tool: "hyphy",
    args: ["LIBPATH=/hyphy", "/hyphy/TemplateBatchFiles/SelectionAnalyses/MEME.bf", "--code", getCode(codeId).hyphy, "--alignment", "/in.fasta", "--tree", "/in.nwk", "--branches", "All", "--pvalue", String(threshold), "--output", "/out.json"],
    files: { "/in.fasta": idFasta(applyMask(rows, masked)), "/in.nwk": newick }, outputs: ["/out.json"],
  }, (line) => { const p = readProgress(line); if (p) onProgress({ phase: "Testing site pattern", ...p }); }), (f) => f["/out.json"]!);
}

/** Runs MEME on each section by itself, with that section's tree, and puts the sites back in order. */
export function runSections(rows: Row[], masked: ReadonlySet<number>, sections: Section[], codeId: number, threshold: number, onProgress: (p: Progress) => void): Run<string> {
  let now: Run<string> | null = null, stopped = false;
  const go = async () => {
    const out: { from: number; to: number; meme: unknown }[] = [];
    for (const [i, s] of sections.entries()) {
      if (stopped) throw new Cancelled();
      const part = rows.map((r) => ({ ...r, codons: r.codons.slice(s.from - 1, s.to) })), hidden = new Set([...masked].filter((m) => m >= s.from && m <= s.to).map((m) => m - s.from + 1));
      now = runMeme(part, hidden, s.newick, codeId, threshold, (p) => onProgress({ ...p, phase: `Section ${i + 1} of ${sections.length}, site pattern` }));
      out.push({ from: s.from, to: s.to, meme: JSON.parse(await now.result) });
    }
    return JSON.stringify({ sections: out });
  };
  return { result: go(), cancel: () => { stopped = true; now?.cancel(); } };
}
export function parseSections(json: string): MemeResult {
  const parts = (JSON.parse(json).sections as { from: number; to: number; meme: unknown }[]).map((s) => ({ ...s, parsed: parseMeme(JSON.stringify(s.meme)) }));
  return { ...parts[0].parsed, codons: parts[parts.length - 1].to, sites: parts.flatMap((s) => s.parsed.sites.map((x) => ({ ...x, site: x.site + s.from - 1 }))) };
}

/** Looks for recombination with GARD, in nucleotide mode (HyPhy's default) and its faster search, which suits a check made before the test. */
export function runGard(rows: Row[], masked: ReadonlySet<number>, onProgress: (p: Progress) => void): Run<string> {
  return then(run({
    tool: "hyphy", args: ["LIBPATH=/hyphy", "/hyphy/TemplateBatchFiles/GARD.bf", "--type", "nucleotide", "--mode", "Faster", "--alignment", "/in.fasta", "--output", "/out.json"],
    files: { "/in.fasta": idFasta(applyMask(rows, masked)) }, outputs: ["/out.json"],
  }, (line) => { const p = gardProgress(line); if (p) onProgress(p); }), (f) => f["/out.json"]!);
}

/** Tests the whole gene with BUSTED, on every branch. The silent rate may vary between sites, which is HyPhy's default and avoids false signals. */
export function runBusted(rows: Row[], masked: ReadonlySet<number>, newick: string, codeId: number, onProgress: (p: Progress) => void): Run<string> {
  return then(run({
    tool: "hyphy",
    args: ["LIBPATH=/hyphy", "/hyphy/TemplateBatchFiles/SelectionAnalyses/BUSTED.bf", "--code", getCode(codeId).hyphy, "--alignment", "/in.fasta", "--tree", "/in.nwk", "--branches", "All", "--srv", "Yes", "--output", "/out.json"],
    files: { "/in.fasta": idFasta(applyMask(rows, masked)), "/in.nwk": newick }, outputs: ["/out.json"],
  }, (line) => { const p = geneProgress(line); if (p) onProgress(p); }), (f) => f["/out.json"]!);
}

/** Tests branches with aBSREL. Null means every branch. The tree comes from branchTree. */
export function runAbsrel(rows: Row[], masked: ReadonlySet<number>, tree: Node, chosen: ReadonlySet<string> | null, codeId: number, onProgress: (p: Progress) => void): Run<string> {
  const read = branchProgress(inner(tree).length);
  return then(run({
    tool: "hyphy",
    args: ["LIBPATH=/hyphy", "/hyphy/TemplateBatchFiles/SelectionAnalyses/aBSREL.bf", "--code", getCode(codeId).hyphy, "--alignment", "/in.fasta", "--tree", "/in.nwk", "--branches", chosen ? "Foreground" : "All", "--output", "/out.json"],
    files: { "/in.fasta": idFasta(applyMask(rows, masked)), "/in.nwk": branchNewick(tree, chosen ?? undefined) }, outputs: ["/out.json"],
  }, (line) => { const p = read(line); if (p) onProgress(p); }), (f) => f["/out.json"]!);
}
