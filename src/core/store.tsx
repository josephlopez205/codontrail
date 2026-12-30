import { createContext, useContext, useEffect, useLayoutEffect, useMemo, useReducer, useRef, useState, type ReactNode } from "react";
import { EMPTY, hasResult, type Doc, type Step } from "./analysis";

export interface LogEntry { time: string; step: string; text: string }
interface State { doc: Doc; past: Doc[]; log: LogEntry[] }
type Action =
  | { type: "load"; state: State }
  | { type: "start"; doc: Doc; log: LogEntry[] }
  | { type: "edit"; patch: (d: Doc) => Partial<Doc>; log: LogEntry[] }
  | { type: "undo"; entry: LogEntry };

const blank: State = { doc: EMPTY, past: [], log: [] };
function reduce(s: State, a: Action): State {
  if (a.type === "load") return a.state;
  if (a.type === "start") return { doc: a.doc, past: [], log: a.log };
  if (a.type === "undo") return s.past.length ? { doc: s.past[s.past.length - 1], past: s.past.slice(0, -1), log: [...s.log, a.entry] } : s;
  return { doc: { ...s.doc, ...a.patch(s.doc) }, past: [...s.past.slice(-49), s.doc], log: [...s.log, ...a.log] };
}

/* One saved analysis in this browser's own storage. The connection stays open, so a save starts at once. */
let connection: Promise<IDBDatabase> | null = null;
const open = () => connection ??= new Promise<IDBDatabase>((ok, no) => {
  const r = indexedDB.open("codontrail", 1), drop = () => { connection = null; };
  r.onupgradeneeded = () => r.result.createObjectStore("saved");
  r.onsuccess = () => { r.result.onclose = drop; r.result.onversionchange = () => { r.result.close(); drop(); }; ok(r.result); };
  r.onerror = () => { drop(); no(r.error); };
});
async function saved<T>(mode: IDBTransactionMode, act: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open();
  return new Promise<T>((ok, no) => {
    const t = db.transaction("saved", mode), r = act(t.objectStore("saved"));
    t.oncomplete = () => ok(r.result); t.onerror = () => no(t.error); t.onabort = () => no(t.error);
    if (mode === "readwrite") t.commit?.(); // don't wait for the request's reply, in case the page is closing
  });
}

export interface Store {
  doc: Doc; log: LogEntry[]; canUndo: boolean; ready: boolean; saveFailed: boolean;
  start: (doc: Doc, step: Step | "file", lines: string[]) => void;
  edit: (step: Step, text: string | string[], patch: (d: Doc) => Partial<Doc>) => void;
  undo: () => void; clear: () => Promise<void>;
}
const Context = createContext<Store | null>(null);
export const useStore = (): Store => useContext(Context)!;

export function StoreProvider({ children }: { children: ReactNode }) {
  const [s, send] = useReducer(reduce, blank);
  const [ready, setReady] = useState(false), [saveFailed, setSaveFailed] = useState(false);
  const live = useRef(false), savedResult = useRef<unknown[]>([null, null, EMPTY.branchRuns, null, EMPTY.seqs]);
  useEffect(() => {
    let current = true;
    saved("readonly", (o) => o.get("current")).then((v) => { if (current && v?.version === 1 && !live.current) send({ type: "load", state: { doc: { ...EMPTY, ...v.doc, example: v.doc.example === true ? "lysozyme" : v.doc.example ?? false }, past: [], log: v.log } }); })
      .catch(() => {}).finally(() => { if (current) setReady(true); });
    return () => { current = false; };
  }, []);
  // A layout effect runs before the change is drawn, so whatever the user can see is already being saved.
  useLayoutEffect(() => {
    if (!ready || (!s.doc.seqs.length && !hasResult(s.doc))) return;
    const save = () => { saved("readwrite", (o) => o.put({ version: 1, doc: s.doc, log: s.log }, "current")).then(() => setSaveFailed(false), () => setSaveFailed(true)); };
    // Imported sequences and results, which can take hours to make, are saved at once. Small edits wait briefly.
    const now = [s.doc.result, s.doc.gene, s.doc.branchRuns, s.doc.recombination, s.doc.seqs];
    if (now.some((v, i) => v !== savedResult.current[i])) { savedResult.current = now; save(); return; }
    const t = setTimeout(save, 200);
    return () => clearTimeout(t);
  }, [s, ready]);
  const store = useMemo<Store>(() => {
    const entries = (step: string, text: string | string[]) => [text].flat().map((t) => ({ time: new Date().toISOString(), step, text: t }));
    return {
      doc: s.doc, log: s.log, canUndo: s.past.length > 0, ready, saveFailed,
      start: (doc, step, lines) => { live.current = true; send({ type: "start", doc, log: entries(step, lines) }); },
      edit: (step, text, patch) => send({ type: "edit", patch, log: entries(step, text) }),
      undo: () => send({ type: "undo", entry: entries("undo", `Undid: ${[...s.log].reverse().find((l) => l.step !== "undo")?.text ?? "the last change"}`)[0] }),
      clear: async () => { send({ type: "load", state: blank }); await saved("readwrite", (o) => o.delete("current")).catch(() => {}); },
    };
  }, [s, ready, saveFailed]);
  return <Context.Provider value={store}>{children}</Context.Provider>;
}
