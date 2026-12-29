import { useEffect, useMemo, useRef, useState } from "react";
import { hasResult, reached, STEPS } from "../core/analysis";
import { exampleFinished } from "../core/start";
import { useStore } from "../core/store";
import { translateCodon, getCode } from "../core/codes";
import { go, Link, useTitle } from "../router";
import { Morph } from "./Morph";

const WALK = [
  ["Import", "Drop in raw coding sequences", "One gene, several species. They can be messy and different lengths."],
  ["Check", "Catch problems early", "Stray stop codons, broken frames and copies are found and explained."],
  ["Align", "Line up the codons", "Matching positions fall into the same column. Gaps show what some species lack."],
  ["Review", "Set aside doubtful columns", "You decide what to keep. Nothing changes without you."],
  ["Tree", "Connect the species", "Bring a tree or let CodonTrail build one. Every name is matched."],
  ["Test", "Look for selection", "HyPhy tests each site, right here in your browser."],
  ["Results", "Understand what you found", "Every signal leads back to the codons behind it, with its limits beside it."],
] as const;

const still = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
function useStill() {
  const [v, set] = useState(still);
  useEffect(() => { const m = matchMedia("(prefers-reduced-motion: reduce)"), f = () => set(m.matches); m.addEventListener("change", f); return () => m.removeEventListener("change", f); }, []);
  return v;
}

export function Home() {
  useTitle("CodonTrail: from raw sequences to a selection test");
  const calm = useStill();
  return <main className="home"><Hero calm={calm} />
    <section className="walk-intro"><h2>Seven markers, one trail</h2><p>Follow four short sequences from start to finish. <a href="#try">Skip the walk</a></p></section>
    {calm ? <ol className="still-walk">{WALK.map(([n, t, p], i) => <li key={n}><Morph stage={i} /><h3>{i + 1}. {t}</h3><p>{p}</p></li>)}</ol> : <Hike />}
    <Demo /><Finding /><Privacy />
    <section className="last"><h2>Ready when your sequences are</h2><div className="row center"><Link className="btn blaze big" to="/analyze">Start with my sequences</Link><Link className="btn on-sign big" to="/guide">Read the guide</Link></div></section></main>;
}

