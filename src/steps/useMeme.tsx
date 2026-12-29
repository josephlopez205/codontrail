import { useEffect, useRef, useState } from "react";
import type { Row } from "../core/align";
import { size } from "../core/analysis";
import { Cancelled, runMeme } from "../core/engine";
import { parseMeme, type MemeResult } from "../core/meme";
import { useStore } from "../core/store";
import { useRun } from "../pages/Analyze";

export const message = (e: unknown) => (e instanceof Error ? e.message : "Something went wrong.");
export const duration = (s: number) => (s < 90 ? `${Math.max(1, Math.round(s))} s` : s < 5400 ? `${Math.round(s / 60)} min` : `${(s / 3600).toFixed(1)} h`);
/* Rough seconds per site pattern and branch, measured in Chrome on the two test datasets. */
const PACE = 0.1;
export const estimate = (s: ReturnType<typeof size>) => s.patterns * (2 * s.sequences - 3) * PACE;
export const isLarge = (s: ReturnType<typeof size>) => s.sequences > 50 || estimate(s) > 1800;
export const roughTime = (guess: number) => (guess < 45 ? "Under 1 min" : `${duration(guess * 0.6)} to ${duration(guess * 2.5)}`);

/** One MEME run with progress. Keeps the screen awake and warns before the tab closes. */
export function useMeme() {
  const { doc } = useStore(), run = useRun();
  const [progress, setProgress] = useState<{ done: number; total: number; at: number } | null>(null), [now, setNow] = useState(0), began = useRef(0), first = useRef(0);
  useEffect(() => {
    if (!run.busy) return;
    const title = document.title, t = setInterval(() => setNow(Date.now()), 1000), warn = (e: BeforeUnloadEvent) => e.preventDefault();
    addEventListener("beforeunload", warn);
    let lock: { release: () => Promise<void> } | undefined, over = false;
    navigator.wakeLock?.request("screen").then((l) => { if (over) l.release(); else lock = l; }, () => {});
    return () => { clearInterval(t); removeEventListener("beforeunload", warn); over = true; lock?.release().catch(() => {}); document.title = title; };
  }, [run.busy]);
  /** Null when the run was cancelled or failed. A failure is in run.error. */
  const start = async (rows: Row[], masked: number[], newick: string): Promise<{ json: string; parsed: MemeResult; seconds: number } | null> => {
    began.current = Date.now(); first.current = 0; setNow(Date.now()); setProgress(null);
    const r = runMeme(rows, new Set(masked), newick, doc.codeId, doc.threshold, (done, total) => { if (!first.current) first.current = Date.now(); setProgress({ done, total, at: Date.now() }); document.title = `${Math.round((done / total) * 100)}% tested | CodonTrail`; });
    run.begin(r.cancel);
    try { const json = await r.result; return { json, parsed: parseMeme(json), seconds: Math.round((Date.now() - began.current) / 1000) }; }
    catch (e) { if (!(e instanceof Cancelled)) run.setError(message(e)); return null; } finally { run.end(); }
  };
  const elapsed = (now - began.current) / 1000, done = progress ? progress.done - 1 : 0;
  const remaining = progress && done > 4 ? (((progress.at - first.current) / 1000 / done) * (progress.total - done)) - (now - progress.at) / 1000 : null;
  const view = <><h2 role="status">{progress ? `Testing site pattern ${progress.done} of ${progress.total}` : "Preparing the model"}</h2>
    <progress aria-label="Test progress" value={progress ? done : undefined} max={progress?.total} />
    <p className="muted">Running for {duration(elapsed)}.{remaining !== null && remaining > 5 ? ` About ${duration(remaining)} left.` : ""} Sites with identical codons are tested together.</p><div className="row"><button className="btn" onClick={run.stop}>Cancel the test</button></div></>;
  return { run, start, view };
}
