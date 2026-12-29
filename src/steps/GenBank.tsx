import { useMemo, useState } from "react";
import { getCode } from "../core/codes";
import { geneList, longest, pick, sayPieces, suggest, type Choice, type GbRecord } from "../core/genbank";
import { fromGenBank } from "../core/start";
import { useStore } from "../core/store";
import { Notice, plural, StepHead, Why } from "../ui/bits";

/** The whole record as a bar, with the part that is kept filled in. */
function KeptBar({ record, choice }: { record: GbRecord; choice: number }) {
  return <span className="kept" aria-hidden="true">{record.codings[choice].pieces.map((p, i) => <i key={i} style={{ left: `${((p.from - 1) / record.length) * 100}%`, width: `${((p.to - p.from + 1) / record.length) * 100}%` }} />)}</span>;
}

/** Shown between choosing GenBank files and importing them, so nothing is cut out unseen. */
export function GenBankStep({ records, title, onCancel }: { records: GbRecord[]; title: string; onCancel: () => void }) {
  const { start } = useStore();
  const [gene, setGene] = useState<string | null>(null), [choices, setChoices] = useState<Choice[]>(() => suggest(records, null));
  const genes = useMemo(() => geneList(records), [records]), shown = records.map((r, i) => ({ r, i })).filter((x) => !x.r.problem), bad = records.filter((r) => r.problem);
  const several = shown.some((x) => new Set(x.r.codings.filter((c) => !c.problem).map((c) => c.gene.toLowerCase())).size > 1);
  const open = choices.flatMap((c, i) => (c === null ? [i] : [])), picked = useMemo(() => pick(records, choices), [records, choices]);
  const used = shown.flatMap(({ r, i }) => { const c = choices[i]; return typeof c === "number" ? [{ r, i, c: r.codings[c] }] : []; }), names = new Map(used.map((u, k) => [u.i, picked.records[k].header]));
  const set = (i: number, c: Choice) => setChoices((v) => v.map((x, k) => (k === i ? c : x)));
  const usedGenes = [...new Map(used.map((u) => [u.c.gene.toLowerCase(), u.c.gene])).values()], differ = used.filter((u) => typeof u.c.protein === "number"), mixed = picked.codes.length > 1;
  const versions = open.filter((i) => longest(records[i], gene) !== null), askGene = several && gene === null && open.length > 0;
  return <>
    <StepHead title={!shown.length ? "No coding sequence to use" : askGene ? "Which gene do you want to compare?" : open.length ? `Choose a coding sequence for ${plural(open.length, "record")}` : `Found the coding sequence in ${plural(used.length, "record")}`}>
      {!shown.length ? "None of these records can be used. The reasons are below." : askGene ? "Some records hold several genes. Pick one, and CodonTrail finds it in each record." : open.length ? "These records list more than one that could fit." : "Only the coding part is kept. Check it here, then continue."}</StepHead>
    {!!bad.length && <Notice level={shown.length ? "caution" : "stop"} title={`${plural(bad.length, "record")} can't be used`}><ul className="notes">{bad.slice(0, 8).map((r, k) => <li key={k}><strong>{r.accession}</strong>{r.organism && ` (${r.organism})`}: {r.problem}.</li>)}</ul>{bad.length > 8 && <p>And {bad.length - 8} more.</p>}</Notice>}
    {several && <div className="field"><label htmlFor="gene">Gene</label>
      <select id="gene" value={gene ?? ""} onChange={(e) => { const g = e.target.value || null; setGene(g); setChoices(suggest(records, g)); }}>
        <option value="">Choose a gene</option>{genes.map((g) => <option key={g.gene} value={g.gene}>{g.gene} (in {g.records} of {records.length} records)</option>)}</select></div>}
    {!askGene && !!open.length && <div className="row">
      {!!versions.length && <button className="btn" onClick={() => setChoices((v) => v.map((c, i) => (c === null ? longest(records[i], gene) : c)))}>Use the longest version in each</button>}
      <button className="btn quiet" onClick={() => setChoices((v) => v.map((c) => (c === null ? "out" : c)))}>Leave out {open.length === 1 ? "this record" : `these ${open.length} records`}</button></div>}
    {mixed && <Notice level="stop" title="These records use different genetic codes"><p>They use {picked.codes.map((c) => `“${getCode(c).name}”`).join(" and ")}. The test can only read one code at a time, so leave out the records that don't belong.</p></Notice>}
    {!askGene && usedGenes.length > 1 && <Notice level="caution" title="The gene names differ"><p>The records say {usedGenes.slice(0, 6).join(", ")}{usedGenes.length > 6 && ` and ${usedGenes.length - 6} more`}. Species often use different names for the same gene, but a related copy of a gene would mislead the test. Make sure these match.</p></Notice>}
    {!!differ.length && <Notice level="caution" title={`${plural(differ.length, "sequence")} ${differ.length === 1 ? "doesn't" : "don't"} match the protein in the record`}><p>{differ.slice(0, 6).map((u) => `${names.get(u.i)} differs at ${plural(u.c.protein as number, "position")}`).join(". ")}. Read the record's notes on NCBI before you use {differ.length === 1 ? "it" : "them"}.</p></Notice>}
    {!!shown.length && !askGene && <section className="panel"><div className="row between"><h2>{plural(shown.length, "record")}</h2><span className="muted">{title}</span></div>
      <div className={`scroll ${shown.length > 12 ? "tall long" : ""}`} tabIndex={0} role="region" aria-label="GenBank records"><table className="records"><thead><tr><th>Use</th><th>Species</th><th>Coding sequence</th><th>Part of the record that is kept</th><th>Compared with its protein</th></tr></thead><tbody>
        {shown.map(({ r, i }) => { const c = choices[i], usable = r.codings.map((x, k) => ({ x, k })).filter(({ x }) => !x.problem), got = typeof c === "number" ? r.codings[c] : null, who = names.get(i) ?? (r.organism || r.accession); return <tr key={i} className={c === "out" ? "out" : ""}>
          <td className="use"><label className="tick"><input type="checkbox" checked={c !== "out"} aria-label={`Use ${who}, ${r.accession}`} onChange={(e) => set(i, e.target.checked ? suggest([r], gene)[0] : "out")} /></label></td>
          <td><span className="mono">{who}</span><br /><span className="small muted">{r.accession}</span></td>
          <td>{c === "out" ? <span className="muted">Left out</span> : usable.length > 1 ? <select aria-label={`Coding sequence for ${who}, ${r.accession}`} value={c ?? ""} onChange={(e) => set(i, e.target.value === "" ? null : Number(e.target.value))}><option value="">Choose one</option>{usable.map(({ x, k }) => <option key={k} value={k}>{x.gene}, {plural(Math.floor(x.dna.length / 3), "codon")}{x.product && x.product !== x.gene ? `, ${x.product}` : ""}</option>)}</select>
            : <>{got!.gene}{got!.product && got!.product !== got!.gene && <span className="muted">, {got!.product}</span>}</>}
            {got?.notes.map((n) => <p key={n} className="small muted">{n}</p>)}</td>
          <td>{got && <><KeptBar record={r} choice={c as number} /><span className="small muted">{got.pieces.length === 1 && got.pieces[0].from === 1 && got.pieces[0].to === r.length ? `all ${r.length.toLocaleString("en")} bases` : sayPieces(got.pieces, r.length)}</span></>}</td>
          <td data-label="Compared with its protein: ">{got && (got.protein === "same" ? <span className="tag ok">Matches</span> : got.protein === "none" ? <span className="muted">No protein given</span> : <span className="tag caution">Differs at {got.protein}</span>)}</td></tr>; })}
      </tbody></table></div>
      {picked.codes.length === 1 && <p>Genetic code: <strong>{getCode(picked.codes[0]).name}</strong>, as given in the {used.length === 1 ? "record" : "records"}.</p>}</section>}
    <Why title="What is happening here?"><p>A GenBank record often holds more than the gene's coding part, such as untranslated ends, introns or whole neighboring genes. The record also says where the coding sequence (CDS) starts and stops. CodonTrail follows those positions exactly and doesn't guess.</p><p>Most records also include the protein. CodonTrail translates what it cut out and compares the two, so a mistake would show up here.</p></Why>
    <div className="step-foot row between"><button className="btn quiet" onClick={onCancel}>Choose other files</button>
      {!!shown.length && <div className="row">{(open.length > 0 || mixed || !used.length) && <span className="muted" id="why-not">{askGene ? "Pick a gene first." : open.length ? `Choose for ${plural(open.length, "record")} first.` : mixed ? "Settle the genetic code first." : "Use at least one record."}</span>}
        <button className="btn primary" disabled={open.length > 0 || mixed || !used.length} aria-describedby="why-not" onClick={() => { const r = fromGenBank(picked, usedGenes.length === 1 ? `${usedGenes[0]} from GenBank` : title); start(r.doc, "import", r.log); onCancel(); }}>Use {!used.length ? "the coding sequences" : used.length === 1 ? "this coding sequence" : `these ${used.length} coding sequences`}</button></div>}</div>
  </>;
}