const BIRDS = ["ATG", "GCC", "AAA", "GTC", "TTC", "GAA", "TGT"];
/* Where each bird starts (scattered) and ends (in formation). */
const FLOCK = [[-40, 60, 0, 0], [60, -50, 62, 30], [-90, -30, -62, 30], [120, 70, 124, 60], [-30, 120, -124, 60], [30, -90, 186, 90], [-150, 10, -186, 90]];
function Hero({ calm }: { calm: boolean }) {
  const { doc, start } = useStore(), [busy, setBusy] = useState(false), [error, setError] = useState(""), scene = useRef<SVGSVGElement>(null);
  const has = doc.seqs.length > 0 || hasResult(doc);
  useEffect(() => {
    if (calm) return;
    let frame = 0;
    const move = () => { frame ||= requestAnimationFrame(() => { frame = 0; if (scrollY < innerHeight * 1.2) scene.current?.style.setProperty("--y", String(scrollY)); }); };
    addEventListener("scroll", move, { passive: true }); return () => { removeEventListener("scroll", move); cancelAnimationFrame(frame); };
  }, [calm]);
  const example = async () => {
    if (has && !confirmReplace.current) { confirmReplace.current = true; setError(`This closes your current analysis (${doc.title}). Press the button again to continue.`); return; }
    setBusy(true); setError("");
    try { const r = await exampleFinished("globin"); start(r.doc, "import", r.log); go("/analyze/results"); } catch (e) { setError(e instanceof Error ? e.message : "The example could not be opened."); setBusy(false); }
  };
  const confirmReplace = useRef(false);
  return <section className="hero">
    <svg ref={scene} className="scene" viewBox="0 0 1440 760" preserveAspectRatio="xMidYMax slice" aria-hidden="true">
      <circle className="sun" cx="1080" cy="300" r="120" />
      <path className="r1" d="M0 430C120 380 200 330 330 350S520 440 640 400 820 260 950 280s200 130 300 110 140-60 190-70V760H0Z" />
      <path className="r2" d="M0 520c140-20 220-90 360-70s200 90 330 60 210-120 350-100 230 90 400 50V760H0Z" />
      <path className="r3" d="M0 610c200-60 330-30 480 0s300 20 450-30 320-60 510 0V760H0Z" />
      <path className="r4" d="M0 690c260-60 480-30 700-10s460 0 740-40V760H0Z" />
      <path className="way" d="M1010 760c-40-60 120-70 90-120s-150-40-110-90 120-40 90-90" />
      {[[985, 690, 1.15], [1118, 610, 0.85], [958, 540, 0.62], [1096, 474, 0.45]].map(([x, y, s], i) => <g key={i} transform={`translate(${x} ${y}) scale(${s})`}><rect className="post" x="-3" y="0" width="20" height="62" rx="2" /><rect className={i === 3 ? "m-here" : "mark"} x="1" y="7" width="12" height="26" rx="2" /></g>)}
      <g transform="translate(1080 130)">{FLOCK.map(([sx, sy, ex, ey], i) => <g key={i} className="bird" style={{ "--sx": `${sx}px`, "--sy": `${sy}px`, "--ex": `${ex}px`, "--ey": `${ey}px`, "--d": `${i * 90}ms` } as React.CSSProperties}>
        <g className="bob"><path className="wing" d="M-22 2C-34-16-46-14-54-4" /><path className="wing" d="M22 2C34-16 46-14 54-4" />
          {[...BIRDS[i]].map((b, k) => <g key={k}><rect className={`f${b}`} x={-20 + k * 13.4} y="-11" width="13.4" height="24" /><text className={`t${b}`} x={-13.3 + k * 13.4} y="6">{b}</text></g>)}</g></g>)}</g>
    </svg>
    <div className="hero-text"><h1>Follow the codons</h1><p>From raw coding sequences to a selection test, one clear step at a time. No code, no installation, and your data never leaves your computer.</p>
      <div className="row"><Link className="btn primary big" to={has ? `/analyze/${STEPS[reached(doc)]}` : "/analyze"}>{has ? "Continue my analysis" : "Start with my sequences"}</Link><button className="btn big" disabled={busy} onClick={example}>{busy ? "Opening…" : "See a finished example"}</button></div>
      {error && <p role="status" className="hero-note">{error}</p>}</div>
  </section>;
}

