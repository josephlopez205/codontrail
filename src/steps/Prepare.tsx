import { useMemo, useState } from "react";
import { activeRows, openIssues, regionKey, hasResult, noResult, resetAlignment, resetResult, undecided, withAlignment, working, type Doc } from "../core/analysis";
import type { Fix, Issue } from "../core/checks";
import { CODES, getCode } from "../core/codes";
import { alignCodons, Cancelled } from "../core/engine";
import { divergence, GAP, type Row } from "../core/align";
import type { GbRecord } from "../core/genbank";
import { exampleInput, fromRecords, fromResult, standsAlone, readSequences, trimLog, type Example } from "../core/start";
import { useStore } from "../core/store";
import { parseNewick, tips } from "../core/tree";
import { StepFoot, useRun } from "../pages/Analyze";
import { GenBankStep } from "./GenBank";
import { go } from "../router";
import { AlignmentGrid } from "../ui/AlignmentGrid";
import { FileButton, Notice, plural, StepHead, Why } from "../ui/bits";

const FASTA = ".fa,.fasta,.fas,.fna,.ffn,.cds,.txt,.seq", GENBANK = ".gb,.gbk,.gbff,.genbank,.gbwithparts,.gp", TREE = ".nwk,.newick,.tree,.tre,.treefile,.nex,.txt";
const read = async (f: File) => { if (f.size > 50e6) throw new Error("This file is larger than 50 MB. CodonTrail works on one gene at a time."); return f.text(); };
const message = (e: unknown) => (e instanceof Error ? e.message : "This file could not be read.");

const gapless = (rows: Row[]) => rows.every((r) => !r.codons.includes(GAP));

