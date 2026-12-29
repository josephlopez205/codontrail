import { hasLengths, support, tips, type Node } from "../core/tree";

/** A round number that fits in about a quarter of the tree's width. */
const round = (max: number) => { const p = 10 ** Math.floor(Math.log10(max)); return (max / p >= 5 ? 5 : max / p >= 2 ? 2 : 1) * p; };
const short = (s: string) => (/^[01]?\.\d+$/.test(s) ? Number(s).toFixed(2) : s);

/** A plain left-to-right tree with support at the splits. Branch lengths are drawn only when every branch has one. */
export function TreeView({ root, nameOf, unit }: { root: Node; nameOf: (tip: string) => string; unit: string }) {
  const all = tips(root), LINE = 30, W = 640, names = all.map((t) => nameOf(t.label));
  const pad = Math.min(260, 16 + 8.6 * Math.max(...names.map((n) => n.length)));
  const far = (n: Node): number => (n.children.length ? Math.max(...n.children.map((c) => Math.max(0, c.length ?? 0) + far(c))) : 0);
  const depth = (n: Node): number => (n.children.length ? 1 + Math.max(...n.children.map(depth)) : 0);
  const levels = Math.max(1, depth(root)), reach = far(root), room = W - pad - 10, scaled = hasLengths(root) && reach > 0;
  const bar = scaled ? round(reach / 4) : 0, foot = all.length * LINE + 14, H = foot + (scaled ? 20 : -6);
  let row = 0; const lines: string[] = [], labels: { x: number; y: number; name: string }[] = [], marks: { x: number; y: number; text: string }[] = [];
  const draw = (n: Node, from: number): { x: number; y: number } => {
    const x = scaled ? 4 + (from / reach) * room : 4 + (1 - depth(n) / levels) * room;
    if (!n.children.length) { const y = row++ * LINE + LINE / 2 + 2; labels.push({ x, y, name: names[row - 1] }); return { x, y }; }
    const kids = n.children.map((c) => draw(c, from + Math.max(0, c.length ?? 0)));
    const ys = kids.map((k) => k.y), y = (Math.min(...ys) + Math.max(...ys)) / 2, s = n === root ? null : support(n);
    lines.push(`M${x} ${Math.min(...ys)}V${Math.max(...ys)}`);
    kids.forEach((k) => lines.push(`M${x} ${k.y}H${k.x}`));
    if (s) marks.push({ x: x + 6, y: y + 4, text: short(s) });
    return { x, y };
  };
  draw(root, 0);
  return <div className="tree-box" tabIndex={0} role="region" aria-label="Tree"><svg viewBox={`0 0 ${W} ${H}`} style={{ minWidth: 420 }} role="img" aria-label={`Tree with ${all.length} tips: ${names.slice(0, 40).join(", ")}.${marks.length ? ` Support values: ${marks.slice(0, 40).map((m) => m.text).join(", ")}.` : ""}`}>
    <path d={lines.join("")} />{labels.map((l) => <text key={l.y} x={l.x + 8} y={l.y + 5}>{l.name}</text>)}
    {marks.map((m, i) => <text key={i} className="support" x={m.x} y={m.y}>{m.text}</text>)}
    {scaled && <><path className="scale" d={`M4 ${foot - 5}v10M4 ${foot}h${(bar / reach) * room}m0 -5v10`} /><text className="scale-text" x={12 + (bar / reach) * room} y={foot + 5}>{Number(bar.toPrecision(1))} {unit}</text></>}
  </svg></div>;
}
