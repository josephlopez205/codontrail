import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { applyMask, backTranslate, codonNumber, degap, doubtful, type Row } from "../src/core/align";
import { branchHold, branchHoldSummary, branchName, branchNewick, branchProgress, drawnTree, inner, markers, nameBranches, parseAbsrel, sameBranches, type AbsrelResult, type Branch, type BranchRun } from "../src/core/branches";
import { check, trimFinalStops } from "../src/core/checks";
import { CODES, getCode, translate, translateCodon } from "../src/core/codes";
import { parseFasta, prepare, safeName, type Seq } from "../src/core/fasta";
import { compareProtein, geneList, longest, parseGenBank, parseLocation, pick, reverseComplement, suggest } from "../src/core/genbank";
import { methods } from "../src/core/methods";
import { fromGenBank, readSequences } from "../src/core/start";
import { geneCsv, geneFindings, geneHold, geneProgress, isBusted, parseBusted, type GeneRun } from "../src/core/gene";
import { formatP } from "../src/ui/SitePlot";
import { compare, sameBranching } from "../src/core/holdup";
import { parseSections } from "../src/core/engine";
import { parseMeme, readProgress } from "../src/core/meme";
import { gardProgress, parseGard, recombinationText, testable, verdict } from "../src/core/recombination";
import { hasLengths, hasSupport, matchNames, parseNewick, prune, tips, toNewick } from "../src/core/tree";

const lysozyme = () => prepare(parseFasta(readFileSync("public/example/lysozyme.fasta", "utf8"))).seqs;
const levels = (seqs: Seq[], code = 1) => check(seqs, code).filter((i) => i.level === "stop").map((i) => i.key.split(":")[0]);
const change = (seqs: Seq[], i: number, dna: (d: string) => string) => seqs.map((s, k) => (k === i ? { ...s, dna: dna(s.dna) } : s));