const EXAMPLE_CARDS: [Example, string, string][] = [
  ["globin", "Beta-globin", "17 vertebrates. All three tests find evidence of selection. They take from minutes to an hour, but saved results are included."],
  ["lysozyme", "Lysozyme", "7 primates. The test finds no sites, which is a common outcome. A run takes about a minute."],
];
export function ImportStep() {
  const { doc, start, edit, clear } = useStore();
  const [error, setError] = useState(""), [pasting, setPasting] = useState(false), [pasted, setPasted] = useState(""), [over, setOver] = useState(false);
  const [codeId, setCodeId] = useState(doc.codeId), [busy, setBusy] = useState(false), [confirm, setConfirm] = useState(false);
  const has = doc.seqs.length > 0, [found, setFound] = useState<{ records: GbRecord[]; title: string } | null>(null);
  const attempt = async (work: () => Promise<void> | void) => { setError(""); setBusy(true); try { await work(); } catch (e) { setError(message(e)); } finally { setBusy(false); } };
  const load = (files: { name: string; text: string }[], title: string) => {
    const r = readSequences(files);
    if ("genbank" in r) { setFound({ records: r.genbank, title }); return; }
    const made = fromRecords(r.fasta, title, codeId); start(made.doc, "import", made.log); setPasting(false); setPasted("");
  };
  const open = (files: File[]) => attempt(async () => {
    if (files.reduce((n, f) => n + f.size, 0) > 50e6) throw new Error("These files add up to more than 50 MB. CodonTrail works on one gene at a time.");
    load(await Promise.all(files.map(async (f) => ({ name: f.name, text: await read(f) }))), files.length === 1 ? files[0].name : `${files.length} files`);
  });
  const addTree = (f: File) => attempt(async () => {
    const tree = parseNewick(await read(f));
    edit("import", `Added a tree with ${tips(tree).length} tips from ${f.name}.`, () => ({ tree, treeSource: "yours", decisions: {}, ...noResult }));
  });
  if (found && !has) return <GenBankStep {...found} onCancel={() => setFound(null)} />;
  return <>
    <StepHead title={has ? "Your sequences are in" : "Bring your sequences"}>{has ? "Check that the list looks right, then continue." : "You need the coding DNA (CDS) of one gene, from at least 3 species. FASTA and GenBank files both work, and nothing has to be aligned."}</StepHead>
    {error && <Notice level="stop" live title="That didn't work"><p>{error}</p></Notice>}
    {hasResult(doc) && !has && <Notice level="caution" title={`You have a result open: ${doc.title}`} actions={<button className="btn" onClick={() => go("/analyze/results")}>Go to the result</button>}><p>Importing sequences starts a new analysis and closes it.</p></Notice>}
    {!has && <div className={`drop ${over ? "over" : ""}`} onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)} onDrop={(e) => { e.preventDefault(); setOver(false); const f = [...e.dataTransfer.files]; if (f.length) open(f); }}>
      <h2>Drop your sequence files here</h2><p>FASTA or GenBank. Add one file, or one for each species.</p><p className="muted">Nothing is uploaded. This page reads the files on your computer.</p>
      <div className="row center"><FileButton className="btn primary" label="Choose files" accept={`${FASTA},${GENBANK}`} onFiles={open} /><button className="btn" aria-expanded={pasting} onClick={() => setPasting(!pasting)}>Paste sequences</button></div>
      {pasting && <form className="paste" onSubmit={(e) => { e.preventDefault(); attempt(() => load([{ name: "pasted text", text: pasted }], "pasted sequences")); }}><label htmlFor="paste">Sequences in FASTA or GenBank format</label>
        <textarea id="paste" rows={8} spellCheck={false} value={pasted} onChange={(e) => setPasted(e.target.value)} placeholder={">Homo_sapiens\nATGGCC...\n>Pan_troglodytes\nATGGCC..."} /><button className="btn primary" disabled={!pasted.trim()}>Import pasted sequences</button></form>}
    </div>}
    <div className="field"><label htmlFor="code">Genetic code</label>
      <select id="code" value={has ? doc.codeId : codeId} onChange={(e) => { const id = Number(e.target.value); setCodeId(id); if (has) edit("import", [`Changed the genetic code to ${getCode(id).name}.`, ...trimLog({ ...doc, codeId: id })], (d) => ({ codeId: id, accepted: [], ...resetAlignment(d) })); }}>
        {CODES.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>
      <p className="small muted">Keep “Standard” for genes in the cell nucleus. Change it for mitochondrial genes and a few unusual organisms.{!has && " GenBank files set this for you."}</p></div>
    {has && <>
      <section className="panel"><div className="row between"><h2>{plural(doc.seqs.length, "sequence")}</h2><span className="muted">{doc.title}</span></div>
        <div className="scroll tall" tabIndex={0} role="region" aria-label="Sequence list"><table><thead><tr><th>Name</th><th className="num">Bases</th><th>Starts with</th></tr></thead><tbody>
          {doc.seqs.map((s) => <tr key={s.id}><td className="mono">{s.name}{s.name !== s.original && <span className="small muted"> (was {s.original})</span>}{s.source && <span className="small muted"> {s.source.gene}, {s.source.accession}</span>}{doc.excluded.includes(s.id) && <span className="tag"> Excluded</span>}</td><td className="num">{s.dna.length.toLocaleString("en")}</td><td className="mono">{s.dna.slice(0, 15)}{s.dna.length > 15 && "…"}</td></tr>)}
        </tbody></table></div></section>
      <section className="panel"><h2>Tree <span className="muted">(optional)</span></h2>
        <p>{doc.tree && doc.treeSource === "yours" ? `Added, with ${plural(tips(doc.tree).length, "tip")}. You'll match its names to your sequences in step 5.` : "If you have a tree of these species, add it now or in step 5. CodonTrail can also build one for you."}</p>
        <div className="row"><FileButton label={doc.tree ? "Replace the tree" : "Add a tree file"} accept={TREE} onFile={addTree} /></div></section>
    </>}
    {!has && <section className="panel"><h2>Or practice with an example</h2><div className="choices">
      {EXAMPLE_CARDS.map(([which, name, why]) => <div key={which} className="stack"><p><strong>{name}.</strong> {why}</p><div className="row"><button className="btn" disabled={busy} onClick={() => attempt(async () => { const r = await exampleInput(which); start(r.doc, "import", r.log); })}>Use the {name.toLowerCase()} example</button></div></div>)}</div></section>}
    {!has && <><Why title="Where do I find coding sequences?"><p>On NCBI, open the gene, choose <strong>Orthologs</strong>, select your species and download the <strong>CDS</strong> as FASTA. On Ensembl, open the gene, choose <strong>Orthologues</strong> and download the CDS sequences. Pick one sequence per species.</p><p>You can also use whole NCBI nucleotide records, such as an mRNA. Open the record, choose <strong>Send to</strong>, then <strong>File</strong>, and pick <strong>GenBank (full)</strong> as the format. CodonTrail finds the coding part in it.</p></Why>
      <OpenResult /></>}
    {has && <div className="row">{confirm ? <><span>Delete this analysis from this browser?</span><button className="btn" onClick={() => clear().then(() => go("/analyze/import"))}>Delete it</button><button className="btn quiet" onClick={() => setConfirm(false)}>Keep it</button></> : <button className="btn quiet" onClick={() => setConfirm(true)}>Start over with other sequences</button>}</div>}
    <StepFoot next={has ? { label: "Check the sequences", to: "check" } : undefined} />
  </>;
}

