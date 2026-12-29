import { useEffect, useRef, type ReactNode } from "react";
import type { Level } from "../core/checks";

/* Outlines differ (octagon, triangle, circle), so the meaning never rests on color. */
export const Icon = ({ level }: { level: Level }) => (
  <svg className="icon" viewBox="0 0 24 24" aria-hidden="true">
    {level === "stop" && <><path d="M8 2h8l6 6v8l-6 6H8l-6-6V8z" fill="currentColor" /><path className="cut" d="M12 7v6M12 16.5v.5" /></>}
    {level === "caution" && <><path d="M12 2.5 22.5 21h-21z" fill="currentColor" /><path className="cut" d="M12 9v5M12 17.4v.2" /></>}
    {level === "ok" && <><circle cx="12" cy="12" r="10.5" fill="currentColor" /><path className="cut" d="m7 12.4 3.4 3.4L17 9" /></>}
  </svg>
);
const WORD: Record<Level, string> = { stop: "Must fix", caution: "Worth a look", ok: "Done" };
export function Notice({ level, title, children, actions, live }: { level: Level; title: ReactNode; children?: ReactNode; actions?: ReactNode; live?: boolean }) {
  return (
    <div className={`notice ${level}`} role={live ? (level === "stop" ? "alert" : "status") : undefined}>
      <Icon level={level} />
      <div><h3><span className="sr">{WORD[level]}: </span>{title}</h3>{children && <div>{children}</div>}{actions && <div className="row">{actions}</div>}</div>
    </div>
  );
}
export const Why = ({ title, children }: { title: string; children: ReactNode }) => <details className="why"><summary>{title}</summary><div>{children}</div></details>;

/** Heading of each step. It takes focus when the step opens, so screen readers announce it. */
export function StepHead({ title, children }: { title: ReactNode; children?: ReactNode }) {
  const ref = useRef<HTMLHeadingElement>(null);
  useEffect(() => { ref.current?.focus({ preventScroll: true }); }, []);
  return <div className="step-head"><h1 ref={ref} tabIndex={-1}>{title}</h1>{children && <p>{children}</p>}</div>;
}
export function FileButton({ label, accept, onFile, onFiles, className = "btn" }: { label: string; accept: string; onFile?: (f: File) => void; onFiles?: (f: File[]) => void; className?: string }) {
  const ref = useRef<HTMLInputElement>(null);
  return <>
    <button type="button" className={className} onClick={() => ref.current!.click()}>{label}</button>
    <input ref={ref} type="file" hidden multiple={!!onFiles} accept={accept} aria-label={label} onChange={(e) => { const f = [...(e.target.files ?? [])]; e.target.value = ""; if (f.length) { onFiles?.(f); onFile?.(f[0]); } }} />
  </>;
}
export const plural = (n: number, word: string, many = word + "s") => `${n.toLocaleString("en")} ${n === 1 ? word : many}`;
