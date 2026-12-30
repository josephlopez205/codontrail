import { useEffect, useRef, useState } from "react";
import type { Row } from "../core/align";
import { size } from "../core/analysis";
import { Cancelled, type Progress, type Run } from "../core/engine";
import { useRun } from "../pages/Analyze";

export const message = (e: unknown) => (e instanceof Error ? e.message : "Something went wrong.");
export const duration = (s: number) => (s < 90 ? `${Math.max(1, Math.round(s))} s` : s < 5400 ? `${Math.round(s / 60)} min` : `${(s / 3600).toFixed(1)} h`);
/* Rough seconds per site pattern and branch, measured in Chrome on the two test datasets. */
const PACE = 0.1, GARD_PACE = 0.25;
export const estimate = (s: ReturnType<typeof size>) => s.patterns * (2 * s.sequences - 3) * PACE;
/* aBSREL refits the whole tree for each branch, so its time grows faster than the number of branches. Fitted to both examples. */
export const branchEstimate = (s: ReturnType<typeof size>) => s.patterns * (2 * s.sequences - 3) ** 2.5 * 0.00125;
/* BUSTED searches for the best fit across every site and branch at once. Even a tiny tree needs about a second per pattern. Fitted to three runs: 4, 7 and 17 sequences took 115, 161 and 2,992 s. */
export const geneEstimate = (s: ReturnType<typeof size>) => s.patterns * (1 + 0.0008 * (2 * s.sequences - 3) ** 2.95);
/** GARD refits a tree for each place a breakpoint could be, which is every base that varies. */
export function gardEstimate(rows: Row[], masked: ReadonlySet<number>): number {
  let varying = 0;
  for (let i = 0; i < (rows[0]?.codons.length ?? 0); i++) if (!masked.has(i + 1)) for (let k = 0; k < 3; k++) if (new Set(rows.map((r) => r.codons[i][k]).filter((b) => b !== "-")).size > 1) varying++;
  return varying * rows.length * GARD_PACE;
}
export const isLarge = (s: ReturnType<typeof size>, guess = estimate(s)) => s.sequences > 50 || guess > 1800;
export const roughTime = (guess: number) => (guess < 45 ? "Under 1 min" : `${duration(guess * 0.6)} to ${duration(guess * 2.5)}`);

/** One HyPhy run with progress. Keeps the screen awake and warns before the tab closes. */
export function useTest() {
  const run = useRun();
  const [progress, setProgress] = useState<(Progress & { at: number }) | null>(null), [now, setNow] = useState(0), began = useRef(0), first = useRef(0), [note, setNote] = useState("");
  useEffect(() => {
    if (!run.busy) return;
    const title = document.title, t = setInterval(() => setNow(Date.now()), 1000), warn = (e: BeforeUnloadEvent) => e.preventDefault();
    addEventListener("beforeunload", warn);
    let lock: { release: () => Promise<void> } | undefined, over = false;
    navigator.wakeLock?.request("screen").then((l) => { if (over) l.release(); else lock = l; }, () => {});
    return () => { clearInterval(t); removeEventListener("beforeunload", warn); over = true; lock?.release().catch(() => {}); document.title = title; };
  }, [run.busy]);
  /** Null when the run was cancelled or failed. A failure is in run.error. */
  const start = async <T,>(launch: (on: (p: Progress) => void) => Run<string>, parse: (json: string) => T, note = "This test has two rounds: choosing models, then testing."): Promise<{ json: string; parsed: T; seconds: number } | null> => {
    began.current = Date.now(); first.current = 0; setNow(Date.now()); setProgress(null); setNote(note);
    let phase = "";
    const r = launch((p) => { if (p.phase !== phase) { phase = p.phase; first.current = Date.now(); } setProgress({ ...p, at: Date.now() }); document.title = `${Math.round((p.done / p.total) * 100)}% | CodonTrail`; });
    run.begin(r.cancel);
    try { const json = await r.result; return { json, parsed: parse(json), seconds: Math.round((Date.now() - began.current) / 1000) }; }
    catch (e) { if (!(e instanceof Cancelled)) run.setError(message(e)); return null; } finally { run.end(); }
  };
  const elapsed = (now - began.current) / 1000, sites = progress?.phase === "Testing site pattern", done = progress ? Math.max(0, progress.done - (sites ? 1 : 0)) : 0;
  const remaining = progress && sites && done > 4 ? (((progress.at - first.current) / 1000 / done) * (progress.total - done)) - (now - progress.at) / 1000 : null;
  const view = <><h2 role="status">{progress ? `${progress.phase}${sites || progress.phase.endsWith("step") ? "" : ":"} ${progress.done} of ${progress.total}` : "Preparing the model"}</h2>
    <progress aria-label="Test progress" value={progress ? done : undefined} max={progress?.total} />
    <p className="muted">Running for {duration(elapsed)}.{remaining !== null && remaining > 5 ? ` About ${duration(remaining)} left.` : ""}{progress && (sites ?  " Sites with identical codons are tested together." : ` ${note}`)}</p><div className="row"><button className="btn" onClick={run.stop}>Cancel the test</button></div></>;
  return { run, start, view };
}