function OpenResult() {
  const { start } = useStore();
  const [json, setJson] = useState<{ text: string; name: string } | null>(null), [error, setError] = useState("");
  const open = (work: () => ReturnType<typeof fromResult>) => { try { const r = work(); start(r.doc, "file", r.log); go("/analyze/results"); } catch (e) { setError(message(e)); } };
  return <Why title="Already have a result from HyPhy?"><p>Open a MEME, BUSTED or aBSREL <code>.json</code> file to explore it here. For MEME, you can add the alignment it was made from to see the codons behind each site.</p>
    {error && <Notice level="stop" live title="That file can't be opened"><p>{error}</p></Notice>}
    <div className="row"><FileButton label={json ? `Result: ${json.name}` : "Choose the result file"} accept=".json" onFile={async (f) => { setError(""); const t = await f.text(); if (standsAlone(t)) { setJson(null); open(() => fromResult(t, f.name)); } else setJson({ text: t, name: f.name }); }} />
      {json && <><FileButton label="Add the alignment and open" accept={FASTA} onFile={async (f) => { const t = await f.text(); setError(""); open(() => fromResult(json.text, json.name, t)); }} /><button className="btn quiet" onClick={() => open(() => fromResult(json.text, json.name))}>Open without it</button></>}</div></Why>;
}

export function CheckStep() {
  const { doc, edit } = useStore(), issues = useMemo(() => openIssues(doc), [doc]);
  const [all, setAll] = useState(false), stops = issues.filter((i) => i.level === "stop").length, trimmed = trimLog(doc), left = working(doc).length;
  const names = (ids: string[]) => doc.seqs.filter((s) => ids.includes(s.id)).map((s) => s.name).join(", ");
  const fix = (issue: Issue, f: Fix) => {
    if (f.do === "accept") edit("check", `Reviewed and kept: ${issue.title}.`, (d) => ({ accepted: [...d.accepted, issue.key] }));
    else if (f.do === "code") edit("check", [`Changed the genetic code to ${getCode(f.codeId).name}.`, ...trimLog({ ...doc, codeId: f.codeId })], (d) => ({ codeId: f.codeId, accepted: [], ...resetAlignment(d) }));
    else edit("check", `Excluded ${names(f.ids)}. Reason: ${issue.title}.`, (d) => ({ excluded: [...d.excluded, ...f.ids], ...resetAlignment(d) }));
  };
  const perSeq = issues.filter((i) => i.level === "stop" && i.ids.length === 1), ids = [...new Set(perSeq.flatMap((i) => i.ids))];
  return <>
    <StepHead title={stops ? `${plural(stops, "problem")} to fix` : issues.length ? `${plural(issues.length, "thing")} worth a look` : "Your sequences look good"}>{stops ? "These would give wrong results, so the test stays locked until each one is settled." : issues.length ? "None of these block the test. Decide on them now or continue." : `All ${left} sequences read cleanly from start to end.`}</StepHead>
    {ids.length > 3 && left - ids.length >= 3 && <div className="row"><button className="btn" onClick={() => edit("check", `Excluded ${ids.length} sequences with problems: ${names(ids)}.`, (d) => ({ excluded: [...d.excluded, ...ids], ...resetAlignment(d) }))}>Exclude all {ids.length} sequences with problems</button></div>}
    {(all ? issues : issues.slice(0, 12)).map((i) => <Notice key={i.key} level={i.level} title={i.title} actions={i.fixes.map((f) => <button key={f.label} className={f.do === "accept" ? "btn quiet" : "btn"} onClick={() => fix(i, f)}>{f.label}</button>)}><p>{i.why}</p></Notice>)}
    {issues.length > 12 && !all && <button className="btn quiet" onClick={() => setAll(true)}>Show {issues.length - 12} more</button>}
    {trimmed.map((t) => <Notice key={t} level="ok" title="Final stop codons removed"><p>{t} The test can't use them, and removing them doesn't change the protein.</p></Notice>)}
    {!!doc.excluded.length && <section className="panel"><h2>Excluded</h2><ul className="plain">{doc.seqs.filter((s) => doc.excluded.includes(s.id)).map((s) => <li key={s.id} className="row"><span className="mono">{s.name}</span><button className="btn quiet" onClick={() => edit("check", `Brought back ${s.name}.`, (d) => ({ excluded: d.excluded.filter((x) => x !== s.id), ...resetAlignment(d) }))}>Bring back</button></li>)}</ul></section>}
    <Why title="What is being checked?"><p>That every sequence is DNA, divides evenly into codons, has no stop codon in the middle, has its own name, and isn't a copy of another. Mistakes here can look like real biology later on.</p></Why>
    <StepFoot back="import" next={{ label: "Continue to alignment", to: "align" }} blocked={stops ? `Fix ${plural(stops, "problem")} first.` : null} />
  </>;
}

