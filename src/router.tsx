import { useEffect, useSyncExternalStore, type AnchorHTMLAttributes } from "react";

const listeners = new Set<() => void>();
const tell = () => listeners.forEach((l) => l());
addEventListener("popstate", tell);
export function go(path: string, replace = false) {
  if (path !== location.pathname) history[replace ? "replaceState" : "pushState"](null, "", path);
  scrollTo({ top: 0, behavior: "instant" }); tell();
}
export const usePath = () => useSyncExternalStore((l) => (listeners.add(l), () => { listeners.delete(l); }), () => location.pathname);
export const useTitle = (t: string) => useEffect(() => { document.title = t; }, [t]);
export const Link = ({ to, ...rest }: { to: string } & AnchorHTMLAttributes<HTMLAnchorElement>) => (
  <a href={to} {...rest} onClick={(e) => { if (e.ctrlKey || e.metaKey || e.shiftKey || e.button) return; e.preventDefault(); go(to); }} />
);
