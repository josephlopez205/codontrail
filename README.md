# CodonTrail

A browser app that guides biologists who don't code from raw coding sequences to selection tests run by HyPhy: BUSTED for the whole gene, MEME for sites and aBSREL for branches, with GARD as a recombination check. All analysis happens in the visitor's browser. The server only hands out files.

CodonTrail is free to use. The source code is not open source, and all rights are reserved.

## Run it

Needs Node.js 24 or newer.

```
npm install
npm run dev      # development, at http://localhost:5173
npm test         # unit tests
npm run build    # type check, build and compress into dist/
npm start        # serve dist/ (set PORT if port 80 is taken)
```

After a build, `node tests/e2e/run.mjs <journey>` drives the app in Chrome. Journeys: `messy`, `example`, `saved`, `pages`, `large`, `holdup`, `branches`, `recombination`, `genbank`, `gene`. They use separate ports, so they can run at the same time, but more than two at once can time out on a small computer.

## Deploy to Vercel

Import the repository in Vercel, or run `vercel deploy`. `Dockerfile.vercel` builds the image, and Vercel chooses that file over the Vite setup it would otherwise detect. No environment variables are needed.

Vercel limits unstreamed responses to 4.5 MB. `hyphy.data` is slightly larger, so the server sends a compressed copy, or streams the original to clients that don't accept compression.

## Where things are

| Path | What |
|---|---|
| `src/core/` | Logic without interface: import, checks, codon mapping, trees, result reading, saved state |
| `src/steps/` | The seven steps |
| `src/pages/` | Home, guide, about, printable report |
| `src/ui/` | Alignment view, site plot, tree view, notices |
| `public/tools/` | HyPhy, Kalign and FastTree as WebAssembly, with their licenses |
| `tests/fixtures/*.gb` | Real NCBI records with references and comments removed: seven lysozyme mRNAs and three mitochondrial genomes |
| `public/example/` | Lysozyme and beta-globin examples with saved MEME results. `globin-species-tree.json` is a second run that uses the accepted species tree. `globin-absrel.json` is a saved test of every branch, `globin-absrel-species-tree.json` the same on the species tree, `globin-gard.json` the recombination check, and the `busted` files the whole-gene test |
| `design-system/` | Approved design rules and tokens (`src/styles/tokens.css` holds the same values) |

## Bundled programs

| Program | Version | License | Source of the build |
|---|---|---|---|
| HyPhy | 2.5.57 | MIT-style | biowasm CDN |
| Kalign | 4.0.0 | Apache 2.0 | biowasm CDN |
| FastTree | 2.2.0 | GPL 2 or later | biowasm CDN |

These files must stay byte for byte the same. `hyphy.data` is read by position, and Git's line-ending conversion breaks it: the test then stops with "Expression appears to be incomplete". `.gitattributes` turns the conversion off, and every build compares the files with `scripts/tools.sha256.json`. After updating a program, update its hash there.

FastTree is GPL. It runs as a separate program, and its license and source code are served beside it. Keep both there when updating it.

## GenBank import

`src/core/genbank.ts` cuts each CDS out at its annotated position: spliced genes, the opposite strand, `codon_start` and `transl_table` included. It removes loose bases only when the record marks an unfinished stop codon or a partial end, and refuses positions it can't cut exactly (`order()`, other records). Each result is compared with the protein in the record.

On 13 NCBI records (mRNAs, the beta-globin region and three mitochondrial genomes), all 54 sequences agree with NCBI's own CDS download. In 13 of them, NCBI keeps the one or two bases of an unfinished stop codon that CodonTrail removes and logs.

## How results were checked

MEME in the browser (HyPhy 2.5.57) was compared with native HyPhy 2.5.59 on Linux.

| Data | Sites at p ≤ 0.1, browser | Sites at p ≤ 0.1, native |
|---|---|---|
| Primate lysozyme, 7 sequences, 130 codons | None | None |
| Beta-globin, 17 sequences, 144 codons | 14 | The same 14 |

The beta-globin sites also agree at p ≤ 0.05 and p ≤ 0.01. Individual p-values far from the threshold differ by up to 0.074.

The beta-globin example also includes a second run on the accepted species tree, which groups bushbaby with the primates. Of 15 sites that reach p ≤ 0.1 in either run, 13 do so in both. Site 74 appears only with the species tree (0.337 to 0.054). Site 116 crosses the threshold (0.092 to 0.1004). FastTree gives the same branching order as the example's tree, so it was not run.

aBSREL was compared the same way. HyPhy 2.5.57 carries aBSREL 2.3, and native 2.5.59 carries aBSREL 2.5.

| Data | Branches at corrected p ≤ 0.05, browser | Native |
|---|---|---|
| Primate lysozyme, all 11 branches | None | None |
| Primate lysozyme, leaf-monkey ancestor only | None (p = 0.188) | None (p = 0.188) |
| Beta-globin, all 31 branches | 3 | The same 3 |

No branch's p-value differs by more than 0.0024. Testing all beta-globin branches took 17 minutes in Chrome on a busy four-core laptop.

On the accepted species tree, two of those three beta-globin branches stay (hamster, rat and mouse: 0.0077 to 0.046; sheep: 0.044 to 0.035). The human and tarsier branch does not (0.0053 to 0.059). That second run was not compared with native HyPhy.

### Whole-gene test

BUSTED 4.5 runs on all branches with synonymous rate variation (`--srv Yes`), HyPhy's default. HyPhy leaves the `info` field of its BUSTED file empty in this version, so `isBusted` recognizes the file by its citation.

| Data | p in the browser | Time in Chrome |
|---|---|---|
| Primate lysozyme | 0.5 (no group with dN/dS above 1) | 161 s |
| Beta-globin | 0.00001 | 50 min |
| Beta-globin on the accepted species tree | 0.0001 | 47 min |
| `tests/fixtures/recombinant.fasta`, run twice | 0.49884 and 0.49892 | 2 min |

Time is hard to predict. A 50-codon test took 40 s on the right tree and 9 minutes on a wrong one, so the app gives a range and says it can take longer.

BUSTED starts from random points, so repeated runs can differ slightly. These results were **not** compared with native HyPhy.

### Recombination check

GARD 0.2 runs in nucleotide mode with its "Faster" search. On lysozyme and on a joined test sequence, "Faster" and "Normal" gave the same breakpoints and scores. The best single breakpoint is the same in native HyPhy 2.5.59 (lysozyme base 184, beta-globin base 197). The native search for further breakpoints on beta-globin was stopped early, so that part was not compared.

| Data | GARD's best split | Lead over the best single-tree model | CodonTrail says |
|---|---|---|---|
| Primate lysozyme | After codon 61 | 1.4 | No clear sign |
| Beta-globin | After codon 66 | 9.0 | No clear sign |
| `tests/fixtures/recombinant.fasta`, joined after codon 72 | After codon 71 | 131.9 | Different histories |

Trees are called different when the corrected AIC improves by at least 9.2 (an evidence ratio of 100) over **both** simpler models: no breakpoint, and breakpoints with one shared tree. Beta-globin is just under that line.

Do not switch GARD to codon mode without checking: it reported a strong breakpoint in lysozyme that nucleotide mode does not support. MEME with one tree per section (a partitioned NEXUS file) crashes in the browser build, so `runSections` runs MEME on each section separately.
