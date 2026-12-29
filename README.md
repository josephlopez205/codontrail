# CodonTrail

A browser app that guides biologists who don't code from raw coding sequences to selection tests run by HyPhy: MEME for sites and aBSREL for branches. All analysis happens in the visitor's browser. The server only hands out files.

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

After a build, `node tests/e2e/run.mjs <journey>` drives the app in Chrome. Journeys: `messy`, `example`, `saved`, `pages`, `large`, `holdup`, `branches`. They use separate ports, so they can run at the same time.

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
| `public/example/` | Lysozyme and beta-globin examples with saved MEME results. `globin-species-tree.json` is a second run that uses the accepted species tree. `globin-absrel.json` is a saved test of every branch |
| `design-system/` | Approved design rules and tokens (`src/styles/tokens.css` holds the same values) |

## Bundled programs

| Program | Version | License | Source of the build |
|---|---|---|---|
| HyPhy | 2.5.57 | MIT-style | biowasm CDN |
| Kalign | 4.0.0 | Apache 2.0 | biowasm CDN |
| FastTree | 2.2.0 | GPL 2 or later | biowasm CDN |

These files must stay byte for byte the same. `hyphy.data` is read by position, and Git's line-ending conversion breaks it: the test then stops with "Expression appears to be incomplete". `.gitattributes` turns the conversion off, and every build compares the files with `scripts/tools.sha256.json`. After updating a program, update its hash there.

FastTree is GPL. It runs as a separate program, and its license and source code are served beside it. Keep both there when updating it.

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
