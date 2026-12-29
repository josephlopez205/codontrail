import type { Row } from "./align";

export interface Node { label: string; length: number | null; children: Node[] }

/** Reads the first Newick tree in a file. Throws an Error written for the user. */
export function parseNewick(text: string): Node {
  let src = text.replace(/^\uFEFF/, "").trim();
  if (/^#nexus/i.test(src)) {
    const tree = /\btree\b[^=]*=\s*(?:\[[^\]]*\]\s*)*(\([\s\S]*?;)/i.exec(src);
    if (!tree) throw new Error("This NEXUS file has no tree in it.");
    if (/\btranslate\b/i.test(src)) throw new Error("This NEXUS tree uses a name table. Export it as Newick and try again.");
    src = tree[1];
  }
  const start = src.indexOf("(");
  if (start < 0) throw new Error("This doesn't look like a Newick tree. It should contain names inside parentheses, like ((A,B),C);");
  src = src.slice(start);
  let i = 0;
  const skip = () => {
    for (;;) {
      while (/\s/.test(src[i] ?? "")) i++;
      const close = src[i] === "[" ? "]" : src[i] === "{" ? "}" : "";
      if (!close) return;
      const end = src.indexOf(close, i);
      if (end < 0) throw new Error("The tree has an unfinished comment.");
      i = end + 1;
    }
  };
  const label = () => {
    skip();
    let out = "";
    if (src[i] === "'" || src[i] === '"') {
      const q = src[i++];
      for (; i < src.length; i++) {
        if (src[i] !== q) out += src[i];
        else if (src[i + 1] === q) { out += q; i++; }
        else break;
      }
      if (src[i] !== q) throw new Error("A name in the tree is missing its closing quote.");
      i++;
    } else {
      while (i < src.length && !/[(),:;[\]{}]/.test(src[i])) out += src[i++];
      out = out.replace(/\s*[#$]\d+(\.\d+)?\s*$/, ""); // PAML branch marks
    }
    skip();
    return out.trim();
  };
  const node = (): Node => {
    skip();
    const children: Node[] = [];
    if (src[i] === "(") {
      do { i++; children.push(node()); } while (src[i] === ",");
      if (src[i] !== ")") throw new Error("The tree's parentheses don't match. The file may be cut off.");
      i++;
    }
    const name = label();
    let length: number | null = null;
    if (src[i] === ":") {
      i++; skip();
      const m = /^[-+]?[\d.]+(?:e[-+]?\d+)?/i.exec(src.slice(i));
      if (!m) throw new Error("A branch length in the tree isn't a number.");
      length = Number(m[0]); i += m[0].length; skip();
      while (i < src.length && /[#$\d.]/.test(src[i])) i++;
      skip();
    }
    if (!children.length && !name) throw new Error("The tree has a tip without a name.");
    return { label: name, length, children };
  };
  const root = node();
  if (i < src.length && src[i] !== ";") throw new Error("There is unexpected text inside the tree. The file may be damaged.");
  return root;
}

export const tips = (n: Node): Node[] => (n.children.length ? n.children.flatMap(tips) : [n]);

/** The support value written at a split, such as 0.96, 98 or 98.2/100. */
export const support = (n: Node): string | null => (n.children.length && /^\d+(\.\d+)?(\/\d+(\.\d+)?)*$/.test(n.label) ? n.label : null);
export const hasSupport = (n: Node): boolean => n.children.some((c) => support(c) !== null || hasSupport(c));
export const hasLengths = (n: Node): boolean => n.children.every((c) => c.length !== null && hasLengths(c));

/** Tip names come from `rename`. Inner labels are dropped, because HyPhy reads them as names, unless support is asked for. */
export function toNewick(root: Node, rename: (label: string) => string = (l) => l, withSupport = false): string {
  const top = { ...root, length: null };
  const len = (n: Node) => (n.length === null ? "" : `:${Number(Math.max(0, n.length).toFixed(8))}`);
  const go = (n: Node): string => (n.children.length ? `(${n.children.map(go).join(",")})${withSupport && n !== top ? support(n) ?? "" : ""}` : rename(n.label)) + len(n);
  return `${go(top)};`;
}

/** Keeps the chosen tips and joins the branches left behind. */
export function prune(n: Node, keep: (label: string) => boolean): Node | null {
  if (!n.children.length) return keep(n.label) ? n : null;
  const children = n.children.map((c) => prune(c, keep)).filter((c): c is Node => c !== null);
  if (!children.length) return null;
  if (children.length === 1) {
    const [c] = children;
    return { ...c, length: n.length === null && c.length === null ? null : (n.length ?? 0) + (c.length ?? 0) };
  }
  return { ...n, children };
}

/** Each inner branch as the group of tips on one side, written the same way wherever the tree is rooted. */
export function splits(root: Node): Set<string> {
  const all = tips(root).map((t) => t.label).sort(), out = new Set<string>();
  const walk = (n: Node): string[] => {
    const mine = n.children.length ? n.children.flatMap(walk) : [n.label];
    if (mine.length > 1 && mine.length < all.length - 1) {
      const inside = new Set(mine), flip = inside.has(all[0]);
      out.add(JSON.stringify(all.filter((l) => inside.has(l) !== flip)));
    }
    return mine;
  };
  walk(root);
  return out;
}

export type Decision = { use: string } | { remove: true };
export interface Match { tip: string; row: Row | null; state: "exact" | "suggested" | "approved" | "missing" | "removed" | "repeated"; why: string }

const squash = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");
export function editDistance(a: string, b: string): number {
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + Number(a[i - 1] !== b[j - 1]));
    prev = cur;
  }
  return prev[b.length];
}

/** Only exact names are paired without asking. Everything else is a suggestion to approve. */
export function matchNames(labels: string[], rows: Row[], originals: Record<string, string>, decisions: Record<string, Decision>): Match[] {
  const taken = new Set<string>(), seen = new Set<string>();
  const out = new Map<string, Match>();
  const result = labels.map((tip): Match => {
    const d = decisions[tip];
    if (d && "remove" in d) return { tip, row: null, state: "removed", why: "Removed from the tree" };
    if (seen.has(tip)) return { tip, row: null, state: "repeated", why: "This name appears more than once in the tree" };
    seen.add(tip);
    const chosen = d && rows.find((r) => r.id === d.use);
    const exact = rows.find((r) => r.name === tip || originals[r.id] === tip);
    const row = chosen ?? exact;
    if (row && !taken.has(row.id)) {
      taken.add(row.id);
      return { tip, row, state: chosen ? "approved" : "exact", why: chosen ? "You approved this pair" : row.name === tip ? "Exact match" : "Exact match with the name in your file" };
    }
    return { tip, row: null, state: "missing", why: "" };
  });
  result.forEach((m) => out.set(m.tip, m));
  for (const m of result) {
    if (m.state !== "missing") continue;
    const free = rows.filter((r) => !taken.has(r.id));
    const names = (r: Row) => [r.name, originals[r.id] ?? r.name];
    const same = free.filter((r) => names(r).some((n) => squash(n) === squash(m.tip)));
    const near = free.map((r) => ({ r, d: Math.min(...names(r).map((n) => editDistance(squash(n), squash(m.tip)))) })).sort((a, b) => a.d - b.d);
    const key = squash(m.tip);
    const part = key.length >= 4 ? free.filter((r) => names(r).some((n) => squash(n).startsWith(key) || (squash(n).length >= 4 && key.startsWith(squash(n))))) : [];
    let pick: Row | undefined, why = "";
    if (same.length === 1) { pick = same[0]; why = "Only spaces, punctuation or capitals differ"; }
    else if (part.length === 1) { pick = part[0]; why = "One name is a longer form of the other"; }
    else if (near[0] && near[0].d <= (key.length >= 7 ? 2 : key.length >= 4 ? 1 : 0) && near[0].d < (near[1]?.d ?? 99)) { pick = near[0].r; why = `${near[0].d} letter${near[0].d === 1 ? "" : "s"} differ${near[0].d === 1 ? "s" : ""}`; }
    if (pick) { taken.add(pick.id); m.row = pick; m.state = "suggested"; m.why = why; }
    else m.why = "No sequence has a similar name";
  }
  return result;
}
