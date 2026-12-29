import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { gapShare, GAP, GAPPY, type Region, type Row } from "../core/align";
import { getCode, translateCodon } from "../core/codes";

const CELL = 38, LINE = 26, TOP = 52, BASE = 11;
interface Props { rows: Row[]; codeId: number; masked?: ReadonlySet<number>; regions?: Region[]; hits?: ReadonlySet<number>; selected: number | null; onSelect: (site: number, extend: boolean) => void; range?: [number, number] | null }

/** Draws only what is on screen, so hundreds of sequences stay smooth. */
export function AlignmentGrid({ rows, codeId, masked, regions = [], hits, selected, onSelect, range }: Props) {
  const box = useRef<HTMLDivElement>(null), canvas = useRef<HTMLCanvasElement>(null), strip = useRef<HTMLCanvasElement>(null);
  const [protein, setProtein] = useState(false), [tick, setTick] = useState(0);
  const sites = rows[0]?.codons.length ?? 0, code = getCode(codeId);
  const gaps = useMemo(() => gapShare(rows), [rows]);
  const nameWidth = Math.min(150, 14 + 8.6 * Math.max(4, ...rows.map((r) => r.name.length)));
  const height = Math.min(TOP + rows.length * LINE + 18, 440);

  const paint = useCallback(() => {
    const el = box.current, c = canvas.current, o = strip.current;
    if (!el || !c || !o) return;
    const css = getComputedStyle(el), v = (n: string) => css.getPropertyValue(`--${n}`).trim();
    const size = (cv: HTMLCanvasElement, w: number, h: number) => {
      const r = window.devicePixelRatio || 1;
      if (cv.width !== Math.round(w * r) || cv.height !== Math.round(h * r)) { cv.width = Math.round(w * r); cv.height = Math.round(h * r); cv.style.width = `${w}px`; cv.style.height = `${h}px`; }
      const g = cv.getContext("2d")!; g.setTransform(r, 0, 0, r, 0, 0); return g;
    };
    const w = el.clientWidth, h = el.clientHeight, g = size(c, w, h), left = el.scrollLeft, top = el.scrollTop;
    g.fillStyle = v("sheet"); g.fillRect(0, 0, w, h);
    const c0 = Math.max(0, Math.floor(left / CELL)), c1 = Math.min(sites, Math.ceil((left + w - nameWidth) / CELL) + 1);
    const r0 = Math.max(0, Math.floor(top / LINE)), r1 = Math.min(rows.length, Math.ceil((top + h - TOP) / LINE) + 1);
    const colors = Object.fromEntries([..."ACGT"].map((b) => [b, [v(`base-${b.toLowerCase()}`), v(`on-base-${b.toLowerCase()}`)]]));
    const ink = v("ink"), muted = v("ink-muted"), well = v("sunken"), blaze = v("blaze"), soft = v("forest-soft"), caution = v("caution"), mono = v("font-mono"), text = v("font-text");
    const inRange = (s: number) => range != null && s >= range[0] && s <= range[1];
    g.textAlign = "center"; g.textBaseline = "middle";
    for (let i = c0; i < c1; i++) {
      const x = nameWidth + i * CELL - left, site = i + 1, on = site === selected, hide = masked?.has(site);
      if (on || inRange(site)) { g.fillStyle = blaze; g.fillRect(x - 1, 0, CELL - 1, Math.min(h, TOP + rows.length * LINE - top + 2)); }
      for (let r = r0; r < r1; r++) {
        const y = TOP + r * LINE - top, codon = rows[r].codons[i];
        if (protein) {
          const aa = translateCodon(codon, code);
          g.fillStyle = codon === GAP || hide ? well : soft; g.fillRect(x + 2, y, 33, LINE - 3);
          g.fillStyle = codon === GAP ? muted : ink; g.font = `600 14px ${mono}`; g.fillText(aa, x + 18.5, y + 12);
        } else for (let b = 0; b < 3; b++) {
          const pair = hide ? undefined : colors[codon[b]];
          g.fillStyle = pair?.[0] ?? well; g.fillRect(x + 2 + b * BASE, y, BASE, LINE - 3);
          g.fillStyle = pair?.[1] ?? muted; g.font = `${pair ? 600 : 400} 14px ${mono}`; g.fillText(codon[b], x + 7.5 + b * BASE, y + 12);
        }
        if (hide) { g.fillStyle = ink; g.fillRect(x + 2, y + 11, 33, 1.5); }
      }
    }
    // Header above the rows
    g.fillStyle = v("sheet"); g.fillRect(0, 0, w, TOP - 4);
    for (let i = c0; i < c1; i++) {
      const x = nameWidth + i * CELL - left, site = i + 1, on = site === selected;
      if (on || inRange(site)) { g.fillStyle = blaze; g.fillRect(x - 1, 0, CELL - 1, TOP - 3); }
      if (on || site === 1 || site % 5 === 0) { g.fillStyle = on || inRange(site) ? v("on-blaze") : muted; g.font = `${on ? 700 : 400} 14px ${text}`; g.fillText(String(site), x + 18, 11); }
      const f = Math.max(2, 20 * (1 - gaps[i]));
      g.fillStyle = gaps[i] >= GAPPY ? caution : v("plot-rest"); g.fillRect(x + 2, 44 - f, 33, f);
    }
    // Names stay in place while the codons scroll
    g.fillStyle = v("sheet"); g.fillRect(0, 0, nameWidth - 2, h);
    g.textAlign = "left"; g.font = `500 14px ${mono}`; g.fillStyle = ink;
    for (let r = r0; r < r1; r++) {
      const y = TOP + r * LINE - top; if (y < TOP - LINE) continue;
      const n = rows[r].name, fit = Math.floor((nameWidth - 10) / 8.5);
      g.fillText(n.length > fit ? `${n.slice(0, fit - 1)}…` : n, 0, y + 12);
    }
    g.fillStyle = v("sheet"); g.fillRect(0, 0, nameWidth - 2, TOP - 4);
    g.fillStyle = muted; g.font = `400 14px ${text}`; g.fillText("Filled", 0, 36);

    // Whole gene at a glance
    const ow = o.parentElement!.clientWidth, k = size(o, ow, 34), sx = ow / Math.max(1, sites);
    k.clearRect(0, 0, ow, 34);
    for (let i = 0; i < sites; i++) { const f = 18 * (1 - gaps[i]); k.fillStyle = masked?.has(i + 1) ? well : gaps[i] >= GAPPY ? caution : v("plot-rest"); k.fillRect(i * sx, 24 - f, Math.max(sx - (sx > 3 ? 1 : 0), 0.5), f); }
    k.fillStyle = caution; for (const r of regions) k.fillRect((r.from - 1) * sx, 28, Math.max(3, (r.to - r.from + 1) * sx), 4);
    k.fillStyle = v("forest"); hits?.forEach((s) => k.fillRect((s - 1) * sx - 1, 28, 4, 4));
    if (selected) { k.fillStyle = blaze; k.fillRect((selected - 0.5) * sx - 2, 2, 5, 26); }
    k.strokeStyle = ink; k.lineWidth = 2; const view = Math.min(1, (w - nameWidth) / (sites * CELL));
    if (view < 1) k.strokeRect((left / CELL) * sx + 1, 2, Math.max(8, view * ow - 2), 25);
  }, [rows, code, masked, regions, hits, selected, range, protein, gaps, nameWidth, sites]);

  useEffect(() => { paint(); }, [paint, tick]);
  useEffect(() => {
    const redraw = () => setTick((t) => t + 1), ro = new ResizeObserver(redraw), dark = matchMedia("(prefers-color-scheme: dark)");
    ro.observe(box.current!); dark.addEventListener("change", redraw); document.fonts?.ready.then(redraw);
    return () => { ro.disconnect(); dark.removeEventListener("change", redraw); };
  }, []);
  useEffect(() => {
    const el = box.current; if (!el || !selected) return;
    const x = (selected - 1) * CELL, room = el.clientWidth - nameWidth;
    if (x < el.scrollLeft || x + CELL > el.scrollLeft + room) el.scrollLeft = x - room / 2 + CELL / 2;
  }, [selected, nameWidth]);

  const pick = (e: React.MouseEvent) => {
    const r = box.current!.getBoundingClientRect(), x = e.clientX - r.left;
    if (x < nameWidth) return;
    const site = Math.floor((x - nameWidth + box.current!.scrollLeft) / CELL) + 1;
    if (site >= 1 && site <= sites) onSelect(site, e.shiftKey);
  };
  const key = (e: React.KeyboardEvent) => {
    const step = { ArrowLeft: -1, ArrowRight: 1, PageUp: -20, PageDown: 20, Home: -sites, End: sites }[e.key];
    if (!step) return;
    e.preventDefault(); onSelect(Math.min(sites, Math.max(1, (selected ?? 1) + (selected ? step : 0))), e.shiftKey);
  };
  const jump = (e: React.PointerEvent) => {
    if (e.type === "pointermove" && !(e.buttons & 1)) return;
    const r = e.currentTarget.getBoundingClientRect(), el = box.current!;
    el.scrollLeft = ((e.clientX - r.left) / r.width) * sites * CELL - (el.clientWidth - nameWidth) / 2;
  };
  return (
    <div className="grid">
      <div className="row between">
        <div className="segmented" role="group" aria-label="Show">
          <button type="button" aria-pressed={!protein} onClick={() => setProtein(false)}>Codons</button>
          <button type="button" aria-pressed={protein} onClick={() => setProtein(true)}>Amino acids</button>
        </div>
        {!protein && <span className="key bases" aria-hidden="true">{[..."ACGT"].map((b) => <b key={b} className={`b${b}`}>{b}</b>)}<span>– gap</span></span>}
      </div>
      <div ref={box} className="grid-box" style={{ height }} tabIndex={0} role="application" aria-label={`Alignment of ${rows.length} sequences and ${sites} sites. Use the left and right arrow keys to move between sites.`} onScroll={paint} onClick={pick} onKeyDown={key}>
        <div style={{ width: nameWidth + sites * CELL, height: TOP + rows.length * LINE }}><canvas ref={canvas} /></div>
      </div>
      <div className="overview" onPointerDown={jump} onPointerMove={jump} title="Whole gene. Click to jump."><canvas ref={strip} aria-hidden="true" /></div>
      <SiteDetail rows={rows} codeId={codeId} site={selected} masked={selected ? masked?.has(selected) : false} />
    </div>
  );
}

function SiteDetail({ rows, codeId, site, masked }: { rows: Row[]; codeId: number; site: number | null; masked?: boolean }) {
  if (!site || !rows[0]?.codons[site - 1]) return <p className="small muted" aria-live="polite">Select a site to see its codons. The bar under the alignment shows the whole gene.</p>;
  const code = getCode(codeId), groups = new Map<string, number>();
  for (const r of rows) groups.set(r.codons[site - 1], (groups.get(r.codons[site - 1]) ?? 0) + 1);
  const parts = [...groups].sort((a, b) => b[1] - a[1]);
  return <p className="small" aria-live="polite"><strong>Site {site}{masked ? " (masked)" : ""}:</strong> {parts.slice(0, 6).map(([c, n]) => (c === GAP ? `gap in ${n}` : `${c} (${translateCodon(c, code)}) in ${n}`)).join(", ")}{parts.length > 6 ? `, and ${parts.length - 6} other codons` : ""}.</p>;
}
