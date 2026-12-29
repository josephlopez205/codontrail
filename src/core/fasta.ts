/** Where a sequence was cut out of a GenBank record. */
export interface Source { accession: string; organism: string; gene: string; where: string; of: number }
export interface Seq { id: string; name: string; original: string; dna: string; source?: Source }
export interface FastaRecord { header: string; seq: string }

/** Throws an Error with a message written for the user. */
export function parseFasta(text: string): FastaRecord[] {
  const clean = text.replace(/^\uFEFF/, "").trim();
  if (!clean) throw new Error("This file is empty.");
  if (/^#nexus/i.test(clean)) throw new Error("This is a NEXUS file. Export your sequences as FASTA and try again.");
  if (/^clustal/i.test(clean)) throw new Error("This is a Clustal alignment. Export your sequences as FASTA and try again.");
  if (/^PK\x03\x04/.test(clean)) throw new Error("This is a Word, Excel or ZIP file. Save the sequences as plain text in FASTA format.");
  if (/^\x1f/.test(clean)) throw new Error("This file is compressed. Unzip it first, then choose the file inside.");
  if (/^[\s\0]*.?SnapGene/.test(clean)) throw new Error("This is a SnapGene file. In SnapGene, export it as GenBank and try again.");
  if (/^ID\s{3}/.test(clean)) throw new Error("This is an EMBL file. Download the same record in GenBank or FASTA format and try again.");
  if (clean[0] !== ">") throw new Error("This doesn't look like FASTA or GenBank. In FASTA, each sequence needs a name line that starts with >, followed by its bases.");
  return clean.split(/\r?\n|\r/).reduce<FastaRecord[]>((out, line) => {
    if (line[0] === ">") out.push({ header: line.slice(1).trim(), seq: "" });
    else if (line[0] !== ";") out[out.length - 1].seq += line.replace(/\s+/g, "");
    return out;
  }, []);
}

export const toFasta = (rows: { name: string; dna: string }[]): string =>
  rows.map((r) => `>${r.name}\n${(r.dna.match(/.{1,60}/g) ?? []).join("\n")}\n`).join("");

/** Names that HyPhy, FastTree and Datamonkey all accept. */
export function safeName(header: string): string {
  const word = header.split(/\s+/)[0] || "sequence";
  const name = word.replace(/[^A-Za-z0-9_]+/g, "_").replace(/^_+|_+$/g, "") || "sequence";
  return /^\d/.test(name) ? `s_${name}` : name;
}

export function prepare(records: FastaRecord[]): { seqs: Seq[]; log: string[] } {
  const log: string[] = [];
  let lower = 0, rna = 0, gaps = 0;
  const seqs = records.map((r, i) => {
    let dna = r.seq;
    if (/[a-z]/.test(dna)) { lower++; dna = dna.toUpperCase(); }
    if (/U/.test(dna)) { rna++; dna = dna.replace(/U/g, "T"); }
    if (/[-.]/.test(dna)) { gaps++; dna = dna.replace(/[-.]/g, ""); }
    const original = r.header.split(/\s+/)[0] || `(no name, sequence ${i + 1})`;
    const name = safeName(r.header);
    if (name !== original) log.push(`Renamed "${original}" to "${name}" so every tool can read it.`);
    return { id: `t${i + 1}`, name, original, dna };
  });
  const n = (k: number) => `${k} sequence${k === 1 ? "" : "s"}`;
  if (lower) log.push(`Changed lowercase letters to capitals in ${n(lower)}.`);
  if (rna) log.push(`Changed U to T in ${n(rna)}.`);
  if (gaps) log.push(`Removed existing gaps from ${n(gaps)}. The Align step adds them again.`);
  return { seqs, log };
}
