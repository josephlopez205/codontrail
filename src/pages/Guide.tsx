import { Link, useTitle } from "../router";

const PARTS: [string, string, React.ReactNode][] = [
  ["before", "Before you start", <>
    <p>You need the <strong>coding sequence (CDS)</strong> of one gene from several species, as FASTA or GenBank files. You can choose several files at once. FASTA is plain text: a line with <code>&gt;</code> and a name, then the bases.</p>
    <pre>{">Homo_sapiens\nATGAAGGCTCTCATTGTT...\n>Pan_troglodytes\nATGAAGGCTCTCATTGTT..."}</pre>
    <ul><li>Use the same gene in every species, not a related copy of it.</li><li>Use one sequence per species. For several samples of one species, a different kind of test fits better.</li><li>Three sequences is the minimum. Ten or more gives a fairer chance of finding something.</li><li>In FASTA files, leave out introns and untranslated ends. Download “CDS”, not “gene” or “mRNA”.</li></ul>
    <p><strong>GenBank files can hold more than the coding part.</strong> Each record says where its coding sequence is, so CodonTrail cuts it out, shows you what it kept and compares it with the protein in the record. This works for mRNAs, genes with introns and whole mitochondrial genomes. On NCBI, open the record, choose <strong>Send to</strong>, then <strong>File</strong>, and pick <strong>GenBank (full)</strong>.</p></>],
  ["checks", "What the checks mean", <>
    <dl className="terms"><div><dt>Stop codon inside a sequence</dt><dd>The gene appears to end too early. Common reasons are a pseudogene, a sequencing error, a wrong starting frame or the wrong genetic code. Look at the source record before you decide.</dd></div>
      <div><dt>Doesn't divide into whole codons</dt><dd>Bases come in threes. If one or two are left over, something is missing or extra. CodonTrail won't guess where. <a href="https://www.agap-ge2pop.org/macse/">MACSE</a> is a free aligner made for sequences with frameshifts.</dd></div>
      <div><dt>Identical sequences</dt><dd>They do no harm, but they slow the test and add nothing.</dd></div>
      <div><dt>Final stop codon removed</dt><dd>Normal. The test expects sequences without it, so CodonTrail removes it and records that.</dd></div></dl></>],
  ["review", "Reviewing the alignment", <>
    <p>This is the step most worth your time. A misplaced gap puts unrelated codons in one column, and the test sees rapid change.</p>
    <p>CodonTrail flags a site when at least a quarter of the sequences have a gap there. It also flags runs of five or more sites where, on average, fewer than 30% of sequence pairs share an amino acid. These are simple rules, so scan the rest yourself.</p>
    <p><strong>Mask</strong> removes whole codons from the test, for every species. Site numbers never change. You can undo it at any time.</p></>],
  ["tree", "The tree", <>
    <p>The tree tells the test who is related to whom. A published species tree is best. If you don't have one, CodonTrail builds one from your alignment with FastTree.</p>
    <p>Numbers at the splits are <strong>support values</strong>. In a FastTree tree they run from 0 to 1, and higher is better. The test ignores them and trusts the branching order, so if a split that matters to you scores below about 0.8, compare the result with another plausible tree.</p>
    <p>The names in the tree must match your sequences. Only exact matches are accepted automatically. For the rest, you see what differs and decide.</p></>],
  ["result", "Reading the result", <>
    <p>Each dot in the plot is one codon site. <strong>Higher means stronger evidence.</strong> Dots above the dashed line are at or below your threshold.</p>
    <dl className="terms"><div><dt>A site above the line</dt><dd>The evidence is consistent with episodic selection there: some branches changed the protein faster than expected. It is not proof. Select the site, look at its codons, and ask whether the alignment around it is sound.</dd></div>
      <div><dt>No sites above the line</dt><dd>No clear evidence in this dataset. Selection may still have happened. The lysozyme example is like this: earlier studies found signals on particular branches, which is a different question from the one MEME asks about sites. The beta-globin example shows what a result with sites looks like.</dd></div>
      <div><dt>p-value</dt><dd>How surprising the data would be without episodic selection at that site. Many sites are tested, so a few low values are expected by chance.</dd></div>
      <div><dt>α and β+</dt><dd>The rate of silent changes, and the highest rate of protein-altering changes. Single-site values are rough, and very large ones only mean “much higher”.</dd></div></dl></>],
  ["gene", "Testing the whole gene", <>
    <p>This test asks the broadest question: did at least one site change unusually fast on at least one branch? It gives one answer for the gene, so there is no correction for many tests. It doesn't say where the signal is.</p>
    <dl className="terms"><div><dt>Evidence of selection</dt><dd>A model that allows selection fits clearly better (p ≤ 0.05). Use the site and branch tests to look for where it happened.</dd></div>
      <div><dt>No clear evidence</dt><dd>Selection may still have happened. If it touched only one or two sites, the site test can find it while this one doesn't.</dd></div>
      <div><dt>The bars</dt><dd>Estimated groups of sites and branches, from slow to fast. A small fast group is common, even when the test finds nothing. Only the p-value says whether it can be trusted.</dd></div>
      <div><dt>Which test comes first?</dt><dd>Choose from your question, before you see any result. If you run several tests, report them all.</dd></div></dl></>],
  ["branches", "Testing branches", <>
    <p>The branch test asks a different question: did some species, or one of their ancestors, change the protein unusually fast? You can mark the branches that fit your question, or test all of them.</p>
    <dl className="terms"><div><dt>What is a branch?</dt><dd>A line in the tree. It stands for the changes between two splits, or on the way to one species. “Branch to cow and sheep” is the shared history of cow and sheep, before they separated. The beta-globin example shows three branches with evidence of selection.</dd></div>
      <div><dt>Reading the tree</dt><dd>Thick orange branches with a number have evidence of selection. Longer branches carry more DNA changes. Dotted lines only lead to the names. Select a branch to shade the species beyond it. The left edge is not necessarily the oldest point.</dd></div>
      <div><dt>Choose before you look</dt><dd>Decide from your biological question, such as a change of diet or habitat. If you run the test, see an interesting branch and then test only that one, its p-value is no longer reliable. CodonTrail keeps every run and reports them all.</dd></div>
      <div><dt>Corrected p</dt><dd>Testing many branches produces more chance findings, so p-values are corrected (Holm-Bonferroni). Testing 3 branches instead of 30 makes a real signal easier to find.</dd></div>
      <div><dt>Highest dN/dS</dt><dd>The rate of protein-altering changes compared with silent ones, for the fastest group of sites on that branch. Values above 1 are only a hint. Short branches often show “&gt;1000” because they have almost no silent changes.</dd></div></dl></>],
  ["recombination", "Recombination", <>
    <p>Recombination joins pieces of DNA with different histories. One tree then no longer fits the whole gene, and every test here can report false signals. It matters most for viruses, bacteria and immune genes. The Test step can check for it with GARD, which compares trees along the gene.</p>
    <dl className="terms"><div><dt>No sign was found</dt><dd>One tree fits the gene well. Short or very similar sequences can still hide recombination.</dd></div>
      <div><dt>No clear sign was found</dt><dd>The gene falls into sections, but the same tree fits them all. Usually one part simply changes faster than another.</dd></div>
      <div><dt>Different histories</dt><dd>Sections have clearly different trees. Look at the alignment around the place named first, because a misalignment looks the same. Then, on the Results step, test each section with its own tree and see which sites stay.</dd></div></dl></>],
  ["hold", "Does the result hold up?", <>
    <p>A site or branch can reach the threshold because of selection, or because of a choice made on the way, such as the tree or a doubtful stretch of alignment. On the Results step you can run the same test again with one of those changed.</p>
    <dl className="terms"><div><dt>Holds in every run</dt><dd>The site doesn't depend on the choices you tried. That makes it a better candidate, but it is still not proof.</dd></div>
      <div><dt>Changes</dt><dd>The site reaches the threshold in some runs only. Compare the p-values. A move from 0.09 to 0.11 means little. A move from 0.01 to 0.6 means the site depends on that choice.</dd></div>
      <div><dt>Masked in a run</dt><dd>The site was left out of one run, so there is nothing to compare there.</dd></div></dl>
    <p>Branches are compared by the species on each side. If another tree doesn't have the same group, that branch can't be compared there.</p>
    <p>Report every run you made. Picking the one you like best makes the finding unreliable.</p></>],
  ["figures", "Saving figures", <>
    <p>Under each tree and plot you can save an image (PNG) for papers and slides, or an editable figure (SVG) for programs such as Illustrator, Inkscape or PowerPoint. Figures always use light colors and leave out your current selection.</p></>],
  ["methods", "Writing it up", <>
    <p>The Results step drafts a methods paragraph from what you did, with program versions and references. Fill in the parts in [brackets] and check the rest. It leaves nothing out on purpose, so extra runs and masked sites are mentioned.</p></>],
  ["large", "Large datasets", <>
    <p>The alignment view handles hundreds of sequences. The tests are the slow part. Their time grows with the number of sequences and of different sites, and can reach hours. The whole-gene test is the slowest: with 17 beta-globin sequences it took 50 minutes on a laptop.</p>
    <p>The Test step offers a download with everything HyPhy needs and the exact command. When that run finishes, open the <code>.json</code> file from the Import step to explore it here.</p></>],
];
export function Guide() {
  useTitle("Guide | CodonTrail");
  return <main className="page guide"><h1>Guide</h1><p className="lead">What to bring, what each step is for, and how to read what comes out.</p>
    <nav className="toc" aria-label="On this page">{PARTS.map(([id, t]) => <a key={id} href={`#${id}`}>{t}</a>)}</nav>
    {PARTS.map(([id, t, body]) => <section key={id} id={id}><h2>{t}</h2>{body}</section>)}
    <div className="row"><Link className="btn primary" to="/analyze">Start with my sequences</Link></div></main>;
}
