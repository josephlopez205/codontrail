import { useEffect, useState } from "react";
import { hasLengths, support, tips, type Node } from "../core/tree";

/** A round number that fits in about a quarter of the tree's width. */
const round = (max: number) => { const p = 10 ** Math.floor(Math.log10(max)); return (max / p >= 5 ? 5 : max / p >= 2 ? 2 : 1) * p; };
const short = (s: string) => (/^[01]?\.\d+$/.test(s) ? Number(s).toFixed(2) : s);

const LINE = 30;
/** Phones get a narrower drawing, so the names stay in view. */
function useWidth(): number {
  const [narrow, setNarrow] = useState(() => matchMedia("(max-width: 700px)").matches);
  useEffect(() => { const q = matchMedia("(max-width: 700px)"), on = () => setNarrow(q.matches); q.addEventListener("change", on); return () => q.removeEventListener("change", on); }, []);
  return narrow ? 330 : 640;
}
export interface Line { node: Node; x0: number; x1: number; y: number }
/** Where everything goes in a left-to-right tree. Lengths are drawn only when every branch has one. */
function layout(root: Node, nameOf: (tip: string) => string, W: number) {
  const all = tips(root), names = all.map((t) => nameOf(t.label));
  const pad = Math.min(W * 0.55, 16 + 8.6 * Math.max(...names.map((n) => n.length)));
  const far = (n: Node): number => (n.children.length ? Math.max(...n.children.map((c) => Math.max(0, c.length ?? 0) + far(c))) : 0);
  const depth = (n: Node): number => (n.children.length ? 1 + Math.max(...n.children.map(depth)) : 0);
  const levels = Math.max(1, depth(root)), reach = far(root), room = W - pad - 10, scaled = hasLengths(root) && reach > 0;
  const bar = scaled ? round(reach / 4) : 0, foot = all.length * LINE + 14, H = foot + (scaled ? 20 : -6);
  let row = 0; const joins: string[] = [], lines: Line[] = [], labels: { node: Node; x: number; y: number; name: string }[] = [], marks: { x: number; y: number; text: string }[] = [];
  const draw = (n: Node, from: number): { x: number; y: number } => {
    const x = scaled ? 4 + (from / reach) * room : 4 + (1 - depth(n) / levels) * room;
    if (!n.children.length) { const y = row++ * LINE + LINE / 2 + 2; labels.push({ node: n, x, y, name: names[row - 1] }); return { x, y }; }
    const kids = n.children.map((c) => ({ c, ...draw(c, from + Math.max(0, c.length ?? 0)) }));
    const ys = kids.map((k) => k.y), y = (Math.min(...ys) + Math.max(...ys)) / 2, s = n === root ? null : support(n);
    joins.push(`M${x} ${Math.min(...ys)}V${Math.max(...ys)}`);
    kids.forEach((k) => lines.push({ node: k.c, x0: x, x1: k.x, y: k.y }));
    if (s) marks.push({ x: x + 6, y: y + 4, text: short(s) });
    return { x, y };
  };
  draw(root, 0);
  return { all, names, H, foot, scaled, bar, barWidth: scaled ? (bar / reach) * room : 0, joins, lines, labels, marks };
}
const Scale = ({ l, unit }: { l: ReturnType<typeof layout>; unit: string }) => l.scaled ? <><path className="scale" d={`M4 ${l.foot - 5}v10M4 ${l.foot}h${l.barWidth}m0 -5v10`} /><text className="scale-text" x={12 + l.barWidth} y={l.foot + 5}>{Number(l.bar.toPrecision(1))} {unit}</text></> : null;

/** A plain tree with support at the splits. */
export function TreeView({ root, nameOf, unit }: { root: Node; nameOf: (tip: string) => string; unit: string }) {
  const W = useWidth(), l = layout(root, nameOf, W);
  return <div className="tree-box" tabIndex={0} role="region" aria-label="Tree"><svg viewBox={`0 0 ${W} ${l.H}`} style={{ minWidth: Math.min(W, 420) - 50 }} role="img" aria-label={`Tree with ${l.all.length} tips: ${l.names.slice(0, 40).join(", ")}.${l.marks.length ? ` Support values: ${l.marks.slice(0, 40).map((m) => m.text).join(", ")}.` : ""}`}>
    <path d={l.joins.join("") + l.lines.map((b) => `M${b.x0} ${b.y}H${b.x1}`).join("")} />{l.labels.map((t) => <text key={t.y} x={t.x + 8} y={t.y + 5}>{t.name}</text>)}
    {l.marks.map((m, i) => <text key={i} className="support" x={m.x} y={m.y}>{m.text}</text>)}<Scale l={l} unit={unit} /></svg></div>;
}

export interface BranchLook { state: "off" | "on" | "hit"; note?: string }
/** A tree whose branches can be picked. State shows as thickness and dashes as well as color. */
export function BranchTree({ root, nameOf, titleOf, look, onPick, selected, unit, mode }: {
  root: Node; nameOf: (tip: string) => string; titleOf: (n: Node) => string; look: (n: Node) => BranchLook; onPick?: (n: Node) => void; selected?: string | null; unit: string; mode: "choose" | "result";
}) {
  const W = useWidth(), l = layout(root, nameOf, W);
  const branch = (b: Line) => {
    const v = look(b.node), here = selected === b.node.label, tip = !b.node.children.length, reachX = tip ? W : Math.max(b.x1, b.x0 + 24);
    const act = onPick && { tabIndex: 0, role: mode === "choose" ? "checkbox" : "button", ...(mode === "choose" ? { "aria-checked": v.state === "on" } : { "aria-pressed": here }), "aria-label": `${titleOf(b.node)}${v.note ? `, ${v.note}` : ""}`,
      onClick: () => onPick(b.node), onKeyDown: (e: React.KeyboardEvent) => { if (e.key === " " || e.key === "Enter") { e.preventDefault(); onPick(b.node); } } };
    // Very short branches still get a visible stub and a target of at least 24 by 28.
    return <g key={b.node.label} className={`branch ${v.state}${here ? " here" : ""}`} {...act}><title>{titleOf(b.node)}</title>
      <rect x={b.x0} y={b.y - LINE / 2 + 1} width={reachX - b.x0} height={LINE - 2} rx="4" /><path d={`M${b.x0} ${b.y}H${Math.max(b.x1, b.x0 + (v.state === "off" ? 0 : 6))}`} /></g>;
  };
  return <div className="tree-box pick"><svg viewBox={`0 0 ${W} ${l.H}`} style={{ minWidth: Math.min(W, 420) - 50 }} role="group" aria-label={mode === "choose" ? "Tree. Choose the branches to test." : "Tree colored by result"}>
    <path className="joins" d={l.joins.join("")} />{l.lines.map(branch)}{l.labels.map((t) => <text key={t.y} x={t.x + 10} y={t.y + 5} pointerEvents="none">{t.name}</text>)}<Scale l={l} unit={unit} /></svg></div>;
}
