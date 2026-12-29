import { useState, type ReactNode } from "react";
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import { download } from "../core/exports";

const SVG = "http://www.w3.org/2000/svg", FONT = "Arial, Helvetica, sans-serif";
/** The light colors, even while the page is dark. Figures go on white paper. */
function lightColors(el: HTMLElement) {
  for (const sheet of document.styleSheets) for (const rule of sheet.cssRules)
    if (rule instanceof CSSStyleRule && rule.selectorText === ":root") for (const name of rule.style) if (name.startsWith("--")) el.style.setProperty(name, rule.style.getPropertyValue(name));
}
/** Splits a note into lines of about this many letters. */
export function wrap(text: string, most: number): string[] {
  const out = [""];
  for (const word of text.split(" ")) { const last = out[out.length - 1]; if (last && last.length + word.length + 1 > most) out.push(word); else out[out.length - 1] = last ? `${last} ${word}` : word; }
  return out;
}
/** Draws the figure again out of sight, without a selection, and turns its styles into plain SVG that any editor can read. */
function render(figure: ReactNode, width: number, notes: string[]): { text: string; width: number; height: number } {
  const host = document.createElement("div"); host.className = "figure-host"; host.style.width = `${width}px`; lightColors(host); document.body.append(host);
  const root = createRoot(host); flushSync(() => root.render(figure));
  try {
    const svg = host.querySelector("svg")!, box = svg.viewBox.baseVal, W = box.width, all = [...svg.querySelectorAll("*")];
    const styles = all.map((e) => { const c = getComputedStyle(e); return { fill: c.fill, stroke: c.stroke, "stroke-width": c.strokeWidth, "stroke-dasharray": c.strokeDasharray, "stroke-linecap": c.strokeLinecap, "font-size": c.fontSize, "font-weight": c.fontWeight, "text-anchor": c.textAnchor, "paint-order": c.paintOrder }; });
    const clear = (v: string) => v === "none" || v === "transparent" || v === "rgba(0, 0, 0, 0)";
    all.forEach((e, i) => {
      const s = styles[i], tag = e.tagName, text = tag === "text", shape = text || ["path", "rect", "circle"].includes(tag);
      if (tag === "title" || (shape && clear(s.fill) && clear(s.stroke))) { e.remove(); return; }
      for (const a of [...e.attributes]) if (/^(class|style|role|tabindex|pointer-events|aria-.*)$/.test(a.name)) e.removeAttribute(a.name);
      if (!shape) return;
      e.setAttribute("fill", clear(s.fill) ? "none" : s.fill);
      if (!clear(s.stroke)) for (const k of ["stroke", "stroke-width", "stroke-dasharray", "stroke-linecap"] as const) if (s[k] !== "none") e.setAttribute(k, s[k]);
      if (text) { for (const k of ["font-size", "font-weight", "text-anchor"] as const) e.setAttribute(k, s[k]); e.setAttribute("font-family", FONT); if (!clear(s.stroke)) e.setAttribute("paint-order", s["paint-order"]); }
    });
    const add = (tag: string, attrs: Record<string, string | number>, text?: string) => { const e = document.createElementNS(SVG, tag); Object.entries(attrs).forEach(([k, v]) => e.setAttribute(k, String(v))); if (text) e.textContent = text; return e; };
    const lines = notes.flatMap((n) => wrap(n, Math.floor(W / 6.6))), H = box.height + (lines.length ? 18 + lines.length * 18 : 0), pad = 12;
    svg.prepend(add("rect", { x: -pad, y: -pad, width: W + 2 * pad, height: H + 2 * pad, fill: "#ffffff" }));
    lines.forEach((t, i) => svg.append(add("text", { x: 4, y: box.height + 26 + i * 18, "font-family": FONT, "font-size": 13, fill: "#1d2a21" }, t)));
    for (const a of [...svg.attributes]) svg.removeAttribute(a.name);
    const full = { width: W + 2 * pad, height: H + 2 * pad };
    svg.setAttribute("viewBox", `${-pad} ${-pad} ${full.width} ${full.height}`); svg.setAttribute("width", String(full.width)); svg.setAttribute("height", String(full.height));
    return { text: new XMLSerializer().serializeToString(svg), ...full };
  } finally { root.unmount(); host.remove(); }
}
/** 2,000 pixels across is about 170 mm at 300 dpi, a full page width in most journals. */
async function png(f: { text: string; width: number; height: number }): Promise<Uint8Array> {
  const img = new Image(); img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(f.text)}`; await img.decode();
  const scale = Math.min(2000 / f.width, 12000 / f.height), canvas = Object.assign(document.createElement("canvas"), { width: Math.round(f.width * scale), height: Math.round(f.height * scale) });
  canvas.getContext("2d")!.drawImage(img, 0, 0, canvas.width, canvas.height);
  const blob = await new Promise<Blob | null>((ok) => canvas.toBlob(ok, "image/png")); if (!blob) throw new Error();
  return new Uint8Array(await blob.arrayBuffer());
}

/** Saves a drawing for a paper or slides. It is always complete, in light colors, at the same size on every screen. */
export function FigureButtons({ name, figure, width, notes = [] }: { name: string; figure: ReactNode; width: number; notes?: string[] }) {
  const [said, setSaid] = useState("");
  const save = async (kind: "png" | "svg") => {
    try { const f = render(figure, width, notes); download(`${name}.${kind}`, kind === "svg" ? f.text : await png(f), kind === "svg" ? "image/svg+xml" : "image/png"); setSaid("Saved to your downloads."); }
    catch { setSaid(kind === "png" ? "The image couldn't be made. Try the SVG file." : "The file couldn't be made."); }
  };
  return <div className="row figure-buttons no-print"><button className="btn" onClick={() => save("png")}>Save image (PNG)</button><button className="btn quiet" onClick={() => save("svg")}>Save editable figure (SVG)</button><span role="status" className="small muted">{said}</span></div>;
}
