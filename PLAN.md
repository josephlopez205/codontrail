# CodonTrail: project plan

**A guided path from raw coding sequences to a selection test you can trust.**

Status: draft, 29 December 2026. Nothing has been built yet.

## 1. Summary

CodonTrail is a free-to-use browser app for biologists who don't code. It takes unaligned coding sequences for one gene, checks them, builds a codon alignment, matches it to a tree, runs a HyPhy selection test and explains the result.

It does not invent a new statistical method. It makes the preparation steps visible and hard to get wrong, then hands the statistics to HyPhy.

| Decision | Choice |
|---|---|
| Main user | Biologists who don't code |
| Core work | Selection analysis (dN/dS) on one gene across species |
| Platform | Browser first, desktop later |
| First build | One weekend (v0.1) |
| Test engine | HyPhy compiled to WebAssembly |
| Data handling | Everything stays on the user's computer |

## 2. Problem and evidence

Selection tests need a clean, in-frame codon alignment. Getting one is where people get stuck, and mistakes there can look like real biology.

- An issue in the Datamonkey 3 tracker attributes 90% of validation failures to alignments that aren't in codons. [1]
- A later Datamonkey 3 update explains that failure and names other aligners, but deliberately offers no repair. [2]
- Another issue says the most common tree problem is names that almost match the alignment. [3]
- In a study of 12 *Drosophila* genomes, most sites inferred as positively selected were actually misaligned. [4]

> **Check before quoting:** items 1-3 come from search excerpts, because the GitHub pages could not be opened. Read them in full first.

## 3. Position among existing tools

| Tool | What it does | How CodonTrail differs |
|---|---|---|
| Datamonkey 3 | Runs HyPhy tests in the browser, with a branch selector and result plots | Starts earlier, from unaligned sequences, and guides repair |
| EasyCodeML, EasyPAML | Graphical interfaces for PAML's codeml | No install; focuses on preparation |
| BABAPPA | Pipeline with a graphical interface, run through Linux on Windows | No install; one gene, step by step |
| PAL2NAL, TranslatorX, MACSE | Build codon alignments | Connects alignment to checks, tree, test and results |

Datamonkey 3 is the closest competitor and could add these features. Contact its developers early: CodonTrail could become a companion tool or a contribution to theirs.

These comparisons come from papers and project pages. **Try each tool hands-on before announcing CodonTrail.**

## 4. Workflow

| Step | User does | App does | Release |
|---|---|---|---|
| 1. Import | Drops in a FASTA file and, optionally, a Newick tree | Lists sequences and asks for the genetic code | v0.1 |
| 2. Check | Reviews flagged sequences | Finds stop codons, broken frames, duplicates and invalid characters | v0.1 |
| 3. Align | Clicks once | Translates, aligns proteins, then maps back to the original codons | v0.1 |
| 4. Review | Keeps or masks doubtful columns | Highlights gappy or poorly aligned regions | v0.1 |
| 5. Tree | Uploads a tree or accepts a simple one | Matches names and explains each mismatch | v0.1 |
| 6. Recombination | Reviews the result | Runs GARD | v1 |
| 7. Question and test | Picks a question | Selects and runs the matching test | v0.1: sites; v1: branches |
| 8. Results | Explores and exports | Links the plot, alignment, tree and summary | v0.1, expanded in v1 |

### Matching the question to the test

| Question | Test | Main view | Release |
|---|---|---|---|
| Which sites show episodic selection? | MEME | Plot along the gene | v0.1 |
| Which branches show episodic selection? | aBSREL | Colored tree | v1 |

One test cannot supply both views. For aBSREL, users should choose branches from their biological question **before** seeing results.

## 5. Scope

### v0.1: one weekend

**Included**
- FASTA import with an optional Newick tree
- Checks for frame, stop codons, duplicates and invalid characters
- Protein-guided codon alignment
- Column review and masking
- Name matching between tree and alignment
- MEME on all branches
- Site plot linked to the alignment
- Plain-language summary
- Export of alignment, tree, results and change log
- Built-in example with saved results

**Not included**
- Branch labeling, aBSREL, the colored tree and GARD
- Automatic frameshift repair
- Many genes at once, accounts or cloud storage

Every v0.1 result must show: **"Recombination was not checked."**

### v1
- Click-to-label branches
- aBSREL and a tree colored by result
- GARD screening
- Improvements from user testing

### Later
- Desktop app for larger datasets
- Many genes at once, with multiple-testing correction
- Gene family and species tree modules, toward the wider "Geneious for evolutionary genomics" goal

## 6. Rules for handling data

1. **Never change data silently.** Log every edit and allow undo.
2. **Remove a final stop codon** automatically, and record it.
3. **Flag an internal stop codon.** The user can exclude the sequence or go back to the source. Never delete it quietly.
4. **Flag a length not divisible by 3.** Don't guess the fix; point to a frameshift-aware aligner such as MACSE.
5. **Mask whole codons only**, never single bases.
6. **Keep original site numbers**, so a result can be traced to the input.
7. **Ask when names are ambiguous.** Accept exact matches automatically and require approval for the rest.
8. **Block the test** while serious errors remain.

