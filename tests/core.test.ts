import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { applyMask, backTranslate, codonNumber, degap, doubtful, type Row } from "../src/core/align";
import { branchName, branchNewick, branchProgress, inner, nameBranches, parseAbsrel } from "../src/core/branches";
import { check, trimFinalStops } from "../src/core/checks";
import { CODES, getCode, translate, translateCodon } from "../src/core/codes";
import { parseFasta, prepare, safeName, type Seq } from "../src/core/fasta";
import { formatP } from "../src/ui/SitePlot";
import { compare, sameBranching } from "../src/core/holdup";
import { parseMeme, readProgress } from "../src/core/meme";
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
