/* Drives the built app in Chrome. Usage: node tests/e2e/run.mjs <messy|example|saved|pages|large|holdup|branches|recombination|genbank|gene> [screenshot folder]
   Needs `npm run build` first. Set CHROME to the browser's path if it isn't found. */
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { strFromU8, unzipSync } from "fflate";
import puppeteer from "puppeteer-core";

const [name, shots] = process.argv.slice(2);
const chrome = process.env.CHROME ?? ["C:/Program Files/Google/Chrome/Application/chrome.exe", "/usr/bin/google-chrome", "/usr/bin/chromium", "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"].find(existsSync);
const port = { messy: 4301, example: 4302, saved: 4303, pages: 4304, large: 4305, holdup: 4306, branches: 4307, recombination: 4308, genbank: 4309, gene: 4310 }[name], url = `http://127.0.0.1:${port}`;
const server = spawn(process.execPath, ["server.mjs"], { env: { ...process.env, PORT: String(port) } });
await new Promise((ok) => server.stdout.once("data", ok));
const browser = await puppeteer.launch({ executablePath: chrome, headless: true, protocolTimeout: 170_000 });
const page = await browser.newPage(), dir = mkdtempSync(join(tmpdir(), "codontrail-")), problems = [], requests = [];
await page.setViewport({ width: 1280, height: 860 });
page.on("console", (m) => { if (m.type() === "error" || /Content Security/.test(m.text())) problems.push(m.text()); });
page.on("pageerror", (e) => problems.push(String(e)));
page.on("request", (r) => requests.push({ method: r.method(), url: r.url(), body: r.postData() ?? "" }));
const shot = (n, full = true) => shots && page.screenshot({ path: join(shots, `${name}-${n}.png`), fullPage: full });
const click = async (text) => { const h = await page.waitForSelector(`::-p-xpath(//*[self::button or self::a or self::summary][contains(normalize-space(.), "${text}")][not(@disabled)])`, { visible: true, timeout: 15_000 }); await h.evaluate((e) => e.click()); };
const title = (text, timeout = 15_000) => page.waitForFunction((t) => document.querySelector("h1")?.textContent.includes(t), { timeout }, text);
const file = (n, text) => { const p = join(dir, n); writeFileSync(p, text); return p; };
const choose = async (button, path) => { const [c] = await Promise.all([page.waitForFileChooser(), click(button)]); await c.accept([path].flat()); };
const text = () => page.evaluate(() => document.body.innerText);
const read = (p) => readFileSync(p, "utf8");