export function AlignStep() {
  const { doc, edit } = useStore(), run = useRun(), seqs = working(doc), [selected, setSelected] = useState<number | null>(null);
  const align = async () => {
    const r = alignCodons(seqs, doc.codeId); run.begin(r.cancel);
    try { const rows = await r.result; edit("align", `Aligned ${rows.length} sequences as codons with Kalign 4.0.0. The alignment has ${rows[0].codons.length} sites${gapless(rows) ? " and needed no gaps" : ""}.`, (d) => withAlignment(d, rows)); }
    catch (e) { if (!(e instanceof Cancelled)) run.setError(message(e)); } finally { run.end(); }
  };
  return <>
    <StepHead title={doc.rows ? "Your codons are lined up" : "Line up the codons"}>{doc.rows ? (gapless(activeRows(doc)) ? `No gaps were needed. All ${activeRows(doc).length} sequences are ${doc.rows[0].codons.length} codons long and line up from end to end.` : "Every original base is still there. Only gaps were added.") : "Each column should hold the same position of the gene in every species."}</StepHead>
    {run.error && <Notice level="stop" live title="The alignment didn't finish"><p>{run.error} Your sequences are unchanged, so you can try again.</p></Notice>}
    {doc.rows ? <section className="panel"><AlignmentGrid rows={activeRows(doc)} codeId={doc.codeId} masked={new Set(doc.masked)} regions={doc.regions} selected={selected} onSelect={setSelected} /></section>
      : <section className="panel hero-action"><ol className="recipe"><li><strong>Translate</strong>each sequence into protein</li><li><strong>Align</strong>the proteins with Kalign</li><li><strong>Put back</strong>your original codons</li></ol>
        {run.busy ? <><progress aria-label="Aligning" /><p role="status">Aligning {seqs.length} sequences…</p><button className="btn" onClick={run.stop}>Cancel</button></> : <button className="btn primary big" onClick={align}>Align {seqs.length} sequences</button>}</section>}
    {doc.rows && gapless(activeRows(doc)) && <Why title="Is it right to have no gaps?"><p>A gap marks a place where some species gained or lost codons. If none did, there is nothing to mark. Equal lengths alone don't prove the match, so the next step also flags stretches where few sequences agree.</p>
      {doc.example === "lysozyme" && <p>These lysozymes cover only the finished protein, without the signal peptide or the stop codon, so all seven start and end at the same place. Any two share at least 82% of their amino acids. Slide one along by one to three codons and that drops to 10% or less.</p>}</Why>}
    <Why title="Why go through protein?"><p>Proteins change more slowly than DNA, so they line up more reliably. It also keeps codons whole: a gap is always three bases wide, which the selection test requires.</p></Why>
    <StepFoot back="check" next={doc.rows ? { label: "Review the alignment", to: "review" } : undefined} />
  </>;
}

