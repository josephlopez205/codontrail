import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

const sha = (path: string) => createHash("sha256").update(readFileSync(path)).digest("hex");
// A copy of HyPhy that Git or a download has altered still starts, then fails during the test. Stop here instead.
const expected: Record<string, string> = JSON.parse(readFileSync("scripts/tools.sha256.json", "utf8"));
for (const [file, hash] of Object.entries(expected))
  if (sha(`public/tools/${file}`) !== hash) throw new Error(`public/tools/${file} differs from the original. Git may have changed its line endings. See "Bundled programs" in README.md.`);
// Part of every tool address, so browsers never reuse an older copy from their cache.
const tools = createHash("sha256").update(JSON.stringify(expected) + sha("public/tools/tool-worker.js")).digest("hex").slice(0, 12);

export default defineConfig({
  plugins: [react()],
  define: { __TOOLS__: JSON.stringify(tools) },
  // Fonts stay separate files, so the page can use a strict content security policy.
  build: { target: "es2022", assetsInlineLimit: 0 },
});
