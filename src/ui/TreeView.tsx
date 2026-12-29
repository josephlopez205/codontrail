import { tips, type Node } from "../core/tree";

/** A plain left-to-right tree. Branch lengths are drawn only when every branch has one. */
export function TreeView({ root, nameOf }: { root: Node; nameOf: (tip: string) => string }) {
  const all = tips(root), LINE = 26, W = 640, names = all.map((t) => nameOf(t.label));
  const pad = Math.min(260, 16 + 8.6 * Math.max(...names.map((n) => n.length))), H = all.length * LINE + 8;
  const every = (n: Node, top = true): boolean => (top || n.length !== null) && n.children.every((c) => every(c, false));
  const scaled = every(root) && all.length > 1;
  const depth = (n: Node): number => (n.children.length ? 1 + Math.max(...n.children.map(depth)) : 0);
  const far = (n: Node): number => (n.children.length ? Math.max(...n.children.map((c) => Math.max(0, c.length ?? 0) + far(c))) : 0);
  const levels = Math.max(1, depth(root)), reach = far(root) || 1, room = W - pad - 10;
  let row = 0; const lines: string[] = [], labels: { x: number; y: number; name: string }[] = [];
  const draw = (n: Node, from: number): { x: number; y: number } => {
    const x = scaled ? 4 + (from / reach) * room : 4 + (1 - depth(n) / levels) * room;
    if (!n.children.length) { const y = row++ * LINE + LINE / 2 + 2; labels.push({ x, y, name: names[row - 1] }); return { x, y }; }
    const kids = n.children.map((c) => draw(c, from + Math.max(0, c.length ?? 0)));
    const ys = kids.map((k) => k.y); lines.push(`M${x} ${Math.min(...ys)}V${Math.max(...ys)}`);
    kids.forEach((k) => lines.push(`M${x} ${k.y}H${k.x}`));
    return { x, y: (Math.min(...ys) + Math.max(...ys)) / 2 };
  };
  draw(root, 0);
  return <div className="tree-box" tabIndex={0} role="region" aria-label="Tree"><svg viewBox={`0 0 ${W} ${H}`} style={{ minWidth: 420 }} role="img" aria-label={`Tree with ${all.length} tips: ${names.slice(0, 40).join(", ")}`}>
    <path d={lines.join("")} />{labels.map((l) => <text key={l.y} x={l.x + 8} y={l.y + 5}>{l.name}</text>)}</svg></div>;
}