export function ReviewStep() {
  const { doc, edit } = useStore(), open = undecided(doc), rows = activeRows(doc), masked = useMemo(() => new Set(doc.masked), [doc.masked]);
  const [selected, setSelected] = useState<number | null>(open[0]?.from ?? null), [anchor, setAnchor] = useState<number | null>(null);
  const range: [number, number] | null = selected && anchor && anchor !== selected ? [Math.min(anchor, selected), Math.max(anchor, selected)] : null;
  const [from, to] = range ?? [selected ?? 0, selected ?? 0];
  const span = Array.from({ length: from ? to - from + 1 : 0 }, (_, i) => from + i), allMasked = span.length > 0 && span.every((s) => masked.has(s));
  const say = (a: number, b: number) => (a === b ? `site ${a}` : `sites ${a} to ${b}`);
  const setMask = (sites: number[], on: boolean) => (d: Doc): Partial<Doc> => ({ ...resetResult(d), masked: on ? [...new Set([...d.masked, ...sites])].sort((a, b) => a - b) : d.masked.filter((m) => !sites.includes(m)) });
  const decide = (keys: Doc["regions"], mask: boolean) => {
    const sites = keys.flatMap((r) => Array.from({ length: r.to - r.from + 1 }, (_, i) => r.from + i));
    const what = keys.length === 1 ? say(keys[0].from, keys[0].to) : `${keys.length} flagged regions (${sites.length} sites)`;
    edit("review", mask ? `Masked ${what}.` : `Reviewed and kept ${what}.`, (d) => ({ ...(mask ? setMask(sites, true)(d) : {}), decided: [...d.decided, ...keys.map(regionKey)] }));
    const next = open.find((r) => !keys.includes(r)); setSelected(next?.from ?? selected); setAnchor(null);
  };
  const close = useMemo(() => divergence(rows) < 0.01, [rows]);
  return <>
    <StepHead title={open.length ? `${plural(open.length, "region")} to look at` : doc.regions.length ? "All regions reviewed" : "No doubtful regions found"}>{open.length ? "Misaligned codons can look like selection. For each region, keep it or mask it." : "Scroll through once yourself. You can still mask any site that looks wrong."}</StepHead>
    <div className="two"><section className="panel"><AlignmentGrid rows={rows} codeId={doc.codeId} masked={masked} regions={open} selected={selected} range={range} onSelect={(s, extend) => { setAnchor(extend ? anchor ?? selected : null); setSelected(s); }} />
      {selected && <div className="row"><button className="btn" onClick={() => edit("review", `${allMasked ? "Unmasked" : "Masked"} ${say(from, to)}.`, setMask(span, !allMasked))}>{allMasked ? "Unmask" : "Mask"} {say(from, to)}</button><span className="small muted">Shift-click selects several sites.</span></div>}</section>
      <section className="stack">
        {close && <Notice level="caution" title="These sequences are almost identical"><p>Less than 1% of bases differ, so there is very little for the test to work with. If they come from one species, dN/dS results are also hard to interpret.</p></Notice>}
        {open.slice(0, 6).map((r) => <Notice key={regionKey(r)} level="caution" title={r.from === r.to ? `Site ${r.from}` : `Sites ${r.from} to ${r.to}`} actions={<><button className="btn" onClick={() => decide([r], true)}>Mask {plural(r.to - r.from + 1, "codon")}</button><button className="btn quiet" onClick={() => decide([r], false)}>Keep</button><button className="btn quiet" onClick={() => { setAnchor(null); setSelected(r.from); }}>Show</button></>}><p>Here, {r.reason}.</p></Notice>)}
        {open.length > 6 && <p className="muted">{open.length - 6} more after these.</p>}
        {open.length > 1 && <div className="row"><button className="btn" onClick={() => decide(open, true)}>Mask all {open.length}</button><button className="btn quiet" onClick={() => decide(open, false)}>Keep all</button></div>}
        {!open.length && <Notice level="ok" title={doc.masked.length ? `${plural(doc.masked.length, "codon")} masked` : "Nothing is masked"}><p>{doc.masked.length ? "Masked codons are left out of the test. All other sites keep their numbers." : "The whole alignment will be tested."}</p></Notice>}
        <Why title="Should I keep or mask?"><p><strong>Mask</strong> when the codons look scrambled, or when a few sequences sit beside long gaps and share nothing with their neighbors. <strong>Keep</strong> when the filled codons clearly match and some species simply lack them. If unsure, masking is the safer choice: you may lose a signal, but you won't invent one.</p></Why>
      </section></div>
    <StepFoot back="align" next={{ label: "Continue to tree", to: "tree" }} blocked={open.length ? `Decide on ${plural(open.length, "region")} first.` : null} />
  </>;
}
