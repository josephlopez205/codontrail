import { useEffect, useMemo, useRef, useState } from "react";
import type { Site } from "../core/meme";

interface Props { sites: Site[]; threshold: number; selected: number | null; onSelect?: (site: number) => void; width?: number }
/** Adds decimals when rounding would make a value just over a threshold look equal to it. */
export function formatP(p: number): string {
  if (p < 0.0001) return "<0.0001";
  let digits = p < 0.01 ? 4 : 3;
  while (digits < 8 && [0.1, 0.05, 0.01].some((t) => p > t && Number(p.toFixed(digits)) === t)) digits++;
  return p.toFixed(digits);
}

/** "p = 0.023" or "p < 0.0001". */
export const sayP = (p: number) => (p < 0.0001 ? "p < 0.0001" : `p = ${formatP(p)}`);

export function SitePlot({ sites, threshold, selected, onSelect, width }: Props) {
  const ref = useRef<HTMLDivElement>(null), [w, setW] = useState(width ?? 800), [hover, setHover] = useState<Site | null>(null);
  useEffect(() => {
    if (width) return;
    const ro = new ResizeObserver(([e]) => setW(e.contentRect.width)); ro.observe(ref.current!); return () => ro.disconnect();
  }, [width]);
  const H = 272, L = 58, R = 16, T = 38, B = 46, n = sites.length ? sites[sites.length - 1].site : 1;
  const top = Math.max(2.2, ...sites.map((s) => Math.min(6, -Math.log10(Math.max(s.p, 1e-6))) + 0.25));
  const x = (s: number) => L + ((s - 0.5) / n) * (w - L - R), y = (p: number) => H - B - (Math.min(top, -Math.log10(Math.max(p, 1e-6))) / top) * (H - T - B);
  const ticks = [1, 0.1, 0.01, 0.001, 0.0001, 0.00001].filter((t) => -Math.log10(t) <= top);
  const step = [1, 5, 10, 25, 50, 100, 200, 250, 500, 1000, 2000].find((s) => (n / s) * 52 < w - L - R) ?? 5000;
  const hits = useMemo(() => sites.filter((s) => s.p <= threshold), [sites, threshold]);
  // The threshold's own label moves to the left end if it would cover a point on the right.
  const covers = (from: number) => hits.some((s) => x(s.site) > from - 8 && x(s.site) < from + 150 && y(s.p) > y(threshold) - 28), note = covers(w - R - 142) && !covers(L) ? "left" : "right";
  const labels = useMemo(() => {
    // Each label goes to the right of its point, or else the left. Without a free place it is left out.
    const placed: { from: number; to: number; y: number }[] = [], dots = hits.map((s) => ({ s, x: x(s.site), y: y(s.p) })), out: { s: Site; left: boolean }[] = [], limit = y(threshold);
    for (const d of [...dots].sort((a, b) => a.s.p - b.s.p)) {
      if (out.length >= 12) break;
      const size = 34 + 8 * String(d.s.site).length;
      const free = (left: boolean) => {
        const from = left ? d.x - 13 - size : d.x + 11, to = from + size + 2;
        return from > L - 4 && to < w - 2 && !dots.some((q) => q !== d && q.x > from - 7 && q.x < to + 7 && Math.abs(q.y - d.y) < 15) && !placed.some((q) => q.from < to && q.to > from && Math.abs(q.y - d.y) < 18) && !(d.y > limit - 34 && (note === "right" ? to > w - R - 150 : from < L + 150));
      };
      const left = !free(false); if (left && !free(true)) continue;
      out.push({ s: d.s, left }); placed.push({ from: left ? d.x - 13 - size : d.x + 11, to: left ? d.x - 11 : d.x + 13 + size, y: d.y });
    }
    return out;
  }, [hits, w, threshold, note]);
  const near = (e: React.PointerEvent | React.MouseEvent) => {
    const r = e.currentTarget.getBoundingClientRect(), px = ((e.clientX - r.left) / r.width) * w, py = ((e.clientY - r.top) / r.height) * H;
    let best: Site | null = null, d = 24 ** 2;
    for (const s of sites) { const q = (x(s.site) - px) ** 2 + ((y(s.p) - py) * 0.5) ** 2; if (q < d) { d = q; best = s; } }
    return best;
  };
  const move = (e: React.KeyboardEvent) => {
    if (!onSelect || (e.key !== "ArrowLeft" && e.key !== "ArrowRight")) return;
    e.preventDefault();
    const i = sites.findIndex((s) => s.site === selected);
    onSelect(sites[Math.min(sites.length - 1, Math.max(0, i < 0 ? 0 : i + (e.key === "ArrowRight" ? 1 : -1)))].site);
  };
  return (
    <div ref={ref} className="plot">
      <svg viewBox={`0 0 ${w} ${H}`} width={w} height={H} tabIndex={onSelect ? 0 : undefined} role={onSelect ? "application" : "img"}
        aria-label={`p-value at each of ${sites.length} sites. ${hits.length} at or below ${threshold}. ${onSelect ? "Use the left and right arrow keys to move between sites." : ""}`}
        onPointerMove={(e) => onSelect && setHover(near(e))} onPointerLeave={() => setHover(null)} onClick={(e) => { const s = near(e); if (s) onSelect?.(s.site); }} onKeyDown={move}>
        {ticks.map((t) => <g key={t}>{t !== threshold && <path className="tick" d={`M${L} ${y(t)}H${w - R}`} />}{(t === threshold || Math.abs(y(t) - y(threshold)) > 14) && <text x={L - 10} y={y(t) + 5} textAnchor="end">{t}</text>}</g>)}
        {selected && <rect className="here" x={x(selected) - 7} y={T - 14} width="14" height={H - B - T + 14} rx="3" />}
        {sites.map((s) => s.p > threshold && <circle key={s.site} className="rest" cx={x(s.site)} cy={y(s.p)} r={w < 600 || n > 400 ? 2.5 : 3.5} />)}
        <path className="limit" d={`M${L} ${y(threshold)}H${w - R}`} /><text x={note === "right" ? w - R : L} y={y(threshold) - 8} textAnchor={note === "right" ? "end" : "start"}>Threshold, p = {threshold}</text>
        {hits.map((s) => <circle key={s.site} className="hit" cx={x(s.site)} cy={y(s.p)} r="6" />)}
        {labels.map(({ s, left: flip }) => <text key={s.site} className="name" x={x(s.site) + (flip ? -13 : 13)} y={y(s.p) + 5} textAnchor={flip ? "end" : "start"}>Site {s.site}</text>)}
        {Array.from({ length: Math.floor(n / step) + 1 }, (_, i) => i * step || 1).filter((v, i, a) => a.indexOf(v) === i).map((s) => <text key={s} x={x(s)} y={H - B + 21} textAnchor="middle">{s}</text>)}
        <text x={L} y={H - 4}>Codon site in the alignment</text><text x="0" y="12">p-value (stronger evidence is higher)</text>
      </svg>
      {hover && <div className="tip" style={{ left: Math.min(Math.max(x(hover.site), 80), w - 80), top: y(hover.p) }}><strong>Site {hover.site}</strong><br />{sayP(hover.p)}</div>}
    </div>
  );
}
