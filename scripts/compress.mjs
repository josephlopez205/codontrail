/* Writes .br and .gz copies beside each built file, so the server never compresses on demand. */
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { promisify } from "node:util";
import { brotliCompress, constants, gzip } from "node:zlib";

const br = promisify(brotliCompress), gz = promisify(gzip);
const list = readdirSync("dist", { recursive: true, withFileTypes: true }).filter((f) => f.isFile() && !/\.(br|gz|woff2)$/.test(f.name)).map((f) => join(f.parentPath, f.name));
await Promise.all(list.map(async (path) => {
  const data = readFileSync(path);
  if (data.length < 1024) return;
  const [b, g] = await Promise.all([br(data, { params: { [constants.BROTLI_PARAM_QUALITY]: 10, [constants.BROTLI_PARAM_SIZE_HINT]: data.length } }), gz(data, { level: 9 })]);
  writeFileSync(path + ".br", b); writeFileSync(path + ".gz", g);
}));
console.log(`Compressed ${list.length} files`);
