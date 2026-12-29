import { useMemo, useState } from "react";
import { methods } from "../core/methods";
import { useStore } from "../core/store";

/** Draft methods text, built from what was done. The user completes the brackets. */
export function MethodsPanel() {
  const { doc } = useStore(), m = useMemo(() => methods(doc), [doc]), [said, setSaid] = useState("");
  if (!m) return null;
  const copy = async () => { try { await navigator.clipboard.writeText(`${m.text}\n\nReferences\n${m.refs.join("\n")}`); setSaid("Copied."); } catch { setSaid("Your browser blocked copying. Select the text instead."); } };
  return <details className="panel"><summary>Methods text for a paper</summary><div className="stack">
    <p className="muted">This draft lists what you did in this analysis. Fill in the [brackets] and check every statement.</p>
    <p className="methods">{m.text.split(/(\[[^\]]+\])/).map((t, i) => (i % 2 ? <mark key={i}>{t}</mark> : t))}</p>
    <ul className="notes small">{m.refs.map((r) => <li key={r}>{r}</li>)}</ul>
    <div className="row"><button className="btn" onClick={copy}>Copy the text</button><span role="status" className="small">{said}</span></div></div></details>;
}