describe("genetic codes", () => {
  it("translates with the right table", () => {
    expect(translate("ATGGCCTGA", getCode(1))).toBe("MA*");
    expect(translate("ATGGCCTGA", getCode(2))).toBe("MAW");
    expect(translateCodon("AGA", getCode(2))).toBe("*");
    expect(translateCodon("ATN", getCode(1))).toBe("X");
    for (const c of CODES) expect(c.aa).toHaveLength(64);
  });
  it("gives the same amino acid as HyPhy's own tables for every codon", () => {
    const all = readFileSync("public/tools/hyphy/hyphy.data", "latin1");
    const data = all.slice(all.indexOf("_geneticCodeOptionMatrix = {"));
    const options = [...data.slice(0, data.indexOf("};")).matchAll(/"([\w-]+)",\s*"/g)].map((m) => m[1]);
    const letters = /_hyphyAAOrdering\s*=\s*"(\w+)"/.exec(data)![1].replace("X", "*");
    const table = data.slice(data.search(/_Genetic_Code\s*=\s*\{/));
    const base = table.slice(0, table.indexOf("};")).replace(/\/\*[\s\S]*?\*\//g, "").match(/\d+/g)!.map(Number);
    expect(base).toHaveLength(64);
    const wrong: string[] = [];
    for (const code of CODES) {
      const index = options.indexOf(code.hyphy), codes = [...base];
      expect(index, code.hyphy).toBeGreaterThanOrEqual(0);
      if (index) {
        const block = new RegExp(`myModelType\\s*==\\s*${index}\\)[\\s\\S]*?GeneticCodeExclusions`).exec(table);
        expect(block, code.hyphy).not.toBeNull();
        for (const m of block![0].matchAll(/_Genetic_Code\s*\[(\d+)\]\s*=\s*(\d+)/g)) codes[Number(m[1])] = Number(m[2]);
      }
      codes.forEach((n, i) => {
        const codon = "ACGT"[i >> 4] + "ACGT"[(i >> 2) & 3] + "ACGT"[i & 3];
        const ours = translateCodon(codon, code);
        if (letters[n] !== ours) wrong.push(`${code.hyphy} ${codon}: HyPhy ${letters[n]}, NCBI ${ours}`);
      });
    }
    expect(wrong).toEqual([]);
  });
});

describe("import", () => {
  it("reads FASTA and logs each change", () => {
    const { seqs, log } = prepare(parseFasta(">a/b desc\r\natg--gcu\r\n>9x\nATG\n"));
    expect(seqs.map((s) => [s.name, s.original, s.dna])).toEqual([["a_b", "a/b", "ATGGCT"], ["s_9x", "9x", "ATG"]]);
    expect(log).toHaveLength(5);
  });
  it("explains files it can't read", () => {
    for (const t of ["", "#NEXUS\n", "hello", "CLUSTAL W"]) expect(() => parseFasta(t)).toThrow();
    expect(safeName("???")).toBe("sequence");
  });
});

describe("checks", () => {
  it("raises no serious errors on clean data", () => expect(levels(lysozyme())).toEqual([]));
  it("catches every planted error", () => {
    const s = lysozyme();
    for (let i = 0; i < s.length; i++) {
      expect(levels(change(s, i, (d) => d.slice(0, 60) + "TAA" + d.slice(63)))).toEqual(["stop"]);
      expect(levels(change(s, i, (d) => d.slice(0, 60) + d.slice(61)))).toEqual(["frame"]);
      expect(levels(change(s, i, (d) => d.slice(0, 60) + "J" + d.slice(61)))).toEqual(["chars"]);
      expect(levels(change(s, i, () => ""))).toEqual(["empty"]);
    }
    expect(check([...s, { ...s[0], id: "t8", name: "copy" }], 1).some((i) => i.key.startsWith("same"))).toBe(true);
    expect(levels([...s, { ...s[1], id: "t8", name: s[0].name.toLowerCase() }])).toEqual(["name"]);
    expect(levels(s.slice(0, 2))).toEqual(["few"]);
    expect(levels(s.map((x) => ({ ...x, dna: translate(x.dna, getCode(1)) })))).toEqual(["protein"]);
  });
  it("trims only final stops", () => {
    const s = lysozyme().map((x, i) => (i < 3 ? { ...x, dna: x.dna + "TGA" } : x));
    const { seqs, trimmed } = trimFinalStops(s, 1);
    expect(trimmed).toHaveLength(3);
    expect(seqs.map((x) => x.dna)).toEqual(lysozyme().map((x) => x.dna));
    expect(trimFinalStops(s, 2).trimmed).toHaveLength(0);
  });
  it("suggests another genetic code", () => {
    const s = lysozyme().map((x) => ({ ...x, dna: "ATGTGAGCC" + x.dna.replace(/(...)/g, (c) => (/^AG[AG]$/.test(c) ? "CGA" : c)) }));
    expect(check(s, 1).find((i) => i.key.startsWith("code"))?.fixes[0]).toMatchObject({ do: "code" });
  });
});

describe("codon alignment", () => {
  it("returns every original sequence once gaps are removed (500 random cases)", () => {
    let seed = 42;
    const rnd = (n: number) => (seed = (seed * 48271) % 2147483647) % n;
    for (let k = 0; k < 500; k++) {
      const seqs: Seq[] = Array.from({ length: 4 }, (_, i) => ({ id: `t${i + 1}`, name: `n${i}`, original: "", dna: Array.from({ length: 5 + rnd(20) }, () => "ACGT"[rnd(4)] + "ACGT"[rnd(4)] + "C").join("") }));
      const width = 30;
      const aligned = seqs.map((s) => {
        const p = [...translate(s.dna, getCode(1))];
        while (p.length < width) p.splice(rnd(p.length + 1), 0, "-");
        return { header: s.id, seq: p.join("") };
      });
      const rows = backTranslate(seqs, aligned, 1);
      rows.forEach((r, i) => { expect(degap(r)).toBe(seqs[i].dna); expect(r.codons).toHaveLength(width); });
    }
  });
  it("refuses an altered protein", () =>
    expect(() => backTranslate([{ id: "t1", name: "a", original: "", dna: "ATGGCC" }], [{ header: "t1", seq: "MV" }], 1)).toThrow());
  it("masks whole codons, keeps numbering and finds doubtful regions", () => {
    const rows: Row[] = ["AAA", "AAA", "AAA", "AAA"].map((c, i) => ({ id: `t${i}`, name: `n${i}`, codons: [c, i < 2 ? "---" : c, c, c] }));
    expect(doubtful(rows.map((r, i) => ({ ...r, codons: r.codons.map((c) => (i ? "AAA" : c)) })).concat({ ...rows[0], codons: ["AAA", "AAA", "AAA", "AAA"] }), 1)).toEqual([]); // 1 of 5 is below a quarter
    expect(doubtful(rows, 1)).toEqual([{ from: 2, to: 2, reason: "up to 2 of 4 sequences have a gap" }]);
    expect(applyMask(rows, new Set([3]))[0].codons).toEqual(["AAA", "---", "---", "AAA"]);
    expect(codonNumber(rows[0], 3)).toBe(2);
    expect(codonNumber(rows[0], 2)).toBeNull();
  });
});

describe("tree", () => {
  it("reads lengths, support, comments, quotes and PAML marks", () => {
    const t = parseNewick("((A:0.1,'B b':2e-1)95:0.3 #1,C[x]{FG}:1,D #1);");
    expect(tips(t).map((x) => x.label)).toEqual(["A", "B b", "C", "D"]);
    expect(toNewick(t, (l) => l.replace(" ", "_"))).toBe("((A:0.1,B_b:0.2):0.3,C:1,D);");
    expect(toNewick(t, (l) => l.replace(" ", "_"), true)).toBe("((A:0.1,B_b:0.2)95:0.3,C:1,D);");
    expect([hasSupport(t), hasSupport(parseNewick("((A,B)Clade,C,D);")), hasLengths(t), hasLengths(parseNewick("(A:1,(B:1,C:2):0);"))]).toEqual([true, false, false, true]);
    for (const bad of ["A,B", "((A,B);", "(A,,B);", "(A:x,B);", "(A,B)) ,C;"]) expect(() => parseNewick(bad)).toThrow();
  });
  it("prunes and joins branches", () => expect(toNewick(prune(parseNewick("((A:1,B:1):2,C:1,D:1);"), (l) => l !== "B")!)).toBe("(A:3,C:1,D:1);"));
  it("accepts exact names only and explains every renamed tip", () => {
    const rows: Row[] = ["Homo_sapiens", "Pan_troglodytes", "Mus_musculus", "Rattus"].map((name, i) => ({ id: `t${i}`, name, codons: [] }));
    const m = matchNames(["Homo_sapiens", "pan troglodytes", "Mus_musculis", "Gallus"], rows, {}, {});
    expect(m.map((x) => x.state)).toEqual(["exact", "suggested", "suggested", "missing"]);
    expect(m.every((x) => x.why)).toBe(true);
    expect(matchNames(["Gallus"], rows, {}, { Gallus: { use: "t3" } })[0].state).toBe("approved");
    expect(matchNames(["Rattus", "Rattus"], rows, {}, {})[1].state).toBe("repeated");
  });
});

describe("does the result hold up", () => {
  it("compares branching order whatever the root, order, lengths or support", () => {
    const base = "((a,b),((c,d),e),(f,g));";
    for (const same of ["((a,b),(((c,d),e),(f,g)));", "((g,f),(b,a),(e,(d,c)));", "(a,b,(((c:1,d:2)0.9:1,e:0):3,(f:1,g:1):2):1);"]) expect(sameBranching(base, same)).toBe(true);
    for (const other of ["((a,c),((b,d),e),(f,g));", "((a,b),((c,e),d),(f,g));", "(a,b,c,d,e,f,g);"]) expect(sameBranching(base, other)).toBe(false);
    expect(sameBranching("(a,b,c);", "((c,a),b);")).toBe(true);
  });
  it("lists sites from every run and never calls a masked site stable", () => {
    const sites = (p: number[]) => p.map((v, i) => ({ site: i + 1, alpha: 0, betaPlus: 0, share: 0, lrt: 0, p: v }));
    const check = (p: number[], masked: number[] = []) => ({ masked, parsed: { sites: sites(p) } as never });
    const rows = compare(sites([0.01, 0.09, 0.5, 0.02, 1, 0.9]), [5], [check([0.02, 0.11, 0.04, 1, 0.03, 0.8], [4])], 0.1);
    expect(rows.map((r) => [r.site, r.verdict])).toEqual([[1, "holds"], [2, "changes"], [3, "changes"], [4, "untested"], [5, "untested"]]);
    expect(rows[3].p).toEqual([0.02, null]);
    expect(rows[4].p).toEqual([null, 0.03]);
  });
});

describe("branches", () => {
  const ids = (l: string) => l;
  it("joins a two-sided root into one branch and names every other", () => {
    const t = nameBranches(parseNewick("(((a:1,b:1)0.9:2,c:1):1,(d:1,e:1):3);"), ids), n = inner(t);
    expect(n.map((x) => x.label)).toEqual(["n1", "a", "b", "c", "n2", "d", "e"]);
    expect(branchNewick(t, new Set(["n2", "a"]))).toBe("((a{Foreground}:1,b:1)n1:2,c:1,(d:1,e:1)n2{Foreground}:4);");
    expect(sameBranching("(((a,b),c),(d,e));", branchNewick(t))).toBe(true);
    expect(branchNewick(nameBranches(parseNewick("(a:1,((b,c),(d,e)):2);"), ids))).toBe("(a:3,(b,c)n1,(d,e)n2);");
    expect(n.map((x) => branchName(x, ids)).filter((x) => /^Branch/.test(x))).toEqual(["Branch to a and b", "Branch to d and e"]);
  });
  it("reads a real aBSREL file and refuses others", () => {
    const r = parseAbsrel(readFileSync("tests/fixtures/lysozyme-absrel.json", "utf8"));
    expect(r.branches.filter((b) => b.tested).map((b) => b.name)).toEqual(["Node5"]);
    expect(r.branches.find((b) => b.name === "Node5")!.corrected).toBeCloseTo(0.1883, 4);
    expect(() => parseAbsrel(readFileSync("public/example/meme.json", "utf8"))).toThrow(/different test/);
    expect(() => parseMeme(readFileSync("tests/fixtures/lysozyme-absrel.json", "utf8"))).toThrow();
  });
  it("matches the saved beta-globin run to the example's names", () => {
    const r = parseAbsrel(readFileSync("public/example/globin-absrel.json", "utf8")), fasta = [...readFileSync("public/example/globin.fasta", "utf8").matchAll(/^>(\S+)/gm)].map((m) => m[1]), nodes = inner(parseNewick(r.tree + ";"));
    expect(Object.values(r.names)).toEqual(fasta);
    expect(r.branches.filter((b) => b.corrected! <= 0.05).map((b) => branchName(nodes.find((n) => n.label === b.name)!, (t) => r.names[t])).sort()).toEqual(["Branch to hamster, rat and mouse", "Branch to human and tarsier", "sheep"]);
  });
  it("draws HyPhy's lengths only when the tree has none, and numbers hits by strength", () => {
    const run = (json: string, newick?: string) => { const parsed = parseAbsrel(json); return { newick: newick ?? parsed.tree + ";", names: parsed.names, all: true, json, parsed, settings: {} as never }; };
    const globin = run(readFileSync("public/example/globin-absrel.json", "utf8")), drawn = drawnTree(globin);
    expect(drawn.estimated).toBe(true); expect(inner(drawn.root).find((n) => n.label === "Node15")!.length).toBeCloseTo(0.0157, 4);
    expect([...markers(globin)]).toEqual([["Node15", 1], ["Node18", 2], ["t7", 3]]);
    const own = run(globin.json, "((t9:1,t8:1)Node2:2,t12:3,t13:4);"); expect(drawnTree(own).estimated).toBe(false); expect(inner(drawnTree(own).root)[0].length).toBe(2);
    globin.parsed.branches.forEach((b) => delete b.length); expect(drawnTree(globin).estimated).toBe(false); // saved by v0.3
  });
  it("finds the same branch in another tree by the species on each side", () => {
    const from = nameBranches(parseNewick("((a,b),(c,d),e);"), (l) => l), to = nameBranches(parseNewick("(((e,b),a),c,d);"), (l) => l);
    expect(sameBranches(from, ["n2", "c"], to)).toEqual(expect.arrayContaining(["c"])); // c+d exists in both
    expect(sameBranches(from, ["n1", "n2", "c"], to)).toHaveLength(2); // a+b does not
  });
  it("compares branch runs without hiding a branch that one tree lacks", () => {
    const branch = (name: string, corrected: number): Branch => ({ name, tested: true, p: corrected, corrected, lrt: 1, omega: 2, share: 0.1, classes: 2 }), parsed = (branches: Branch[]) => ({ branches }) as AbsrelResult;
    const run = { newick: "((a,b)n1,(c,d)n2,e);", names: { a: "Ape" }, parsed: parsed([branch("n1", 0.01), branch("n2", 0.02), branch("e", 0.03), branch("a", 0.9)]), checks: [{ newick: "((c,d)n1,(a,e)n2,b);", parsed: parsed([branch("n1", 0.2), branch("n2", 0.04), branch("e", 0.05), branch("a", 1)]) }] } as unknown as BranchRun;
    expect(Object.fromEntries(branchHold(run).map((r) => [r.title, [r.p, r.verdict]]))).toEqual({ "Branch to Ape and b": [[0.01, null], "untested"], "Branch to c and d": [[0.02, 0.2], "changes"], e: [[0.03, 0.05], "holds"], "Branch to Ape and e": [[null, 0.04], "untested"] });
    expect(branchHoldSummary(run)).toBe("1 of 4 branches stays at or below p = 0.05 in both runs. 1 depends on a choice you changed. 2 don't exist in every tree, so they couldn't be compared everywhere.");
  });
  it("follows both rounds and counts repeated lines once", () => {
    const f = branchProgress(2), row = "|   t1   |   0.04   |    2     |";
    expect(f(row)).toBeNull();
    expect(f("### Determining the optimal number of rate classes")).toMatchObject({ done: 0, total: 2 });
    expect(f("|   Branch   |  Length  |  Rates |")).toBeNull();
    expect(f(row)).toMatchObject({ done: 1 }); expect(f(row)).toBeNull();
    expect(f("### Testing selected branches for selection")).toMatchObject({ phase: "Testing the branches", done: 0 });
    expect(f("|   t1   |     1    |   0.46 (100.00%)   |")).toMatchObject({ done: 1 });
  });
});

describe("p-values on screen", () => {
  it("never shows a value over a threshold as equal to it", () => expect([0.1004, 0.10001, 0.1, 0.0996, 0.05002, 0.0231, 0.0045, 0.00001].map(formatP)).toEqual(["0.1004", "0.10001", "0.100", "0.100", "0.05002", "0.023", "0.0045", "<0.0001"]));
});

describe("MEME results", () => {
  it("reads progress and refuses other files", () => {
    expect(readProgress("Working on site pattern 74/81 in partition 1")).toEqual({ done: 74, total: 81 });
    expect(readProgress("hello")).toBeNull();
    for (const t of ["{", "{}", '{"MLE":{"headers":[["p-value",""]],"content":{"0":[]}},"analysis":{"info":"FEL"}}']) expect(() => parseMeme(t)).toThrow();
  });
});

describe("recombination check", () => {
  const lysozyme = readFileSync("tests/fixtures/lysozyme-gard.json", "utf8");
  const gard = (over: object) => parseGard(JSON.stringify({ ...JSON.parse(lysozyme), ...over }));
  it("doesn't call it recombination when one tree fits both sections", () => {
    const g = parseGard(lysozyme);
    expect(g.sections.map((s) => [s.from, s.to])).toEqual([[1, 61], [62, 130]]); // base 184 is the first base of codon 62
    expect(verdict(g)).toBe("same"); expect(recombinationText({ recombination: { json: "", parsed: g, seconds: 1, date: "" } }).level).toBe("ok");
  });
  it("needs clearly different trees before it warns", () => {
    expect(verdict(gard({ baselineScore: 1999, singleTreeAICc: 1876.3 + 9 }))).toBe("same"); expect(verdict(gard({ baselineScore: 1999, singleTreeAICc: 1876.3 + 20 }))).toBe("trees");
    expect(verdict(gard({ breakpointData: { 0: { bps: [[1, 390]], tree: "(a,b,c)" } } }))).toBe("none");
    expect(recombinationText({ recombination: null }).title).toMatch(/not checked/); expect(() => parseGard("{}")).toThrow();
  });
  it("must beat the model without sections too", () => {
    const g = parseGard(readFileSync("public/example/globin-gard.json", "utf8")); // one tree with sections is 31 worse, but one tree without them only 9.0
    expect(g.treeGain).toBeCloseTo(8.98, 1); expect(verdict(g)).toBe("same"); expect(testable(g)).toBe(true);
    expect(testable({ ...g, sections: [{ from: 1, to: 5, newick: "" }, { from: 6, to: 144, newick: "" }] })).toBe(false);
  });
  it("follows the search", () => {
    expect(gardProgress("[GARD] Breakpoint          6 of 40. Best cAIC =    1890.2862")).toEqual({ phase: "Trying one breakpoint, place", done: 6, total: 40 });
    expect(gardProgress("[GARD]   2 breakpoints [ generation     89, total models       32,   88% converged,  0.45/sec].")).toEqual({ phase: "Trying 2 breakpoints, percent", done: 88, total: 100 });
  });
  it("puts the sites of each section back in place", () => {
    const meme = JSON.parse(readFileSync("public/example/meme.json", "utf8")), r = parseSections(JSON.stringify({ sections: [{ from: 1, to: 130, meme }, { from: 131, to: 260, meme }] }));
    expect(r.sites).toHaveLength(260); expect(r.sites[130].site).toBe(131); expect(r.sites[130].p).toBe(r.sites[0].p); expect(r.codons).toBe(260);
  });
});

describe("GenBank files", () => {
  const read = (n: string) => readFileSync(`tests/fixtures/${n}.gb`, "utf8");
  const record = (cds: string, seq: string, more = "") => `LOCUS       TEST1 ${seq.length} bp DNA linear\nVERSION     TEST1.1\n  ORGANISM  Testus testus\nFEATURES             Location/Qualifiers\n     source          1..${seq.length}\n     CDS             ${cds}\n                     /gene="ABC"\n${more}ORIGIN\n        1 ${seq.toLowerCase()}\n//\n`;
  const one = (cds: string, seq: string, more = "") => parseGenBank(record(cds, seq, more))[0].codings[0];
  it("reads every kind of position", () => {
    expect(parseLocation("complement(join(1..3,7..9))")!.pieces).toEqual([{ from: 7, to: 9, back: true }, { from: 1, to: 3, back: true }]);
    expect(parseLocation("join(complement(7..9),complement(1..3))")!.pieces).toEqual(parseLocation("complement(join(1..3,7..9))")!.pieces);
    expect(parseLocation("complement(<1..9)")).toMatchObject({ openStart: false, openEnd: true });
    for (const odd of ["J00194.1:1..9", "order(1..3,7..9)", "1^2", "(1.3)..9", "9..1", "0..9", ""]) expect(parseLocation(odd)).toBeNull();
    expect(reverseComplement("ACGTRN")).toBe("NYACGT");
  });
  it("joins pieces and reads the opposite strand", () => {
    expect(one("join(3..5,9..14)", "ccATGgggGCCTGAcc").dna).toBe("ATGGCCTGA");
    expect(one("complement(3..11)", "gg" + reverseComplement("ATGGCCTGA") + "gg").dna).toBe("ATGGCCTGA");
    expect(one("join(3..5,\n                     9..14)", "ccATGgggGCCTGAcc").dna).toBe("ATGGCCTGA");
  });
  it("removes loose bases only where the record says so", () => {
    expect(one("<1..8", "CCGCCTGA", "                     /codon_start=3\n")).toMatchObject({ dna: "GCCTGA" });
    expect(one("1..>8", "ATGGCCTG")).toMatchObject({ dna: "ATGGCC" });
    expect(one("1..8", "ATGGCCTG")).toMatchObject({ dna: "ATGGCCTG", notes: [] }); // left for the Check step
  });
  it("compares with the record's own protein", () => {
    expect(compareProtein("TTGGCCTGA", 1, "MA")).toBe("same");
    expect(compareProtein("ATGGCCGCC", 1, "MAV")).toBe(1);
    expect(compareProtein("ATGGCC", 1, "")).toBe("none");
  });
  it("says why a record can't be used", () => {
    expect(parseGenBank("LOCUS       NC_1  900 bp DNA\nFEATURES\n     CDS             1..9\nCONTIG      join(X1:1..900)\n//\n")[0].problem).toMatch(/GenBank \(full\)/);
    expect(parseGenBank("LOCUS       NP_1  90 aa linear\nORIGIN\n        1 mkv\n//\n")[0].problem).toMatch(/protein record/);
    expect(parseGenBank(record("1..9", "ATGGCCTGA", "                     /pseudo\n"))[0].problem).toMatch(/pseudogene/);
    expect(one("1..9", "ATGGCCTGA", "                     /transl_table=27\n").problem).toMatch(/genetic code 27/);
    expect(one("1..9", "ATGGCCTGA", "                     /transl_table=11\n")).toMatchObject({ problem: null, codeId: 1 });
  });
  it("cuts the coding part out of real mRNAs and names the sequences by species", () => {
    const r = parseGenBank(read("lysozyme-mrna")), p = pick(r, suggest(r, null)), { doc, log } = fromGenBank(p, "LYZ");
    expect(r.flatMap((x) => x.codings.map((c) => c.protein))).toEqual(Array(7).fill("same"));
    expect(doc.seqs.map((s) => s.name)).toEqual(["Homo_sapiens", "Pan_troglodytes", "Macaca_mulatta", "Mus_musculus", "Rattus_norvegicus", "Bos_taurus", "Canis_lupus_familiaris"]);
    expect(doc.seqs[0]).toMatchObject({ source: { accession: "NM_000239.3", gene: "LYZ", where: "bases 29 to 475", of: 1490 } });
    expect(levels(trimFinalStops(doc.seqs, 1).seqs)).toEqual([]); expect(log.join(" ")).toMatch(/NM_000239\.3, bases 29 to 475/);
  });
  it("finds one gene in whole mitochondrial genomes, with the right genetic code", () => {
    const r = ["human", "chimp", "mouse"].flatMap((n) => parseGenBank(read(`mitochondrion-${n}`)));
    expect(r.map((x) => x.codings.length)).toEqual([13, 13, 13]); expect(r.flatMap((x) => x.codings).every((c) => c.protein === "same" && c.dna.length % 3 === 0)).toBe(true);
    expect(suggest(r, null)).toEqual([null, null, null]); expect(geneList(r)[0].records).toBe(3);
    for (const g of ["ND6", "nd1", "CYTB"]) { const p = pick(r, suggest(r, g)); expect(p.codes).toEqual([2]); expect(levels(trimFinalStops(fromGenBank(p, g).doc.seqs, 2).seqs, 2)).toEqual([]); }
  });
  it("adds the accession when a species repeats, and leaves versions of a gene to the user", () => {
    const two = record("1..9", "ATGGCCTGA", "     CDS             1..6\n                     /gene=\"ABC\"\n"), r = parseGenBank(two + two.replaceAll("TEST1", "TEST2"));
    expect(suggest(r, "ABC")).toEqual([null, null]); expect(r.map((x) => longest(x, "abc"))).toEqual([0, 0]);
    expect(pick(r, [0, 0]).records.map((x) => x.header)).toEqual(["Testus_testus_TEST1_1", "Testus_testus_TEST2_1"]);
    expect(pick(r, [0, "out"]).records.map((x) => x.header)).toEqual(["Testus_testus"]);
  });
  it("tells files apart by content and refuses a mixture", () => {
    const f = { name: "a.txt", text: ">a\nATG" }, g = { name: "b.txt", text: record("1..9", "ATGGCCTGA") };
    expect(readSequences([f, f])).toMatchObject({ fasta: [{ header: "a" }, { header: "a" }] }); expect(readSequences([g])).toHaveProperty("genbank");
    expect(() => readSequences([f, g])).toThrow(/mix GenBank \(b\.txt\)/); expect(() => readSequences([f, { name: "c.txt", text: "hello" }])).toThrow(/^c\.txt: /);
  });
  it("puts accession numbers in the methods text", () => {
    const r = parseGenBank(read("lysozyme-mrna")), { doc } = fromGenBank(pick(r, suggest(r, null)), "LYZ"), meme = readFileSync("public/example/meme.json", "utf8");
    const d = { ...doc, rows: doc.seqs.map((s) => ({ id: s.id, name: s.name, codons: [] })), result: { json: meme, parsed: parseMeme(meme), settings: { sequences: 7, codons: 148, masked: 0, tree: "", code: "", seconds: 1, date: "", origin: "run" as const } } };
    expect(methods(d)!.text).toMatch(/from 7 species \(GenBank accession numbers NM_000239\.3, .*NM_001300876\.1\)/); expect(methods(d)!.text).toMatch(/the records call it LYZ, Lyz2, Lyc2/);
  });
});

describe("whole-gene test", () => {
  const lys = readFileSync("public/example/busted.json", "utf8"), settings = { sequences: 7, codons: 130, masked: 0, tree: "", code: "", seconds: 1, date: "", origin: "run" as const };
  const fake = (p: number, info: string | null = null) => JSON.stringify({ analysis: { info, citation: info ? "" : "*Gene-wide identification of episodic selection*, Mol Biol Evol.", version: "4.5" }, input: { "number of sequences": 5, "number of sites": 90 }, runtime: "2.5.57", "test results": { LRT: 6, "p-value": p }, fits: { "Unconstrained model": { "Rate Distributions": { Test: { 0: { omega: 7, proportion: 0.02 }, 1: { omega: 0, proportion: 0.9 }, 2: { omega: 1, proportion: 0.08 } } } } } });
  const check = (p: number): NonNullable<GeneRun["checks"]>[number] => ({ kind: "tree", label: "Species tree", masked: [], newick: "", json: "", parsed: parseBusted(fake(p)), seconds: 1 });
  it("reads real results, with or without the test's own description", () => {
    expect(parseBusted(lys)).toMatchObject({ p: 0.5, sequences: 7, codons: 130, method: "BUSTED 4.5", hyphy: "2.5.57" });
    expect(parseBusted(fake(0.01)).classes.map((c) => c.omega)).toEqual([0, 1, 7]); expect(parseBusted(fake(0.01, "BUSTED (branch-site...")).p).toBe(0.01);
    for (const other of ["meme.json", "globin-absrel.json", "globin-gard.json"]) expect(isBusted(readFileSync(`public/example/${other}`, "utf8"))).toBe(false);
    expect(() => parseBusted("{}")).toThrow(/different test/); expect(() => parseBusted("{")).toThrow(/complete/);
  });
  it("uses p = 0.05 as the cut-off and says when runs disagree", () => {
    expect(geneFindings(parseBusted(fake(0.05)))).toMatch(/shows evidence/); expect(geneFindings(parseBusted(fake(0.0501)))).toMatch(/No clear/);
    const run: GeneRun = { json: "", parsed: parseBusted(fake(0.01)), settings };
    expect(geneHold(run)).toBeNull(); expect(geneHold({ ...run, checks: [check(0.02)] })).toMatchObject({ holds: true, text: expect.stringMatching(/both runs/) });
    expect(geneHold({ ...run, checks: [check(0.02), check(0.3)] })).toMatchObject({ holds: false, text: expect.stringMatching(/2 of 3 runs/) });
    expect(geneCsv({ ...run, checks: [check(0.3)] }).trim().split("\n")).toHaveLength(3);
  });
  it("follows HyPhy's five steps", () => {
    expect(geneProgress("### Performing the constrained (dN/dS > 1 not allowed) model fit")).toEqual({ phase: "Fitting a model without selection, step", done: 5, total: 5 });
    expect(geneProgress("### Performing the full (dN/dS > 1 allowed) branch-site model fit")!.done).toBe(4); expect(geneProgress("* Log(L) = -1")).toBeNull();
  });
  it("is part of the methods text", () => {
    const r = parseGenBank(readFileSync("tests/fixtures/lysozyme-mrna.gb", "utf8")), { doc } = fromGenBank(pick(r, suggest(r, null)), "LYZ");
    const m = methods({ ...doc, rows: doc.seqs.map((x) => ({ id: x.id, name: x.name, codons: [] })), gene: { json: lys, parsed: parseBusted(lys), settings } })!;
    expect(m.text).toMatch(/BUSTED 4\.5 on all branches in HyPhy 2\.5\.57.*\(p = 0\.5000\)/); expect(m.text).not.toMatch(/MEME/); expect(m.refs.join()).toMatch(/Gene-wide.*Synonymous site-to-site/);
  });
});