const journeys = {
  /* Planted errors, gaps, near-miss tree names, masking and a real MEME run. */
  async messy() {
    const all = read("tests/fixtures/bglobin.fasta").split(">").slice(1).map((r) => r.trim().split("\n"));
    const s = Object.fromEntries(all.map(([n, d]) => [n, d.slice(0, 120)]));
    const cut = (d) => d.slice(0, 45) + d.slice(54);
    const fasta = [["human", s.human + "TAA"], ["tarsier/1", s.tarsier], ["cow", cut(s.cow)], ["sheep", cut(s.sheep)], ["rat", s.rat], ["mouse", s.mouse.toLowerCase()], ["chicken", s.chicken],
      ["broken", s.pig.slice(1)], ["pseudo", s.hare.slice(0, 30) + "TAG" + s.hare.slice(33)], ["twin", s.rat]].map(([n, d]) => `>${n}\n${d}\n`).join("");
    await page.goto(`${url}/analyze`); await title("Bring your sequences");
    await choose("Choose files", file("messy.fasta", fasta)); await title("Your sequences are in");
    assert.match(await text(), /was tarsier\/1/);
    await shot("1-import"); await click("Check the sequences"); await title("2 problems to fix"); await shot("2-check");
    assert.equal(await page.$eval(".step-foot .primary", (b) => b.disabled), true);
    await page.goto(`${url}/analyze/test`); await title("2 problems to fix"); // steps can't be skipped by address
    await click("Exclude broken"); await click("Exclude pseudo"); await click("Keep one"); await title("worth a look");
    await click("Undo last change"); await page.waitForFunction(() => /are identical/.test(document.body.innerText)); await click("Keep one");
    await click("Continue to alignment"); await click("Align 7 sequences"); await title("Your codons are lined up"); await shot("3-align");
    await click("Review the alignment"); await title("to look at"); await shot("4-review");
    await click("Mask 3 codons"); await title("All regions reviewed"); await shot("5-reviewed");
    await click("Continue to tree"); await title("Add a family tree"); await shot("6-tree");
    await choose("Choose a tree file", file("t.nwk", "((Human,tarsier/1),((cow,shep),((rat,mouse),gorilla)),chicken);")); await title("Match the names"); await shot("7-names");
    await click("Approve all 2 suggested pairs"); await click("Remove from tree"); await title("Tree and sequences match"); await shot("8-matched");
    await click("Continue to the test"); await title("What do you want to know"); await shot("9-test");
    await click("Run the test"); await page.waitForFunction(() => /Testing site pattern/.test(document.body.innerText), { timeout: 60_000 }); await shot("10-running");
    await click("Cancel the test"); await title("What do you want to know"); await click("Run the test");
    await page.waitForFunction(() => location.pathname === "/analyze/results" || document.querySelector(".notice.stop"), { timeout: 160_000 });
    assert.equal(await page.evaluate(() => location.pathname), "/analyze/results", await text());
    const body = await text();
    assert.match(body, /7 sequences, 40 codons, 3 masked/); assert.match(body, /Recombination was not checked/);
    await page.reload(); await page.waitForSelector(".plot"); assert.match(await text(), /40 codons, 3 masked/); await shot("11-results"); // resumes after closing
    assert.equal(await page.$$eval(".plot circle", (c) => c.length), 37); // masked sites are not drawn as results
  },
  /* The example with FastTree and a full MEME run; compares with the saved result. */
  async example() {
    await page.goto(`${url}/analyze`); await title("Bring your sequences"); await click("Use the lysozyme example"); await title("Your sequences are in");
    await click("Check the sequences"); await title("worth a look"); await click("Continue to alignment"); await shot("0-align"); await click("Align 7 sequences"); await title("lined up"); assert.match(await text(), /No gaps were needed/); await shot("0-aligned");
    await click("Review the alignment"); await title("No doubtful regions"); await click("Continue to tree"); await title("Tree and sequences match"); await shot("1-tree");
    await click("Continue to the test"); await title("What do you want to know"); await shot("2-test"); await click("Run the test"); await title("No site shows", 165_000); await shot("3-results");
    const fresh = await page.evaluate(() => new Promise((ok) => { const r = indexedDB.open("codontrail", 1); r.onsuccess = () => setTimeout(() => { const g = r.result.transaction("saved").objectStore("saved").get("current"); g.onsuccess = () => ok(g.result.doc.result.parsed.sites.map((s) => s.p)); }, 900); }));
    const saved = JSON.parse(read("public/example/meme.json")).MLE.content["0"].map((r) => r[6]);
    const worst = Math.max(...fresh.map((p, i) => Math.abs(p - saved[i]))); console.log("  largest p-value difference from the saved run:", worst.toFixed(5));
    assert.equal(fresh.length, 130); assert.ok(worst < 0.03);
    await click("Back"); await title("What do you want to know"); await click("Back"); await title("Tree and sequences match"); await click("Build one from the alignment instead");
    await page.waitForFunction(() => /FastTree 2.2.0/.test(document.body.innerText) || document.querySelector(".log details")); await title("Tree and sequences match"); await page.waitForSelector(".support"); await shot("4-fasttree");
    assert.equal(await page.$$eval(".support", (s) => s.filter((t) => Number(t.textContent) >= 0 && Number(t.textContent) <= 1).length), 4); assert.match(await text(), /substitutions per site/);
    await click("Continue to the test"); await click("Run the test"); await page.waitForFunction(() => /site pattern [3-9] of/.test(document.body.innerText) || document.querySelector(".notice.stop"), { timeout: 60_000 }); assert.equal(await page.$(".notice.stop"), null); await click("Cancel the test"); await title("What do you want to know");
  },
  /* The whole-gene test: a real run, a repeat without the masking, report, download and reopening the file. */
  async gene() {
    await page.goto(`${url}/analyze`); await title("Bring your sequences"); const short = read("tests/fixtures/recombinant.fasta").split(">").slice(1).map((r) => { const [n, ...d] = r.trim().split("\n"); return `>${n}\n${d.join("").slice(0, 150)}\n`; }).join(""); // 50 codons keep both real runs short
    await choose("Choose files", file("recombinant.fasta", short)); await title("Your sequences are in");
    for (const t of ["Check the sequences", "Continue to alignment", "Align 4 sequences"]) await click(t); await title("lined up"); await click("Review the alignment"); await page.waitForSelector(".grid-box");
    if (/to look at/.test(await page.$eval("h1", (e) => e.textContent))) await click("Keep");
    await page.focus(".grid-box"); await page.keyboard.press("ArrowRight"); await page.keyboard.press("ArrowRight"); await click("Mask site"); await page.waitForFunction(() => /1 codon masked/.test(document.body.innerText));
    await click("Continue to tree"); await choose("Choose a tree file", file("four.nwk", "((cow,sheep),(rat,mouse));")); await title("Tree and sequences match"); await click("Continue to the test"); await title("What do you want to know");
    const done = (re, ms = 170_000) => page.waitForFunction((s) => new RegExp(s).test(document.body.innerText), { timeout: ms }, re.source), finding = "episodic selection", audit = async (at) => { await page.evaluate(read("node_modules/axe-core/axe.min.js")); assert.deepEqual(await page.evaluate(() => axe.run(document, { runOnly: ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"] }).then((r) => r.violations.map((v) => `${v.id}: ${v.nodes[0].html}`))), [], at); };
    await page.$$eval("label.option", (l) => l.find((x) => x.textContent.includes("anywhere in this gene")).querySelector("input").click()); await shot("1-question"); await audit("test");
    await click("Run the test"); await done(/Fitting a model with selection, step 4 of 5/); await shot("2-running"); await page.waitForFunction(() => location.pathname === "/analyze/results", { timeout: 170_000 }); await title(finding); await shot("3-result"); await audit("results");
    const first = /Whole gene, p [=<] ([\d.]+)/.exec(await text())[1]; console.log("  " + await page.$eval("h1", (h) => h.textContent), first);
    await page.reload(); await title(finding); assert.match(await text(), new RegExp(`Whole gene, p [=<] ${first}`));
    await click("Put back the 1 masked site"); await done(/both runs|either run|of 2 runs/); await shot("4-repeated");
    await page.setViewport({ width: 390, height: 844 }); await shot("5-phone"); assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)); await page.setViewport({ width: 1280, height: 860 });
    const cdp = await page.createCDPSession(); await cdp.send("Browser.setDownloadBehavior", { behavior: "allow", downloadPath: dir });
    const saved = async (button, n) => { await click(button); for (let i = 0; i < 40; i++) { await new Promise((r) => setTimeout(r, 250)); try { return readFileSync(join(dir, n)); } catch {} } throw new Error(`${n} was not saved`); };
    const svg = String(await saved("Save editable figure (SVG)", "recombinant_gene.svg")); assert.match(svg, /dN\/dS/); assert.doesNotMatch(svg, /class=|var\(/);
    const zip = unzipSync(await saved("Download everything", "recombinant_codontrail.zip")), entry = (n) => strFromU8(zip[n]); assert.equal(entry("gene/runs.csv").trim().split("\n").length, 3); assert.ok(zip["gene/check_1/busted.json"]); assert.match(entry("methods.txt"), /BUSTED 4\.5 on all branches/); assert.match(entry("summary.txt"), /Whole-gene test/);
    await click("Test the sites"); await title("What do you want to know"); await page.$$eval("label.option", (l) => l.find((x) => x.textContent.includes("anywhere in this gene")).querySelector("input").click()); await done(/already been run/); await done(/You already ran this/);
    await page.goto(`${url}/analyze/report`); await page.waitForSelector(".report"); assert.match(await text(), /for the gene as a whole/); await shot("6-report");
    await page.goto(`${url}/analyze/import`); await click("Start over"); await click("Delete it"); await title("Bring your sequences"); await click("Already have a result"); await choose("Choose the result file", file("busted.json", entry("gene/busted.json"))); await title(finding); assert.match(await text(), /needs the sequences and tree/);
    await page.goto(`${url}/analyze/import`); await click("Use the lysozyme example"); await title("Your sequences are in"); for (const t of ["Check the sequences", "Continue to alignment", "Align 7 sequences", "Review the alignment", "Continue to tree", "Continue to the test"]) await click(t); await title("What do you want to know");
    await page.$$eval("label.option", (l) => l.find((x) => x.textContent.includes("anywhere in this gene")).querySelector("input").click()); await click("Open the saved result"); await title("No clear evidence of episodic selection in this gene"); assert.match(await text(), /p = 0\.500/); await shot("7-example");
  },
  /* GenBank records: mitochondrial genomes, unusable files, then seven mRNAs through a real test. */
  async genbank() {
    const fixture = (n) => join(process.cwd(), `tests/fixtures/${n}.gb`), rows = () => page.$$eval(".records tbody tr", (r) => r.map((x) => x.innerText.replace(/\s+/g, " ")));
    const empty = file("chromosome.gb", "LOCUS       NC_000011  135086622 bp DNA linear\nVERSION     NC_000011.10\n  ORGANISM  Homo sapiens\nFEATURES             Location/Qualifiers\n     CDS             1..9\nCONTIG      join(NT_1:1..9)\n//\n");
    await page.goto(`${url}/analyze`); await title("Bring your sequences"); await shot("0-import");
    await choose("Choose files", [fixture("lysozyme-mrna"), join(process.cwd(), "public/example/lysozyme.fasta")]); await page.waitForFunction(() => /mix GenBank/.test(document.body.innerText));
    await choose("Choose files", empty); await title("No coding sequence to use"); assert.match(await text(), /choose “GenBank \(full\)”/); await shot("1-unusable"); await click("Choose other files"); await title("Bring your sequences");
    await choose("Choose files", [...["human", "chimp", "mouse"].map((n) => fixture(`mitochondrion-${n}`)), empty]); await title("Which gene do you want to compare?"); assert.match(await text(), /1 record can't be used/); await shot("2-gene");
    await page.select("#gene", "ND6"); await title("Found the coding sequence in 3 records"); assert.match(await text(), /Vertebrate mitochondrial/); assert.match((await rows())[0], /Homo_sapiens NC_012920\.1 .*bases 14,149 to 14,673 of 16,569, read from the opposite strand Matches/); await shot("3-mito"); await page.evaluate(read("node_modules/axe-core/axe.min.js")); assert.deepEqual(await page.evaluate(() => axe.run(document, { runOnly: ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"] }).then((r) => r.violations.map((v) => `${v.id}: ${v.nodes[0].html}`))), []);
    await page.click('input[aria-label^="Use Mus_musculus"]'); await title("in 2 records"); await page.click('input[aria-label^="Use Mus musculus"]'); await title("in 3 records");
    await click("Use these 3 coding sequences"); await title("Your sequences are in"); assert.equal(await page.$eval("#code", (s) => s.value), "2"); await click("Check the sequences"); await title("worth a look");
    await click("Back"); await title("Your sequences are in"); await click("Start over with other sequences"); await click("Delete it"); await title("Bring your sequences");
    await choose("Choose files", fixture("lysozyme-mrna")); await title("Found the coding sequence in 7 records"); assert.match(await text(), /The gene names differ/); assert.equal((await rows()).filter((r) => /Matches$/.test(r)).length, 7); await shot("4-mrna");
    await page.setViewport({ width: 390, height: 844 }); await shot("5-phone"); assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)); await page.setViewport({ width: 1280, height: 860 });
    for (const n of ["Pan_troglodytes", "Rattus_norvegicus", "Canis_lupus_familiaris"]) await page.click(`input[aria-label^="Use ${n}"]`); // four species keep the real test short
    await click("Use these 4 coding sequences"); await title("Your sequences are in"); assert.match(await text(), /LYZ, NM_000239\.3/); await page.reload(); await title("Your sequences are in"); await shot("6-imported");
    await click("Check the sequences"); await title("worth a look"); await click("Continue to alignment"); await click("Align 4 sequences"); await title("Your codons are lined up"); await click("Review the alignment"); await page.waitForSelector(".step-foot");
    if (/to look at/.test(await page.$eval("h1", (h) => h.textContent))) await click("Keep all").catch(() => click("Keep"));
    await click("Continue to tree"); await title("Add a family tree"); await click("Build"); await title("Tree and sequences match"); await click("Continue to the test"); await title("What do you want to know"); await click("Run the test");
    await page.waitForFunction(() => location.pathname === "/analyze/results" || document.querySelector(".notice.stop"), { timeout: 165_000 }); assert.equal(await page.evaluate(() => location.pathname), "/analyze/results", await text());
    await page.waitForSelector(".plot"); await shot("7-results"); console.log("  " + await page.$eval("h1", (h) => h.textContent));
    const cdp = await page.createCDPSession(); await cdp.send("Browser.setDownloadBehavior", { behavior: "allow", downloadPath: dir }); await click("Download everything"); await new Promise((r) => setTimeout(r, 1500));
    const zip = unzipSync(readFileSync(join(dir, readdirSync(dir).find((f) => f.endsWith("_codontrail.zip"))))); assert.match(strFromU8(zip["sources.csv"]), /"Homo_sapiens","Homo sapiens","NM_000239\.3","LYZ","bases 29 to 475","1490","yes"/); assert.match(strFromU8(zip["methods.txt"]), /NM_000239\.3, NM_001101733\.1/);
  },
  /* Opening files made elsewhere, refusing the wrong ones, report and download. */
  async saved() {
    const json = join(process.cwd(), "public/example/meme.json"), fasta = join(process.cwd(), "public/example/lysozyme.fasta");
    await page.goto(`${url}/analyze`); await title("Bring your sequences"); await click("Already have a result");
    await choose("Choose the result file", file("bad.json", "{}")); await click("Open without it"); await page.waitForFunction(() => /can't be opened/.test(document.body.innerText));
    await choose("Result: bad.json", json); await choose("Add the alignment and open", join(process.cwd(), "tests/fixtures/bglobin.fasta")); await page.waitForFunction(() => /doesn't fit the result/.test(document.body.innerText));
    await choose("Add the alignment and open", fasta); await title("No site shows"); await shot("1-results");
    await click("Table of all 130 sites"); await page.$eval(".plot svg", (e) => e.focus()); await page.keyboard.press("ArrowRight"); assert.match(await text(), /Site 18, p =/); await shot("2-table");
    const cdp = await page.createCDPSession(); await cdp.send("Browser.setDownloadBehavior", { behavior: "allow", downloadPath: dir }); await click("Download everything"); await new Promise((r) => setTimeout(r, 1500));
    assert.ok(existsSync(join(dir, "meme_codontrail.zip")));
    await click("Printable report"); await page.waitForSelector(".report"); await shot("3-report"); if (shots) await page.pdf({ path: join(shots, "report.pdf"), format: "A4" });
    await page.goto(`${url}/analyze`); await page.waitForSelector(".drop"); const input = await page.waitForSelector(".drop input"); await input.uploadFile(file("x.txt", "not fasta")); await page.waitForFunction(() => /That didn't work/.test(document.body.innerText));
  },
  /* Repeating the test with another tree or mask, and refusing trees that can't be compared. */
  async holdup() {
    const all = Object.fromEntries(read("tests/fixtures/bglobin.fasta").split(">").slice(1).map((r) => r.trim().split("\n"))), pick = ["human", "cow", "sheep", "rat", "mouse", "chicken"];
    const fasta = pick.map((n) => { const d = all[n].slice(0, 90); return `>${n}\n${n === "cow" || n === "sheep" ? d.slice(0, 45) + d.slice(51) : d}\n`; }).join("");
    await page.goto(`${url}/analyze`); await title("Bring your sequences"); await shot("1-import"); await choose("Choose files", file("six.fasta", fasta)); await title("Your sequences are in");
    await click("Check the sequences"); await click("Continue to alignment"); await click("Align 6 sequences"); await title("lined up"); await click("Review the alignment"); await title("1 region to look at");
    await click("Keep"); await title("All regions reviewed"); await click("Continue to tree"); await choose("Choose a tree file", file("odd.nwk", "((human,cow),(sheep,rat),(mouse,chicken));")); await title("Tree and sequences match");
    await click("Continue to the test"); await click("Run the test"); await page.waitForFunction(() => location.pathname === "/analyze/results", { timeout: 120_000 }); await shot("2-before");
    await choose("Try another tree file", file("same.nwk", "(cow,human,((rat,sheep),(chicken,mouse)));")); await page.waitForFunction(() => /same branching order/.test(document.body.innerText));
    await choose("Try another tree file", file("names.nwk", "((human,cow),(sheep,rat),(mice,chicken));")); await page.waitForFunction(() => /no exact match for mouse/.test(document.body.innerText));
    await click("Try a FastTree tree"); await page.waitForFunction(() => /Testing site pattern/.test(document.body.innerText), { timeout: 60_000 }); await shot("3-running"); await click("Cancel the test"); await page.waitForFunction(() => !/Testing site pattern/.test(document.body.innerText));
    const runs = (n) => page.waitForFunction((n) => new RegExp(n === 2 ? "both runs|either run" : `(all|the) ${n} runs`).test(document.querySelector(".holdup").innerText) || document.querySelector(".holdup .notice.stop"), { timeout: 120_000 }, n);
    await click("Try a FastTree tree"); await runs(2); await click("doubtful site"); await runs(3); assert.equal(await page.$(".holdup .notice.stop"), null);
    await page.reload(); await page.waitForSelector(".holdup"); assert.match(await text(), /3 runs/); await shot("4-after");
    const cdp = await page.createCDPSession(); await cdp.send("Browser.setDownloadBehavior", { behavior: "allow", downloadPath: dir }); await click("Download everything"); await new Promise((r) => setTimeout(r, 1500));
    const zip = unzipSync(readFileSync(join(dir, "six_codontrail.zip"))), entry = (n) => strFromU8(zip[n]);
    assert.match(entry("holds_up.csv"), /site,main_p_value,check_1_p_value,check_2_p_value,verdict/); assert.match(entry("check_1/tree.nwk"), /human/); assert.match(entry("check_2/alignment.fasta"), />human\n[ACGT\n]*---/); assert.match(entry("summary.txt"), /Does the result hold up\?/);
    await click("Printable report"); await page.waitForSelector(".report"); assert.match(await text(), /Does it hold up\?/);
  },
  /* The recombination check on a joined sequence, a test of each section, a repeated branch test and saved figures. */
  async recombination() {
    await page.goto(`${url}/analyze`); await title("Bring your sequences"); await choose("Choose files", join(process.cwd(), "tests/fixtures/recombinant.fasta")); await title("Your sequences are in");
    for (const t of ["Check the sequences", "Continue to alignment", "Align 4 sequences"]) await click(t); await title("lined up"); await click("Review the alignment"); await page.waitForSelector(".grid-box");
    if (/to look at/.test(await page.$eval("h1", (e) => e.textContent))) await click("Keep");
    await click("Continue to tree"); await choose("Choose a tree file", file("four.nwk", "((cow,sheep),(rat,mouse));")); await title("Tree and sequences match"); await click("Continue to the test"); await title("What do you want to know"); await shot("1-before");
    const done = (re, ms = 170_000) => page.waitForFunction((s) => new RegExp(s).test(document.body.innerText), { timeout: ms }, re.source);
    await click("Check for recombination"); await done(/Trying one breakpoint/); assert.equal(await page.$eval(".step-foot .primary", (b) => b.disabled), true); await shot("2-checking"); await done(/Parts of this gene may have different histories/); await shot("3-checked");
    const at = Number(/seems to change after codon (\d+)/.exec(await text())[1]); assert.ok(Math.abs(at - 72) <= 4, `breakpoint after codon ${at}, but the join is after 72`);
    await click("Run the test"); await page.waitForFunction(() => location.pathname === "/analyze/results", { timeout: 170_000 }); await click("Test the 2 sections"); await done(/Section 1 of 2/); await done(/in both runs|in either run/); await shot("4-sections");
    const cdp = await page.createCDPSession(); await cdp.send("Browser.setDownloadBehavior", { behavior: "allow", downloadPath: dir });
    const saved = async (button, n) => { await click(button); for (let i = 0; i < 40; i++) { await new Promise((r) => setTimeout(r, 250)); try { return readFileSync(join(dir, n)); } catch {} } throw new Error(`${n} was not saved`); };
    const png = await saved("Save image (PNG)", "recombinant_sites.png"), svg = String(await saved("Save editable figure (SVG)", "recombinant_sites.svg"));
    assert.equal(png.readUInt32BE(16), 2000); assert.match(svg, /^<svg[^>]*viewBox/); assert.doesNotMatch(svg, /var\(|class=|style=/); assert.match(svg, /Codon site in the alignment/); if (shots) writeFileSync(join(shots, "figure-sites.png"), png);
    await click("Test the branches"); await title("What do you want to know"); await page.$$eval("label.option", (l) => l.find((x) => x.textContent.includes("Every branch")).querySelector("input").click()); await click("Run the test"); await title("tested branches", 170_000);
    await choose("Try another tree file", file("other.nwk", "((cow,mouse),(rat,sheep));")); await done(/Holds in every run|No branch reaches|Changes|Not in every tree/); await shot("5-branches"); await page.reload(); await page.waitForSelector(".holdup"); await click("Branches"); await title("tested branches"); assert.match(await text(), /both runs|either run/);
    const branches = String(await saved("Save editable figure (SVG)", "recombinant_branches_run_1.svg")); assert.match(branches, /thick and numbered/); assert.doesNotMatch(branches, /class=|aria-/);
    const zip = unzipSync(await saved("Download everything", "recombinant_codontrail.zip")), entry = (n) => strFromU8(zip[n]);
    assert.match(entry("recombination/sections.csv"), /^from_codon,to_codon,tree\n1,\d+,"\(.*cow/); assert.ok(zip["check_1/codons_1_to_" + at + "_meme.json"]); assert.match(entry("branches_run_1/holds_up.csv"), /main_corrected_p/); assert.match(entry("methods.txt"), /a possible sign of recombination/); assert.match(entry("summary.txt"), /different histories/);
    await click("Printable report"); await page.waitForSelector(".report"); assert.match(await text(), /Parts of this gene may have different histories/); await shot("6-report");
  },
  /* The branch test: choosing on the tree, two runs that both stay, and opening a result made elsewhere. */
  async branches() {
    await page.goto(`${url}/analyze`); await title("Bring your sequences"); await click("Use the lysozyme example"); for (const t of ["Check the sequences", "Continue to alignment", "Align 7 sequences", "Review the alignment", "Continue to tree", "Continue to the test"]) await click(t); await title("What do you want to know");
    const radio = (t) => page.$$eval("label.option", (l, t) => l.find((x) => x.textContent.includes(t)).querySelector("input").click(), t), branch = (t) => page.waitForSelector(`.branch[aria-label^="${t}"]`), main = () => page.$eval(".step-foot .primary", (b) => b.disabled);
    await radio("Which branches"); await branch("Cja_marmoset"); assert.equal(await main(), true); assert.match(await text(), /Choose at least one branch first/); await shot("1-choose");
    const target = await branch("Branch to Cgu_Can_colobus, Pne_langur and Mmu_rhesus"); await target.evaluate((e) => e.scrollIntoView({ block: "center" })); const box = await target.boundingBox(); await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2); // a real click, not a scripted one
    await page.waitForFunction(() => /1 branch chosen/.test(document.body.innerText)); await click("Add the 4 branches beyond it"); await page.waitForFunction(() => /5 branches chosen/.test(document.body.innerText)); await click("Clear the choice");
    await (await branch("Branch to Cgu_Can_colobus and Pne_langur")).evaluate((e) => e.focus()); await page.keyboard.press("Space"); await page.waitForFunction(() => /1 branch chosen/.test(document.body.innerText)); await shot("2-chosen");
    for (const path of ["/analyze/test"]) { const source = read("node_modules/axe-core/axe.min.js"); await page.evaluate(source); assert.deepEqual(await page.evaluate(() => axe.run(document, { runOnly: ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"] }).then((r) => r.violations.map((v) => `${v.id}: ${v.nodes[0].html.slice(0, 200)} ${v.nodes[0].failureSummary}`))), [], path); }
    await click("Run the test"); await page.waitForFunction(() => /Choosing a model for each branch: \d+ of 11/.test(document.body.innerText), { timeout: 60_000 }); await shot("3-running"); await title("The tested branch shows no clear evidence", 150_000);
    assert.match(await text(), /corrected p = 0\.188/); await shot("4-one"); await page.reload(); await title("The tested branch shows no clear evidence");
    await click("Back"); await title("What do you want to know"); await radio("Which branches"); assert.match(await text(), /You have already seen a branch result/);
    await radio("Every branch"); await click("Run the test"); await title("None of the 11 tested branches", 150_000); assert.match(await text(), /You ran this test 2 times/); await shot("5-all");
    await click("Test the sites"); await title("What do you want to know"); await click("Open the saved result"); await title("No site shows"); await click("Branches"); await title("None of the 11"); await click("Methods text for a paper"); await page.waitForFunction(() => /In a further run, we used aBSREL/.test(document.body.innerText)); await shot("6-both");
    const cdp = await page.createCDPSession(); await cdp.send("Browser.setDownloadBehavior", { behavior: "allow", downloadPath: dir }); await click("Download everything"); await new Promise((r) => setTimeout(r, 1500));
    const zip = unzipSync(readFileSync(join(dir, "Primate_lysozyme_example_codontrail.zip"))), entry = (n) => strFromU8(zip[n]);
    assert.match(entry("branches_run_1/branches.csv"), /"Branch to Cgu_Can_colobus and Pne_langur",\w+,yes,0\.188/); assert.equal(entry("branches_run_2/branches.csv").match(/,yes,/g).length, 11); assert.match(entry("methods.txt"), /testing 1 chosen branch \(Branch to Cgu_Can_colobus and Pne_langur\)/); assert.match(entry("summary.txt"), /Branch test, run 2/);
    await click("Printable report"); await page.waitForSelector(".report"); assert.match(await text(), /Branch test, run 1/); await shot("7-report"); await page.reload(); await page.waitForSelector(".report .branch");
    await page.goto(`${url}/analyze`); await click("Start over"); await click("Delete it"); await title("Bring your sequences"); await click("Already have a result"); await choose("Choose the result file", file("absrel.json", entry("branches_run_2/absrel.json"))); await title("None of the 11 tested branches"); assert.match(await text(), /Branch to Hsa_Human and Hla_gibbon/); await shot("8-opened");
    for (const w of [390, 768]) { await page.setViewport({ width: w, height: 800 }); await new Promise((r) => setTimeout(r, 300)); assert.ok(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth) <= 0, `too wide at ${w}`); if (w === 390) await shot("9-phone"); }
  },
  /* 300 sequences of 432 codons: everything up to the test must stay usable. */
  async large() {
    const base = read("tests/fixtures/bglobin.fasta").split(">").slice(1).map((r) => r.trim().split("\n")[1]);
    let seed = 5; const rnd = (n) => (seed = (seed * 48271) % 2147483647) % n;
    const fasta = Array.from({ length: 300 }, (_, k) => { const s = [...(base[k % 17] + base[(k + 1) % 17] + base[(k + 2) % 17])]; for (let i = 0; i < 40; i++) { const at = rnd(432) * 3 + 2, c = "CT"[rnd(2)]; s[at] = c; } if (k % 9 === 0) s.splice(300, 30); return `>Species_${k}\n${s.join("")}`; }).join("\n");
    const time = async (label, work, limit) => { const t = Date.now(); await work(); const s = (Date.now() - t) / 1000; console.log(`  ${label}: ${s.toFixed(1)} s`); assert.ok(s < limit, `${label} took ${s} s`); };
    await page.goto(`${url}/analyze`); await title("Bring your sequences");
    await time("import", async () => { await choose("Choose files", file("large.fasta", fasta)); await title("Your sequences are in"); }, 5);
    await time("check", async () => { await click("Check the sequences"); await page.waitForFunction(() => /look good|worth a look|to fix/.test(document.querySelector("h1").textContent)); }, 5); await shot("1-check");
    await time("open align", async () => { await click("Continue to alignment"); await title("Line up"); }, 5);
    await time("align", async () => { await click("Align 300 sequences"); await title("lined up", 90_000); }, 90); await click("Review the alignment"); await page.waitForSelector(".grid-box");
    await time("scroll 60 frames", () => page.evaluate(async () => { const g = document.querySelector(".grid-box"); for (let i = 0; i < 60; i++) { g.scrollLeft += 150; g.scrollTop += 40; await new Promise(requestAnimationFrame); } }), 4); await shot("2-review");
    if (/to look at/.test(await page.$eval("h1", (e) => e.textContent))) await click(await page.$$eval("button", (b) => (b.some((x) => x.textContent === "Keep all") ? "Keep all" : "Keep")));
    await click("Continue to tree"); await title("Add a family tree"); await time("tree", async () => { await click("Build a tree"); await title("Tree and sequences match", 120_000); }, 120);
    await click("Continue to the test"); await title("What do you want to know"); assert.match(await text(), /large analysis for a browser/); await shot("3-test");
  },
  /* Home, guide and about at three widths, plus reduced motion. */
  async pages() {
    await page.goto(url); await page.waitForSelector("h1"); await new Promise((r) => setTimeout(r, 3800)); await shot("home-0", false);
    const at = async (t, n) => { await page.evaluate((t) => { const b = document.querySelector(".hike"); scrollTo(0, b.offsetTop + t * (b.offsetHeight - innerHeight)); }, t); await new Promise((r) => setTimeout(r, 1300)); await shot(n, false); };
    for (const [t, n] of [[0, "hike-0"], [2 / 6, "hike-2"], [3 / 6, "hike-3"], [1, "hike-6"]]) await at(t, n);
    for (const id of [".demo", ".finding", ".privacy"]) { await page.$eval(id, (e) => e.scrollIntoView({ block: "center" })); await new Promise((r) => setTimeout(r, id === ".privacy" ? 2200 : 300)); await shot(`home${id.replace(".", "-")}`, false); }
    for (let i = 0; i < 3; i++) await page.click('[aria-label="Move the gap left"]'); assert.match(await text(), /No changes at all/);
    const fits = async (w, p) => { await page.setViewport({ width: w, height: 780, deviceScaleFactor: 1 }); await page.goto(url + p); await page.waitForSelector("h1"); await new Promise((r) => setTimeout(r, 400)); const over = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth); assert.ok(over <= 0, `${p} is ${over}px too wide at ${w}`); };
    for (const p of ["/", "/analyze", "/guide", "/about"]) for (const w of [360, 768]) await fits(w, p);
    await fits(390, "/"); await new Promise((r) => setTimeout(r, 3600)); await shot("phone-0", false); await at(5 / 6, "phone-hike");
    await fits(390, "/analyze"); await shot("phone-import");
    await page.emulateMediaFeatures([{ name: "prefers-reduced-motion", value: "reduce" }]); await fits(1280, "/"); assert.ok(await page.$(".still-walk")); await shot("still");
    await page.emulateMediaFeatures([{ name: "prefers-color-scheme", value: "dark" }]); await fits(1280, "/"); await new Promise((r) => setTimeout(r, 3600)); await shot("dark", false); await fits(1280, "/guide"); await shot("guide-dark");
    await page.emulateMediaFeatures([]); await fits(1280, "/about"); await shot("about");
    await page.goto(url); await click("See a finished example"); await title("14 sites show"); assert.match(await text(), /13 of 15 sites stay at or below p = 0.1 in both runs/); await shot("finished");
    await click("Branches"); await title("3 of 31 tested branches show evidence"); assert.match(await text(), /Branch to human and tarsier, corrected p = 0.0053/); assert.equal((await page.$$(".found li")).length, 3); assert.match(await text(), /2 of 3 branches stay at or below p = 0.05 in both runs/); assert.match(await page.$eval(".found", (e) => e.innerText), /Not found in every run/); assert.match(await text(), /No clear sign of recombination was found/); assert.equal((await page.$$(".branch.hit circle")).length, 3); assert.ok(await page.$(".beyond"));
    await page.$eval('.branch[aria-label^="Branch to hamster, rat and mouse"]', (e) => e.dispatchEvent(new MouseEvent("click", { bubbles: true }))); await page.waitForFunction(() => /Branch to hamster, rat and mouse/.test(document.querySelector(".site-card").innerText)); await shot("finished-branches"); await fits(390, "/analyze/results"); await shot("phone-results"); await click("Printable report"); await page.waitForSelector(".report table"); await shot("finished-report");
  },
};
let failed = false;
try {
  await journeys[name]();
  if (name !== "large") {
    const audit = async (path) => { await page.goto(url + path); await page.waitForSelector("h1"); await new Promise((r) => setTimeout(r, 500)); const source = read("node_modules/axe-core/axe.min.js"); await page.evaluate(source);
      const bad = await page.evaluate(() => axe.run(document, { runOnly: ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"] }).then((r) => r.violations.map((v) => `${v.id}: ${v.nodes.slice(0, 3).map((n) => n.target).join(", ")} ${v.nodes[0].failureSummary?.split("\n")[1] ?? ""}`)));
      assert.deepEqual(bad, [], `accessibility on ${path}`); };
    for (const p of name === "pages" ? ["/", "/guide", "/about"] : name === "messy" ? ["/analyze/import", "/analyze/check", "/analyze/align", "/analyze/review", "/analyze/tree", "/analyze/test", "/analyze/results"] : ["/analyze"]) await audit(p);
  }
  const outside = requests.filter((r) => !r.url.startsWith(url) && !/^(blob|data):/.test(r.url)), sent = requests.filter((r) => r.method !== "GET" || r.body);
  assert.deepEqual(outside, [], "requests left this site"); assert.deepEqual(sent, [], "data was sent"); assert.deepEqual(problems, [], "console errors");
  console.log(`PASS ${name}: ${requests.length} requests, all GET, all to this site`);
} catch (e) { failed = true; await shot("FAILED"); console.log(`FAIL ${name}: ${e.message}\n${String(e.stack).split("\n").filter((l) => l.includes("run.mjs")).slice(0, 2).join("\n")}\nconsole: ${problems.join(" | ")}`); }
await browser.close(); server.kill(); process.exit(failed ? 1 : 0);