const blob = (cx: number, cy: number, r: number, k: number) => {
  const pts = Array.from({ length: 48 }, (_, i) => { const a = (i / 48) * Math.PI * 2, q = r * (1 + 0.1 * Math.sin(3 * a + k) + 0.05 * Math.sin(5 * a - k)); return `${(cx + q * 1.25 * Math.cos(a)).toFixed(1)} ${(cy + q * Math.sin(a)).toFixed(1)}`; });
  return `M${pts.join("L")}Z`;
};
/* Label positions beside each marker, clear of the path. */
const LABELS = [[0, 44], [20, 6], [-20, 6], [20, 34], [20, -8], [-20, -8], [-20, 6]];
const TRAIL = "M80 640C190 660 250 610 210 545S70 480 130 410 330 430 370 350 210 280 260 205 420 210 440 90";
function Hike() {
  const box = useRef<HTMLDivElement>(null), path = useRef<SVGPathElement>(null), hiker = useRef<SVGGElement>(null), [stage, setStage] = useState(0), [marks, setMarks] = useState<{ x: number; y: number }[]>([]);
  const contours = useMemo(() => [...[40, 75, 112, 150, 190, 232, 276].map((r) => blob(400, 120, r, 1)), ...[34, 66, 100, 136, 174].map((r) => blob(120, 520, r, 2.4))], []);
  useEffect(() => {
    const p = path.current!, total = p.getTotalLength();
    setMarks(WALK.map((_, i) => p.getPointAtLength((i / 6) * total)));
    let frame = 0;
    const draw = () => {
      frame = 0;
      const r = box.current!.getBoundingClientRect(), t = Math.min(1, Math.max(0, -r.top / (r.height - innerHeight)));
      const at = p.getPointAtLength(t * total), ahead = p.getPointAtLength(Math.min(total, t * total + 4));
      p.style.strokeDashoffset = String(1 - t);
      hiker.current!.style.transform = `translate(${at.x}px, ${at.y}px) scale(${ahead.x < at.x - 0.5 ? -1 : 1}, 1)`;
      hiker.current!.style.setProperty("--step", `${Math.sin(t * 90) * 26}deg`);
      setStage(Math.round(t * 6));
    };
    const on = () => { frame ||= requestAnimationFrame(draw); };
    draw(); addEventListener("scroll", on, { passive: true }); addEventListener("resize", on);
    return () => { removeEventListener("scroll", on); removeEventListener("resize", on); cancelAnimationFrame(frame); };
  }, []);
  const to = (i: number) => { const r = box.current!.getBoundingClientRect(); scrollTo({ top: scrollY + r.top + (i / 6) * (r.height - innerHeight), behavior: "smooth" }); };
  return <div ref={box} className="hike"><ol className="sr">{WALK.map(([n, t, p]) => <li key={n}>{t}. {p}</li>)}</ol>
    <div className="hike-view" aria-hidden="true">
      <svg className="map" viewBox="0 0 540 700" preserveAspectRatio="xMidYMid meet">
        {contours.map((d, i) => <path key={i} className="contour" d={d} />)}
        <path className="path-ahead" d={TRAIL} /><path ref={path} className="path-done" d={TRAIL} pathLength={1} />
        {marks.map((m, i) => <g key={i} className={`stop-mark ${i < stage ? "done" : i === stage ? "here" : ""}`} transform={`translate(${m.x} ${m.y})`} onClick={() => to(i)}><rect x="-24" y="-30" width="110" height="60" fill="transparent" /><rect className="flag" x="-9" y="-20" width="18" height="40" rx="3" /><text x={LABELS[i][0]} y={LABELS[i][1]} textAnchor={LABELS[i][0] < 0 ? "end" : "start"}>{WALK[i][0]}</text></g>)}
        <g ref={hiker} className="hiker"><g transform="translate(0 -12)">
          <path className="leg back" d="M0-14V10" /><path className="leg front" d="M0-14V10" />
          <rect className="pack" x="-18" y="-44" width="15" height="26" rx="5" /><path className="body" d="M-5-42H5Q9-42 9-36V-12H-7V-38Q-7-42-5-42Z" /><circle className="head" cx="3" cy="-52" r="8" /><path className="hat" d="M-9-54H15L10-58Q9-66 3-66T-4-58Z" /><path className="stick" d="M16-34V10M4-32 16-26" />
        </g></g>
      </svg>
      <div className="hike-card"><Morph stage={stage} /><div key={stage} className="caption"><h3>{WALK[stage][1]}</h3><p>{WALK[stage][2]}</p></div></div>
    </div></div>;
}

