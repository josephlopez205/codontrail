/* Serves the built files and nothing else. It accepts no uploads: only GET and HEAD are answered. */
import { createReadStream, readdirSync, statSync } from "node:fs";
import { createServer } from "node:http";
import { extname, join, sep } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(fileURLToPath(new URL(".", import.meta.url)), "dist");
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".json": "application/json", ".svg": "image/svg+xml", ".wasm": "application/wasm", ".woff2": "font/woff2", ".txt": "text/plain; charset=utf-8", ".fasta": "text/plain; charset=utf-8", ".nwk": "text/plain; charset=utf-8", ".c": "text/plain; charset=utf-8" };
const SECURITY = {
  "Content-Security-Policy": "default-src 'none'; script-src 'self' 'wasm-unsafe-eval'; worker-src 'self'; connect-src 'self'; style-src 'self' 'unsafe-inline'; font-src 'self'; img-src 'self' data:; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "no-referrer",
  "Cross-Origin-Opener-Policy": "same-origin",
  "Strict-Transport-Security": "max-age=31536000",
  "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
};

// The list is fixed at start, so a request can never reach a file outside it.
const files = new Map();
for (const entry of readdirSync(root, { recursive: true, withFileTypes: true })) {
  if (!entry.isFile()) continue;
  const path = join(entry.parentPath, entry.name);
  files.set("/" + path.slice(root.length + 1).split(sep).join("/"), { path, size: statSync(path).size });
}
const PAGES = /^\/(analyze(\/[a-z]+)?|guide|about)?\/?$/;

createServer((req, res) => {
  const send = (status, headers = {}, body = "") => { res.writeHead(status, { ...SECURITY, ...headers }); res.end(req.method === "HEAD" ? undefined : body); };
  if (req.method !== "GET" && req.method !== "HEAD") return send(405, { Allow: "GET, HEAD" });
  let url;
  try { url = decodeURIComponent((req.url ?? "/").split("?")[0]); } catch { return send(400); }
  let file = files.get(url), status = 200;
  if (!file || /\.(br|gz)$/.test(url)) {
    if (extname(url)) return send(404, { "Content-Type": "text/plain" }, "Not found");
    file = files.get("/index.html"); status = PAGES.test(url) ? 200 : 404; url = "/index.html";
  }
  const headers = {
    ...SECURITY, "Content-Type": TYPES[extname(url)] ?? "application/octet-stream", Vary: "Accept-Encoding",
    "Cache-Control": url.startsWith("/assets/") ? "public, max-age=31536000, immutable" : url === "/index.html" ? "no-cache" : "public, max-age=86400, s-maxage=604800",
  };
  const accepts = String(req.headers["accept-encoding"] ?? "");
  for (const [name, ext] of [["br", ".br"], ["gzip", ".gz"]]) {
    const packed = files.get(url + ext);
    if (packed && new RegExp(`\\b${name}\\b`).test(accepts)) { headers["Content-Encoding"] = name; file = packed; break; }
  }
  // Without a length the reply is streamed. Vercel caps unstreamed replies at 4.5 MB.
  if (file.size < 4_000_000) headers["Content-Length"] = file.size;
  res.writeHead(status, headers);
  if (req.method === "HEAD") return res.end();
  createReadStream(file.path).on("error", () => res.destroy()).pipe(res);
}).listen(Number(process.env.PORT) || 80, "0.0.0.0", () => console.log(`CodonTrail is running on port ${process.env.PORT || 80}`));