## 7. Wording of results

- Say "evidence consistent with episodic selection", never "proven".
- Show the test, threshold, software version, and number of sequences and codons.
- Explain that no significant result does not mean no selection.
- State that MEME tests many sites, so some may appear significant by chance.
- Warn when samples may come from one species, where dN/dS tests can be less effective. [5]
- Prompt users to inspect the alignment around every reported site.

## 8. Technical approach

| Part | Proposed choice | Confirm first |
|---|---|---|
| Interface | TypeScript with a light framework such as Svelte | Your comfort with it |
| Selection test | HyPhy through biowasm and Aioli | MEME runs on the example file |
| Protein alignment | Kalign or MAFFT through biowasm | Available version and license |
| Codon mapping | Small custom module | Unit tests against PAL2NAL output |
| Tree display | phylotree.js | Fits the name-matching view |
| Simple tree | Neighbor joining | Same tree as a trusted tool |
| Hosting | Static site, such as GitHub Pages | Works with the WebAssembly files |

Run heavy work in a Web Worker so the page stays responsive.

**Expected speed:** in Datamonkey 3's 100-alignment benchmark, MEME averaged 1,261 seconds (about 21 minutes) in the browser and 730 seconds natively. [6] Show a warning before large runs, and let users cancel.

## 9. Weekend schedule

### Before the weekend
- [x] Confirm that HyPhy MEME runs in a bare test page. **This is the biggest technical risk.**
- [ ] Choose a small public gene set with a known, published result
- [ ] Run it in command-line HyPhy and save the output as the reference
- [x] Create the repository and choose a license (free to use, all rights reserved, not open source)

### Saturday: clean input
- [ ] Import and checks
- [ ] Translation, protein alignment and codon mapping
- [ ] Column review
- [ ] Tree import and name matching
- [ ] Export of a clean alignment and tree

**Checkpoint:** the exported files are accepted by Datamonkey 3.

### Sunday: test and results
- [ ] Run MEME in the browser
- [ ] Site plot linked to the alignment
- [ ] Summary, warnings and change log
- [ ] Built-in example
- [ ] Validation tests and publishing

**If time runs out:** skip running MEME. Release Saturday's work as a preparation tool that hands off to Datamonkey 3.

## 10. Validation

| Test | Pass condition |
|---|---|
| Codon mapping | Removing gaps returns every original sequence, apart from logged edits |
| MEME | Same significant sites as command-line HyPhy, with the same version, input and settings |
| Error detection | Catches every deliberately added stop codon, frame error, duplicate and renamed tip |
| Clean data | Raises no serious errors on a clean dataset |
| Privacy | Network log shows that no sequence data leaves the browser |
| Usability | Three biologists who don't code finish the example without help |

## 11. Risks

| Risk | Response |
|---|---|
| Datamonkey 3 adds the same features | Contact the team early and offer to collaborate |
| MEME won't run in time | Use the preparation-only fallback |
| Users trust a poor alignment | Require the review step and link every site to its codons |
| Browser runs are slow or run out of memory | Set size warnings and provide files for command-line HyPhy |
| The weekend scope is too large | Protect Saturday's features and cut Sunday's first |
| Little demand | Show a mockup to potential users before building v1 |

## 12. Launch

1. Test with three to five biologists.
2. Fix whatever stopped them.
3. Publish the code, a live example and a short tutorial.
4. Ask for feedback on Biostars and in HyPhy and PAML user communities, following each one's posting rules.
5. Decide on v1 from what people actually struggled with.

**Early signs of success:** outside users finish an analysis with their own data, return for a second gene, and report issues.

## 13. Open questions

- Should CodonTrail stay separate or become part of Datamonkey 3?
- Who will maintain it after the first release?
- Which example gene has a well-supported published result?
- Is the name free? Quick web searches found no bioinformatics tool called CodonTrail, but GitHub, domains and trademarks still need checking.

## Sources

1. Datamonkey 3 issue 140: https://github.com/veg/datamonkey3/issues/140
2. Datamonkey 3 pull request 225: https://github.com/veg/datamonkey3/pull/225
3. Datamonkey 3 issue 210: https://github.com/veg/datamonkey3/issues/210
4. Markova-Raina and Petrov, 2011, *Genome Research*: https://genome.cshlp.org/content/21/6/863
5. Beginner's Guide on the Use of PAML to Detect Positive Selection, 2023: https://academic.oup.com/mbe/article/40/4/msad041/7140562
6. Datamonkey 3 paper, 2026: https://pmc.ncbi.nlm.nih.gov/articles/PMC13597819
7. HyPhy method guide: https://hyphy.org/getting-started/
8. biowasm: https://biowasm.com/