const TOY = { Human: "ATG GCC AAA GTC TTC GAA TGT", Gibbon: "ATG GCC AAA GTC TTC GAA TGT", Langur: "ATG GCC AAA TTC GAA TGT" };
function Demo() {
  const [gap, setGap] = useState(6), code = getCode(1);
  const rows = Object.entries(TOY).map(([n, s]) => { const c = s.split(" "); if (n === "Langur") c.splice(gap, 0, "---"); return { n, c }; });
  const wrong = rows[0].c.map((c, i) => rows[2].c[i] !== "---" && translateCodon(c, code) !== translateCodon(rows[2].c[i], code)), count = wrong.filter(Boolean).length;
  return <section className="demo" id="try"><div className="demo-text"><h2>Try it: one gap in the wrong place</h2><p>The langur sequence is missing one codon, so it needs a gap. Right now the gap sits in the wrong spot. Move it until the columns agree.</p>
    <div className="slider"><label htmlFor="gap">Position of the gap</label><div className="row"><button className="btn" aria-label="Move the gap left" disabled={gap === 0} onClick={() => setGap(gap - 1)}>←</button><input id="gap" type="range" min="1" max="7" value={gap + 1} onChange={(e) => setGap(Number(e.target.value) - 1)} /><button className="btn" aria-label="Move the gap right" disabled={gap === 6} onClick={() => setGap(gap + 1)}>→</button></div></div>
    <p className={`verdict ${count ? "" : "good"}`} role="status">{count ? <><strong>{count} false change{count === 1 ? "" : "s"}.</strong> A test would see fast evolution here, but it's only a misplaced gap.</> : <><strong>No changes at all.</strong> The “fast evolution” was never there. This is what the Review step helps you catch.</>}</p></div>
    <div className="toy" role="img" aria-label={`Three invented sequences. The gap is at position ${gap + 1}, and ${count} columns disagree.`}>{rows.map(({ n, c }) => <div key={n} className="toy-row"><span>{n}</span>{c.map((x, i) => <b key={i} className={x === "---" ? "gap" : wrong[i] && n === "Langur" ? "bad" : ""}>{[...x].map((b, k) => <i key={k} className={x === "---" ? "" : `b${b}`}>{b}</i>)}</b>)}</div>)}
      <p className="small">Invented sequences. Underlined codons give a different amino acid.</p></div></section>;
}
const Finding = () => <section className="finding"><div><p className="big">In a study of 12 fruit fly genomes, most of the sites that looked positively selected turned out to be misaligned.</p>
  <p><a href="https://doi.org/10.1101/gr.115949.110">Markova-Raina and Petrov 2011, Genome Research</a></p></div><p>That's why CodonTrail spends five of its seven steps getting the data right, and asks you to look at the codons behind every result.</p></section>;

function Privacy() {
  const ref = useRef<HTMLElement>(null), [seen, setSeen] = useState(false);
  useEffect(() => { const o = new IntersectionObserver(([e]) => { if (e.isIntersecting) { setSeen(true); o.disconnect(); } }, { threshold: 0.35 }); o.observe(ref.current!); return () => o.disconnect(); }, []);
  return <section ref={ref} className={`privacy ${seen ? "seen" : ""}`}>
    <svg viewBox="0 0 620 330" role="img" aria-label="The tools travel from the website into your computer. Your sequences stay inside it.">
      <rect className="pc" x="250" y="20" width="350" height="250" rx="14" /><path className="stand" d="M390 270h70l14 40h-98z" /><rect className="pc-in" x="266" y="36" width="318" height="218" rx="6" />
      <circle className="cloud" cx="86" cy="150" r="64" /><text className="lbl" x="86" y="240" textAnchor="middle">Website</text><path className="lane" d="M156 150H262" />
      {["Kalign", "FastTree", "HyPhy"].map((t, i) => <g key={t} className="tool" style={{ "--ty": `${62 + i * 56}px`, "--d": `${i * 260}ms` } as React.CSSProperties}><rect width="104" height="42" rx="8" /><text x="52" y="27" textAnchor="middle">{t}</text></g>)}
      {["ATG GCC AAA", "ATG GCT AAA", "ATG GCC AGA"].map((s, r) => <g key={r} transform={`translate(424 ${72 + r * 56})`}>{[...s.replace(/ /g, "")].map((b, i) => <g key={i}><rect className={`f${b}`} x={i * 14 + Math.floor(i / 3) * 5} width="14" height="26" /><text className={`t${b}`} x={i * 14 + 7 + Math.floor(i / 3) * 5} y="18">{b}</text></g>)}</g>)}
    </svg>
    <div><h2>The tools come to you</h2><p>The programs load into your browser and run there. Your sequences are never uploaded, and the page's security settings stop it from sending them to other websites.</p><Link to="/about">How privacy works</Link></div></section>;
}
