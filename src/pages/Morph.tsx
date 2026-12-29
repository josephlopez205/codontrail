/* Four invented sequences that change as the reader walks the trail. */
const ROWS = ["ATG GCC AAA GTC TTC GAA AGG TGT TAA", "ATG GCC AAA ATC --- GAA CAG TGT TAA", "ATG GCT --- GTC TTC GAA AGG TGC TAA", "ATG GCC --- GTC TTT GAA GAC TGT TAG"].map((r) => r.split(" "));
const LEFT = 84, TOP = 104, W = 42, H = 34;
const jitter = (r: number, c: number) => [((r * 7 + c * 5) % 9) - 4, ((r * 5 + c * 11) % 13) - 6, ((r * 3 + c * 7) % 15) - 7];
const RISE = [6, 10, 0, 16, 8, 5, 62, 12];

export function Morph({ stage }: { stage: number }) {
  return <svg className="morph" viewBox="0 0 440 262" aria-hidden="true"><g className="m-all" style={{ transform: `translateY(${stage >= 5 ? 0 : -42}px)` }}>
    {stage >= 6 && <rect className="m-here" x={LEFT + 6 * W - 3} y="14" width={W} height="236" rx="4" />}
    <g className="m-plot" style={{ opacity: stage >= 5 ? 1 : 0 }}>
      <path className="limit" d={`M${LEFT} 56H${LEFT + 8 * W}`} />
      {RISE.map((h, i) => <circle key={i} className={i === 6 ? "hit" : "rest"} cx={LEFT + i * W + 18} cy="90" r={i === 6 ? 7 : 4} style={{ transform: `translateY(${stage >= 5 && i !== 2 ? -h : 0}px)`, transitionDelay: `${i * 60}ms`, opacity: i === 2 ? 0 : 1 }} />)}
    </g>
    <g className="m-tree" style={{ strokeDashoffset: stage >= 4 ? 0 : 1 }}>
      {["M8 172H26", "M26 140V206", "M26 140H44", "M26 206H44", "M44 121V155", "M44 121H74", "M44 155H74", "M44 189V223", "M44 189H74", "M44 223H74"].map((d) => <path key={d} d={d} pathLength={1} />)}
    </g>
    {ROWS.map((row, r) => { let packed = 0; return row.map((codon, c) => {
      const gap = codon === "---", stop = c === 8, slot = gap ? c : packed++;
      const [jx, jy, rot] = jitter(r, c), col = stage >= 2 ? c : slot, off = c === 2 && stage >= 3;
      const x = LEFT + col * W * (stage === 0 ? 0.92 : 1) + (stage === 0 ? jx - 30 : 0), y = TOP + r * H + (stage === 0 ? jy : 0) + (stop && stage >= 1 ? 70 : 0);
      return <g key={c} className="m-codon" style={{ transform: `translate(${x}px, ${y}px) rotate(${stage === 0 ? rot : stop && stage >= 1 ? 40 : 0}deg)`, opacity: (stop && stage >= 1) || (gap && stage < 2) ? 0 : 1, transitionDelay: `${c * 25 + r * 40}ms` }}>
        {[...codon].map((b, i) => <g key={i}><rect className={gap || off ? "m-gap" : `f${b}`} x={i * 12} width="12" height="28" /><text className={gap || off ? "m-gapt" : `t${b}`} x={i * 12 + 6} y="19">{b}</text></g>)}
        {off && <path className="m-strike" d="M0 14H36" />}
      </g>; }); })}
  </g></svg>;
}
