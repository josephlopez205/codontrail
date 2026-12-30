import { Link, useTitle } from "../router";

const TOOLS = [["HyPhy 2.5.57", "Runs the selection tests, MEME, BUSTED and aBSREL, and the recombination check, GARD", "MIT-style license", "/tools/hyphy/LICENSE.txt"], ["Kalign 4.0.0", "Aligns the proteins", "Apache 2.0", "/tools/kalign/LICENSE.txt"], ["FastTree 2.2.0", "Builds a tree", "GPL 2 or later", "/tools/fasttree/LICENSE.txt"]];
const PAPERS: [string, string][] = [
  ["MEME: Murrell et al. 2012. Detecting individual sites subject to episodic diversifying selection. PLoS Genetics 8:e1002764.", "https://doi.org/10.1371/journal.pgen.1002764"],
  ["BUSTED: Murrell et al. 2015. Gene-wide identification of episodic selection. Molecular Biology and Evolution 32:1365–1371.", "https://doi.org/10.1093/molbev/msv035"],
  ["Varying silent rates in BUSTED: Wisotsky et al. 2020. Synonymous site-to-site substitution rate variation dramatically inflates false positive rates of selection analyses: ignore at your own peril. Molecular Biology and Evolution 37:2430–2439.", "https://doi.org/10.1093/molbev/msaa037"],
  ["aBSREL: Smith et al. 2015. Less is more: an adaptive branch-site random effects model for efficient detection of episodic diversifying selection. Molecular Biology and Evolution 32:1342–1353.", "https://doi.org/10.1093/molbev/msv022"],
  ["GARD: Kosakovsky Pond et al. 2006. Automated phylogenetic detection of recombination using a genetic algorithm. Molecular Biology and Evolution 23:1891–1901.", "https://doi.org/10.1093/molbev/msl051"],
  ["HyPhy: Kosakovsky Pond et al. 2020. HyPhy 2.5. Molecular Biology and Evolution 37:295–299.", "https://doi.org/10.1093/molbev/msz197"],
  ["Kalign: Lassmann 2020. Kalign 3: multiple sequence alignment of large datasets. Bioinformatics 36:1928–1929.", "https://doi.org/10.1093/bioinformatics/btz795"],
  ["FastTree: Price, Dehal and Arkin 2010. FastTree 2. PLoS ONE 5:e9490.", "https://doi.org/10.1371/journal.pone.0009490"],
  ["Example data: Yang, Nielsen, Goldman and Pedersen 2000. Codon-substitution models for heterogeneous selection pressure at amino acid sites. Genetics 155:431–449. (Beta-globin)", "https://doi.org/10.1093/genetics/155.1.431"],
  ["Example data: Messier and Stewart 1997. Episodic adaptive evolution of primate lysozymes. Nature 385:151–154. (Lysozyme)", "https://doi.org/10.1038/385151a0"],
];
export function About() {
  useTitle("About | CodonTrail");
  return <main className="page guide"><h1>About CodonTrail</h1><p className="lead">CodonTrail helps biologists who don't code prepare sequences for a selection test, run it and read the result. It adds no new statistics. HyPhy does the testing.</p>
    <section id="privacy"><h2>Privacy</h2><ul><li>Your sequences are read and analyzed inside your browser. They are never uploaded.</li><li>The page's security settings block it from sending data to any other website.</li><li>There are no accounts, no cookies and no tracking.</li><li>Your current analysis is saved in this browser so you can come back to it. On a shared computer, delete it from the Import step when you finish.</li><li>As with any website, the hosting service can see your IP address and which pages you load.</li></ul></section>
    <section><h2>Terms</h2><p>CodonTrail is free to use, including for published research. Its source code is not open source, and all rights are reserved. It comes without any warranty, so check important results independently.</p></section>
    <section><h2>Tools inside</h2><p>These are separate programs with their own licenses, compiled for the browser by the <a href="https://biowasm.com">biowasm</a> project.</p>
      <div className="scroll"><table><thead><tr><th>Program</th><th>What it does here</th><th>License</th></tr></thead><tbody>{TOOLS.map(([n, w, l, u]) => <tr key={n}><td>{n}</td><td>{w}</td><td><a href={u}>{l}</a></td></tr>)}</tbody></table></div>
      <p>FastTree is free software. You can download its <a href="/tools/fasttree/FastTree.c" download>source code</a> and the <a href="https://github.com/biowasm/biowasm/tree/main/tools/fasttree">build script</a>.</p></section>
    <section><h2>Please cite</h2><ul>{PAPERS.map(([t, u]) => <li key={u}><a href={u}>{t}</a></li>)}</ul></section>
    <section><h2>What it doesn't do yet</h2><ul><li>Repair frameshifts</li><li>Analyze many genes at once</li></ul><p><a href="https://www.datamonkey.org">Datamonkey</a>, from HyPhy's developers, covers several of these.</p></section>
    <Link className="btn primary" to="/analyze">Start with my sequences</Link></main>;
}
